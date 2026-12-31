import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCommissionReportDto, AdminCommissionRow } from '@bulk/shared';
import { page } from '../../test/page';
import { dashboard } from './admin.fixtures';
import { fetchCommissionBy, fetchCommissionReport, fetchDashboard, fetchDemand } from './admin.api';
import { AdminReportsPage } from './AdminReportsPage';

// Mock the whole API module so the hooks resolve against these fakes, never fetch.
vi.mock('./admin.api', () => ({
  fetchOverview: vi.fn().mockResolvedValue({ societies: 1, users: 1, admins: 1, openRounds: 0, waitingAsks: 0, recentSocieties: [], recentUsers: [] }),
  fetchDashboard: vi.fn(),
  fetchDemand: vi.fn(),
  fetchCommissionReport: vi.fn(),
  fetchCommissionBy: vi.fn(),
}));

const reportMock = vi.mocked(fetchCommissionReport);
const byMock = vi.mocked(fetchCommissionBy);

const report: AdminCommissionReportDto = {
  totals: { jobs: 7, earned: 12500, settled: 8000, outstanding: 4500 },
  jobsWithoutRate: 2,
  byMonth: [
    { month: '2026-12', jobs: 4, earned: 7500, settled: 3000, outstanding: 4500 },
    { month: '2026-11', jobs: 3, earned: 5000, settled: 5000, outstanding: 0 },
  ],
};
const coolFix: AdminCommissionRow = { id: 'ven_1', name: 'CoolFix', jobs: 5, earned: 9000, settled: 8000, outstanding: 1000 };
const pipePro: AdminCommissionRow = { id: 'ven_3', name: 'PipePro', jobs: 2, earned: 3500, settled: 0, outstanding: 3500 };
const greenPark: AdminCommissionRow = { id: 'soc_1', name: 'Green Park', jobs: 7, earned: 12500, settled: 8000, outstanding: 4500 };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AdminReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminReportsPage: commission (FEAT-056)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchDashboard).mockResolvedValue(dashboard);
    vi.mocked(fetchDemand).mockResolvedValue(page(dashboard.demandBySociety));
    reportMock.mockResolvedValue(report);
    byMock.mockImplementation(async (group) => page(group === 'vendor' ? [coolFix, pipePro] : [greenPark]));
  });

  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('shows the totals, and the delivered jobs that have no rate', async () => {
    renderPage();
    expect(await screen.findByTestId('commission-total-earned')).toHaveTextContent('₹12,500');
    expect(screen.getByTestId('commission-total-settled')).toHaveTextContent('₹8,000');
    expect(screen.getByTestId('commission-total-outstanding')).toHaveTextContent('₹4,500');
    expect(screen.getByTestId('commission-total-jobs')).toHaveTextContent('7');
    expect(screen.getByTestId('commission-without-rate')).toHaveTextContent('2 delivered jobs have no commission set');
  });

  it('lists the months newest first, by name', async () => {
    renderPage();
    const months = await screen.findAllByTestId('commission-month-row');
    expect(months).toHaveLength(2);
    expect(months[0]).toHaveTextContent('December 2026');
    expect(within(months[0]).getByText('₹7,500')).toBeInTheDocument();
    expect(months[1]).toHaveTextContent('November 2026');
  });

  it('lists vendors and societies, a page at a time', async () => {
    byMock.mockImplementation(async (group, query) => {
      if (group === 'society') return page([greenPark]);
      return query?.cursor ? page([pipePro], { total: 2 }) : page([coolFix], { nextCursor: 'ven_1', total: 2 });
    });
    renderPage();
    expect(await screen.findAllByTestId('commission-vendor-row')).toHaveLength(1);
    expect(await screen.findByTestId('commission-society-row')).toHaveTextContent('Green Park');
    expect(screen.queryByTestId('commission-society-more')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('commission-vendor-more'));
    await waitFor(() => expect(screen.getAllByTestId('commission-vendor-row')).toHaveLength(2));
    expect(byMock).toHaveBeenCalledWith('vendor', expect.objectContaining({ cursor: 'ven_1' }));
    expect(screen.getAllByTestId('commission-vendor-row')[1]).toHaveTextContent('PipePro');
  });

  it('before any job has a rate, says how to set one instead of a page of zeros', async () => {
    reportMock.mockResolvedValue({ totals: { jobs: 0, earned: 0, settled: 0, outstanding: 0 }, jobsWithoutRate: 1, byMonth: [] });
    renderPage();
    const card = await screen.findByTestId('commission-report');
    expect(await within(card).findByText(/No delivered job has a commission yet/)).toBeInTheDocument();
    expect(within(card).getByTestId('commission-without-rate')).toHaveTextContent('1 delivered job has no commission set');
    expect(screen.queryByTestId('commission-by-vendor')).not.toBeInTheDocument();
    expect(byMock).not.toHaveBeenCalled();
  });

  it('a failed load says so and can be tried again, and the rest of the page still works', async () => {
    reportMock.mockRejectedValueOnce(new Error('boom'));
    renderPage();
    const card = await screen.findByTestId('commission-report');
    expect(await within(card).findByText(/couldn't load the commission report/)).toBeInTheDocument();
    expect(await screen.findByTestId('payments-collected')).toHaveTextContent('₹12,000');
    fireEvent.click(within(card).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('commission-total-earned')).toHaveTextContent('₹12,500');
  });

  it('offline it says something rather than showing an empty card (BUG-004)', async () => {
    onlineManager.setOnline(false);
    renderPage();
    const card = await screen.findByTestId('commission-report');
    expect(within(card).getByRole('alert')).toBeInTheDocument();
    expect(reportMock).not.toHaveBeenCalled();
  });
});
