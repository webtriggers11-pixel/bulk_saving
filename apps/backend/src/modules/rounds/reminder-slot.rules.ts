import { istDateLabel, istDay, istInstant } from '../../common/ist';
import { QUIET_UNTIL_HOUR, releasedAt, REMINDER_GRACE_MS } from '../notifications/notification-delivery';

/**
 * Who is reminded, and when (FEAT-052, ADR-0062). Pure functions; all dates are IST.
 *
 * For an open round with opening date O and deadline date E, residents who have not joined are
 * reminded at 10:00 and 19:00 on E-1, and before that every second day after O, the hour rotating
 * 10:00 → 13:00 → 19:00. Nothing on E-2 or on E. A 7-day round gives: day 2, day 4, twice on day 6.
 */

/** The hours (IST) at which the reminder job runs. */
export const REMINDER_HOURS = [10, 13, 19] as const;
export type ReminderHour = (typeof REMINDER_HOURS)[number];

/** On the day before the deadline, only these. */
const LAST_DAY_HOURS: readonly ReminderHour[] = [10, 19];

/** No reminder about a round this soon after its announcement reached phones. */
export const ANNOUNCEMENT_GAP_MS = 3 * 60 * 60 * 1_000;

/** Another server's clock may be slightly ahead; without this a run at 09:59:59 would do nothing. */
const SLOT_EARLY_MS = 5_000;

export interface ReminderSlot {
  /** A day number from `istDay`. */
  day: number;
  hour: ReminderHour;
}

/** What the rules need to know about an open round. */
export interface ReminderRound {
  id: string;
  createdAt: Date;
  deadline: Date;
  /** When it was last announced: `createdAt`, or later if it was cancelled and reopened. */
  announcedAt: Date;
}

/** The slot a run at `now` belongs to, or null if it is more than an hour after the last one. */
export function slotAt(now: Date): ReminderSlot | null {
  const day = istDay(now);
  for (const hour of REMINDER_HOURS) {
    const late = now.getTime() - istInstant(day, hour).getTime();
    if (late >= -SLOT_EARLY_MS && late <= REMINDER_GRACE_MS) return { day, hour };
  }
  return null;
}

/** `ROUND_REMINDER:2027-01-05:10:<resident>`: one message per person per slot, however often the job runs. */
export function reminderKey(slot: ReminderSlot, residentId: string): string {
  return `ROUND_REMINDER:${istDateLabel(slot.day)}:${slot.hour}:${residentId}`;
}

/** Whether this round is a reason to remind at this slot. */
export function reminderDue(round: ReminderRound, slot: ReminderSlot): 'last-day' | 'regular' | null {
  const sinceAnnounced = istInstant(slot.day, slot.hour).getTime() - releasedAt(round.announcedAt).getTime();
  if (sinceAnnounced < ANNOUNCEMENT_GAP_MS) return null;

  const closes = istDay(round.deadline);
  if (slot.day === closes - 1) return LAST_DAY_HOURS.includes(slot.hour) ? 'last-day' : null;

  const age = slot.day - istDay(round.createdAt);
  if (age <= 0 || age % 2 !== 0 || slot.day >= closes - 2) return null;
  return slot.hour === REMINDER_HOURS[(age / 2 - 1) % REMINDER_HOURS.length] ? 'regular' : null;
}

/** Key of one resident's place in one round, for the `joined` set below. */
export function pledgeKey(roundId: string, residentId: string): string {
  return `${roundId}|${residentId}`;
}

/**
 * The messages of one slot in one society: at most one per resident, naming every open round they
 * have not joined, in the order given (soonest deadline first).
 */
export function planReminders<R extends ReminderRound>(input: {
  slot: ReminderSlot;
  openRounds: readonly R[];
  residentIds: readonly string[];
  /** {@link pledgeKey}s. */
  joined: ReadonlySet<string>;
  /** Residents already reminded today or yesterday: they get last-day reminders only. */
  recentlyReminded: ReadonlySet<string>;
}): Array<{ residentId: string; rounds: [R, ...R[]] }> {
  const due = new Map(input.openRounds.map((round) => [round.id, reminderDue(round, input.slot)]));
  return input.residentIds.flatMap((residentId) => {
    const [first, ...rest] = input.openRounds.filter((round) => !input.joined.has(pledgeKey(round.id, residentId)));
    if (!first) return [];
    const reasons = [first, ...rest].map((round) => due.get(round.id));
    const send = reasons.includes('last-day') || (reasons.includes('regular') && !input.recentlyReminded.has(residentId));
    return send ? [{ residentId, rounds: [first, ...rest] as [R, ...R[]] }] : [];
  });
}

/** When participants hear "closing soon": 10:00 IST on the calendar day before the deadline's. */
export function closingSoonAt(deadline: Date): Date {
  return istInstant(istDay(deadline) - 1, QUIET_UNTIL_HOUR);
}
