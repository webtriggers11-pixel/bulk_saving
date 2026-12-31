import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InvitePoster } from './InvitePoster';
import { estimateWidth, fitText, leadingFor, QUIET_MODULES, qrShape } from './poster';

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
  it('draws exactly the squares of the QR code for that link, each once', () => {
    const { size, path } = qrShape(link);
    const { modules } = QRCode.create(link, { errorCorrectionLevel: 'Q' });
    expect(size).toBe(modules.size);
    expect(squares(path, size)).toEqual(Array.from(modules.data, Number));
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
    // The real steps (OnboardingPage): the number by SMS or WhatsApp, then a name.
    expect(poster).toHaveTextContent(/1Scan it withyour camera2Confirm yourphone number3Add your nameand you're in/);
  });

  it('its QR code opens the join link, with the clear border cameras need', () => {
    show();
    const { size, path } = qrShape(link);
    const qr = screen.getByTestId('poster-qr');
    expect(qr.querySelector('path')).toHaveAttribute('d', path);
    const [, x, y, unit] = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(qr.getAttribute('transform') ?? '')!.map(Number);
    const panel = qr.previousElementSibling!;
    const [px, py, width] = ['x', 'y', 'width'].map((name) => Number(panel.getAttribute(name)));
    expect(QUIET_MODULES).toBeGreaterThanOrEqual(4);
    expect(x - px).toBeCloseTo(QUIET_MODULES * unit);
    expect(y - py).toBeCloseTo(QUIET_MODULES * unit);
    expect(px + width - (x + size * unit)).toBeCloseTo(QUIET_MODULES * unit);
    // A square of 2 mm reads from about a metre away.
    expect(unit).toBeGreaterThan(2);
  });

  it('a code of the widest letters still fits its ticket', () => {
    show('Lakeview', 'WWWWWWWW');
    const code = screen.getByText('WWWW WWWW');
    const right = Number(code.getAttribute('x')) + estimateWidth('WWWW WWWW') * Number(code.getAttribute('font-size')) + 9 * 0.9;
    expect(right).toBeLessThan(194);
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
    expect(contrast('ink', 'paper')).toBeGreaterThan(12); // the QR code itself
    expect(contrast('ink', 'sun')).toBeGreaterThan(7);
    expect(contrast('red', 'sun')).toBeGreaterThan(3); // 22 mm letters
    expect(contrast('red', 'ray')).toBeGreaterThan(3);
  });
});
