import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import type { AuthResult, ResidentDto } from '@bulk/shared';
import { OnboardingPage } from './OnboardingPage';
import { useAuthStore } from './auth.store';

const resident: ResidentDto = {
  id: 'res_1',
  societyId: 'soc_1',
  phone: '+919876543210',
  name: 'Priya',
  role: 'RESIDENT',
  verifiedAt: '2026-09-16T00:00:00.000Z',
  createdAt: '2026-09-16T00:00:00.000Z',
};

const authResult: AuthResult = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  resident,
};

interface MockResponse {
  ok: boolean;
  status: number;
  body: unknown;
}

function jsonResponse({ ok, status, body }: MockResponse) {
  return { ok, status, json: () => Promise.resolve(body) };
}

/** FEAT-045: every walk through the invite step asks the server first; by default the code is real. */
function inviteCheckAnswer(url: string, answer: MockResponse = INVITE_VALID) {
  return url.endsWith('/auth/invite/check') ? Promise.resolve(jsonResponse(answer)) : null;
}
const INVITE_VALID: MockResponse = { ok: true, status: 200, body: { success: true, data: { valid: true } } };
const INVITE_UNKNOWN: MockResponse = {
  ok: false,
  status: 400,
  body: { success: false, error: { code: 'INVALID_INVITE_CODE', message: 'This is an invalid invite code.' } },
};

/**
 * Route the mocked fetch by URL; verify can be overridden to fail. The OTP request
 * payload is `{ requested: true }` and nothing else — CHORE-007 removed the dev code
 * from the response entirely, so there is no toast to test any more.
 */
