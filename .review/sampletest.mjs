/* Drives the Sample Editor end to end: tab, range selection, silence, key note. */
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

console.log('tabs:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.lower-zone-tab')].map(b => b.textContent.trim())`)));
await evaluate(`document.getElementById('lz-tab-sample').click()`);
await sleep(800);
console.log('opened:', await evaluate(`document.querySelector('.sample-editor') ? 'sample-editor mounted' : 'MISSING'`));

const state = `(() => {
  const segs = [...document.querySelectorAll('.vari-segment')];
  return {
    segmentCount: segs.length,
    segmentLabels: segs.slice(0, 6).map(s => s.textContent.trim()),
    silencedMarks: document.querySelectorAll('.sample-silence').length,
    selection: document.querySelector('.sample-selection') ? Math.round(document.querySelector('.sample-selection').getBoundingClientRect().width) : null,
    chips: [...document.querySelectorAll('.editor-chip')].map(c => c.textContent.trim()),
    keyNote: document.querySelector('select[aria-label="Key note used for pitch correction"]')?.selectedOptions[0]?.textContent,
    scale: document.querySelector('select[aria-label="Scale used for pitch correction"]')?.selectedOptions[0]?.textContent,
    wavePathLength: document.querySelector('.vari-wave path')?.getAttribute('d')?.length ?? 0,
  };
})()`;

console.log('INITIAL:', JSON.stringify(await evaluate(state), null, 1));

/* Drag across the middle third of the waveform. */
const stage = await evaluate(`(() => { const r = document.querySelector('.vari-stage').getBoundingClientRect();
  return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; })()`);
const y = stage.t + Math.floor(stage.h / 2);
const x1 = stage.l + Math.floor(stage.w * 0.30);
const x2 = stage.l + Math.floor(stage.w * 0.55);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y, button: 'left', clickCount: 1 });
await sleep(120);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round((x1 + x2) / 2), y, button: 'left', buttons: 1 });
await sleep(120);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y, button: 'left', buttons: 1 });
await sleep(150);
console.log('selection chip:', await evaluate(`[...document.querySelectorAll('.vari-range-text')].map(n => n.textContent)[0]`));
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y, button: 'left', clickCount: 1 });
await sleep(350);
console.log('AFTER DRAG:', JSON.stringify(await evaluate(state), null, 1));

/* Silence it. */
const beforeWave = await evaluate(`document.querySelector('.vari-wave path').getAttribute('d')`);
await evaluate(`[...document.querySelectorAll('.vari-section')].find(s => s.textContent.includes('RANGE')).querySelectorAll('button')[0].click()`);
await sleep(400);
const afterWave = await evaluate(`document.querySelector('.vari-wave path').getAttribute('d')`);
console.log('SILENCE:', JSON.stringify({
  silences: await evaluate(`document.querySelectorAll('.sample-silence').length`),
  selectionCleared: (await evaluate(`document.querySelector('.sample-selection') ? true : false`)) === false,
  waveformChanged: beforeWave !== afterWave,
  silencedSegments: await evaluate(`document.querySelectorAll('.vari-segment.is-silenced').length`),
  selectionLabel: await evaluate(`document.querySelector('.vari-range-text').textContent`),
}, null, 1));

/* Key note change must re-label corrected pitches. */
const labelsBefore = await evaluate(`[...document.querySelectorAll('.vari-segment')].map(s => s.textContent.trim()).join(',')`);
await evaluate(`(() => { const sel = document.querySelector('select[aria-label="Key note used for pitch correction"]');
  sel.value = '0'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await sleep(300);
await evaluate(`(() => { const s = [...document.querySelectorAll('.vari-section')].find(x => x.textContent.includes('VARI AUDIO'));
  s.querySelectorAll('button')[2].click(); })()`);
await sleep(400);
const labelsAfter = await evaluate(`[...document.querySelectorAll('.vari-segment')].map(s => s.textContent.trim()).join(',')`);
console.log('KEY NOTE C (correct all):', JSON.stringify({
  keyNow: await evaluate(`document.querySelector('select[aria-label="Key note used for pitch correction"]').selectedOptions[0].textContent`),
  correctedButton: await evaluate(`[...document.querySelectorAll('.vari-section')].find(x => x.textContent.includes('VARI AUDIO')).querySelectorAll('button')[2].textContent.trim()`),
  labelsChanged: labelsBefore !== labelsAfter,
  labelsAfter: labelsAfter.split(',').slice(0, 8),
}, null, 1));

const box = await evaluate(`(() => { const r = document.querySelector('.sample-editor').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
writeFileSync(`${outDir}/sample-editor.png`, Buffer.from(shot.data, 'base64'));
console.log('done');
ws.close();