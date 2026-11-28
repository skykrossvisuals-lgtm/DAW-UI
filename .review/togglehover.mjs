import { writeFileSync } from "node:fs";
const t = await (await fetch("http://127.0.0.1:9222/json")).json();
const p = t.find((x) => x.type === "page");
const ws = new WebSocket(p.webSocketDebuggerUrl);
let id = 1; const pend = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const h = pend.get(m.id); if (h) { pend.delete(m.id); h(m.result); } });
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
const send = (method, params = {}) => new Promise((res) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:18583/" });
await sleep(2400);

const box = await ev(`(() => {
  const el = document.querySelectorAll(".prepost-control")[0];
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
})()`);
await sleep(400);
const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
console.log("toggle at", JSON.stringify(box), "| colour-mix supported:", await ev(`CSS.supports("background", "color-mix(in srgb, #fff 45%, transparent)")`));

// no hover
let halves = await ev(`[...document.querySelectorAll(".prepost-control")[0].children].map(i => getComputedStyle(i).backgroundColor)`);
console.log("resting halves:", JSON.stringify(halves));

await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy, buttons: 0 });
await sleep(350);
halves = await ev(`[...document.querySelectorAll(".prepost-control")[0].children].map(i => getComputedStyle(i).backgroundColor)`);
console.log("hovered halves:", JSON.stringify(halves));

const box2 = await ev(`(() => { const r = document.querySelectorAll(".send-field")[0].getBoundingClientRect(); return { x: r.x - 4, y: r.y - 6, width: r.width + 8, height: r.height + 12 }; })()`);
const s = await send("Page.captureScreenshot", { format: "png", clip: { ...box2, scale: 6 } });
writeFileSync(".review/toggle-hover.png", Buffer.from(s.data, "base64"));

// and the other send (post active) to prove the other half tints
const b2 = await ev(`(() => { const el = document.querySelectorAll(".prepost-control")[1]; const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: b2.x, y: b2.y, buttons: 0 });
await sleep(350);
console.log("send2 hovered halves:", JSON.stringify(await ev(`[...document.querySelectorAll(".prepost-control")[1].children].map(i => getComputedStyle(i).backgroundColor)`)));
ws.close();
