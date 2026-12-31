# FEAT-053 — Residents see the vendor’s rating before they join

**Status:** planned, on hold (owner chose FEAT-054 and FEAT-056 first, 2026-12-31) · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
Only the admin sees ratings (FEAT-009). A resident decides whether to join without knowing if the vendor is any good. Today a vendor is only chosen after the round closes, so there is nobody to show a rating for while it is open.

## Acceptance criteria
- [ ] AC1: when opening a round the admin can pick the vendor they have negotiated with. It is optional and can be changed while the round is open.
- [ ] AC2: the group-buy card then shows that vendor's average, number of ratings and jobs done, e.g. "Vendor rated 4.6 from 12 ratings · 8 jobs done".
- [ ] AC3: with fewer than 3 ratings the card shows no average, only "Not enough ratings yet" and the jobs done. One neighbour's stars are never shown as a score.
- [ ] AC4: the vendor's name is NOT shown before the booking. Phone numbers, notes and written comments are never sent to residents.
- [ ] AC5: when the round closes, the assign form starts on the planned vendor. The admin can still choose another.
- [ ] AC6: no planned vendor, or one that has been switched off: the card shows no vendor line.
- [ ] AC7: planning a vendor does not count as assigning one: a cancelled round can still be reopened, and ratings still count only for the vendor who did the job.

## Out of scope
Showing written comments, a vendor profile page, ratings on the Services page.

## Decided by default (say so to change it)
- The name stays hidden until the booking, because BRIEF risk R4 is residents calling the vendor directly. After the booking it is in the message, as today.
