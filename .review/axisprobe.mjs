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
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2400);
console.log(JSON.stringify(await ev(`(() => {
  const svg = document.querySelector('.eq-graph');
  const wrap = document.querySelector('.eq-axis-labels');
  const sr = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
  return {
    svgRect: { l: +sr.left.toFixed(1), w: +sr.width.toFixed(1) },
    wrapRect: { l: +wr.left.toFixed(1), w: +wr.width.toFixed(1) },
    spans: [...wrap.children].map((s) => {
      const r = s.getBoundingClientRect(); const cs = getComputedStyle(s);
      return { t: s.textContent, inlineLeft: s.style.left, cssLeft: cs.left,
        l: +r.left.toFixed(1), w: +r.width.toFixed(1), cx: +(r.left + r.width/2).toFixed(1),
        transform: cs.transform, position: cs.position };
    }),
  };
})()`), null, 1));
ws.close();
