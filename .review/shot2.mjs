/* Screenshots for the reverted + refined console, including high-resolution
 * crops so the fader cap detail is actually inspectable. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '.';
mkdirSync(outDir, { recursive: true });

const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');

const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  }
});
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name, clip) => {
  const { data } = await send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' });
  writeFileSync(join(outDir, name), Buffer.from(data, 'base64'));
  console.log(`shot ${name}`);
};
const metrics = (width, height, deviceScaleFactor) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });

await send('Page.enable');
await send('Runtime.enable');

await metrics(1600, 1000, 1);
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2600);

/* Confirm the console chrome is actually gone. */
const leftovers = await evaluate(`(() => {
  const probes = ['.mix-console-bar', '.mix-chip', '.mixer-section-stack', '.mix-console-master', '.mixer-strip.is-wide'];
  return probes.filter((s) => document.querySelector(s));
})()`);
console.log('leftover chrome elements ->', JSON.stringify(leftovers));
console.log('strips ->', await evaluate("document.querySelectorAll('.mixer-strip').length"));

await shot('final-01-stopped.png');

/* Play, let the meters settle, shoot again. */
await evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((el) => (el.getAttribute('aria-label') || '').toLowerCase().includes('play'));
  b.click();
})()`);
await sleep(1700);
const meters = await evaluate(`[...document.querySelectorAll('.mixer-strip[data-channel]')].map((s) => ({
  c: s.dataset.channel, bar: s.querySelector('.mixer-meter-bar')?.style.height ?? null
}))`);
console.log('meters', JSON.stringify(meters));
await shot('final-02-playing.png');

await metrics(1280, 800, 1);
await sleep(700);
await shot('final-03-1280.png');

/* High-resolution crops: 3x scale, so the cap detail is legible. */
await metrics(1600, 1000, 3);
await sleep(700);

const boxOf = (sel) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) };
})()`);

const stripBox = await boxOf('.mixer-strip[data-channel="vocal"]');
if (stripBox) await shot('final-04-strip-3x.png', { ...stripBox, scale: 1 });
const panelBox = await boxOf('.channel-strip');
if (panelBox) await shot('final-05-channelstrip-3x.png', { ...panelBox, scale: 1 });
const bothBox = await boxOf('.mix-console-scroll');
if (bothBox) await shot('final-06-console-row-2x.png', { ...bothBox, scale: 1 });

ws.close();
console.log('done');
