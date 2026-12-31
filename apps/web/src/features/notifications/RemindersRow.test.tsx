import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationPreferencesDto } from '@bulk/shared';
import { signIn, signOutAfterTest } from '../../test/session';
import { RemindersRow } from './RemindersRow';
import { fetchPreferences, updatePreferences } from './notifications.api';

vi.mock('./notifications.api', () => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(),
  markRead: vi.fn(),
  fetchPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));
const fetchPreferencesMock = vi.mocked(fetchPreferences);
const updatePreferencesMock = vi.mocked(updatePreferences);

const LINE =
  "Off: no alerts on your phone for group buys you haven't joined, or when a service is due again. New group buys still show under the bell.";

function renderRow() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <RemindersRow />
    </QueryClientProvider>,
  );
}

const toggle = () => screen.getByRole('switch', { name: 'New group buys and reminders' });
const line = () => screen.getByTestId('reminders-line');

/** The switch, once the setting has loaded. */
async function loadedSwitch() {
  await waitFor(() => expect(toggle()).toBeEnabled());
  return toggle();
}

describe('RemindersRow (FEAT-052 AC7)', () => {
  beforeEach(() => {
    fetchPreferencesMock.mockReset();
    updatePreferencesMock.mockReset();
    signIn();
  });

  afterEach(() => {
    signOutAfterTest();
    onlineManager.setOnline(true);
  });

  it.each([true, false])('shows the setting the server holds (%s), and what off means', async (roundReminders) => {
    fetchPreferencesMock.mockResolvedValue({ roundReminders });
    renderRow();
    expect(toggle()).toBeDisabled();
    expect(await loadedSwitch()).toHaveAttribute('aria-checked', String(roundReminders));
    expect(line()).toHaveTextContent(LINE);
  });

  it('moves at once and saves; a second tap while saving is ignored', async () => {
    let saved: (value: NotificationPreferencesDto) => void = () => undefined;
    fetchPreferencesMock.mockResolvedValue({ roundReminders: true });
    updatePreferencesMock.mockImplementation(() => new Promise((resolve) => (saved = resolve)));
    renderRow();
    fireEvent.click(await loadedSwitch());

    await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    await waitFor(() => expect(updatePreferencesMock).toHaveBeenCalledWith({ roundReminders: false }));
    expect(toggle()).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(toggle());

    fetchPreferencesMock.mockResolvedValue({ roundReminders: false });
    await act(async () => saved({ roundReminders: false }));
    await waitFor(() => expect(toggle()).not.toHaveAttribute('aria-busy'));
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(updatePreferencesMock).toHaveBeenCalledTimes(1);
    expect(line()).toHaveTextContent(LINE);
  });

  it('goes back and says so when the save fails, and the next try clears the message', async () => {
    let refuse: (reason: Error) => void = () => undefined;
    fetchPreferencesMock.mockResolvedValue({ roundReminders: true });
    updatePreferencesMock.mockImplementationOnce(() => new Promise((_resolve, reject) => (refuse = reject)));
    renderRow();
    fireEvent.click(await loadedSwitch());
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    await waitFor(() => expect(updatePreferencesMock).toHaveBeenCalledTimes(1));

    // The server cannot be reached for the re-read either: the rollback must not need it.
    fetchPreferencesMock.mockRejectedValue(new Error('down'));
    await act(async () => refuse(new Error('down')));
    await waitFor(() => expect(line()).toHaveTextContent("Couldn't change that just now. Please try again."));
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(toggle()).toBeEnabled();

    fetchPreferencesMock.mockResolvedValue({ roundReminders: false });
    updatePreferencesMock.mockResolvedValue({ roundReminders: false });
    fireEvent.click(toggle());
    await waitFor(() => expect(line()).toHaveTextContent(LINE));
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
  });

  it('when the setting cannot be loaded it offers Retry, never a switch in a made-up position', async () => {
    fetchPreferencesMock.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ roundReminders: true });
    renderRow();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await loadedSwitch()).toHaveAttribute('aria-checked', 'true');
    expect(line()).toHaveTextContent(LINE);
  });

  it('a change made offline keeps its new position and says it is waiting, then sends once', async () => {
    fetchPreferencesMock.mockResolvedValue({ roundReminders: true });
    updatePreferencesMock.mockResolvedValue({ roundReminders: false });
    renderRow();
    const control = await loadedSwitch();
    act(() => onlineManager.setOnline(false));
    fireEvent.click(control);
    await waitFor(() => expect(line()).toHaveTextContent(/as soon as you reconnect/));
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    expect(updatePreferencesMock).not.toHaveBeenCalled();

    fetchPreferencesMock.mockResolvedValue({ roundReminders: false });
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(updatePreferencesMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(line()).toHaveTextContent(LINE));
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });
});
