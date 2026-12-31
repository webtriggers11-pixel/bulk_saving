import { useEffect, useId, useState, type ReactNode } from 'react';
import { FINDER_MODULES, fitText, leadingFor, MARK_MODULES, POSTER_FONT, QUIET_MODULES, qrShape } from './poster';
import { spacedCode } from './invitation';

/**
 * The society's one-page invite (FEAT-058, ADR-0068): their street in the evening, lights coming
 * on, and the QR code as the brightest thing on the page. Everything is SVG on a 210 x 297 grid,
 * so 1 unit is 1 mm on A4, the preview and the print are the same picture, and the colours print
 * even when the browser's "Background graphics" is off (it only drops CSS backgrounds). Colours
 * are the `--poster-*` tokens: they never follow the app's palette or dark mode, because the
 * paper doesn't.
 */

const C = {
  night: 'var(--poster-night)',
  dusk: 'var(--poster-dusk)',
  rose: 'var(--poster-rose)',
  dawn: 'var(--poster-dawn)',
  far: 'var(--poster-far)',
  mid: 'var(--poster-mid)',
  near: 'var(--poster-near)',
  pane: 'var(--poster-pane)',
  lit: 'var(--poster-lit)',
  paper: 'var(--poster-paper)',
  mist: 'var(--poster-mist)',
  accent: 'var(--poster-accent)',
} as const;

const MIDDLE = 105;
const STREET = 244;
/** The white card: the only large light area on the page, so the eye lands on it. */
const CARD = { x: 49, y: 104, width: 112, height: 125 };
const QR = { x: 56, y: 108, size: 98 };

function Label({ x, y, size, fill = C.paper, weight = 700, anchor = 'middle', spacing, children }: {
  x: number;
  y: number;
  size: number;
  fill?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  spacing?: number;
  children: ReactNode;
}) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} fontWeight={weight} textAnchor={anchor} letterSpacing={spacing}>
      {children}
    </text>
  );
}

