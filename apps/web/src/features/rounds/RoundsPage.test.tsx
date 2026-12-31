import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { onlineManager } from '@tanstack/react-query';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundDto } from '@bulk/shared';
import { RoundsPage } from './RoundsPage';
import { formatClosingDate } from './formatCountdown';
import { fetchRounds, joinRound, leaveRound, updatePledge } from './rounds.api';
import { fetchUnreadCount } from '../notifications/notifications.api';
import { page } from '../../test/page';
import { signIn, signOutAfterTest } from '../../test/session';

// Mock the whole API module so the hooks resolve against these fakes, never fetch.
vi.mock('./rounds.api', () => ({
  fetchRounds: vi.fn(),
  joinRound: vi.fn(),
  updatePledge: vi.fn(),
  leaveRound: vi.fn(),
}));

// FEAT-052: the bell in the header asks for its count.
vi.mock('../notifications/notifications.api', () => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(async () => ({ unread: 0 })),
  markRead: vi.fn(),
  fetchPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));

const fetchRoundsMock = vi.mocked(fetchRounds);
const joinRoundMock = vi.mocked(joinRound);
const updatePledgeMock = vi.mocked(updatePledge);
const leaveRoundMock = vi.mocked(leaveRound);

const openRound: RoundDto = {
  id: 'round_1',
  service: { id: 'svc_1', name: 'AC Servicing', slug: 'ac-servicing', category: 'Appliances', unitLabel: 'AC unit', unitLabelPlural: 'AC units', unitDescription: null },
  status: 'OPEN',
  unitsCount: 6,
  currentPrice: 900,
  nextTier: { threshold: 10, price: 700 },
  deadline: '2026-09-24T12:00:00.000Z',
  tiers: [
    { threshold: 5, price: 900 },
    { threshold: 10, price: 700 },
  ],
  myUnits: 0,
  finalPrice: null,
  cancelReason: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/rounds']}>
        <RoundsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RoundsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('below the first tier, says the round GOES AHEAD there — not that it "unlocks" the price already shown (CHORE-010)', async () => {
    fetchRoundsMock.mockResolvedValue(page([
      { ...openRound, unitsCount: 2, currentPrice: 900, nextTier: { threshold: 5, price: 900 } },
    ]));
    renderPage();

    const line = await screen.findByTestId('next-tier-round_1');
    expect(line).toHaveTextContent('Goes ahead at 5 AC units');
    expect(line).not.toHaveTextContent('Unlocks');
  });

  it('renders a round with service name, current price, unit count and the next-tier hint', async () => {
    fetchRoundsMock.mockResolvedValue(page([openRound]));
    renderPage();

    await waitFor(() => expect(screen.getByText('AC Servicing')).toBeInTheDocument());
    expect(screen.getByText('Appliances')).toBeInTheDocument();
    // Current price in ₹ (Indian locale, no decimals).
    expect(screen.getByTestId('price-round_1')).toHaveTextContent('₹900');
    // Live unit count toward the tier, in the SERVICE'S unit (FEAT-010).
    expect(screen.getByTestId('units-count-round_1')).toHaveTextContent('6 AC units pledged');
    // "unlocks ₹X at N <units>" hint from nextTier.
    expect(screen.getByTestId('next-tier-round_1')).toHaveTextContent('Unlocks ₹700 at 10 AC units');
    expect(screen.getByTestId('round-card')).toBeInTheDocument();
  });

  it('shows the closing date, highlighted, next to the countdown (FEAT-040)', async () => {
    const deadline = new Date(Date.now() + 3 * 86_400_000 + 3_600_000).toISOString();
    fetchRoundsMock.mockResolvedValue(page([{ ...openRound, deadline }]));
    renderPage();
    const chip = await screen.findByTestId('closing-date-round_1');
    expect(chip).toHaveTextContent(formatClosingDate(deadline));
    expect(chip).toHaveTextContent(/^Closes /);
    expect(screen.getByTestId('closing-round_1')).toHaveTextContent('Closes in 3 days');
  });

  it('joins with the chosen units and refetches the list', async () => {
    fetchRoundsMock.mockResolvedValue(page([openRound]));
    joinRoundMock.mockResolvedValue({ ...openRound, myUnits: 3, unitsCount: 9 });
    renderPage();

    // FEAT-016: the card's Join opens the pledge sheet; the sheet commits.
    fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
    expect(screen.getByRole('dialog', { name: 'Join AC Servicing' })).toBeInTheDocument();

    // Choose 3 units, then join.
    fireEvent.change(screen.getByTestId('units-input-round_1'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('join-round_1'));

    // The mutation is called with the round id and the chosen units.
    await waitFor(() => expect(joinRoundMock).toHaveBeenCalledWith('round_1', 3));
    // Success invalidates ['rounds'] → the list refetches (initial + post-join).
    await waitFor(() => expect(fetchRoundsMock).toHaveBeenCalledTimes(2));
  });

  it('shows the empty state when there are no open rounds', async () => {
    fetchRoundsMock.mockResolvedValue(page([]));
    renderPage();

    await waitFor(() => expect(screen.getByTestId('rounds-empty')).toBeInTheDocument());
    expect(screen.getByText(/No open rounds in your society yet/i)).toBeInTheDocument();
    expect(screen.queryByTestId('round-card')).not.toBeInTheDocument();
  });

  describe('the pledge sheet (FEAT-016)', () => {
    it('stepping costs nothing — nothing is sent until the one action is pressed', async () => {
      fetchRoundsMock.mockResolvedValue(page([openRound]));
      renderPage();
      fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
      fireEvent.click(screen.getByTestId('increment-round_1'));
      fireEvent.click(screen.getByTestId('increment-round_1'));
      expect(joinRoundMock).not.toHaveBeenCalled();
      expect(screen.getByTestId('join-round_1')).toHaveTextContent('Join with 3 AC units');
    });

    it('previews what the chosen number costs — today, and at the next, cheaper tier', async () => {
      fetchRoundsMock.mockResolvedValue(page([{ ...openRound, currentPrice: 900, nextTier: { threshold: 10, price: 700 } }]));
      renderPage();
      fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
      fireEvent.change(screen.getByTestId('units-input-round_1'), { target: { value: '2' } });
      const preview = screen.getByTestId('pledge-preview-round_1');
      expect(preview).toHaveTextContent('₹1,800'); // 2 × ₹900
      expect(preview).toHaveTextContent('₹1,400'); // 2 × ₹700
      expect(preview).toHaveTextContent('At 10 AC units');
    });

    it('a pledged resident changes it from the same sheet, and cannot "update" to the same number', async () => {
      fetchRoundsMock.mockResolvedValue(page([{ ...openRound, myUnits: 2 }]));
      updatePledgeMock.mockResolvedValue({ ...openRound, myUnits: 3 });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
      expect(screen.getByTestId('update-round_1')).toBeDisabled();
      fireEvent.click(screen.getByTestId('increment-round_1'));
      fireEvent.click(screen.getByTestId('update-round_1'));
      await waitFor(() => expect(updatePledgeMock).toHaveBeenCalledWith('round_1', 3));
    });

    it('leaving is in the sheet, and the sheet closes once the server agrees', async () => {
      fetchRoundsMock.mockResolvedValue(page([{ ...openRound, myUnits: 2 }]));
      leaveRoundMock.mockResolvedValue(undefined as never);
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
      fireEvent.click(screen.getByTestId('leave-round_1'));
      // FEAT-024: it asks first.
      fireEvent.click(screen.getByTestId('confirm-yes'));
      await waitFor(() => expect(leaveRoundMock).toHaveBeenCalledWith('round_1'));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('leaving asks first; backing out runs nothing and keeps the pledge sheet open (FEAT-024)', async () => {
      fetchRoundsMock.mockResolvedValue(page([{ ...openRound, myUnits: 2 }]));
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
      fireEvent.click(screen.getByTestId('leave-round_1'));
      expect(screen.getByRole('dialog', { name: 'Leave this round?' })).toBeInTheDocument();
      expect(leaveRoundMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('confirm-keep'));
      expect(screen.queryByRole('dialog', { name: 'Leave this round?' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Your pledge' })).toBeInTheDocument();
      // A mutation reaches the API after microtasks — give it the chance, THEN assert (V2 r2 P2).
      await act(async () => {
        await Promise.resolve();
      });
      expect(leaveRoundMock).not.toHaveBeenCalled();
    });

    it('offline, a confirmed leave says it is waiting — and can still be backed out of (V2 P1)', async () => {
      fetchRoundsMock.mockResolvedValue(page([{ ...openRound, myUnits: 2 }]));
      leaveRoundMock.mockResolvedValue(undefined as never);
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
      fireEvent.click(screen.getByTestId('leave-round_1'));
      act(() => {
        onlineManager.setOnline(false);
      });
      try {
        fireEvent.click(screen.getByTestId('confirm-yes'));
        // Both the confirm and the opener behind it say they are waiting; check the confirm.
        await waitFor(() => expect(screen.getByTestId('confirm-yes')).toHaveTextContent('Waiting for a connection…'));
        expect(screen.getByTestId('confirm-yes')).toBeDisabled();
        expect(leaveRoundMock).not.toHaveBeenCalled();
        // Escape dismisses it too (the Sheet contract); the mutation stays queued.
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog', { name: 'Leave this round?' })).not.toBeInTheDocument();
        expect(leaveRoundMock).not.toHaveBeenCalled();
        // Back online, the queued leave completes once.
        act(() => {
          onlineManager.setOnline(true);
        });
        await waitFor(() => expect(leaveRoundMock).toHaveBeenCalledTimes(1));
      } finally {
        act(() => {
          onlineManager.setOnline(true);
        });
      }
    });

    it('each opening starts from what is pledged now — an abandoned draft does not come back', async () => {
      fetchRoundsMock.mockResolvedValue(page([openRound]));
      renderPage();
      fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
      fireEvent.click(screen.getByTestId('increment-round_1'));
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      fireEvent.click(screen.getByTestId('pledge-open-round_1'));
      expect(screen.getByTestId('units-input-round_1')).toHaveValue(1);
    });

    it('a pledge queued OFFLINE still says so on the card once the sheet is closed (FEAT-016 V2 P2-3)', async () => {
      fetchRoundsMock.mockResolvedValue(page([openRound]));
      renderPage();
      fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
      onlineManager.setOnline(false);
      fireEvent.click(screen.getByTestId('join-round_1'));
      await screen.findByTestId('pledge-paused');
      fireEvent.keyDown(document.body, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByTestId('pledge-paused')).toBeInTheDocument();
      onlineManager.setOnline(true);
    });

    it('a queued pledge the server later refuses says so on the card (V2 round 2)', async () => {
      fetchRoundsMock.mockResolvedValue(page([openRound]));
      joinRoundMock.mockRejectedValue(new Error('round closed'));
      renderPage();
      fireEvent.click(await screen.findByTestId('pledge-open-round_1'));
      onlineManager.setOnline(false);
      fireEvent.click(screen.getByTestId('join-round_1'));
      await screen.findByTestId('pledge-paused');
      fireEvent.keyDown(document.body, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      onlineManager.setOnline(true);
      expect(await screen.findByText(/Couldn.t update your pledge/)).toBeInTheDocument();
    });
  });
});

describe('RoundsPage header (FEAT-052)', () => {
  afterEach(() => {
    signOutAfterTest();
  });

  it('has the bell with its count, next to Back', async () => {
    signIn();
    vi.mocked(fetchUnreadCount).mockResolvedValueOnce({ unread: 2 });
    fetchRoundsMock.mockResolvedValue(page([openRound]));
    renderPage();
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    const header = screen.getByRole('heading', { name: 'Group buys' }).closest('header');
    expect(header).toContainElement(bell);
    expect(header).toContainElement(screen.getByRole('button', { name: 'Back' }));
  });
});

describe('RoundsPage pages (FEAT-025, ADR-0035)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('"Show more" appends the next page and disappears on the last one', async () => {
    const second: RoundDto = { ...openRound, id: 'round_2', service: { ...openRound.service, id: 'svc_2', name: 'Pest Control', slug: 'pest' } };
    fetchRoundsMock.mockImplementation(async (query) =>
      query?.cursor === 'round_1'
        ? page([second], { total: 2 })
        : page([openRound], { nextCursor: 'round_1', total: 2 }),
    );
    renderPage();
    await screen.findByTestId('round-card');
    expect(screen.getAllByTestId('round-card')).toHaveLength(1);
    // The summary counts the server's total, not what is loaded.
    expect(screen.getByTestId('summary-open')).toHaveTextContent('2');
    const more = screen.getByTestId('show-more');
    expect(more).toHaveTextContent('Show 1 more round');

    fireEvent.click(more);
    await waitFor(() => expect(screen.getAllByTestId('round-card')).toHaveLength(2));
    expect(screen.getByText('Pest Control')).toBeInTheDocument();
    expect(fetchRoundsMock).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'round_1' }));
    expect(screen.queryByTestId('show-more')).not.toBeInTheDocument();
  });
});
