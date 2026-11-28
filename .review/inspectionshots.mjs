/* High zoom on the Inspector sections so the send controls can be judged. */
import { writeFileSync } from 'node:fs';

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
const send = (m, p = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method: m, params: p }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2400);

const targetsList = [
  ['sends', '.send-slots', 4],
  ['inserts', '.insert-slots', 4],
  ['strip', '.strip-module-list', 4],
];

for (const [name, sel, scale] of targetsList) {
  const box = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x - 4, y: r.y - 26, width: r.width + 8, height: r.height + 32 };
  })()`);
  if (!box) { console.log(name, 'missing'); continue; }
  await sleep(350);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale } });
  writeFileSync(`${outDir}/insp-${name}-${scale}x.png`, Buffer.from(data, 'base64'));
  console.log(name, JSON.stringify(box));
}
console.log('done');
ws.close();