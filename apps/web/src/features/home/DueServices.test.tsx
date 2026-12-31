import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { askForService, fetchDueServices, markServiceDone, withdrawAsk } from '../catalog/catalog.api';
import { DueServices, formatDoneDate } from './DueServices';
import { dueService } from './due.fixtures';

vi.mock('../catalog/catalog.api', () => ({
  fetchCatalog: vi.fn(),
  fetchDueServices: vi.fn(),
  markServiceDone: vi.fn(),
  askForService: vi.fn(),
  withdrawAsk: vi.fn(),
}));
const fetchDue = vi.mocked(fetchDueServices);

const pest = dueService({ service: { ...dueService().service, id: 'svc_pest', name: 'Pest Control', slug: 'pest', unitLabel: 'flat', unitLabelPlural: 'flats' }, repeatMonths: 1 });

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<DueServices />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DueServices (FEAT-054)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('says what is due, when it was last done, and what asking means (AC3)', async () => {
    fetchDue.mockResolvedValue([dueService()]);
    renderCard();
    const row = await screen.findByTestId('due-ac');
    expect(within(row).getByRole('heading', { name: 'AC Servicing is due' })).toBeInTheDocument();
    expect(row).toHaveTextContent(`Last done ${formatDoneDate('2026-01-12T06:00:00.000Z')}`);
    expect(row).toHaveTextContent('When it opens, you’re in with 1 AC unit. You can change it or leave.');
  });

  it('one tap asks, and the row then says they have asked (AC4)', async () => {
    fetchDue.mockResolvedValueOnce([dueService()]).mockResolvedValue([dueService({ askedByMe: true })]);
    vi.mocked(askForService).mockResolvedValue({ askCount: 1, askedByMe: true });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for it : AC Servicing' }));
    expect(await screen.findByText(/You asked\. When it opens, you’re in with 1 AC unit/)).toBeInTheDocument();
    expect(askForService).toHaveBeenCalledWith('svc_ac');
    expect(withdrawAsk).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Ask for it : AC Servicing' })).not.toBeInTheDocument();
  });

  it('with a group buy running, the tap opens it instead', async () => {
    fetchDue.mockResolvedValue([dueService({ openRoundId: 'round_7' })]);
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Join the group buy : AC Servicing' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/rounds?join=round_7');
    expect(askForService).not.toHaveBeenCalled();
  });

  it('one that opened since: says so, and the button turns into joining it', async () => {
    fetchDue.mockResolvedValueOnce([dueService()]).mockResolvedValue([dueService({ openRoundId: 'round_7' })]);
    vi.mocked(askForService).mockRejectedValue(new ApiError('ROUND_ALREADY_OPEN', 'open', 409));
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for it : AC Servicing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('just opened');
    expect(await screen.findByRole('button', { name: 'Join the group buy : AC Servicing' })).toBeInTheDocument();
  });

  it('a failed ask says so, and can be tried again', async () => {
    fetchDue.mockResolvedValue([dueService()]);
    vi.mocked(askForService).mockRejectedValue(new Error('down'));
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for it : AC Servicing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t send that');
    expect(screen.getByRole('button', { name: 'Ask for it : AC Servicing' })).toBeEnabled();
  });

  it('"Already done" asks first, says when it comes back, and takes only that row away (AC5)', async () => {
    fetchDue.mockResolvedValue([dueService(), pest]);
    vi.mocked(markServiceDone).mockResolvedValue([pest]);
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'AC Servicing: already done' }));
    expect(screen.getByTestId('confirm-consequence')).toHaveTextContent('We’ll count from today. It shows here again in 6 months.');
    expect(markServiceDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('confirm-yes'));
    await waitFor(() => expect(screen.queryByTestId('due-ac')).not.toBeInTheDocument());
    expect(vi.mocked(markServiceDone).mock.calls[0][0]).toBe('svc_ac');
    expect(screen.getByTestId('due-pest')).toBeInTheDocument();
    expect(screen.queryByTestId('done-confirm')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pest Control: already done' }));
    expect(screen.getByTestId('confirm-consequence')).toHaveTextContent('again in 1 month.');
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(markServiceDone).toHaveBeenCalledTimes(1);
  });

  it('"Already done" after asking says that it takes the ask back', async () => {
    fetchDue.mockResolvedValue([dueService({ askedByMe: true })]);
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'AC Servicing: already done' }));
    expect(screen.getByTestId('confirm-consequence')).toHaveTextContent('This takes back your ask.');
  });

  it('a failed "already done" keeps the row and says so in the sheet', async () => {
    fetchDue.mockResolvedValue([dueService()]);
    vi.mocked(markServiceDone).mockRejectedValue(new Error('down'));
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'AC Servicing: already done' }));
    fireEvent.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save that');
    expect(screen.getByTestId('due-ac')).toBeInTheDocument();
  });

  it('offline, the ask waits and says so', async () => {
    fetchDue.mockResolvedValue([dueService()]);
    renderCard();
    const ask = await screen.findByRole('button', { name: 'Ask for it : AC Servicing' });
    act(() => onlineManager.setOnline(false));
    fireEvent.click(ask);
    expect(await screen.findByRole('button', { name: 'Waiting for a connection… : AC Servicing' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent("You're offline");
  });

  it.each([
    ['nothing is due', () => fetchDue.mockResolvedValue([])],
    ['it cannot be read', () => fetchDue.mockRejectedValue(new Error('down'))],
  ])('shows nothing when %s', async (_name, arrange) => {
    arrange();
    const { container } = renderCard();
    await waitFor(() => expect(fetchDue).toHaveBeenCalled());
    await act(async () => undefined);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('formatDoneDate', () => {
  const now = new Date('2026-12-31T06:00:00.000Z');
  it('is the Indian date, with the year only when it is not this one', () => {
    expect(formatDoneDate('2026-01-12T06:00:00.000Z', now)).toBe('12 Jan');
    expect(formatDoneDate('2026-01-11T19:00:00.000Z', now)).toBe('12 Jan'); // 00:30 in India
    expect(formatDoneDate('2025-01-12T06:00:00.000Z', now)).toBe('12 Jan 2025');
  });
});
