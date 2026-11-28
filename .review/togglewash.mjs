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

const read = () => ev(`[...document.querySelectorAll(".prepost-control")].map(c => ({
  mode: c.querySelector(".pre-active") ? "PRE(orange active)" : "POST(blue active)",
  halves: [...c.children].map(i => getComputedStyle(i).backgroundColor),
}))`);

await ev(`document.querySelector(".send-slots").scrollIntoView({ block: "center" })`);
await sleep(400);
console.log("RESTING:", JSON.stringify(await read(), null, 1));

const crop = await ev(`(() => { const r = document.querySelector(".send-slots").getBoundingClientRect(); return { x: r.x - 3, y: r.y - 3, width: r.width + 6, height: r.height + 6 }; })()`);
let s = await send("Page.captureScreenshot", { format: "png", clip: { ...crop, scale: 6 } });
writeFileSync(".review/toggle-rest.png", Buffer.from(s.data, "base64"));

const c = await ev(`(() => { const r = document.querySelectorAll(".prepost-control")[0].getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, buttons: 0 });
await sleep(400);
console.log("HOVERING SEND 1:", JSON.stringify(await read(), null, 1));
s = await send("Page.captureScreenshot", { format: "png", clip: { ...crop, scale: 6 } });
writeFileSync(".review/toggle-hover.png", Buffer.from(s.data, "base64"));

const c2 = await ev(`(() => { const r = document.querySelectorAll(".prepost-control")[1].getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c2.x, y: c2.y, buttons: 0 });
await sleep(400);
console.log("HOVERING SEND 2:", JSON.stringify(await read(), null, 1));
ws.close();
