# Plan FEAT-057 — Waitlist

**Derived from:** spec.md · **Approved by:** owner on 2026-12-31 ("Build the waitlist") for the page. The new table on the owner's own database waits for a separate yes (CLAUDE.md: any migration); until then it exists only in a temporary test database.

## Technical approach

- **API:** a `waitlist` module. `POST /waitlist` (public, DTO, budget per client address as in ADR-0052) and `/admin/waitlist` (list, `societies`, `summary`, delete), SUPER_ADMIN only. Sign-ups go in our own database: no third-party form, nothing new to pay for.
- **Society key:** a pure function folds case, spacing, punctuation, filler words ("society", "CHS", "apartments") and old city names, stored with the row so Postgres can group on it.
- **Site:** a second Astro page. The form is an island with its rules in a pure module (`waitlist.ts`), as the other islands. The home page's 3D and motion scripts move out of `Base.astro` into the home page, so the waitlist page loads without them.
- **Admin:** one page under Onboarding, built from the existing list parts.

## Data model / contracts

New table `WaitlistEntry` (additive migration): name, phone, societyName, city, societyKey, services[], committee, source, consentAt, createdAt, updatedAt. Unique on phone and societyKey. No `societyId`: these people have no society here yet.

## New decisions required

ADR-0067: own table and public endpoint (Medium confidence, judgment call).

## Risks

- Spam. The budget and the +91 check slow it down; the admin can remove rows. If it gets through, add a WhatsApp or SMS check.
- The API must allow the site's address (`CORS_ORIGINS`) or every sign-up fails in the browser. Written in DEPLOY.md.
- Personal data outside a society. Consent time is stored; removal is a real delete.
