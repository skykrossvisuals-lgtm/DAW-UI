const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); } });
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
const send = (m, p = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method: m, params: p })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2400);

// Does the band row overlap the SENDS header?
console.log('overlap:', JSON.stringify(await ev(`(() => {
  const row = document.querySelector('.eq-band-row').getBoundingClientRect();
  const sends = [...document.querySelectorAll('.inspector-section-header')]
    .find((h) => h.textContent.trim() === 'SENDS').getBoundingClientRect();
  return { bandRowBottom: Math.round(row.bottom), sendsHeaderTop: Math.round(sends.top),
    overlapPx: Math.round(row.bottom - sends.top),
    bandZ: getComputedStyle(document.querySelector('.eq-band-row')).zIndex,
    secZ: getComputedStyle(document.querySelector('.eq-visual')).zIndex };
})()`)));

// Open the first insert plugin window and read what it says.
await ev(`document.querySelectorAll('.insert-window')[0].click()`);
await sleep(400);
console.log('plugin window:', JSON.stringify(await ev(`(() => {
  const p = document.querySelector('.plugin-window-panel');
  return p ? { text: p.textContent.trim(), body: p.querySelector('.plugin-window-body')?.textContent.trim(),
    scrollH: p.scrollHeight, h: Math.round(p.getBoundingClientRect().height) } : null;
})()`)));

// And for an empty-slot assignment, does the menu render inside the panel?
console.log('insert count:', await ev(`document.querySelectorAll('.insert-slot-row').length`));
ws.close();
