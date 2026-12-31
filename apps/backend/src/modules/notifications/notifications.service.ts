import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { type Notification, NotificationStatus, type NotificationType, type Prisma, RoundStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { type DeliveryRound, holdUntil, quietUntil } from './notification-delivery';

/** BullMQ queue carrying one send job per staged notification (FEAT-006, ADR-0013). */
export const NOTIFICATIONS_QUEUE = 'notifications';

/** The job name under which send jobs are added. */
export const NOTIFICATION_SEND_JOB = 'send-notification';

/** Payload of a send job — just the outbox row to deliver. */
export interface NotificationJobData {
  notificationId: string;
}

/** Send retries: a transient provider/Redis error must not drop a message. */
export const NOTIFICATION_SEND_ATTEMPTS = 5;

/**
 * How stale a PENDING row may be and still be worth sending. Bodies are rendered
 * at stage time (ADR-0013), so a row recovered after a long outage would text
 * "the round closes 16 Sep" about a round that closed days ago. One reminder
 * lead is the natural cutoff: anything older is no longer news.
 */
export const MAX_PENDING_AGE_MS = 24 * 60 * 60 * 1_000;

/** Rows read, or jobs queued, in one go. */
export const NOTIFICATION_BATCH = 500;

/** Prisma transaction client — staging always runs inside the caller's transaction. */
type Tx = Prisma.TransactionClient;

/** One row to stage. `body` is already rendered; the outbox never renders. */
export interface StagedNotification {
  residentId: string;
  roundId: string | null;
  type: NotificationType;
  /** Unique per event+recipient — the DB constraint that makes re-staging safe. */
  dedupeKey: string;
  body: string;
  /** When it was staged, where a rule later depends on it (ROUND_REMINDER). Default: now. */
  createdAt?: Date;
}

/** A row that has not gone out, and its place in the oldest-first order. */
export type PendingRow = Pick<Notification, 'id' | 'createdAt'>;

/** An outbox row with what the send job needs to decide on, and make, the delivery. */
export type SendableNotification = Notification & {
  round: DeliveryRound;
  resident: { phone: string; roundReminders: boolean };
  /** The resident is in this message's round. */
  joined: boolean;
  /** The resident's account and their society are both switched on. */
  active: boolean;
};

/**
 * The transactional notification outbox (FEAT-006, ADR-0013).
 *
 * Deliberately domain-agnostic: it knows residents, bodies and dedupe keys, not
 * rounds. Round-specific loading and rendering live in the rounds domain
 * (`RoundNotificationsService`), so this service never has to be edited when a
 * new event is added. When a message may go out (quiet hours, a round that has
 * since closed) is decided in `notification-delivery.ts` (FEAT-052, ADR-0062).
 *
 * Contract:
 *  - {@link stage} runs inside the CALLER'S transaction, so a rolled-back state
 *    change can never leave a message to send.
 *  - {@link dispatch} runs AFTER that transaction commits and never throws — a
 *    Redis outage leaves rows PENDING for the boot reconciler rather than
 *    failing the round operation that triggered them.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue<NotificationJobData>,
    private readonly clock: Clock,
  ) {}

  /**
   * Stage rows inside the caller's transaction and return the ids to dispatch.
   *
   * `skipDuplicates` on the unique `dedupeKey` is what makes an idempotent
   * re-close, a retried job or a double-fired scheduler stage nothing new. The
   * ids are then read back by key (createMany cannot return them); a row that
   * was already staged and is still PENDING is included, which is harmless
   * because dispatch is idempotent on `jobId`.
   */
  async stage(tx: Tx, rows: StagedNotification[]): Promise<string[]> {
    if (rows.length === 0) {
      return [];
    }
    await tx.notification.createMany({ data: rows, skipDuplicates: true });
    const staged = await tx.notification.findMany({
      where: { dedupeKey: { in: rows.map((r) => r.dedupeKey) }, status: NotificationStatus.PENDING },
      select: { id: true },
    });
    return staged.map((n) => n.id);
  }

  /**
   * Finish every message about this round that has not gone out yet, inside the caller's
   * transaction (FEAT-052). For a change that replaces them all: without it, messages held
   * overnight would arrive next to the ones that correct them. They stay in the in-app list.
   */
  async withdrawPending(tx: Tx, roundId: string, reason: string): Promise<void> {
    await tx.notification.updateMany({
      where: { roundId, status: NotificationStatus.PENDING },
      data: { status: NotificationStatus.SENT, lastError: `not delivered: ${reason}` },
    });
  }

  /**
   * Add one send job per notification id. Best-effort by contract: every failure
   * is logged and swallowed, because the caller has already committed a round
   * change and must not be failed by the messaging side. Anything that does not
   * reach the queue stays PENDING and is picked up by the boot reconciler.
   *
   * FEAT-052: during quiet hours the job is delayed until 10:00 IST. `timestamp` is set so that
   * every held job is due at exactly that instant: BullMQ then runs them in the order they were
   * added, so "vendor assigned" cannot overtake "target reached". Added in batches, because the
   * admin who opens a round waits for this, and a whole society is told (V2 P3).
   */
  async dispatch(ids: string[]): Promise<void> {
    const now = this.clock.now();
    const holds = await this.holdsFor(ids, now);
    for (let from = 0; from < ids.length; from += NOTIFICATION_BATCH) {
      const batch = ids.slice(from, from + NOTIFICATION_BATCH);
      try {
        await this.queue.addBulk(
          batch.map((id) => {
            const until = holds.get(id);
            return {
              name: NOTIFICATION_SEND_JOB,
              data: { notificationId: id },
              opts: {
                jobId: id,
                attempts: NOTIFICATION_SEND_ATTEMPTS,
                backoff: { type: 'exponential', delay: 1_000 },
                removeOnComplete: true,
                removeOnFail: { age: 24 * 60 * 60 },
                ...(until ? { timestamp: now.getTime(), delay: until.getTime() - now.getTime() } : {}),
              },
            };
          }),
        );
      } catch (err) {
        this.logger.warn(
          `Could not dispatch ${batch.length} notification(s), ${batch[0]} first (they stay PENDING for the reconciler): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  /** Which of these rows wait for the end of quiet hours, and until when. By day: none, with no query. */
  private async holdsFor(ids: string[], now: Date): Promise<Map<string, Date>> {
    const holds = new Map<string, Date>();
    if (ids.length === 0 || quietUntil(now) === null) return holds;
    try {
      const rows = await this.prisma.notification.findMany({
        where: { id: { in: ids } },
        select: { id: true, type: true, round: { select: { status: true, deadline: true } } },
      });
      for (const row of rows) {
        const until = holdUntil(row, now);
        if (until) holds.set(row.id, until);
      }
    } catch (err) {
      // Nothing goes out at night because of this: the send job asks the same question again.
      this.logger.warn(
        `Could not work out which notifications to hold: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return holds;
  }

  /** Load a notification with its recipient and its round's current state, or null if it is gone. */
  async findForSend(id: string): Promise<SendableNotification | null> {
    const row = await this.prisma.notification.findUnique({
      where: { id },
      include: {
        round: { select: { status: true, deadline: true } },
        resident: {
          select: {
            phone: true,
            roundReminders: true,
            active: true,
            society: { select: { active: true } },
            roundParticipations: { where: { round: { status: RoundStatus.OPEN } }, select: { roundId: true } },
          },
        },
      },
    });
    if (!row) return null;
    const { roundParticipations, active, society, ...resident } = row.resident;
    return {
      ...row,
      resident,
      joined: roundParticipations.some((p) => p.roundId === row.roundId),
      active: active && society?.active !== false,
    };
  }

  /** Is this message still to be sent? Asked right before an SMS, which cannot be taken back. */
  async isPending(id: string): Promise<boolean> {
    return (await this.prisma.notification.count({ where: { id, status: NotificationStatus.PENDING } })) > 0;
  }

  /**
   * Mark a row delivered. Guarded on PENDING so a racing duplicate delivery can
   * never overwrite a terminal state; returns false if the row was not PENDING.
   */
  async markSent(id: string, attempts: number): Promise<boolean> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, status: NotificationStatus.PENDING },
      data: { status: NotificationStatus.SENT, sentAt: new Date(), attempts, lastError: null },
    });
    return count > 0;
  }

  /**
   * FEAT-052: finish a row that stays in the app only. SENT means "handled" (ADR-0058); `sentAt`
   * stays null and `lastError` says why, so support can tell it from a delivered one.
   */
  async markNotDelivered(id: string, reason: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, status: NotificationStatus.PENDING },
      data: { status: NotificationStatus.SENT, lastError: `not delivered: ${reason}` },
    });
  }

  /**
   * Record a failed attempt. Only the FINAL attempt moves the row to FAILED —
   * earlier ones just record the count and the error so a message being retried
   * is never mistaken for a dead one.
   */
  async recordAttemptFailure(
    id: string,
    attempts: number,
    error: string,
    final: boolean,
  ): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, status: NotificationStatus.PENDING },
      data: {
        attempts,
        lastError: error.slice(0, 500),
        ...(final ? { status: NotificationStatus.FAILED } : {}),
      },
    });
  }

  /**
   * Still-PENDING rows recent enough to be worth sending, oldest first, a page at a
   * time (the ones after `after`) — the reconciler's input (V2 P2-3). Rows older than {@link MAX_PENDING_AGE_MS} are
   * deliberately left behind rather than delivered as stale news; they stay in
   * the table as a record of what did not go out.
   */
  async listPending(after?: PendingRow, limit = NOTIFICATION_BATCH): Promise<PendingRow[]> {
    return this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.PENDING,
        createdAt: { gte: new Date(Date.now() - MAX_PENDING_AGE_MS) },
        // By value, not a Prisma cursor: the last row of a page may be SENT by the time of the next.
        ...(after ? { OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] } : {}),
      },
      select: { id: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });
  }

  /** How many PENDING rows were skipped as too old to send (observability). */
  async countStalePending(): Promise<number> {
    return this.prisma.notification.count({
      where: {
        status: NotificationStatus.PENDING,
        createdAt: { lt: new Date(Date.now() - MAX_PENDING_AGE_MS) },
      },
    });
  }

  /** True if a live (delayed/waiting/active) job already exists for this row. */
  async hasPendingJob(id: string): Promise<boolean> {
    const job = await this.queue.getJob(id);
    if (!job) {
      return false;
    }
    const state = await job.getState();
    return state === 'delayed' || state === 'waiting' || state === 'active' || state === 'prioritized';
  }
}
