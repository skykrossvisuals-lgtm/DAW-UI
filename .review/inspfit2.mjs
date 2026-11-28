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
await ev(`document.getElementById("lz-tab-sample").click()`);
await sleep(800);
console.log(JSON.stringify(await ev(`(() => {
  const ins = document.querySelector(".vari-inspector");
  const r = ins.getBoundingClientRect();
  return {
    clientH: ins.clientHeight, scrollH: ins.scrollHeight,
    hidden: ins.scrollHeight - ins.clientHeight,
    sections: [...ins.children].map(k => ({ cls: k.className, h: Math.round(k.getBoundingClientRect().height) })),
  };
})()`), null, 1));
ws.close();
