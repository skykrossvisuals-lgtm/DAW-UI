'use strict';

/* ---------- Icons ---------- */
const I = {
  menu: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  plus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>',
  up: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  chat: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z"/></svg>',
  sun: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>',
  copy: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M20 6L9 17l-5-5"/></svg>',
  edit: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.4a2 2 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>',
  refresh: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 15a9 9 0 0 0 14.9 3.4M20.5 9A9 9 0 0 0 5.6 5.6"/></svg>'
};

/* ---------- Utilities ---------- */
const $ = (sel) => document.querySelector(sel);
const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
const A = String.fromCharCode(38), L = String.fromCharCode(60), G = String.fromCharCode(62), Q = String.fromCharCode(34);
const esc = (s) => s
  .replace(/&/g, A + 'amp;')
  .replace(/</g, L + 'lt;')
  .replace(/>/g, G + 'gt;')
  .replace(/"/g, Q + 'quot;');
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Render a tiny subset of markdown to HTML: code fences, inline code, lists, bold, paragraphs. */
function renderMarkdown(text) {
  const blocks = text.split(/```/);
  let html = '';
  blocks.forEach((block, i) => {
    if (i % 2 === 1) {
      const nl = block.indexOf('\n');
      let code = nl === -1 ? block : block.slice(nl + 1);
      const lang = nl === -1 ? 'code' : block.slice(0, nl).trim() || 'code';
      html += `<pre><div class="pre-head"><span class="pre-lang">${esc(lang)}</span><button class="pre-copy" data-copy="${esc(encodeURIComponent(code))}">Copy</button></div><code>${esc(code)}</code></pre>`;
    } else {
      html += renderInline(block);
    }
  });
  return html;
}

function renderInline(text) {
  const paras = text.split(/\n{2,}/);
  return paras
    .map((p) => {
      const lines = p.split('\n');
      if (lines.every((l) => /^\s*[*-]\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(l.replace(/^\s*[*-]\s+/, ''))}</li>`).join('');
        return `<ul>${items}</ul>`;
      }
      if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\.\s+/, ''))}</li>`).join('');
        return `<ol>${items}</ol>`;
      }
      return `<p>${inline(p)}</p>`;
    })
    .join('');
}

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function timeAgo(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} day${d > 1 ? 's' : ''} ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* ---------- State ---------- */
const KEY = 'chatgpt-clone-v1';

function seed() {
  const now = Date.now();
  return {
    theme: 'dark',
    conversations: [
      {
        id: uid(),
        title: 'Explain CSS grid areas',
        updatedAt: now - 3600e3,
        messages: [
          { id: uid(), role: 'user', text: 'How do CSS grid-template-areas work?' },
          {
            id: uid(),
            role: 'assistant',
            text: [
              '`grid-template-areas` maps areas on your grid to a named layout.',
              '',
              '```css',
              '.layout {',
              '  display: grid;',
              '  grid-template-columns: 200px 1fr;',
              '  grid-template-rows: auto 1fr auto;',
              '  grid-template-areas:',
              '    "header header"',
              '    "nav    main"',
              '    "footer footer";',
              '}',
              '```',
              '',
              'The rules:',
              '',
              '- Every cell must be filled - no gaps, no holes.',
              '- Rectangular areas only - no L-shapes.',
              '- `.` marks an empty cell.',
              '',
              'Then place each element with `grid-area: name`.'
            ].join('\n')
          }
        ]
      },
      {
        id: uid(),
        title: 'Trip packing checklist',
        updatedAt: now - 86400e3,
        messages: [
          { id: uid(), role: 'user', text: 'Make me a 5-day trip packing list.' },
          { id: uid(), role: 'assistant', text: 'Clothes\n- 5 underwear, 5 socks\n- 3 shirts\n- 2 pants\n\nToiletries\n- Toothbrush, toothpaste\n- Deodorant\n- Sunscreen\n\nElectronics\n- Phone + charger\n- Power bank\n\nDocuments\n- ID, cards, tickets' }
        ]
      },
      {
        id: uid(),
        title: 'Fix a null bug in JavaScript',
        updatedAt: now - 3 * 86400e3,
        messages: [
          { id: uid(), role: 'user', text: 'Why do I get "Cannot read properties of null"?' },
          { id: uid(), role: 'assistant', text: 'It means you touched a property on `null`. Common fixes:\n\n1. Guard it: `if (node) node.textContent = "x"`\n2. Optional chaining: `node?.textContent`\n3. Check the selector returns something:\n\n```js\nconst node = document.querySelector("#missing");\nconsole.log(node); // null\n\n// before:\nnode.textContent = "hi"; // throws\n\n// after:\nnode?.textContent = "hi"; // safe, no-op\n```\n\nMost often the element is queried before the DOM exists - move the script to the end of body, or wrap in `DOMContentLoaded`.' }
        ]
      }
    ],
    activeId: null,
    sidebarOpen: false
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return seed();
    const data = JSON.parse(raw);
    if (!data.conversations || !data.conversations.length) return seed();
    return data;
  } catch {
    return seed();
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* file:// or private mode */ }
}

