# FEAT-056 — Commission tracking: what each job earns

**Status:** done · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
The BRIEF speaks of "our commission", but no rate is recorded anywhere. The admin can see what residents paid, not what the business earned, or which vendor still owes it.

## Acceptance criteria
- [x] AC1: a vendor can have a usual commission, 0–50%, in steps of 0.5.
- [x] AC2: assigning a vendor fills in that percentage; the admin can change it for this job. It is kept with the job, so changing the vendor's usual rate later rewrites nothing.
- [x] AC3: the job page shows the commission in rupees: earned (from units marked as paid, once the job is delivered) and still expected (the rest).
- [x] AC4: the admin can mark the commission as settled with the vendor, with the amount, and undo it.
- [x] AC5: Reports shows earned, settled and outstanding, by month, by vendor and by society.
- [x] AC6: jobs assigned before this feature say "No commission set", and one can be added. They count as nothing until then, never as 0% on purpose.
- [x] AC7: cancelled jobs earn nothing.
- [x] AC8: no resident can see any of it, in any response or message.

## Out of scope
GST on the commission (ask a CA), invoices, online payment, export to Excel, a flat fee per job.

## Decided by default (say so to change it)
- Commission counts only units marked as paid, because a vendor who was not paid owes nothing.
- No rate is filled in for you. My suggestion was 10–15%, an opinion and not a market figure.
- Residents pay the vendor directly today (the booking message says so), so the vendor owes you the commission and "settled" means they paid it. It also fits if you ever collect the money yourself.
