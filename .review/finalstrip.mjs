/* Final channel-strip check: counts only VISIBLE dB marks (the previous script
 * counted DOM nodes, which includes display:none ones) and captures a 2x crop. */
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

for (const [w, h] of [[1600, 1000], [1280, 720]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
  await sleep(2200);
  const m = await evaluate(`(() => {
    const marks = [...document.querySelectorAll('.channel-strip .db-scale span')];
    const visible = marks.filter((s) => getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().height > 0);
    const visLabels = visible.map((s) => s.textContent.trim());
    const panel = document.querySelector('.channel-strip');
    const insp = [...document.querySelectorAll('.inspector, .inspector-body, .inspector-scroll')];
    const P = panel.getBoundingClientRect();
    const cap = document.querySelector('.channel-strip .fader-cap').getBoundingClientRect();
    const groove = document.querySelector('.channel-strip .fader-groove').getBoundingClientRect();
    return {
      visibleMarks: visible.length,
      visLabels,
      cap: Math.round(cap.width) + 'x' + Math.round(cap.height),
      capInsideGrooveX: cap.left >= groove.left - 0.5 && cap.right <= groove.right + 0.5,
      panelW: Math.round(P.width), panelH: Math.round(P.height),
      inspectorScroll: insp.map((n) => ({
        cls: n.className,
        scroll: n.scrollHeight - n.clientHeight,
        overflowY: getComputedStyle(n).overflowY,
      })),
    };
  })()`);
  console.log(`${w}x${h} ->`, JSON.stringify(m, null, 1));

  const clip = await evaluate(`(() => {
    const P = document.querySelector('.channel-strip').getBoundingClientRect();
    return { x: P.x, y: P.y, width: P.width, height: P.height };
  })()`);
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...clip, scale: 2 },
  });
  writeFileSync(`${outDir}/strip-final-${w}x${h}.png`, Buffer.from(data, 'base64'));
}
console.log('done');
ws.close();