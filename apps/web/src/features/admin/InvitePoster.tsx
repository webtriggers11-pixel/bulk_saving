import { useEffect, useState, type ReactNode } from 'react';
import { fitText, leadingFor, POSTER_FONT, QUIET_MODULES, qrShape } from './poster';
import { spacedCode } from './invitation';

/**
 * The society's one-page invite (FEAT-058, ADR-0068): their own building, with the QR code as
 * its windows. Everything is SVG on a 210 x 297 grid, so 1 unit is 1 mm on A4, the preview and
 * the print are the same picture, and the colours print even when the browser's "Background
 * graphics" is off (it only drops CSS backgrounds). Colours are the `--poster-*` tokens: they
 * never follow the app's palette or dark mode, because the paper doesn't.
 */

const C = {
  sun: 'var(--poster-sun)',
  ray: 'var(--poster-ray)',
  ink: 'var(--poster-ink)',
  paper: 'var(--poster-paper)',
  red: 'var(--poster-red)',
  teal: 'var(--poster-teal)',
  violet: 'var(--poster-violet)',
  green: 'var(--poster-green)',
  glass: 'var(--poster-glass)',
  hair: 'var(--poster-hair)',
  grey: 'var(--poster-grey)',
  skin: ['var(--poster-skin-1)', 'var(--poster-skin-2)', 'var(--poster-skin-3)'],
} as const;

/** The QR panel: the middle of the page and the only large white area on it. */
const PANEL = { x: 54, y: 104, size: 102 };
const CENTRE = { x: 105, y: PANEL.y + PANEL.size / 2 };

function Label({ x, y, size, fill = C.ink, weight = 800, anchor = 'middle', children }: {
  x: number;
  y: number;
  size: number;
  fill?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  children: ReactNode;
}) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} fontWeight={weight} textAnchor={anchor}>
      {children}
    </text>
  );
}

/** Light fanning out from behind the building: every edge on the page points at the QR code. */
function Rays() {
  const count = 18;
  const wedge = (i: number) => {
    const at = (turn: number) => {
      const angle = (turn / (count * 2)) * Math.PI * 2;
      return `${(CENTRE.x + Math.cos(angle) * 260).toFixed(1)} ${(CENTRE.y + Math.sin(angle) * 260).toFixed(1)}`;
    };
    return `M${CENTRE.x} ${CENTRE.y}L${at(i * 2)}L${at(i * 2 + 1)}Z`;
  };
  // An svg of its own, because that clips: a sheet that isn't quite A4 must not show the rays running on.
  return (
    <svg width={210} height={297}>
      <path d={Array.from({ length: count }, (_, i) => wedge(i)).join('')} fill={C.ray} />
    </svg>
  );
}

type Look = 'bun' | 'turban' | 'elder' | 'curls' | 'short';

