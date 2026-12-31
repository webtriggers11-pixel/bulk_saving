import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminWaitlistEntryDto, AdminWaitlistSociety, AdminWaitlistSummaryDto } from '@bulk/shared';
import App from '../../App';
import { ApiError } from '../../lib/api';
import { OFFLINE_WAITING_LABEL } from '../../lib/offline';
import { page } from '../../test/page';
import { useAuthStore } from '../auth/auth.store';
import { fetchWaitlist, fetchWaitlistSocieties, fetchWaitlistSummary, removeFromWaitlist } from './admin.api';
import { AdminWaitlistPage, waitlistChatHref } from './AdminWaitlistPage';

vi.mock('./admin.api', () => ({
  fetchOverview: vi.fn().mockResolvedValue({ societies: 0, users: 0, admins: 1, openRounds: 0, waitingAsks: 0, recentSocieties: [], recentUsers: [] }),
  fetchWaitlist: vi.fn(),
  fetchWaitlistSocieties: vi.fn(),
  fetchWaitlistSummary: vi.fn(),
  removeFromWaitlist: vi.fn(),
}));

const asha: AdminWaitlistEntryDto = {
  id: 'w_1',
  name: 'Asha Rao',
  phone: '+919876543210',
  society: 'Green Park',
  city: 'Pune',
  services: ['AC Servicing', 'Something else'],
  committee: true,
  from: 'instagram',
  joinedAt: '2026-12-31T10:00:00.000Z',
};
const vikram: AdminWaitlistEntryDto = { ...asha, id: 'w_2', name: 'Vikram', phone: '+919812345678', services: [], committee: false, from: null };
const greenPark: AdminWaitlistSociety = { key: 'greenpark|pune', name: 'Green Park', city: 'Pune', people: 2, committee: 1 };
const summary: AdminWaitlistSummaryDto = {
  people: 2,
  societies: 1,
  committee: 1,
  services: [{ slug: 'ac-servicing', name: 'AC Servicing', people: 1 }],
  sources: [{ from: 'instagram', people: 1 }, { from: null, people: 1 }],
};