const state = load();
if (!state.activeId) state.activeId = state.conversations[0]?.id ?? null;

const activeConvo = () => state.conversations.find((c) => c.id === state.activeId) || null;

function touch(c) {
  c.updatedAt = Date.now();
  const idx = state.conversations.indexOf(c);
  if (idx > 0) {
    state.conversations.splice(idx, 1);
    state.conversations.unshift(c);
  }
}

/* ---------- Mock model ---------- */
function mockReply(userText) {
  const t = userText.toLowerCase();
  if (t.includes('hello') || t.includes('hi') || t.includes('hey')) {
    return 'Hello. Ask me about code, design, or anything else. This demo replies locally - no network involved.';
  }
  if (t.includes('who') || t.includes('what are you')) {
    return 'I am a UI demo. I am not a real model - I generate canned replies so you can exercise the interface.';
  }
  if (t.includes('code') || t.includes('function') || t.includes('javascript') || t.includes('react')) {
    return [
      `Here is a small example in JavaScript:`,
      '',
      '```javascript',
      'export function debounce(fn, ms = 200) {',
      '  let t;',
      '  return (...args) => {',
      '    clearTimeout(t);',
      '    t = setTimeout(() => fn(...args), ms);',
      '  };',
      '}',
      '```',
      '',
      'Notes:',
      '',
      '- It cancels the pending call on each new invocation.',
      '- Returns a function with the same arguments.',
      '- **Cancels** on every call, fires once when calls stop.'
    ].join('\n');
  }
  if (t.includes('design') || t.includes('ui') || t.includes('css')) {
    return 'For interface work I follow a token-first flow:\n\n1. Define semantic tokens (bg, fg, line, accent).\n2. Build the primitive states (hover, active, focus-visible, disabled).\n3. Only then lay out sections.\n\nThat way a dark theme is a variable swap, not a second stylesheet.';
  }
  if (t.includes('?')) {
    return [
      'Good question. A short answer:',
      '',
      '- It depends on your constraints - memory, latency, or simplicity.',
      '- The safe default is the simplest thing that works.',
      '- Measure before you optimize; a guess costs more than a profiler run.',
      '',
      'Want a deeper answer on a specific constraint?'
    ].join('\n');
  }
  return `You wrote: ${userText.trim()}\n\nThis is a canned demo reply. It renders markdown, code fences, lists, and bold text, so you can see how real assistant output will look when you wire this shell to a model API.`;
}

/* ---------- Rendering ---------- */
const SIDEBAR = $('#sidebar'),
  TOPBAR = $('#topbar'),
  TRANSCRIPT = $('#transcript'),
  COMPOSER = $('#composer'),
  OVERLAY = $('#overlay');

let streamingTimer = null;
let copiedId = null;

function render() {
  document.documentElement.dataset.theme = state.theme;
  renderSidebar();
  renderTopbar();
  renderTranscript();
  if (!streamingTimer) renderComposer();
}

function renderSidebar() {
  SIDEBAR.dataset.open = String(state.sidebarOpen);
  OVERLAY.hidden = !state.sidebarOpen;

  const convos = state.conversations.map((c) => `
    <li class="convo-item" role="button" tabindex="0" data-convo="${c.id}" aria-current="${c.id === state.activeId}" aria-label="Conversation: ${esc(c.title)}">
      <span class="convo-title">${esc(c.title)}</span>
    </li>`).join('');

  SIDEBAR.innerHTML = `
    <div class="sidebar-brand">
      <span class="sidebar-brand-name"><span class="avatar-bot">C</span> Chat</span>
      <button class="btn-icon" id="close-sidebar" aria-label="Close sidebar">${I.menu}</button>
    </div>
    <button class="btn" data-action="new">${I.plus} New chat</button>
    <div class="nav-group">Conversations</div>
    <ul class="convo-list">${convos || '<li class="nav-group">No conversations yet</li>'}</ul>
    <button class="btn" data-action="theme">${state.theme === 'dark' ? I.sun : I.moon} ${state.theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>`;
}

function renderTopbar() {
  const c = activeConvo();
  TOPBAR.innerHTML = `
    <button class="btn-icon menu-toggle" data-action="menu" aria-label="Open sidebar">${I.menu}</button>
    <h1 class="topbar-title">${c ? esc(c.title) : 'New chat'} <span class="topbar-model">Demo model v1</span></h1>
    ${c && c.messages.length ? `<button class="btn-icon" data-action="new" aria-label="New chat">${I.plus}</button>` : ''}`;
}

