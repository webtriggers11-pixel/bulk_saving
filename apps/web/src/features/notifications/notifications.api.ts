import type { AppNotificationDto, MarkReadBody, NotificationPreferencesDto, Page, PageQuery, UnreadCountDto } from '@bulk/shared';
import { apiRequest } from '../../lib/api';
import { toQueryString } from '../../lib/filters';

/**
 * In-app notifications (FEAT-052, ADR-0062). The server takes the person from the access
 * token; the client never says whose messages it wants (ADR-0003).
 */

/** GET /notifications: the caller's messages, newest first. */
export function fetchNotifications(page: PageQuery = {}): Promise<Page<AppNotificationDto>> {
  return apiRequest<Page<AppNotificationDto>>(`/notifications${toQueryString(page)}`);
}

/** GET /notifications/unread-count: the number on the bell. */
export function fetchUnreadCount(): Promise<UnreadCountDto> {
  return apiRequest<UnreadCountDto>('/notifications/unread-count');
}

/** POST /notifications/read: marks this message and every older one read, and returns the new count. */
export function markRead(upTo: string): Promise<UnreadCountDto> {
  const body: MarkReadBody = { upTo };
  return apiRequest<UnreadCountDto>('/notifications/read', { method: 'POST', body });
}

/** GET /notifications/preferences. */
export function fetchPreferences(): Promise<NotificationPreferencesDto> {
  return apiRequest<NotificationPreferencesDto>('/notifications/preferences');
}

/** PATCH /notifications/preferences. */
export function updatePreferences(preferences: NotificationPreferencesDto): Promise<NotificationPreferencesDto> {
  return apiRequest<NotificationPreferencesDto>('/notifications/preferences', { method: 'PATCH', body: preferences });
}
