import { writeFileSync } from "node:fs";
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
await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:18583/" });
await sleep(2400);
await ev(`document.getElementById("lz-tab-key").click()`);
await sleep(700);

// Click the ruler at ~bar 5 (inside Lead Arp, which spans bars 2-8).
const hit = await ev(`(() => {
  const b = document.querySelector(".ruler-hit-target");
  const r = b.getBoundingClientRect();
  return { x: Math.round(r.left + r.width * 0.33), y: Math.round(r.top + r.height / 2) };
})()`);
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: hit.x, y: hit.y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: hit.x, y: hit.y, button: "left", clickCount: 1 });
await sleep(600);

console.log(JSON.stringify(await ev(`(() => {
  const ph = document.querySelector(".editor-playhead");
  const grid = document.querySelector(".note-grid");
  return {
    transportLabel: [...document.querySelectorAll(".transport-readout, .transport-position")].map(n => n.textContent)[0] ?? null,
    playheadRendered: Boolean(ph),
    playheadLeft: ph ? Math.round(ph.getBoundingClientRect().left - grid.getBoundingClientRect().left) : null,
    gridWidth: Math.round(grid.getBoundingClientRect().width),
    insideGrid: ph ? (ph.getBoundingClientRect().left >= grid.getBoundingClientRect().left && ph.getBoundingClientRect().right <= grid.getBoundingClientRect().right + 1) : null,
  };
})()`), null, 1));

const box = await ev(`(() => { const r = document.querySelector(".key-editor").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
const s = await send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 2 } });
writeFileSync(".review/keyeditor-playhead.png", Buffer.from(s.data, "base64"));
ws.close();