function installFetch(verify: MockResponse, requestData: unknown = { requested: true }) {
  // `init` is received (and recorded by vi.fn) so a test can read the body it sent (BUG-019).
  const mock = vi.fn((...args: [RequestInfo | URL, RequestInit?]) => {
    const url = String(args[0]);
    const checked = inviteCheckAnswer(url);
    if (checked) return checked;
    if (url.endsWith('/auth/otp/request')) {
      return Promise.resolve(
        jsonResponse({ ok: true, status: 200, body: { success: true, data: requestData } }),
      );
    }
    if (url.endsWith('/auth/otp/verify')) {
      return Promise.resolve(jsonResponse(verify));
    }
    return Promise.reject(new Error(`unexpected fetch: ${url}`));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

function renderOnboarding(path = '/onboard') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <OnboardingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function walkToOtpStep(mock: ReturnType<typeof installFetch>) {
  fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '+919876543210' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

  await waitFor(() => expect(screen.getByLabelText('6-digit code')).toBeInTheDocument());
  expect(mock.mock.calls.some(([url]) => String(url).endsWith('/auth/otp/request'))).toBe(true);
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    useAuthStore.getState().logout();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('requests an OTP after invite + phone, then verifies and authenticates', async () => {
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();

    await walkToOtpStep(mock);

    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya Sharma' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & continue' }));

    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    expect(mock.mock.calls.some(([url]) => String(url).endsWith('/auth/otp/verify'))).toBe(true);
    expect(useAuthStore.getState().accessToken).toBe('access-1');
  });

  it('needs a name before Verify is enabled, and sends it trimmed (FEAT-048)', async () => {
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    await walkToOtpStep(mock);

    const verify = screen.getByRole('button', { name: 'Verify & continue' });
    expect(screen.getByLabelText('Your name')).toBeRequired();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    expect(verify).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '   ' } });
    expect(verify).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '  Priya Sharma ' } });
    expect(verify).toBeEnabled();
    fireEvent.click(verify);

    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    const call = mock.mock.calls.find(([url]) => String(url).endsWith('/auth/otp/verify'));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ name: 'Priya Sharma' });
  });

  it('keeps all 6 digits when the SMS code "482-913" is pasted (CHORE-028)', async () => {
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    await walkToOtpStep(mock);

    const box = screen.getByLabelText('6-digit code');
    // A maxLength of 6 would make the browser cut the paste to "482-91" before onChange.
    expect(box).not.toHaveAttribute('maxLength');
    fireEvent.change(box, { target: { value: '482-913' } });
    expect(box).toHaveValue('482913');
    fireEvent.change(box, { target: { value: '482-9137' } });
    expect(box).toHaveValue('482913');
  });

  it('sends a bare number in its canonical form, and shows that form back (BUG-019)', async () => {
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '99999 00201' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(screen.getByLabelText('6-digit code')).toBeInTheDocument());

    const request = mock.mock.calls.find(([url]) => String(url).endsWith('/auth/otp/request'));
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({ inviteCode: 'AB12CD34', phone: '+919999900201' });
    expect(screen.getByText('+919999900201')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya Sharma' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & continue' }));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    const verify = mock.mock.calls.find(([url]) => String(url).endsWith('/auth/otp/verify'));
    expect(JSON.parse(String(verify?.[1]?.body))).toMatchObject({ phone: '+919999900201' });
  });

  it('a join link (/onboard?code=) fills in the invite code; an implausible one is ignored (FEAT-032)', () => {
    installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    const { unmount } = renderOnboarding('/onboard?code=ab23cd45');
    expect(screen.getByLabelText('Invite code')).toHaveValue('AB23CD45');
    unmount();
    renderOnboarding('/onboard?code=<script>');
    expect(screen.getByLabelText('Invite code')).toHaveValue('');
  });

  it('an implausible number keeps Send code off and says what a number must look like (BUG-019)', async () => {
    installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '022 2345 6789' } });
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDisabled();
    expect(screen.getByTestId('phone-hint')).toHaveTextContent(/10-digit mobile/);
    expect(screen.getByLabelText('Phone number').getAttribute('aria-describedby')).toContain('phone-hint');
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '98765 43210' } });
    expect(screen.queryByTestId('phone-hint')).not.toBeInTheDocument();
    // FEAT-031: the field holds the local digits; `+91` is a fixed label beside it.
    expect(screen.getByLabelText('Phone number')).toHaveValue('9876543210');
    expect(screen.getByTestId('phone-prefix')).toHaveTextContent('+91');
    expect(screen.getByRole('button', { name: 'Send code' })).toBeEnabled();
  });

  it('a number the server refuses gets the phone message, not a generic apology (BUG-019)', async () => {
    const mock = vi.fn((...args: [RequestInfo | URL, RequestInit?]) =>
      inviteCheckAnswer(String(args[0])) ??
      (String(args[0]).endsWith('/auth/otp/request')
        ? Promise.resolve(jsonResponse({ ok: false, status: 400, body: { success: false, error: { code: 'VALIDATION_ERROR', message: 'phone must be a valid phone number.' } } }))
        : Promise.reject(new Error('unexpected'))),
    );
    vi.stubGlobal('fetch', mock);
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText(/doesn't look like a phone number/)).toBeInTheDocument();
  });

  it('DEV build: the code the stub "sent" arrives as a top toast, and "Use it" fills the field (FEAT-026)', async () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('MODE', 'development');
    const mock = vi.fn((...args: [RequestInfo | URL, RequestInit?]) => {
      const url = String(args[0]);
      const checked = inviteCheckAnswer(url);
      if (checked) return checked;
      if (url.endsWith('/auth/otp/request')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: { requested: true } } }));
      if (url.includes('/dev/otp?phone=')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: { code: '654321' } } }));
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', mock);
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '+919999900201' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByTestId('dev-otp-code')).toHaveTextContent('654321');
    expect(screen.getByRole('status').parentElement).toHaveAttribute('data-placement', 'top');
    expect(screen.getByText('Dev only')).toBeInTheDocument();
    expect(mock.mock.calls.some(([url]) => String(url).includes('/dev/otp?phone=%2B919999900201'))).toBe(true);

    fireEvent.click(screen.getByTestId('dev-otp-use'));
    expect(screen.getByLabelText('6-digit code')).toHaveValue('654321');
    expect(screen.queryByTestId('dev-otp-code')).not.toBeInTheDocument();
  });

  it('DEV build without the dev route (404): no toast, nothing else changes', async () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('MODE', 'development');
    const mock = vi.fn((...args: [RequestInfo | URL, RequestInit?]) => {
      const url = String(args[0]);
      const checked = inviteCheckAnswer(url);
      if (checked) return checked;
      if (url.endsWith('/auth/otp/request')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: { requested: true } } }));
      if (url.includes('/dev/otp')) return Promise.resolve(jsonResponse({ ok: false, status: 404, body: { success: false, error: { code: 'NOT_FOUND', message: 'no' } } }));
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', mock);
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '+919999900201' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(screen.getByLabelText('6-digit code')).toBeInTheDocument());
    // BUG-027: wait out all four tries (~2.8s). A test that ended sooner left the retry loop
    // running, and it called the NEXT test's fetch, which had just asserted nothing was sent.
    await waitFor(() => expect(mock.mock.calls.filter(([url]) => String(url).includes('/dev/otp'))).toHaveLength(4), { timeout: 8_000 });
    expect(screen.queryByTestId('dev-otp-code')).not.toBeInTheDocument();
  });

  it('renders a friendly message when verify returns OTP_INVALID', async () => {
    const mock = installFetch({
      ok: false,
      status: 400,
      body: { success: false, error: { code: 'OTP_INVALID', message: 'Incorrect code.' } },
    });
    renderOnboarding();

    await walkToOtpStep(mock);

    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '000000' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya Sharma' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & continue' }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(/incorrect/i);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });




  it('tells the resident the OTP request is QUEUED when offline, not stuck on "Sending…" (BUG-004)', async () => {
    // The app's front door: offline pauses the mutation, so isPending stayed true
    // forever with no explanation and no way to tell whether the SMS was requested.
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();

    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '+919876543210' } });

    act(() => {
      onlineManager.setOnline(false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByTestId('onboarding-offline')).toHaveTextContent('reconnect');
    // Nothing was SENT: the only calls so far are the page asking which methods exist (FEAT-027)
    // and whether the invite code is real (FEAT-045).
    expect(
      mock.mock.calls.map(([url]) => String(url)).filter((url) => !/\/auth\/(methods|invite\/check)$/.test(url)),
    ).toEqual([]);

    act(() => {
      onlineManager.setOnline(true);
    });
    await waitFor(() =>
      expect(mock.mock.calls.some(([url]) => String(url).endsWith('/auth/otp/request'))).toBe(true),
    );
  });
});