/** A neighbour at a window, drawn around (0, 0) at the middle of the sill. */
function Neighbour({ look, skin, top, wave = 1 }: { look: Look; skin: string; top: string; wave?: 1 | -1 }) {
  const hair = look === 'elder' ? C.grey : C.hair;
  return (
    <g>
      {/* the hand that waves */}
      <path d={`M${wave * 6.5} -1C${wave * 11} -4 ${wave * 11.5} -9 ${wave * 11} -13`} stroke={top} strokeWidth={3.6} strokeLinecap="round" fill="none" />
      <circle cx={wave * 11} cy={-15} r={2.3} fill={skin} />
      <path d="M-9 0C-9 -6 -5 -8 0 -8S9 -6 9 0Z" fill={top} />
      <rect x={-1.9} y={-10} width={3.8} height={4} fill={skin} />
      {look === 'bun' && <circle cx={0} cy={-22.4} r={2.7} fill={hair} />}
      {look === 'bun' && <path d="M-5.9 -8.5C-7.4 -20 -4 -21.4 0 -21.4S7.4 -20 5.9 -8.5Z" fill={hair} />}
      {look === 'curls' && [[-4.6, -16], [-3.4, -19], [0, -20.4], [3.4, -19], [4.6, -16], [-5, -13], [5, -13]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={2.5} fill={hair} />)}
      <ellipse cx={0} cy={-13.8} rx={4.7} ry={5.4} fill={skin} />
      {(look === 'short' || look === 'elder') && <path d="M-5 -14C-5.6 -20 -2.6 -20.6 0.4 -20.6S5.6 -19 5 -14C4 -16.6 2.4 -17.2 -1 -17.2S-4.4 -16 -5 -14Z" fill={hair} />}
      {look === 'turban' && <path d="M-5.4 -15.2C-6.6 -21.6 -2 -22.6 0 -22.6S6.6 -21.6 5.4 -15.2C2.6 -18.2 -2.6 -18.2 -5.4 -15.2Z" fill={C.red} />}
      {look === 'turban' && <path d="M-4.6 -12.6C-4.4 -7.4 -1.8 -6.8 0 -6.8S4.4 -7.4 4.6 -12.6C2.6 -10.2 -2.6 -10.2 -4.6 -12.6Z" fill={hair} />}
      {look === 'bun' && <circle cx={0} cy={-16.4} r={0.55} fill={C.red} />}
      <circle cx={-1.8} cy={-14} r={0.65} fill={C.ink} />
      <circle cx={1.8} cy={-14} r={0.65} fill={C.ink} />
      {look === 'elder' && <path d="M-3.7 -14a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0M0.1 -14a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0" stroke={C.ink} strokeWidth={0.45} fill="none" />}
      <path d="M-1.9 -11.7Q0 -9.6 1.9 -11.7Z" fill={C.paper} stroke={C.ink} strokeWidth={0.4} strokeLinejoin="round" />
    </g>
  );
}

/** 24-box line drawings, the same style as the app's icons, drawn heavier for paper. */
const THINGS = {
  ac: 'M3 5.4h18v7.4H3zM6 9.8h12M7 16.2c0 1.4-1.2 1.4-1.2 2.8M12 16.2c0 1.4-1.2 1.4-1.2 2.8M17 16.2c0 1.4-1.2 1.4-1.2 2.8',
  clean: 'M12 3.2 13.7 8.6l5.3 1.7-5.3 1.7L12 17.4l-1.7-5.4L5 10.3l5.3-1.7zM18.4 15.6l.7 2.2 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z',
  pest: 'M8.4 6.4a3.6 3.6 0 0 1 7.2 0M6.4 12a5.6 5.6 0 0 1 11.2 0v1.4a5.6 5.6 0 0 1-11.2 0zM3.4 11.2h3M17.6 11.2h3M4 16.6h2.4M17.6 16.6H20M4.6 6.4 7 7.8M19.4 6.4 17 7.8M12 6.6v12',
  paint: 'M3.4 4.6h13v5h-13zM16.4 7h3.8v5.4h-9v3M9.6 15.4h3.2v5.2H9.6z',
} as const;

const WINDOW = { width: 32, height: 29 };

function PersonWindow({ x, y, ...person }: { x: number; y: number; look: Look; skin: string; top: string; wave?: 1 | -1 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={WINDOW.width} height={WINDOW.height} rx={2} fill={C.glass} />
      <g transform={`translate(${WINDOW.width / 2 - (person.wave ?? 1) * 2} ${WINDOW.height - 1.5}) scale(1.12)`}>
        <Neighbour {...person} />
      </g>
      <rect x={-1.5} y={WINDOW.height - 2.4} width={WINDOW.width + 3} height={3.8} rx={1.2} fill={C.paper} />
    </g>
  );
}

function ServiceWindow({ x, y, thing, label, ink }: { x: number; y: number; thing: keyof typeof THINGS; label: string; ink: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={WINDOW.width} height={WINDOW.height} rx={2} fill={C.paper} />
      <g transform="translate(8.2 2.6) scale(0.65)">
        <path d={THINGS[thing]} stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>
      <Label x={WINDOW.width / 2} y={25} size={4.3}>{label}</Label>
    </g>
  );
}

function Bubble({ x, y, width, text, tail }: { x: number; y: number; width: number; text: string; tail: number }) {
  return (
    <g>
      <path d={`M${tail - 3} ${y + 11}L${tail} ${y + 17.5}L${tail + 3.4} ${y + 11}Z`} fill={C.paper} />
      <rect x={x} y={y} width={width} height={12} rx={6} fill={C.paper} />
      <Label x={x + width / 2} y={y + 7.9} size={5.2}>{text}</Label>
    </g>
  );
}

