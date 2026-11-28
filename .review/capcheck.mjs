/* Reports the rendered cap geometry and captures the console at 4x for comparison. */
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
const evaluate = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 4, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2600);

console.log(JSON.stringify(await evaluate(`(() => {
  const cap = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader-cap');
  const groove = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader-groove');
  const fader = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader');
  const c = cap.getBoundingClientRect(), g = groove.getBoundingClientRect(), f = fader.getBoundingClientRect();
  const slot = cap.querySelector('.mixer-fader-line').getBoundingClientRect();
  return {
    cap: { w: +c.width.toFixed(1), h: +c.height.toFixed(1) },
    groove: { w: +g.width.toFixed(1), h: +g.height.toFixed(1) },
    faderTravel: +f.height.toFixed(1),
    capOverflowTop: +(c.top - f.top).toFixed(1),
    capOverflowBottom: +(f.bottom - c.bottom).toFixed(1),
    slotFromCapTop: +(slot.top - c.top).toFixed(1),
    slotHeight: +slot.height.toFixed(1),
    capBox: { x: c.left, y: c.top, width: c.width, height: c.height },
  };
})()`), null, 2));

const box = await evaluate(`(() => {
  const c = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader-block').getBoundingClientRect();
  return { x: c.left, y: c.top, width: c.width, height: c.height };
})()`);

/* Also open every fader to both extremes to prove the tall cap stays inside. */
for (const value of [1, 0]) {
  await evaluate(`(() => {
    const f = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader');
    const r = f.getBoundingClientRect();
    f.setPointerCapture = () => {};
    const o = { bubbles: true, clientX: r.left + 9, clientY: r.top + (${value} === 1 ? 0 : r.height), pointerId: 9, button: 0, buttons: 1, isPrimary: true };
    f.dispatchEvent(new PointerEvent('pointerdown', o));
    f.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  })()`);
  await sleep(300);
  const overflow = await evaluate(`(() => {
    const cap = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader-cap').getBoundingClientRect();
    const f = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader').getBoundingClientRect();
    return { above: +(f.top - cap.top).toFixed(1), below: +(cap.bottom - f.bottom).toFixed(1) };
  })()`);
  console.log(`at value ${value}: cap beyond groove top=${overflow.above}px, bottom=${overflow.below}px`);
}

const { data } = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 },
});
writeFileSync(`${outDir}/cap-ours-4x.png`, Buffer.from(data, 'base64'));
console.log('wrote cap-ours-4x.png');
ws.close();
