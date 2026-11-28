/* Verifies the Cubase-style control model: Quantize pulls blocks onto their
 * notes, Straighten flattens the curve inside each block. */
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

const snapshot = `(() => {
  const grid = document.querySelector('.roll-grid');
  const rowStep = parseFloat(grid.style.getPropertyValue('--row-step'));
  const segs = [...document.querySelectorAll('.roll-grid .vari-segment')];
  const offsets = segs.map((s) => {
    const bottom = parseFloat(s.style.bottom);
    const rows = bottom / rowStep;
    return +(rows - Math.round(rows)).toFixed(3); // 0 => sitting exactly on a row
  });
  const onNote = offsets.filter((d) => Math.abs(d) < 0.02).length;
  const firstCurve = document.querySelector('.seg-curve polyline')?.getAttribute('points');
  const ys = firstCurve ? firstCurve.split(' ').map((p) => +p.split(',')[1]) : [];
  const spread = ys.length ? +(Math.max(...ys) - Math.min(...ys)).toFixed(1) : null;
  return { segments: segs.length, onNote, offNote: segs.length - onNote, curveSpread: spread };
})()`;

const setRange = (labelPart, value) => `(() => {
  const input = [...document.querySelectorAll('.vari-slider')]
    .find((s) => s.textContent.includes(${JSON.stringify(labelPart)}))
    .querySelector('input');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, String(${value}));
  input.dispatchEvent(new Event('input', { bubbles: true }));
})()`;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2400);
await evaluate(`document.getElementById('lz-tab-sample').click()`);
await sleep(900);

console.log('CONTROLS:', JSON.stringify(await evaluate(`(() => {
  const secs = [...document.querySelectorAll('.vari-section')].map((s) => ({
    title: s.querySelector('.vari-caption').textContent.trim(),
    controls: [...s.querySelectorAll('.vari-slider span, .vari-wide, .vari-check span, .vari-toggles button, .vari-key-row label > span')].map((n) => n.textContent.trim()),
  }));
  return secs;
})()`), null, 1));

console.log('quantize 0:', JSON.stringify(await evaluate(snapshot)));
await evaluate(setRange('Quantize', 100));
await sleep(300);
console.log('quantize 100:', JSON.stringify(await evaluate(snapshot)));

await evaluate(setRange('Quantize', 50));
await sleep(300);
console.log('quantize 50:', JSON.stringify(await evaluate(snapshot)));

await evaluate(setRange('Quantize', 0));
await sleep(200);
await evaluate(setRange('Straighten', 100));
await sleep(300);
console.log('straighten 100:', JSON.stringify(await evaluate(snapshot)));

/* Put it back to a natural setting and capture. */
await evaluate(setRange('Straighten', 0));
await evaluate(setRange('Quantize', 70));
await sleep(400);
const box = await evaluate(`(() => { const r = document.querySelector('.sample-editor').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
writeFileSync(`${outDir}/sample-simple.png`, Buffer.from(shot.data, 'base64'));
console.log('inspector overflow:', JSON.stringify(await evaluate(`(() => { const i = document.querySelector('.vari-inspector'); return { clientH: i.clientHeight, scrollH: i.scrollHeight, hidden: i.scrollHeight - i.clientHeight }; })()`)));
console.log('done');
ws.close();