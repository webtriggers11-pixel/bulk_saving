# BUG-041 — Sign-in page scrolls in the installed app

**Status:** in-progress · **Priority:** P2 · **Opened:** 2026-12-30 · **Reporter:** owner

## Observed vs expected

- **Observed:** owner: "on PWA after install its scroll login page make it fix dynamic".
- **Expected:** sign-in fills exactly the visible screen and does not move. It scrolls, inside itself,
  only when the content really cannot fit (a very short screen, large text).
- **Where:** `OnboardingPage.tsx`, `AdminLoginPage.tsx`.

## Reproduction (the spec for this bug)

- **Failing test:** `AuthScreen.test.tsx`.

## Root cause

Both pages use `min-h-screen` = `100vh`. On phones that can be taller than the visible area, so the
document scrolls. Neither page allowed for the status bar and home bar insets the app draws under
(`viewport-fit=cover`).

## Fix

- One `AuthScreen` shell for both pages, pinned to the viewport (`fixed inset-0`), so the document has
  nothing to scroll. Insets are padding; overscroll does not bounce.
