/**
 * Calendar arithmetic in Indian time (FEAT-052, ADR-0062). The product is India-only (BRIEF), and
 * India has one timezone with no daylight saving, so IST is a fixed offset from UTC.
 */
const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const IST_OFFSET_MS = 5.5 * HOUR_MS;

/** The IST calendar date of an instant, as a day number: consecutive dates differ by 1. */
export function istDay(at: Date): number {
  return Math.floor((at.getTime() + IST_OFFSET_MS) / DAY_MS);
}

/** The instant of `hour`:00 IST on a day from {@link istDay}. */
export function istInstant(day: number, hour = 0): Date {
  return new Date(day * DAY_MS + hour * HOUR_MS - IST_OFFSET_MS);
}

/** `2026-12-31` for a day from {@link istDay}. */
export function istDateLabel(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}
