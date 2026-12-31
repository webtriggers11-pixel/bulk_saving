/**
 * Runs inside the Chrome page, after art.mjs. Two short films, each a function of time:
 * draw(ctx, t) paints the picture at second t, and notes lists the sounds that go with it.
 */
const clamp = (v) => Math.min(1, Math.max(0, v));
const prog = (t, start, dur) => clamp((t - start) / dur);
const out3 = (x) => 1 - (1 - x) ** 3;
const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const back = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const mix = (a, b, x) => a + (b - a) * x;

function font(ctx, size, weight = 600, spacing = -0.045) {
  ctx.font = `${weight} ${size}px Geist, Arial, sans-serif`;
  ctx.letterSpacing = `${(size * spacing).toFixed(1)}px`;
  ctx.textBaseline = 'alphabetic';
}

/** Lines that rise into place one after another, then fade. y is the top of the first line. */
function lines(ctx, t, rows, { x, y, size, color, from, to = 1e9, lh = 1, weight = 600, instant = false }) {
  if (t < from || t > to + 0.25) return;
  const gone = prog(t, to, 0.25);
  font(ctx, size, weight, weight >= 600 ? -0.045 : -0.015);
  rows.forEach((row, i) => {
    const p = instant ? 1 : out3(prog(t, from + i * 0.09, 0.5));
    ctx.globalAlpha = p * (1 - gone);
    ctx.fillStyle = color;
    ctx.fillText(row, x, y + size * 0.8 + i * size * lh + (1 - p) * 46 - gone * 24);
  });
  ctx.globalAlpha = 1;
}

function mark(ctx, x, y, size, bg, fg) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, 64, 64, 14);
  ctx.fill();
  ctx.translate(12.16, 12.16);
  ctx.scale(1.6533, 1.6533);
  const bolt = new Path2D('M13.6 2.6 4.8 13.4h6L10.4 21.4l8.8-10.8h-6z');
  ctx.fillStyle = fg;
  ctx.fill(bolt);
  ctx.restore();
}
function brand(ctx, x, y, size, name, colors, alpha = 1) {
  ctx.globalAlpha = alpha;
  mark(ctx, x, y, size, colors[0], colors[1]);
  font(ctx, size * 0.64, 600, -0.02);
  ctx.fillStyle = colors[2];
  ctx.fillText(name, x + size * 1.32, y + size * 0.72);
  ctx.globalAlpha = 1;
}

function scooter(ctx, x, y, width, body, wheel, { spin = 0, alpha = 1, hub = '#FFFFFF' } = {}) {
  const s = width / 72;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.strokeStyle = wheel;
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D('M50 9h8M54 9l7 33'));
  ctx.fillStyle = body;
  ctx.fill(new Path2D('M57 26l5 16c1 4-2 6-5 6H12c-5 0-7-4-6-9 2-8 8-12 15-12h12c4 0 6 3 7 7l1 6h12z'));
  ctx.fillStyle = wheel;
  ctx.beginPath();
  ctx.roundRect(21, 20, 21, 7, 3.5);
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(1, 7, 19, 17, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.lineCap = 'butt';
  ctx.stroke(new Path2D('M4 26h16'));
  for (const cx of [17, 60]) {
    ctx.fillStyle = wheel;
    ctx.beginPath();
    ctx.arc(cx, 49, 9, 0, 7);
    ctx.fill();
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(cx, 49, 3.4, 0, 7);
    ctx.fill();
    ctx.save();
    ctx.translate(cx, 49);
    ctx.rotate(spin);
    ctx.fillStyle = hub;
    ctx.fillRect(4.6, -0.8, 2.6, 1.6);
    ctx.fillRect(-7.2, -0.8, 2.6, 1.6);
    ctx.restore();
  }
  ctx.restore();
}

