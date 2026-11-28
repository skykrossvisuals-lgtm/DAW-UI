const t = await (await fetch("http://127.0.0.1:9222/json")).json();
const p = t.find((x) => x.type === "page");
const ws = new WebSocket(p.webSocketDebuggerUrl);
let id = 1; const pend = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const h = pend.get(m.id); if (h) { pend.delete(m.id); h(m.result); } });
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
const send = (m, p2 = {}) => new Promise((res) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p2 })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true })).result.value;
await send("Page.enable"); await send("Runtime.enable");
await send("Page.navigate", { url: "http://127.0.0.1:18583/" });
await sleep(2400);
await ev(`document.getElementById("lz-tab-key").click()`);
await sleep(900);
console.log(JSON.stringify(await ev(`(() => {
  const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }; };
  const sc = document.querySelector(".key-editor-scroll");
  const body = document.querySelector(".key-editor-body");
  return {
    lowerZone: pick(".lower-zone"),
    tabs: pick(".lower-zone-tabs"),
    editor: pick(".key-editor"),
    editorBar: pick(".editor-bar"),
    scroll: pick(".key-editor-scroll"),
    body: pick(".key-editor-body"),
    piano: pick(".piano-column"),
    status: pick(".lower-zone-status"),
    scrollUnusedBelowGrid: sc ? Math.round(sc.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom) : null,
    scrollbarWidth: sc ? sc.offsetWidth - sc.clientWidth : null,
    gridInlineWidth: document.querySelector(".note-grid")?.style.width,
  };
})()`), null, 1));
ws.close();