/** The society's name on the roof, with a row of lamps around it like a cinema front. */
function RoofSign({ name }: { name: string }) {
  const box = { x: 32, y: 74, width: 146, height: 25 };
  const leading = leadingFor(name);
  // Latin letters leave part of their line empty, so its lines may run a little closer to the lamps.
  const height = box.height - (leading > 1.2 ? 7.5 : 5.5);
  const fitted = fitText(name, { width: box.width - 16, height, max: 15, lines: 3, leading });
  const step = fitted.size * leading;
  // The letters' own middle is about a third of an em above the baseline.
  const first = box.y + box.height / 2 - ((fitted.lines.length - 1) * step) / 2 + fitted.size * 0.35;
  // Lamps on a 24 x 4 grid, on its edge only, white and yellow in turn.
  const lamps: Array<{ x: number; y: number; fill: string }> = [];
  for (let col = 0; col <= 24; col += 1) {
    for (let row = 0; row <= 4; row += 1) {
      if (col % 24 !== 0 && row % 4 !== 0) continue;
      lamps.push({
        x: box.x + 3 + (col * (box.width - 6)) / 24,
        y: box.y + 2.4 + (row * (box.height - 4.8)) / 4,
        fill: (col + row) % 2 ? C.sun : C.paper,
      });
    }
  }
  return (
    <g>
      <path d="M66 98v8M144 98v8" stroke={C.ink} strokeWidth={3} />
      <rect {...box} rx={4} fill={C.ink} />
      {lamps.map((lamp) => (
        <circle key={`${lamp.x} ${lamp.y}`} cx={lamp.x} cy={lamp.y} r={0.95} fill={lamp.fill} />
      ))}
      {fitted.lines.map((line, i) => (
        <Label key={line + i} x={CENTRE.x} y={first + i * step} size={fitted.size} fill={C.paper}>{line}</Label>
      ))}
    </g>
  );
}

function Steps() {
  const steps = [
    ['Scan it with', 'your camera'],
    ['Confirm your', 'phone number'],
    ['Add your name', "and you're in"],
  ];
  return (
    <>
      {steps.map(([a, b], i) => (
        <g key={a} transform={`translate(${14 + i * 63} 245)`}>
          <circle cx={6.5} cy={6.5} r={6.5} fill={C.sun} />
          <Label x={6.5} y={9.2} size={7.6}>{i + 1}</Label>
          <Label x={16} y={5.4} size={5.2} fill={C.paper} weight={700} anchor="start">{a}</Label>
          <Label x={16} y={11.8} size={5.2} fill={C.paper} weight={700} anchor="start">{b}</Label>
        </g>
      ))}
    </>
  );
}

/** For whoever cannot scan: where to go and what to type. */
function Ticket({ link, code }: { link: string; code: string }) {
  const address = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  const page = fitText(address, { width: 92, height: 8, max: 5.8, lines: 1 });
  const big = fitText(code, { width: 62, height: 12, max: 9.6, lines: 1 });
  return (
    <g>
      <path d="M14 264H196V271.1A3.4 3.4 0 0 0 196 277.9V285H14V277.9A3.4 3.4 0 0 0 14 271.1Z" fill={C.sun} />
      <path d="M116 266.8V282.2" stroke={C.ink} strokeWidth={0.7} strokeDasharray="1.8 1.6" />
      <Label x={21} y={272} size={4.6} weight={700} anchor="start">Can&apos;t scan? Open this page</Label>
      <Label x={21} y={279.6} size={page.size} anchor="start">{address}</Label>
      <Label x={122} y={272} size={4.6} weight={700} anchor="start">and enter your society&apos;s code</Label>
      <text x={122} y={281.4} fontSize={big.size} fontWeight={800} fill={C.ink} letterSpacing={0.9}>{code}</text>
    </g>
  );
}

