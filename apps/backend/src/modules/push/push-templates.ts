import type { Accent, PushPayload } from '@bulk/shared';
import { NotificationType } from '@prisma/client';
import { istDay, istInstant } from '../../common/ist';
import { QUIET_FROM_HOUR } from '../notifications/notification-delivery';

/**
 * What each round event looks like as a push (FEAT-020, ADR-0032). The BODY is the
 * message the outbox already rendered for that resident (ADR-0013 — no OTP, token or
 * phone number in it); this adds the title, where a tap goes, and the tag that collapses
 * repeats so one round never stacks five notifications.
 *
 * The title is written per event, and the icon follows the device's accent (FEAT-019),
 * so the notification arrives in the colour the person chose.
 */
const EVENT: Record<NotificationType, { title: string; url: string; urgency: 'normal' | 'high' }> = {
  [NotificationType.ROUND_JOINED]: { title: "You're in ✓", url: '/rounds', urgency: 'normal' },
  [NotificationType.ROUND_CLOSING_SOON]: { title: 'Closing soon ⏳', url: '/rounds', urgency: 'high' },
  [NotificationType.ROUND_CLOSED_MET]: { title: 'It’s going ahead 🎉', url: '/my-requests', urgency: 'high' },
  [NotificationType.ROUND_CLOSED_EXPIRED]: { title: 'Round closed', url: '/my-requests', urgency: 'normal' },
  [NotificationType.ROUND_ASSIGNED]: { title: 'Vendor confirmed 🛠️', url: '/my-requests', urgency: 'normal' },
  [NotificationType.ROUND_DELIVERED]: { title: 'Job done — how was it? ⭐', url: '/my-requests', urgency: 'normal' },
  [NotificationType.ROUND_CANCELLED]: { title: 'Round cancelled', url: '/my-requests', urgency: 'high' },
  [NotificationType.ROUND_REOPENED]: { title: 'Open again ✨', url: '/rounds', urgency: 'high' },
  [NotificationType.SERVICE_ASK_OPENED]: { title: 'You asked — you’re in ✨', url: '/rounds', urgency: 'high' },
  [NotificationType.ROUND_OPENED]: { title: 'New group buy 🛒', url: '/rounds', urgency: 'normal' },
  [NotificationType.ROUND_REMINDER]: { title: 'Still time to join ⏳', url: '/rounds', urgency: 'normal' },
  // Home, where the card asks for it or opens the group buy (FEAT-054).
  [NotificationType.SERVICE_DUE]: { title: 'Due again 🔧', url: '/', urgency: 'normal' },
};

/** Types about one round a resident can join or change: a tap opens that round's sheet (FEAT-022, FEAT-052). */
const OPENS_ITS_ROUND: ReadonlySet<NotificationType> = new Set([
  NotificationType.SERVICE_ASK_OPENED,
  NotificationType.ROUND_OPENED,
  NotificationType.ROUND_REMINDER,
]);

/** Title and tap target of a message, for the push and for the in-app list alike. */
export function headlineFor(notification: { type: NotificationType; roundId: string | null }): {
  title: string;
  url: string;
} {
  const { title, url } = EVENT[notification.type];
  return {
    title,
    url: notification.roundId && OPENS_ITS_ROUND.has(notification.type) ? `/rounds?join=${notification.roundId}` : url,
  };
}

/** How long a push may wait for an offline device before the push service drops it. */
export const PUSH_TTL_SECONDS = 24 * 60 * 60;

/**
 * That long for most messages. A reminder, or "due again" (FEAT-054), is about today, so a phone that is off gets it only until
 * quiet hours begin (FEAT-052): not at midnight, and not after the round has closed. An
 * announcement keeps the full day, or someone whose phone is off that evening would never get it.
 */
export function pushTtlSeconds(type: NotificationType, now: Date): number {
  if (type !== NotificationType.ROUND_REMINDER && type !== NotificationType.SERVICE_DUE) return PUSH_TTL_SECONDS;
  const untilQuiet = istInstant(istDay(now), QUIET_FROM_HOUR).getTime() - now.getTime();
  return Math.max(0, Math.floor(untilQuiet / 1_000));
}

export function pushFor(
  notification: { type: NotificationType; body: string; roundId: string | null },
  accent: Accent,
): { payload: PushPayload; urgency: 'normal' | 'high' } {
  return {
    urgency: EVENT[notification.type].urgency,
    payload: {
      ...headlineFor(notification),
      body: notification.body,
      tag: notification.roundId ? `round:${notification.roundId}` : `event:${notification.type}`,
      accent,
      icon: `/push/icon-${accent}.png`,
      badge: '/push/badge.png',
    },
  };
}
