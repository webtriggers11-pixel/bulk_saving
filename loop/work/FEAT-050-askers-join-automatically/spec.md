# FEAT-050 — People who asked for a service are in the group buy when it opens

**Status:** in-progress · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
Owner: "They have already include as a one … because they have initiated to ask that service". Today opening a round tells the askers and deletes their asks (ADR-0033), and the round starts at 0 units; each asker has to join again.

## Acceptance criteria
- [x] AC1: opening a round adds every resident waiting on that service in that society with 1 unit; `unitsCount` equals the sum of pledges.
- [x] AC2: they get ONE message: they are in with 1 <unit>, and can change it or leave before the deadline. No separate "you're in" message.
- [x] AC3: the ask button says beforehand what happens: "When it opens you're in with 1 <unit>. You can change it or leave."
- [x] AC4: the admin's New round page says how many people will be added and that the round starts at that count.
- [x] AC5: reopening a cancelled round does the same for people who asked meanwhile; people already in it keep their pledge.
- [x] AC6: a switched-off account, or one no longer in that society, is not added.
- [x] AC7: an asker who was added can change units and leave like anyone else. If opening fails, nobody is added and the asks survive.

## Out of scope
Asking for a number of units up front.
