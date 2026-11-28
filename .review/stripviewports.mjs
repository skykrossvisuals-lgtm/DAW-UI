/* Checks the channel strip at several viewport sizes, including a short one where
 * the now-flexible fader zone has the least room. */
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

for (const [w, h] of [[1600, 1000], [1280, 800], [1280, 720], [1440, 900]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
  await sleep(2200);
  const m = await evaluate(`(() => {
    const panel = document.querySelector('.channel-strip');
    const zone = document.querySelector('.channel-strip .fader-zone');
    const value = document.querySelector('.channel-strip .fader-value');
    const cap = document.querySelector('.channel-strip .fader-cap');
    const P = panel.getBoundingClientRect(), Z = zone.getBoundingClientRect();
    const V = value.getBoundingClientRect(), C = cap.getBoundingClientRect();
    return {
      panelH: Math.round(P.height),
      zoneH: Math.round(Z.height),
      deadSpaceBelowValue: Math.round(P.bottom - V.bottom),
      valueInsidePanel: V.bottom <= P.bottom,
      capFitsZone: C.top >= Z.top - 0.5 && C.bottom <= Z.bottom + 0.5,
      capHeight: Math.round(C.height),
      scaleMarks: document.querySelectorAll('.channel-strip .db-scale span').length,
      faderMeterGap: Math.round(
        document.querySelector('.channel-strip .stereo-meter').getBoundingClientRect().left -
        document.querySelector('.channel-strip .fader-groove').getBoundingClientRect().right),
    };
  })()`);
  console.log(`${w}x${h} ->`, JSON.stringify(m));
  if (h === 720) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${outDir}/strip-short-viewport.png`, Buffer.from(data, 'base64'));
  }
}
console.log('wrote strip-short-viewport.png');
ws.close();
