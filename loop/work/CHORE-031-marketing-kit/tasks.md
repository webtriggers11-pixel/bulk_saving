# CHORE-031: Marketing kit

Owner, 2026-12-31: "can you create 1 2 videos so I can post it on LinkedIn or Instagram so users will see and register, or create some banner posters or some pitch deck kind of thing. So we will showcase them to societies and the users."

## Acceptance
- AC1: posters and videos can be posted today: no invented numbers, customers, prices or testimonials, and nothing that is not built.
- AC2: contact details live in one file; one command rebuilds everything with them.
- AC3: no private email, vendor name, commission or admin screen appears anywhere.
- AC4: no new dependency; nothing in `apps/` changes.

## Tasks
- [x] T1. Posters: Instagram/LinkedIn (2), notice board A4 (1)
- [x] T2. Videos: vertical for residents, 4:5 for LinkedIn
- [x] T3. Pitch deck for managing committees
- [x] T4. Captions and the message to forward
- [x] T5. Every file looked at, sizes and lengths measured

## Checked
- Both MP4s played back in Chrome (12 exact frames each, sound present, no dropped frames) and read by Windows' own media reader.
- A4 PDF opened: one page, fills the sheet. First version printed small in one corner; fixed.
- Built once with sample contact details, QR included, then rebuilt with the empty ones.
- Not run: `scripts/verify.sh` and the V2/V3 reviews. Nothing in `apps/` or `packages/` changed, verify.sh does not look at `marketing/`, and FEAT-054/FEAT-056 were being built in this checkout at the time.
