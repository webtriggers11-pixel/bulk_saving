# FEAT-057 — Waitlist: a page where people put their society's name down

**Status:** in-progress · **Priority:** P1 · **Owner:** owner / agent · **Opened:** 2026-12-31

**Owner request (2026-12-31):** "should I create a wish list page for website for this? So we will check first response of that", then "Build the waitlist", in answer to a proposal that named the fields (society, city, service needed, WhatsApp number, consent).

## Problem / Why

Nobody can register without a society invite code, so an Instagram or LinkedIn post has nowhere to send people. The owner wants to see who responds, and from which societies, before spending on anything else.

## User stories

1. As someone who saw a post, I can put my society's name down in under a minute, on a phone.
2. As someone on the list, I can pass the page to a neighbour with our society already filled in.
3. As the owner, I can see which societies have the most people waiting, what they want, and which post brought them, and message any of them.

## Acceptance criteria

- [ ] AC1. `/waitlist` on the site: society, city, name and a +91 number are required; services (chips) and "I'm on the managing committee" are optional; consent is a box that starts empty. Works at 360 px, by keyboard and with a screen reader, in light and dark.
- [ ] AC2. A mistake is named next to its field and focus goes to the first one. A lost connection, a refused request and too many tries each say what to do. What was typed is never lost.
- [ ] AC3. After joining: a confirmation and a WhatsApp share link that opens the page with society and city filled in (`?society=&city=&from=neighbour`).
- [ ] AC4. `?from=instagram` (any short slug) is stored with the sign-up; anything else is ignored.
- [ ] AC5. `POST /waitlist` is public, validated by a DTO, refuses a missing consent, answers `{ joined: true }` whether or not the person was on the list, and never stores one person twice for one society. A second sign-up updates the first.
- [ ] AC6. 30 sign-ups an hour per client address, then 429 `WAITLIST_RATE_LIMITED`.
- [ ] AC7. "Green Park Society, Bangalore" and "green park, Bengaluru" count as one society.
- [ ] AC8. Admin `/admin/waitlist`: totals, societies by people waiting, services wanted, where people came from; the people, newest first, searchable and filterable by society, with a WhatsApp link and Remove (asks first). A resident token gets 403, no token 401.
- [ ] AC9. The home page leads to it from the header, the hero and the last panel.
- [ ] AC10. A site built without an API address says sign-ups are not open yet. It never shows a form that cannot work.

## Out of scope

- Turning a waitlist society into a real one with one button; marking people as contacted; export to a file.
- Checking the number with a code. A wrong number shows itself on the first message.
- Messages to the owner when somebody joins.
- Putting the site and the API online (needs a domain, a server and the owner's yes).

## Open questions

- None that block. The owner should read the consent sentence before the page goes live: it promises that numbers are not given to vendors, and that anyone can ask to be taken off.
