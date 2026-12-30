# BUG-027 — Flaky: OnboardingPage "QUEUED when offline"

**Status:** done · **Priority:** P2 · **Opened:** 2026-11-22

## Root cause

The test "DEV build without the dev route (404)" turns the dev OTP fetch on and ended after 50ms, but
`fetchDevOtp` retries at 0, 400, 1200 and 2800ms. A leftover retry called the fetch mock of the offline
test two tests later, which asserts that nothing was sent. Seen as
`http://localhost:3000/dev/otp?phone=%2B919999900201`. Load only widened the window. No product fault.

## Reproduction

A 1.5s pause before the offline test's assertion makes it fail every time without the fix.

## Fix

The 404 test waits for all four tries, which also checks that the loop gives up. The offline test now
compares URLs, so a stray request names itself.
