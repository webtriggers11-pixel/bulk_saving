# Plan FEAT-055 — Free redo promise

**Derived from:** spec.md · **Approved by:** not yet

## Technical approach
- A request belongs to one resident in one round, like a rating (ADR-0017). It has its own status and never touches `Round.status`, which stays with `RoundsService` (ADR-0011).
- Allowed moves: RECEIVED → BOOKED → FIXED, RECEIVED → FIXED, RECEIVED → DECLINED. Checked under a row lock, message staged in the same transaction (ADR-0013).
- The 7 days live in one shared constant used by the card, the message, the API and the check. The window ends at the end of the 7th IST day after `deliveredAt`.

## Data model / contracts
- **Migration (additive, needs the owner's OK):** table `RedoRequest (roundId, residentId, reason, status, redoOn, adminNote, createdAt, updatedAt)`, one per round and resident; notification type REDO_UPDATED.
- `POST` and `DELETE /rounds/:id/redo`; `GET /admin/redos` (paged, by status), `PATCH /admin/redos/:id`; `MyRoundDto.redo`; `AdminOverviewDto.openRedos` for the menu count; `VendorDto.redoCount`.

## New decisions required
ADR-0065, redo requests and the 7-day window. Confidence Medium · quick check (one competitor's page). Revisit after 20 delivered rounds, or when a vendor refuses a redo.

## Risks
- The admin only hears about a request from the count in the menu; the app has no alerts for admins.
- Residents have no flat number in the app, so arranging the visit means a phone call.
- Promising more than vendors accept. The promise text must not go live before they agree.
