# BUG-042: A "service is due" test fails on about every second day

**Status:** in-review · **Priority:** P1 · **Opened:** 2027-01-01 · **Reporter:** independent reviewer (V2 of FEAT-057 and FEAT-058)

## Observed vs expected

- **Observed:** a full run that crossed midnight failed one backend test: `service-due.integration.spec.ts`,
  "not while they are in a round of it that is OPEN", expected `[0, 1]`, got `[0, 0]`. The run right after it passed.
- **Expected:** the same answer on any date.
- **Where:** the test only. The app did the right thing.

## Reproduction

- The test's open round was created "now", and the message is sent as of 10 July two years ahead.
- With the round created today (2027-01-01) the test passes, and created a day later it fails.
- By the rule below it fails on 182 days of 2027, 2 and 4 January among them.

## Root cause

Residents are reminded of an open group buy every second day of its age (`reminderDue`, ADR-0062), and nobody gets a
"due again" message on such a day (ADR-0064). Whether 10 July was such a day depended on the date the test ran.

## Decision-log check

ADR-0062 and ADR-0064 describe the behaviour, and it is unchanged.

## Fix

- The round in that test is created on 9 July of the test's own year, so on 10 July its age is always one day.
- **Checked:** the whole file (31 tests), as it is and with every other round created a day later: all pass.

## Lesson

A test with a fixed "today" needs fixed dates for everything it creates, `createdAt` too.
