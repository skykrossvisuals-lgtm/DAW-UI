/* Verifies the Inspector upgrade: section overflow, axis alignment against the
 * drawn grid lines, and the bypass / empty send states. */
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
const shot = async (sel, name, scale, pad = 6) => {
  const box = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x - ${pad}, y: r.y - ${pad}, width: r.width + ${pad * 2}, height: r.height + ${pad * 2} };
  })()`);
  if (!box) { console.log('missing', sel); return; }
  await sleep(320);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale } });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(data, 'base64'));
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2400);

console.log('=== section overflow ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const v = document.querySelector('.eq-visual').getBoundingClientRect();
  const row = document.querySelector('.eq-band-row').getBoundingClientRect();
  const sends = [...document.querySelectorAll('.inspector-section-header')]
    .find((h) => h.textContent.trim() === 'SENDS').getBoundingClientRect();
  return {
    eqVisualH: Math.round(v.height),
    rowOverflowsParentBy: Math.round(row.bottom - v.bottom),
    rowOverlapsSendsHeaderBy: Math.round(row.bottom - sends.top),
    scrollH: document.querySelector('.inspector-scroll').scrollHeight,
  };
})()`), null, 1));

console.log('=== axis labels vs grid lines ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const svg = document.querySelector('.eq-graph');
  const sr = svg.getBoundingClientRect();
  const lines = [...svg.querySelectorAll('.eq-grid-line')].filter((l) => l.getAttribute('x1'));
  const labelEls = [...document.querySelectorAll('.eq-axis-labels span')];
  const rows = labelEls.map((s) => {
    const r = s.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const ratio = (cx - sr.left) / sr.width;
    const freq = 20 * Math.pow(1000, ratio);
    return { text: s.textContent, centreRatio: +ratio.toFixed(3), impliedHz: Math.round(freq) };
  });
  let minGap = Infinity;
  const rects = labelEls.map((s) => s.getBoundingClientRect());
  for (let i = 1; i < rects.length; i++) minGap = Math.min(minGap, rects[i].left - rects[i - 1].right);
  return { labels: rows, minLabelGap: Math.round(minGap) };
})()`), null, 1));

console.log('=== bypass state ===');
await evaluate(`document.querySelectorAll('.send-power')[0].click()`);
await sleep(400);
console.log(JSON.stringify(await evaluate(`(() => {
  const f = document.querySelector('.send-field');
  const cs = getComputedStyle(f);
  return {
    hasBypassClass: f.classList.contains('is-bypassed'),
    borderColor: cs.borderTopColor,
    levelVar: cs.getPropertyValue('--send-level').trim(),
    nameColor: getComputedStyle(f.querySelector('.send-name')).color,
    prepostOpacity: getComputedStyle(f.querySelector('.prepost-control')).opacity,
  };
})()`), null, 1));
await shot('.send-slots', 'insp-sends-bypassed', 4);

/* Restore, then clear the second send to see the compact empty slot. */
await evaluate(`document.querySelectorAll('.send-power')[0].click()`);
await sleep(300);
await evaluate(`document.querySelectorAll('.send-clear')[1].click()`);
await sleep(400);
console.log('=== empty slot ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.send-slot-row')];
  return rows.map((r) => ({
    rowH: Math.round(r.getBoundingClientRect().height),
    fieldH: Math.round(r.querySelector('.send-field').getBoundingClientRect().height),
    empty: r.querySelector('.send-field').classList.contains('send-empty'),
  }));
})()`), null, 1));
await shot('.send-slots', 'insp-sends-empty', 4);

/* Put it back so the app is left as it was found. */
await evaluate(`document.querySelectorAll('.send-empty-trigger')[0]?.click()`);
await sleep(300);
await evaluate(`document.querySelector('.send-menu button')?.click()`);
await sleep(400);
console.log('restored rows:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.send-field')].map((f) => f.className)`)));

await shot('.inspector-panel', 'inspector-after', 2, 0);
console.log('done');
ws.close();