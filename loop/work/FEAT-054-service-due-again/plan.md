# Plan FEAT-054 — Service due again

**Derived from:** spec.md · **Approved by:** Vivek, 2026-12-31 ("build only - 2. "Your service is due",4. Commission tracking")

## Technical approach
- Last done = the later of `deliveredAt` of the resident's newest DELIVERED or RATED round of the service, and their own "Already done" date. Due date = that IST day + N months, clamped to the end of a short month. Pure functions with their own spec, like `reminder-slot.rules.ts`.
- Runs in the existing 10:00 IST slot, after the group-buy reminders of that society. Dedupe key `SERVICE_DUE:<resident>:<service>:<due date>`, so a retry or a second server never doubles it.
- The Home card uses the existing ask endpoint; no second way to ask.

## Data model / contracts
- **Migration (additive, needs the owner's OK):** `Service.repeatMonths Int?`; table `ServiceDone (residentId, serviceId, doneAt)`, one row per resident and service; notification type SERVICE_DUE.
- `GET /catalog/due` (own only) and `POST /catalog/:serviceId/done`, beside today's ask; `GET /admin/services/due` (counts per society and service, no names).

## New decisions required
ADR-0064, how due dates are worked out and when we message. Confidence Medium · quick check. Revisit after 3 months: how many due messages lead to an ask.

## Risks
- Turning it on for a service with old jobs: the 7-day limit stops a burst of messages; the card shows for everyone who is due.
- One more kind of message. It counts towards the "too many notifications" risk in ADR-0062, hence one a day and never next to a reminder.
