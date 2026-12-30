# BUG-040 — Install popup ignores the theme colour and is misaligned

**Status:** done · **Priority:** P2 · **Opened:** 2026-12-30 · **Reporter:** owner

## Observed vs expected

- **Observed:** owner: "fix install bulk saving popup with selected theme color make it proper and
  constant also align it". On every accent the popup is the neutral ink slab. At 390px the Install
  button starts at y=47 and the close button at y=30, in two different button styles; the copy gets
  about 190px and wraps to three lines at 75% opacity.
- **Expected:** the popup is painted in the chosen accent, day and night, with the shared accent
  surface; one layout at every width: icon, title and line, close in the top corner, and a full-width
  Install below. Text on the fill is never faded (FEAT-019 V2 P2-2).
- **Where:** `apps/web/src/features/shell/InstallToast.tsx`, `apps/web/src/components/ui/toast.tsx`.

## Reproduction (the spec for this bug)

- **Failing test:** `InstallToast.test.tsx` and `toast.test.tsx`, "BUG-040" cases.
- **Reproduced on:** 2026-12-30 (headless Chrome, 320/390/1280px, all seven accents)

## Root cause

`Toast` has only neutral tones, and puts the action in the same row as the text and the close button:
the action centres itself (`self-center`) while the close button is top-aligned.

## Decision-log check

ADR-0031 (accents): uses its `surface-accent` and `onAccent` button, no new colour. ADR-0049 (install
ask): behaviour unchanged: timing, snooze, platforms, steps.

## Fix

- **Commit:** c2641b1; V2 APPROVED at 3a7ed6b
- `Toast` gains `tone="accent"`, `icon` and `actionPlacement="below"`; other toasts are unchanged.
