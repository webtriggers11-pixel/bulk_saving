import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeResponse, Role } from '@bulk/shared';
import { fetchMe } from '../auth/auth.api';
import { fetchDueServices } from '../catalog/catalog.api';
import { fetchUnreadCount } from '../notifications/notifications.api';
import { fetchRounds } from '../rounds/rounds.api';
import { useAuthStore } from '../auth/auth.store';
import { HomePage } from './HomePage';
import { signOutAfterTest } from '../../test/session';
import { page } from '../../test/page';
import { dueService } from './due.fixtures';

vi.mock('../auth/auth.api', () => ({
  fetchMe: vi.fn(),
  requestOtp: vi.fn(),
  verifyOtp: vi.fn(),
  endSession: vi.fn().mockResolvedValue({ signedOut: true }),
}));

// FEAT-023: Home now reads the rounds list for its lead card.
vi.mock('../rounds/rounds.api', () => ({
  fetchRounds: vi.fn(),
  fetchMyRounds: vi.fn(),
  joinRound: vi.fn(),
  updatePledge: vi.fn(),
  leaveRound: vi.fn(),
}));
// FEAT-054: and what is due again.
vi.mock('../catalog/catalog.api', () => ({
  fetchCatalog: vi.fn(),
  fetchDueServices: vi.fn(async () => []),
  markServiceDone: vi.fn(),
  askForService: vi.fn(),
  withdrawAsk: vi.fn(),
}));
// FEAT-052: the bell in the header asks for its count.
vi.mock('../notifications/notifications.api', () => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(async () => ({ unread: 0 })),
  markRead: vi.fn(),
  fetchPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));
const fetchMeMock = vi.mocked(fetchMe);
const fetchRoundsMock = vi.mocked(fetchRounds);

function me(role: Role): MeResponse {
  return {
    resident: {
      id: 'res_1',
      societyId: 'soc_1',
      phone: '+919800000001',
      name: 'Asha',
      role,
      verifiedAt: '2026-09-16T10:00:00.000Z',
      createdAt: '2026-09-16T10:00:00.000Z',
    },
    society: { id: 'soc_1', name: 'Green Park', city: 'Pune' },
  };
}

function renderAs(role: Role) {
  const profile = me(role);
  fetchMeMock.mockResolvedValue(profile);
  fetchRoundsMock.mockResolvedValue(page([]));
  useAuthStore.setState({
    status: 'authenticated',
    accessToken: 'access',
    refreshToken: 'refresh',
    resident: profile.resident,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/notifications" element={<p>The list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HomePage admin link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    signOutAfterTest();
  });

  it('shows the Admin dashboard button to a super-admin', async () => {
    renderAs('SUPER_ADMIN');
    expect(await screen.findByRole('button', { name: 'Admin dashboard' })).toBeInTheDocument();
  });

  it('hides it from a resident', async () => {
    renderAs('RESIDENT');
    await screen.findByRole('button', { name: 'Browse services' });
    expect(screen.queryByRole('button', { name: 'Admin dashboard' })).not.toBeInTheDocument();
  });

  it('leads with Group buys above the society and services tiles (FEAT-023)', async () => {
    renderAs('RESIDENT');
    const lead = await screen.findByTestId('group-buys-lead');
    const society = screen.getByTestId('society-name');
    // Document order: the lead card comes before the tiles.
    expect(lead.compareDocumentPosition(society) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Browse services' })).toBeInTheDocument();
  });

  it('shows what is due again under the group buys, and nothing when nothing is (FEAT-054)', async () => {
    vi.mocked(fetchDueServices).mockResolvedValueOnce([dueService()]);
    const { unmount } = renderAs('RESIDENT');
    const due = await screen.findByTestId('due-services');
    expect(screen.getByTestId('group-buys-lead').compareDocumentPosition(due) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();

    renderAs('RESIDENT');
    await screen.findByTestId('group-buys-lead');
    await waitFor(() => expect(fetchDueServices).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('due-services')).not.toBeInTheDocument();
  });

  it('has the bell in its header, beside the controls it already had (FEAT-052)', async () => {
    vi.mocked(fetchUnreadCount).mockResolvedValueOnce({ unread: 3 });
    renderAs('RESIDENT');
    const bell = await screen.findByRole('button', { name: 'Notifications, 3 unread' });
    const header = screen.getByRole('heading', { name: 'Bulk Saving' }).closest('header');
    expect(header).toContainElement(bell);
    expect(header).toContainElement(screen.getByRole('button', { name: 'Log out' }));
    expect(header).toContainElement(screen.getByRole('button', { name: /^Switch to (dark|light) mode$/ }));

    fireEvent.click(bell);
    expect(screen.getByText('The list')).toBeInTheDocument();
  });
});
