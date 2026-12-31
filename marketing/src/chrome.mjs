/**
 * Drives the Chrome (or Edge) already installed on this computer, with no added package:
 * Node's own WebSocket talks to Chrome's debugging port. A throwaway profile is used, so the
 * owner's own browser windows, sign-ins and history are never touched.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PLACES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
];

export async function openChrome() {
  const exe = PLACES.find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error('Chrome or Edge was not found. Set CHROME_PATH to its location.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bulk-marketing-'));
  const child = spawn(
    exe,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start in 20 seconds')), 20000);
    child.stderr.on('data', (d) => {
      text += d;
      const m = text.match(/DevTools listening on (ws:\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, bad) => {
    ws.onopen = ok;
    ws.onerror = bad;
  });
  let id = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) w.bad(new Error(m.error.message));
      else w.ok(m.result);
    } else for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, bad) => {
      const n = ++id;
      waiting.set(n, { ok, bad });
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    });

  async function page(url, { width, height, scale = 1 }) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    const problems = [];
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    });
    await s('Page.enable');
    await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    const loaded = new Promise((ok) => {
      const l = (m) => {
        if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
          listeners.delete(l);
          ok();
        }
      };
      listeners.add(l);
    });
    await s('Page.navigate', { url });
    await loaded;
    const run = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await run('document.fonts.ready.then(() => true)');
    return {
      run,
      problems,
      png: async () => Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
      pdf: async (o) => Buffer.from((await s('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, ...o })).data, 'base64'),
      close: () => send('Target.closeTarget', { targetId }),
    };
  }

  async function close() {
    const gone = new Promise((ok) => child.once('exit', ok));
    await send('Browser.close').catch(() => {});
    await Promise.race([gone, new Promise((ok) => setTimeout(ok, 4000))]);
    if (child.exitCode === null) child.kill();
    await new Promise((ok) => setTimeout(ok, 300));
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { page, close };
}
