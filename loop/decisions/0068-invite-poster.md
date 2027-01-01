# ADR-0068: The invite poster is one SVG drawing with fixed colours

**Status:** Accepted
**Date:** 2026-12-31 · **Deciders:** owner (asked for a colourful one-page invite) + agent · **Work item:** FEAT-058 · **Amends:** ADR-0043 §6

## Confidence

**Level:** High for the technique, Medium for the design. The print was made with real Chrome and the QR code read back from the picture; the logo in its middle costs 2 or 3 of the 11 repairs each part of the code allows. No phone has scanned it yet. Whether people stop and scan is a guess until a poster hangs somewhere.

## Research depth

**Depth:** Judgment call on the design. The technique was tried in Chrome only; Safari and Firefox were not.

## Context and problem

ADR-0043 named "a request for printed branding" as its revisit trigger, and the owner has now asked for it. Browsers drop CSS backgrounds when they print unless the person finds the "Background graphics" box, and the app's own colours change with the accent and at night.

## Options considered

1. **One SVG on a 210 x 297 grid.** Chosen. SVG fills always print, one unit is one millimetre, and the preview on screen is the same drawing.
2. **HTML and CSS with `print-color-adjust: exact`.** Works in current browsers, but a poster made of boxes needs a second layout for the preview.
3. **A PDF library or a picture made on the server.** Rejected: a new dependency for something the print window already does.

## Decision

- `InvitePoster` draws everything. `--poster-*` tokens hold its colours and follow neither the accent nor the night scheme.
- `@page { size: A4; margin: 0 }` is in the page only while a society is open, so other pages print as before. Words stay at least 12 mm from the edge, because home printers cannot reach it.
- The owner called the first drawing (cartoon neighbours on a yellow sunburst) cheap and asked for a professional one. The second is an evening street with lit windows, few colours, and the white card as its only large light area.
- The poster's QR code uses error correction H, the strongest, and gives 7 x 7 squares, around 4%, to our logo. In the reviewer's trials one solid patch over 12% of the code, clear of the corners, never stopped it, 15% rarely did, and 25% always did. It is dark blue on white with a clear border of 4 squares; the corner brackets stand outside that border. The small code on the page stays at M and has no logo.
- SVG text does not wrap, so `fitText` picks the size and the lines, from widths measured on a canvas in the poster's own font, again once that font has loaded. The first version estimated widths per letter; the review showed Malayalam and Tamil names running off the page. Tests have no canvas, so they only see the estimate: after a change, print names in several scripts in a real browser.
- The page warns when the join link is `localhost` or an address on the home network: such a poster cannot work for anybody else.

## Consequences

- It is dark to the edges and uses a lot of ink, so a print shop suits it better than a home printer. On a black and white printer it should stay readable, since the contrast is in the brightness; that was not tried.
- The words are English only.
- A join address of more than 58 characters makes the squares smaller than 2 mm. They still read in trials, from less far away. A short domain is better.

## Revisit when

- A society asks for another language, or for a version that uses less ink.
- Posters are up and few people scan them: change the drawing, not the technique.
