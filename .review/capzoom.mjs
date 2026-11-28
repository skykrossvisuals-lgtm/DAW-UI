/* Extreme zoom on both fader caps so the rendering can be judged pixel by pixel.
 * Captures a fixed-size window centred on each cap, at 8x. */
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

const shots = [
  ['strip', '.channel-strip .fader-cap', 30, 34],
  ['console', '.mixer-strip.is-selected .mixer-fader-cap', 24, 28],
];

for (const [name, sel, padX, padY] of shots) {
  const r = await evaluate(`(() => {
    const c = document.querySelector(${JSON.stringify(sel)}) ?? document.querySelector('.mixer-fader-cap');
    const b = c.getBoundingClientRect();
    const cs = getComputedStyle(c);
    return {
      x: b.x, y: b.y, w: b.width, h: b.height,
      radius: cs.borderRadius,
      bg: cs.backgroundImage.slice(0, 60),
      kids: [...c.querySelectorAll('*')].map((k) => {
        const kb = k.getBoundingClientRect(); const ks = getComputedStyle(k);
        return { cls: k.className, top: +(kb.y - b.y).toFixed(1), h: +kb.height.toFixed(1), bg: ks.backgroundImage.slice(0, 40) };
      }),
    };
  })()`);
  console.log(name, JSON.stringify(r, null, 1));
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: r.x - padX, y: r.y - padY, width: r.w + padX * 2, height: r.h + padY * 2, scale: 8 },
  });
  writeFileSync(`${outDir}/cap-zoom-${name}.png`, Buffer.from(data, 'base64'));
}
console.log('done');
ws.close();