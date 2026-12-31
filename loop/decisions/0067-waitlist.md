# ADR-0067: Keep the waitlist in its own table, filled by one public endpoint

**Status:** Accepted
**Date:** 2026-12-31 · **Deciders:** owner ("Build the waitlist") + agent · **Work item:** FEAT-057

## Confidence

**Level:** Medium
**Basis:** the storage and the endpoint are plain, and specs cover them. Two things are guesses: that people will give a WhatsApp number to a brand they have just met, and how well folding spellings groups real society names. Neither has met a real sign-up yet.

## Research depth

**Depth:** Judgment call. No other waitlist was studied and no conversion figures were looked up. The privacy wording was not checked by a lawyer.

## Context and problem

Nobody can register without a society invite code (ADR-0043), so a post on Instagram or LinkedIn had nowhere to send people. The owner wants to see which societies respond before spending on anything else.

## Options considered

1. **Our own table, one public endpoint, a page in the admin.** Chosen.
2. **A form service (Google Forms, Tally).** Quicker to put up, but the names and numbers sit with a third party, the spellings of a society are not grouped, and the owner has a second place to look.
3. **Create an inactive `Society` and `Resident` for each sign-up.** Rejected: strangers would be writing into the tables that tenancy and sign-in depend on.
4. **Check the number with a code first.** Rejected for now: each code costs money, it loses people, and it opens a way to make us send SMS to anyone.

## Decision

Option 1.

- **`WaitlistEntry`** has no `societyId`: there is no society yet. It is read only by admin endpoints.
- **One row per phone and society.** Signing up again updates the row: the latest details win, the first `source` stays, because that is the post that brought them.
- **`societyKey`** groups spellings: case, spacing, punctuation, "and"/"&", words like "society" and "CHS", and old city names (Bangalore, Bombay). "Green Park Phase 1" and "Phase 2" stay apart. The row keeps what was typed.
- **The answer is always `{ joined: true }`.** It does not say whether the number was already there.
- **Budget:** 30 sign-ups an hour per client address, in Redis, with the same helper as the invite check (ADR-0052). Enough for neighbours on one Wi-Fi.
- **Consent** is a box that starts empty, and the time it was ticked is stored. The API refuses a sign-up without it. The sentence promises two things: numbers are not given to vendors, and anyone can ask to be taken off. Remove in the admin deletes the row. The only way to ask on the page itself is the contact address in the footer, which is a placeholder until the site goes live (DEPLOY.md §8).
- **The page** is part of the static site and is told the API's address at build time (`PUBLIC_API_URL`). Built without one, it says sign-ups are not open yet.

## Consequences

- Numbers are not verified. Anyone can put in someone else's number, or invent one: the damage is an unwanted WhatsApp message. Anyone who knows a person's number and society can also overwrite that person's name, services and committee mark, because the latest details win. And the totals can be inflated by hand, up to the budget. Read the names before you act on a count.
- Behind a reverse proxy the budget only works with `TRUST_PROXY` set (ADR-0027). Without it, all visitors share one budget of 30 an hour.
- The site's origin has to be in `CORS_ORIGINS`.
- There is a new pile of personal data, with no automatic expiry.

## Revisit when

- Invented sign-ups show up: add a code or a bot check.
- Two spellings of one society are seen apart in the admin: extend the folding (`waitlist.rules.ts`) and recompute the keys.
- The first societies go live: decide how long to keep people we never started with.
