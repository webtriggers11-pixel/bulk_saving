# FEAT-052 — Tell the whole society when a group buy opens, and remind until the day before it closes

**Status:** in-progress · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
Owner: when a service is published for a society "it should be notified for all", then reminded until T-1 "in morning, in afternoon, and in evening, night". Today only people who asked or joined hear anything.

## Acceptance criteria
- [ ] AC1: opening a round notifies every active resident of that society once (askers get their FEAT-050 message instead).
- [ ] AC2: nothing is sent between 9 PM and 10 AM IST. A round opened at night is announced at 10 AM. Two exceptions (ADR-0062, told to the owner 2026-12-31): the reply to the resident's own join, and messages to people who are in a round that closes before 10 AM.
- [ ] AC3: people who have NOT joined are reminded at most every second day, the time rotating 10 AM → 1 PM → 7 PM.
- [ ] AC4: the day before closing (T-1): they are reminded at 10 AM and 7 PM. People who joined get one "closes tomorrow" at 10 AM (replaces today's message at exactly deadline − 24 h, which can fall at night).
- [ ] AC5: several open rounds make ONE combined reminder, never one each.
- [ ] AC6: reminders stop when the person joins, or the round closes or is cancelled. A changed deadline moves them.
- [ ] AC7: a resident can turn group-buy reminders off in Profile; messages about rounds they joined still arrive.
- [ ] AC8: everyone also sees these inside the app (a bell with a list and an unread count), so people without push are not left out.
- [ ] AC9: announcements and reminders are never sent by SMS, even when SMS_NOTIFICATIONS is on.

## Out of scope
WhatsApp, per-person best time, SMS broadcasts (they need DLT registration and consent).
