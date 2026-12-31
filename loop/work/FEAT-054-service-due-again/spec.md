# FEAT-054 — “Your service is due” reminders

**Status:** done · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
A resident who had their AC serviced through us has no reason to come back six months later, and may call the vendor directly (BRIEF risk R4). The app already knows what was done and when. This is also the first step towards yearly plans.

## Acceptance criteria
- [x] AC1: the admin can set "repeat every N months" on a service (1–24). Empty means never due. It starts empty for every service.
- [x] AC2: a service is due N months after the resident's last delivered round of it in their current society.
- [x] AC3: Home shows what is due: "AC Servicing is due · last done 12 Jan". One tap asks for it, or opens the group buy if one is running.
- [x] AC4: asking puts them in with 1 unit when the group buy opens (FEAT-050), and the card then says they have asked.
- [x] AC5: "Already done" clears it and counts the N months from that day.
- [x] AC6: one message per service each time it falls due, at 10 AM IST, push and in-app only, never SMS, and at most one a day per person. None on a day they get a group-buy reminder.
- [x] AC7: no message to someone who has asked already, is in a round of that service that is not finished, has reminders switched off, or whose account or society is switched off.
- [x] AC8: if the server was off, the message still goes out within 7 days of the due date, once. Later than that only the card shows it.
- [x] AC9: the admin's Requests page lists how many residents are due, per society and service, with a link that opens a new round for it.

## Out of scope
Yearly plans and prepayment, remembering how many units they had, services done outside the app (other than AC5), a history page.

## Decided by default (say so to change it)
- You choose the months per service. Suggested: AC 6 (Godrej's yearly contract is 2 services; read in a search result, not on their page), pest control 3 (BRIEF: quarterly). The others have no source, so they stay empty until you decide.
- The Profile switch for group-buy reminders also covers these.
