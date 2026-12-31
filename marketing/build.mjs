/**
 * Rebuilds the whole marketing kit from details.json:
 *
 *   node marketing/build.mjs            everything
 *   node marketing/build.mjs posters    only the posters
 *   node marketing/build.mjs videos     only the videos
 *
 * It uses the Chrome already on this computer and adds no package. Fonts come from Google Fonts,
 * so it needs the internet.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openChrome } from './src/chrome.mjs';
import { committeePoster, noticePoster, residentPoster } from './src/posters.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const work = path.join(here, '.work');
const what = process.argv[2] ?? 'all';
const d = JSON.parse(fs.readFileSync(path.join(here, 'details.json'), 'utf8'));
for (const dir of ['.work', 'posters', 'videos']) fs.mkdirSync(path.join(here, dir), { recursive: true });

const link = d.qrLink || d.web;
if (link && !/^https:\/\/\S+$/.test(d.qrLink || `https://${d.web.replace(/^https?:\/\//, '')}`)) throw new Error('qrLink must be a full https:// link');

async function qr() {
  if (!link) return '';
  const QRCode = createRequire(path.join(here, '../apps/web/package.json'))('qrcode');
  const target = d.qrLink || `https://${d.web.replace(/^https?:\/\//, '')}`;
  return QRCode.toString(target, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
}

async function posters(chrome) {
  const jobs = [
    ['resident-1080x1350', residentPoster(d), 1080, 1350, 1, false],
    ['committee-1080x1350', committeePoster(d), 1080, 1350, 1, false],
    ['notice-board-A4', noticePoster(d, await qr()), 1240, 1754, 2, true],
  ];
  await Promise.all(
    jobs.map(async ([name, html, width, height, scale, print]) => {
      const file = path.join(work, `${name}.html`);
      fs.writeFileSync(file, html);
      const p = await chrome.page(pathToFileURL(file).href, { width, height, scale });
      if (!(await p.run("document.fonts.check('600 40px Geist')"))) throw new Error('The Geist font did not load. Check the internet connection.');
      fs.writeFileSync(path.join(here, 'posters', `${name}.png`), await p.png());
      if (print) {
        // The poster is drawn 1240 px wide; shrink it to exactly one A4 sheet, edge to edge.
        const css = `@page{size:210mm 297mm;margin:0}html{width:210mm!important;height:296.8mm!important}body{zoom:${793.7 / width}}`;
        await p.run(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.head.append(s); return true; })()`);
        const pdf = await p.pdf();
        fs.writeFileSync(path.join(here, 'posters', `${name}.pdf`), pdf);
      }
      await p.close();
      console.log(`posters/${name}`);
    }),
  );
}

const chrome = await openChrome();
try {
  if (what === 'all' || what === 'posters') await posters(chrome);
  if (what === 'all' || what === 'videos') await (await import('./src/videos.mjs')).videos(chrome, { here, work, details: d });
} finally {
  await chrome.close();
}
