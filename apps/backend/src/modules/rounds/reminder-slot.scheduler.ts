import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { REMINDER_GRACE_MS } from '../notifications/notification-delivery';
import { REMINDER_HOURS } from './reminder-slot.rules';
import { ROUND_JOB_BACKOFF, ROUND_JOB_REMOVE_ON_FAIL } from './round-closing.scheduler';

/** BullMQ queue of the job that reminds residents who have not joined (FEAT-052, ADR-0062). */
export const REMINDER_SLOT_QUEUE = 'reminder-slots';
export const REMINDER_SLOT_JOB = 'run-reminder-slot';

/** One schedule for the whole platform, whatever the number of rounds or API processes. */
export const REMINDER_SCHEDULE_ID = 'reminder-slots';
export const REMINDER_SCHEDULE = { pattern: `0 ${REMINDER_HOURS.join(',')} * * *`, tz: 'Asia/Kolkata' } as const;

/**
 * Registers the repeating reminder job on boot. Skipped under Jest (NODE_ENV=test), like the
 * other boot-time jobs: the suite shares the developer's database, and a run considers every
 * society in it.
 */
@Injectable()
export class ReminderSlotScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReminderSlotScheduler.name);

  constructor(@InjectQueue(REMINDER_SLOT_QUEUE) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      await this.ensure();
    } catch (err) {
      // Never block boot on it; the next boot retries.
      this.logger.error(`Could not register the reminder job: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Make sure the schedule exists. An up-to-date one is left alone rather than upserted, because
   * an upsert replaces its next run: a restart at 10:01 would skip the 10:00 reminders instead of
   * sending them a minute late. One whose next run is long past is registered afresh.
   */
  async ensure(): Promise<void> {
    const current = await this.queue.getJobScheduler(REMINDER_SCHEDULE_ID);
    if (
      current?.pattern === REMINDER_SCHEDULE.pattern &&
      current.tz === REMINDER_SCHEDULE.tz &&
      (current.next ?? 0) > Date.now() - REMINDER_GRACE_MS
    ) {
      return;
    }
    await this.queue.upsertJobScheduler(REMINDER_SCHEDULE_ID, REMINDER_SCHEDULE, {
      name: REMINDER_SLOT_JOB,
      opts: {
        attempts: 3,
        backoff: ROUND_JOB_BACKOFF,
        removeOnComplete: true,
        removeOnFail: ROUND_JOB_REMOVE_ON_FAIL,
      },
    });
    this.logger.log(`Reminder job registered: ${REMINDER_SCHEDULE.pattern} ${REMINDER_SCHEDULE.tz}`);
  }
}
