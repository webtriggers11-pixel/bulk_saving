import QRCode from 'qrcode';

/**
 * The measuring behind the society's invite poster (FEAT-058, ADR-0068). Pure, so the poster
 * itself only draws. All lengths are millimetres on an A4 sheet.
 */

/** The white border a QR code needs around it to be found by a camera, in modules. */
export const QUIET_MODULES = 4;

/**
 * A QR code for `text` as one SVG path. Unlike `useQrCode` it is there on the first render, so a
 * poster can never be printed without it. Level Q survives a quarter of the code being damaged:
 * a poster on a notice board gets creased, taped over and rained on.
 */
export function qrShape(text: string): { size: number; path: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'Q' });
  const { size, data } = modules;
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      // One bar per run of dark modules: separate squares print with hairline gaps between them.
      let end = col;
      while (end < size && data[row * size + end]) end += 1;
      if (end > col) path += `M${col} ${row}h${end - col}v1h${col - end}z`;
      col = end;
    }
  }
  return { size, path };
}

const NARROW = /[iljtfrI1.,:;'’|!()[\]-]/;
const WIDE = /[mwMW@%&]/;

/** About how wide bold text is, in ems. A little generous, so that text never leaves its box. */
export function textWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    if (/\p{M}/u.test(char)) continue; // marks sit on the letter before them
    if (char === ' ') width += 0.3;
    else if (WIDE.test(char)) width += 1;
    else if (NARROW.test(char)) width += 0.42;
    else if (/[A-Z0-9]/.test(char)) width += 0.76;
    else if (/[a-z]/.test(char)) width += 0.64;
    else width += 0.85; // Devanagari, Tamil and the rest
  }
  return width;
}

/** Cuts words into at most `count` lines, as even as they can be. */
function balance(words: string[], count: number): string[] {
  if (count <= 1 || words.length <= 1) return [words.join(' ')];
  let best: string[] = [words.join(' ')];
  let bestWidth = textWidth(best[0]);
  for (let cut = 1; cut < words.length; cut += 1) {
    const lines = [words.slice(0, cut).join(' '), ...balance(words.slice(cut), count - 1)];
    const width = Math.max(...lines.map(textWidth));
    if (width < bestWidth) [best, bestWidth] = [lines, width];
  }
  return best;
}

/** The largest type at which `text` fits a box, on one line or more. */
export function fitText(
  text: string,
  box: { width: number; height: number; max: number; lines: number; leading?: number },
): { size: number; lines: string[] } {
  const leading = box.leading ?? 1.12;
  const words = text.trim().split(/\s+/);
  let best = { size: 0, lines: [text.trim()] };
  for (let count = 1; count <= box.lines; count += 1) {
    const lines = balance(words, count);
    const size = Math.min(box.max, box.width / Math.max(...lines.map(textWidth), 1), box.height / (lines.length * leading));
    if (size > best.size + 0.01) best = { size, lines };
  }
  return best;
}
