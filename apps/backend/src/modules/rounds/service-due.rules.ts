import { NotificationType } from '@prisma/client';

/**
 * Which "due again" messages go out on one day (FEAT-054, ADR-0064). Pure. Who is due at all is a
 * query (`ServiceDueService`).
 */

/** Sent in this slot (IST) only, after the group-buy reminders. */
export const DUE_HOUR = 10;

/** A due date this many days back is still told, once: the server was off, or another message had the day. */
export const DUE_CATCH_UP_DAYS = 7;

/** What the rules need to know about something due. */
export interface DueCandidate {
  residentId: string;
  serviceId: string;
  /** IST date, `YYYY-MM-DD`. */
  dueOn: string;
}

/** `SERVICE_DUE:<resident>:<service>:2027-06-30`: one message each time a service falls due. */
export function dueKey(due: DueCandidate): string {
  return `${NotificationType.SERVICE_DUE}:${due.residentId}:${due.serviceId}:${due.dueOn}`;
}

/**
 * At most one message per person, for what has been due longest. A second service waits for the
 * next day, within the catch-up. Running it again on the same day gives the same messages, so
 * a retried job can hand on whatever the first run left unsent.
 */
export function planDue<T extends DueCandidate>(input: {
  /** Everything due and not older than the catch-up, longest due first. */
  due: readonly T[];
  /** Told on an earlier day: {@link dueKey}s. */
  toldBefore: ReadonlySet<string>;
  /** Told today: resident → {@link dueKey}. */
  toldToday: ReadonlyMap<string, string>;
  /** Residents who hear about a group buy today, by reminder or announcement. */
  reminded: ReadonlySet<string>;
}): T[] {
  const chosen = new Map<string, T>();
  for (const due of input.due) {
    const key = dueKey(due);
    const today = input.toldToday.get(due.residentId);
    if (chosen.has(due.residentId) || input.toldBefore.has(key)) continue;
    if (today === undefined ? input.reminded.has(due.residentId) : today !== key) continue;
    chosen.set(due.residentId, due);
  }
  return [...chosen.values()];
}
