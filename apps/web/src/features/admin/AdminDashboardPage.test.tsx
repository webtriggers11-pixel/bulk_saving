import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboard, roundSummary, society } from './admin.fixtures';
import { fetchAdminRounds, fetchDashboard, fetchDemand, fetchSocieties } from './admin.api';
import { AdminDashboardPage } from './AdminDashboardPage';
import { AdminReportsPage } from './AdminReportsPage';
import { AdminRequestsPage } from './AdminRequestsPage';
import { AdminRoundsPage } from './AdminRoundsPage';
import { page } from '../../test/page';

// Mock the whole API module so the hooks resolve against these fakes, never fetch.
vi.mock('./admin.api', () => ({
  // FEAT-034: the overview section above the demand summary.
  fetchOverview: vi.fn().mockResolvedValue({ societies: 2, users: 9, admins: 1, openRounds: 3, recentSocieties: [], recentUsers: [] }),
  fetchDashboard: vi.fn(),
  fetchDemand: vi.fn(),
  fetchDueCounts: vi.fn(async () => ({ items: [], nextCursor: null, total: 0 })),
  // FEAT-056: the commission part of the reports page; its own cases are in AdminReportsPage.test.tsx.
  fetchCommissionReport: vi.fn(async () => ({ totals: { jobs: 0, earned: 0, settled: 0, outstanding: 0 }, jobsWithoutRate: 0, byMonth: [] })),
  fetchCommissionBy: vi.fn(async () => ({ items: [], nextCursor: null, total: 0 })),
  fetchSocieties: vi.fn(),
  fetchServices: vi.fn(),
  fetchAdminRounds: vi.fn(),
  fetchAdminRound: vi.fn(),
  createRound: vi.fn(),
  closeRound: vi.fn(),
  cancelRound: vi.fn(),
  assignRound: vi.fn(),
  deliverRound: vi.fn(),
  setPayment: vi.fn(),
  fetchVendors: vi.fn(),
  createVendor: vi.fn(),
  updateVendor: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  upsertOffering: vi.fn(),
}));

const fetchDashboardMock = vi.mocked(fetchDashboard);
const fetchSocietiesMock = vi.mocked(fetchSocieties);
const fetchAdminRoundsMock = vi.mocked(fetchAdminRounds);

