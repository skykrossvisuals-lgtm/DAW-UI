/* Focused Inspector audit: layout collisions, control duplication, and whether
 * selection actually drives the panel. */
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
await evaluate(`document.querySelectorAll('.inspector-section-header[aria-expanded="false"]').forEach((b) => b.click())`);
await sleep(400);

console.log('=== eq band row vs sections ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const row = document.querySelector('.eq-band-row');
  const eqSec = document.querySelector('.eq-visual');
  const axis = document.querySelector('.eq-axis-labels');
  const chips = [...document.querySelectorAll('.eq-band')].map((c) => {
    const r = c.getBoundingClientRect();
    return {
      text: c.textContent.trim().replace(/\\s+/g, ' '),
      left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height),
      clipped: c.scrollWidth > c.clientWidth + 1,
      border: getComputedStyle(c).borderStyle,
    };
  });
  const labels = [...document.querySelectorAll('.eq-axis-labels span')].map((s) => {
    const r = s.getBoundingClientRect();
    return { t: s.textContent, l: Math.round(r.left), r: Math.round(r.right) };
  });
  let axisOverlap = false;
  for (let i = 1; i < labels.length; i++) if (labels[i].l < labels[i - 1].r) axisOverlap = true;
  const R = row.getBoundingClientRect(), V = eqSec.getBoundingClientRect();
  return {
    eqVisualBottom: Math.round(V.bottom),
    bandRowTop: Math.round(R.top),
    bandRowBottom: Math.round(R.bottom),
    rowOutsideParentBy: Math.round(R.bottom - V.bottom),
    chips,
    axisLabels: labels,
    axisOverlap,
    axisHeight: Math.round(axis.getBoundingClientRect().height),
  };
})()`), null, 1));

console.log('=== strip module duplicate controls ===');
console.log(JSON.stringify(await evaluate(`(() => {
  const m = document.querySelector('.strip-module');
  const t = m.querySelector('.strip-toggle');
  const p = m.querySelector('.strip-power');
  const tr = t.getBoundingClientRect(), pr = p.getBoundingClientRect();
  return {
    toggleSize: Math.round(tr.width) + 'x' + Math.round(tr.height),
    powerSize: Math.round(pr.width) + 'x' + Math.round(pr.height),
    toggleAria: { label: t.getAttribute('aria-label'), pressed: t.getAttribute('aria-pressed') },
    powerAria: { label: p.getAttribute('aria-label'), pressed: p.getAttribute('aria-pressed') },
    sameAction: 'both dispatch moduleToggle',
  };
})()`), null, 1));

console.log('=== send row heights ===');
console.log(JSON.stringify(await evaluate(`(() => [...document.querySelectorAll('.send-slot-row')].map((r) => {
  const f = r.querySelector('.send-field');
  const fb = f.getBoundingClientRect();
  return {
    rowH: Math.round(r.getBoundingClientRect().height),
    fieldH: Math.round(fb.height),
    fieldBottom: Math.round(fb.bottom),
    rowBottom: Math.round(r.getBoundingClientRect().bottom),
    overflowsRow: fb.bottom > r.getBoundingClientRect().bottom + 0.5,
    name: f.textContent.trim().slice(0, 18),
  };
}))()`), null, 1));

console.log('=== track selection drives inspector? ===');
const rows = await evaluate(`(() => [...document.querySelectorAll('[class*="track"]')]
  .filter((n) => n.children.length && /Backing Vox/.test(n.textContent || '') && n.getBoundingClientRect().width > 40)
  .slice(0, 6)
  .map((n) => ({ cls: n.className, tag: n.tagName, w: Math.round(n.getBoundingClientRect().width) })))()`);
console.log('candidates:', JSON.stringify(rows));
await evaluate(`(() => {
  const el = [...document.querySelectorAll('[class*="track-row"], .track-name, [class*="track-list"] [role="option"]')]
    .find((n) => /Backing Vox/.test(n.textContent || ''));
  if (el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  return el ? el.className : 'none';
})()`);
await sleep(500);
console.log('after click:', JSON.stringify(await evaluate(`({
  inspectorName: document.querySelector('.selected-track-field span')?.textContent,
  inserts: [...document.querySelectorAll('.insert-name')].map((n) => n.textContent),
  fader: document.querySelector('.channel-strip .fader-value')?.textContent,
  eqBandFreqs: [...document.querySelectorAll('.eq-band-value')].map((n) => n.textContent),
})`), null, 1));
ws.close();