/** One lit window: a soft halo and a warm pane that pops as it switches on. */
function pane(ctx, x, y, w, h, r, on, sinceOn) {
  ctx.fillStyle = COLORS.dark;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  if (on <= 0) return;
  const flash = sinceOn >= 0 ? Math.max(0, 1 - sinceOn / 0.7) : 0;
  const R = w * (1.5 + flash * 1.1);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = ctx.createRadialGradient(cx, cy, w * 0.3, cx, cy, R);
  g.addColorStop(0, `rgba(246,194,68,${(0.2 + flash * 0.35) * on})`);
  g.addColorStop(1, 'rgba(246,194,68,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  const k = back(clamp(on));
  ctx.globalAlpha = clamp(on * 2);
  ctx.fillStyle = COLORS.lit;
  ctx.beginPath();
  ctx.roundRect(cx - (w / 2) * k, cy - (h / 2) * k, w * k, h * k, r);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function shuffled(list, seed) {
  const a = [...list];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];

/* ------------------------------------------------------------------ 1. For residents */
function residentFilm(details) {
  const W = 1080;
  const H = 1920;
  const X = 84;
  const GROUND = 1640;
  const BW = 600;
  const L = blockLayout(BW);
  const roof = BW * 0.12;
  const top = GROUND - L.height;

  // Four neighbours first, each on their own; the rest join once it becomes a group buy.
  const firsts = [{ col: 4, row: 4 }, { col: 7, row: 1 }, { col: 2, row: 7 }, { col: 7, row: 11 }];
  const same = (a, b) => a.col === b.col && a.row === b.row;
  const rest = shuffled(litWindows.filter((w) => !firsts.some((f) => same(f, w))), 11);
  const at = new Map();
  const key = (w) => `${w.col}.${w.row}`;
  [-1, 2.5, 2.75, 3.0].forEach((s, i) => at.set(key(firsts[i]), s));
  const joinFrom = 8.0;
  const joinDur = 4.3;
  rest.forEach((w, i) => at.set(key(w), joinFrom + 0.25 + joinDur * (i / rest.length) ** 0.78));
  const times = [...at.values()].sort((a, b) => a - b);
  const total = times.length;
  const joined = (t) => times.filter((s) => s <= t).length;
  const DROPS = [10, 20, total];
  const dropAt = DROPS.map((n) => times[n - 1]);

  const notes = [];
  times.forEach((s, i) => notes.push({ t: Math.max(0.05, s), f: SCALE[Math.min(SCALE.length - 1, Math.floor((i / total) * SCALE.length))], g: i < 4 ? 0.5 : 0.32 }));
  dropAt.forEach((s, i) => notes.push({ t: s + 0.02, f: [196, 164.81, 130.81][i], g: 0.9, low: true }));
  [13.0, 14.3, 15.6].forEach((s) => notes.push({ t: s, f: 392, g: 0.35 }));
  [523.25, 659.25, 783.99].forEach((f, i) => notes.push({ t: 17.5 + i * 0.07, f, g: 0.5 }));

  const text = { x: X, y: 250, size: 116, lh: 1.0, color: '#F4F4F0' };

  function tag(ctx, w, t, from, to) {
    const a = out3(prog(t, from, 0.35)) * (1 - prog(t, to, 0.25));
    if (a <= 0) return;
    const b = L.boxes.find((q) => same(q, w));
    const x = X + b.x + b.w / 2;
    const y = top + b.y - 14 + (1 - a) * 16;
    font(ctx, 34, 600, 0.02);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#FAFAF7';
    ctx.beginPath();
    ctx.roundRect(x - 50, y - 50, 100, 48, 10);
    ctx.fill();
    ctx.fillStyle = '#171717';
    ctx.textAlign = 'center';
    ctx.fillText('₹₹₹', x, y - 14);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }

  /** The price as a line that steps down each time enough flats have joined. */
  function priceLine(ctx, t) {
    const a = out3(prog(t, 8.05, 0.4)) * (1 - prog(t, 12.75, 0.25));
    if (a <= 0) return;
    const x0 = 500;
    const x1 = 980;
    const levels = [300, 420, 530, 640];
    const pos = (n) => x0 + (x1 - x0) * clamp((n - 4) / (total - 4));
    const live = (() => {
      let i = 0;
      while (i < times.length && times[i] <= t) i++;
      const prev = times[i - 1] ?? 0;
      const next = times[i] ?? prev + 1;
      return Math.min(total, i + (i < times.length ? clamp((t - prev) / (next - prev)) : 0));
    })();
    ctx.globalAlpha = a;
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLORS.lit;
    ctx.beginPath();
    ctx.moveTo(x0, levels[0]);
    let y = levels[0];
    let x = x0;
    DROPS.forEach((n, i) => {
      if (live < n) return;
      x = pos(n);
      ctx.lineTo(x, y);
      const p = out3(prog(t, dropAt[i], 0.4));
      y = mix(levels[i], levels[i + 1], p);
      ctx.lineTo(x, y);
    });
    x = Math.max(x, pos(live));
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = COLORS.lit;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, 7);
    ctx.fill();
    font(ctx, 46, 500, -0.015);
    ctx.fillStyle = '#D0D0CC';
    ctx.fillText('Price for every flat', x0 - 6, 256);
    ctx.globalAlpha = 1;
  }

  function draw(ctx, t) {
    ctx.fillStyle = COLORS.night;
    ctx.fillRect(0, 0, W, H);

    // The street and the block.
    ctx.strokeStyle = COLORS.edge;
    ctx.fillStyle = COLORS.block;
    ctx.lineWidth = 3;
    const rb = (x, y, w, h) => {
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    };
    rb(X + BW * 0.12, top - roof * 0.58, BW * 0.2, roof * 0.58);
    ctx.beginPath();
    ctx.moveTo(X + BW * 0.725, top - roof * 0.33);
    ctx.lineTo(X + BW * 0.725, top);
    ctx.moveTo(X + BW * 0.805, top - roof * 0.33);
    ctx.lineTo(X + BW * 0.805, top);
    ctx.stroke();
    rb(X + BW * 0.7, top - roof * 0.88, BW * 0.13, roof * 0.55);
    rb(X, top, BW, L.height);
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    ctx.lineTo(W, GROUND);
    ctx.stroke();
    for (const b of L.boxes) {
      const s = at.get(key(b));
      const on = s === undefined ? 0 : prog(t, s, 0.32);
      pane(ctx, X + b.x, top + b.y, b.w, b.h, L.r, on, s === undefined ? -1 : t - s);
    }

    lines(ctx, t, ['Someone in', 'your building', 'needs an', 'AC service.'], { ...text, from: 0, to: 2.3, instant: true });
    lines(ctx, t, ['So do three', 'of their', 'neighbours.'], { ...text, from: 2.5, to: 4.5 });
    lines(ctx, t, ['Booked alone,', 'each one pays', 'full price.'], { ...text, from: 4.7, to: 6.5 });
    firsts.forEach((w, i) => tag(ctx, w, t, 4.8 + i * 0.12, 6.5));
    lines(ctx, t, ['Now book it', 'together.'], { ...text, from: 6.7, to: 7.8, color: COLORS.lit });

    const cA = out3(prog(t, 8.05, 0.4)) * (1 - prog(t, 12.75, 0.25));
    if (cA > 0) {
      ctx.globalAlpha = cA;
      font(ctx, 300, 600, -0.06);
      ctx.fillStyle = '#F4F4F0';
      ctx.fillText(String(Math.max(4, joined(t))), X - 12, 500);
      font(ctx, 48, 500, -0.015);
      ctx.fillStyle = '#D0D0CC';
      ctx.fillText('flats joined', X, 584);
      ctx.globalAlpha = 1;
      priceLine(ctx, t);
    }

    const s2 = { x: X, size: 100, lh: 1, to: 17.2 };
    lines(ctx, t, ['Join with one tap.'], { ...s2, y: 262, from: 13.0, color: '#F4F4F0' });
    lines(ctx, t, ['One vendor comes.'], { ...s2, y: 392, from: 14.3, color: '#F4F4F0' });
    lines(ctx, t, ['Pay after the job.'], { ...s2, y: 522, from: 15.6, color: COLORS.lit });
    if (t > 14.2) {
      const p = out3(prog(t, 14.3, 1.5));
      const x = mix(-280, 748, p);
      scooter(ctx, x, GROUND - 58 * (250 / 72), 250, COLORS.lit, '#F4F4F0', { spin: x / 31, hub: COLORS.night });
    }

    // The closing card rises over everything.
    const up = inOut(prog(t, 17.2, 0.55));
    if (up > 0) {
      ctx.fillStyle = COLORS.lit;
      ctx.fillRect(0, H * (1 - up), W, H);
      brand(ctx, X, 270, 84, details.brand, ['#171717', COLORS.lit, '#171717'], prog(t, 17.6, 0.3));
      lines(ctx, t, ['Your whole', 'society,', 'one price.'], { x: X, y: 500, size: 176, lh: 0.96, color: '#171717', from: 17.6 });
      lines(ctx, t, ['Want it in your', 'society? Comment', 'its name.'], { x: X, y: 1130, size: 76, lh: 1.08, color: '#171717', from: 18.4, weight: 600 });
    }
  }
  return { name: 'resident-reel-1080x1920', width: W, height: H, seconds: 21.5, draw, notes, cover: 12.74 };
}

/* ------------------------------------------------------- 2. For committees, on LinkedIn */
function committeeFilm(details) {
  const W = 1080;
  const H = 1350;
  const X = 72;
  const N = 40;
  const cell = 93.6;
  const cw = cell * 0.72;
  const spot = (i) => ({ x: X + (i % 10) * cell + cell * 0.14, y: 690 + Math.floor(i / 10) * 100 });
  const arrive = (i) => (i === 0 ? -1 : 0.15 + 3.6 * (i / N) ** 0.8);
  const notes = [];
  for (let i = 0; i < N; i += 1) notes.push({ t: Math.max(0.05, arrive(i)), f: i % 2 ? 196 : 220, g: 0.16 });
  [392, 523.25, 659.25].forEach((f, i) => notes.push({ t: 7.75 + i * 0.05, f, g: 0.5 }));

  // The night block for the three steps: 12 x 4 windows above a plain ground floor. Forty light up.
  const C = 12;
  const R = 4;
  const lit = shuffled([...Array(C * R).keys()], 7);
  const litAt = new Map();
  litAt.set(lit[0], 9.2);
  lit.slice(1, 40).forEach((w, i) => {
    const s = 11.3 + 1.9 * (i / 39) ** 0.85;
    litAt.set(w, s);
    if (i % 2 === 0) notes.push({ t: s, f: SCALE[Math.min(10, Math.floor((i / 39) * 11))], g: 0.3 });
  });
  notes.push({ t: 9.2, f: 392, g: 0.45 }, { t: 13.6, f: 440, g: 0.4 });
  [523.25, 659.25, 783.99].forEach((f, i) => notes.push({ t: 16.35 + i * 0.07, f, g: 0.5 }));

  const text = { x: X, y: 210, size: 112, lh: 1, color: COLORS.ink };
  const PT = 690;

  function draw(ctx, t) {
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);
    brand(ctx, X, 72, 60, details.brand, ['#171717', '#FFFFFF', '#171717']);

    lines(ctx, t, ['Forty flats', 'need an', 'AC service.'], { ...text, from: 0, to: 2.2, instant: true });
    lines(ctx, t, ['So they', 'book it', 'forty times.'], { ...text, from: 2.4, to: 4.6 });
    lines(ctx, t, ['And each one', 'pays full price.'], { ...text, from: 4.8, to: 6.7 });
    lines(ctx, t, ['Or they', 'book it once.'], { ...text, from: 6.9, to: 8.7 });

    // Forty scooters gather into one.
    const merge = inOut(prog(t, 6.9, 0.95));
    const goal = { x: 390, y: 800 };
    if (merge < 1) {
      for (let i = 0; i < N; i++) {
        const p = back(prog(t, arrive(i), 0.35));
        if (t < arrive(i)) continue;
        const s = spot(i);
        const w = cw * p * (1 - 0.25 * merge);
        const x = mix(s.x, goal.x + 110, merge);
        const y = mix(s.y, goal.y + 90, merge);
        scooter(ctx, x + (cw - w) / 2, y + (cw - w) * 0.42, Math.max(1, w), '#C9C9C4', '#6E6E69', { alpha: 1 - merge * 0.4 });
      }
    }
    if (t > 7.7 && t < 9.2) {
      const p = back(prog(t, 7.7, 0.45));
      const away = inOut(prog(t, 8.6, 0.6));
      const w = 400 * p;
      const x = goal.x - 50 + (400 - w) / 2 + away * 900;
      scooter(ctx, x, goal.y + (400 - w) * 0.42, Math.max(1, w), COLORS.lit, '#171717', { spin: x / 30 });
    }

    // Three steps over one building.
    const rise = inOut(prog(t, 8.75, 0.5));
    if (rise > 0) {
      const y0 = mix(H, PT, rise);
      ctx.fillStyle = COLORS.block;
      ctx.fillRect(0, y0, W, H - PT);
      const gx = (W - X * 2) / C;
      const gy = 98;
      for (let i = 0; i < C * R; i++) {
        const s = litAt.get(i);
        const x = X + (i % C) * gx + gx * 0.16;
        const y = y0 + 46 + Math.floor(i / C) * gy;
        pane(ctx, x, y, gx * 0.68, 66, 6, s === undefined ? 0 : prog(t, s, 0.32), s === undefined ? -1 : t - s);
      }
      ctx.fillStyle = '#0A0A0A';
      ctx.fillRect(0, y0 + 556, W, 110);
      if (t > 13.5) {
        const p = out3(prog(t, 13.6, 1.5));
        const x = mix(-300, 420, p);
        scooter(ctx, x, y0 + 556 - 58 * (210 / 72) + 14, 210, COLORS.lit, '#FAFAF7', { spin: x / 30, hub: '#0A0A0A' });
      }
      const s = { x: X, y: 210, size: 88, lh: 1.04, color: COLORS.ink };
      lines(ctx, t, ['We open one', 'group buy, with', 'a closing date.'], { ...s, from: 9.0, to: 11.0 });
      lines(ctx, t, ['Flats join with', 'one tap. The price', 'drops for all.'], { ...s, from: 11.2, to: 13.3 });
      lines(ctx, t, ['One vendor comes.', 'Each flat pays', 'after its own job.'], { ...s, from: 13.5, to: 15.9 });
    }

    const up = inOut(prog(t, 16.0, 0.55));
    if (up > 0) {
      ctx.fillStyle = COLORS.lit;
      ctx.fillRect(0, H * (1 - up), W, H);
      brand(ctx, X, 72, 60, details.brand, ['#171717', COLORS.lit, '#171717'], prog(t, 16.35, 0.3));
      const where = details.city ? [`societies in`, `${details.city}.`] : ['societies.'];
      lines(ctx, t, ['We are looking', 'for our first', ...where], { x: X, y: 250, size: 128, lh: 1, color: '#171717', from: 16.4 });
      lines(ctx, t, ['On your managing committee?', 'Send us a message.'], { x: X, y: 1010, size: 64, lh: 1.16, color: '#171717', from: 17.3 });
    }
  }
  return { name: 'committee-linkedin-1080x1350', width: W, height: H, seconds: 20.5, draw, notes, cover: 3.95 };
}

const FILMS = { resident: residentFilm, committee: committeeFilm };
