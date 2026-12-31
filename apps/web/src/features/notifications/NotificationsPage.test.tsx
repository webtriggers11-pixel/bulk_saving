import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotificationDto, Page } from '@bulk/shared';
import { page } from '../../test/page';
import { signIn, signOutAfterTest } from '../../test/session';
import { NotificationBell } from './NotificationBell';
import { NotificationsPage } from './NotificationsPage';
import { fetchNotifications, fetchUnreadCount, markRead } from './notifications.api';

vi.mock('./notifications.api', () => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(),
  markRead: vi.fn(),
  fetchPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));
const fetchNotificationsMock = vi.mocked(fetchNotifications);
const fetchUnreadCountMock = vi.mocked(fetchUnreadCount);
const markReadMock = vi.mocked(markRead);

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

function message(id: string, minutesAgo: number, overrides: Partial<AppNotificationDto> = {}): AppNotificationDto {
  return {
    id,
    title: `Title ${id}`,
    body: `Body ${id}`,
    url: `/rounds?join=round_${id}`,
    createdAt: ago(minutesAgo),
    readAt: null,
    ...overrides,
  };
}

/** The API as the contract states it: pages by cursor, and one POST marks read up to a message. */
function serve(messages: AppNotificationDto[], limit = 20) {
  let inbox = messages;
  fetchNotificationsMock.mockImplementation(async (query = {}) => {
    const start = query.cursor ? inbox.findIndex((item) => item.id === query.cursor) + 1 : 0;
    const items = inbox.slice(start, start + limit);
    const more = start + limit < inbox.length;
    return page(items, { nextCursor: more ? items[items.length - 1].id : null, total: inbox.length });
  });
  fetchUnreadCountMock.mockImplementation(async () => ({ unread: inbox.filter((item) => item.readAt === null).length }));
  markReadMock.mockImplementation(async (upTo) => {
    inbox = inbox.map((item) => (item.readAt === null && item.createdAt <= upTo ? { ...item, readAt: upTo } : item));
    return { unread: inbox.filter((item) => item.readAt === null).length };
  });
  return { arrive: (item: AppNotificationDto) => (inbox = [item, ...inbox]) };
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
}

/** Home is just the bell here: the two share one cache, as they do in the app. */
function renderAt(path: '/' | '/notifications') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<NotificationBell />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const card = (id: string) => screen.getByTestId(`notification-${id}`);
const isMarkedNew = (id: string) => within(card(id)).queryByText('New') !== null;
const goBack = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));

/** Leave the app and come back, which refetches what is on screen. */
function refocus() {
  act(() => focusManager.setFocused(false));
  act(() => focusManager.setFocused(true));
}

