# BUG-041 — Sign-in page scrolls in the installed app

**Status:** done · **Priority:** P2 · **Opened:** 2026-12-30 · **Reporter:** owner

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

- **Commit:** 785a6b8, 3a7ed6b; V2 APPROVED at 3a7ed6b
- One `AuthScreen` shell for both pages, pinned to the viewport (`fixed inset-0`), so the document has
  nothing to scroll. Insets are padding.
- On short screens the header gives up space first (740px), then its tagline (680px).
- V2 P2: `overscroll-none` was dropped; it stopped a pinch-zoomed page panning to the form.

## Browser evidence (jsdom has no layout, so the tests cannot show this)

Headless Chrome phone emulation, all three resident steps (invite, phone, code + name): document overflow 0
everywhere; inner overflow 0 at 390x844, 375x667 and 360x640. At 320x568 the code step scrolls 53px inside.
Not yet checked in the installed app on a real phone, nor with the software keyboard.
