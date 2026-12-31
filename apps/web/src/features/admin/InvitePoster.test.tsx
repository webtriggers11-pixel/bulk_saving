import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InvitePoster } from './InvitePoster';
import { estimateWidth, FINDER_MODULES, fitText, leadingFor, MARK_MODULES, QUIET_MODULES, qrShape } from './poster';

const link = 'https://app.bulksaving.example/onboard?code=AB23CD45';

/** Draws the path back into dark and light squares. */
function squares(path: string, size: number): number[] {
  const grid = new Array<number>(size * size).fill(0);
  for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(run); i += 1) grid[Number(y) * size + Number(x) + i] += 1;
  }
  return grid;
}

describe('qrShape', () => {
  it.each([link, 'https://a.in/onboard?code=AB23CD45', `${link}&a-much-longer-address=yes`])('draws exactly the squares of the QR code for %s, but for the three corners and the mark', (text) => {
    const { size, path } = qrShape(text);
    const { modules } = QRCode.create(text, { errorCorrectionLevel: 'H' });
    expect(size).toBe(modules.size);
    const from = (size - MARK_MODULES) / 2;
    const drawnByPoster = (row: number, col: number) => {
      const [top, left] = [row < FINDER_MODULES, col < FINDER_MODULES];
      const [bottom, right] = [row >= size - FINDER_MODULES, col >= size - FINDER_MODULES];
      const middle = [row, col].every((at) => at >= from && at < from + MARK_MODULES);
      return (top && left) || (top && right) || (bottom && left) || middle;
    };
    const want = Array.from(modules.data, (dark, i) => (drawnByPoster(Math.floor(i / size), i % size) ? 0 : Number(dark)));
    expect(squares(path, size)).toEqual(want);
  });

  it('gives away little of the code to the mark: level H repairs up to 30%, and damage needs the rest', () => {
    const { size } = qrShape(link);
    expect((MARK_MODULES * MARK_MODULES) / (size * size)).toBeLessThan(0.05);
    expect((size - MARK_MODULES) % 2).toBe(0);
  });
});

describe('fitText', () => {
  const box = { width: 130, height: 19.5, max: 15, lines: 3 };

  it('keeps a short name on one line at full size', () => {
    expect(fitText('DLF', box)).toEqual({ size: 15, lines: ['DLF'] });
  });

  it.each([
    'Prestige Shantiniketan Apartments',
    'Shree Siddhivinayak Co-operative Housing Society Phase 2 Andheri West Extension',
    'हरित पार्क सहकारी गृहनिर्माण संस्था',
    'W'.repeat(80),
  ])('%s stays inside the sign with no word lost', (name) => {
    const { size, lines } = fitText(name, box);
    expect(lines.join(' ')).toBe(name);
    for (const line of lines) expect(estimateWidth(line) * size).toBeLessThanOrEqual(box.width + 0.01);
    expect(lines.length * size * 1.12).toBeLessThanOrEqual(box.height + 0.01);
  });

  it('breaks a long name where the lines come out even', () => {
    expect(fitText('Prestige Shantiniketan Apartments', box).lines).toEqual(['Prestige Shantiniketan', 'Apartments']);
  });

  it('believes what it is told about widths, not the number of letters (V2 P1)', () => {
    const { size, lines } = fitText('aa bb', box, (text) => text.length * 10);
    expect({ size, lines }).toEqual({ size: 6.5, lines: ['aa', 'bb'] });
  });

  it('gives scripts that stack signs above and below their letters a taller line', () => {
    for (const name of ['Green Park', "St. Mary's 2 (Phase-1)", 'Café Résidence']) expect(leadingFor(name)).toBe(1.12);
    for (const name of ['ഗ്രീൻ പാർക്ക്', 'हरित पार्क', 'گرین پارک', 'Green ಪಾರ್ಕ್']) expect(leadingFor(name)).toBe(1.35);
  });

  it('estimates a sign that takes room of its own as wider than one that sits on its letter', () => {
    expect(estimateWidth('കു')).toBeGreaterThanOrEqual(estimateWidth('ക'));
    expect(estimateWidth('കാ')).toBeGreaterThan(estimateWidth('ക'));
  });
});

