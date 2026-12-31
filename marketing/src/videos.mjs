/** Records both films in the installed Chrome and saves an MP4 and a cover picture for each. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function studio(chrome, { here, work }) {
  const read = (f) => fs.readFileSync(path.join(here, 'src', f), 'utf8');
  const code = [read('art.mjs').replace(/^export /gm, ''), read('scenes.js'), read('mp4.js'), read('record.js')].join('\n');
  const file = path.join(work, 'studio.html');
  fs.writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&display=block"><body><script>${code}</script></body>`,
  );
  const p = await chrome.page(pathToFileURL(file).href, { width: 800, height: 600 });
  if (p.problems.length) throw new Error(p.problems.join('\n'));
  return p;
}

export async function videos(chrome, ctx) {
  const d = JSON.stringify(ctx.details);
  await Promise.all(
    ['resident', 'committee'].map(async (kind) => {
      const p = await studio(chrome, ctx);
      const v = await p.run(`record('${kind}', ${d})`);
      const out = path.join(ctx.here, 'videos', v.name);
      fs.writeFileSync(`${out}.mp4`, Buffer.from(v.data, 'base64'));
      fs.writeFileSync(`${out}-cover.png`, Buffer.from(await p.run(`still('${kind}', ${d})`), 'base64'));
      console.log(`videos/${v.name}.mp4  ${v.seconds}s  ${(v.size / 1e6).toFixed(1)} MB  ${v.codec}  sound: ${v.sound ? 'yes' : 'no'}`);
      await p.close();
    }),
  );
}
