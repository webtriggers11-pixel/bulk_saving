import QRCode from 'qrcode';

/**
 * The measuring behind the society's invite poster (FEAT-058, ADR-0068). Pure, so the poster
 * itself only draws. All lengths are millimetres on an A4 sheet.
 */

/** The white border a QR code needs around it to be found by a camera, in modules. */
export const QUIET_MODULES = 4;

/** The three corner squares a camera looks for are this many modules wide. */
export const FINDER_MODULES = 7;

/** The square left empty in the middle for our mark, in modules. */
export const MARK_MODULES = 7;

/**
 * A QR code for `text`: one SVG path of its squares, without the three corners and the middle,
 * which the poster draws itself. Unlike `useQrCode` it is there on the first render, so a poster
 * can never be printed without it. Level H is the strongest there is. With our mark in the middle
 * the code still reads with about a tenth of it gone in one patch, clear of the corners: a crease, a
 * strip of tape, rain. A quarter gone is too much.
 */
export function qrShape(text: string): { size: number; path: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const { size, data } = modules;
  const far = size - FINDER_MODULES;
  const from = (size - MARK_MODULES) / 2;
  const middle = (at: number) => at >= from && at < from + MARK_MODULES;
  const ours = (row: number, col: number) =>
    (row < FINDER_MODULES && (col < FINDER_MODULES || col >= far)) || (row >= far && col < FINDER_MODULES) || (middle(row) && middle(col));
  const dark = (row: number, col: number) => col < size && Boolean(data[row * size + col]) && !ours(row, col);
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      // One bar per run of dark modules: separate squares print with hairline gaps between them.
      let end = col;
      while (dark(row, end)) end += 1;
      if (end > col) path += `M${col} ${row}h${end - col}v1h${col - end}z`;
      col = end;
    }
  }
  return { size, path };
}

/** The poster's own type, so that the preview, the print and the measuring agree. */
export const POSTER_FONT = "'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif";

/** Width of bold text in ems. */
export type Measure = (text: string) => number;

let canvas: CanvasRenderingContext2D | null | undefined;

/**
 * Measured with the font that will draw it. No table of guesses can do this for every script: a
 * Malayalam name can be twice as wide as a Hindi one with as many letters. Where there is no
 * canvas (tests), the estimate below.
 */
export const measureText: Measure = (text) => {
  if (canvas === undefined) canvas = 'fonts' in document ? document.createElement('canvas').getContext('2d') : null;
  if (!canvas) return estimateWidth(text);
  canvas.font = `800 100px ${POSTER_FONT}`;
  return canvas.measureText(text).width / 100;
};

const NARROW = /[iljtfrI1.,:;'’|!()[\]-]/;
const WIDE = /[mwMW@%&]/;

/** About how wide bold text is, in ems, on the generous side. */
export function estimateWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    if (/\p{Mn}/u.test(char)) continue; // sits on the letter before it; a \p{Mc} takes room of its own
    if (char === ' ') width += 0.3;
    else if (WIDE.test(char)) width += 1;
    else if (NARROW.test(char)) width += 0.42;
    else if (/[A-Z0-9]/.test(char)) width += 0.76;
    else if (/[a-z]/.test(char)) width += 0.64;
    else width += 1.1; // every other script
  }
  return width;
}

/** Line height, in ems, for a name. Most scripts but Latin stack signs above and below the letters. */
export function leadingFor(text: string): number {
  return /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}]/u.test(text) ? 1.35 : 1.12;
}

/** Cuts words into at most `count` lines, as even as they can be. */
function balance(words: string[], count: number, measure: Measure): string[] {
  if (count <= 1 || words.length <= 1) return [words.join(' ')];
  let best: string[] = [words.join(' ')];
  let bestWidth = measure(best[0]);
  for (let cut = 1; cut < words.length; cut += 1) {
    const lines = [words.slice(0, cut).join(' '), ...balance(words.slice(cut), count - 1, measure)];
    const width = Math.max(...lines.map(measure));
    if (width < bestWidth) [best, bestWidth] = [lines, width];
  }
  return best;
}

/** The largest type at which `text` fits a box, on one line or more. */
export function fitText(
  text: string,
  box: { width: number; height: number; max: number; lines: number; leading?: number },
  measure: Measure = measureText,
): { size: number; lines: string[] } {
  const leading = box.leading ?? 1.12;
  const words = text.trim().split(/\s+/);
  let best = { size: 0, lines: [text.trim()] };
  for (let count = 1; count <= box.lines; count += 1) {
    const lines = balance(words, count, measure);
    const size = Math.min(box.max, box.width / Math.max(...lines.map(measure), 1), box.height / (lines.length * leading));
    if (size > best.size + 0.01) best = { size, lines };
  }
  return best;
}
