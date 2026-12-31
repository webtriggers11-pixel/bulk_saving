/** The three posters, as HTML pages. build.mjs turns them into pictures and one print PDF. */
import { blockSvg, markSvg, scooterSvg, scooterGrid, COLORS } from './art.mjs';

const FONT =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&display=block">';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const page = (w, h, css, body) => `<!doctype html><html lang="en"><meta charset="utf-8">${FONT}<style>
@page { size:${w}px ${h}px; margin:0; }
* { margin:0; padding:0; box-sizing:border-box; }
html, body { width:${w}px; height:${h}px; overflow:hidden; }
body { position:relative; font-family:'Geist', Arial, sans-serif; -webkit-font-smoothing:antialiased; }
svg { display:block; }
.abs { position:absolute; }
.brand { display:flex; align-items:center; gap:18px; font-weight:600; letter-spacing:-0.5px; }
${css}</style><body>${body}</body></html>`;

/** 1. For residents. 1080 x 1350, the tallest shape Instagram and LinkedIn show in full. */
export function residentPoster(d) {
  return page(
    1080,
    1350,
    `body { background:${COLORS.night}; color:#F4F4F0; }
h1 { left:72px; top:172px; width:960px; font-size:168px; line-height:0.94; letter-spacing:-8px; font-weight:600; }
.sub { left:72px; top:760px; width:400px; font-size:40px; line-height:1.3; color:#D0D0CC; }
.cta { left:72px; bottom:72px; width:400px; font-size:44px; line-height:1.16; letter-spacing:-1px; font-weight:600; color:${COLORS.lit}; }
.block { left:528px; bottom:0; }`,
    `<div class="abs brand" style="left:72px;top:72px;font-size:36px">${markSvg(56, { bg: COLORS.lit, fg: '#171717' })}<span>${esc(d.brand)}</span></div>
<h1 class="abs">Your whole<br>society,<br>one price.</h1>
<p class="abs sub">AC service, pest control, deep cleaning. The more neighbours join, the less everyone pays.</p>
<p class="abs cta">Want it in your society? Comment its name.</p>
<div class="abs block">${blockSvg(480, { label: 'An apartment block at night. The lit windows form a rupee sign.' })}</div>`,
  );
}

/** 2. For LinkedIn and committees: the forty scooters. 1080 x 1350. */
export function committeePoster(d) {
  return page(
    1080,
    1350,
    `body { background:${COLORS.paper}; color:${COLORS.ink}; }
h1 { left:72px; top:168px; width:950px; font-size:112px; line-height:0.98; letter-spacing:-5px; font-weight:600; }
.grid { left:72px; top:656px; }
.foot { left:0; bottom:0; width:1080px; height:330px; background:${COLORS.lit}; }
.foot p { left:404px; width:604px; }
.one { left:72px; bottom:64px; }`,
    `<div class="abs brand" style="left:72px;top:72px;font-size:36px">${markSvg(56)}<span>${esc(d.brand)}</span></div>
<h1 class="abs">Forty flats need<br>an AC service.<br>Why book it<br>forty times?</h1>
<div class="abs grid">${scooterGrid(936, 10, 40, '#C9C9C4', '#6E6E69', 'Forty grey scooters, one for each separate booking')}</div>
<div class="abs foot">
<div class="abs one">${scooterSvg(250, '#FFFFFF', '#171717', 'One technician’s scooter')}</div>
<p class="abs" style="top:44px;font-size:48px;line-height:1.12;letter-spacing:-1.5px;font-weight:600">Book it once, for the whole society.</p>
<p class="abs" style="top:170px;font-size:32px;line-height:1.3;color:#2B2410">We are looking for our first societies${d.city ? ` in ${esc(d.city)}` : ''}. On your managing committee? Message us.</p>
</div>`,
  );
}

/** 3. A4 for the notice board and the lift. Mostly paper white, so it prints on any printer. */
export function noticePoster(d, qrSvg) {
  const line = [d.whatsapp && `WhatsApp ${esc(d.whatsapp)}`, d.web && esc(d.web)].filter(Boolean).join('<br>');
  const contact = line || 'Your WhatsApp number<br>and web address go here';
  const jobs = ['AC service', 'Pest control', 'Deep cleaning', 'RO service', 'Painting'];
  return page(
    1240,
    1754,
    `body { background:#FFFFFF; color:${COLORS.ink}; }
h1 { left:88px; top:206px; width:1064px; font-size:148px; line-height:0.96; letter-spacing:-7px; font-weight:600; }
.sub { left:88px; top:682px; width:500px; font-size:40px; line-height:1.34; color:#333; }
.jobs { left:88px; top:990px; width:500px; font-size:40px; line-height:1.2; font-weight:600; letter-spacing:-0.8px; }
.jobs p { padding:15px 0; border-top:2px solid ${COLORS.ink}; }
.jobs p:last-child { border-bottom:2px solid ${COLORS.ink}; }
.block { left:648px; top:670px; }
.foot { left:88px; right:88px; bottom:72px; height:236px; display:flex; align-items:center; gap:44px; }
.qr { width:236px; height:236px; flex:none; }
.qr.empty { border:4px dashed #8A8A85; display:flex; align-items:center; justify-content:center; text-align:center; font-size:28px; line-height:1.25; color:#4D4D4D; }
.foot h2 { font-size:52px; line-height:1.08; letter-spacing:-1.8px; font-weight:600; }
.foot .c { margin-top:18px; font-size:34px; line-height:1.3; color:#333; }`,
    `<div class="abs brand" style="left:88px;top:84px;font-size:42px">${markSvg(66)}<span>${esc(d.brand)}</span></div>
<h1 class="abs">Your whole<br>society,<br>one price.</h1>
<p class="abs sub">Need a home service soon? So do your neighbours. When more flats book together, every flat pays less.</p>
<div class="abs jobs">${jobs.map((j) => `<p>${j}</p>`).join('')}</div>
<div class="abs block">${blockSvg(504, { label: 'An apartment block. The lit windows form a rupee sign.' })}</div>
<div class="abs foot">${qrSvg ? `<div class="qr">${qrSvg}</div>` : '<div class="qr empty">Your QR code goes here</div>'}
<div><h2>Tell us what your flat needs first.</h2><p class="c">${contact}</p></div></div>`,
  );
}