function renderPage(url = '/admin') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        {/* FEAT-041: the dashboard's old sections live on their own pages now. */}
        <Routes>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/rounds" element={<AdminRoundsPage />} />
          <Route path="/admin/requests" element={<AdminRequestsPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminDashboardPage', () => {
  beforeEach(() => {
    // FEAT-044: demand is its own paged endpoint.
    vi.mocked(fetchDemand).mockResolvedValue(page(dashboard.demandBySociety));
    vi.clearAllMocks();
    fetchSocietiesMock.mockResolvedValue(page([society]));
  });

  it('the dashboard keeps the status tiles, each a link to the Rounds page filtered (FEAT-041)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    renderPage();
    const needsVendor = await screen.findByTestId('status-tile-CLOSED_MET');
    expect(needsVendor).toHaveTextContent('Needs vendor');
    expect(needsVendor).toHaveTextContent('2');
    expect(screen.getByTestId('status-tile-ASSIGNED')).toHaveTextContent('Awaiting delivery4');
    expect(needsVendor.closest('a')).toHaveAttribute('href', '/admin/rounds?status=CLOSED_MET');
    // The rounds list, requests list and reports are no longer on the dashboard.
    expect(screen.queryByTestId('admin-rounds-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('asks')).not.toBeInTheDocument();
    expect(screen.queryByTestId('payments-collected')).not.toBeInTheDocument();
  });

  it('an old /admin?status=… link opens Rounds with the same filter; ?asks= opens Requests (FEAT-041 V2 P3-1)', async () => {
    fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [], asksMostAsked: [], asksWaiting: 0 });
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin?status=CLOSED_MET');
    await screen.findByTestId('admin-rounds-empty');
    expect(fetchAdminRoundsMock).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'CLOSED_MET' }));
  });

  it('Rounds has a New round action (FEAT-041)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin/rounds');
    await screen.findByTestId('admin-rounds-empty');
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'New round' })).toHaveAttribute('href', '/admin/rounds/new');
  });

  it('Reports shows demand by society and the payment totals (FEAT-041)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    renderPage('/admin/reports');
    expect(await screen.findByTestId('payments-collected')).toHaveTextContent('₹12,000');
    expect(screen.getByTestId('payments-outstanding')).toHaveTextContent('₹4,500');
    expect(await screen.findByText('42')).toBeInTheDocument();
  });

  it('Rounds lists every round with a link to its page (FEAT-041)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([roundSummary]));
    renderPage('/admin/rounds');
    const link = await screen.findByRole('link', { name: 'AC Servicing' });
    expect(link).toHaveAttribute('href', '/admin/rounds/round_1');
    const row = screen.getByTestId('admin-round-row');
    expect(within(row).getByText('Open')).toBeInTheDocument();
    expect(within(row).getByText('₹900')).toBeInTheDocument();
    expect(within(row).getByText('6 AC units / 2')).toBeInTheDocument();
  });

  it('a cancelled round shows its reason in the Rounds list (FEAT-039)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([{ ...roundSummary, status: 'CANCELLED', cancelReason: 'Vendor unavailable', cancelledAt: '2026-11-20T10:00:00.000Z' }]));
    renderPage('/admin/rounds');
    expect(await screen.findByTestId('round-cancel-reason')).toHaveTextContent('Cancelled: Vendor unavailable');
  });

  it('refetches rounds with the chosen status and society filters', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin/rounds');

    await screen.findByTestId('admin-rounds-empty');
    expect(fetchAdminRoundsMock).toHaveBeenCalledWith({});

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'CLOSED_MET' } });
    await waitFor(() =>
      expect(fetchAdminRoundsMock).toHaveBeenLastCalledWith({ status: 'CLOSED_MET' }),
    );

    await screen.findByRole('option', { name: 'Green Park' });
    fireEvent.change(screen.getByLabelText('Society'), { target: { value: 'soc_1' } });
    await waitFor(() =>
      expect(fetchAdminRoundsMock).toHaveBeenLastCalledWith({ status: 'CLOSED_MET', societyId: 'soc_1' }),
    );
  });

  it('shows an error state when the dashboard fails to load', async () => {
    fetchDashboardMock.mockRejectedValue(new Error('boom'));
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage();

    expect(await screen.findByText(/couldn't load the dashboard/i)).toBeInTheDocument();
  });

  it('filters rounds on the server from the URL — a shared link opens the same list (FEAT-015)', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([roundSummary]));
    renderPage(`/admin/rounds?status=CLOSED_MET&societyId=${society.id}&q=ac&category=Appliances`);

    await screen.findAllByTestId('admin-round-row');
    expect(fetchAdminRoundsMock).toHaveBeenLastCalledWith({
      status: 'CLOSED_MET',
      societyId: society.id,
      q: 'ac',
      category: 'Appliances',
    });
    expect(screen.getByRole('searchbox', { name: 'Search rounds' })).toHaveValue('ac');
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('drops a status the server would refuse instead of sending it', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin/rounds?status=BOGUS');
    await screen.findByTestId('admin-rounds-empty');
    expect(fetchAdminRoundsMock).toHaveBeenLastCalledWith(expect.objectContaining({ status: undefined }));
  });

  it('lists what residents are asking for, each one link away from opening a round (FEAT-022)', async () => {
    fetchDashboardMock.mockResolvedValue({
      ...dashboard,
      asksWaiting: 1,
      asks: [
        {
          society: { id: 'soc_1', name: 'Green Park' },
          service: { id: 'svc_tank', name: 'Water Tank Cleaning', slug: 'tank' },
          askCount: 12,
          since: '2026-10-10T09:00:00.000Z',
          latest: '2026-10-10T09:00:00.000Z',
        },
      ],
    });
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin/requests');
    const row = await screen.findByTestId('ask-row-tank');
    expect(row).toHaveTextContent('Water Tank Cleaning');
    expect(row).toHaveTextContent('Green Park');
    expect(row).toHaveTextContent('12');
    expect(within(row).getByRole('link', { name: /Open a round/ })).toHaveAttribute(
      'href',
      '/admin/rounds/new?society=soc_1&service=svc_tank',
    );
  });

  it('says so when nobody is waiting', async () => {
    fetchDashboardMock.mockResolvedValue(dashboard);
    fetchAdminRoundsMock.mockResolvedValue(page([]));
    renderPage('/admin/requests');
    expect(await screen.findByTestId('asks')).toHaveTextContent('Nobody is waiting');
  });

  describe('a new request reaches the admin (BUG-029)', () => {
    // V2 P3-6: pin the clock so "3 min ago" can't drift with a slow run.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-22T12:00:00.000Z'));
    });
    afterEach(() => vi.useRealTimers());
    const fresh = {
      society: { id: 'soc_av', name: 'avighna heights' },
      service: { id: 'svc_ro', name: 'RO Water Purifier Service', slug: 'ro' },
      askCount: 1,
      since: '2026-11-22T11:57:00.000Z',
      latest: '2026-11-22T11:57:00.000Z',
    };
    const old = {
      society: { id: 'soc_1', name: 'Green Park' },
      service: { id: 'svc_tank', name: 'Water Tank Cleaning', slug: 'tank' },
      askCount: 4,
      since: '2026-10-10T09:00:00.000Z',
      latest: '2026-10-11T09:00:00.000Z',
    };

    it('counts "+N more" from the server total, not the 20 rows listed (V2 P2-1)', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 30 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage();
      expect(await screen.findByTestId('asks-alert')).toHaveTextContent('+29 more waiting');
    });

    it('opens with an alert naming the newest request, one link from a prefilled round', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 2 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage();
      const alert = await screen.findByTestId('asks-alert');
      expect(alert).toHaveTextContent('avighna heights asked for RO Water Purifier Service');
      expect(alert).toHaveTextContent('3 min ago');
      expect(alert).toHaveTextContent('+1 more waiting');
      expect(within(alert).getByRole('link', { name: /Open a round/ })).toHaveAttribute(
        'href',
        '/admin/rounds/new?society=soc_av&service=svc_ro',
      );
      // It sits ABOVE the overview: the first thing on the page.
      const overviewHeading = await screen.findByText('Newest societies');
      expect(alert.compareDocumentPosition(overviewHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('marks a request from the last 24 hours as New in the list', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 2 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests');
      expect(within(await screen.findByTestId('ask-row-ro')).getByTestId('ask-new')).toHaveTextContent('New');
      expect(within(screen.getByTestId('ask-row-tank')).queryByTestId('ask-new')).not.toBeInTheDocument();
    });

    it('sorts newest first by default, most asked on request, and keeps the choice in the URL (FEAT-037)', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 2 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests');
      const list = await screen.findByTestId('asks');
      const order = () => within(list).getAllByTestId(/^ask-row-/).map((row) => row.getAttribute('data-testid'));
      expect(order()).toEqual(['ask-row-ro', 'ask-row-tank']);
      fireEvent.click(within(list).getByRole('radio', { name: 'Most asked' }));
      expect(order()).toEqual(['ask-row-tank', 'ask-row-ro']);
    });

    it('"Most asked" shows the server\'s ranking over every waiting request, beyond the 20 newest (FEAT-037 V2 P2-1)', async () => {
      const oldButPopular = { ...old, society: { id: 'soc_x', name: 'Far Away' }, service: { id: 'svc_far', name: 'Sofa Cleaning', slug: 'sofa' }, askCount: 15 };
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh], asksMostAsked: [oldButPopular, fresh], asksWaiting: 25 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests');
      const list = await screen.findByTestId('asks');
      expect(within(list).queryByTestId('ask-row-sofa')).not.toBeInTheDocument();
      fireEvent.click(within(list).getByRole('radio', { name: 'Most asked' }));
      expect(within(list).getAllByTestId(/^ask-row-/)[0]).toHaveAttribute('data-testid', 'ask-row-sofa');
    });

    it('the "+N more waiting" link opens the Requests page (FEAT-041)', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 2 });
      renderPage();
      const more = await screen.findByRole('link', { name: '+1 more waiting' });
      expect(more).toHaveAttribute('href', '/admin/requests');
    });

    it('"Newest" goes to the latest request even when it is not listed first (FEAT-037 V2 P3-3)', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [old, fresh], asksMostAsked: [old, fresh], asksWaiting: 2 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests');
      expect(within(await screen.findByTestId('ask-row-ro')).getByTestId('ask-new')).toHaveTextContent('Newest');
    });

    it('a shared ?asks=most link opens in most-asked order (FEAT-037)', async () => {
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, old], asksMostAsked: [old, fresh], asksWaiting: 2 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests?asks=most');
      const list = await screen.findByTestId('asks');
      expect(within(list).getAllByTestId(/^ask-row-/)[0]).toHaveAttribute('data-testid', 'ask-row-tank');
      expect(within(list).getByRole('radio', { name: 'Most asked' })).toBeChecked();
    });

    it('highlights recent requests and labels the single newest one (FEAT-037)', async () => {
      const second = { ...fresh, service: { id: 'svc_geyser', name: 'Geyser Service', slug: 'geyser' }, latest: '2026-11-22T10:00:00.000Z' };
      fetchDashboardMock.mockResolvedValue({ ...dashboard, asks: [fresh, second, old], asksMostAsked: [old, fresh, second], asksWaiting: 3 });
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage('/admin/requests');
      const newest = await screen.findByTestId('ask-row-ro');
      expect(within(newest).getByTestId('ask-new')).toHaveTextContent('Newest');
      expect(newest.className).toContain('before:border-amber-ink');
      expect(within(screen.getByTestId('ask-row-geyser')).getByTestId('ask-new')).toHaveTextContent('New');
      expect(screen.getByTestId('ask-row-geyser')).toHaveTextContent('latest 2 h ago');
      expect(screen.getByTestId('ask-row-tank').className).not.toContain('before:border-amber-ink');
    });

    it('shows no alert when nobody is waiting', async () => {
      fetchDashboardMock.mockResolvedValue(dashboard);
      fetchAdminRoundsMock.mockResolvedValue(page([]));
      renderPage();
      await screen.findByTestId('status-tile-OPEN');
      expect(screen.queryByTestId('asks-alert')).not.toBeInTheDocument();
    });
  });
});
