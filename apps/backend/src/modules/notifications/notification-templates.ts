import { NotificationType } from '@prisma/client';
import { istDateLabel, istDay } from '../../common/ist';
import { type UnitLabelled, formatUnits, unitLabelFor } from '../rounds/units';

/**
 * SMS bodies for the round lifecycle (FEAT-006, ADR-0013). Pure functions: no
 * I/O, no Nest, no Prisma access — everything they need is passed in, which is
 * what lets the outbox render a body inside the staging transaction.
 *
 * Rules enforced here (asserted by the spec tests):
 *  - a body NEVER contains an OTP, a token, or a phone number — none of those
 *    are even reachable from {@link TemplateInput};
 *  - a body stays within {@link MAX_SMS_LENGTH}, so a long service name can
 *    never produce a message the provider would split or reject;
 *  - a body promises only what the system actually sends. There is no scheduling
 *    message, so no template may imply one (V2 P1-3).
 */

/** Hard cap on a rendered body. Long inputs are truncated, never dropped. */
export const MAX_SMS_LENGTH = 320;

/** Product name used as the message prefix, so a resident knows who is texting. */
const SENDER = 'BulkSaving';

/** The body as shown inside the app, where "BulkSaving: " in front of every line says nothing. */
export function withoutSender(body: string): string {
  const prefix = `${SENDER}: `;
  return body.startsWith(prefix) ? body.slice(prefix.length) : body;
}

/** Timezone every deadline is rendered in — the product is India-only (BRIEF). */
const TIMEZONE = 'Asia/Kolkata';

/** A round, reduced to what a message may mention. Deliberately has no resident data. */
export interface RoundForMessage extends UnitLabelled {
  serviceName: string;
  deadline: Date;
}

/**
 * Per-type render input. A discriminated union rather than one optional-field
 * bag, so a caller physically cannot render "vendor assigned" without a vendor.
 */
export type TemplateInput =
  | {
      type: typeof NotificationType.ROUND_JOINED;
      round: RoundForMessage;
      /** The resident's own pledged units. */
      units: number;
      /** Price per unit at the round's current tier, or null before any tier is met. */
      currentPrice: number | null;
    }
  | {
      type: typeof NotificationType.ROUND_CLOSING_SOON;
      round: RoundForMessage;
      units: number;
      /** Authoritative units pledged across the round. */
      unitsCount: number;
      /** Lowest tier threshold — the target that unlocks a price. Null if the round has no tiers. */
      target: number | null;
      currentPrice: number | null;
      /** The next threshold that would unlock a better price, or null if none is left. */
      nextTier: { threshold: number; price: number } | null;
    }
  | {
      type: typeof NotificationType.ROUND_CLOSED_MET;
      round: RoundForMessage;
      units: number;
      currentPrice: number | null;
    }
  | { type: typeof NotificationType.ROUND_CLOSED_EXPIRED; round: RoundForMessage }
  | {
      type: typeof NotificationType.ROUND_ASSIGNED;
      round: RoundForMessage;
      vendorName: string;
      /** Negotiated ₹ per unit. */
      finalPrice: number;
      units: number;
    }
  | { type: typeof NotificationType.ROUND_DELIVERED; round: RoundForMessage }
  | { type: typeof NotificationType.ROUND_CANCELLED; round: RoundForMessage }
  /** FEAT-039: a cancelled round the resident had pledged to is open again; the pledge stands. */
  | { type: typeof NotificationType.ROUND_REOPENED; round: RoundForMessage; units: number }
  /** FEAT-022, FEAT-050: the round a resident asked for has opened, and they are in it. */
  | { type: typeof NotificationType.SERVICE_ASK_OPENED; round: RoundForMessage; units: number }
  /** FEAT-052: a group buy opened in the resident's society. `bestPrice` = its cheapest tier. */
  | { type: typeof NotificationType.ROUND_OPENED; round: RoundForMessage; bestPrice: number | null }
  /** FEAT-052: open group buys the resident has not joined, soonest deadline first (at least one). */
  | { type: typeof NotificationType.ROUND_REMINDER; rounds: [RoundForMessage, ...RoundForMessage[]] }
  /** FEAT-054: a service the resident had before is due again. */
  | { type: typeof NotificationType.SERVICE_DUE; serviceName: string; lastDoneAt: Date };

/** `700` -> `₹700`. Integer rupees throughout (ADR-0012). */
function rupees(amount: number): string {
  return `₹${amount}`;
}

/**
 * `2 rooms` / `1 AC unit` — the SERVICE'S word for its unit (FEAT-010, ADR-0019).
 * Units are the threshold currency, not people (CLAUDE.md); before this, every message
 * said "unit", which is meaningless for a service measured by room or area.
 */