/** FEAT-027 (ADR-0038 §8): WhatsApp leads when the server offers it; the SMS code stays one tap away. */
describe('OnboardingPage — sign in with WhatsApp', () => {
  const session = {
    requestId: 'r'.repeat(43),
    code: 'BS-7KQ2MX',
    waLink: 'https://wa.me/919876543210?text=x',
    matchNumber: 47,
    expiresAt: new Date(Date.now() + 180_000).toISOString(),
  };

  function installWhatsAppFetch(statuses: unknown[]) {
    const sent = new Map<string, unknown>();
    const queue = [...statuses];
    const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const checked = inviteCheckAnswer(url);
      if (checked) return checked;
      if (typeof init?.body === 'string') sent.set(url.replace(/^.*(\/auth\/)/, '$1'), JSON.parse(init.body));
      if (url.endsWith('/auth/methods')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: { whatsapp: true } } }));
      if (url.endsWith('/auth/wa/start')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: session } }));
      if (url.includes('/auth/wa/status/')) {
        const next = queue.length > 1 ? queue.shift() : queue[0];
        return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: next } }));
      }
      if (url.endsWith('/auth/otp/request')) return Promise.resolve(jsonResponse({ ok: true, status: 200, body: { success: true, data: { requested: true } } }));
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', mock);
    return { mock, sent };
  }

  beforeEach(() => {
    useAuthStore.getState().logout();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('after the invite code offers WhatsApp or an SMS code; WhatsApp starts a request for that invite code and signs in when confirmed', async () => {
    const { sent } = installWhatsAppFetch([{ status: 'pending' }, { status: 'confirmed', ...authResult }]);
    renderOnboarding();
    // The method list arrives while the person types the invite code; the test waits for it.
    await waitFor(() => expect(screen.getByRole('main')).toHaveAttribute('data-whatsapp', 'on'));
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByTestId('onboarding-choose')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('continue-whatsapp'));
    await waitFor(() => expect(screen.getByTestId('whatsapp-match-number')).toHaveTextContent('47'));
    expect(sent.get('/auth/wa/start')).toEqual({ inviteCode: 'AB12CD34' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'), { timeout: 15_000 });
    expect(useAuthStore.getState().accessToken).toBe('access-1');
  });

  it('"Use an SMS code instead" returns to the phone step, and Back from there returns to the choice', async () => {
    installWhatsAppFetch([{ status: 'pending' }]);
    renderOnboarding();
    await waitFor(() => expect(screen.getByRole('main')).toHaveAttribute('data-whatsapp', 'on'));
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByTestId('onboarding-choose')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('continue-whatsapp'));
    await waitFor(() => expect(screen.getByTestId('whatsapp-sign-in')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Use an SMS code instead' }));
    expect(screen.getByLabelText('Phone number')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('onboarding-choose')).toBeInTheDocument();
  });

  it('a short invite code never reaches the server; the hint appears only when Continue is tried with it (BUG-021)', async () => {
    const mock = installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'BLUE00' } });
    // Still typing: no error yet (owner: "give error in invite code only if it's wrong").
    expect(screen.queryByTestId('invite-hint')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByTestId('invite-hint')).toHaveTextContent('8 letters and numbers');
    expect(screen.getByLabelText('Invite code')).toBeInTheDocument(); // stayed on the step
    expect(mock.mock.calls.filter(([url]) => !String(url).endsWith('/auth/methods'))).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'BLUE0002' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByTestId('invite-hint')).toBeNull();
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
  });

  it('when the server does not offer WhatsApp, the invite code leads straight to the phone step', async () => {
    installFetch({ ok: true, status: 200, body: { success: true, data: authResult } });
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
    expect(screen.queryByTestId('continue-whatsapp')).toBeNull();
  });
});

