# FEAT-055 — Free redo promise: “Not happy?”

**Status:** planned, on hold (owner chose FEAT-054 and FEAT-056 first, 2026-12-31) · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
If a job is done badly the resident can only leave a low rating. BRIEF risk R3: a bad job is our brand's fault. A clear promise before joining, and one button after the job, give people a reason to trust us and to stay with us.

## Acceptance criteria
- [ ] AC1: the group-buy card and the "delivered" message say it: "Free redo if the job isn't done right. Tell us within 7 days."
- [ ] AC2: for 7 days after delivery, My Requests shows "Not happy?" on that job. The resident writes what is wrong (required, up to 500 characters) and sends it. One request per person per job.
- [ ] AC3: giving 1 or 2 stars within those days offers the same form.
- [ ] AC4: the resident sees where it stands: Received, Redo booked (with a date), Fixed, or Not accepted (with the reason). They can take it back while it is only Received.
- [ ] AC5: every change by the admin sends the resident a message, push and in-app only.
- [ ] AC6: the admin gets a "Problems" page with a count in the menu: resident, phone, society, service, vendor and what is wrong, oldest first. They can book a redo date, mark it fixed, or decline with a reason.
- [ ] AC7: the Vendors page shows redo requests per vendor next to the rating. Declined ones do not count.
- [ ] AC8: a request does not change the round's status, price, payment or rating.
- [ ] AC9: someone who was not in the round, or is after the 7 days, cannot send one; other residents never see it.

## Out of scope
Photos (separate idea), refunds, chat, a second redo of the same job, telling the vendor automatically.

## Decided by default (say so to change it)
- 7 days for every service, set in one place. Urban Company's page mentions 30 days in one spot and 90 in another, so 7 is careful, not generous.
- **For the owner, outside the app:** vendors must agree to redo a bad job for free BEFORE this goes live. The promise is only as good as that.
