import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Sparkles } from '../components/ui/sparkles';
import { LEGACY, PALETTES } from '../lib/appearance';
import { readSource, toPosix } from '../test/source-files';

/**
 * FEAT-019 (ADR-0031) — one Vercel look, seven accent pairs, and the micro-interactions.
 */
const css = readSource(join(process.cwd(), 'src/styles/theme.css'));

type RGB = [number, number, number];
function block(selector: string): Record<string, RGB> {
  const start = css.indexOf(selector);
  expect(start, `${selector} is not declared`).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const out: Record<string, RGB> = {};
  for (const [, name, value] of body.matchAll(/(--[a-z0-9-]+)\s*:\s*(\d+ \d+ \d+);/g)) {
    out[name] = value.split(' ').map(Number) as RGB;
  }
  return out;
}
const lum = ([r, g, b]: RGB) =>
  [r, g, b]
    .map((c) => c / 255)
    .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const DAY: Record<string, RGB> = { ...block("[data-theme='mono'] {"), '--paper': [255, 255, 255], '--on-fill': [255, 255, 255] };
const NIGHT = block("html[data-scheme='dark'][data-theme='mono'] {");
const PAIR = ['--brand', '--brand-2', '--brand-deep', '--brand-light', '--brand-ink'];

describe('accents — seven pairs over the neutral Vercel base (AC2)', () => {
  it('offers exactly the seven accents the stylesheet declares, Mono first', () => {
    expect(PALETTES).toEqual(['mono', 'ocean', 'aurora', 'bloom', 'sunset', 'forest', 'lagoon']);
  });

  it.each(PALETTES)('%s declares the whole pair by day and by night', (accent) => {
    expect(Object.keys(block(`[data-accent='${accent}'] {`)).sort()).toEqual([...PAIR].sort());
    expect(Object.keys(block(`html[data-scheme='dark'][data-accent='${accent}'] {`)).sort()).toEqual([...PAIR].sort());
  });

  it.each(PALETTES)('%s: accent ink clears 4.5:1 on ground and paper, day and night', (accent) => {
    const day = block(`[data-accent='${accent}'] {`);
    const night = block(`html[data-scheme='dark'][data-accent='${accent}'] {`);
    expect(ratio(day['--brand-ink'], DAY['--ground'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(day['--brand-ink'], DAY['--paper'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(night['--brand-ink'], NIGHT['--ground'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(night['--brand-ink'], NIGHT['--paper'])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(PALETTES)('%s: fill text clears 4.5:1 on brand and brand-deep, day and night', (accent) => {
    const day = block(`[data-accent='${accent}'] {`);
    const night = block(`html[data-scheme='dark'][data-accent='${accent}'] {`);
    for (const fill of ['--brand', '--brand-deep'] as const) {
      expect(ratio(DAY['--on-fill'], day[fill]), `day ${fill}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(NIGHT['--on-fill'], night[fill]), `night ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(PALETTES)('%s: fill text still clears 4.5:1 where the partner glow is strongest (V2 P2-1)', (accent) => {
    const rule = css.slice(css.indexOf("html[data-look='vercel'] .surface-accent {"));
    const alpha = Number(/rgb\(var\(--brand-2\) \/ ([\d.]+)\)/.exec(rule)?.[1]);
    expect(alpha).toBeGreaterThan(0);
    const mix = (a: RGB, b: RGB): RGB => a.map((v, i) => v * (1 - alpha) + b[i] * alpha) as RGB;
    const day = block(`[data-accent='${accent}'] {`);
    const night = block(`html[data-scheme='dark'][data-accent='${accent}'] {`);
    expect(ratio(DAY['--on-fill'], mix(day['--brand'], day['--brand-2'])), 'day').toBeGreaterThanOrEqual(4.5);
    expect(ratio(NIGHT['--on-fill'], mix(night['--brand'], night['--brand-2'])), 'night').toBeGreaterThanOrEqual(4.5);
  });

  it('text on a fill is never faded — a 75% eyebrow fell under 4.5:1 on every colour (V2 P2-2)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx$/.test(entry) && !/\.test\./.test(entry) && /text-on-fill\/\d/.test(readSource(path))) {
          offenders.push(toPosix(path).replace(toPosix(process.cwd()), ''));
        }
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });

  it('the pre-paint script knows the same accents and migrations as appearance.ts (V2 P3-3)', () => {
    const html = readSource(join(process.cwd(), 'index.html'));
    const accents = /var ACCENTS = (\[[^\]]*\]);/.exec(html)?.[1];
    const legacy = /var LEGACY = (\{[^}]*\});/.exec(html)?.[1];
    expect(JSON.parse(accents!.replace(/'/g, '"'))).toEqual([...PALETTES]);
    expect(JSON.parse(legacy!.replace(/'/g, '"').replace(/(\w+):/g, '"$1":'))).toEqual(LEGACY);
  });

  it('accent blocks come after the neutral base, so they win at equal specificity', () => {
    expect(css.indexOf("[data-accent='mono'] {")).toBeGreaterThan(css.indexOf("[data-theme='mono'] {"));
    expect(css.indexOf("html[data-scheme='dark'][data-accent='mono'] {")).toBeGreaterThan(
      css.indexOf("html[data-scheme='dark'][data-theme='mono'] {"),
    );
  });

  it('the look is keyed on data-look, never on a palette', () => {
    const look = css.slice(css.indexOf('/* ---- The Vercel look'), css.indexOf('/**\n * AC5: one switch'));
    expect(look).not.toMatch(/html\[data-theme='mono'\] \./);
    expect(look).toMatch(/html\[data-look='vercel'\] \.surface-glass/);
  });
});

describe('micro-interactions (AC5, AC6)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const motion = (reduce: boolean) =>
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce'), media: query }));

  it('an interactive card tracks the mouse for the spotlight, and ignores touch', () => {
    // jsdom has no PointerEvent, so `pointerType` would be dropped; give it one.
    class FakePointerEvent extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? '';
      }
    }
    vi.stubGlobal('PointerEvent', FakePointerEvent);
    render(<Card data-testid="card">x</Card>);
    const card = screen.getByTestId('card');
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 30, clientY: 40 });
    expect(card.style.getPropertyValue('--mx')).toBe('');
    fireEvent.pointerMove(card, { pointerType: 'mouse', clientX: 30, clientY: 40 });
    expect(card.style.getPropertyValue('--mx')).toBe('30px');
    expect(card.style.getPropertyValue('--my')).toBe('40px');
  });

  it('a card keeps its own pointer handler', () => {
    const own = vi.fn();
    render(<Card data-testid="card" onPointerMove={own}>x</Card>);
    fireEvent.pointerMove(screen.getByTestId('card'), { pointerType: 'mouse' });
    expect(own).toHaveBeenCalledTimes(1);
  });

  it('a primary button throws sparks on press, then clears them', () => {
    vi.useFakeTimers();
    motion(false);
    render(<Button>Join</Button>);
    const button = screen.getByRole('button', { name: 'Join' });
    const atRest = button.innerHTML;
    fireEvent.pointerDown(button, { clientX: 10, clientY: 10 });
    expect(button.querySelectorAll('.animate-press-spark')).toHaveLength(8);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(button.innerHTML).toBe(atRest);
    vi.useRealTimers();
  });

  it('no sparks under reduced motion, and none from a non-primary button', () => {
    motion(true);
    const { rerender } = render(<Button>Join</Button>);
    fireEvent.pointerDown(screen.getByRole('button'));
    expect(screen.getByRole('button').querySelectorAll('.animate-press-spark')).toHaveLength(0);
    motion(false);
    rerender(<Button variant="danger">Leave</Button>);
    fireEvent.pointerDown(screen.getByRole('button'));
    expect(screen.getByRole('button').querySelectorAll('.animate-press-spark')).toHaveLength(0);
  });

  it('sparkles are decoration only', () => {
    const { container } = render(<Sparkles>₹750</Sparkles>);
    expect(container.textContent).toBe('₹750');
    for (const star of container.querySelectorAll('svg')) expect(star).toHaveAttribute('aria-hidden', 'true');
  });

  it('every new animation is stopped by the reduced-motion block', () => {
    const query = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const name of ['.animate-press-spark', '.animate-twinkle', '.ink-shimmer', '.border-beam::after', '.ambient-ground::after']) {
      expect(query, name).toContain(name);
    }
  });
});

describe('FEAT-019 V2 round 2', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it.each(PALETTES)(
    '%s: the on-accent ghost button (update banner) keeps 4.5:1 at rest and on hover, day and night',
    (accent) => {
      const source = readSource(join(process.cwd(), 'src/components/ui/button.tsx'));
      const ghost = /onAccent: \{[\s\S]*?ghost: '([^']+)'/.exec(source)?.[1] ?? '';
      expect(ghost, 'no wash that LIGHTENS the fill under the text').not.toMatch(/bg-on-fill/);
      expect(ghost).toContain('hover:bg-shade/15');
      const rule = css.slice(css.indexOf("html[data-look='vercel'] .surface-accent {"));
      const glow = Number(/rgb\(var\(--brand-2\) \/ ([\d.]+)\)/.exec(rule)?.[1]);
      const over = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v * (1 - t) + b[i] * t) as RGB;
      for (const [fills, onFill] of [
        [block(`[data-accent='${accent}'] {`), DAY['--on-fill']],
        [block(`html[data-scheme='dark'][data-accent='${accent}'] {`), NIGHT['--on-fill']],
      ] as const) {
        // The banner button sits in the top-right corner, under the partner glow.
        const rest = over(fills['--brand'], fills['--brand-2'], glow);
        const hover = over(rest, [0, 0, 0], 0.15);
        expect(ratio(onFill, rest), 'rest').toBeGreaterThanOrEqual(4.5);
        expect(ratio(onFill, hover), 'hover').toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each([
    ['toString', 'mono'],
    ['constructor', 'mono'],
    ['teal', 'lagoon'],
    ['ocean', 'ocean'],
  ])('the real pre-paint script maps a stored %s to %s', (stored, accent) => {
    const html = readSource(join(process.cwd(), 'index.html'));
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    expect(script).toContain('data-accent');
    localStorage.setItem('bulk:palette', stored);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    new Function(script)();
    expect(document.documentElement.getAttribute('data-accent')).toBe(accent);
    expect(document.documentElement.getAttribute('data-look')).toBe('vercel');
  });

  it('a button unmounted mid-burst leaves no timer behind', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { unmount } = render(<Button>Join</Button>);
    fireEvent.pointerDown(screen.getByRole('button'), { clientX: 5, clientY: 5 });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
