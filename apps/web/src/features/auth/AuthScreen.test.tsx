import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginPage } from './AdminLoginPage';
import { OnboardingPage } from './OnboardingPage';

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/onboard" element={<OnboardingPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('sign-in screens', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['/onboard', '/admin/login'])('%s is pinned to the visible screen, never 100vh (BUG-041)', (path) => {
    const { container } = renderAt(path);
    expect(screen.getByTestId('auth-screen')).toHaveClass('fixed', 'inset-0', 'overflow-y-auto');
    // Blocking overscroll also blocks panning a zoomed page to the form (V2 P2).
    expect(screen.getByTestId('auth-screen').className).not.toMatch(/overscroll-/);
    expect(container.innerHTML).not.toContain('min-h-screen');
  });

  it('links from resident sign-in to admin sign-in, and back (CHORE-029)', () => {
    renderAt('/onboard');
    fireEvent.click(screen.getByRole('link', { name: 'Admin sign-in' }));
    expect(screen.getByRole('heading', { name: 'Your admin number' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Resident sign-in' }));
    expect(screen.getByRole('heading', { name: 'Enter your invite code' })).toBeInTheDocument();
  });

  it('keeps the invite code across a trip to the admin door and back (CHORE-029 V2)', () => {
    renderAt('/onboard?code=AB12CD34');
    fireEvent.click(screen.getByRole('link', { name: 'Admin sign-in' }));
    fireEvent.click(screen.getByRole('link', { name: 'Resident sign-in' }));
    expect(screen.getByLabelText('Invite code')).toHaveValue('AB12CD34');
  });

  it('keeps a typed invite code too, and never carries a malformed one', () => {
    renderAt('/onboard');
    const admin = () => screen.getByRole('link', { name: 'Admin sign-in' });
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'AB1' } });
    expect(admin()).toHaveAttribute('href', '/admin/login');
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'ZX98YW76' } });
    fireEvent.click(admin());
    fireEvent.click(screen.getByRole('link', { name: 'Resident sign-in' }));
    expect(screen.getByLabelText('Invite code')).toHaveValue('ZX98YW76');
  });
});
