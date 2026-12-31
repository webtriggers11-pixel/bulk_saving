import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { NotificationStatus } from '@prisma/client';
import { DelayedError, type Job } from 'bullmq';
import { Clock } from '../../common/clock';
import { NOTIFICATION_CHANNEL, type NotificationChannel, redactPhone } from './notification-channel';
import {
  NOTIFICATIONS_QUEUE,
  type NotificationJobData,
  NotificationsService,
} from './notifications.service';
import { holdUntil, NEVER_BY_SMS, whyNotDelivered } from './notification-delivery';
import { PushService } from '../push/push.service';

/** What the processor reports back: whether it actually sent, and why not if it did not. */
export interface NotificationSendResult {
  sent: boolean;
  reason?: 'not-found' | 'already-terminal' | 'in-app-only';
  /** True when no SMS was due: `SMS_NOTIFICATIONS=off`, or a type that never goes by SMS (push still went). */
  smsSkipped?: true;
}

/**
 * FEAT-049 (ADR-0058): `SMS_NOTIFICATIONS=off` stops every non-OTP SMS (round updates and
 * the rest of the outbox). OTPs never pass through here, so sign-in SMS is unaffected.
 * Unset or blank = on.
 */
export function smsNotificationsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SMS_NOTIFICATIONS?.trim() !== 'off';
}

/**
 * Delivers one staged notification (FEAT-006, ADR-0013). The ONLY place a
 * lifecycle message reaches {@link NotificationChannel} — OTPs go direct and
 * never pass through here.
 *
 * Safety properties:
 *  - a row that is no longer PENDING is skipped, so a duplicate job can never
 *    double-send;
 *  - a missing row is retried (it may have been dispatched moments before its
 *    transaction became visible) and only accepted as gone on the final attempt;
 *  - a send failure records the attempt, moves the row to FAILED on the final
 *    attempt, and rethrows so BullMQ's backoff does the retrying;
 *  - FEAT-052 (ADR-0062): quiet hours are checked again HERE, because a job can run
 *    late (the server was off when its 10:00 came, and is started at 22:00). It goes
 *    back to waiting for the morning. A message that is no longer true, or that the
 *    resident does not want, stays in the app only.
 */
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationDispatchProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationDispatchProcessor.name);

  constructor(
    private readonly notifications: NotificationsService,
    @Inject(NOTIFICATION_CHANNEL) private readonly channel: NotificationChannel,
    private readonly push: PushService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async process(job: Job<NotificationJobData>, token?: string): Promise<NotificationSendResult> {
    const { notificationId } = job.data;
    const attempts = job.attemptsMade + 1;
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt = attempts >= maxAttempts;

    const notification = await this.notifications.findForSend(notificationId);
    if (!notification) {
      if (!isFinalAttempt) {
        throw new Error(`Notification ${notificationId} not found (yet); retrying`);
      }
      this.logger.warn(`Notification ${notificationId} → no-op (row not found)`);
      return { sent: false, reason: 'not-found' };
    }
    if (notification.status !== NotificationStatus.PENDING) {
      // Already SENT (a duplicate job) or FAILED — never send twice.
      return { sent: false, reason: 'already-terminal' };
    }

    const now = this.clock.now();
    const until = holdUntil(notification, now);
    if (until) {
      await job.moveToDelayed(until.getTime(), token);
      throw new DelayedError();
    }
    const undelivered = whyNotDelivered(
      { ...notification, wantsReminders: notification.resident.roundReminders },
      now,
    );
    if (undelivered) {
      await this.notifications.markNotDelivered(notificationId, undelivered);
      this.logger.log(`Notification ${notificationId} (${notification.type}) → in-app only: ${undelivered}`);
      return { sent: false, reason: 'in-app-only' };
    }

    // FEAT-020 (ADR-0032): queue the push for each of the resident's devices FIRST, so a
    // failing SMS provider cannot hold push back — and never let push hold SMS back either:
    // a fan-out fault is logged and the SMS still goes (V2 P2). `fanOut` claims the row once,
    // so a retry of this job after an SMS failure does not push twice.
    // FEAT-052: announcements and reminders are never texted, whatever the switch says.
    // FEAT-049 (V2 P3): with SMS off, push is the ONLY delivery, so a fan-out fault rethrows
    // and BullMQ retries the job (fanOut released its claim, so nothing is pushed twice).
    const neverBySms = NEVER_BY_SMS.has(notification.type);
    const smsOn = smsNotificationsEnabled() && !neverBySms;
    try {
      await this.push.fanOut(notification);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!smsOn) {
        await this.notifications.recordAttemptFailure(notificationId, attempts, message, isFinalAttempt);
        this.logger.warn(`Push fan-out for ${notificationId} failed with no SMS to fall back on; retrying: ${message}`);
        throw err;
      }
      this.logger.warn(`Push fan-out for ${notificationId} failed; SMS continues: ${message}`);
    }

    if (!smsOn) {
      // The row is done (push went, the in-app record stays); no SMS is sent.
      const marked = await this.notifications.markSent(notificationId, attempts);
      this.logger.log(
        `Notification ${notificationId} (${notification.type}) → SMS skipped (${
          neverBySms ? 'never sent by SMS' : 'SMS_NOTIFICATIONS=off'
        }) for ${redactPhone(notification.resident.phone)}`,
      );
      return marked ? { sent: true, smsSkipped: true } : { sent: false, reason: 'already-terminal' };
    }

    // Withdrawn since it was read above: the round has just been reopened (FEAT-052 V2).
    if (!(await this.notifications.isPending(notificationId))) return { sent: false, reason: 'already-terminal' };
    try {
      await this.channel.send(notification.resident.phone, notification.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.notifications.recordAttemptFailure(
        notificationId,
        attempts,
        message,
        isFinalAttempt,
      );
      this.logger.warn(
        `Notification ${notificationId} (${notification.type}) to ${redactPhone(
          notification.resident.phone,
        )} failed on attempt ${attempts}/${maxAttempts}: ${message}`,
      );
      throw err;
    }

    const marked = await this.notifications.markSent(notificationId, attempts);
    this.logger.log(
      `Notification ${notificationId} (${notification.type}) → ${
        marked ? 'SENT' : 'already terminal'
      } for ${redactPhone(notification.resident.phone)}`,
    );
    return { sent: marked, ...(marked ? {} : { reason: 'already-terminal' as const }) };
  }
}
