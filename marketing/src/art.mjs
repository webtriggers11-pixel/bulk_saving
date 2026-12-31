/**
 * The one picture the whole kit shares: an apartment block at night whose lit windows are the
 * flats that joined. When enough of them light up, they draw a rupee sign.
 * Plain data and SVG strings, so the posters, the videos and the deck all use the same block.
 */

/** 8 columns x 11 rows. 1 = a window that belongs to the rupee sign. */
export const RUPEE = [
  '11111111',
  '00001100',
  '00000110',
  '11111111',
  '00000110',
  '00001100',
  '11111000',
  '00110000',
  '00011000',
  '00001100',
  '00000110',
];

export const COLORS = {
  night: '#0A0A0A',
  block: '#171717',
  edge: '#3A3A3A',
  dark: '#262626',
  lit: '#F6C244',
  paper: '#FAFAF7',
  ink: '#171717',
  muted: '#4D4D4D',
  nightMuted: '#B4B4B4',
};

/** The rupee sign with one dark column each side and one dark row above and below: 10 x 13. */
export const COLS = 10;
export const ROWS = 13;
export function isLit(col, row) {
  const r = RUPEE[row - 1];
  return Boolean(r) && r[col - 1] === '1';
}
export const litWindows = [];
for (let row = 0; row < ROWS; row++)
  for (let col = 0; col < COLS; col++) if (isLit(col, row)) litWindows.push({ col, row });

/** Window boxes for a block of the given width, as plain rectangles. */
export function blockLayout(width) {
  const pad = width * 0.055;
  const cellW = (width - pad * 2) / COLS;
  const w = cellW * 0.7;
  const h = w * 1.12;
  const cellH = cellW * 1.02;
  const height = pad * 2 + cellH * ROWS;
  const boxes = [];
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++)
      boxes.push({
        col,
        row,
        x: pad + col * cellW + (cellW - w) / 2,
        y: pad + row * cellH + (cellH - h) / 2,
        w,
        h,
        lit: isLit(col, row),
      });
  return { width, height, boxes, r: w * 0.1 };
}

/** The block as SVG. The roof (water tank, stair head) sits above y = 0. */
export function blockSvg(width, { colors = {}, label = '', lit = () => true, roof = true } = {}) {
  const c = { ...COLORS, ...colors };
  const L = blockLayout(width);
  const roofH = roof ? width * 0.12 : 0;
  const n = (v) => Number(v.toFixed(1));
  const sw = Math.max(1.5, width / 320);
  const parts = [];
  if (roof) {
    parts.push(
      `<rect x="${n(width * 0.12)}" y="${n(roofH * 0.42)}" width="${n(width * 0.2)}" height="${n(roofH * 0.6)}" fill="${c.block}" stroke="${c.edge}" stroke-width="${n(sw)}"/>`,
      `<rect x="${n(width * 0.7)}" y="${n(roofH * 0.12)}" width="${n(width * 0.13)}" height="${n(roofH * 0.55)}" rx="${n(width * 0.012)}" fill="${c.block}" stroke="${c.edge}" stroke-width="${n(sw)}"/>`,
      `<path d="M${n(width * 0.725)} ${n(roofH * 0.67)}V${n(roofH)}M${n(width * 0.805)} ${n(roofH * 0.67)}V${n(roofH)}" stroke="${c.edge}" stroke-width="${n(sw)}"/>`,
    );
  }
  parts.push(
    `<rect x="${n(sw / 2)}" y="${n(roofH)}" width="${n(width - sw)}" height="${n(L.height)}" fill="${c.block}" stroke="${c.edge}" stroke-width="${n(sw)}"/>`,
  );
  for (const b of L.boxes) {
    const on = b.lit && lit(b);
    parts.push(
      `<rect x="${n(b.x)}" y="${n(roofH + b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="${n(L.r)}" fill="${on ? c.lit : c.dark}"/>`,
    );
  }
  const H = Math.ceil(roofH + L.height);
  const a11y = label ? `role="img" aria-label="${label}"` : 'data-alt="decorative"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width)}" height="${H}" viewBox="0 0 ${Math.ceil(width)} ${H}" ${a11y}>${parts.join('')}</svg>`;
}

/** The app's own icon mark: the bolt from apps/web/public/favicon.svg. */
export function markSvg(size, { bg = '#171717', fg = '#FFFFFF' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" data-alt="decorative"><rect width="64" height="64" rx="14" fill="${bg}"/><path transform="translate(12.16 12.16) scale(1.6533)" d="M13.6 2.6 4.8 13.4h6L10.4 21.4l8.8-10.8h-6z" fill="${fg}" stroke="${fg}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}

/** A technician's scooter, facing right, in a 72 x 60 box. */
export function scooterParts(body, wheel = '#171717') {
  return (
    `<path d="M50 9h8M54 9l7 33" fill="none" stroke="${wheel}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M57 26l5 16c1 4-2 6-5 6H12c-5 0-7-4-6-9 2-8 8-12 15-12h12c4 0 6 3 7 7l1 6h12z" fill="${body}"/>` +
    `<rect x="21" y="20" width="21" height="7" rx="3.5" fill="${wheel}"/>` +
    `<rect x="1" y="7" width="19" height="17" rx="2.5" fill="${body}" stroke="${wheel}" stroke-width="2.4"/><path d="M4 26h16" stroke="${wheel}" stroke-width="3"/>` +
    `<circle cx="17" cy="49" r="9" fill="${wheel}"/><circle cx="60" cy="49" r="9" fill="${wheel}"/>` +
    `<circle cx="17" cy="49" r="3.4" fill="#fff"/><circle cx="60" cy="49" r="3.4" fill="#fff"/>`
  );
}
export function scooterSvg(width, body, wheel, label = '') {
  const h = Math.round((width * 60) / 72);
  const a11y = label ? `role="img" aria-label="${label}"` : 'data-alt="decorative"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 72 60" ${a11y}>${scooterParts(body, wheel)}</svg>`;
}
/** Many scooters in a grid, as one picture. */
export function scooterGrid(width, cols, count, body, wheel, label) {
  const cell = width / cols;
  const s = (cell * 0.72) / 72;
  const rows = Math.ceil(count / cols);
  const ch = cell * 0.82;
  const H = Math.ceil(rows * ch);
  let g = '';
  for (let i = 0; i < count; i++) {
    const x = (i % cols) * cell + cell * 0.14;
    const y = Math.floor(i / cols) * ch + (ch - 60 * s) / 2;
    g += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})">${scooterParts(body, wheel)}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" role="img" aria-label="${label}">${g}</svg>`;
}
