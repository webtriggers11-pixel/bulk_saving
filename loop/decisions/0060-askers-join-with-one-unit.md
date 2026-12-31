# ADR-0060: Asking for a service is the first pledge — one unit, when the round opens

**Status:** Accepted (amends ADR-0033 §2: askers were told, not added)
**Date:** 2026-12-31 · **Deciders:** owner ("Build all three") + agent · **Work item:** FEAT-050

## Confidence

**Level:** Medium
**Basis:** the mechanism is integration-tested. Whether residents mind being added before they have seen the price is not known; nobody has measured it.

## Research depth

**Depth:** Judgment call, on the repo's own patterns (row lock, outbox in the same transaction).

## Context and problem

Residents asked for a service, an admin opened the round, and it started at 0 units: every asker had to join again. The owner's point was that they had already said yes.

## Options considered

1. **Add each asker with 1 unit and tell them they can change it or leave.** Chosen.
2. **Reserve a place that must be confirmed.** Rejected: a reserved unit cannot count towards a price threshold, so the round still looks empty, and it adds a second state to a pledge.
3. **Ask for a number of units when asking.** Not now: ADR-0033 already has this as a revisit trigger, and it needs a column.

## Decision

Option 1. `RoundsService.seatAskers()` runs in the transaction that creates or reopens a round: it creates the pledges, moves `unitsCount`, stages one SERVICE_ASK_OPENED message per person and deletes the asks. It lives in `RoundsService`, the only owner of `unitsCount` (ADR-0004). The asks are locked first, so nobody is added on an ask they have just taken back. Switched-off accounts are not added. On reopen, a pledge that already stands is not touched.

The ask card says what asking means before and after the tap. That is the consent this rests on.

## Consequences

- A round can open with its first price already unlocked if enough people asked. That is the point.
- A resident who asked and then ignores the app counts as a real unit when the round closes. Nothing is charged by the app, and they are told when it opens and the day before it closes.
- An ask that lands while the round is opening is neither seated nor cleared. That person sees the open round and can join; the ask counts the next time the service opens.
- Asks made before this shipped were made under the old wording. There were none on the owner's database.

## Revisit triggers

- More than about 1 in 4 auto-added residents leave, or vendors report no-shows among them: move to option 2.
- Residents ask to state how many units they want: option 3.
