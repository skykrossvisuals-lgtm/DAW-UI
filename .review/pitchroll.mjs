/* Verifies the pitch-roll view: keyboard rows, segments on their note rows,
 * scale guides, and that VariAudio off returns the waveform view. */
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
await evaluate(`document.getElementById('lz-tab-sample').click()`);
await sleep(900);

console.log('PITCH ROLL:', JSON.stringify(await evaluate(`(() => {
  const keys = [...document.querySelectorAll('.roll-key')];
  const segs = [...document.querySelectorAll('.roll-grid .vari-segment')];
  const grid = document.querySelector('.roll-grid');
  const g = grid.getBoundingClientRect();
  return {
    keyboardRows: keys.length,
    rowHeightPx: +(g.height / keys.length).toFixed(1),
    blackKeys: keys.filter(k => k.classList.contains('is-black')).length,
    inKeyKeys: keys.filter(k => k.classList.contains('is-in-key')).length,
    octaveLabels: keys.filter(k => k.textContent.trim()).map(k => k.textContent.trim()),
    segments: segs.length,
    guides: document.querySelectorAll('.roll-guide').length,
    waveformHidden: !document.querySelector('.vari-wave'),
    // A segment labelled C5 must sit in the row whose keyboard key is C5.
    labelRowCheck: (() => {
      const seg = segs.find(s => s.textContent.trim() === 'C5');
      if (!seg) return 'no C5 segment';
      const sr = seg.getBoundingClientRect();
      const hit = keys.find(k => {
        const kr = k.getBoundingClientRect();
        return Math.abs((kr.top + kr.bottom) / 2 - (sr.top + sr.bottom) / 2) < kr.height / 2;
      });
      return hit ? (hit.textContent.trim() || (hit.classList.contains('is-black') ? 'black-key' : 'white-key')) : 'unaligned';
    })(),
  };
})()`), null, 1));

console.log('INSPECTOR SECTIONS:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.vari-section .vari-caption')].map(n => n.textContent.trim())`)));
console.log('SCALE ASSISTANT CONTROLS:', JSON.stringify(await evaluate(`(() => {
  const sec = [...document.querySelectorAll('.vari-section')].find(s => s.textContent.includes('SCALE ASSISTANT'));
  return {
    selects: [...sec.querySelectorAll('select')].map(s => s.selectedOptions[0]?.textContent),
    checks: [...sec.querySelectorAll('.vari-check span')].map(s => s.textContent),
    buttons: [...sec.querySelectorAll('button')].map(b => b.textContent.trim()),
    guidesOnByDefault: sec.querySelectorAll('input[type=checkbox]')[0].checked,
  };
})()`), null, 1));

const box = await evaluate(`(() => { const r = document.querySelector('.sample-editor').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
let s = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
writeFileSync(`${outDir}/pitch-roll.png`, Buffer.from(s.data, 'base64'));

/* Guides off, then VariAudio off -> waveform view. */
await evaluate(`(() => {
  const sec = [...document.querySelectorAll('.vari-section')].find(x => x.textContent.includes('SCALE ASSISTANT'));
  sec.querySelectorAll('input[type=checkbox]')[0].click();
})()`);
await sleep(300);
console.log('guides after toggle:', await evaluate(`document.querySelectorAll('.roll-guide').length`));

await evaluate(`(() => {
  const sec = [...document.querySelectorAll('.vari-section')].find(x => x.textContent.includes('VARI AUDIO'));
  sec.querySelector('.vari-wide').click();
})()`);
await sleep(400);
console.log('VARI AUDIO OFF:', JSON.stringify(await evaluate(`({
  pitchRollGone: !document.querySelector('.pitch-roll'),
  waveformBack: Boolean(document.querySelector('.vari-wave')),
  buttonLabel: [...document.querySelectorAll('.vari-wide')].map(b => b.textContent.trim()),
})`), null, 1));
s = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 2 } });
writeFileSync(`${outDir}/waveform-view.png`, Buffer.from(s.data, 'base64'));
console.log('done');
ws.close();