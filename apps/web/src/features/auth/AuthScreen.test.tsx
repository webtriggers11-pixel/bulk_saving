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
    expect(screen.getByTestId('auth-screen')).toHaveClass('fixed', 'inset-0', 'overflow-y-auto', 'overscroll-none');
    expect(container.innerHTML).not.toContain('min-h-screen');
  });

  it('links from resident sign-in to admin sign-in, and back (CHORE-029)', () => {
    renderAt('/onboard');
    fireEvent.click(screen.getByRole('link', { name: 'Admin sign-in' }));
    expect(screen.getByRole('heading', { name: 'Your admin number' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Resident sign-in' }));
    expect(screen.getByRole('heading', { name: 'Enter your invite code' })).toBeInTheDocument();
  });
});