/** Draws again once the font is there: until then the text was measured in the one standing in for it. */
function useFontReady(text: string) {
  const [, setReady] = useState('');
  useEffect(() => {
    let live = true;
    document.fonts?.load(`800 100px ${POSTER_FONT}`, text).then(
      () => live && setReady(text),
      () => undefined, // offline: the stand-in font is what will print, and it was measured
    );
    return () => {
      live = false;
    };
  }, [text]);
}

export function InvitePoster({ society, link, className }: { society: { name: string; inviteCode: string }; link: string; className?: string }) {
  useFontReady(`${society.name} ${society.inviteCode} ${link}`);
  const qr = qrShape(link);
  const total = qr.size + QUIET_MODULES * 2;
  const unit = PANEL.size / total;
  return (
    <svg
      viewBox="0 0 210 297"
      fontFamily={POSTER_FONT}
      role="img"
      aria-label={`Poster: ${society.name}, scan to join Bulk Saving`}
      className={className}
      data-invite-poster
      data-testid="invite-poster"
    >
      <rect width={210} height={297} fill={C.sun} />
      <Rays />

      {/* who is asking, and the two worries people have before they scan anything */}
      <rect x={14} y={12} width={10} height={10} rx={2.6} fill={C.ink} />
      <g transform="translate(15 13) scale(0.333)">
        <path d="M13.6 2.6 4.8 13.4h6L10.4 21.4l8.8-10.8h-6z" fill={C.sun} />
      </g>
      <Label x={27.5} y={19.2} size={6.4} anchor="start">Bulk Saving</Label>
      <rect x={122} y={12} width={74} height={10} rx={5} fill={C.ink} />
      <Label x={159} y={18.7} size={4.7} fill={C.paper} weight={700}>Free to join. Nothing to install.</Label>

      <Label x={CENTRE.x} y={46} size={22}>Book together.</Label>
      <Label x={CENTRE.x} y={67} size={22} fill={C.red}>Pay less.</Label>

      {/* the street */}
      <rect y={229} width={210} height={10} fill={C.green} />
      <rect x={8} y={127} width={41} height={106} rx={2} fill={C.teal} />
      <rect x={161} y={127} width={41} height={106} rx={2} fill={C.violet} />
      <PersonWindow x={12.5} y={133} look="bun" skin={C.skin[1]} top={C.violet} wave={-1} />
      <ServiceWindow x={12.5} y={167} thing="ac" label="AC service" ink={C.red} />
      <PersonWindow x={12.5} y={201} look="turban" skin={C.skin[0]} top={C.ink} />
      <PersonWindow x={165.5} y={133} look="elder" skin={C.skin[2]} top={C.teal} />
      <ServiceWindow x={165.5} y={167} thing="pest" label="Pest control" ink={C.violet} />
      <PersonWindow x={165.5} y={201} look="curls" skin={C.skin[1]} top={C.red} wave={-1} />
      <Bubble x={6} y={106} width={42} text="AC service?" tail={30} />
      <Bubble x={164} y={106} width={34} text="Me too!" tail={180} />

      {/* the society's own building: the QR code is its windows */}
      <rect x={PANEL.x - 5} y={PANEL.y - 3} width={PANEL.size + 10} height={134} rx={3} fill={C.red} />
      <RoofSign name={society.name} />
      <rect x={PANEL.x} y={PANEL.y} width={PANEL.size} height={PANEL.size} rx={2} fill={C.paper} />
      <g transform={`translate(${PANEL.x + QUIET_MODULES * unit} ${PANEL.y + QUIET_MODULES * unit}) scale(${unit})`} data-testid="poster-qr">
        <path d={qr.path} fill={C.ink} shapeRendering="crispEdges" />
      </g>
      <path d={`M${CENTRE.x} 208.5L${CENTRE.x + 7} 214H${CENTRE.x - 7}Z`} fill={C.sun} />
      <rect x={PANEL.x} y={213.5} width={PANEL.size} height={18} rx={9} fill={C.sun} />
      <Label x={CENTRE.x} y={226.4} size={11.4}>Scan to join</Label>

      <rect y={237} width={210} height={60} fill={C.ink} />
      <Steps />
      <Ticket link={link} code={spacedCode(society.inviteCode)} />
    </svg>
  );
}
