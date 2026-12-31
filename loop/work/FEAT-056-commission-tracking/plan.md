# Plan FEAT-056 — Commission tracking

**Derived from:** spec.md · **Approved by:** Vivek, 2026-12-31 ("build only - 2. "Your service is due",4. Commission tracking")

## Technical approach
- Stored as basis points (1250 = 12.5%), so there are no fractions. A job's amount = price × paid units × rate, rounded once per job to a whole rupee; reports add up those rounded amounts, so the totals always match the jobs.
- The rate is written with the assignment in `RoundsService.assign`; later changes and "settled" run under the round row lock, like the payment flag (ADR-0012).
- Reports are summed in Postgres in a service, as the payment totals are today. Months are IST months of `deliveredAt`.

## Data model / contracts
- **Migration (additive, needs the owner's OK):** `Vendor.commissionBps Int?`; `Round.commissionBps Int?`, `Round.commissionSettled Int?`, `Round.commissionSettledAt DateTime?`.
- `AssignRoundBody.commissionBps?`, `PATCH /admin/rounds/:id/commission`, `GET /admin/reports/commission`; fields only on admin types, none on `RoundDto`.

## New decisions required
ADR-0066, percentage kept per job, counted on paid units. Confidence Medium · judgment call. Revisit when the first vendor asks for a flat fee, or after a CA's advice on GST.

## Risks
- The numbers depend on the paid marks being kept up to date.
- A payment mark changed after settling: the job then shows the difference as outstanding, it is not hidden.