/** Let everything already under way finish, before asserting that something did NOT happen. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

beforeEach(() => {
  fetchNotificationsMock.mockReset();
  fetchUnreadCountMock.mockReset();
  markReadMock.mockReset();
  signIn();
});

afterEach(() => {
  signOutAfterTest();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
});

describe('NotificationsPage: the list (FEAT-052 AC8)', () => {
  it('shows each message with its title, body and how long ago, and says which are new', async () => {
    serve([message('a', 3), message('b', 125, { readAt: ago(60) })]);
    renderAt('/notifications');

    expect(await screen.findByTestId('notification-a')).toBeInTheDocument();
    expect(card('a')).toHaveTextContent('Title a');
    expect(card('a')).toHaveTextContent('Body a');
    expect(card('a')).toHaveTextContent('3 min ago');
    expect(card('b')).toHaveTextContent('2 h ago');
    // A word, not only a colour, and part of what a screen reader hears for the link.
    expect(isMarkedNew('a')).toBe(true);
    expect(isMarkedNew('b')).toBe(false);
    expect(screen.getByRole('link', { name: /Title a.*New/ })).toBeInTheDocument();
    expect(screen.queryByTestId('show-more')).not.toBeInTheDocument();
  });

  it('a tap goes to the message url inside the app', async () => {
    serve([message('a', 3)]);
    renderAt('/notifications');
    const link = await screen.findByTestId('notification-a');
    expect(link).toHaveAttribute('href', '/rounds?join=round_a');
    fireEvent.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent('/rounds?join=round_a');
  });

  it('"Show more" appends the next page and goes away on the last one', async () => {
    serve([message('a', 1), message('b', 2), message('c', 3)], 2);
    renderAt('/notifications');
    await screen.findByTestId('notification-a');
    expect(screen.queryByTestId('notification-c')).not.toBeInTheDocument();

    const more = screen.getByTestId('show-more');
    expect(more).toHaveTextContent('Show 1 more notification');
    fireEvent.click(more);

    expect(await screen.findByTestId('notification-c')).toBeInTheDocument();
    expect(card('a')).toBeInTheDocument();
    expect(fetchNotificationsMock).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'b' }));
    expect(screen.queryByTestId('show-more')).not.toBeInTheDocument();
  });

  it('says so when there is nothing yet', async () => {
    serve([]);
    renderAt('/notifications');
    expect(await screen.findByTestId('notifications-empty')).toHaveTextContent('No notifications yet');
    expect(screen.queryByTestId('query-error')).not.toBeInTheDocument();
    await settle();
    expect(markReadMock).not.toHaveBeenCalled(); // nothing was shown, so nothing is read
  });

  it('a failed load says so and recovers with Retry; nothing is marked read meanwhile', async () => {
    serve([message('a', 3)]);
    fetchNotificationsMock.mockRejectedValueOnce(new Error('down'));
    renderAt('/notifications');

    const error = await screen.findByTestId('query-error');
    expect(error).toHaveTextContent("We couldn't load the notifications. Please try again.");
    expect(screen.queryByTestId('notifications-empty')).not.toBeInTheDocument();
    expect(markReadMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('notification-a')).toBeInTheDocument();
    expect(screen.queryByTestId('query-error')).not.toBeInTheDocument();
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
  });

  it('offline on a cold start says it is offline, not that there are none', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    onlineManager.setOnline(false);
    serve([message('a', 3)]);
    renderAt('/notifications');

    expect(await screen.findByTestId('query-error')).toHaveAttribute('data-mode', 'offline-empty');
    expect(screen.queryByTestId('notifications-empty')).not.toBeInTheDocument();
    expect(markReadMock).not.toHaveBeenCalled();
  });

  it('Back leads Home when the page was opened straight from a link', async () => {
    serve([message('a', 3)]);
    renderAt('/notifications');
    await screen.findByTestId('notification-a');
    goBack();
    expect(screen.getByRole('button', { name: /^Notifications/ })).toBeInTheDocument();
  });
});

describe('NotificationsPage: marking as read (FEAT-052 AC8)', () => {
  it('waits for the first page: nothing is marked while it is still loading', async () => {
    serve([message('a', 3)]);
    let land: (value: Page<AppNotificationDto>) => void = () => undefined;
    fetchNotificationsMock.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    renderAt('/notifications');

    expect(screen.getByTestId('notifications-skeleton')).toBeInTheDocument();
    await settle();
    expect(markReadMock).not.toHaveBeenCalled();

    await act(async () => land(page([message('a', 3)])));
    expect(await screen.findByTestId('notification-a')).toBeInTheDocument();
    expect(screen.queryByTestId('notifications-skeleton')).not.toBeInTheDocument();
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
  });

  it('the bell drops at once, and what was unread keeps its mark until the person leaves', async () => {
    serve([message('a', 3), message('b', 10), message('c', 90, { readAt: ago(60) })]);
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await screen.findByTestId('notification-a');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));

    // The rows now come back from the server as read. They were unread when the page opened.
    refocus();
    await waitFor(() => expect(fetchNotificationsMock).toHaveBeenCalledTimes(2));
    await settle();
    expect([isMarkedNew('a'), isMarkedNew('b'), isMarkedNew('c')]).toEqual([true, true, false]);
    expect(markReadMock).toHaveBeenCalledTimes(1);

    // No new answer about the count: the bell must not wait for one to drop.
    fetchUnreadCountMock.mockImplementation(() => new Promise(() => undefined));
    goBack();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();

    // A second visit starts clean, from the very first frame.
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect([isMarkedNew('a'), isMarkedNew('b'), isMarkedNew('c')]).toEqual([false, false, false]);
    await settle();
    expect([isMarkedNew('a'), isMarkedNew('b'), isMarkedNew('c')]).toEqual([false, false, false]);
  });

  it('a message from "Show more" that was unread on opening is marked too, an old one is not', async () => {
    serve([message('a', 1), message('b', 2), message('c', 3), message('d', 90, { readAt: ago(60) })], 2);
    renderAt('/notifications');
    await screen.findByTestId('notification-a');
    // By the time page two is asked for, the server has marked `c` read as well.
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
    await settle();

    fireEvent.click(screen.getByTestId('show-more'));
    await screen.findByTestId('notification-c');
    expect(['a', 'b', 'c', 'd'].map(isMarkedNew)).toEqual([true, true, true, false]);
  });

  it('a message that arrives while the page is open is marked new, then read as well', async () => {
    const server = serve([message('a', 5, { readAt: ago(4) })]);
    renderAt('/notifications');
    await screen.findByTestId('notification-a');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
    await settle();

    server.arrive(message('b', 0));
    refocus();
    await screen.findByTestId('notification-b');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(2));
    await settle();
    expect([isMarkedNew('b'), isMarkedNew('a')]).toEqual([true, false]);
  });

  it('a message that lands between the list and the mark stays unread, and is new next time (V2 P2)', async () => {
    const server = serve([message('a', 5)]);
    const list = fetchNotificationsMock.getMockImplementation()!;
    fetchNotificationsMock.mockImplementationOnce(async (query) => {
      const first = await list(query);
      server.arrive(message('b', 0));
      return first;
    });
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const shown = await screen.findByTestId('notification-a');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
    expect(markReadMock.mock.calls[0][0]).toBe(shown.querySelector('time')?.getAttribute('datetime'));
    await settle();
    expect(screen.queryByTestId('notification-b')).not.toBeInTheDocument();

    goBack();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByTestId('notification-b');
    await settle();
    expect([isMarkedNew('b'), isMarkedNew('a')]).toEqual([true, false]);
  });

  it('if marking fails it stays quiet and the count stays as it was', async () => {
    serve([message('a', 3), message('b', 10)]);
    markReadMock.mockRejectedValue(new Error('down'));
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await screen.findByTestId('notification-a');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
    await settle();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect([isMarkedNew('a'), isMarkedNew('b')]).toEqual([true, true]);
    // One try, not a loop.
    expect(markReadMock).toHaveBeenCalledTimes(1);

    goBack();
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
  });

  it('rows kept from an earlier visit do not count as loaded: a failed reload marks nothing', async () => {
    serve([message('a', 3)]);
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByTestId('notification-a');
    await waitFor(() => expect(markReadMock).toHaveBeenCalledTimes(1));
    await settle();
    goBack();

    fetchNotificationsMock.mockRejectedValue(new Error('down'));
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByTestId('query-error')).toHaveAttribute('data-mode', 'stale');
    expect(card('a')).toBeInTheDocument();
    await settle();
    expect(markReadMock).toHaveBeenCalledTimes(1);
  });
});
