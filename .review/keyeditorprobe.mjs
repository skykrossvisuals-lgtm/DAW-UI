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
await sleep(700);

console.log("GEOMETRY:", JSON.stringify(await ev(`(() => {
  const scroll = document.querySelector(".key-editor-scroll");
  const grid = document.querySelector(".note-grid");
  const piano = document.querySelector(".piano-column");
  const s = scroll.getBoundingClientRect(), g = grid.getBoundingClientRect(), pi = piano.getBoundingClientRect();
  const notes = [...document.querySelectorAll(".key-note")].map(n => n.getBoundingClientRect());
  return {
    editorWidth: Math.round(s.width),
    pianoWidth: Math.round(pi.width),
    gridWidth: Math.round(g.width),
    deadSpaceToTheRight: Math.round(s.right - g.right),
    deadSpacePct: Math.round(((s.right - g.right) / s.width) * 100),
    noteWidths: [...new Set(notes.map(n => Math.round(n.width)))].sort((a,b)=>a-b),
    narrowestNote: Math.round(Math.min(...notes.map(n => n.width))),
    scrollContentH: scroll.scrollHeight, scrollClientH: scroll.clientHeight,
    verticalOverflow: scroll.scrollHeight - scroll.clientHeight,
  };
})()`), null, 1));

console.log("BAR LAYOUT:", JSON.stringify(await ev(`(() => {
  const bar = document.querySelector(".editor-bar");
  const kids = [...bar.children].map(k => { const r = k.getBoundingClientRect(); return { text: k.textContent.trim().slice(0,26), l: Math.round(r.left), r: Math.round(r.right) }; });
  let biggestGap = 0, where = "";
  for (let i = 1; i < kids.length; i++) { const gap = kids[i].l - kids[i-1].r; if (gap > biggestGap) { biggestGap = gap; where = kids[i-1].text + " -> " + kids[i].text; } }
  return { kids, biggestGap, where };
})()`), null, 1));

console.log("TOOLBAR CLUSTER:", JSON.stringify(await ev(`(() => {
  const bar = document.querySelector(".editor-bar");
  const r = bar.getBoundingClientRect();
  return { height: Math.round(r.height), style: getComputedStyle(bar).justifyContent, gap: getComputedStyle(bar).gap, display: getComputedStyle(bar).display };
})()`), null, 1));
ws.close();
