import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AmbientGround } from '../../components/ui/ambient-ground';

/**
 * The frame both sign-in pages stand in (BUG-041). It is pinned to the visible screen, not sized
 * in `vh`: in an installed app 100vh can be taller than the screen, and the page scrolled with nothing
 * to scroll to. Content that really cannot fit (a very short screen, large text) scrolls inside.
 */
export function AuthScreen({ groundId, whatsapp, children }: { groundId: string; whatsapp: boolean; children: ReactNode }) {
  return (
    <div data-testid="auth-screen" className="fixed inset-0 overflow-y-auto overflow-x-hidden overscroll-none">
      {/* Sign-in renders outside the app shell (FEAT-008 AC2), so it brings its own ground. */}
      <AmbientGround id={groundId} />
      <main
        className="relative mx-auto flex min-h-full max-w-md flex-col overflow-hidden pt-[env(safe-area-inset-top)]"
        data-whatsapp={whatsapp ? 'on' : 'off'}
      >
        {children}
      </main>
    </div>
  );
}

/** The brand above the form. On a short screen it gives up its air first, so the form still fits. */
export function AuthHeader({ children }: { children: ReactNode }) {
  return (
    <header className="animate-rise relative flex flex-1 flex-col justify-center gap-[18px] px-7 pb-6 pt-10 [@media(max-height:740px)]:gap-3 [@media(max-height:740px)]:pb-4 [@media(max-height:740px)]:pt-4 [@media(max-height:680px)]:[&>p]:hidden">
      {children}
    </header>
  );
}

/**
 * The way to the other sign-in door (CHORE-029). An installed app has no address bar, so
 * without it an administrator could not reach theirs, nor a resident get back.
 */
export function OtherDoor({ question, to, children }: { question: string; to: string; children: string }) {
  return (
    <p className="mt-2 flex flex-wrap items-center justify-center gap-x-1.5 text-caption font-medium text-ink-muted">
      {question}
      <Link
        to={to}
        className="inline-flex min-h-touch items-center rounded-chip font-bold text-brand-ink underline decoration-[1.5px] underline-offset-4 focus-visible:shadow-focus focus-visible:outline-none"
      >
        {children}
      </Link>
    </p>
  );
}
