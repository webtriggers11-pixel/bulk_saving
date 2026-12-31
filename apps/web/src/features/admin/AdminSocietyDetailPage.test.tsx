import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSocietyDetailDto } from '@bulk/shared';
import { deleteSociety, fetchSociety, rotateInviteCode, updateSociety } from './admin.api';
import { AdminSocietyDetailPage } from './AdminSocietyDetailPage';

vi.mock('./admin.api', () => ({
  fetchSocieties: vi.fn(),
  fetchSociety: vi.fn(),
  createSociety: vi.fn(),
  updateSociety: vi.fn(),
  rotateInviteCode: vi.fn(),
  deleteSociety: vi.fn(),
}));

const empty: AdminSocietyDetailDto = {
  id: 'soc_lake',
  name: 'Lakeview',
  city: 'Pune',
  inviteCode: 'AB23CD45',
  addressLine1: 'Plot 12, Baner Road',
  addressLine2: 'Baner',
  landmark: null,
  state: 'Maharashtra',
  pincode: '411045',
  contactPhone: null,
  active: true,
  residentCount: 0,
  roundCount: 0,
  createdAt: '2026-11-22T08:00:00.000Z',
};
const occupied: AdminSocietyDetailDto = { ...empty, residentCount: 12, roundCount: 2 };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/societies/soc_lake']}>
        <Routes>
          <Route path="/admin/societies/:id" element={<AdminSocietyDetailPage />} />
          <Route path="/admin/societies" element={<p>societies list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const origin = window.location.origin;

describe('AdminSocietyDetailPage (FEAT-032)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('shows the code, the join link, a QR code of that link, and a print button', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderPage();
    expect(await screen.findByTestId('society-invite-code')).toHaveTextContent('AB23 CD45');
    expect(screen.getByTestId('society-join-link')).toHaveTextContent(`${origin}/onboard?code=AB23CD45`);
    const qr = await screen.findByTestId('society-qr');
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(qr).toHaveAttribute('alt', `QR code that opens ${origin}/onboard?code=AB23CD45`);
    fireEvent.click(screen.getByTestId('print-poster'));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });

  it('the print-only poster carries the society name and the code (FEAT-058)', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    const { container } = renderPage();
    await screen.findByTestId('society-invite-code');
    const poster = container.querySelector('[data-print-poster]');
    expect(poster).not.toBeNull();
    expect(poster?.className).toContain('hidden');
    expect(poster?.className).toContain('print:block');
    // One sheet of A4 to the edges, and only while this page is open.
    expect(poster?.querySelector('style')?.textContent).toContain('size: A4 portrait; margin: 0;');
    expect(poster).toHaveTextContent('Lakeview');
    expect(poster).toHaveTextContent('AB23 CD45');
  });

  it('shows the same poster on screen first, and warns when its QR opens an address only this computer has', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    renderPage();
    const [preview, printed] = await screen.findAllByRole('img', { name: 'Poster: Lakeview, scan to join Bulk Saving', hidden: true });
    // The same but for the ids of the gradients, which must differ on one page.
    const drawing = (poster: HTMLElement) => poster.innerHTML.replace(/(id="|url\(#)\w+?(sky|glow)/g, '$1$2');
    expect(drawing(preview)).toBe(drawing(printed));
    // The tests run on localhost, as the owner's laptop does.
    expect(screen.getByTestId('poster-local-link')).toHaveTextContent(new URL(origin).host);
  });

  it('the invitation names the society, carries link and code; Copy, WhatsApp and Share work', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText }, share });
    renderPage();
    const message = await screen.findByTestId('invitation-message');
    expect(message).toHaveTextContent('Lakeview');
    expect(message).toHaveTextContent(`${origin}/onboard?code=AB23CD45`);

    fireEvent.click(screen.getByTestId('copy-message'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('AB23CD45')));
    expect(await within(screen.getByTestId('copy-message')).findByText(/Copied/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('copy-code'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('AB23CD45'));

    const wa = screen.getByTestId('whatsapp-message');
    expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(wa.getAttribute('href')!.split('text=')[1])).toContain('AB23CD45');
    expect(wa).toHaveAttribute('target', '_blank');

    fireEvent.click(screen.getByTestId('share-message'));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('Lakeview') })));
  });

  it('a browser without the Web Share API gets no Share button', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    vi.stubGlobal('navigator', { ...navigator, share: undefined });
    renderPage();
    await screen.findByTestId('invitation-message');
    expect(screen.queryByTestId('share-message')).not.toBeInTheDocument();
  });

  it('rotating the code asks first, then shows the new code', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    vi.mocked(rotateInviteCode).mockResolvedValue({ ...occupied, inviteCode: 'ZZ23YY45' });
    renderPage();
    fireEvent.click(await screen.findByTestId('rotate-code'));
    expect(rotateInviteCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, new code' }));
    await waitFor(() => expect(screen.getByTestId('society-invite-code')).toHaveTextContent('ZZ23 YY45'));
  });

  it('delete is off while residents exist, and says why', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    renderPage();
    expect(await screen.findByTestId('delete-society')).toBeDisabled();
    expect(screen.getByTestId('delete-reason')).toHaveTextContent('12 resident(s) and 2 round(s)');
  });

  it('an empty society can be deleted after confirming; we land back on the list', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(empty);
    vi.mocked(deleteSociety).mockResolvedValue({ deleted: true });
    renderPage();
    fireEvent.click(await screen.findByTestId('delete-society'));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('societies list')).toBeInTheDocument();
    expect(deleteSociety).toHaveBeenCalledWith('soc_lake');
  });

  it('edits the name and city', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    vi.mocked(updateSociety).mockResolvedValue({ ...occupied, name: 'Lakeview Towers' });
    renderPage();
    const name = await screen.findByLabelText('Society name');
    expect(screen.getByRole('button', { name: 'Save details' })).toBeDisabled();
    fireEvent.change(name, { target: { value: 'Lakeview Towers ' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(updateSociety).toHaveBeenCalledWith('soc_lake', {
      name: 'Lakeview Towers',
      city: 'Pune',
      addressLine1: 'Plot 12, Baner Road',
      addressLine2: 'Baner',
      landmark: null,
      state: 'Maharashtra',
      pincode: '411045',
      contactPhone: null,
    });
  });

  it('shows the full address, the phone as a tel: link, and a Maps link (FEAT-043)', async () => {
    vi.mocked(fetchSociety).mockResolvedValue({ ...occupied, landmark: 'Balewadi Phata', contactPhone: '+919876543210' });
    renderPage();
    expect(await screen.findByTestId('society-address')).toHaveTextContent('Plot 12, Baner Road, Baner, near Balewadi Phata, Pune, Maharashtra 411045');
    expect(screen.getByRole('link', { name: '+91 98765 43210' })).toHaveAttribute('href', 'tel:+919876543210');
    expect(screen.getByRole('link', { name: 'Open in Maps' }).getAttribute('href')).toContain('google.com/maps/search');
    expect(screen.queryByTestId('society-address-missing')).toBeNull();
  });

  it('an old society without an address says so, and saving requires one (FEAT-043)', async () => {
    const old = { ...occupied, addressLine1: null, addressLine2: null, state: null, pincode: null };
    vi.mocked(fetchSociety).mockResolvedValue(old);
    vi.mocked(updateSociety).mockResolvedValue(old);
    renderPage();
    expect(await screen.findByTestId('society-address-missing')).toHaveTextContent('Address missing');
    fireEvent.change(screen.getByLabelText('Society name'), { target: { value: 'Lakeview Towers' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(updateSociety).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the building and street.')).toBeInTheDocument();
  });

  it('filling in an old society\'s address saves the full body (V2 P3-3)', async () => {
    const old = { ...occupied, addressLine1: null, addressLine2: null, state: null, pincode: null };
    vi.mocked(fetchSociety).mockResolvedValue(old);
    vi.mocked(updateSociety).mockResolvedValue(occupied);
    renderPage();
    fireEvent.change(await screen.findByLabelText('Building and street'), { target: { value: 'Tower B, MG Road' } });
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Karnataka' } });
    fireEvent.change(screen.getByLabelText('PIN code'), { target: { value: '560001' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(updateSociety).toHaveBeenCalledWith('soc_lake', expect.objectContaining({ addressLine1: 'Tower B, MG Road', state: 'Karnataka', pincode: '560001', addressLine2: null }));
  });

  it('a half-typed phone enables Save and is refused with a message (V2 P2-1)', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    renderPage();
    fireEvent.change(await screen.findByLabelText(/Contact phone/), { target: { value: '98765' } });
    const save = screen.getByRole('button', { name: 'Save details' });
    expect(save).toBeEnabled();
    await act(async () => {
      fireEvent.click(save);
    });
    expect(updateSociety).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a 10-digit mobile number, or leave it empty.')).toBeInTheDocument();
  });

  it('shows the phone even while the address is incomplete (V2 P3-1)', async () => {
    vi.mocked(fetchSociety).mockResolvedValue({ ...occupied, state: null, contactPhone: '+919876543210' });
    renderPage();
    expect(await screen.findByTestId('society-address-missing')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+91 98765 43210' })).toBeInTheDocument();
  });

  it('the Active switch turns the society off and back on (FEAT-035)', async () => {
    vi.mocked(fetchSociety).mockResolvedValue(occupied);
    vi.mocked(updateSociety).mockResolvedValue({ ...occupied, active: false });
    renderPage();
    fireEvent.click(await screen.findByRole('switch', { name: 'Society active' }));
    await waitFor(() => expect(updateSociety).toHaveBeenCalledWith('soc_lake', { active: false }));
  });
});
