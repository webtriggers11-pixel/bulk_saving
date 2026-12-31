# ADR-0064: A service is due a set number of months after it was last done; one message, at 10 AM, for seven days

**Status:** Accepted
**Date:** 2026-12-31 · **Deciders:** owner (approved the plan) + agent · **Work item:** FEAT-054

## Confidence

**Level:** Medium
**Basis:** the message uses the outbox (ADR-0013) and the 10:00 reminder run (ADR-0062), and the dates have integration specs. Whether people act on it is not known: nobody has measured it on our residents.

## Research depth

**Depth:** Quick check. Two intervals have a source: AC every 6 months (Godrej's yearly contract is two services; read in a search result, not on their page) and pest control every 3 (BRIEF: quarterly). No other service has one, so every service starts with no interval and the owner sets them.

## Context and problem

Someone who had their AC serviced through us has no reason to come back six months later, and may call the vendor directly (BRIEF risk R4). The app already knows what was done and when.

## Options considered

1. **Work out who is due from the delivered rounds, each time it is asked.** Chosen. Nothing to keep in step: changing an interval, moving house or rating a job changes the answer at once.
2. **Store a due date per resident and service when a job is delivered.** Rejected: every change to an interval would have to rewrite those rows, and jobs from before this feature would need a backfill.
3. **One delayed job per resident and service, months ahead.** Rejected: Redis would hold promises for half a year, and a restore from backup would lose them.
4. **A guess from how often people ask.** Rejected: there is no history to guess from.

## Decision

Option 1.

- **Due date:** the later of the newest DELIVERED or RATED round in the resident's current society and their own "Already done" (`ServiceDone`, one row per resident and service), as an IST date, plus `Service.repeatMonths` (1 to 24, null = never). A date that does not exist becomes the last day of that month.
- **One query** (`ServiceDueService`) answers for Home, the message and the admin counts. The arithmetic is in SQL, not in a pure function as the plan said, because the counts are summed in Postgres and a second copy in TypeScript could disagree with it.
- **"Already done"** also takes back that resident's ask, or the next group buy would add them (ADR-0060).
- **Not due:** someone in an unfinished round of that service; a service switched off, everywhere or in that society.
- **Message:** SERVICE_DUE, in the 10:00 IST run only, after the group-buy reminders. Dedupe key: resident, service and due date. One a day per person, longest due first; a second service goes the next morning. Push and in-app, never SMS.
- **No message** to someone who has asked, who gets a group-buy reminder at any hour that day, who hears that morning of a group buy opened after 21:00, who switched reminders off, or whose account or society is off. The card still shows.
- **One run at a time per society** (a row lock on it), so two workers cannot tell one person about two services. A message not delivered on its own day stays in the app only.
- **Catch-up:** seven days from the due date. After that only the card says so. This also stops a burst when an interval is set on a service with old jobs.
- **Admin:** counts per society and service, most first, without names. A pair with an open group buy is left out.

## Consequences

- Each question reads the delivered rounds of a society. At a few hundred flats that is small. The admin list reads every society's, only when its page is opened.
- "A day they get a group-buy reminder" is decided at 10:00. A round opened later that day, or left by someone, can still bring a reminder at 19:00.
- Someone with more than seven services due on one date hears about the first eight days' worth. The card lists all.
- Changing an interval moves the due date, so someone told a week ago can be told again.
- Someone who moves to another society starts from nothing there.
- "Already done" has no undo: the next delivered round, or saying it again, replaces it.
- The Profile switch for reminders covers these too, and its text says so.

## Revisit when

- Three months after the first intervals are set: how many of these messages lead to an ask within a week. Under 1 in 20, reconsider the message and keep the card.
- Yearly service plans are built: they need the same due dates.
- A society passes 2,000 flats, or the admin list takes over a second.
