/* Final acceptance checks against the live app. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '.';
mkdirSync(outDir, { recursive: true });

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
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, name), Buffer.from(data, 'base64'));
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2600);

const report = {};

/* 1. Chrome must be gone. */
report.leftoverChrome = await evaluate(`['.mix-console-bar','.mix-chip','.mixer-section-stack','.mix-console-master','.mixer-strip.is-wide']
  .filter((s) => document.querySelector(s))`);
report.stripCount = await evaluate("document.querySelectorAll('.mixer-strip').length");

/* 2. Timeline allocation must be unchanged: the lower zone still defaults to 312. */
report.layout = await evaluate(`(() => {
  const zone = document.querySelector('.lower-zone').getBoundingClientRect();
  const workspace = document.querySelector('.daw-workspace').getBoundingClientRect();
  return { lowerZone: Math.round(zone.height), workspace: Math.round(workspace.height),
           timelineShareOfWorkspace: +(workspace.height / (workspace.height + zone.height) * 100).toFixed(1) };
})()`);

/* 3. Console state must survive a tab switch (the original bug). */
const readVocal = "document.querySelector('.mixer-strip[data-channel=\"vocal\"] .mixer-readout:last-child').textContent";
report.vocalBefore = await evaluate(readVocal);
await evaluate(`(() => {
  const f = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader');
  const r = f.getBoundingClientRect();
  f.setPointerCapture = () => {};
  const o = { bubbles: true, clientX: r.left + 8, clientY: r.top + r.height * 0.42, pointerId: 5, button: 0, buttons: 1, isPrimary: true };
  f.dispatchEvent(new PointerEvent('pointerdown', o));
  f.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
})()`);
await sleep(350);
report.vocalAfterDrag = await evaluate(readVocal);

const clickText = (t) => evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(t)});
  if (!b) return 'MISSING'; b.click(); return 'ok';
})()`);
report.tabKeyEditor = await clickText('Key Editor');
await sleep(600);
report.tabMix = await clickText('MixConsole');
await sleep(700);
report.vocalAfterTab = await evaluate(readVocal);

/* 4. Pan must persist too. */
await evaluate(`(() => {
  const p = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-pan');
  const r = p.getBoundingClientRect();
  p.setPointerCapture = () => {};
  const o = { bubbles: true, clientX: r.left + r.width * 0.15, clientY: r.top + 6, pointerId: 6, button: 0, buttons: 1, isPrimary: true };
  p.dispatchEvent(new PointerEvent('pointerdown', o));
  p.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
})()`);
await sleep(350);
report.vocalPanReadout = await evaluate(
  "document.querySelector('.mixer-strip[data-channel=\"vocal\"] .mixer-readout').textContent");

/* 5. Inspector must be per-track. */
const chain = () => evaluate(`[...document.querySelectorAll('.insert-slot-row .insert-name')].map((r) => r.textContent).join(' | ')`);
await evaluate("document.querySelector('.mixer-strip[data-channel=\"vocal\"] .mixer-strip-label').click()");
await sleep(400);
report.insertsVocal = await chain();
await evaluate("document.querySelector('.mixer-strip[data-channel=\"fx-2\"] .mixer-strip-label').click()");
await sleep(400);
report.insertsFx2 = await chain();
report.inspectorIsPerTrack = report.insertsVocal !== report.insertsFx2;

/* 6. Channel strip and console must agree on the selected channel's level. */
report.levelsAgree = await evaluate(`(() => {
  const console = document.querySelector('.mixer-strip[data-channel="fx-2"] .mixer-readout:last-child').textContent;
  const panel = document.querySelector('.channel-strip .fader-value').textContent;
  return { console, panel, agree: console === panel };
})()`);

await shot('verify-01-final.png');

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(700);
await shot('verify-02-1280.png');

console.log(JSON.stringify(report, null, 2));
ws.close();
