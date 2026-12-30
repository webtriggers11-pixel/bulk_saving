# BUG-038 — The backend does not boot from `.env.example`

**Status:** in-progress · **Priority:** P2 · **Opened:** 2026-12-30 · **Reporter:** owner

## Observed vs expected

- **Observed:** on a fresh clone, copying `apps/backend/.env.example` to `.env` and starting the backend
  aborts with "Invalid environment configuration: VAPID_PUBLIC_KEY must be the 87-character base64url
  public key.; VAPID_PRIVATE_KEY must be the 43-character base64url private key."
- **Expected:** the example file boots as shipped, with web push off until keys are added.
- **Where:** `apps/backend/.env.example`.

## Reproduction (the spec for this bug)

- **Failing test:** `apps/backend/src/config/env.validation.spec.ts` — ".env.example (BUG-038)": the
  shipped example file passes `validateEnv`.
- **Reproduced on:** 2026-12-30

## Root cause

The example set `VAPID_PUBLIC_KEY=` and `VAPID_PRIVATE_KEY=` to blank. A blank value is an empty string,
not an unset variable, so `@IsOptional()` does not skip the key-format check and boot is refused.

## Decision-log check

ADR-0032: without VAPID keys push is switched off outside production. Unchanged; production still
refuses to boot without them, and `.env.prod.example` is untouched.

## Fix

- Comment out the three `VAPID_*` lines, as the file already does for TextBee and WhatsApp.
- **Regression guard:** the test above.

## Lesson

Example env files are run by people, so test them against the real validator.
