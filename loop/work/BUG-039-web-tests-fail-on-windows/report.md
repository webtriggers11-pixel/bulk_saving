# BUG-039 — The web suite cannot pass on a Windows checkout

**Status:** done · **Priority:** P2 · **Opened:** 2026-12-30 · **Reporter:** agent (BUG-038 V1)

## Observed vs expected

- **Observed:** on Windows (`core.autocrlf=true`) 24 tests in `primitives`, `design-system`, `phone-layout`
  and `theme` fail, so `verify.sh` cannot pass and no work item can close from a Windows machine.
- **Expected:** the suite gives the same answer on every OS.
- **Where:** test files under `apps/web/src`. No app code is involved.

## Reproduction (the spec for this bug)

- **Failing tests:** the 24 existing tests above, run on a Windows checkout.
- **Reproduced on:** 2026-12-30

## Root cause

The source guards read the app's own files and assume `/` in paths and LF line endings. Windows gives `\`
and CRLF. Most then fail; some pass without guarding what they should: the 44px control-primitive rule in
`design-system` never matches its path, and the row and tile slices in `phone-layout` miss their end marker
and run on to the end of the file.

## Decision-log check

No ADR covers checkout line endings. No dependency or design decision is involved.

## Fix

- `apps/web/src/test/source-files.ts`: `toPosix`, `toLf`, `readSource`; used by the four failing files and
  by `accents`, which has the same multi-line assumption.
- Not done: a `.gitattributes` forcing LF. It would rewrite every file in a Windows checkout and still
  leave the path failures.
- **Regression guard:** `apps/web/src/test/source-files.test.ts` (runs on any OS), plus the guards above.

## Lesson

A test that greps source must normalise paths and line endings first, or it can pass while checking the wrong text.