/** FEAT-045 (ADR-0052): the invite step asks the server before moving on. */
describe('OnboardingPage — the server checks the invite code', () => {
  function installCheck(answer: MockResponse | (() => Promise<unknown>)) {
    // `init` is recorded by vi.fn through the rest tuple, so a test can read the body it sent.
    const mock = vi.fn((...args: [RequestInfo | URL, RequestInit?]) => {
      const url = String(args[0]);
      if (url.endsWith('/auth/invite/check')) {
        return typeof answer === 'function' ? answer() : Promise.resolve(jsonResponse(answer));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  beforeEach(() => {
    useAuthStore.getState().logout();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
  });

  it('a wrong code stays on the invite step with "This is an invalid invite code."', async () => {
    const mock = installCheck(INVITE_UNKNOWN);
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'ZZ99ZZ99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByTestId('invite-error')).toHaveTextContent('This is an invalid invite code.');
    expect(screen.getByLabelText('Invite code')).toBeInTheDocument();
    expect(screen.getByLabelText('Invite code')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByLabelText('Phone number')).toBeNull();
    expect(screen.queryByTestId('onboarding-choose')).toBeNull();
    const check = mock.mock.calls.find(([url]) => String(url).endsWith('/auth/invite/check'));
    expect(JSON.parse(String(check?.[1]?.body))).toEqual({ inviteCode: 'ZZ99ZZ99' });
  });

  it('editing the code clears the error, and a right code then moves on', async () => {
    let answer = INVITE_UNKNOWN;
    installCheck(() => Promise.resolve(jsonResponse(answer)));
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'ZZ99ZZ99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByTestId('invite-error');

    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    expect(screen.queryByTestId('invite-error')).toBeNull();

    answer = INVITE_VALID;
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
  });

  it('while the server answers, the button reads "Checking…" and cannot be tapped twice', async () => {
    let release: (value: unknown) => void = () => undefined;
    const mock = installCheck(() => new Promise((resolve) => { release = resolve; }));
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    const button = await screen.findByRole('button', { name: 'Checking…' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form') as HTMLFormElement);
    expect(mock.mock.calls.filter(([url]) => String(url).endsWith('/auth/invite/check'))).toHaveLength(1);

    await act(async () => {
      release(jsonResponse(INVITE_VALID));
    });
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
  });

  it('offline: the check is QUEUED and says so, then runs on reconnect (BUG-004 pattern)', async () => {
    const mock = installCheck(INVITE_VALID);
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    act(() => {
      onlineManager.setOnline(false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByTestId('invite-offline')).toHaveTextContent('reconnect');
    expect(mock.mock.calls.filter(([url]) => String(url).endsWith('/auth/invite/check'))).toHaveLength(0);

    act(() => {
      onlineManager.setOnline(true);
    });
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
  });

  it('an edit made while "Checking…" is not advanced on the old code\'s answer (V2 P2-1)', async () => {
    let release: (value: unknown) => void = () => undefined;
    installCheck(() => new Promise((resolve) => { release = resolve; }));
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('button', { name: 'Checking…' });
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'WRONG123' } });

    await act(async () => {
      release(jsonResponse(INVITE_VALID));
    });
    await screen.findByRole('button', { name: 'Continue' });
    expect(screen.queryByLabelText('Phone number')).toBeNull();
    expect(screen.getByLabelText('Invite code')).toHaveValue('WRONG123');
  });

  it('too many wrong codes (429) shows the wait message on the invite step', async () => {
    installCheck({
      ok: false,
      status: 429,
      body: { success: false, error: { code: 'INVITE_CHECK_RATE_LIMITED', message: 'Too many invite codes tried. Try again later.' } },
    });
    renderOnboarding();
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB12CD34' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByTestId('invite-error')).toHaveTextContent(/wait/);
    expect(screen.queryByLabelText('Phone number')).toBeNull();
  });
});
