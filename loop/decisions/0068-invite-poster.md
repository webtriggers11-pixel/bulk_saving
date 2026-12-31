# ADR-0068: The invite poster is one SVG drawing with fixed colours

**Status:** Accepted
**Date:** 2026-12-31 · **Deciders:** owner (asked for a colourful one-page invite) + agent · **Work item:** FEAT-058 · **Amends:** ADR-0043 §6

## Confidence

**Level:** High for the technique, Medium for the design. The print was made with real Chrome and the QR code read back from the picture without one wrong square. Whether people stop and scan is a guess until a poster hangs somewhere.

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
- The poster's QR code uses error correction Q (about 25% may be damaged), dark blue on white, with a border of 4 squares. The small one on the page stays at M.
- SVG text does not wrap, so `fitText` picks the size and the lines, from widths measured on a canvas in the poster's own font, again once that font has loaded. The first version estimated widths per letter; the review showed Malayalam and Tamil names running off the page.
- The page warns when the join link is `localhost` or an address on the home network: such a poster cannot work for anybody else.

## Consequences

- It uses a lot of ink. On a black and white printer it stays readable, since the contrast is in the brightness.
- The words are English only.

## Revisit when

- A society asks for another language, or for a version that uses less ink.
- Posters are up and few people scan them: change the drawing, not the technique.
