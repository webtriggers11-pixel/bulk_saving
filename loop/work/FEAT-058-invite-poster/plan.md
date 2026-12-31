# Plan FEAT-058

One SVG component on a 210 x 297 grid, used twice: small on the society's page, and full size for the printer. The QR code is drawn as a path from the existing `qrcode` package, so no dependency is added. Colours are `--poster-*` tokens in `theme.css`. The measuring (fitting a name, the QR path) is pure and in `poster.ts`.

The idea: a QR code looks like a wall of windows, so it is the society's own building, with its name lit up on the roof and the neighbours leaning out next door.

Risks: a poster that looks good and does not scan. Checked by printing with real Chrome and reading the squares back out of the picture, small, tilted, blurred and grey.
