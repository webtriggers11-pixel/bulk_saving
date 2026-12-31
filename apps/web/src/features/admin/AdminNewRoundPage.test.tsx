import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminServiceAsk, AdminServiceDto, RoundDto } from '@bulk/shared';
import { ApiError } from '../../lib/api';
import { society } from './admin.fixtures';
import { createRound, fetchRoundAsk, fetchServices, fetchSocieties } from './admin.api';
import { AdminNewRoundPage } from './AdminNewRoundPage';
import { page } from '../../test/page';

// Mock the whole API module so the hooks resolve against these fakes, never fetch.
vi.mock('./admin.api', () => ({
  fetchDashboard: vi.fn(),
  fetchRoundAsk: vi.fn(),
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

const fetchSocietiesMock = vi.mocked(fetchSocieties);
const fetchServicesMock = vi.mocked(fetchServices);
const createRoundMock = vi.mocked(createRound);
const fetchRoundAskMock = vi.mocked(fetchRoundAsk);

const threeAsked: AdminServiceAsk = {
  society: { id: 'soc_1', name: 'Green Park' },
  service: { id: 'svc_1', name: 'AC Servicing', slug: 'ac-servicing' },
  askCount: 3,
  since: '2026-11-20T09:00:00.000Z',
  latest: '2026-11-21T09:00:00.000Z',
};

const service: AdminServiceDto = {
  id: 'svc_1',
  name: 'AC Servicing',
  slug: 'ac-servicing',
  description: 'Split and window AC service',
  category: 'Appliances',
  imageUrl: null,
  unitLabel: 'AC unit',
  unitLabelPlural: 'AC units',
  unitDescription: null,
  active: true,
  basic: false,
  societiesWithout: 0,
  repeatMonths: null,
  createdAt: '2026-09-16T10:00:00.000Z',
  updatedAt: '2026-09-16T10:00:00.000Z',
  offerings: [],
};

const createdRound: RoundDto = {
  id: 'round_new',
  service: { id: 'svc_1', name: 'AC Servicing', slug: 'ac-servicing', category: 'Appliances', unitLabel: 'AC unit', unitLabelPlural: 'AC units', unitDescription: null },
  status: 'OPEN',
  unitsCount: 0,
  currentPrice: 900,
  nextTier: { threshold: 5, price: 900 },
  deadline: '2026-10-01T12:30:00.000Z',
  tiers: [
    { threshold: 5, price: 900 },
    { threshold: 10, price: 700 },
  ],
  myUnits: 0,
  finalPrice: null,
  cancelReason: null,
};

function renderPage(url = '/admin/rounds/new') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/admin/rounds/new" element={<AdminNewRoundPage />} />
          <Route path="/admin/rounds/:id" element={<p>Round detail page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Fill society, service, deadline and two tiers (threshold/price pairs). */
async function fillForm(tiers: Array<[string, string]>) {
  await screen.findByRole('option', { name: /Green Park/ });
  fireEvent.change(screen.getByLabelText('Society'), { target: { value: 'soc_1' } });
  fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'svc_1' } });
  fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2026-10-01T18:00' } });
  for (let i = 1; i < tiers.length; i += 1) {
    fireEvent.click(screen.getByRole('button', { name: 'Add tier' }));
  }
  tiers.forEach(([threshold, price], index) => {
    fireEvent.change(screen.getByLabelText(`Tier ${index + 1} threshold (AC units)`), {
      target: { value: threshold },
    });
    fireEvent.change(screen.getByLabelText(`Tier ${index + 1} price (₹)`), {
      target: { value: price },
    });
  });
}

describe('AdminNewRoundPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchRoundAskMock.mockResolvedValue(null);
    fetchSocietiesMock.mockResolvedValue(page([society]));
    fetchServicesMock.mockResolvedValue(page([
      service,
      { ...service, id: 'svc_off', name: 'Retired Service', active: false },
    ]));
  });

  it('arrives with society and service chosen from the demand list (FEAT-022)', async () => {
    renderPage('/admin/rounds/new?society=soc_1&service=svc_1');
    await screen.findByRole('option', { name: /Green Park/ });
    expect(screen.getByLabelText('Society')).toHaveValue('soc_1');
    expect(screen.getByLabelText('Service')).toHaveValue('svc_1');
  });

  it('opened from a request, says who is asking (BUG-029)', async () => {
    fetchRoundAskMock.mockResolvedValue(threeAsked);
    renderPage('/admin/rounds/new?society=soc_1&service=svc_1');
    expect(await screen.findByTestId('ask-context')).toHaveTextContent('3 residents of Green Park asked for AC Servicing');
    expect(screen.getByTestId('ask-context')).toHaveTextContent(/\)\. They’ll all be told/);
    // FEAT-050 AC4: they are added, so the round does not start at zero.
    expect(screen.getByTestId('ask-context')).toHaveTextContent('They’ll all be told and added with 1 AC unit each, so the group buy starts at 3 AC units.');
  });

  it('choosing the pair by hand says it too, and only for the pair that was asked for (V2 P2)', async () => {
    const painting = { ...service, id: 'svc_2', name: 'Painting', slug: 'painting' };
    fetchServicesMock.mockResolvedValue(page([service, painting]));
    fetchRoundAskMock.mockImplementation(async (_societyId, serviceId) => (serviceId === 'svc_1' ? threeAsked : null));
    renderPage();
    await screen.findByRole('option', { name: /Green Park/ });
    fireEvent.change(screen.getByLabelText('Society'), { target: { value: 'soc_1' } });
    expect(fetchRoundAskMock).not.toHaveBeenCalled(); // half a pair is no question
    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'svc_1' } });
    expect(await screen.findByTestId('ask-context')).toHaveTextContent('so the group buy starts at 3 AC units.');
    expect(fetchRoundAskMock).toHaveBeenLastCalledWith('soc_1', 'svc_1');

    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'svc_2' } });
    // It says it is looking; only once the answer is on screen does "nothing shown" mean nobody asked.
    expect(screen.getByTestId('ask-checking')).toHaveTextContent('Checking who asked for this…');
    await waitFor(() => expect(screen.queryByTestId('ask-checking')).not.toBeInTheDocument());
    expect(fetchRoundAskMock).toHaveBeenLastCalledWith('soc_1', 'svc_2');
    expect(screen.queryByTestId('ask-context')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ask-unknown')).not.toBeInTheDocument();
  });

  it('one asker is one resident, with no “all” or “each”', async () => {
    fetchRoundAskMock.mockResolvedValue({ ...threeAsked, askCount: 1 });
    renderPage('/admin/rounds/new?society=soc_1&service=svc_1');
    const line = await screen.findByTestId('ask-context');
    expect(line).toHaveTextContent('1 resident of Green Park asked for AC Servicing');
    expect(line).toHaveTextContent('They’ll be told and added with 1 AC unit, so the group buy starts at 1 AC unit.');
  });

  it('when it cannot check who asked, it says so and that they are still added (V2 P2)', async () => {
    fetchRoundAskMock.mockRejectedValue(new Error('down'));
    renderPage('/admin/rounds/new?society=soc_1&service=svc_1');
    expect(await screen.findByTestId('ask-unknown')).toHaveTextContent(
      'We couldn’t check who asked for this. Anyone who did will still be told and added with 1 AC unit.',
    );
    expect(screen.queryByTestId('ask-context')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open round' })).toBeEnabled();
  });

  it('offers only active services', async () => {
    renderPage();
    expect(await screen.findByRole('option', { name: 'AC Servicing' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Retired Service' })).not.toBeInTheDocument();
  });

  it('submits an ISO deadline and parsed tiers, then opens the new round', async () => {
    createRoundMock.mockResolvedValue(createdRound);
    renderPage();
    await fillForm([
      ['5', '900'],
      ['10', '700'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Open round' }));

    await waitFor(() =>
      expect(createRoundMock).toHaveBeenCalledWith({
        societyId: 'soc_1',
        serviceId: 'svc_1',
        deadline: new Date('2026-10-01T18:00').toISOString(),
        tiers: [
          { threshold: 5, price: 900 },
          { threshold: 10, price: 700 },
        ],
      }),
    );
    expect(await screen.findByText('Round detail page')).toBeInTheDocument();
  });

  it('BUG-030: refuses a price that rises with more units, without calling the API', async () => {
    renderPage('/admin/rounds/new?society=soc_1&service=svc_1');
    await screen.findByRole('option', { name: /Green Park/ });
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2030-01-15T18:30' } });
    fireEvent.change(screen.getByLabelText('Tier 1 threshold (AC units)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Tier 1 price (₹)'), { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tier' }));
    fireEvent.change(screen.getByLabelText('Tier 2 threshold (AC units)'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Tier 2 price (₹)'), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('button', { name: /Open round|Create round/ }));
    expect(await screen.findByText(/lower than the one before/)).toBeInTheDocument();
    expect(createRoundMock).not.toHaveBeenCalled();
  });

  it('rejects non-ascending thresholds without calling the API', async () => {
    renderPage();
    await fillForm([
      ['10', '900'],
      ['10', '700'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Open round' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('strictly ascending');
    expect(createRoundMock).not.toHaveBeenCalled();
  });

  it('shows the server error inline', async () => {
    createRoundMock.mockRejectedValue(
      new ApiError('ROUND_ALREADY_OPEN', 'A round is already open for this service.', 409),
    );
    renderPage();
    await fillForm([['5', '900']]);
    fireEvent.click(screen.getByRole('button', { name: 'Open round' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A round is already open for this service.');
    expect(screen.queryByText('Round detail page')).not.toBeInTheDocument();
  });
});