function renderPage(path = '/admin/waitlist') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AdminWaitlistPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminWaitlistPage (FEAT-057)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWaitlist).mockResolvedValue(page([asha, vikram]));
    vi.mocked(fetchWaitlistSocieties).mockResolvedValue(page([greenPark]));
    vi.mocked(fetchWaitlistSummary).mockResolvedValue(summary);
  });

  it('shows the totals, what people want and where they came from', async () => {
    renderPage();
    const totals = await screen.findByTestId('waitlist-totals');
    expect(totals).toHaveTextContent('People2');
    expect(totals).toHaveTextContent('On a committee1');
    expect(screen.getByTestId('waitlist-services')).toHaveTextContent('AC Servicing1');
    expect(screen.getByTestId('waitlist-sources')).toHaveTextContent('Instagram1');
    expect(screen.getByTestId('waitlist-sources')).toHaveTextContent('Not known1');
  });

  it('shows each person with what the admin needs to call them', async () => {
    renderPage();
    const rows = await screen.findAllByTestId('waitlist-person');
    expect(rows[0]).toHaveTextContent('Asha Rao');
    expect(rows[0]).toHaveTextContent('Committee');
    expect(rows[0]).toHaveTextContent('Green Park, Pune · +919876543210');
    expect(rows[0]).toHaveTextContent('Wants: AC Servicing, Something else');
    expect(rows[1]).not.toHaveTextContent('Committee');
    expect(rows[1]).not.toHaveTextContent('Wants');
    expect(within(rows[0]).getByRole('link', { name: 'Message Asha Rao on WhatsApp' })).toHaveAttribute('href', waitlistChatHref(asha));
  });

  it('the WhatsApp link goes to that number and says who is writing', () => {
    const url = new URL(waitlistChatHref({ name: 'A & B', phone: '+919876543210', society: 'Rose & Lily' }));
    expect(url.pathname).toBe('/919876543210');
    expect(url.searchParams.get('text')).toBe('Hi A & B, this is Bulk Saving. You put Rose & Lily on our waitlist.');
  });

  it('"See people" on a society filters the list by it and moves there; Clear brings everyone back', async () => {
    renderPage('/admin/waitlist?q=asha');
    const society = await screen.findByTestId('waitlist-society');
    expect(society).toHaveTextContent('Green Park');
    fireEvent.click(within(society).getByRole('button', { name: 'See who is waiting in Green Park, Pune' }));
    await waitFor(() => expect(fetchWaitlist).toHaveBeenLastCalledWith(expect.objectContaining({ society: 'greenpark|pune', q: undefined })));
    expect(screen.getByRole('group', { name: 'People waiting' })).toHaveFocus();
    expect(screen.getByLabelText('Search the waitlist')).toHaveValue('');
    expect(await screen.findByTestId('waitlist-showing')).toHaveTextContent('Showing Green Park, Pune');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.queryByTestId('waitlist-showing')).not.toBeInTheDocument());
  });

  it('asks before removing, then refreshes the list and the totals', async () => {
    vi.mocked(removeFromWaitlist).mockResolvedValue({ deleted: true });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Asha Rao from the waitlist' }));
    expect(removeFromWaitlist).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Remove Asha Rao from the waitlist?' })).toBeInTheDocument();
    vi.mocked(fetchWaitlist).mockResolvedValue(page([vikram]));
    fireEvent.click(screen.getByTestId('confirm-yes'));
    await waitFor(() => expect(screen.getAllByTestId('waitlist-person')).toHaveLength(1));
    expect(vi.mocked(removeFromWaitlist).mock.calls[0][0]).toBe('w_1');
    expect(fetchWaitlistSummary).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a failed removal says why and keeps the question open', async () => {
    vi.mocked(removeFromWaitlist).mockRejectedValue(new ApiError('NOT_FOUND', 'They are no longer on the waitlist.', 404));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Asha Rao from the waitlist' }));
    fireEvent.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByText('They are no longer on the waitlist.')).toBeInTheDocument();
  });

  it('removing while offline says it is waiting, not that it is busy', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Asha Rao from the waitlist' }));
    onlineManager.setOnline(false);
    try {
      fireEvent.click(screen.getByTestId('confirm-yes'));
      expect(await screen.findByText(OFFLINE_WAITING_LABEL)).toBeInTheDocument();
      expect(removeFromWaitlist).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('an empty waitlist says so once and shows no empty panels', async () => {
    vi.mocked(fetchWaitlist).mockResolvedValue(page([]));
    vi.mocked(fetchWaitlistSocieties).mockResolvedValue(page([]));
    vi.mocked(fetchWaitlistSummary).mockResolvedValue({ people: 0, societies: 0, committee: 0, services: [], sources: [] });
    renderPage();
    expect(await screen.findByText('Nobody is waiting yet')).toBeInTheDocument();
    await screen.findByTestId('waitlist-totals');
    expect(screen.queryByText('What they want')).not.toBeInTheDocument();
    expect(screen.queryByText('Societies waiting')).not.toBeInTheDocument();
  });

  it('each part fails on its own, with a retry', async () => {
    vi.mocked(fetchWaitlistSummary).mockRejectedValue(new Error('down'));
    renderPage();
    expect(await screen.findByText(/couldn't load the waitlist totals/)).toBeInTheDocument();
    expect(await screen.findAllByTestId('waitlist-person')).toHaveLength(2);
  });

  it('is routed at /admin/waitlist, for admins only', async () => {
    const as = (role: 'SUPER_ADMIN' | 'RESIDENT') =>
      useAuthStore.setState({
        status: 'authenticated',
        accessToken: 'a',
        refreshToken: 'r',
        resident: { id: 'res', societyId: 'soc_1', phone: '+919999900001', name: 'A', role, verifiedAt: null, createdAt: '2026-11-01T00:00:00.000Z' },
        society: { id: 'soc_1', name: 'Green Park', city: 'Pune' },
      });
    const app = () =>
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={['/admin/waitlist']}>
            <App />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    as('SUPER_ADMIN');
    const { unmount } = app();
    expect(await screen.findByRole('heading', { name: 'Waitlist' })).toBeInTheDocument();
    unmount();
    vi.mocked(fetchWaitlist).mockClear();
    as('RESIDENT');
    app();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Waitlist' })).not.toBeInTheDocument());
    expect(fetchWaitlist).not.toHaveBeenCalled();
    useAuthStore.setState({ status: 'unauthenticated', accessToken: null, refreshToken: null, resident: null, society: null });
  });
});
