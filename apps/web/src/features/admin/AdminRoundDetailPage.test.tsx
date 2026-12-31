import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../../lib/api';
import {
  activeVendor,
  assignedRoundDetail,
  deliveredCommission,
  inactiveVendor,
  roundDetail,
  type RoundDetailFixture,
} from './admin.fixtures';
import {
  assignRound,
  cancelRound,
  closeRound,
  deliverRound,
  fetchAdminRound,
  fetchRoundParticipants,
  fetchVendors,
  reopenRound,
  setPayment,
  updateCommission,
  updateRound,
} from './admin.api';
import { AdminRoundDetailPage } from './AdminRoundDetailPage';
import { page } from '../../test/page';

// Mock the whole API module so the hooks resolve against these fakes, never fetch.
vi.mock('./admin.api', () => ({
  fetchDashboard: vi.fn(),
  fetchSocieties: vi.fn(),
  fetchServices: vi.fn(),
  fetchAdminRounds: vi.fn(),
  fetchAdminRound: vi.fn(),
  fetchRoundParticipants: vi.fn(),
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
  updateRound: vi.fn(),
  reopenRound: vi.fn(),
  updateCommission: vi.fn(),
}));

// FEAT-044: fixtures carry `participants`; the paged endpoint serves them from the current round mock.
const fetchAdminRoundMock = vi.mocked(fetchAdminRound) as unknown as Mock<(id: string) => Promise<RoundDetailFixture>>;
const fetchVendorsMock = vi.mocked(fetchVendors);
const assignRoundMock = vi.mocked(assignRound);
const closeRoundMock = vi.mocked(closeRound);
const cancelRoundMock = vi.mocked(cancelRound);
const deliverRoundMock = vi.mocked(deliverRound);
const setPaymentMock = vi.mocked(setPayment);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/rounds/round_1']}>
        <Routes>
          <Route path="/admin/rounds/:id" element={<AdminRoundDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminRoundDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchVendorsMock.mockResolvedValue(page([activeVendor, inactiveVendor]));
    // Calls the round mock's implementation directly, so its call count stays the page's own.
    vi.mocked(fetchRoundParticipants).mockImplementation(async () => {
      const round = await fetchAdminRoundMock.getMockImplementation()?.('round_1');
      return page(round?.participants ?? []);
    });
  });

  it('OPEN: shows Close and Cancel only, and closing calls closeRound', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail());
    closeRoundMock.mockResolvedValue({} as never);
    renderPage();

    const close = await screen.findByRole('button', { name: 'Close round' });
    expect(fetchAdminRoundMock).toHaveBeenCalledWith('round_1');
    expect(screen.getByText('Cancel round')).toBeInTheDocument();
    expect(screen.queryByText('Mark delivered')).not.toBeInTheDocument();
    expect(screen.queryByText('Assign vendor')).not.toBeInTheDocument();
    // No vendor yet, so no payment toggles.
    expect(screen.queryByText('Mark collected')).not.toBeInTheDocument();
    // Unnamed resident falls back to "Resident".
    expect((await screen.findAllByTestId('participant-row'))[1]).toHaveTextContent('Resident');

    fireEvent.click(close);
    await waitFor(() => expect(closeRoundMock).toHaveBeenCalledWith('round_1'));
  });

  it('CLOSED_MET: assign form lists only active vendors and submits vendorId + finalPrice', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail({ status: 'CLOSED_MET' }));
    assignRoundMock.mockResolvedValue(assignedRoundDetail());
    renderPage();

    const submit = await screen.findByRole('button', { name: 'Assign vendor' });
    expect(screen.queryByText('Close round')).not.toBeInTheDocument();
    expect(screen.queryByText('Mark delivered')).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /CoolFix/ })).toBeInTheDocument();
    expect(screen.queryByText(/OldCo/)).not.toBeInTheDocument();
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: 'ven_1' } });
    fireEvent.change(screen.getByLabelText('Final price per AC unit (₹)'), { target: { value: '0' } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Final price per AC unit (₹)'), { target: { value: '750' } });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    await waitFor(() =>
      // FEAT-056: this vendor has no usual commission, and the field was left empty: none.
      expect(assignRoundMock).toHaveBeenCalledWith('round_1', { vendorId: 'ven_1', finalPrice: 750, commissionBps: null }),
    );
  });

  it('CLOSED_MET with no active vendors links to the vendors page', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail({ status: 'CLOSED_MET' }));
    fetchVendorsMock.mockResolvedValue(page([inactiveVendor]));
    renderPage();

    const link = await screen.findByRole('link', { name: 'Add a vendor' });
    expect(link).toHaveAttribute('href', '/admin/vendors');
  });

  it('ASSIGNED: shows Deliver and payment toggles that call setPayment', async () => {
    fetchAdminRoundMock.mockResolvedValue(assignedRoundDetail());
    deliverRoundMock.mockResolvedValue(assignedRoundDetail());
    setPaymentMock.mockResolvedValue(assignedRoundDetail().participants[0]);
    renderPage();

    const deliver = await screen.findByRole('button', { name: 'Mark delivered' });
    expect(screen.queryByText('Close round')).not.toBeInTheDocument();
    expect(screen.getByTestId('final-price')).toHaveTextContent('₹800');
    expect(screen.getByTestId('payment-summary')).toHaveTextContent(
      '1 of 2 paid · ₹1,600 collected · ₹3,200 outstanding',
    );

    const participantsBefore = vi.mocked(fetchRoundParticipants).mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Mark collected for Asha' }));
    await waitFor(() =>
      expect(setPaymentMock).toHaveBeenCalledWith('round_1', 'p_1', { collected: true }),
    );
    // FEAT-044 V2 P3-5: the toggle refreshes the paged participants (same key prefix as the round).
    await waitFor(() => expect(vi.mocked(fetchRoundParticipants).mock.calls.length).toBeGreaterThan(participantsBefore));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Undo payment for Resident' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo payment for Resident' }));
    await waitFor(() =>
      expect(setPaymentMock).toHaveBeenCalledWith('round_1', 'p_2', { collected: false }),
    );

    fireEvent.click(deliver);
    await waitFor(() => expect(deliverRoundMock).toHaveBeenCalledWith('round_1'));
  });

  it('cancel asks first (FEAT-024)', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail());
    cancelRoundMock.mockResolvedValue({} as never);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel round' }));
    expect(cancelRoundMock).not.toHaveBeenCalled();

    // Backing out does nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Keep round' }));
    expect(screen.queryByTestId('cancel-confirm')).not.toBeInTheDocument();
    expect(cancelRoundMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel round' }));
    // FEAT-039: a reason is required before the danger button works.
    expect(screen.getByRole('button', { name: 'Yes, cancel round' })).toBeDisabled();
    fireEvent.change(screen.getByTestId('cancel-reason'), { target: { value: 'ab' } });
    expect(screen.getByRole('button', { name: 'Yes, cancel round' })).toBeDisabled();
    fireEvent.change(screen.getByTestId('cancel-reason'), { target: { value: '  Vendor unavailable  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel round' }));
    await waitFor(() => expect(cancelRoundMock).toHaveBeenCalledWith('round_1', 'Vendor unavailable'));
  });

  it('a refused cancel stays in the sheet with its reason (FEAT-024 AC1)', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail());
    cancelRoundMock.mockRejectedValue(new ApiError('ROUND_CLOSED', 'Already closed.', 409));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel round' }));
    fireEvent.change(screen.getByTestId('cancel-reason'), { target: { value: 'Vendor unavailable' } });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel round' }));
    await waitFor(() => expect(cancelRoundMock).toHaveBeenCalled());
    expect(screen.getByRole('dialog', { name: 'Cancel this round?' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent(/Already closed/);
  });

  it('DELIVERED: no lifecycle actions, payment toggles still available', async () => {
    fetchAdminRoundMock.mockResolvedValue({ ...assignedRoundDetail(), status: 'DELIVERED' });
    renderPage();

    await screen.findByRole('button', { name: 'Mark collected for Asha' });
    expect(screen.queryByText('Cancel round')).not.toBeInTheDocument();
    expect(screen.queryByText('Mark delivered')).not.toBeInTheDocument();
  });

  it('shows the server error message inline when an action fails', async () => {
    fetchAdminRoundMock.mockResolvedValue(roundDetail());
    closeRoundMock.mockRejectedValue(
      new ApiError('INVALID_ROUND_TRANSITION', 'Round is no longer open.', 409),
    );
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Close round' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Round is no longer open.');
    // A failed action refetches the round (it likely changed underneath the page).
    await waitFor(() => expect(fetchAdminRoundMock).toHaveBeenCalledTimes(2));
  });

  it('shows the round rating summary and what each resident said (FEAT-009)', async () => {
    const base = assignedRoundDetail();
    fetchAdminRoundMock.mockResolvedValue({
      ...base,
      ratings: { average: 3.5, count: 2 },
      participants: [
        {
          ...base.participants[0],
          rating: { stars: 5, comment: 'Excellent.', ratedAt: '2026-09-18T10:00:00.000Z' },
        },
        { ...base.participants[1], rating: null },
      ],
    });
    renderPage();

    expect(await screen.findByTestId('round-rating')).toHaveTextContent('3.5 (2)');
    const cells = (await screen.findAllByTestId('participant-rating')).map((el) => el.textContent);
    expect(cells[0]).toContain('5 / 5');
    expect(cells[0]).toContain('Excellent.');
    // A participant who has not rated shows a dash, never a zero.
    expect(cells[1]).toBe('—');
  });

  it('says so explicitly when a round has no ratings', async () => {
    fetchAdminRoundMock.mockResolvedValue({
      ...assignedRoundDetail(),
      ratings: { average: null, count: 0 },
    });
    renderPage();

    expect(await screen.findByTestId('round-rating')).toHaveTextContent('No ratings yet');
  });

  it('names the service’s unit everywhere on the page, including the PRICE field (FEAT-010)', async () => {
    // The reviewer's mutation run showed this file stayed green with the label helpers
    // stubbed — which is exactly where two generic renders survived, one of them the
    // per-unit price that amountDue bills against.
    const painting = {
      id: 'svc_paint',
      name: 'Painting',
      slug: 'painting',
      category: 'Renovation',
      unitLabel: 'room',
      unitLabelPlural: 'rooms',
      unitDescription: 'One room, walls only.',
    };
    fetchAdminRoundMock.mockResolvedValue({
      ...roundDetail({ status: 'CLOSED_MET' }),
      service: painting,
      tiers: [{ threshold: 5, price: 3500 }],
    });
    fetchVendorsMock.mockResolvedValue(page([activeVendor]));
    renderPage();

    await screen.findByText('Painting');
    // Facts, tiers and the participants column.
    expect(screen.getByText('Rooms / residents')).toBeInTheDocument();
    expect(screen.getByText(/5 rooms\+/)).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: 'Rooms' })).toBeInTheDocument();
    // The money field: a negotiated price is per WHAT.
    expect(await screen.findByLabelText('Final price per room (₹)')).toBeInTheDocument();
    // And nothing on the page still says the generic word.
    expect(screen.queryByText(/per unit/i)).not.toBeInTheDocument();
  });

  describe('Edit round (FEAT-038)', () => {
    it('an OPEN round opens the editor prefilled; saving sends only what changed', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail());
      vi.mocked(updateRound).mockResolvedValue(roundDetail({ tiers: [{ threshold: 5, price: 850 }, { threshold: 10, price: 700 }] }));
      renderPage();
      fireEvent.click(await screen.findByTestId('edit-round-open'));
      const price1 = screen.getByLabelText('Tier 1 price (₹)');
      expect(price1).toHaveValue(900);
      expect(screen.getByLabelText('Tier 2 threshold (AC units)')).toHaveValue(10);
      fireEvent.change(price1, { target: { value: '850' } });
      fireEvent.click(screen.getByTestId('edit-round-save'));
      await waitFor(() => expect(updateRound).toHaveBeenCalled());
      expect(vi.mocked(updateRound).mock.calls[0]).toEqual(['round_1', { tiers: [{ threshold: 5, price: 850 }, { threshold: 10, price: 700 }] }]);
      expect(await screen.findByText('Saved')).toBeInTheDocument();
    });

    it('a new deadline is sent as an ISO instant', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail());
      vi.mocked(updateRound).mockResolvedValue(roundDetail());
      renderPage();
      fireEvent.click(await screen.findByTestId('edit-round-open'));
      fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2030-01-15T18:30' } });
      fireEvent.click(screen.getByTestId('edit-round-save'));
      await waitFor(() => expect(updateRound).toHaveBeenCalled());
      expect(vi.mocked(updateRound).mock.calls[0][1]).toEqual({ deadline: new Date('2030-01-15T18:30').toISOString() });
    });

    it('bad tiers are refused before calling the API; a server refusal is shown', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail());
      vi.mocked(updateRound).mockRejectedValue(new ApiError('ROUND_CLOSED', 'Only an open round can be edited. This one has already closed.', 409));
      renderPage();
      fireEvent.click(await screen.findByTestId('edit-round-open'));
      fireEvent.change(screen.getByLabelText('Tier 2 threshold (AC units)'), { target: { value: '5' } });
      fireEvent.click(screen.getByTestId('edit-round-save'));
      expect(await screen.findByText('Tier thresholds must be strictly ascending.')).toBeInTheDocument();
      expect(updateRound).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Tier 2 threshold (AC units)'), { target: { value: '12' } });
      fireEvent.click(screen.getByTestId('edit-round-save'));
      expect(await screen.findByText(/already closed/)).toBeInTheDocument();
    });

    it('an old round with rising prices can still have just its deadline moved (V2 P2-3)', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail({ tiers: [{ threshold: 5, price: 700 }, { threshold: 6, price: 800 }] }));
      vi.mocked(updateRound).mockResolvedValue(roundDetail());
      renderPage();
      fireEvent.click(await screen.findByTestId('edit-round-open'));
      fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2030-01-15T18:30' } });
      fireEvent.click(screen.getByTestId('edit-round-save'));
      await waitFor(() => expect(updateRound).toHaveBeenCalled());
      expect(vi.mocked(updateRound).mock.calls[0][1]).toEqual({ deadline: new Date('2030-01-15T18:30').toISOString() });
    });

    it('saving with nothing changed sends nothing; Cancel closes the editor', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail());
      renderPage();
      fireEvent.click(await screen.findByTestId('edit-round-open'));
      fireEvent.click(screen.getByTestId('edit-round-save'));
      await waitFor(() => expect(screen.queryByTestId('edit-round-save')).not.toBeInTheDocument());
      expect(updateRound).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('edit-round-open'));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByTestId('edit-round-save')).not.toBeInTheDocument();
    });

    it('is not offered once the round has closed', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail({ status: 'CLOSED_MET' }));
      renderPage();
      await screen.findByText('AC Servicing');
      expect(screen.queryByTestId('edit-round')).not.toBeInTheDocument();
    });
  });

  describe('Commission when assigning (FEAT-056)', () => {
    const LABEL = 'Commission for this job (%)';
    const pipePro = { ...activeVendor, id: 'ven_3', name: 'PipePro', commissionBps: 1250 };
    const drainCo = { ...activeVendor, id: 'ven_4', name: 'DrainCo', commissionBps: 1000 };

    async function openForm() {
      fetchAdminRoundMock.mockResolvedValue(roundDetail({ status: 'CLOSED_MET' }));
      fetchVendorsMock.mockResolvedValue(page([activeVendor, pipePro, drainCo]));
      assignRoundMock.mockResolvedValue(assignedRoundDetail());
      renderPage();
      const submit = await screen.findByRole('button', { name: 'Assign vendor' });
      fireEvent.change(screen.getByLabelText('Final price per AC unit (₹)'), { target: { value: '750' } });
      return submit;
    }
    const pick = (id: string) => fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: id } });

    it('follows the chosen vendor, and is sent as shown', async () => {
      const submit = await openForm();
      expect(screen.getByLabelText(LABEL)).toHaveValue('');
      pick('ven_3');
      expect(screen.getByLabelText(LABEL)).toHaveValue('12.5');
      pick('ven_1');
      expect(screen.getByLabelText(LABEL)).toHaveValue('');
      pick('ven_4');
      expect(screen.getByLabelText(LABEL)).toHaveValue('10');
      fireEvent.click(submit);
      await waitFor(() =>
        expect(assignRoundMock).toHaveBeenCalledWith('round_1', { vendorId: 'ven_4', finalPrice: 750, commissionBps: 1000 }),
      );
    });

    it('keeps what the admin typed when the vendor changes', async () => {
      const submit = await openForm();
      pick('ven_3');
      fireEvent.change(screen.getByLabelText(LABEL), { target: { value: '15' } });
      pick('ven_4');
      expect(screen.getByLabelText(LABEL)).toHaveValue('15');
      fireEvent.click(submit);
      await waitFor(() =>
        expect(assignRoundMock).toHaveBeenCalledWith('round_1', { vendorId: 'ven_4', finalPrice: 750, commissionBps: 1500 }),
      );
    });

    it('emptied by the admin means none, though the vendor has a usual one', async () => {
      const submit = await openForm();
      pick('ven_3');
      fireEvent.change(screen.getByLabelText(LABEL), { target: { value: '' } });
      expect(screen.getByLabelText(LABEL)).toHaveValue('');
      fireEvent.click(submit);
      await waitFor(() =>
        expect(assignRoundMock).toHaveBeenCalledWith('round_1', { vendorId: 'ven_3', finalPrice: 750, commissionBps: null }),
      );
    });

    it('a value the server would refuse holds the button and says why', async () => {
      const submit = await openForm();
      pick('ven_3');
      expect(submit).toBeEnabled();
      fireEvent.change(screen.getByLabelText(LABEL), { target: { value: '60' } });
      expect(submit).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent('Enter 0 to 50, in steps of 0.5');
    });
  });

  describe('Commission card (FEAT-056)', () => {
    const updateCommissionMock = vi.mocked(updateCommission);
    const delivered = (over: Partial<typeof deliveredCommission> = {}): RoundDetailFixture => ({
      ...assignedRoundDetail(),
      status: 'DELIVERED',
      deliveredAt: '2026-09-28T09:00:00.000Z',
      commission: { ...deliveredCommission, ...over },
    });

    // In braces: Vitest calls a function returned from beforeEach as clean-up, and a mock is one.
    beforeEach(() => {
      updateCommissionMock.mockResolvedValue(delivered());
    });
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    it('is not there before a vendor is assigned', async () => {
      fetchAdminRoundMock.mockResolvedValue(roundDetail());
      renderPage();
      await screen.findByText('AC Servicing');
      expect(screen.queryByTestId('commission-card')).not.toBeInTheDocument();
    });

    it('shows the rate, what is earned and what is still expected', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered());
      renderPage();
      expect(await screen.findByTestId('commission-rate-shown')).toHaveTextContent('12.5%');
      expect(screen.getByTestId('commission-earned')).toHaveTextContent('₹200');
      expect(screen.getByTestId('commission-expected')).toHaveTextContent('₹400');
      expect(screen.getByTestId('commission-settled-shown')).toHaveTextContent('Not yet');
      expect(screen.getByTestId('commission-outstanding')).toHaveTextContent('₹200');
    });

    it('cannot be settled before the job is delivered', async () => {
      fetchAdminRoundMock.mockResolvedValue(assignedRoundDetail());
      renderPage();
      expect(await screen.findByTestId('commission-expected')).toHaveTextContent('₹600');
      expect(screen.queryByRole('button', { name: 'Mark as settled' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Change rate' })).toBeInTheDocument();
    });

    it('says "No commission set" on an older job, and one can be added', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered({ bps: null, earned: 0, expected: 0, outstanding: 0 }));
      renderPage();
      expect(await screen.findByTestId('commission-none')).toHaveTextContent('No commission set');
      expect(screen.queryByTestId('commission-earned')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mark as settled' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Add commission' }));
      fireEvent.change(screen.getByLabelText('Commission for this job (%)'), { target: { value: '12.5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(updateCommissionMock).toHaveBeenCalledWith('round_1', { bps: 1250 }));
      await waitFor(() => expect(screen.queryByLabelText('Commission for this job (%)')).not.toBeInTheDocument());
    });

    it('marks it as settled, with the earned amount filled in and open to change', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered());
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Mark as settled' }));
      const amount = screen.getByLabelText('Total the vendor has paid you (₹)');
      expect(amount).toHaveValue(200);
      fireEvent.change(amount, { target: { value: '0' } });
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
      fireEvent.change(amount, { target: { value: '150' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(updateCommissionMock).toHaveBeenCalledWith('round_1', { settled: 150 }));
    });

    it('undoing asks first', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered({ settled: 200, settledAt: '2026-10-01T09:00:00.000Z', outstanding: 0 }));
      renderPage();
      expect(await screen.findByTestId('commission-settled-shown')).toHaveTextContent('₹200');
      fireEvent.click(screen.getByRole('button', { name: 'Undo settlement' }));
      expect(screen.getByRole('dialog', { name: 'Undo this settlement?' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Keep it settled' }));
      expect(screen.queryByTestId('undo-settlement-confirm')).not.toBeInTheDocument();
      expect(updateCommissionMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Undo settlement' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes, undo it' }));
      await waitFor(() => expect(updateCommissionMock).toHaveBeenCalledWith('round_1', { settled: null }));
      await waitFor(() => expect(screen.queryByTestId('undo-settlement-confirm')).not.toBeInTheDocument());
    });

    it('says so when the vendor has paid more than the job has earned', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered({ earned: 0, expected: 600, settled: 200, settledAt: '2026-10-01T09:00:00.000Z', outstanding: -200 }));
      renderPage();
      expect(await screen.findByTestId('commission-overpaid')).toHaveTextContent('₹200 more than this job has earned');
    });

    it('a refusal stays in the form with its reason', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered({ settled: 200, settledAt: '2026-10-01T09:00:00.000Z', outstanding: 0 }));
      updateCommissionMock.mockRejectedValue(new ApiError('COMMISSION_SETTLED', 'Undo the settlement before removing the commission.', 409));
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Change rate' }));
      const field = screen.getByLabelText('Commission for this job (%)');
      expect(field).toHaveValue('12.5');
      fireEvent.change(field, { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('Undo the settlement before removing the commission.')).toBeInTheDocument();
      expect(updateCommissionMock).toHaveBeenCalledWith('round_1', { bps: null });
      expect(screen.getByLabelText('Commission for this job (%)')).toBeInTheDocument();
    });

    it('offline, the change waits and says so (BUG-004)', async () => {
      fetchAdminRoundMock.mockResolvedValue(delivered());
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Mark as settled' }));
      act(() => {
        onlineManager.setOnline(false);
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByTestId('commission-offline')).toHaveTextContent('reconnect');
      expect(updateCommissionMock).not.toHaveBeenCalled();
      act(() => {
        onlineManager.setOnline(true);
      });
      await waitFor(() => expect(updateCommissionMock).toHaveBeenCalledTimes(1));
    });
  });

  describe('Cancelled round: reason and reopen (FEAT-039)', () => {
    const cancelled = () => roundDetail({ status: 'CANCELLED', cancelReason: 'Vendor unavailable', cancelledAt: '2026-11-20T10:00:00.000Z', canReopen: true });

    it('shows the reason and reopens with a new deadline', async () => {
      fetchAdminRoundMock.mockResolvedValue(cancelled());
      vi.mocked(reopenRound).mockResolvedValue(roundDetail());
      renderPage();
      expect(await screen.findByTestId('cancel-reason-shown')).toHaveTextContent('Reason: Vendor unavailable');
      fireEvent.click(screen.getByTestId('reopen-round'));
      expect(await screen.findByText('Choose a new deadline.')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('New deadline'), { target: { value: '2030-01-15T18:30' } });
      fireEvent.click(screen.getByTestId('reopen-round'));
      await waitFor(() => expect(reopenRound).toHaveBeenCalledWith('round_1', new Date('2030-01-15T18:30').toISOString()));
    });

    it('says why a round that had a vendor cannot be reopened', async () => {
      fetchAdminRoundMock.mockResolvedValue({ ...cancelled(), canReopen: false });
      renderPage();
      expect(await screen.findByTestId('reopen-blocked')).toHaveTextContent("can't be reopened");
      expect(screen.queryByTestId('reopen-round')).not.toBeInTheDocument();
    });

    it('shows the server\'s refusal (another round open for the pair)', async () => {
      fetchAdminRoundMock.mockResolvedValue(cancelled());
      vi.mocked(reopenRound).mockRejectedValue(new ApiError('ROUND_ALREADY_OPEN', 'An open round already exists for this service in this society.', 409));
      renderPage();
      fireEvent.change(await screen.findByLabelText('New deadline'), { target: { value: '2030-01-15T18:30' } });
      fireEvent.click(screen.getByTestId('reopen-round'));
      expect(await screen.findByText(/already exists/)).toBeInTheDocument();
    });
  });
});