function renderTranscript() {
  const c = activeConvo();
  if (!c || !c.messages.length) {
    TRANSCRIPT.innerHTML = `
      <div class="empty">
        <div class="empty-glyph">C</div>
        <p class="empty-title">${c ? 'No messages yet' : 'Start a new conversation'}</p>
        <p class="empty-sub">${c ? 'Write the first message below.' : 'Pick a conversation on the left, or start a new chat.'}</p>
      </div>`;
    return;
  }

  const thread = el('div', 'thread');
  c.messages.forEach((m) => {
    const row = el('div', `msg msg-${m.role}`);
    const avatar = el('div', m.role === 'user' ? 'avatar-you' : 'avatar-bot');
    avatar.textContent = m.role === 'user' ? 'You' : 'C';
    const body = el('div', 'msg-body');
    if (m.role === 'user') {
      const p = el('p', 'msg-text');
      p.textContent = m.text;
      body.appendChild(p);
    } else {
      body.innerHTML = renderMarkdown(m.text);
    }
    row.append(avatar, body);
    thread.appendChild(row);
  });
  TRANSCRIPT.replaceChildren(thread);
  scrollToBottom();
}

function renderComposer() {
  COMPOSER.innerHTML = `
    <div class="composer-inner">
      <textarea id="input" rows="1" placeholder="Send a message..." aria-label="Message input"></textarea>
      <div class="composer-actions">
        <span class="composer-hint">Shift + Enter for a new line</span>
        <button class="btn-send" data-action="send" aria-label="Send message" disabled>${I.up}</button>
      </div>
    </div>`;
  const input = $('#input');
  input.addEventListener('input', () => autoResize(input));
  input.addEventListener('keydown', onInputKey);
}

function autoResize(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
  COMPOSER.querySelector('[data-action="send"]').disabled = !ta.value.trim();
}

function scrollToBottom() {
  requestAnimationFrame(() => { TRANSCRIPT.scrollTop = TRANSCRIPT.scrollHeight; });
}

/* ---------- Actions ---------- */
function onInputKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
}

function send() {
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;

  let c = activeConvo();
  if (!c) {
    c = { id: uid(), title: deriveTitle(text), updatedAt: Date.now(), messages: [] };
    state.conversations.unshift(c);
    state.activeId = c.id;
  }
  if (c.messages.length === 0) c.title = deriveTitle(text);
  c.messages.push({ id: uid(), role: 'user', text });
  touch(c);
  save();
  render();

  streamReply(c, mockReply(text));
}

function deriveTitle(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 40 ? t.slice(0, 39).trimEnd() + '…' : t;
}

function streamReply(convo, full) {
  if (streamingTimer) { clearInterval(streamingTimer); streamingTimer = null; }

  const msg = { id: uid(), role: 'assistant', text: '' };
  convo.messages.push(msg);

  const thread = TRANSCRIPT.querySelector('.thread');
  if (!thread) { render(); }
  const row = el('div', 'msg msg-bot');
  const avatar = el('div', 'avatar-bot');
  avatar.textContent = 'C';
  const body = el('div', 'msg-body');
  body.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
  row.append(avatar, body);
  const container = TRANSCRIPT.querySelector('.thread') || TRANSCRIPT;
  container.appendChild(row);
  scrollToBottom();
  renderComposer();

  let i = 0;
  const CHUNK = 3;
  streamingTimer = setInterval(() => {
    i = Math.min(i + CHUNK, full.length);
    msg.text = full.slice(0, i);
    body.innerHTML = renderMarkdown(msg.text) + '<span class="cursor"></span>';
    scrollToBottom();
    if (i >= full.length) {
      clearInterval(streamingTimer);
      streamingTimer = null;
      body.innerHTML = renderMarkdown(full);
      touch(convo);
      save();
      render();
    }
  }, 24);
}

function newChat() {
  state.activeId = null;
  state.sidebarOpen = false;
  save();
  render();
  $('#input')?.focus();
}

function selectConvo(id) {
  state.activeId = id;
  state.sidebarOpen = false;
  save();
  render();
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  save();
  render();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/* ---------- Events ---------- */
document.addEventListener('click', async (e) => {
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const a = actionEl.dataset.action;
    if (a === 'new') newChat();
    if (a === 'theme') toggleTheme();
    if (a === 'menu') { state.sidebarOpen = true; render(); }
    if (a === 'send') send();
  }
  if (e.target.closest('#close-sidebar')) { state.sidebarOpen = false; render(); }
  if (OVERLAY.hidden === false && (e.target === OVERLAY)) { state.sidebarOpen = false; render(); }

  const convoEl = e.target.closest('[data-convo]');
  if (convoEl) selectConvo(convoEl.dataset.convo);

  const preCopy = e.target.closest('.pre-copy');
  if (preCopy) {
    const text = decodeURIComponent(preCopy.dataset.copy || '');
    await copyText(text);
    preCopy.textContent = 'Copied';
    setTimeout(() => { preCopy.textContent = 'Copy'; }, 1500);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.sidebarOpen) { state.sidebarOpen = false; render(); }
  if (e.target.matches?.('[data-convo]') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    selectConvo(e.target.dataset.convo);
  }
});

/* ---------- Init ---------- */
render();
$('#input')?.focus();