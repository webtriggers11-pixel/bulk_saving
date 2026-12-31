# ADR-0066: Keep the commission with each job as a percentage, counted on the units marked as paid

**Status:** Accepted
**Date:** 2026-12-31 · **Deciders:** owner (approved the plan: "build only - 2. "Your service is due",4. Commission tracking") + agent · **Work item:** FEAT-056

## Confidence

**Level:** Medium
**Basis:** the mechanics are safe. They reuse the row lock and the guarded write of ADR-0012, and unit and integration specs cover the sums. What is not known is whether vendors will agree to a percentage at all: no vendor has signed on these terms, and the GST side has not been to a CA.

## Research depth

**Depth:** Judgment call. Nobody looked up what other marketplaces charge, or how. The range in the form (0 to 50%, in steps of 0.5) is a guess that leaves room. The 10 to 15% suggested in the spec is an opinion, so no rate is filled in for anyone.

## Context and problem

The BRIEF speaks of "our commission", but no rate was recorded anywhere. The admin could see what residents had paid, not what the business had earned or which vendor still owed it. Residents pay the vendor directly, so the vendor owes us, and an old deal must not change when a new one is agreed.

## Options considered

1. **A usual percentage on the vendor, copied onto the job when it is assigned.** Chosen.
2. **Read the vendor's percentage whenever a sum is needed.** Rejected: changing it would rewrite what every past job earned, including those already settled.
3. **A flat fee per job, or both kinds.** Rejected for now: nobody has asked for it, and it doubles every form and every sum.
4. **Count every unit in the job, paid or not.** Rejected: a vendor who was not paid owes nothing for that unit. The unpaid rest is shown as "still expected".
5. **A row per settlement, with part payments and history.** Rejected for now: one amount and one date per job answer "who still owes us". Part payments can be entered as a new total.

## Decision

Option 1.

- **Storage:** basis points, as integers (1250 is 12.5%). `Vendor.commissionBps` is the usual rate and `Round.commissionBps` is the job's own. Null means none was agreed, which is not the same as 0%.
- **The sum:** price × paid units × rate, rounded once per job to a whole rupee, half up. Reports add up those rounded amounts, so they always match the job pages. It is written twice, in `commission.rules.ts` and in the SQL of `commission-reports.service.ts`; an integration spec compares the two.
- **Earned** only once the job is DELIVERED or RATED. Before that all of it is expected. A cancelled job has no commission.
- **Writes** go through `RoundsService` under the round row lock: the rate in the same update as the assignment, later changes in `setCommission`. Settling needs a delivered job and a rate. The rate cannot be removed while a settlement stands. Both refusals are a 409.
- **Settled** is what the vendor has paid us in total for that job, from ₹1 up. Its date moves only when the amount does.
- **Reports** are summed in Postgres. Months are Indian months of `deliveredAt`. Jobs without a rate are in no total; the page says how many there are.
- **Residents never see it.** The fields are on admin types only, and a spec looks for the word in the resident responses and messages.

## Consequences

- The figures are only as good as the paid marks. A job whose residents paid but were never marked earns nothing here.
- A paid mark taken off after settling, or a rate changed after it, shows as a difference in "outstanding", which can go below zero. Nothing is corrected silently.
- Only the current settlement is kept. Undoing one leaves no trace of it.
- Jobs assigned before this feature have no rate until an admin adds one.
- A round marked delivered without a delivery date (none are made that way by the app) counts in the totals and in no month.
- GST on the commission is not worked out or shown.

## Revisit trigger

- The first vendor who asks for a flat fee.
- A CA's advice on GST: whether it is due on the commission, and whether the rate is before or after it.
- A vendor who pays in parts often enough that one total per job is not a good enough record.