function units(count: number, round: RoundForMessage): string {
  return formatUnits(count, round);
}

/** The singular label, for "₹700/room". */
function per(round: RoundForMessage): string {
  return unitLabelFor(round);
}

/**
 * Month names are OURS, not ICU's: `month: 'short'` is data that changes between
 * ICU versions (Node 24 renders September as "Sept", Node 20 as "Sep"), which
 * would silently reword live SMS on a runtime upgrade.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Deadline in IST, e.g. `18 Sep, 11:30 pm`. Fixed locale + timezone so the text
 * is identical on a dev laptop, in CI, and on a server in any region.
 */
export function formatDeadline(deadline: Date): string {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: TIMEZONE,
    day: 'numeric',
    month: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(deadline);
  const get = (t: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === t)?.value ?? '';
  const month = MONTHS[Number(get('month')) - 1] ?? get('month');
  const dayPeriod = get('dayPeriod').toLowerCase().replace(/\s/g, '');
  return `${get('day')} ${month}, ${get('hour')}:${get('minute')} ${dayPeriod}`;
}

/** A date in IST, e.g. `30 Jun 2026`. */
function formatDate(at: Date): string {
  const [year, month, day] = istDateLabel(istDay(at)).split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** Truncate to {@link MAX_SMS_LENGTH}, keeping a visible ellipsis. */
function clamp(body: string): string {
  return body.length <= MAX_SMS_LENGTH ? body : `${body.slice(0, MAX_SMS_LENGTH - 1)}…`;
}

function joined(input: Extract<TemplateInput, { type: 'ROUND_JOINED' }>): string {
  const price =
    input.currentPrice === null ? '' : ` at ${rupees(input.currentPrice)}/${per(input.round)}`;
  return (
    `${SENDER}: You're in — ${units(input.units, input.round)} of ${input.round.serviceName}${price}. ` +
    `The round closes ${formatDeadline(input.round.deadline)}. ` +
    `More neighbours joining means a lower price for everyone.`
  );
}

function closingSoon(input: Extract<TemplateInput, { type: 'ROUND_CLOSING_SOON' }>): string {
  const deadline = formatDeadline(input.round.deadline);
  const gap = input.target === null ? 0 : Math.max(0, input.target - input.unitsCount);

  // Progress: once the target is met the "x of y" fraction is nonsense (an
  // over-subscribed round would read "12 of 5"), so it is dropped.
  let progress: string;
  if (input.target === null) {
    progress = `${units(input.unitsCount, input.round)} pledged so far.`;
  } else if (gap > 0) {
    // Both counts go through formatUnits (V2 P1-E): interpolating the plural raw
    // rendered "1 rooms" whenever the first tier threshold was 1, which is allowed —
    // and "1 flats" is the exact failure ADR-0019 exists to prevent, in the one
    // channel it was written for.
    const target = units(input.target, input.round);
    progress =
      `${input.unitsCount} of ${target} pledged — ${units(gap, input.round)} to go. ` +
      `If the round doesn't reach ${target} by then, it won't go ahead.`;
  } else {
    const price =
      input.currentPrice === null ? '' : ` at ${rupees(input.currentPrice)}/${per(input.round)}`;
    progress = `${units(input.unitsCount, input.round)} pledged — the target is met${price}.`;
  }

  // Only ask for more neighbours when there is actually a better price to unlock.
  const invite = input.nextTier
    ? ` ${units(Math.max(1, input.nextTier.threshold - input.unitsCount), input.round)} more unlock ` +
      `${rupees(input.nextTier.price)}/${per(input.round)} — invite a neighbour.`
    : '';

  return `${SENDER}: ${input.round.serviceName} closes ${deadline}. ${progress}${invite}`;
}

function closedMet(input: Extract<TemplateInput, { type: 'ROUND_CLOSED_MET' }>): string {
  // The tier price is INDICATIVE: the amount actually owed is the admin's
  // negotiated finalPrice, quoted in the ROUND_ASSIGNED message. Saying so here
  // stops the two SMS contradicting each other (V2 P1-2).
  const indicative =
    input.currentPrice === null
      ? ''
      : ` At today's ${rupees(input.currentPrice)}/${per(input.round)} that's about ` +
        `${rupees(input.currentPrice * input.units)} for your ${units(input.units, input.round)} — ` +
        `we'll confirm the final amount when a vendor is assigned.`;
  return (
    `${SENDER}: Target reached! The ${input.round.serviceName} round has closed.${indicative} ` +
    `We'll text you when a vendor is assigned.`
  );
}

function closedExpired(input: Extract<TemplateInput, { type: 'ROUND_CLOSED_EXPIRED' }>): string {
  return (
    `${SENDER}: The ${input.round.serviceName} round closed without reaching its target, ` +
    `so it won't go ahead and there's nothing to pay.`
  );
}

function assigned(input: Extract<TemplateInput, { type: 'ROUND_ASSIGNED' }>): string {
  return (
    `${SENDER}: ${input.vendorName} is scheduled for ${input.round.serviceName}. ` +
    `Your ${units(input.units, input.round)} at ${rupees(input.finalPrice)}/${per(input.round)} = ` +
    `${rupees(input.finalPrice * input.units)}, payable to the vendor on completion.`
  );
}

function delivered(input: Extract<TemplateInput, { type: 'ROUND_DELIVERED' }>): string {
  // The rating ask was removed in FEAT-006 because nothing delivered it. FEAT-007
  // ships rating, so it is now a promise the product actually keeps.
  return (
    `${SENDER}: Your ${input.round.serviceName} job is marked complete. ` +
    `Open BulkSaving to rate it out of 5 — it's how we hold vendors to their price and quality.`
  );
}

function cancelled(input: Extract<TemplateInput, { type: 'ROUND_CANCELLED' }>): string {
  return (
    `${SENDER}: The ${input.round.serviceName} round has been cancelled and there's nothing to pay. ` +
    `Sorry for the change.`
  );
}

function reopened(input: Extract<TemplateInput, { type: 'ROUND_REOPENED' }>): string {
  return (
    `${SENDER}: Good news — the ${input.round.serviceName} round is open again until ${formatDeadline(input.round.deadline)}. ` +
    `Your pledge of ${units(input.units, input.round)} still stands; open BulkSaving to change or leave it before then.`
  );
}

function askOpened(input: Extract<TemplateInput, { type: 'SERVICE_ASK_OPENED' }>): string {
  return (
    `${SENDER}: You asked, and it is open — you're in the ${input.round.serviceName} group buy with ${units(input.units, input.round)}. ` +
    `Change it or leave before ${formatDeadline(input.round.deadline)}; the more neighbours join, the lower the price.`
  );
}

function opened(input: Extract<TemplateInput, { type: 'ROUND_OPENED' }>): string {
  const price = input.bestPrice === null ? '' : `, as low as ${rupees(input.bestPrice)}/${per(input.round)} if enough neighbours join`;
  return (
    `${SENDER}: The ${input.round.serviceName} group buy is open in your society${price}. ` +
    `Join before ${formatDeadline(input.round.deadline)}.`
  );
}

function reminder(input: Extract<TemplateInput, { type: 'ROUND_REMINDER' }>): string {
  const [first, ...rest] = input.rounds;
  const closes = formatDeadline(first.deadline);
  if (rest.length === 0) {
    return (
      `${SENDER}: The ${first.serviceName} group buy in your society closes ${closes}, and you haven't joined yet. ` +
      `The more neighbours join, the lower the price.`
    );
  }
  const names = input.rounds.map((r) => r.serviceName);
  const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${SENDER}: ${names.length} group buys you haven't joined: ${list}. The first closes ${closes}.`;
}

function serviceDue(input: Extract<TemplateInput, { type: 'SERVICE_DUE' }>): string {
  return (
    `${SENDER}: ${input.serviceName} is due again. You last had it done on ${formatDate(input.lastDoneAt)}. ` +
    `Open the app to get it done with your neighbours.`
  );
}

/**
 * Render the SMS body for a staged notification. Total function over
 * {@link NotificationType}: adding an enum member without a template is a
 * compile error, not a silently empty message.
 */
export function renderNotification(input: TemplateInput): string {
  switch (input.type) {
    case NotificationType.ROUND_JOINED:
      return clamp(joined(input));
    case NotificationType.ROUND_CLOSING_SOON:
      return clamp(closingSoon(input));
    case NotificationType.ROUND_CLOSED_MET:
      return clamp(closedMet(input));
    case NotificationType.ROUND_CLOSED_EXPIRED:
      return clamp(closedExpired(input));
    case NotificationType.ROUND_ASSIGNED:
      return clamp(assigned(input));
    case NotificationType.ROUND_DELIVERED:
      return clamp(delivered(input));
    case NotificationType.ROUND_CANCELLED:
      return clamp(cancelled(input));
    case NotificationType.SERVICE_ASK_OPENED:
      return clamp(askOpened(input));
    case NotificationType.ROUND_REOPENED:
      return clamp(reopened(input));
    case NotificationType.ROUND_OPENED:
      return clamp(opened(input));
    case NotificationType.ROUND_REMINDER:
      return clamp(reminder(input));
    case NotificationType.SERVICE_DUE:
      return clamp(serviceDue(input));
  }
}