/** Our mark: the bolt of the app's icon, `size` mm square. */
function Mark({ x, y, size, back, bolt }: { x: number; y: number; size: number; back: string; bolt: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 24})`}>
      <rect width={24} height={24} rx={6.4} fill={back} />
      <path d="M13.2 4.6 6.6 12.9h4.7L10.8 19.4l6.6-8.3h-4.7z" fill={bolt} />
    </g>
  );
}

/** A block of flats with its windows. The lights follow a fixed pattern, so every print is the same. */
function Tower({ x, width, top, body, pane, columns, seed, gap = 6.2, lights = 0.42, roof }: {
  x: number;
  width: number;
  top: number;
  body: string;
  pane: string;
  columns: number;
  seed: number;
  gap?: number;
  lights?: number;
  roof?: 'tank' | 'stairs' | 'mast';
}) {
  const column = (width - 4) / columns;
  const pane_ = { width: column * 0.56, height: gap * 0.52 };
  const rows = Math.floor((STREET - top - 5) / gap);
  let dark = '';
  let lit = '';
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const at = `M${(x + 2 + col * column + (column - pane_.width) / 2).toFixed(2)} ${(top + 4 + row * gap).toFixed(2)}h${pane_.width.toFixed(2)}v${pane_.height.toFixed(2)}h-${pane_.width.toFixed(2)}z`;
      const chance = Math.abs(Math.sin(seed * 12.9898 + row * 78.233 + col * 37.719) * 43758.5453) % 1;
      if (chance < lights) lit += at;
      else dark += at;
    }
  }
  return (
    <g>
      {roof === 'tank' && <path d={`M${x + width * 0.18} ${top}v-5h${width * 0.3}v5z`} fill={body} />}
      {roof === 'stairs' && <path d={`M${x + width * 0.55} ${top}v-7h${width * 0.32}v7z`} fill={body} />}
      {roof === 'mast' && <path d={`M${x + width * 0.5 - 0.3} ${top}v-11h0.6v11z`} fill={body} />}
      <rect x={x} y={top} width={width} height={STREET - top} fill={body} />
      <path d={dark} fill={pane} />
      <path d={lit} fill={C.lit} />
    </g>
  );
}

/** Middle and radius of each treetop along the road. */
const TREES = [
  [4, 5], [11, 3.6], [17, 5.6], [25, 4], [41, 4.4], [47, 6], [55, 4.2], [70, 3.6], [76, 5], [92, 3.8],
  [99, 4.8], [118, 4], [124, 5.4], [131, 3.6], [146, 4.6], [153, 6], [161, 4], [178, 3.8], [185, 5.6], [193, 4.2], [201, 5.8], [208, 4],
] as const;

function Street() {
  return (
    <>
      <g opacity={0.5}>
        <path
          d={`M0 ${STREET}V176h12v-9h15v14h11v-22h13v10h16v-16h14v24h22v-18h15v11h13v-20h16v15h12v-8h17v20h12v-11h22V${STREET}z`}
          fill={C.far}
        />
      </g>
      <Tower x={37} width={24} top={164} body={C.mid} pane={C.near} columns={5} seed={3} lights={0.3} roof="mast" />
      <Tower x={61} width={44} top={208} body={C.mid} pane={C.near} columns={9} seed={14} lights={0.3} />
      <Tower x={105} width={45} top={214} body={C.mid} pane={C.near} columns={9} seed={21} lights={0.3} />
      <Tower x={150} width={24} top={156} body={C.mid} pane={C.near} columns={5} seed={8} lights={0.3} roof="tank" />
      <Tower x={-3} width={40} top={138} body={C.near} pane={C.pane} columns={6} seed={5} gap={7.2} roof="stairs" />
      <Tower x={174} width={39} top={147} body={C.near} pane={C.pane} columns={6} seed={11} gap={7.2} roof="tank" />
      {/* Trees along the road, in the colour of the footer, so the street grows out of it. */}
      {TREES.map(([x, r]) => (
        <circle key={x} cx={x} cy={STREET + 1.2 - r * 0.35} r={r} fill={C.night} />
      ))}
    </>
  );
}

/** One corner square of the QR code, with rounded corners and our colour in its eye. */
function Finder({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M1.8 0H5.2A1.8 1.8 0 0 1 7 1.8V5.2A1.8 1.8 0 0 1 5.2 7H1.8A1.8 1.8 0 0 1 0 5.2V1.8A1.8 1.8 0 0 1 1.8 0ZM1.9 1A0.9 0.9 0 0 0 1 1.9V5.1A0.9 0.9 0 0 0 1.9 6H5.1A0.9 0.9 0 0 0 6 5.1V1.9A0.9 0.9 0 0 0 5.1 1Z" fill={C.night} fillRule="evenodd" />
      <rect x={2} y={2} width={3} height={3} rx={0.7} fill={C.accent} />
    </g>
  );
}

function Code({ link }: { link: string }) {
  const { size, path } = qrShape(link);
  const unit = QR.size / (size + QUIET_MODULES * 2);
  const far = size - FINDER_MODULES;
  const mark = (size - MARK_MODULES) / 2;
  return (
    <g transform={`translate(${QR.x + QUIET_MODULES * unit} ${QR.y + QUIET_MODULES * unit}) scale(${unit})`} data-testid="poster-qr">
      <path d={path} fill={C.night} shapeRendering="crispEdges" />
      <Finder x={0} y={0} />
      <Finder x={far} y={0} />
      <Finder x={0} y={far} />
      <Mark x={mark + 0.7} y={mark + 0.7} size={MARK_MODULES - 1.4} back={C.accent} bolt={C.paper} />
    </g>
  );
}

/** The society's name, as large as its line allows. */
function SocietyName({ name }: { name: string }) {
  const leading = leadingFor(name);
  const fitted = fitText(name, { width: 172, height: 15, max: 10.5, lines: 2, leading });
  const step = fitted.size * leading;
  const first = 47.6 - ((fitted.lines.length - 1) * step) / 2;
  return (
    <g data-testid="poster-name">
      {fitted.lines.map((line, i) => (
        <Label key={line + i} x={MIDDLE} y={first + i * step} size={fitted.size} fill={C.lit} weight={800}>{line}</Label>
      ))}
    </g>
  );
}

const STEPS = [
  ['Scan it with', 'your camera'],
  ['Confirm your', 'phone number'],
  ['Book with your', 'neighbours'],
];

/** What happens after the scan, and what to do without a camera. */
function Footer({ link, code }: { link: string; code: string }) {
  const address = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  const page = fitText(address, { width: 104, height: 8, max: 5.4, lines: 1 });
  const big = fitText(code, { width: 48, height: 9, max: 7.4, lines: 1 });
  return (
    <>
      {STEPS.map(([a, b], i) => (
        <g key={a} transform={`translate(${16 + i * 62.5} 251)`}>
          <circle cx={5.5} cy={6} r={5.2} fill="none" stroke={C.lit} strokeWidth={0.6} />
          <Label x={5.5} y={8.1} size={6} fill={C.lit}>{i + 1}</Label>
          <Label x={14.5} y={4.9} size={4.7} weight={600} anchor="start">{a}</Label>
          <Label x={14.5} y={10.9} size={4.7} weight={600} anchor="start">{b}</Label>
        </g>
      ))}
      <path d="M16 269.5H194" stroke={C.mist} strokeWidth={0.25} opacity={0.5} />
      <Label x={16} y={276.6} size={3.7} fill={C.mist} weight={500} anchor="start">Can&apos;t scan? Open this page</Label>
      <Label x={16} y={283.6} size={page.size} anchor="start">{address}</Label>
      <Label x={194} y={276.6} size={3.7} fill={C.mist} weight={500} anchor="end">and enter your society&apos;s code</Label>
      <Label x={194} y={284.2} size={big.size} fill={C.lit} weight={800} anchor="end" spacing={0.5}>{code}</Label>
    </>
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
  // The preview and the print are on one page, and a gradient is found by its id.
  const id = useId().replace(/\W/g, '');
  // A viewfinder around the code, outside the clear border the camera needs.
  const bracket = { x: QR.x - 1.4, y: QR.y - 1.4, side: QR.size + 2.8, arm: 11, r: 4 };
  const right = bracket.x + bracket.side;
  const bottom = bracket.y + bracket.side;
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
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.night} />
          <stop offset="0.36" stopColor={C.dusk} />
          <stop offset="0.52" stopColor={C.far} />
          <stop offset="0.66" stopColor={C.rose} />
          <stop offset="0.86" stopColor={C.dawn} />
        </linearGradient>
        <radialGradient id={`${id}glow`}>
          <stop offset="0" stopColor={C.dawn} stopOpacity="0.75" />
          <stop offset="0.55" stopColor={C.dawn} stopOpacity="0.28" />
          <stop offset="1" stopColor={C.dawn} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* An svg of its own, because that clips: a sheet that isn't quite A4 must not show more street. */}
      <svg width={210} height={297}>
        <rect width={210} height={STREET + 1} fill={`url(#${id}sky)`} />
        <ellipse cx={MIDDLE} cy={180} rx={112} ry={92} fill={`url(#${id}glow)`} />
        <Street />
        <rect y={STREET} width={210} height={297 - STREET} fill={C.night} />
      </svg>

      <Mark x={16} y={14} size={10} back={C.paper} bolt={C.accent} />
      <Label x={29.5} y={21.2} size={6} anchor="start">Bulk Saving</Label>
      <Label x={194} y={20.8} size={4.3} fill={C.mist} weight={600} anchor="end">Free to join, nothing to install</Label>

      <Label x={MIDDLE} y={35} size={4.6} fill={C.mist} weight={500}>An invitation for everyone at</Label>
      <SocietyName name={society.name} />
      <Label x={MIDDLE} y={69.5} size={19.5} weight={800} spacing={-0.7}>Book together.</Label>
      <Label x={MIDDLE} y={88} size={19.5} weight={800} spacing={-0.7}>Pay less.</Label>
      <Label x={MIDDLE} y={98} size={4.9} fill={C.mist} weight={500}>AC servicing, pest control, deep cleaning and more</Label>

      {[5, 4, 3, 2, 1].map((i) => (
        <rect key={i} x={CARD.x - i * 0.8} y={CARD.y + 1.6 - i * 0.6} width={CARD.width + i * 1.6} height={CARD.height + i * 1.5} rx={7 + i} fill={C.night} opacity={0.07} />
      ))}
      <rect {...CARD} rx={7} fill={C.paper} />
      <Code link={link} />
      <path
        d={[
          `M${bracket.x} ${bracket.y + bracket.arm}V${bracket.y + bracket.r}a${bracket.r} ${bracket.r} 0 0 1 ${bracket.r} -${bracket.r}h${bracket.arm - bracket.r}`,
          `M${right - bracket.arm} ${bracket.y}h${bracket.arm - bracket.r}a${bracket.r} ${bracket.r} 0 0 1 ${bracket.r} ${bracket.r}v${bracket.arm - bracket.r}`,
          `M${right} ${bottom - bracket.arm}v${bracket.arm - bracket.r}a${bracket.r} ${bracket.r} 0 0 1 -${bracket.r} ${bracket.r}h-${bracket.arm - bracket.r}`,
          `M${bracket.x + bracket.arm} ${bottom}h-${bracket.arm - bracket.r}a${bracket.r} ${bracket.r} 0 0 1 -${bracket.r} -${bracket.r}v-${bracket.arm - bracket.r}`,
        ].join('')}
        fill="none"
        stroke={C.accent}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <Label x={MIDDLE} y={216} size={11} fill={C.night} weight={800} spacing={-0.25}>Scan to join</Label>
      <Label x={MIDDLE} y={223} size={4.4} fill={C.accent} weight={600}>Point your phone&apos;s camera at the code</Label>

      <Footer link={link} code={spacedCode(society.inviteCode)} />
    </svg>
  );
}