describe('InvitePoster (FEAT-058, ADR-0068)', () => {
  const show = (name = 'Lakeview', inviteCode = 'AB23CD45') => render(<InvitePoster society={{ name, inviteCode }} link={link} />);

  it('says whose it is, and gives the address and the code to whoever cannot scan', () => {
    show();
    const poster = screen.getByRole('img', { name: 'Poster: Lakeview, scan to join Bulk Saving' });
    expect(poster).toHaveTextContent('Lakeview');
    expect(poster).toHaveTextContent('app.bulksaving.example/onboard');
    expect(poster).toHaveTextContent('AB23 CD45');
    expect(poster).not.toHaveTextContent('?code=');
    // True for both ways in, SMS and WhatsApp (which never asks for a name).
    expect(poster).toHaveTextContent(/1Scan it withyour camera2Confirm yourphone number3Book with yourneighbours/);
  });

  it('its QR code opens the join link, with the clear border cameras need', () => {
    show();
    const { size, path } = qrShape(link);
    const qr = screen.getByTestId('poster-qr');
    expect(qr.querySelector('path')).toHaveAttribute('d', path);
    const [, x, y, unit] = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(qr.getAttribute('transform') ?? '')!.map(Number);
    expect(QUIET_MODULES).toBeGreaterThanOrEqual(4);
    const clear = QUIET_MODULES * unit;
    const card = qr.previousElementSibling!;
    const [cx, cy, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(card.getAttribute(name)));
    expect(card).toHaveAttribute('fill', 'var(--poster-paper)');
    expect(x - cx).toBeGreaterThan(clear);
    expect(y - cy).toBeGreaterThan(clear);
    expect(cx + width - (x + size * unit)).toBeGreaterThan(clear);
    // The viewfinder and the words below it stay out of that border too.
    const finder = qr.nextElementSibling!;
    const [, left, , top] = /^M([\d.]+) ([\d.]+)V([\d.]+)/.exec(finder.getAttribute('d') ?? '')!.map(Number);
    const half = Number(finder.getAttribute('stroke-width')) / 2;
    expect(x - (left + half)).toBeGreaterThan(clear);
    expect(y - (top - 4 + half)).toBeGreaterThan(clear);
    const call = screen.getByText('Scan to join');
    const capitals = Number(call.getAttribute('y')) - Number(call.getAttribute('font-size')) * 0.8;
    expect(capitals - (y + size * unit)).toBeGreaterThan(clear);
    expect(cy + height).toBeGreaterThan(Number(call.getAttribute('y')));
    // A square of 2 mm reads from about a metre away.
    expect(unit).toBeGreaterThanOrEqual(2);
  });

  it('draws the three corner squares a camera needs, in their places, and keeps the mark inside its space (V2)', () => {
    show();
    const { size } = qrShape(link);
    const far = size - FINDER_MODULES;
    const parts = [...screen.getByTestId('poster-qr').querySelectorAll(':scope > g')];
    const corners = parts.slice(0, 3);
    expect(corners.map((g) => g.getAttribute('transform'))).toEqual(['translate(0 0)', `translate(${far} 0)`, `translate(0 ${far})`]);
    for (const corner of corners) {
      // A ring 7 wide with a gap of 1 inside it, and a middle of 3: the 1:1:3:1:1 a scanner looks for.
      const ring = corner.querySelector('path')!;
      expect(ring).toHaveAttribute('fill-rule', 'evenodd');
      const [outer, inner] = ring.getAttribute('d')!.split('Z').map((part) => [...part.matchAll(/[VH]([\d.]+)/g)].map((m) => Number(m[1])));
      expect([outer, inner]).toEqual([[5.2, 5.2, 1.8, 1.8].sort(), [5.1, 5.1, 1.9, 1.9].sort()].map((side) => expect.arrayContaining(side)));
      expect(ring.getAttribute('d')).toMatch(/^M1\.8 0H.* 7 1\.8V.*ZM1\.9 1A.* 6 5\.1V/);
      const eye = corner.querySelector('rect')!;
      expect(['x', 'y', 'width', 'height'].map((name) => Number(eye.getAttribute(name)))).toEqual([2, 2, 3, 3]);
    }
    expect(parts).toHaveLength(4);
    const [, x, y, scale] = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(parts[3].getAttribute('transform') ?? '')!.map(Number);
    const from = (size - MARK_MODULES) / 2;
    const side = Number(parts[3].querySelector('rect')!.getAttribute('width')) * scale;
    expect(MARK_MODULES).toBe(7);
    for (const at of [x, y]) {
      expect(at).toBeGreaterThan(from);
      expect(at + side).toBeLessThan(from + MARK_MODULES);
    }
  });

  it('a code of the widest letters stays clear of the address', () => {
    show('Lakeview', 'WWWWWWWW');
    const code = screen.getByText('WWWW WWWW');
    expect(code).toHaveAttribute('text-anchor', 'end');
    const left = Number(code.getAttribute('x')) - estimateWidth('WWWW WWWW') * Number(code.getAttribute('font-size')) - 9 * 0.5;
    expect(left).toBeGreaterThan(16 + 104);
  });

  it('two on one page, the preview and the print, do not share a gradient', () => {
    const { container } = render(
      <>
        <InvitePoster society={{ name: 'Lakeview', inviteCode: 'AB23CD45' }} link={link} />
        <InvitePoster society={{ name: 'Lakeview', inviteCode: 'AB23CD45' }} link={link} />
      </>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    const wanted = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(wanted).toHaveLength(4);
    expect(wanted.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('every colour it names is a token, and the pairs that carry words are readable on paper', () => {
    const { container } = show();
    const theme = readFileSync(join(process.cwd(), 'src/styles/theme.css'), 'utf8');
    const tokens = new Map([...theme.matchAll(/(--poster-[\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
    const used = new Set([...container.innerHTML.matchAll(/var\((--poster-[\w-]+)\)/g)].map((m) => m[1]));
    expect([...used].filter((name) => !tokens.has(name))).toEqual([]);
    expect([...tokens.keys()].filter((name) => !used.has(name))).toEqual([]);

    const light = (name: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(tokens.get(`--poster-${name}`)!.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [light(a), light(b)].sort((p, q) => q - p);
      return (hi + 0.05) / (lo + 0.05);
    };
    expect(contrast('night', 'paper')).toBeGreaterThan(12); // the QR code itself
    expect(contrast('accent', 'paper')).toBeGreaterThan(5); // the eyes of its corners, and the line under it
    for (const sky of ['night', 'dusk']) {
      expect(contrast('lit', sky)).toBeGreaterThan(7);
      expect(contrast('mist', sky)).toBeGreaterThan(7);
    }
    // The line above the card stands where the sky begins to turn.
    expect(contrast('mist', 'far')).toBeGreaterThan(4.5);
  });
});
