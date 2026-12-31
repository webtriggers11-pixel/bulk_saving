import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOutAfterTest } from '../../test/session';
import { NotificationBell } from './NotificationBell';
import { fetchUnreadCount } from './notifications.api';

vi.mock('./notifications.api', () => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(),
  markRead: vi.fn(),
  fetchPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));
const fetchUnreadCountMock = vi.mocked(fetchUnreadCount);

function renderBell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<NotificationBell />} />
          <Route path="/notifications" element={<p>The list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NotificationBell (FEAT-052)', () => {
  beforeEach(() => {
    fetchUnreadCountMock.mockReset();
    signIn();
  });

  afterEach(() => {
    signOutAfterTest();
    vi.useRealTimers();
    focusManager.setFocused(undefined);
  });

  it.each([
    [1, '1'],
    [9, '9'],
    [10, '9+'],
    [42, '9+'],
  ])('with %i unread it shows "%s", and its name says the real number', async (unread, badge) => {
    fetchUnreadCountMock.mockResolvedValue({ unread });
    renderBell();
    expect(await screen.findByRole('button', { name: `Notifications, ${unread} unread` })).toBeInTheDocument();
    expect(screen.getByTestId('unread-badge')).toHaveTextContent(new RegExp(`^${badge.replace('+', '\\+')}$`));
  });

  it('shows no number when nothing is unread', async () => {
    fetchUnreadCountMock.mockResolvedValue({ unread: 0 });
    const { container } = renderBell();
    await waitFor(() => expect(fetchUnreadCountMock).toHaveBeenCalledTimes(1));
    // Give the answer time to reach the screen before asserting that nothing changed.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(container).toHaveTextContent(/^$/);
  });

  it('a count that fails to load leaves the bell, with no number and no error', async () => {
    fetchUnreadCountMock.mockRejectedValue(new Error('down'));
    const { container } = renderBell();
    await waitFor(() => expect(fetchUnreadCountMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeEnabled();
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container).toHaveTextContent(/^$/);
  });

  it('opens the list', async () => {
    fetchUnreadCountMock.mockResolvedValue({ unread: 2 });
    renderBell();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    expect(screen.getByText('The list')).toBeInTheDocument();
  });

  it('asks again about once a minute while visible, not in the background, and at once on return', async () => {
    vi.useFakeTimers();
    const tick = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    fetchUnreadCountMock.mockResolvedValue({ unread: 1 });
    renderBell();
    await tick(50);
    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
    expect(fetchUnreadCountMock).toHaveBeenCalledTimes(1);

    fetchUnreadCountMock.mockResolvedValue({ unread: 4 });
    await tick(61_000);
    expect(fetchUnreadCountMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Notifications, 4 unread' })).toBeInTheDocument();

    act(() => focusManager.setFocused(false));
    await tick(5 * 60_000);
    expect(fetchUnreadCountMock).toHaveBeenCalledTimes(2);

    fetchUnreadCountMock.mockResolvedValue({ unread: 5 });
    act(() => focusManager.setFocused(true));
    await tick(50);
    expect(fetchUnreadCountMock).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button', { name: 'Notifications, 5 unread' })).toBeInTheDocument();
  });

  it('asks nothing without a session (the moment between signing out and the redirect)', async () => {
    signOutAfterTest();
    renderBell();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(fetchUnreadCountMock).not.toHaveBeenCalled();
  });
});
