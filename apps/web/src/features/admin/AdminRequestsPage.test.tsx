import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { AdminDueService } from '@bulk/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '../../test/page';
import { dashboard } from './admin.fixtures';
import { fetchDashboard, fetchDueCounts } from './admin.api';
import { AdminRequestsPage } from './AdminRequestsPage';

vi.mock('./admin.api', () => ({
  fetchDashboard: vi.fn(),
  fetchDueCounts: vi.fn(),
  fetchOverview: vi.fn().mockResolvedValue({ societies: 2, users: 9, admins: 1, openRounds: 3, recentSocieties: [], recentUsers: [] }),
}));
const fetchDue = vi.mocked(fetchDueCounts);

const row = (n: number, dueCount: number): AdminDueService => ({
  society: { id: `soc_${n}`, name: `Society ${n}` },
  service: { id: 'svc_ac', name: 'AC Servicing', slug: `ac-${n}` },
  dueCount,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminRequestsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const card = () => screen.getByTestId('due-now');

describe('Requests: Due now (FEAT-054 AC9)', () => {
  beforeEach(() => {
    fetchDue.mockReset();
    vi.mocked(fetchDashboard).mockResolvedValue(dashboard);
  });

  it('lists how many are due per society and service, each opening a round for exactly that pair', async () => {
    fetchDue.mockResolvedValue(page([row(1, 12), row(2, 3)]));
    renderPage();
    const first = await screen.findByTestId('due-row-ac-1');
    expect(first).toHaveTextContent('AC Servicing');
    expect(first).toHaveTextContent('Society 1');
    expect(first).toHaveTextContent('12');
    expect(within(first).getByRole('link', { name: 'Open a round of AC Servicing in Society 1' })).toHaveAttribute(
      'href',
      '/admin/rounds/new?society=soc_1&service=svc_ac',
    );
  });

  it('loads the next page from the cursor', async () => {
    fetchDue.mockResolvedValueOnce(page([row(1, 12)], { nextCursor: 'soc_1.svc_ac', total: 2 })).mockResolvedValueOnce(page([row(2, 3)], { total: 2 }));
    renderPage();
    await screen.findByTestId('due-row-ac-1');
    fireEvent.click(within(card()).getByRole('button', { name: 'Show 1 more row' }));
    expect(await screen.findByTestId('due-row-ac-2')).toBeInTheDocument();
    expect(fetchDue).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'soc_1.svc_ac' }));
  });

  it('with nobody due, says how to start using it', async () => {
    fetchDue.mockResolvedValue(page([]));
    renderPage();
    await waitFor(() => expect(card()).toHaveTextContent('Nobody is due right now.'));
    expect(within(card()).getByRole('link', { name: 'Services' })).toHaveAttribute('href', '/admin/services');
  });

  it('failing leaves the requests alone, and can be retried', async () => {
    fetchDue.mockRejectedValueOnce(new Error('down')).mockResolvedValue(page([row(1, 12)]));
    renderPage();
    expect(await screen.findByTestId('asks')).toBeInTheDocument();
    fireEvent.click(await within(card()).findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('due-row-ac-1')).toBeInTheDocument();
  });
});
