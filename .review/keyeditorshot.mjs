/* Opens the Key Editor in the lower zone and captures + measures it. */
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

await evaluate(`document.getElementById('lz-tab-key').click()`);
await sleep(700);

console.log('=== key editor ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const ed = document.querySelector('.key-editor');
  if (!ed) return { found: false, html: document.querySelector('.lower-zone')?.className };
  const scroll = document.querySelector('.key-editor-scroll');
  const grid = document.querySelector('.note-grid');
  const keys = [...document.querySelectorAll('.piano-key')];
  const notes = [...document.querySelectorAll('.key-note')];
  const g = grid.getBoundingClientRect();
  return {
    bar: [...document.querySelectorAll('.editor-bar > *')].map((n) => n.textContent.trim()),
    rows: keys.length,
    rowHeight: keys.length ? Math.round(keys[0].getBoundingClientRect().height) : 0,
    notes: notes.length,
    noteHeights: [...new Set(notes.map((n) => Math.round(n.getBoundingClientRect().height)))],
    gridW: Math.round(g.width), gridH: Math.round(g.height),
    scrollW: scroll.clientWidth, scrollH: scroll.clientHeight,
    contentW: scroll.scrollWidth, contentH: scroll.scrollHeight,
    overflowsX: scroll.scrollWidth > scroll.clientWidth,
    overflowsY: scroll.scrollHeight > scroll.clientHeight,
    labelledKeys: keys.filter((k) => k.textContent.trim()).map((k) => k.textContent.trim()),
    blackKeys: keys.filter((k) => k.classList.contains('is-black')).length,
    whiteKeys: keys.filter((k) => !k.classList.contains('is-black')).length,
    playhead: document.querySelector('.editor-playhead') ? true : false,
  };
})()`), null, 1));

const box = await evaluate(`(() => {
  const r = document.querySelector('.lower-zone').getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`);
console.log('lower zone box:', JSON.stringify(box));
const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
writeFileSync(`${outDir}/keyeditor-2x.png`, Buffer.from(data, 'base64'));
console.log('done');
ws.close();