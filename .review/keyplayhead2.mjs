/* Key Editor: consistent width audit + does the playhead render when the
 * transport is actually inside the edited region? */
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
await sleep(800);

const dims = `(() => {
  const sc = document.querySelector('.key-editor-scroll');
  const grid = document.querySelector('.note-grid');
  const piano = document.querySelector('.piano-column');
  const ed = document.querySelector('.key-editor');
  return {
    editorOffsetW: ed.offsetWidth,
    scrollOffsetW: sc.offsetWidth,
    scrollClientW: sc.clientWidth,
    gutter: sc.offsetWidth - sc.clientWidth,
    scrollW: sc.scrollWidth,
    horizontalOverflow: sc.scrollWidth - sc.clientWidth,
    verticalOverflow: sc.scrollHeight - sc.clientHeight,
    pianoW: Math.round(piano.getBoundingClientRect().width),
    gridRectW: Math.round(grid.getBoundingClientRect().width),
    gridInlineW: grid.style.width,
    gridRightEdgeGap: Math.round(sc.getBoundingClientRect().right - grid.getBoundingClientRect().right - (sc.offsetWidth - sc.clientWidth)),
    rows: document.querySelectorAll('.piano-key').length,
  };
})()`;

console.log('DIMENSIONS:', JSON.stringify(await evaluate(dims), null, 1));

/* Move the transport with a real click carrying clientX, at several positions. */
for (const frac of [0.08, 0.15, 0.22]) {
  const info = await evaluate(`(() => {
    const b = document.querySelector('.ruler-hit-target');
    const r = b.getBoundingClientRect();
    const x = r.left + r.width * ${frac};
    b.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: r.top + r.height / 2 }));
    return { clickedAt: Math.round(x) };
  })()`);
  await sleep(500);
  const res = await evaluate(`(() => {
    const ph = document.querySelector('.editor-playhead');
    const grid = document.querySelector('.note-grid');
    const g = grid.getBoundingClientRect();
    return {
      playheadRendered: Boolean(ph),
      playheadX: ph ? Math.round(ph.getBoundingClientRect().left - g.left) : null,
      gridW: Math.round(g.width),
      insideGrid: ph ? ph.getBoundingClientRect().left <= g.right + 1 : null,
      chip: document.querySelector('.editor-chip + .editor-chip + .editor-chip')?.textContent ?? null,
    };
  })()`);
  console.log(`fraction ${frac} clicked at x=${info.clickedAt} ->`, JSON.stringify(res));
  if (res.playheadRendered) {
    const box = await evaluate(`(() => { const r = document.querySelector('.key-editor').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
    const s = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
    writeFileSync(`${outDir}/keyeditor-playhead.png`, Buffer.from(s.data, 'base64'));
    console.log('captured keyeditor-playhead.png');
    break;
  }
}
ws.close();