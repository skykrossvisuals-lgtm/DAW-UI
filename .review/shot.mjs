/* Minimal CDP driver: opens the DAW, exercises the console controls through the
 * real DOM handlers, and captures screenshots at each step.
 * Usage: node shot.mjs <outDir> */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '.';
mkdirSync(outDir, { recursive: true });

const listTargets = async () => (await fetch('http://127.0.0.1:9222/json')).json();

let targets = await listTargets();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');

const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
});

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ' :: ' + expression);
  return result.result.value;
};

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const file = join(outDir, name);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`shot ${name}`);
};

/** Clicks the first button whose trimmed text matches exactly. */
const clickByText = (text, selector = 'button') => evaluate(`(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((b) => b.textContent.trim() === ${JSON.stringify(text)});
  if (!el) return 'MISSING';
  el.click();
  return 'ok';
})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:18583/' });
await sleep(2500);

/* 1. Default narrow console. */
await shot('mix-01-narrow.png');

/* 2. Wide density with no sections. */
console.log('wide ->', await clickByText('Wide'));
await sleep(400);
await shot('mix-02-wide.png');

/* 3. Turn on every section. */
for (const chip of ['EQ', 'Inserts', 'Sends', 'Modules']) {
  console.log(`${chip} ->`, await clickByText(chip));
  await sleep(250);
}
await shot('mix-03-sections.png');

/* 4. Give the console vertical room via the lower-zone resizer, then re-shoot. */
const heightBefore = await evaluate("document.querySelector('.lower-zone').getBoundingClientRect().height");
await evaluate(`(() => {
  const r = document.querySelector('.lower-zone-resizer');
  const rect = r.getBoundingClientRect();
  const opts = { bubbles: true, clientX: rect.left + 20, clientY: rect.top + 2, pointerId: 1, button: 0, buttons: 1, isPrimary: true };
  r.setPointerCapture = () => {};
  r.dispatchEvent(new PointerEvent('pointerdown', opts));
  r.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientY: rect.top - 180 }));
  r.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0 }));
  return true;
})()`);
await sleep(500);
const heightAfter = await evaluate("document.querySelector('.lower-zone').getBoundingClientRect().height");
console.log(`lower zone height ${heightBefore} -> ${heightAfter}`);
await shot('mix-04-sections-tall.png');

/* 5. Press play and let the meters run. */
console.log('play ->', await evaluate(`(() => {
  const b = document.querySelector('.bottom-transport button[aria-label], .bt-button');
  const play = [...document.querySelectorAll('button')].find((el) => (el.getAttribute('aria-label') || '').toLowerCase().includes('play'));
  if (!play) return 'MISSING';
  play.click();
  return play.getAttribute('aria-label');
})()`));
await sleep(1600);

/* Evidence: read the actual meter bar heights the loop wrote. */
const meters = await evaluate(`(() => {
  const strips = [...document.querySelectorAll('.mixer-strip[data-channel]')];
  return strips.map((s) => {
    const bar = s.querySelector('.mixer-meter-bar');
    const peak = s.querySelector('.mixer-meter-peak');
    return {
      channel: s.dataset.channel,
      bar: bar ? bar.style.height : null,
      peak: peak ? peak.style.bottom : null,
      silent: s.classList.contains('is-silent'),
    };
  });
})()`);
console.log('meters', JSON.stringify(meters));
await shot('mix-05-playing.png');

/* 6. Tab away and back: channel state must survive the unmount. */
const readVocal = "document.querySelector('.mixer-strip[data-channel=\"vocal\"] .mixer-readout:last-child').textContent";
const vocalBefore = await evaluate(readVocal);
await evaluate(`(() => {
  const strip = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-fader');
  const rect = strip.getBoundingClientRect();
  strip.setPointerCapture = () => {};
  const opts = { bubbles: true, clientX: rect.left + 8, clientY: rect.top + rect.height * 0.45, pointerId: 2, button: 0, buttons: 1, isPrimary: true };
  strip.dispatchEvent(new PointerEvent('pointerdown', opts));
  strip.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0 }));
  return 'dragged';
})()`);
await sleep(400);
const vocalAfterDrag = await evaluate(readVocal);
console.log(`vocal dB before drag=${vocalBefore} after drag=${vocalAfterDrag}`);

await clickByText('Key Editor');
await sleep(600);
await shot('mix-06-keyeditor.png');
await clickByText('MixConsole');
await sleep(700);
const vocalAfterTab = await evaluate(readVocal);
const viewSurvived = await evaluate("document.querySelector('.mixer-strip').classList.contains('is-wide')");
const sectionSurvived = await evaluate("!!document.querySelector('.mixer-section-stack')");
console.log(`after tab switch: vocal=${vocalAfterTab} (dragged to ${vocalAfterDrag}), wide=${viewSurvived}, sections=${sectionSurvived}`);
await shot('mix-07-back-to-mix.png');

/* 7. Inspector must differ per track now. */
const chainOf = (id) => evaluate(`(() => {
  const rows = document.querySelectorAll('.insert-slot-row .insert-name');
  return [...rows].map((r) => r.textContent).join(' | ');
})()`);
const vocalChain = await evaluate(`(() => {
  const strip = document.querySelector('.mixer-strip[data-channel="vocal"] .mixer-strip-label');
  strip.click();
  return 'clicked';
})()`);
await sleep(500);
const chainA = await chainOf('vocal');
await evaluate(`document.querySelector('.mixer-strip[data-channel="fx-2"] .mixer-strip-label').click()`);
await sleep(500);
const chainB = await chainOf('fx-2');
console.log('vocal inserts ->', chainA);
console.log('fx-2 inserts  ->', chainB);
console.log('per-track inspector differs ->', chainA !== chainB);
await shot('mix-08-inspector-fx2.png');

ws.close();
console.log('done');
