// Shared helpers: opens the built game in a real Chrome, headless, on the real GPU.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

process.chdir(fileURLToPath(new URL('.', import.meta.url))); // screenshots always land in tests/out
mkdirSync('out', { recursive: true });
export const GAME = new URL('../dist/index.html', import.meta.url).href;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open(query = '', size = [1600, 900], o = {}) {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--autoplay-policy=no-user-gesture-required', '--mute-audio', `--window-size=${size}`, ...(o.args || [])] });
  const g = await b.newPage(), errs = [];
  await g.setViewport({ width: size[0], height: size[1] });
  g.on('console', (m) => { if (['error', 'warn'].includes(m.type())) errs.push(m.type() + ': ' + m.text().slice(0, 900)); });
  g.on('pageerror', (e) => errs.push('PAGE ' + (e.stack || e).toString().slice(0, 900)));
  if (o.pre) await g.evaluateOnNewDocument(o.pre, o.preArg);
  const t = Date.now();
  await g.goto((o.url || GAME) + query);
  await ready(g).catch(() => errs.push('LOADTIMEOUT'));
  return { b, g, errs, ms: Date.now() - t };
}
export const ready = (g) => g.waitForFunction(() => window.AETHERIA && AETHERIA.state !== 'load', { timeout: 40000, polling: 100 });
/** Waits until a world chosen on the title screen is really being played. */
export const playing = (g) => g.waitForFunction(() => AETHERIA.playing && AETHERIA.state === 'play', { timeout: 30000, polling: 50 });

/** Tiny reporter. finish() prints a summary and sets the exit code. */
export function reporter(errs = []) {
  let ok = 0, bad = 0;
  return {
    T(name, cond, extra = '') { if (cond) ok++; else bad++; console.log(cond ? 'PASS' : 'FAIL', name, extra); },
    finish() { const e = [...new Set(errs)]; if (e.length) { bad++; console.log('CONSOLE\n' + e.slice(0, 8).join('\n')); } console.log(ok, 'passed', bad, 'failed'); if (bad) process.exitCode = 1; },
  };
}
