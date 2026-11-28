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
await sleep(2300);
// turn send 1 off, then read the toggle colours (must stay full strength)
await ev(`document.querySelectorAll(".send-power")[0].click()`);
await sleep(400);
console.log("bypassed row:", JSON.stringify(await ev(`(() => {
  const f = document.querySelector(".send-field");
  const c = f.querySelector(".prepost-control");
  return {
    bypassed: f.classList.contains("is-bypassed"),
    toggleOpacity: getComputedStyle(c).opacity,
    halves: [...c.children].map(i => getComputedStyle(i).backgroundColor),
    nameColor: getComputedStyle(f.querySelector(".send-name")).color,
    levelVar: getComputedStyle(f).getPropertyValue("--send-level").trim(),
  };
})()`)));
ws.close();
