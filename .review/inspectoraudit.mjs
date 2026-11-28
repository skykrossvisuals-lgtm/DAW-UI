/* Inspector audit: measures the panel, then expands every section to see what
 * actually fits, and checks the interactive surface for real problems. */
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

/* Default state: what a user sees without touching anything. */
console.log('--- default state ---');
console.log(JSON.stringify(await evaluate(`(() => {
  const sc = document.querySelector('.inspector-scroll');
  const sections = [...document.querySelectorAll('.inspector-section-header')].map((h) => {
    const r = h.getBoundingClientRect();
    const sr = sc.getBoundingClientRect();
    return {
      title: h.textContent.trim(),
      expanded: h.getAttribute('aria-expanded'),
      top: Math.round(r.top - sr.top),
      fullyVisible: r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5,
    };
  });
  return {
    panelW: Math.round(document.querySelector('.inspector-panel').getBoundingClientRect().width),
    scrollH: sc.scrollHeight,
    clientH: sc.clientHeight,
    hiddenPx: sc.scrollHeight - sc.clientHeight,
    scrollbarReserved: sc.offsetWidth - sc.clientWidth,
    sections,
  };
})()`), null, 1));

/* Expand everything, then look at the resulting content. */
await evaluate(`(() => {
  document.querySelectorAll('.inspector-section-header[aria-expanded="false"]').forEach((b) => b.click());
})()`);
await sleep(500);

console.log('--- all sections expanded ---');
console.log(JSON.stringify(await evaluate(`(() => {
  const sc = document.querySelector('.inspector-scroll');
  const mod = document.querySelector('.strip-module');
  const rows = [...document.querySelectorAll('.strip-module')].map((m) => ({
    name: m.querySelector('.strip-module-name')?.textContent,
    buttons: [...m.querySelectorAll('button')].length,
    buttonLabels: [...m.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')),
    scrollW: m.scrollWidth, clientW: m.clientWidth,
  }));
  const knob = document.querySelector('.parameter-knob');
  const knobs = [...document.querySelectorAll('.parameter-knob')];
  const ids = [...document.querySelectorAll('[id]')].map((n) => n.id);
  const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  return {
    scrollH: sc.scrollHeight,
    clientH: sc.clientHeight,
    canScroll: sc.scrollHeight > sc.clientHeight,
    overflowX: sc.scrollWidth - sc.clientWidth,
    stripRows: rows,
    knobCount: knobs.length,
    knobRole: knob?.getAttribute('role'),
    knobTag: knob?.tagName,
    knobAria: {
      valuemin: knob?.getAttribute('aria-valuemin'),
      valuenow: knob?.getAttribute('aria-valuenow'),
      valuetext: knob?.getAttribute('aria-valuetext'),
      label: knob?.getAttribute('aria-label'),
    },
    eqGraphRole: document.querySelector('.eq-graph')?.getAttribute('role'),
    eqBandCount: document.querySelectorAll('.eq-band-row .eq-band').length,
    eqNodeCount: document.querySelectorAll('.eq-node-group').length,
    sendRows: document.querySelectorAll('.send-slot-row').length,
    insertRows: document.querySelectorAll('.insert-slot-row').length,
    duplicateIds: dupIds,
    emptyInsertButtons: [...document.querySelectorAll('.insert-field.is-empty')].length,
    emptySends: [...document.querySelectorAll('.send-field.send-empty')].length,
  };
})()`), null, 1));

/* Does the console/arrange selection drive the Inspector? Switch track and check. */
console.log('--- selection follows ---');
const before = await evaluate(`document.querySelector('.selected-track-field span').textContent`);
await evaluate(`(() => {
  const row = [...document.querySelectorAll('.track-row, .track-item, .track-list *')]
    .find((n) => n.textContent?.trim() === 'Backing Vox');
  row?.click();
})()`);
await sleep(400);
const after = await evaluate(`({
  header: document.querySelector('.selected-track-field span').textContent,
  typeTag: document.querySelector('.track-type-tag')?.textContent,
  faderValue: document.querySelector('.channel-strip .fader-value')?.textContent,
})`);
console.log('before:', before, '| after:', JSON.stringify(after));

/* Capture the full panel twice: top of the scroll, and bottom. */
const box = await evaluate(`(() => {
  const p = document.querySelector('.inspector-panel').getBoundingClientRect();
  return { x: p.x, y: p.y, width: p.width, height: p.height };
})()`);
for (const [name, top] of [['top', 0], ['bottom', 99999]]) {
  await evaluate(`(() => {
    const sc = document.querySelector('.inspector-scroll');
    ${top === 0 ? 'sc.scrollTop = 0;' : 'sc.scrollTop = sc.scrollHeight;'}
  })()`);
  await sleep(300);
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...box, scale: 2 },
  });
  writeFileSync(`${outDir}/inspector-${name}.png`, Buffer.from(data, 'base64'));
}
console.log('done');
ws.close();