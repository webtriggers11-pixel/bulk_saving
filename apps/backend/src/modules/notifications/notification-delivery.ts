import { NotificationType, RoundStatus } from '@prisma/client';
import { istDay, istInstant } from '../../common/ist';

/**
 * When a staged message may reach a phone, and when it should not at all (FEAT-052, ADR-0062).
 * Pure functions. The row itself is always staged at once and shows in the in-app list; this is
 * only about push and SMS.
 */

/** Nothing is delivered from 21:00 until 10:00 IST. */
export const QUIET_FROM_HOUR = 21;
export const QUIET_UNTIL_HOUR = 10;

/** A reminder delivered later than this after it was staged is worse than none. */
export const REMINDER_GRACE_MS = 60 * 60 * 1_000;

/** Push and in-app only, whatever `SMS_NOTIFICATIONS` says: nobody signed up for an SMS broadcast. */
export const NEVER_BY_SMS: ReadonlySet<NotificationType> = new Set([
  NotificationType.ROUND_OPENED,
  NotificationType.ROUND_REMINDER,
  NotificationType.SERVICE_DUE,
]);

/** These nobody asked for, so they stop for an account that is off or has reminders switched off. */
const UNASKED: ReadonlySet<NotificationType> = NEVER_BY_SMS;

/**
 * Messages that stop being true when the round leaves this status. A message held overnight is
 * checked against it before it goes out. ROUND_CANCELLED is here because a round can be reopened
 * the same night (ADR-0048): "cancelled" must not arrive after "open again".
 */
const TRUE_ONLY_WHILE: Partial<Record<NotificationType, RoundStatus>> = {
  [NotificationType.ROUND_OPENED]: RoundStatus.OPEN,
  [NotificationType.ROUND_REMINDER]: RoundStatus.OPEN,
  [NotificationType.SERVICE_ASK_OPENED]: RoundStatus.OPEN,
  [NotificationType.ROUND_REOPENED]: RoundStatus.OPEN,
  [NotificationType.ROUND_CLOSING_SOON]: RoundStatus.OPEN,
  [NotificationType.ROUND_CANCELLED]: RoundStatus.CANCELLED,
};

/**
 * These tell someone about units they are committed to and can still change before the deadline.
 * If the round closes before the morning they go out at night, because later is too late. They are
 * untrue for someone who has left the round since, and are not delivered then.
 */
const ABOUT_A_STANDING_PLEDGE: ReadonlySet<NotificationType> = new Set([
  NotificationType.ROUND_CLOSING_SOON,
  NotificationType.SERVICE_ASK_OPENED,
  NotificationType.ROUND_REOPENED,
]);

/** The round a message is about, as far as delivery cares. Null = not about one round. */
export type DeliveryRound = { status: RoundStatus; deadline: Date } | null;

/** The end of the quiet hours `now` falls in, or null by day. */
export function quietUntil(now: Date): Date | null {
  const day = istDay(now);
  const morning = istInstant(day, QUIET_UNTIL_HOUR);
  if (now < morning) return morning;
  return now >= istInstant(day, QUIET_FROM_HOUR) ? istInstant(day + 1, QUIET_UNTIL_HOUR) : null;
}

/** When a message staged at `at` reaches phones: at once by day, at 10:00 IST if it is held. */
export function releasedAt(at: Date): Date {
  return quietUntil(at) ?? at;
}

function closesBefore(round: DeliveryRound, release: Date): boolean {
  return round !== null && round.status === RoundStatus.OPEN && round.deadline <= release;
}

/** Until when this message waits, or null if it can be handled now. */
export function holdUntil(message: { type: NotificationType; round: DeliveryRound }, now: Date): Date | null {
  // The answer to the resident's own tap is not a disturbance.
  if (message.type === NotificationType.ROUND_JOINED) return null;
  const release = quietUntil(now);
  if (release === null) return null;
  const pointless =
    ABOUT_A_STANDING_PLEDGE.has(message.type) || message.type === NotificationType.ROUND_OPENED;
  // Not held: the first group goes out now, ROUND_OPENED is refused by whyNotDelivered.
  return pointless && closesBefore(message.round, release) ? null : release;
}

/** Why this message stays in the app only, or null to deliver it. Asked at send time. */
export function whyNotDelivered(
  message: {
    type: NotificationType;
    createdAt: Date;
    round: DeliveryRound;
    /** The resident's `roundReminders` switch. */
    wantsReminders: boolean;
    /** The resident is in this message's round now. */
    joined: boolean;
    /** The resident's account and their society are both switched on. */
    active: boolean;
  },
  now: Date,
): string | null {
  const { type, round } = message;
  const needed = TRUE_ONLY_WHILE[type];
  if (needed && round && round.status !== needed) return `the round is ${round.status}`;
  if (ABOUT_A_STANDING_PLEDGE.has(type) && round && !message.joined) return 'the resident has left the round';

  if (!UNASKED.has(type)) return null;
  if (!message.active) return 'the account or its society is switched off';
  if (!message.wantsReminders) return 'the resident turned group-buy reminders off';
  // FEAT-054: about a service, not a round, and as true in the afternoon as at 10:00. Not the next
  // day: they may have asked by then, or be told about another service that morning.
  if (type === NotificationType.SERVICE_DUE) {
    return istDay(now) > istDay(message.createdAt) ? 'too late, it was for the day before' : null;
  }
  if (message.joined) return 'the resident has joined the round';
  if (type === NotificationType.ROUND_REMINDER) {
    return now.getTime() - message.createdAt.getTime() > REMINDER_GRACE_MS ? 'too late for this reminder' : null;
  }
  const release = quietUntil(now);
  return release && closesBefore(round, release) ? 'the round closes before quiet hours end' : null;
}
