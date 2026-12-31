import { useEffect, useRef, useState } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AppNotificationDto, NotificationPreferencesDto, Page, UnreadCountDto } from '@bulk/shared';
import { usePagedQuery, type Paged } from '../../lib/pages';
import { useAuthStore } from '../auth/auth.store';
import { fetchNotifications, fetchPreferences, fetchUnreadCount, markRead, updatePreferences } from './notifications.api';

/** Every sign-out empties the whole query cache (ADR-0015), so these keys carry no person. */
export const notificationKeys = {
  list: ['notifications', 'list'] as const,
  unread: ['notifications', 'unread'] as const,
  preferences: ['notifications', 'preferences'] as const,
};

/** How often the bell asks again. React Query pauses it while the app is in the background. */
const UNREAD_REFETCH_MS = 60_000;

/**
 * The bell and the Profile row are on screen when someone signs out. Without a session they
 * must not ask again in the moment before the redirect.
 */
function useSignedIn(): boolean {
  return useAuthStore((state) => state.status === 'authenticated');
}

/** The number on the bell: asked on mount, when the app regains focus, and once a minute. */
export function useUnreadCount(): UseQueryResult<UnreadCountDto> {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: fetchUnreadCount,
    enabled: useSignedIn(),
    refetchOnWindowFocus: true,
    refetchInterval: UNREAD_REFETCH_MS,
  });
}

/**
 * Marks read up to the newest message on screen (its `createdAt`), so one that has just arrived
 * and was never shown stays unread. A failure is silent and changes nothing, so the count stays true.
 */
function useMarkRead(): UseMutationResult<UnreadCountDto, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markRead,
    onSuccess: async (count, upTo) => {
      // A count asked for before the write would bring the old number back.
      await queryClient.cancelQueries({ queryKey: notificationKeys.unread });
      // Updaters, not values: after a sign-out there is no entry, and this must not make one.
      queryClient.setQueryData<UnreadCountDto>(notificationKeys.unread, (old) => old && count);
      // So the next visit does not open on old marks. The same values the server just wrote.
      queryClient.setQueryData<InfiniteData<Page<AppNotificationDto>>>(
        notificationKeys.list,
        (old) =>
          old && {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => (item.readAt === null && item.createdAt <= upTo ? { ...item, readAt: upTo } : item)),
            })),
          },
      );
    },
  });
}

/** When the oldest unread message was created, or null. ISO times in UTC sort as text. */
function oldestUnread(items: AppNotificationDto[]): string | null {
  return items.reduce<string | null>(
    (oldest, item) => (item.readAt === null && (oldest === null || item.createdAt < oldest) ? item.createdAt : oldest),
    null,
  );
}

export interface NotificationList extends Paged<AppNotificationDto> {
  /** Was this message unread when the person opened the page? True until they leave. */
  isNew: (item: AppNotificationDto) => boolean;
}

/**
 * One visit to the list. It marks what is there read once the first page has loaded, and it
 * remembers what was unread before that.
 *
 * The memory is one server time: when the oldest unread message was created. A read covers
 * everything up to the newest message shown and is stamped with THAT message's time, so every
 * earlier visit's `readAt` is before it and this visit's is not. That also covers rows from "Show
 * more", which arrive already marked read, and it never uses the phone's clock.
 */
export function useNotificationList(): NotificationList {
  const query = usePagedQuery({
    queryKey: notificationKeys.list,
    fetchPage: fetchNotifications,
    refetchOnWindowFocus: true,
  });
  const { mutate: markReadUpTo } = useMarkRead();
  const { data } = query;
  // Fetched for THIS visit. Rows cached from an earlier one are on screen while it is still
  // fetching, and marking then would lose the marks of whatever arrived in between.
  const loaded = data !== undefined && query.fetchStatus === 'idle' && !query.isError;

  const [unreadSince, setUnreadSince] = useState<string | null>(null);
  const oldest = loaded ? oldestUnread(data) : null;
  if (oldest !== null && (unreadSince === null || oldest < unreadSince)) setUnreadSince(oldest);

  // Once per visit, then again only if a later load still has something unread: a message that
  // arrived while the page was open, or an earlier try that failed.
  const marked = useRef(false);
  const hasUnread = oldest !== null;
  const newest = loaded ? data[0]?.createdAt : undefined;
  useEffect(() => {
    if (newest === undefined || (marked.current && !hasUnread)) return;
    marked.current = true;
    markReadUpTo(newest);
  }, [newest, hasUnread, markReadUpTo]);

  return {
    ...query,
    isNew: (item) => item.readAt === null || (unreadSince !== null && item.readAt >= unreadSince),
  };
}

/** The person's notification settings, kept on the server (not this phone's push permission). */
export function useNotificationPreferences(): UseQueryResult<NotificationPreferencesDto> {
  return useQuery({
    queryKey: notificationKeys.preferences,
    queryFn: fetchPreferences,
    enabled: useSignedIn(),
  });
}

/** Turns group-buy reminders on or off. The switch moves at once and goes back if the save fails. */
export function useSaveReminders(): UseMutationResult<
  NotificationPreferencesDto,
  Error,
  boolean,
  { previous: NotificationPreferencesDto | undefined }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (roundReminders: boolean) => updatePreferences({ roundReminders }),
    onMutate: async (roundReminders) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.preferences });
      const previous = queryClient.getQueryData<NotificationPreferencesDto>(notificationKeys.preferences);
      queryClient.setQueryData<NotificationPreferencesDto>(notificationKeys.preferences, (old) => old && { ...old, roundReminders });
      return { previous };
    },
    onError: (_error, _on, context) => {
      queryClient.setQueryData<NotificationPreferencesDto>(notificationKeys.preferences, (old) => old && context?.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.preferences });
    },
  });
}
