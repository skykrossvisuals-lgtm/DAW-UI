/* Diagnoses the ChannelStrip panel in the main workspace: measures every child
 * relative to the panel so layout defects (dead space, overlaps, gaps) show up
 * as numbers instead of opinions. */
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
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 2, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2600);

const report = await evaluate(`(() => {
  const panel = document.querySelector('.channel-strip');
  const P = panel.getBoundingClientRect();
  const sel = ['.panel-label', '.route-block', '.channel-strip-identity', '.fader-zone',
               '.db-scale', '.fader-interaction', '.fader-groove', '.fader-cap',
               '.stereo-meter', '.fader-value'];
  const rows = sel.map((s) => {
    const el = panel.querySelector(s);
    if (!el) return { sel: s, missing: true };
    const r = el.getBoundingClientRect();
    return {
      sel: s,
      x: +(r.left - P.left).toFixed(1),
      right: +(P.right - r.right).toFixed(1),
      y: +(r.top - P.top).toFixed(1),
      bottom: +(P.bottom - r.bottom).toFixed(1),
      w: +r.width.toFixed(1),
      h: +r.height.toFixed(1),
    };
  });
  return { panel: { w: +P.width.toFixed(1), h: +P.height.toFixed(1) }, rows };
})()`);

console.log('panel', JSON.stringify(report.panel));
console.log('child'.padEnd(28), 'x/right'.padEnd(16), 'y/bottom'.padEnd(16), 'w x h');
for (const r of report.rows) {
  if (r.missing) { console.log(`${r.sel.padEnd(28)} MISSING`); continue; }
  console.log(
    r.sel.padEnd(28),
    `${String(r.x).padStart(6)}/${String(r.right).padStart(6)}`.padEnd(16),
    `${String(r.y).padStart(6)}/${String(r.bottom).padStart(6)}`.padEnd(16),
    `${r.w} x ${r.h}`,
  );
}

/* Which dB marks are rendered, and do the printed labels bracket the cap slot? */
console.log('\ndb marks:', JSON.stringify(await evaluate(`(() => {
  const marks = [...document.querySelectorAll('.channel-strip .db-scale span')].map((s) => {
    const r = s.getBoundingClientRect();
    return { text: s.textContent, y: +r.top.toFixed(1) };
  });
  return marks;
})()`)));

console.log('cap + value:', JSON.stringify(await evaluate(`(() => {
  const cap = document.querySelector('.channel-strip .fader-cap').getBoundingClientRect();
  const slot = document.querySelector('.channel-strip .fader-cap-line').getBoundingClientRect();
  const value = document.querySelector('.channel-strip .fader-value').getBoundingClientRect();
  const meter = document.querySelector('.channel-strip .stereo-meter').getBoundingClientRect();
  const groove = document.querySelector('.channel-strip .fader-groove').getBoundingClientRect();
  return {
    capTop: +cap.top.toFixed(1), capCentre: +((cap.top + cap.bottom) / 2).toFixed(1),
    slotCentre: +((slot.top + slot.bottom) / 2).toFixed(1),
    valueCentre: +((value.top + value.bottom) / 2).toFixed(1),
    grooveCentreX: +((groove.left + groove.right) / 2).toFixed(1),
    meterLeftX: +meter.left.toFixed(1),
    gapGrooveToMeter: +(meter.left - groove.right).toFixed(1),
  };
})()`)));

const box = await evaluate(`(() => {
  const r = document.querySelector('.channel-strip').getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
})()`);
const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } });
writeFileSync(`${outDir}/strip-panel-2x.png`, Buffer.from(data, 'base64'));
console.log('\nwrote strip-panel-2x.png');
ws.close();
