import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { closingSoonAt } from './reminder-slot.rules';
import { ROUND_JOB_BACKOFF, ROUND_JOB_REMOVE_ON_FAIL } from './round-closing.scheduler';

/** BullMQ queue for the "closing soon" reminder (FEAT-006, ADR-0013). */
export const ROUND_REMINDER_QUEUE = 'round-reminder';

/** The job name under which reminder jobs are added. */
export const ROUND_REMINDER_JOB = 'remind-round';

/** Payload of a reminder job — just the round to remind about. */
export interface RoundReminderJobData {
  roundId: string;
}

/** Reminder retries: a transient DB/Redis error must not silently drop the nudge. */
export const ROUND_REMINDER_ATTEMPTS = 3;

/**
 * Job id for a round's reminder — namespaced so it cannot collide with a close
 * job. The separator is a hyphen, not a colon: BullMQ rejects a custom job id
 * containing `:` (it namespaces its own Redis keys with it).
 */
export function reminderJobId(roundId: string): string {
  return `reminder-${roundId}`;
}

/**
 * Schedules (and unschedules) the pre-deadline reminder for a round's PARTICIPANTS, at
 * {@link closingSoonAt} (FEAT-052, ADR-0062; it used to be the deadline minus 24 h, which could
 * fall at night). Residents who have not joined are reminded by {@link ReminderSlotScheduler}'s
 * job instead. One delayed job per round, `jobId = reminder-<round id>`, so scheduling is de-duplicated
 * and a close/cancel can remove it by id.
 *
 * Deliberately mirrors {@link RoundClosingScheduler}: same idempotency rules,
 * same leftover-job handling. It does NOT move an existing pending job to a new
 * deadline — a future deadline-edit path must `cancel()` then `schedule()`.
 */
@Injectable()
export class RoundReminderScheduler {
  private readonly logger = new Logger(RoundReminderScheduler.name);

  constructor(
    @InjectQueue(ROUND_REMINDER_QUEUE) private readonly queue: Queue<RoundReminderJobData>,
  ) {}

  /**
   * The delay until {@link closingSoonAt}, or null when that instant has already
   * passed — a round opened too late for it gets no reminder rather than an
   * immediate one that would arrive with the join confirmation.
   */
  static delayFor(deadline: Date, now: Date = new Date()): number | null {
    const delay = closingSoonAt(deadline).getTime() - now.getTime();
    return delay > 0 ? delay : null;
  }

  /**
   * Ensure a reminder job exists for the round, firing at 10:00 IST on the day
   * before the deadline. Idempotent: a pending job is kept as-is; a leftover
   * failed/completed job under the same id is removed first (BullMQ would
   * otherwise silently ignore the add). Returns true if a job is now scheduled.
   */
  async schedule(roundId: string, deadline: Date): Promise<boolean> {
    const delay = RoundReminderScheduler.delayFor(deadline);
    if (delay === null) {
      return false;
    }
    const jobId = reminderJobId(roundId);
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === 'delayed' || state === 'waiting' || state === 'active' || state === 'prioritized') {
        return true;
      }
      await existing.remove();
    }
    await this.queue.add(
      ROUND_REMINDER_JOB,
      { roundId },
      {
        jobId,
        delay,
        attempts: ROUND_REMINDER_ATTEMPTS,
        backoff: ROUND_JOB_BACKOFF,
        removeOnComplete: true,
        removeOnFail: ROUND_JOB_REMOVE_ON_FAIL,
      },
    );
    return true;
  }

  /**
   * Move a round's reminder to a new deadline (FEAT-038, V2 P2-1/P2-2). Delayed → `changeDelay`.
   * A deadline whose reminder time has passed fires the reminder NOW instead of dropping it (at
   * night, quiet hours hold what it stages); the
   * `ROUND_CLOSING_SOON:<round>:<resident>` dedupe key stops anyone getting it twice. A deadline
   * already past: nothing to remind about.
   */
  async reschedule(roundId: string, deadline: Date): Promise<void> {
    if (deadline.getTime() <= Date.now()) {
      await this.cancel(roundId);
      return;
    }
    const delay = RoundReminderScheduler.delayFor(deadline) ?? 0;
    const jobId = reminderJobId(roundId);
    const job = await this.queue.getJob(jobId);
    if (job) {
      const state = await job.getState();
      if (state === 'delayed') {
        try {
          await job.changeDelay(delay);
          return;
        } catch {
          // V2 r2 P3-2: promoted between getState() and changeDelay (BullMQ answers -3). It is now
          // waiting or running; the close job re-arms itself if not due. Fall through.
        }
      }
      if (state === 'waiting' || state === 'active' || state === 'prioritized') return;
      await job.remove();
    }
    await this.queue.add(
      ROUND_REMINDER_JOB,
      { roundId },
      {
        jobId,
        delay,
        attempts: ROUND_REMINDER_ATTEMPTS,
        backoff: ROUND_JOB_BACKOFF,
        removeOnComplete: true,
        removeOnFail: ROUND_JOB_REMOVE_ON_FAIL,
      },
    );
  }

  /** Best-effort removal of a round's pending reminder (idempotent no-op if gone). */
  async cancel(roundId: string): Promise<void> {
    try {
      const job = await this.queue.getJob(reminderJobId(roundId));
      if (job) {
        await job.remove();
      }
    } catch (err) {
      // A job mid-processing (or already removed) can't be removed — harmless,
      // because the processor no-ops unless the round is still OPEN.
      this.logger.debug(
        `Could not remove reminder job for ${roundId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}
