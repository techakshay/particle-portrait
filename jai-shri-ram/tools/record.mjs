#!/usr/bin/env node
// Renders the reel to a 1080×1920 MP4, frame by frame (no dropped frames).
//
//   1. serve the repo:   python3 -m http.server 5179
//   2. record:           node jai-shri-ram/tools/record.mjs [out.mp4] [url]
//
// Needs Google Chrome and ffmpeg. No npm packages: talks to Chrome over the
// DevTools protocol using Node's built-in fetch and WebSocket (Node 22+).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] || 'jai-shri-ram-reel.mp4';
const url = process.argv[3] || 'http://localhost:5179/jai-shri-ram/?render';
const FPS = 30, W = 540, H = 960, SCALE = 2; // 540×960 CSS px at 2× = 1080×1920
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'reel-chrome-'));
const port = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);

let targets;
for (let i = 0; i < 100 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { await sleep(100); }
}
if (!targets) throw new Error('Chrome did not start');
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (!m.id || !pending.has(m.id)) return;
  const { res, rej } = pending.get(m.id);
  pending.delete(m.id);
  m.error ? rej(new Error(m.error.message)) : res(m.result);
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
await send('Page.navigate', { url });
for (let i = 0; i < 600 && !(await evaluate('!!window.__ready').catch(() => false)); i++) await sleep(100);
if (!(await evaluate('!!window.__ready'))) throw new Error('Page never became ready (is the server running?)');

const duration = await evaluate('window.__duration');
const frames = Math.round(duration * FPS);
console.log(`Rendering ${frames} frames (${duration.toFixed(1)} s @ ${FPS} fps) → ${out}`);

const ffmpeg = spawn('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
  '-map', '0:v', '-map', '1:a', '-shortest',
  '-vf', 'scale=in_range=full:out_range=tv', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '14M', '-bufsize', '28M',
  '-pix_fmt', 'yuv420p', '-profile:v', 'high',
  '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out,
], { stdio: ['pipe', 'inherit', 'inherit'] });

for (let f = 0; f < frames; f++) {
  await evaluate(`__frame(${(f / FPS).toFixed(6)})`);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95, fromSurface: true });
  if (!ffmpeg.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise((r) => ffmpeg.stdin.once('drain', r));
  if (f % 60 === 0) process.stdout.write(`  ${f}/${frames}\n`);
}
ffmpeg.stdin.end();
await new Promise((r) => ffmpeg.on('close', r));
ws.close();
cleanup();
console.log(`Done: ${out}`);
