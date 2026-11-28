/* Opens the strip routing menu and captures a crop, so the popup is verified
 * rather than assumed. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '.';
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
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
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 3, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2600);

console.log('open menu ->', await evaluate(`(() => {
  const b = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-routing button');
  if (!b) return 'MISSING'; b.click(); return 'ok';
})()`));
await sleep(500);

const menu = await evaluate(`(() => {
  const m = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-menu');
  if (!m) return null;
  const r = m.getBoundingClientRect();
  const items = [...m.querySelectorAll('button')].map((b) => b.textContent.trim());
  return { items, x: r.left, y: r.top, w: r.width, h: r.height,
           clippedBottom: r.bottom > window.innerHeight, clippedTop: r.top < 0 };
})()`);
console.log('menu', JSON.stringify(menu));

/* Crop generously around the menu so we see it in context, not floating. */
const { data } = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: Math.max(0, menu.x - 90), y: Math.max(0, menu.y - 180), width: 260, height: 300, scale: 1 },
});
writeFileSync(join(outDir, 'verify-03-routing-menu.png'), Buffer.from(data, 'base64'));
console.log('shot verify-03-routing-menu.png');
ws.close();
