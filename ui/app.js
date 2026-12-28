// Hasami's interface. Plain modules, no build step. All text from files or models goes in as text, never as HTML.

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const dialog = $('#dialog');
const sheet = $('.sheet', dialog);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity))
    if (kid !== null && kid !== undefined && kid !== false)
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

/** Replace what is inside an element. Skips null and false, which replaceChildren() would print as words. */
const fill = (el, ...kids) =>
  el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

// Icons: one stroke weight, drawn inline so nothing is fetched.
const PATHS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  stop: 'M7 7h10v10H7z',
  send: 'M12 19V5M5 12l7-7 7 7',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  range: 'M8 4H5v16h3M16 4h3v16h-3M9 12h6',
  area: 'M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4',
  always: 'M7 9a3 3 0 1 0 0 6c3 0 7-6 10-6a3 3 0 1 1 0 6c-3 0-7-6-10-6z',
  down: 'M10 14H6a2 2 0 0 1-2-2.3l1-5A2 2 0 0 1 7 5h8v9l-3 6a2 2 0 0 1-2-2zM15 5h3a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-3',
  heart: 'M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5C19 15.6 12 20 12 20z',
  tools: 'M14 6a4 4 0 0 0 5 5l-8 8a2.1 2.1 0 0 1-3-3l8-8a4 4 0 0 1-2-2zM6 18h.01',
  x: 'M6 6l12 12M18 6L6 18',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  plus: 'M12 5v14M5 12h14',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  clip: 'M20 11.5l-8.2 8.2a5 5 0 0 1-7-7L13 4.4a3.3 3.3 0 0 1 4.7 4.7l-8.3 8.2a1.7 1.7 0 0 1-2.3-2.3l7.6-7.6',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4',
  star: 'M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z',
  palette:
    'M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-.5-1.5-.5-2.5S14.5 15 16 15h2a3 3 0 0 0 3-3c0-5-4-9-9-9zM7.5 12h.01M9.5 8h.01M14.5 7.5h.01',
  help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  chev: 'M7 10l5 5 5-5',
  spark:
    'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  right: 'M10 7l5 5-5 5',
  gauge: 'M5 17a8 8 0 1 1 14 0M12 13l3.5-3.5',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15 9h.01',
};
function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}
const ib = (name, label, props = {}) =>
  h('button', { class: 'ib', type: 'button', title: label, 'aria-label': label, ...props }, icon(name));

// A small, safe markdown reader: headings, lists, tables, bold and code. Everything is created as text nodes.
function inline(text) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(h('strong', {}, t.slice(2, -2)));
    else if (t.startsWith('`')) out.push(h('code', {}, t.slice(1, -1)));
    else out.push(t.slice(1, t.indexOf('](')));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function md(text) {
  const root = h('div', { class: 'md' });
  let list = null;
  let table = null;
  let para = [];
  let code = null;
  const flush = () => {
    if (para.length) root.append(h('p', {}, inline(para.join(' '))));
    para = [];
    list = null;
    table = null;
  };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^<\/?(details|summary)/.test(line.trim())) continue;
    if (line.trim().startsWith('```')) {
      if (code) {
        root.append(h('pre', {}, code.join('\n')));
        code = null;
      } else {
        flush();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(raw);
      continue;
    }
    const head = line.match(/^(#{1,4})\s+(.*)$/);
    const item = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (!line.trim()) flush();
    else if (head) {
      flush();
      root.append(h(head[1].length <= 1 ? 'h3' : head[1].length === 2 ? 'h4' : 'h5', {}, inline(head[2])));
    } else if (/^\s*\|/.test(line)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;
      const cells = line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim());
      if (!table) {
        if (para.length) flush();
        table = h('table');
        root.append(table);
        table.append(
          h(
            'tr',
            {},
            cells.map((c) => h('th', {}, inline(c)))
          )
        );
      } else
        table.append(
          h(
            'tr',
            {},
            cells.map((c) => h('td', {}, inline(c)))
          )
        );
    } else if (item) {
      if (!list) {
        if (para.length) flush();
        list = h(/^\s*\d+\./.test(line) ? 'ol' : 'ul');
        root.append(list);
      }
      list.append(h('li', {}, inline(item[1])));
    } else if (line.startsWith('>')) {
      flush();
      root.append(h('blockquote', {}, inline(line.replace(/^>\s?/, ''))));
    } else {
      if (list || table) {
        list = null;
        table = null;
      }
      para.push(line.trim());
    }
  }
  flush();
  return root;
}

async function api(path, { method = 'GET', body, raw } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'x-hasami': '1', ...(body && !raw ? { 'content-type': 'application/json' } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

let toastTimer;
function toast(text, bad = false) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'toast' + (bad ? ' bad' : '');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), bad ? 7000 : 3200);
}
const fail = (err) => toast(err.message || String(err), true);
const fmt = (s) => {
  s = Math.max(0, Number(s) || 0);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};
const size = (b) =>
  b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(0) + ' MB' : Math.ceil(b / 1e3) + ' KB';
const about = (sec) =>
  sec < 50 ? 'under a minute' : sec < 100 ? 'about a minute' : `about ${Math.round(sec / 60)} minutes`;

const state = {
  app: null,
  project: null,
  versionId: null,
  tab: 'editor',
  pinned: true,
  scope: 'video',
  range: null,
  region: null,
  marking: null,
  drawing: false,
  events: [],
  running: false,
  stream: null,
  eta: null,
  started: 0,
  focusNote: null,
};

// ---------- dialogs ----------

function openDialog(...content) {
  sheet.className = 'sheet';
  sheet.replaceChildren(...content.filter(Boolean));
  dialog.hidden = false;
  sheet.scrollTop = 0;
  (sheet.querySelector('[autofocus]') || sheet.querySelector('input, textarea, button'))?.focus();
}
function closeDialog() {
  dialog.hidden = true;
  sheet.replaceChildren();
}
dialog.addEventListener('mousedown', (e) => e.target === dialog && closeDialog());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !dialog.hidden && closeDialog());

// ---------- which AI answers: three small menus in every chat bar (AI, model, effort) ----------

const modelLists = {};
const shortName = (p) => p.name.replace(/ \(.*\)$/, '').replace(/ CLI$/, '');
const activeAi = () => state.app?.providers.find((x) => x.id === state.app.active) || null;
const modelsOf = (p) => modelLists[p.id] || [];
function levelsOf(p) {
  const m = modelsOf(p).find((x) => x.id === p.model);
  return m?.efforts?.length ? m.efforts : m?.joined ? [] : p.efforts || [];
}
function aiLabel() {
  const p = activeAi();
  if (!p) return 'Connect an AI';
  const m = p.model && (modelsOf(p).find((x) => x.id === p.model)?.label || p.model);
  return [shortName(p), m, p.effort].filter(Boolean).join(' · ');
}
async function loadModels(p) {
  if (!p || modelLists[p.id]) return;
  try {
    modelLists[p.id] = (await api('/provider/models?id=' + encodeURIComponent(p.id))).models || [];
  } catch {
    modelLists[p.id] = [];
  }
  repaintAi();
}

// Menus like a chat app's: one list, opening upward when there is room. An item with "sub" opens a
// second list beside it on hover or click (models of another AI, effort levels, styles).
const EFFORT_NAMES = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
  ultra: 'Ultra',
};
function closeMenu() {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  document.querySelectorAll('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest?.('.menu, [data-menu]')) closeMenu();
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu());

function buildMenu(items, level) {
  const menu = h('div', { class: 'menu', role: 'menu', 'data-level': level });
  for (const it of items) {
    if (it.divider) {
      menu.append(h('div', { class: 'md' }));
      continue;
    }
    if (it.header) {
      menu.append(h('div', { class: 'mh' }, it.header));
      continue;
    }
    const row = h(
      'button',
      {
        class: 'mi' + (it.on ? ' on' : '') + (it.sub ? ' has' : ''),
        type: 'button',
        role: 'menuitem',
        disabled: it.disabled,
      },
      it.icon ? icon(it.icon, 15) : null,
      h('span', { class: 'ml' }, it.label),
      it.note ? h('small', {}, it.note) : null,
      it.sub ? icon('right', 14) : it.on ? icon('check', 14) : null
    );
    const openSub = () => {
      document
        .querySelectorAll(`.menu[data-level="${level + 1}"], .menu[data-level="${level + 2}"]`)
        .forEach((m) => m.remove());
      menu.querySelectorAll('.mi.open').forEach((m) => m.classList.remove('open'));
      if (!it.sub) return;
      row.classList.add('open');
      const sub = buildMenu(typeof it.sub === 'function' ? it.sub() : it.sub, level + 1);
      document.body.append(sub);
      const r = row.getBoundingClientRect();
      const w = sub.offsetWidth;
      const right = r.right + 4 + w < innerWidth;
      const top = Math.max(8, Math.min(r.top - 6, innerHeight - sub.offsetHeight - 8));
      Object.assign(sub.style, { left: (right ? r.right + 4 : r.left - w - 4) + 'px', top: top + 'px' });
    };
    row.addEventListener('mouseenter', openSub);
    row.addEventListener('click', () => {
      if (it.sub) return openSub();
      closeMenu();
      it.pick?.();
    });
    menu.append(row);
  }
  return menu;
}
function popMenu(anchor, items) {
  const wasOpen = anchor.getAttribute('aria-expanded') === 'true';
  closeMenu();
  if (wasOpen) return;
  anchor.setAttribute('aria-expanded', 'true');
  const menu = buildMenu(items, 0);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const w = menu.offsetWidth;
  const up = r.top - 8 > menu.offsetHeight || r.top > innerHeight - r.bottom;
  Object.assign(menu.style, {
    left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px',
    ...(up ? { bottom: innerHeight - r.top + 6 + 'px' } : { top: r.bottom + 6 + 'px' }),
    maxHeight: Math.max(160, (up ? r.top : innerHeight - r.bottom) - 20) + 'px',
  });
}

async function setAi(body) {
  try {
    state.app = await api('/provider', { method: 'POST', body });
    repaintAi();
    loadModels(activeAi());
  } catch (err) {
    fail(err);
  }
}

// One chip says which model answers ("Opus · Medium"). Its menu holds the models, the effort and the other AIs.
function aiControls() {
  const box = h('span', { class: 'aictl' });
  paintAiControls(box);
  return box;
}
function repaintAi() {
  document.querySelectorAll('.aictl').forEach(paintAiControls);
  paintTop();
}
function aiMenu() {
  const a = state.app;
  const p = activeAi();
  // Gemini CLI and Antigravity are both Google's; personal accounts were moved to Antigravity, so show one Google choice.
  const hasAgy = a.providers.some((x) => x.id === 'antigravity' && x.available);
  const others = a.providers.filter((x) => x.available && x.id !== p.id && !(hasAgy && x.id === 'gemini'));
  const models = modelsOf(p);
  const levels = levelsOf(p);
  return [
    { header: shortName(p) },
    { label: 'Default', note: 'its own setting', on: !p.model, pick: () => setAi({ id: p.id, model: '' }) },
    ...models.map((m) => ({ label: m.label, on: m.id === p.model, pick: () => setAi({ id: p.id, model: m.id }) })),
    ...(levels.length
      ? [
          { divider: true },
          {
            label: 'Effort',
            icon: 'gauge',
            note: EFFORT_NAMES[p.effort] || 'Default',
            sub: () => [
              { label: 'Default', on: !p.effort, pick: () => setAi({ id: p.id, effort: '' }) },
              ...levels.map((lv) => ({
                label: EFFORT_NAMES[lv] || lv,
                on: lv === p.effort,
                pick: () => setAi({ id: p.id, effort: lv }),
              })),
            ],
          },
        ]
      : []),
    { divider: true },
    {
      label: 'Other AIs',
      icon: 'spark',
      sub: () => [
        ...others.map((x) => ({
          label: shortName(x),
          note: x.model
            ? modelsOf(x).find((m) => m.id === x.model)?.label ||
              x.model
                .split('-')
                .map((w) => (w === 'gpt' ? 'GPT' : w[0].toUpperCase() + w.slice(1)))
                .join(' ')
            : '',
          pick: () => setAi({ id: x.id }),
        })),
        { divider: true },
        { label: 'Connect another…', pick: connectDialog },
      ],
    },
  ];
}
function paintAiControls(box) {
  const p = activeAi();
  if (!p)
    return box.replaceChildren(
      h(
        'button',
        { class: 'aibtn', type: 'button', 'data-menu': '', onclick: connectDialog },
        icon('spark', 14),
        h('span', {}, 'Connect an AI')
      )
    );
  const m = p.model && (modelsOf(p).find((x) => x.id === p.model)?.label || p.model);
  const label = [m || shortName(p), levelsOf(p).length && p.effort ? EFFORT_NAMES[p.effort] || p.effort : '']
    .filter(Boolean)
    .join(' · ');
  const btn = h(
    'button',
    {
      class: 'aibtn',
      type: 'button',
      'data-menu': '',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      title: `${aiLabel()}. Change the AI, model or effort.`,
    },
    icon('spark', 14),
    h('span', {}, label),
    icon('chev', 13)
  );
  btn.addEventListener('click', () => popMenu(btn, aiMenu()));
  box.replaceChildren(btn);
  if (!modelLists[p.id]) loadModels(p);
}

// ---------- themes ----------
// Three looks, chosen from the top bar and remembered on this computer. Violet is the default.
const THEMES = [
  ['violet', 'Fuji', 'wisteria violet'],
  ['red', 'Momiji', 'maple red'],
  ['sakura', 'Sakura', 'cherry rose'],
];
const applyTheme = (t) => {
  document.documentElement.dataset.theme = THEMES.some(([id]) => id === t) ? t : 'violet';
};
applyTheme(localStorage.getItem('hasami-theme'));
function themeMenu(btn) {
  const cur = document.documentElement.dataset.theme;
  popMenu(btn, [
    { header: 'Theme' },
    ...THEMES.map(([id, label, note]) => ({
      label,
      note,
      on: id === cur,
      pick: () => {
        localStorage.setItem('hasami-theme', id);
        applyTheme(id);
      },
    })),
  ]);
}

// ---------- top bar ----------

function paintTop() {
  const a = state.app;
  const active = a?.providers.find((p) => p.id === a.active);
  $('#providerChip').replaceChildren(h('span', { class: 'dot ' + (active ? 'ok' : 'warn') }), aiLabel());
  const crumb = $('#crumb');
  if (state.project)
    crumb.replaceChildren(
      h('span', { class: 'sep' }, '/'),
      h('b', {}, state.project.name),
      ib('folder', 'Open the project folder', {
        onclick: () => api(`/projects/${state.project.id}/reveal`, { method: 'POST' }).catch(fail),
      })
    );
  else crumb.replaceChildren();
}
$('#providerChip').addEventListener('click', () => connectDialog());
$('#helpBtn').replaceChildren(icon('help'));
$('#helpBtn').addEventListener('click', () => docDialog('PATHS.md', 'What you can ask for'));
{
  const t = h(
    'button',
    {
      class: 'ib',
      id: 'themeBtn',
      type: 'button',
      title: 'Theme',
      'aria-label': 'Theme',
      'data-menu': '',
      'aria-expanded': 'false',
    },
    icon('palette')
  );
  t.addEventListener('click', () => themeMenu(t));
  $('#toolsBtn').before(t);
}
$('#toolsBtn').replaceChildren(icon('tools'));
$('#toolsBtn').addEventListener('click', () => toolsDialog());

async function docDialog(name, title) {
  try {
    const text = (await api('/knowledge/' + name)).replace(/^# [^\n]*\n/, '');
    openDialog(
      h('h2', {}, title),
      h('div', { class: 'doc scroll' }, md(text)),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: closeDialog }, 'Close'))
    );
    sheet.classList.add('wide');
  } catch (err) {
    fail(err);
  }
}

async function toolsDialog() {
  let caps;
  try {
    caps = await api('/capabilities');
  } catch (err) {
    return fail(err);
  }
  const groups = [...new Set(caps.map((c) => c.group))];
  const label = { ready: 'in use', found: 'installed', missing: 'not set up' };
  openDialog(
    h('h2', {}, 'Tools'),
    h(
      'p',
      { class: 'sub' },
      'What the engine runs on, and what you can add. You do not have to set these up yourself: copy the request and hand it to your AI. It checks what is installed, finds the official guide, and tells you the cost before it does anything.'
    ),
    ...groups.map((gname) =>
      h(
        'div',
        { class: 'field' },
        h('label', {}, gname),
        h(
          'div',
          { class: 'providers' },
          ...caps
            .filter((c) => c.group === gname)
            .map((c) =>
              h(
                'div',
                { class: 'tool ' + c.state },
                h('span', { class: 'dot ' + (c.state === 'ready' ? 'ok' : c.state === 'found' ? 'warn' : '') }),
                h(
                  'span',
                  {},
                  h(
                    'b',
                    {},
                    c.name,
                    c.paid ? h('span', { class: 'tagline' }, ' paid') : null,
                    c.untested ? h('span', { class: 'tagline' }, ' untested') : null
                  ),
                  h('small', {}, c.gives),
                  c.state === 'missing' && c.tip ? h('small', { class: 'tip' }, c.tip) : null
                ),
                h(
                  'span',
                  { class: 'toolside' },
                  h('span', { class: 'state' }, c.detail || label[c.state]),
                  c.state !== 'ready'
                    ? ib('copy', `Copy a request for your AI to set up ${c.name}`, {
                        onclick: async () => {
                          try {
                            const { prompt } = await api('/capabilities/' + c.id, { method: 'POST' });
                            await navigator.clipboard.writeText(prompt);
                            toast('Copied. Paste it into your AI (Claude Code, Codex, any agent).');
                          } catch (err) {
                            fail(err);
                          }
                        },
                      })
                    : null
                )
              )
            )
        )
      )
    ),
    h(
      'p',
      { class: 'sub' },
      'Your AI can add tools of its own to this list: capabilities.json in your Hasami folder, same shape as the built-in list.'
    ),
    h(
      'div',
      { class: 'row end' },
      h('button', { class: 'btn', onclick: voiceDialog }, 'Choose the voice'),
      h(
        'button',
        { class: 'btn', onclick: () => docDialog('SOURCES.md', 'Where pictures and footage can come from') },
        'How each source fits'
      ),
      h('button', { class: 'btn primary', onclick: closeDialog }, 'Done')
    )
  );
  sheet.classList.add('wide');
}

// The voice for videos made from words: pick one, add a key, or install the free local one.
async function voiceDialog() {
  let v;
  try {
    v = await api('/voice');
  } catch (err) {
    return fail(err);
  }
  let timer = null;
  const list = h('div', { class: 'providers' });
  const note = h('div', { class: 'sub', style: { margin: '14px 0 0' } });
  const post = async (body) => {
    v = await api('/voice', { method: 'POST', body });
    state.app.voice = v.current;
    paint();
    return v;
  };
  const hear = async () => {
    note.textContent = 'Saying a sentence…';
    try {
      const r = await post({ action: 'sample' });
      if (r.sampleError) return (note.textContent = r.sampleError);
      note.textContent = `That is ${v.current.label}.`;
      new Audio('/api/voice/sample.wav?t=' + Date.now()).play().catch(() => {});
    } catch (err) {
      note.textContent = err.message;
    }
  };
  const watch = () => {
    clearInterval(timer);
    timer = setInterval(async () => {
      if (dialog.hidden || !list.isConnected) return clearInterval(timer);
      v = await api('/voice').catch(() => v);
      paint();
      if (!v.install.running) {
        clearInterval(timer);
        state.app.voice = v.current;
        if (!v.install.error) hear();
        if (!state.project) renderHome();
      }
    }, 1000);
  };
  const keyForm = (o) => {
    const input = h('input', { type: 'password', placeholder: 'Paste the key', autocomplete: 'off' });
    note.replaceChildren(
      h('span', { class: 'label' }, o.name),
      h(
        'span',
        { class: 'row' },
        input,
        h(
          'button',
          {
            class: 'btn primary',
            onclick: async () => {
              if (!input.value.trim()) return;
              await post({ engine: o.id, key: input.value }).catch(fail);
              note.textContent = `${o.name} is set. Press "Hear it" to check the key works.`;
            },
          },
          'Save'
        )
      ),
      h(
        'small',
        { style: { color: 'var(--dim)' } },
        `Get it at ${o.where}. Stored on this computer only, not shown again, and sent only to that service. ${o.extra || ''}`
      )
    );
    input.focus();
  };
  const paint = () => {
    const inst = v.install;
    list.replaceChildren(
      ...v.options.map((o) => {
        const installing = o.id === 'local' && inst.running;
        return h(
          'button',
          {
            class: 'prov' + (o.ready || installing ? '' : ' off'),
            type: 'button',
            'aria-pressed': String(o.current),
            onclick: async () => {
              if (installing) return;
              if (o.id === 'local' && !o.ready) {
                note.replaceChildren(
                  h(
                    'span',
                    {},
                    'Kokoro is a free, open voice model. Installing it downloads about 350 MB into your Hasami folder (its own Python environment and the model). Nothing else on your system changes, and nothing you make is sent anywhere.'
                  ),
                  h(
                    'span',
                    { class: 'row', style: { marginTop: '10px' } },
                    h(
                      'button',
                      {
                        class: 'btn primary',
                        onclick: async () => {
                          note.textContent = '';
                          await post({ action: 'install' }).catch(fail);
                          watch();
                        },
                      },
                      'Install the voice'
                    )
                  )
                );
                return;
              }
              if (o.key && !o.ready) return keyForm(o);
              if (o.id === 'qwen' && !o.ready) {
                note.textContent =
                  'Qwen is a free, open voice model you can describe in words. It needs an NVIDIA graphics card and is set up once from the terminal: the steps are in docs/PROVIDERS.md, or ask your agent to do it.';
                return;
              }
              await post({ engine: o.id }).catch(fail);
              note.textContent = o.untested
                ? `${o.name} is wired from its documentation but the authors have not run it yet. Press "Hear it" to check.`
                : '';
            },
          },
          h('span', { class: 'dot ' + (o.ready ? 'ok' : installing ? 'warn' : '') }),
          h(
            'span',
            {},
            h('b', {}, o.name, o.quality === 'basic' ? ' (basic)' : ''),
            h(
              'small',
              {},
              installing
                ? `${inst.text}${inst.progress !== null && inst.progress < 1 ? ` ${Math.round(inst.progress * 100)}%` : ''}`
                : o.cost
            ),
            installing && inst.progress !== null
              ? h(
                  'div',
                  { class: 'bar', style: { margin: '8px 0 0' } },
                  h('b', { style: { width: `${Math.round(inst.progress * 100)}%` } })
                )
              : null
          ),
          h(
            'span',
            { class: 'state' },
            o.current
              ? 'in use'
              : installing
                ? 'installing'
                : o.ready
                  ? 'ready'
                  : o.key
                    ? 'add a key'
                    : o.id === 'local'
                      ? 'install'
                      : o.id === 'qwen'
                        ? 'how to'
                        : 'not found'
          )
        );
      })
    );
    if (inst.error) note.textContent = inst.error;
    const local = v.options.find((o) => o.id === 'local');
    pick.hidden = !(local.ready && local.current);
    if (!pick.hidden && !pick.options.length)
      pick.replaceChildren(
        ...v.voices.map((x) => h('option', { value: x.id, selected: (v.current.name || 'af_heart') === x.id }, x.label))
      );
  };
  const pick = h('select', {
    hidden: true,
    title: 'Which voice',
    onchange: async () => {
      await post({ engine: 'local', name: pick.value }).catch(fail);
      hear();
    },
  });
  paint();
  if (v.install.running) watch();
  openDialog(
    h('h2', {}, 'Voice'),
    h(
      'p',
      { class: 'sub' },
      'Who reads the script when a video is made from words. Your own recording always wins: add a file named narration to a project and it is used instead.'
    ),
    list,
    note,
    h(
      'div',
      { class: 'row end' },
      pick,
      h('button', { class: 'btn', onclick: hear }, 'Hear it'),
      h('button', { class: 'btn primary', onclick: closeDialog }, 'Done')
    )
  );
}

function connectDialog() {
  const list = h('div', { class: 'providers' });
  const note = h('div', { class: 'sub', style: { margin: '14px 0 0' } });
  const select = async (p, extra = {}) => {
    try {
      state.app = await api('/provider', { method: 'POST', body: { id: p.id, ...extra } });
      paint();
      paintTop();
      note.textContent = `Checking that ${p.name} answers…`;
      const t = await api('/provider/test', { method: 'POST', body: { id: p.id } });
      note.textContent = t.ok
        ? `${p.name} answered in ${(t.ms / 1000).toFixed(1)} s. You are set.`
        : `${p.name} did not answer: ${t.error || t.reply}`;
    } catch (err) {
      note.textContent = err.message;
    }
  };
  const form = (p, placeholder, field, secret) => {
    const input = h('input', {
      type: secret ? 'password' : 'text',
      placeholder,
      autocomplete: 'off',
      value: (!secret && p.command) || '',
    });
    note.replaceChildren(
      h('span', { class: 'label' }, p.name),
      h(
        'span',
        { class: 'row' },
        input,
        h(
          'button',
          { class: 'btn primary', onclick: () => input.value.trim() && select(p, { [field]: input.value }) },
          'Save'
        )
      ),
      h(
        'small',
        { style: { color: 'var(--dim)' } },
        secret ? 'Stored on this computer only. Not shown again, and sent only to that provider.' : p.hint
      )
    );
    input.focus();
  };
  const paint = () =>
    list.replaceChildren(
      ...state.app.providers.map((p) =>
        h(
          'button',
          {
            class: 'prov' + (p.available ? '' : ' off'),
            type: 'button',
            'aria-pressed': String(state.app.active === p.id),
            onclick: () => {
              if (p.kind === 'custom') return form(p, 'e.g. ollama run qwen3', 'command', false);
              if (p.kind === 'api' && !p.available) return form(p, 'Paste the key', 'key', true);
              if (!p.available) return (note.textContent = `${p.name}: ${p.detail}. ${p.hint}`);
              select(p);
            },
          },
          h('span', { class: 'dot ' + (p.available ? 'ok' : '') }),
          h('span', {}, h('b', {}, p.name, p.experimental ? ' (experimental)' : ''), h('small', {}, p.uses)),
          h('span', { class: 'state' }, state.app.active === p.id ? 'in use' : p.detail)
        )
      )
    );
  paint();
  openDialog(
    h('h2', {}, 'Who edits for you?'),
    h(
      'p',
      { class: 'sub' },
      'Hasami has no AI of its own. Use a subscription you already have, a model on this computer, your own command, or an API key.'
    ),
    list,
    note,
    h(
      'div',
      { class: 'row end' },
      h(
        'button',
        {
          class: 'btn',
          onclick: async () => {
            await refreshApp();
            connectDialog();
          },
        },
        'Look again'
      ),
      h('button', { class: 'btn primary', onclick: closeDialog }, 'Done')
    )
  );
}

// ---------- Sakura's branch ----------
// Drawn in code, so it stays sharp and weighs nothing: bark, five-petal blossoms in four cherry pinks,
// a few young leaves. Shown only with the Sakura theme.
function sakuraArt() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const svg = el('svg', { class: 'sakura-art', viewBox: '0 0 520 360', 'aria-hidden': 'true' });
  const pinks = ['#f3b8c4', '#e9a3b3', '#e27a8f', '#f7c9d2', '#c95f7a'];
  [
    ['M540 -10 C 470 40, 430 60, 360 70 S 250 110, 190 150', 9],
    ['M372 68 C 360 110, 380 150, 360 200', 5],
    ['M300 90 C 280 60, 250 50, 225 45', 4],
    ['M250 118 C 230 150, 205 175, 160 190', 4],
    ['M455 40 C 450 80, 470 110, 455 140', 4],
  ].forEach(([d, w]) => svg.append(el('path', { class: 'bark', d, 'stroke-width': w })));
  // A petal with the cherry's notch at its tip.
  const petal = 'M0 0 C -6 -4, -7 -13, -3 -17 L 0 -14 L 3 -17 C 7 -13, 6 -4, 0 0 Z';
  const flower = (x, y, r, c, rot) => {
    const g = el('g', { transform: `translate(${x} ${y}) rotate(${rot}) scale(${r / 17})` });
    for (let i = 0; i < 5; i++)
      g.append(el('path', { d: petal, fill: c, transform: `rotate(${i * 72})`, opacity: '.95' }));
    for (let i = 0; i < 5; i++)
      g.append(el('circle', { class: 'stamen', cx: Math.cos(i * 1.26) * 4, cy: Math.sin(i * 1.26) * 4, r: 1.1 }));
    svg.append(g);
  };
  const leaf = (x, y, s, rot, b) =>
    svg.append(
      el('path', {
        class: 'leaf' + (b ? ' b' : ''),
        d: 'M0 0 C 8 -6, 22 -6, 30 0 C 22 6, 8 6, 0 0 Z',
        transform: `translate(${x} ${y}) rotate(${rot}) scale(${s})`,
      })
    );
  leaf(372, 72, 0.9, 120, false);
  leaf(300, 92, 0.8, 200, true);
  leaf(455, 44, 0.85, 75, false);
  leaf(250, 120, 0.7, 150, true);
  [
    [360, 70, 16],
    [383, 92, 12],
    [362, 200, 13],
    [372, 160, 10],
    [228, 46, 14],
    [252, 58, 10],
    [300, 88, 12],
    [190, 150, 15],
    [210, 140, 10],
    [165, 188, 13],
    [182, 176, 9],
    [455, 140, 13],
    [462, 104, 10],
    [470, 60, 12],
    [420, 62, 11],
    [330, 80, 9],
    [270, 100, 8],
    [230, 170, 9],
  ].forEach(([x, y, r], i) => flower(x, y, r, pinks[i % pinks.length], (i * 37) % 72));
  return svg;
}

// Fuji's wisteria: a vine along the top with hanging clusters (racemes), opening pale at the top and
// deepening toward the tip, each ending in a green bud. Each cluster sways on its own. Shown only with Fuji.
function fujiArt() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const svg = el('svg', { class: 'fuji-art', viewBox: '0 0 430 330', 'aria-hidden': 'true' });
  svg.append(el('path', { class: 'vine', d: 'M440 6 C 380 18, 330 10, 280 22 S 190 30, 120 18', 'stroke-width': 5 }));
  svg.append(el('path', { class: 'vine', d: 'M330 14 C 318 30, 300 34, 292 50', 'stroke-width': 2.5 }));
  const leaf = (x, y, s, rot) =>
    svg.append(
      el('path', {
        class: 'leaf',
        d: 'M0 0 C 7 -5, 19 -5, 26 0 C 19 5, 7 5, 0 0 Z',
        transform: `translate(${x} ${y}) rotate(${rot}) scale(${s})`,
      })
    );
  leaf(360, 14, 0.9, 160);
  leaf(250, 26, 0.8, 20);
  leaf(170, 24, 0.7, 150);
  leaf(300, 40, 0.6, 100);
  const mix = (a, b, t) =>
    '#' +
    [0, 2, 4]
      .map((i) =>
        Math.round(parseInt(a.slice(i + 1, i + 3), 16) * (1 - t) + parseInt(b.slice(i + 1, i + 3), 16) * t)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  const raceme = (x, y, len, w, delay) => {
    const g = el('g', { class: 'raceme', style: `animation-delay:-${delay}s` });
    const n = Math.round(len / 8);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const r = w * (1 - t * 0.72) * 0.26 + 1;
      const spread = w * (1 - t) * 0.3 + 0.5;
      const cy = y + i * (len / n);
      // Two florets a row, wide at the top and closing to a point: the cone of a real cluster.
      for (const side of [-1, 1]) {
        const cx = x + side * spread + Math.sin(i * 1.9 + side) * 1.2;
        g.append(
          el('ellipse', {
            cx,
            cy: cy + (side > 0 ? 3 : 0),
            rx: r,
            ry: r * 0.78,
            fill: mix('#cdbdf3', '#6d4fbf', t),
            opacity: (0.9 - t * 0.25).toFixed(2),
          })
        );
      }
    }
    g.append(el('circle', { class: 'bud', cx: x, cy: y + len + 2, r: 1.8 }));
    svg.append(g);
  };
  [
    [396, 10, 150, 22, 0],
    [350, 15, 210, 26, 2],
    [300, 22, 165, 24, 4],
    [292, 50, 100, 18, 1],
    [248, 27, 140, 22, 5],
    [196, 28, 115, 20, 3],
    [150, 22, 70, 14, 6],
  ].forEach(([x, y, len, w, d]) => raceme(x, y, len, w, d));
  return svg;
}

// Red's gate: a torii in the mist with a low sun behind it. Faint on purpose; shown only with the Red theme.
function templeArt() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const svg = el('svg', { class: 'temple-art', viewBox: '0 0 300 260', 'aria-hidden': 'true' });
  svg.append(el('circle', { class: 'sun', cx: 190, cy: 92, r: 62 }));
  // Distant hills in ink, then the gate: kasagi (top beam, curved up at the ends), nuki (tie beam), two pillars.
  svg.append(
    el('path', { class: 'ink', d: 'M0 200 C 50 170, 90 160, 130 175 S 210 150, 300 168 L 300 260 L 0 260 Z' })
  );
  svg.append(el('path', { class: 'gate', d: 'M42 58 C 90 66, 210 66, 258 58 L 262 48 C 210 56, 90 56, 38 48 Z' }));
  svg.append(el('rect', { class: 'gate', x: 58, y: 70, width: 184, height: 9, rx: 1.5 }));
  svg.append(el('rect', { class: 'gate', x: 144, y: 62, width: 12, height: 17 }));
  svg.append(el('path', { class: 'gate', d: 'M84 66 L 96 66 L 101 230 L 79 230 Z' }));
  svg.append(el('path', { class: 'gate', d: 'M204 66 L 216 66 L 221 230 L 199 230 Z' }));
  svg.append(el('path', { class: 'ink', d: 'M0 226 C 70 214, 150 222, 300 212 L 300 260 L 0 260 Z' }));
  return svg;
}

// ---------- home ----------

async function refreshApp() {
  state.app = await api('/state');
  paintTop();
  // Learn the model names in the background, so the bar can say "Gemini 4 Neon" instead of its id.
  loadModels(activeAi());
}

function renderHome() {
  state.project = null;
  closeStream();
  paintTop();
  const a = state.app;
  const draft = (state.draft ||= { files: [], refs: [], style: null, text: '', link: '', likes: '' });
  const banners = [];
  if (!a.ffmpeg)
    banners.push(
      h(
        'div',
        { class: 'banner bad' },
        h(
          'span',
          {},
          h('b', {}, 'ffmpeg is missing. '),
          'It does the cutting and rendering. Windows: ',
          h('code', {}, 'winget install Gyan.FFmpeg'),
          ' · macOS: ',
          h('code', {}, 'brew install ffmpeg-full')
        ),
        h('button', { class: 'btn', onclick: () => refreshApp().then(renderHome) }, 'Look again')
      )
    );
  if (!a.active)
    banners.push(
      h(
        'div',
        { class: 'banner' },
        h(
          'span',
          {},
          h('b', {}, 'No AI connected yet. '),
          'You can still get a clean baseline cut. Connect one to cut for story, make videos from words and act on your notes.'
        ),
        h('button', { class: 'btn', onclick: connectDialog }, 'Connect')
      )
    );
  if (a.voice && a.voice.quality !== 'natural')
    banners.push(
      h(
        'div',
        { class: 'banner' },
        h(
          'span',
          {},
          h('b', {}, 'Give your videos a natural voice. '),
          `Right now a video made from words is read by the ${a.voice.label}. A free one installs in a couple of minutes and runs on this computer, or add a key for a voice service.`
        ),
        h('button', { class: 'btn', onclick: voiceDialog }, 'Voice')
      )
    );

  const words = () => !draft.files.some(isVideo);
  const chosen = () =>
    draft.style || (words() ? 'story' : a.styles.find((x) => x.origin === 'yours')?.id || 'talking-head-short');
  const ta = h('textarea', {
    class: 'ask',
    rows: 2,
    autofocus: true,
    value: draft.text,
    placeholder: 'Describe the video, or drop your footage here…',
    oninput: () => {
      draft.text = ta.value;
      grow();
      paintBar();
    },
  });
  const grow = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(260, Math.max(64, ta.scrollHeight)) + 'px';
  };
  const chips = h('div', { class: 'attached' });
  const bar = h('div', { class: 'askbar' });
  const refRow = h('div', { class: 'refrow', hidden: !(draft.link || draft.refs.length || draft.showRef) });
  const status = h('div', { class: 'askstatus' });
  const pickFiles = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: 'video/*,image/*,audio/*',
    onchange: () => {
      draft.files.push(...pickFiles.files);
      pickFiles.value = '';
      paintAll();
    },
  });
  const pickRef = h('input', {
    type: 'file',
    hidden: true,
    accept: 'video/*',
    onchange: () => {
      draft.refs.push(...pickRef.files);
      pickRef.value = '';
      paintAll();
    },
  });
  const link = h('input', {
    type: 'text',
    value: draft.link,
    placeholder: "A link, or a creator's name",
    oninput: () => {
      draft.link = link.value;
      paintBar();
    },
  });
  const likes = h('input', {
    type: 'text',
    value: draft.likes,
    placeholder: 'What do you like about it? The pace, the captions, the feeling…',
    oninput: () => (draft.likes = likes.value),
  });
  refRow.append(
    h(
      'div',
      { class: 'row' },
      link,
      h('button', { class: 'btn', type: 'button', onclick: () => pickRef.click() }, 'or a file')
    ),
    likes,
    h('small', {}, 'Its pace, cut rate and sound are measured. Nothing of it is copied.')
  );
  const send = h(
    'button',
    { class: 'btn primary glow send-ask', type: 'button', title: 'Start planning' },
    icon('send', 18)
  );
  const homeMic = micButton(ta);

  function paintChips() {
    chips.replaceChildren(
      ...draft.files.map((f, i) =>
        h(
          'span',
          { class: 'att' },
          icon(isVideo(f) ? 'film' : 'clip', 14),
          h('span', {}, f.name),
          h('small', {}, size(f.size)),
          ib('x', 'Remove', {
            class: 'ib x',
            onclick: () => {
              draft.files.splice(i, 1);
              paintAll();
            },
          })
        )
      ),
      ...draft.refs.map((f, i) =>
        h(
          'span',
          { class: 'att ref' },
          icon('star', 14),
          h('span', {}, f.name),
          h('small', {}, 'reference'),
          ib('x', 'Remove', {
            class: 'ib x',
            onclick: () => {
              draft.refs.splice(i, 1);
              paintAll();
            },
          })
        )
      )
    );
    chips.hidden = !draft.files.length && !draft.refs.length;
  }
  function paintBar() {
    const ready = words() ? Boolean(draft.text.trim()) : true;
    send.disabled = !a.ffmpeg || !ready || state.creating;
    bar.replaceChildren(
      plusBtn(),
      styleChip(),
      h('span', { class: 'askend' }, a.active ? aiControls() : null, homeMic, send)
    );
  }
  function paintAll() {
    paintChips();
    paintBar();
  }
  // Everything you add goes behind one "+" (files, a reference, the voice). The style keeps its own chip:
  // it changes the result the most, so it stays in sight.
  const styleList = () => {
    const pickStyle = (x) => ({
      label: x.title,
      on: chosen() === x.id,
      pick: () => {
        draft.style = x.id;
        paintAll();
        ta.focus();
      },
    });
    const yours = a.styles.filter((x) => x.origin === 'yours');
    return [
      ...(yours.length ? [{ header: 'Yours' }, ...yours.map(pickStyle), { header: 'Starters' }] : []),
      ...a.styles.filter((x) => x.origin !== 'yours').map(pickStyle),
    ];
  };
  function plusBtn() {
    const b = h(
      'button',
      {
        class: 'roundbtn',
        type: 'button',
        'data-menu': '',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        title: 'Add files, a reference, a voice',
        'aria-label': 'Add',
      },
      icon('plus', 18)
    );
    b.addEventListener('click', () =>
      popMenu(b, [
        { label: 'Footage, pictures or audio', icon: 'clip', pick: () => pickFiles.click() },
        {
          label: 'A video you love',
          icon: 'star',
          note: draft.link || draft.refs.length ? 'added' : '',
          pick: () => {
            draft.showRef = true;
            refRow.hidden = false;
            link.focus();
          },
        },
        { divider: true },
        {
          label: 'Style',
          icon: 'palette',
          note: (a.styles.find((x) => x.id === chosen())?.title || '').replace(/ \(.*\)$/, ''),
          sub: styleList,
        },
        ...(words()
          ? [{ label: 'Voice', icon: 'mic', note: (a.voice?.label || '').replace(/ \(.*\)$/, ''), pick: voiceDialog }]
          : []),
      ])
    );
    return b;
  }
  function styleChip() {
    const st = a.styles.find((x) => x.id === chosen());
    const b = h(
      'button',
      {
        class: 'aibtn stylechip',
        type: 'button',
        'data-menu': '',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        title: 'The style to start from',
      },
      icon('palette', 14),
      h('span', {}, (st?.title || 'Style').replace(/ \(.*\)$/, '')),
      icon('chev', 13)
    );
    b.addEventListener('click', () => popMenu(b, styleList()));
    return b;
  }

  async function make() {
    if (state.creating) return;
    if (words() && !draft.text.trim()) return ta.focus();
    if (words() && !a.active) return connectDialog();
    state.creating = true;
    paintBar();
    try {
      const title =
        (words()
          ? draft.text.trim().split(/\s+/).slice(0, 6).join(' ')
          : (draft.files.find(isVideo)?.name || 'Untitled').replace(/\.[^.]+$/, '')) || 'Untitled';
      const { id } = await api('/projects', {
        method: 'POST',
        body: { name: title, style: chosen(), brief: draft.text },
      });
      for (const [i, f] of draft.files.entries()) {
        status.textContent = `Copying ${f.name} (${i + 1} of ${draft.files.length})…`;
        await api(`/projects/${id}/media?name=${encodeURIComponent(f.name)}`, { method: 'PUT', body: f, raw: true });
      }
      for (const f of draft.refs) {
        status.textContent = `Measuring your reference ${f.name}…`;
        await api(
          `/projects/${id}/references?name=${encodeURIComponent(f.name)}&likes=${encodeURIComponent(draft.likes)}`,
          { method: 'PUT', body: f, raw: true }
        );
      }
      if (draft.link.trim()) {
        status.textContent = 'Fetching and measuring the reference…';
        await api(`/projects/${id}/references`, {
          method: 'POST',
          body: { url: draft.link.trim(), likes: draft.likes },
        }).catch((err) => toast(err.message, true));
      }
      if (a.active) {
        // Plan in conversation first; nothing is made until the person says go.
        state.firstMessage =
          draft.text.trim() ||
          (draft.files.length ? 'I added my footage. Help me plan the video.' : 'Help me plan a video.');
      } else {
        // No AI: there is nobody to plan with, so make the clean baseline cut straight away.
        askToNotify();
        await api(`/projects/${id}/run`, { method: 'POST', body: { action: 'setup' } });
      }
      state.draft = null;
      state.creating = false;
      await refreshApp();
      location.hash = `#/p/${encodeURIComponent(id)}`;
    } catch (err) {
      state.creating = false;
      status.textContent = '';
      paintBar();
      fail(err);
    }
  }
  send.addEventListener('click', make);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      make();
    }
  });

  const box = h('div', { class: 'askbox' }, ta, chips, refRow, bar, pickFiles, pickRef);
  box.addEventListener('dragover', (e) => {
    e.preventDefault();
    box.classList.add('over');
  });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('over');
    draft.files.push(...e.dataTransfer.files);
    paintAll();
  });
  const ideas = [
    'Explain how AI works in 30 seconds',
    'Cut my talk into a 40 second short',
    'A calm teaser for my product',
  ];
  const yours = a.styles.filter((x) => x.origin === 'yours');

  view.replaceChildren(
    h(
      'div',
      { class: 'shell' },
      h(
        'aside',
        { class: 'rail scroll' },
        h(
          'button',
          {
            class: 'btn primary glow wide',
            type: 'button',
            onclick: () => {
              state.draft = null;
              renderHome();
            },
          },
          icon('plus', 16),
          'New video'
        ),
        h('div', { class: 'rail-h' }, 'Videos'),
        ...(a.projects.length
          ? a.projects.map((p) =>
              h(
                'a',
                { class: 'rail-item', href: `#/p/${encodeURIComponent(p.id)}`, title: p.name },
                icon('film', 15),
                h('span', {}, p.name),
                h('small', {}, p.versions ? `v${p.versions}` : 'new')
              )
            )
          : [h('div', { class: 'rail-empty' }, 'Your videos appear here.')]),
        h('div', { class: 'rail-h' }, 'Your styles'),
        ...(yours.length
          ? yours.map((x) =>
              h(
                'button',
                {
                  class: 'rail-item',
                  type: 'button',
                  title: x.summary,
                  onclick: () => {
                    draft.style = x.id;
                    paintAll();
                    ta.focus();
                  },
                },
                icon('palette', 15),
                h('span', {}, x.title),
                h('small', {}, x.locked ? 'locked' : '')
              )
            )
          : [h('div', { class: 'rail-empty' }, 'Save a style from any video and it lives here.')]),
        h('div', { class: 'rail-h' }, 'Starter styles'),
        ...a.styles
          .filter((x) => x.origin !== 'yours')
          .map((x) =>
            h(
              'button',
              {
                class: 'rail-item',
                type: 'button',
                title: x.summary,
                onclick: () => {
                  draft.style = x.id;
                  paintAll();
                  ta.focus();
                },
              },
              icon('palette', 15),
              h('span', {}, x.title.replace(/ \(.*\)$/, '')),
              h('small', {}, /no footage/.test(x.title) ? 'from words' : '')
            )
          ),
        h('span', { class: 'spacer' }),
        h(
          'button',
          { class: 'rail-item', type: 'button', onclick: voiceDialog },
          icon('mic', 15),
          h('span', {}, 'Voice'),
          h('small', {}, a.voice?.quality === 'natural' ? 'natural' : 'basic')
        ),
        h(
          'button',
          { class: 'rail-item', type: 'button', onclick: toolsDialog },
          icon('tools', 15),
          h('span', {}, 'Tools')
        ),
        h(
          'button',
          { class: 'rail-item', type: 'button', onclick: () => docDialog('PATHS.md', 'What you can ask for') },
          icon('help', 15),
          h('span', {}, 'What can I ask?')
        )
      ),
      h(
        'div',
        { class: 'welcome scroll' },
        sakuraArt(),
        templeArt(),
        fujiArt(),
        ...[
          [66, 0, 'l'],
          [78, 5, 'd'],
          [88, 9, 'l'],
          [72, 13, 'l'],
          [95, 16, 'd'],
        ].map(([x, d, t]) =>
          h('i', { class: 'floret-fall ' + t, style: { left: x + '%', top: '60px', animationDelay: `-${d}s` } })
        ),
        ...[
          [58, 0, 24, 'a'],
          [70, 4, 18, 'b'],
          [86, 8, 22, 'c'],
          [64, 11, 16, 'a'],
          [93, 14, 20, 'b'],
          [77, 17, 17, 'c'],
        ].map(([x, d, size, tone]) =>
          h('i', {
            class: 'leaf-fall ' + tone,
            style: {
              left: x + '%',
              top: '20px',
              width: size + 'px',
              height: size + 'px',
              animationDelay: `-${d}s`,
              animationDuration: `${17 + (d % 5)}s`,
            },
          })
        ),
        ...[
          [62, 0],
          [74, 5],
          [55, 9],
          [83, 12],
        ].map(([x, d]) =>
          h('i', { class: 'petal-fall', style: { left: x + '%', top: '40px', animationDelay: `-${d}s` } })
        ),
        h(
          'div',
          { class: 'welcome-in' },
          h('h1', {}, 'What are we ', h('em', {}, 'making?')),
          h(
            'p',
            { class: 'lede' },
            'Describe it, drop your footage, or point at a video you love. Then watch the cut and say what to change.'
          ),
          ...banners,
          box,
          status,
          h(
            'div',
            { class: 'ideas' },
            ...ideas.map((t) =>
              h(
                'button',
                {
                  class: 'idea',
                  type: 'button',
                  onclick: () => {
                    ta.value = draft.text = t;
                    grow();
                    paintBar();
                    ta.focus();
                  },
                },
                t
              )
            )
          )
        )
      )
    )
  );
  paintAll();
  grow();
  ta.focus();
}

const isVideo = (f) => /^video\//.test(f.type) || /\.(mp4|mov|mkv|webm|m4v|avi)$/i.test(f.name);

// ---------- editor ----------

function askToNotify() {
  if ('Notification' in window && Notification.permission === 'default')
    Notification.requestPermission().catch(() => {});
}
function notifyDone(text) {
  if (document.visibilityState === 'visible') return;
  if ('Notification' in window && Notification.permission === 'granted') new Notification('Hasami', { body: text });
  document.title = '● ' + text;
  window.addEventListener('focus', () => (document.title = 'Hasami'), { once: true });
}

function closeStream() {
  state.stream?.close();
  state.stream = null;
}

async function loadProject(id, keepVersion = false) {
  const p = await api(`/projects/${encodeURIComponent(id)}`);
  const prev = state.project?.id === p.id ? state.versionId : null;
  state.project = p;
  state.versionId = keepVersion && prev && p.versions.some((v) => v.id === prev) ? prev : p.versions.at(-1)?.id || null;
  state.running = Boolean(p.job?.running);
  state.events = p.job?.running ? p.job.events : [];
  if (p.job?.running) {
    state.eta = p.job.eta;
    state.started = p.job.started;
  }
  return p;
}

function openStream(id) {
  closeStream();
  const es = new EventSource(`/api/projects/${encodeURIComponent(id)}/events`);
  state.stream = es;
  es.onmessage = async (m) => {
    const e = JSON.parse(m.data);
    if (state.project?.id !== id) return;
    if (e.step === 'start') {
      state.events = [];
      state.running = true;
      state.eta = e.eta;
      state.started = e.at || Date.now();
    }
    if (e.progress !== undefined && e.state === 'working' && !e.text)
      state.events = state.events.filter((x) => !(x.step === e.step && x.state === 'working' && !x.text));
    state.events.push(e);
    if (e.step === 'plan' && e.state === 'done' && e.edit) state.liveEdit = e.edit;
    if (e.step === 'end') {
      const failed = state.events.some((x) => x.step === 'error');
      state.running = false;
      state.liveEdit = null;
      await loadProject(id);
      if (failed)
        state.events = [{ step: 'error', state: 'error', text: state.project.chat.at(-1)?.text || 'It did not work.' }];
      paintEditor();
      notifyDone(failed ? 'The edit did not finish' : `${state.project.name}: ${state.versionId || 'done'} is ready`);
      return;
    }
    paintBuilding();
    if (state.liveEdit) paintTimeline();
    paintSend();
  };
}

const currentVersion = () => state.project?.versions.find((v) => v.id === state.versionId) || null;
const video = () => $('#video');
const fileUrl = (rel) =>
  `/api/projects/${encodeURIComponent(state.project.id)}/file/${rel.split('/').map(encodeURIComponent).join('/')}`;

// A microphone for any text box: speech is written into the box, the person still decides when to send.
function micButton(ta, after = () => {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec = null;
  const btn = h(
    'button',
    {
      class: 'mic',
      type: 'button',
      title: 'Speak',
      'aria-label': 'Speak',
      onclick: () => {
        if (rec) return rec.stop();
        rec = new SR();
        rec.lang = navigator.language || 'en-US';
        rec.interimResults = true;
        rec.continuous = true;
        const base = ta.value ? ta.value.trimEnd() + ' ' : '';
        rec.onresult = (e) => {
          ta.value = base + [...e.results].map((r) => r[0].transcript).join(' ');
          ta.dispatchEvent(new Event('input'));
        };
        rec.onend = () => {
          rec = null;
          btn.classList.remove('on');
          btn.replaceChildren(icon('mic', 18));
          ta.focus();
          after();
        };
        rec.onerror = (e) => {
          if (e.error !== 'no-speech' && e.error !== 'aborted')
            toast(
              e.error === 'not-allowed' ? 'Allow the microphone for this page to speak.' : 'Microphone: ' + e.error,
              true
            );
        };
        try {
          rec.start();
          btn.classList.add('on');
          btn.replaceChildren(icon('stop', 16));
        } catch {
          rec = null;
        }
      },
    },
    icon('mic', 18)
  );
  btn.stop = () => rec?.stop();
  return btn;
}

// ---------- planning: talk it through first, build when the person says go ----------

async function renderPlanning(id) {
  closeStream();
  paintTop();
  const p = state.project;
  let talk = await api(`/projects/${encodeURIComponent(id)}/talk`).catch(() => ({ messages: [], plan: null }));
  let busy = false;
  const log = h('div', { class: 'talklog scroll' });
  const card = h('aside', { class: 'plancard' });
  const ta = h('textarea', { class: 'ask', rows: 1, placeholder: 'Talk it through. Say "go" when it sounds right.' });
  const grow = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(200, Math.max(48, ta.scrollHeight)) + 'px';
  };
  ta.addEventListener('input', grow);
  const sendBtn = h('button', { class: 'btn primary glow send-ask', type: 'button', title: 'Send' }, icon('send', 18));
  const mic = micButton(ta);

  function bubble(m) {
    return h(
      'div',
      { class: 'msg ' + (m.role === 'you' ? 'you' : 'ed') + (m.error ? ' err' : '') },
      m.role === 'you'
        ? null
        : h(
            'div',
            { class: 'who' },
            icon('spark', 13),
            state.app.providers.find((x) => x.id === m.by)?.name.replace(/ \(.*\)$/, '') || 'Editor'
          ),
      h('div', { class: 'body' }, m.role === 'you' ? m.text : md(m.text))
    );
  }
  function paintLog(extra = []) {
    const msgs = talk.messages || [];
    log.replaceChildren(
      ...(msgs.length || extra.length
        ? [...msgs.map(bubble), ...extra]
        : [
            h(
              'div',
              { class: 'empty' },
              h('h4', {}, 'Let us plan it first.'),
              h(
                'p',
                {},
                'Say what you want to make. The editor proposes a plan, you shape it together, and nothing is made until you say go.'
              )
            ),
          ])
    );
    log.scrollTop = log.scrollHeight;
  }
  function paintCard() {
    const plan = talk.plan;
    const files = Object.keys(p.media || {});
    if (!plan) {
      card.replaceChildren(
        ...[
          h('div', { class: 'label' }, 'The plan'),
          h('p', { class: 'dim' }, 'It appears here as you talk.'),
          files.length
            ? h('p', { class: 'dim' }, `${files.length} file${files.length > 1 ? 's' : ''} in this video.`)
            : null,
          h('button', { class: 'linkbtn', type: 'button', onclick: build }, 'Skip planning and build now'),
        ].filter(Boolean)
      );
      return;
    }
    const style = state.app.styles.find((s) => s.id === plan.style);
    card.replaceChildren(
      ...[
        h('div', { class: 'label' }, talk.ready ? 'The plan · ready' : 'The plan · taking shape'),
        h('h3', {}, plan.title || p.name),
        h(
          'div',
          { class: 'facts' },
          plan.length_seconds ? h('span', {}, `about ${plan.length_seconds} s`) : null,
          h('span', {}, plan.format),
          style ? h('span', {}, style.title) : null
        ),
        plan.angle ? h('p', {}, plan.angle) : null,
        plan.beats?.length ? h('ol', { class: 'beats' }, ...plan.beats.map((b) => h('li', {}, b))) : null,
        plan.uses?.length ? h('p', { class: 'dim' }, 'Uses: ' + plan.uses.join(', ')) : null,
        plan.needs?.length
          ? h(
              'div',
              { class: 'needs' },
              h('b', {}, 'Still open'),
              h('ul', {}, ...plan.needs.map((n) => h('li', {}, n)))
            )
          : null,
        h(
          'button',
          { class: 'btn primary glow wide', type: 'button', disabled: busy, onclick: build },
          icon('film', 16),
          'Build it'
        ),
      ].filter(Boolean)
    );
  }

  async function say(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    if (!state.app.active) return connectDialog();
    busy = true;
    mic?.stop();
    ta.value = '';
    grow();
    talk.messages = [...(talk.messages || []), { role: 'you', text }];
    paintLog([
      h(
        'div',
        { class: 'msg ed wait' },
        h('div', { class: 'who' }, icon('spark', 13), aiLabel()),
        h('div', { class: 'body' }, h('span', { class: 'dots' }, 'Thinking'))
      ),
    ]);
    paintCard();
    try {
      const res = await api(`/projects/${encodeURIComponent(id)}/talk`, { method: 'POST', body: { message: text } });
      talk = { ...talk, ...res };
      // On an error the server returns the saved talk, which does not hold this message yet: keep it on screen.
      if (res.error)
        talk.messages = [
          ...(res.messages || []),
          { role: 'you', text },
          { role: 'editor', text: res.error, error: true },
        ];
      busy = false;
      paintLog();
      paintCard();
      if (res.build) return build();
    } catch (err) {
      busy = false;
      paintLog();
      paintCard();
      fail(err);
    }
    ta.focus();
  }
  async function build() {
    if (busy) return;
    busy = true;
    try {
      askToNotify();
      await api(`/projects/${encodeURIComponent(id)}/run`, { method: 'POST', body: { action: 'setup' } });
      busy = false;
      renderEditor(id);
    } catch (err) {
      busy = false;
      fail(err);
    }
  }
  sendBtn.addEventListener('click', () => say(ta.value));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      say(ta.value);
    }
  });

  view.replaceChildren(
    h(
      'div',
      { class: 'planning' },
      h(
        'section',
        { class: 'talk' },
        log,
        h(
          'div',
          { class: 'askbox talkbox' },
          ta,
          h(
            'div',
            { class: 'askbar' },
            h('span', { class: 'askend' }, state.app.active ? aiControls() : null, mic, sendBtn)
          )
        )
      ),
      card
    )
  );
  paintLog();
  paintCard();
  const first = state.firstMessage;
  state.firstMessage = null;
  if (first && !(talk.messages || []).length) say(first);
  else ta.focus();
}

async function renderEditor(id) {
  try {
    await loadProject(id);
  } catch (err) {
    fail(err);
    location.hash = '#/';
    return;
  }
  // Nothing made yet and nothing building: plan it in conversation first.
  if (!state.project.versions.length && !state.running && state.app?.active) return renderPlanning(id);
  // The video takes the centre. One panel on the right holds what you do while watching:
  // your notes (the default), the chat with the editor, and, behind small icons, the check, your style and the files.
  if (!['notes', 'editor', 'check', 'style', 'media'].includes(state.tab)) state.tab = 'notes';
  view.replaceChildren(
    h(
      'div',
      { class: 'editor two' },
      h(
        'section',
        { class: 'col stage' },
        h('div', { class: 'versions', id: 'versions' }),
        h('div', { class: 'player', id: 'player' }),
        h('div', { class: 'timeline', id: 'timeline' })
      ),
      h(
        'section',
        { class: 'col right side' },
        h('div', { class: 'tabs', id: 'tabs', role: 'tablist' }),
        h('div', { class: 'notes scroll', id: 'notes' }),
        h('div', { class: 'pane scroll', id: 'pane' }),
        h('div', { class: 'composer', id: 'composer' }),
        h('div', { class: 'chatbox', id: 'chatbox' })
      )
    )
  );
  buildComposer();
  buildChatbox();
  paintEditor();
  openStream(id);
}

function paintEditor() {
  paintVersions();
  paintPlayer();
  paintTimeline();
  paintNotes();
  paintTabs();
  paintPane();
  paintSend();
  paintTop();
}

function paintVersions() {
  const p = state.project;
  const box = $('#versions');
  if (!box) return;
  const v = currentVersion();
  box.replaceChildren(
    ...[
      ...p.versions.map((x) =>
        h(
          'button',
          {
            class: 'vtab',
            'aria-pressed': String(x.id === state.versionId),
            title: x.say || '',
            onclick: () => {
              state.versionId = x.id;
              state.range = state.region = null;
              paintEditor();
            },
          },
          x.id,
          x.final ? h('span', { class: 'f' }, '●') : null
        )
      ),
      h('span', { class: 'spacer' }),
      v &&
        h(
          'button',
          {
            class: 'btn',
            disabled: state.running,
            title: 'Full quality, ready to post',
            onclick: () => run('final', { version: v.id }),
          },
          v.final ? 'Re-render final' : 'Render final'
        ),
      v?.final &&
        h(
          'a',
          { class: 'btn', href: fileUrl(`versions/${v.id}/final.mp4`), download: `${p.name}-${v.id}.mp4` },
          'Download'
        ),
    ].filter(Boolean)
  );
}

function paintPlayer() {
  const box = $('#player');
  if (!box) return;
  const v = currentVersion();
  if (v && (v.draft || v.final)) {
    const src =
      fileUrl(`versions/${v.id}/${v.final ? 'final.mp4' : 'draft.mp4'}`) +
      `?t=${encodeURIComponent(v.created || '')}${v.final ? 'f' : ''}`;
    let vid = video();
    if (!vid) {
      vid = h('video', { id: 'video', controls: true, playsInline: true, preload: 'metadata' });
      vid.addEventListener('timeupdate', onTime);
      vid.addEventListener('seeked', onTime);
      vid.addEventListener('loadedmetadata', placeMarks);
      // Pause, then just type or speak: the note box takes focus, and Enter pins the note to this moment.
      vid.addEventListener('pause', () => {
        if (!vid.ended && !vid.seeking && !state.drawing) {
          state.pinned = true;
          paintTools();
          paintWhere();
          $('#noteText')?.focus({ preventScroll: true });
        }
      });
      const marks = h('div', { class: 'marks', id: 'marks' });
      box.replaceChildren(h('div', { class: 'frame' }, h('div', { class: 'vwrap' }, vid, marks)));
      bindDrawing(marks);
    }
    if (vid.dataset.src !== src) {
      vid.dataset.src = src;
      vid.src = src;
    }
    placeMarks();
  } else if (state.running) {
    box.replaceChildren();
  } else {
    const hasVideo = Object.values(state.project.media).some((m) => m.kind === 'video');
    const brief = h('textarea', {
      rows: 3,
      value: state.project.brief || '',
      placeholder: 'What is this video about?',
    });
    box.replaceChildren(
      h(
        'div',
        { class: 'empty', style: { maxWidth: '440px', margin: 'auto' } },
        h(
          'h4',
          { style: { font: 'italic 500 24px var(--serif)', color: 'var(--text)', margin: '0 0 8px' } },
          'Ready when you are.'
        ),
        h(
          'p',
          {},
          hasVideo
            ? 'The editor listens to your footage, plans the cut in your style, renders a draft and checks it.'
            : 'No footage here, so the editor finds the story in it, writes it, records a voice, picks the music and makes the pictures. Add footage in Media if you have some.'
        ),
        hasVideo ? null : brief,
        h(
          'button',
          {
            class: 'btn primary big',
            style: { marginTop: '12px' },
            disabled: state.running,
            onclick: async () => {
              if (!hasVideo) {
                if (!brief.value.trim()) return brief.focus();
                if (!state.app.active) return connectDialog();
                await api(`/projects/${state.project.id}/brief`, {
                  method: 'POST',
                  body: { brief: brief.value },
                }).catch(fail);
              }
              run('cut');
            },
          },
          hasVideo ? 'Make the first cut' : 'Make it from my words'
        )
      )
    );
  }
  paintBuilding();
}

// The marked area and the notes' areas sit on a layer exactly over the picture.
function placeMarks() {
  const vid = video();
  const marks = $('#marks');
  if (!vid || !marks) return;
  marks.classList.toggle('drawing', state.drawing);
  const kids = [];
  const boxOf = (r, cls) =>
    h('div', {
      class: 'markbox ' + cls,
      style: { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' },
    });
  if (state.region) kids.push(boxOf(state.region, 'new'));
  const n = state.project.notes.find((x) => x.id === state.focusNote);
  if (n?.region && !state.region) kids.push(boxOf(n.region, 'old'));
  if (state.drawing && !state.region) kids.push(h('div', { class: 'drawhint' }, 'Drag over the part you mean'));
  marks.replaceChildren(...kids);
}

function bindDrawing(marks) {
  let start = null;
  const pos = (e) => {
    const r = marks.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ];
  };
  marks.addEventListener('pointerdown', (e) => {
    if (!state.drawing) return;
    e.preventDefault();
    marks.setPointerCapture(e.pointerId);
    start = pos(e);
    state.region = [start[0], start[1], 0, 0];
    placeMarks();
  });
  marks.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = pos(e);
    state.region = [
      Math.min(start[0], p[0]),
      Math.min(start[1], p[1]),
      Math.abs(p[0] - start[0]),
      Math.abs(p[1] - start[1]),
    ];
    placeMarks();
  });
  marks.addEventListener('pointerup', () => {
    if (!start) return;
    start = null;
    if (state.region && (state.region[2] < 0.03 || state.region[3] < 0.03)) state.region = null;
    state.drawing = false;
    placeMarks();
    paintTools();
    $('#noteText')?.focus();
  });
}

// While a version is built: a small editing screen where the timeline is put together very fast,
// on the track that matches what the editor is doing right now (words, voice, pictures, the render).
const RIG_TRACK = {
  script: 'text',
  plan: 'text',
  hear: 'audio',
  voice: 'audio',
  scenes: 'video',
  film: 'video',
  sound: 'audio',
  music: 'audio',
  render: 'all',
  check: 'all',
  style: 'text',
  learn: 'text',
  model: 'text',
};
const RIG_SAYS = {
  script: 'Writing the script',
  plan: 'Planning the cut',
  hear: 'Listening to the footage',
  voice: 'Recording the voice',
  scenes: 'Drawing the scenes',
  film: 'Filming the story',
  sound: 'Finding the sounds',
  music: 'Choosing the music',
  render: 'Rendering',
  check: 'Checking the cut',
  style: 'Writing your style',
  learn: 'Learning your style',
  model: 'Thinking',
};
function buildRig() {
  const tracks = ['video', 'text', 'audio'].map((k) =>
    h(
      'div',
      { class: 'trk ' + k },
      h('span', { class: 'lbl' }, { video: 'V', text: 'T', audio: 'A' }[k]),
      h('div', { class: 'lane' })
    )
  );
  const cursor = h('i', { class: 'agent' });
  const say = h('div', { class: 'rigsay' });
  const pv = h('div', { class: 'pv' }, h('div', { class: 'pvframe' }), h('div', { class: 'pvscan' }));
  // Two cards float around the screen in depth: the script being written and the voice being recorded.
  const lines = h(
    'div',
    { class: 'float script' },
    ...Array.from({ length: 6 }, (_, i) =>
      h('i', { style: { width: 40 + ((i * 37) % 55) + '%', animationDelay: i * 0.35 + 's' } })
    )
  );
  const wave = h(
    'div',
    { class: 'float wave' },
    ...Array.from({ length: 22 }, (_, i) => h('i', { style: { animationDelay: (i % 7) * 0.09 + 's' } }))
  );
  const rig = h(
    'div',
    { class: 'rig', 'aria-hidden': 'true' },
    h(
      'div',
      { class: 'stage3' },
      lines,
      h(
        'div',
        { class: 'screen' },
        h('div', { class: 'top' }, h('i'), h('i'), h('i'), say),
        pv,
        h('div', { class: 'tl' }, h('div', { class: 'head' }), ...tracks, cursor)
      ),
      wave
    )
  );
  const fill = { video: 0, text: 0, audio: 0 };
  // The clips take the theme's colours, read once when the screen opens.
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  const hues = {
    video: [v('--accent'), v('--clip-v')],
    text: [v('--clip-t'), v('--accent-2')],
    audio: [v('--accent-2'), v('--clip-a')],
  };
  const slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = () => {
    if (!rig.isConnected) return clearInterval(state.rigTimer);
    const step = [...state.events].reverse().find((e) => e.state === 'working' && RIG_TRACK[e.step])?.step || 'model';
    say.textContent = (RIG_SAYS[step] || 'Working') + '…';
    const want = RIG_TRACK[step];
    const pick =
      want === 'all'
        ? ['video', 'text', 'audio'][Math.floor(Math.random() * 3)]
        : Math.random() < 0.8
          ? want
          : ['video', 'text', 'audio'][Math.floor(Math.random() * 3)];
    tracks.forEach((t) => t.classList.toggle('hot', want === 'all' || t.classList.contains(want)));
    lines.classList.toggle('hot', want === 'text' || want === 'all');
    wave.classList.toggle('hot', want === 'audio' || want === 'all');
    const lane = tracks.find((t) => t.classList.contains(pick)).querySelector('.lane');
    if (fill[pick] > 96) {
      lane.replaceChildren();
      fill[pick] = 0;
    }
    const w = pick === 'text' ? 4 + Math.random() * 7 : 6 + Math.random() * 14;
    const clip = h('b', {
      class: 'clip',
      style: {
        left: fill[pick] + '%',
        width: Math.min(w, 100 - fill[pick]) + '%',
        background: hues[pick][Math.floor(Math.random() * hues[pick].length)],
      },
    });
    fill[pick] += w + 0.6;
    lane.append(clip);
    const lr = lane.getBoundingClientRect();
    const tr = rig.querySelector('.tl').getBoundingClientRect();
    Object.assign(cursor.style, {
      left: lr.left - tr.left + (lr.width * (fill[pick] - w / 2)) / 100 + 'px',
      top: lr.top - tr.top + lr.height / 2 + 'px',
    });
    pv.querySelector('.pvframe').style.background =
      `linear-gradient(${Math.floor(Math.random() * 360)}deg, color-mix(in srgb, ${hues.video[0]} 22%, transparent), var(--bg) 60%, color-mix(in srgb, ${hues.audio[0]} 14%, transparent))`;
  };
  clearInterval(state.rigTimer);
  state.rigTimer = setInterval(tick, slow ? 900 : 140);
  setTimeout(tick, 0);
  return rig;
}

function paintBuilding() {
  const box = $('#player');
  if (!box) return;
  let layer = $('.building', box);
  const failed = state.events.find((e) => e.step === 'error');
  box.classList.toggle('isbuilding', Boolean(state.running || failed));
  if (!state.running && !failed) {
    layer?.remove();
    clearInterval(state.tick);
    clearInterval(state.rigTimer);
    return;
  }
  if (!layer) {
    layer = h('div', { class: 'building' }, buildRig(), h('div', { class: 'box' }));
    box.append(layer);
    clearInterval(state.tick);
    state.tick = setInterval(() => state.running && paintBuilding(), 1000);
  }
  const rig = $('.rig', layer);
  if (rig) rig.hidden = Boolean(failed);
  const lines = [];
  for (const e of state.events) {
    if (!e.text || e.step === 'end' || e.step === 'done') continue;
    const last = lines.at(-1);
    if (last && last.step === e.step && last.state === 'working') lines[lines.length - 1] = e;
    else lines.push(e);
  }
  const progress = [...state.events].reverse().find((e) => e.progress !== undefined && e.state === 'working');
  const elapsed = (Date.now() - (state.started || Date.now())) / 1000;
  const left = state.eta ? Math.max(0, state.eta - elapsed) : null;
  const overall = state.eta ? Math.min(0.97, elapsed / state.eta) : null;
  const canNotify = 'Notification' in window;
  fill(
    $('.box', layer),
    h(
      'h4',
      {},
      failed
        ? 'That did not work.'
        : left === null
          ? 'The editor is working.'
          : left > 8
            ? `Ready in ${about(left)}.`
            : 'Almost there.'
    ),
    !failed && overall !== null
      ? h('div', { class: 'bar' }, h('b', { style: { width: `${Math.round(overall * 100)}%` } }))
      : null,
    h(
      'div',
      { class: 'steplist' },
      ...lines
        .slice(-4)
        .map((e, i, arr) =>
          h(
            'div',
            { class: `stepline ${e.state === 'working' && (i < arr.length - 1 || !state.running) ? 'done' : e.state}` },
            h('i'),
            h(
              'span',
              {},
              e.text,
              progress && progress.step === e.step && e.state === 'working'
                ? ` ${Math.round(progress.progress * 100)}%`
                : ''
            )
          )
        )
    ),
    failed
      ? h(
          'div',
          { class: 'row', style: { marginTop: '14px' } },
          h(
            'button',
            {
              class: 'btn',
              onclick: () => {
                state.events = [];
                paintBuilding();
              },
            },
            'Close'
          )
        )
      : h(
          'div',
          { class: 'meanwhile' },
          h(
            'p',
            { class: 'tip' },
            'You do not have to wait here. It keeps working if you leave this page',
            canNotify && Notification.permission === 'granted' ? ', and you get a notification when it is ready.' : '.'
          ),
          h(
            'div',
            { class: 'row' },
            h('a', { class: 'btn', href: '#/' }, 'Start another video'),
            canNotify && Notification.permission === 'default'
              ? h(
                  'button',
                  { class: 'btn', onclick: () => Notification.requestPermission().then(paintBuilding) },
                  'Notify me'
                )
              : null,
            h(
              'button',
              {
                class: 'ghost',
                onclick: () => api(`/projects/${state.project.id}/cancel`, { method: 'POST' }).catch(fail),
              },
              'Stop'
            )
          )
        )
  );
}

function onTime() {
  const vid = video();
  const v = currentVersion();
  if (!vid || !v) return;
  const head = $('.playhead');
  const track = $('#cutTrack');
  if (head && track)
    head.style.left = `${track.offsetLeft + (vid.currentTime / v.edit.duration) * track.clientWidth}px`;
  const t = $('#tlNow');
  if (t) t.textContent = fmt(vid.currentTime);
  paintWhere();
}

function seek(t) {
  const vid = video();
  if (!vid) return;
  vid.currentTime = Math.max(0, t);
  onTime();
}

function paintTimeline() {
  const box = $('#timeline');
  if (!box) return;
  const v = currentVersion();
  const edit = state.liveEdit || v?.edit;
  if (!edit) return box.replaceChildren(h('div', { class: 'empty' }, 'The timeline appears here with the first cut.'));
  const D = edit.duration;
  const pct = (t) => `${(t / D) * 100}%`;
  const seg = (cls, a, d, text, title) =>
    h('div', { class: 'seg ' + cls, style: { left: pct(a), width: pct(d) }, title: title || text || '' }, text || '');
  const lanes = [];
  const scenes = !state.liveEdit && v?.scenes;
  if (scenes)
    lanes.push(
      h(
        'div',
        { class: 'lane' },
        h('span', {}, 'Scenes'),
        h(
          'div',
          { class: 'track tall', id: 'cutTrack' },
          ...scenes.map((s, i) =>
            seg(
              'clip' + (i % 2 ? ' zoom' : ''),
              s.at,
              s.dur,
              s.name || s.type,
              `${s.type}: ${s.text || s.title || s.label || s.name || ''}`
            )
          )
        )
      )
    );
  else {
    // The source the cut uses most.
    const used = {};
    for (const c of edit.clips) used[c.src] = (used[c.src] || 0) + (c.out - c.in);
    const main = Object.entries(used).sort((a, b) => b[1] - a[1])[0]?.[0];
    const srcDur = state.project.media[main]?.duration || 0;
    const kept = edit.clips.filter((c) => c.src === main);
    state.keptText = srcDur
      ? `${edit.clips.length} clips · kept ${Math.round((kept.reduce((s, c) => s + c.out - c.in, 0) / srcDur) * 100)}% of ${main}`
      : `${edit.clips.length} clips`;
    if (srcDur)
      lanes.push(
        h(
          'div',
          { class: 'lane' },
          h('span', { title: 'Your footage: the bright parts were kept' }, 'Kept'),
          h(
            'div',
            { class: 'track thin src' },
            ...kept.map((c) =>
              h('div', {
                class: 'seg kept',
                style: { left: `${(c.in / srcDur) * 100}%`, width: `${((c.out - c.in) / srcDur) * 100}%` },
                title: `${fmt(c.in)} to ${fmt(c.out)} of ${main}`,
              })
            )
          )
        )
      );
    lanes.push(
      h(
        'div',
        { class: 'lane' },
        h('span', {}, 'Cut'),
        h(
          'div',
          { class: 'track tall', id: 'cutTrack' },
          ...edit.clips.map((c) =>
            seg(
              'clip' + (typeof c.zoom === 'object' ? ' push' : c.zoom > 1.01 ? ' zoom' : ''),
              c.t0,
              c.t1 - c.t0,
              c.id,
              `${c.id}: ${fmt(c.in)}–${fmt(c.out)} of ${c.src}${c.note ? ' · ' + c.note : ''}`
            )
          )
        )
      )
    );
  }
  if (edit.overlays.length || edit.titles.length)
    lanes.push(
      h(
        'div',
        { class: 'lane' },
        h('span', {}, 'Pictures'),
        h(
          'div',
          { class: 'track' },
          ...edit.overlays.map((o) => seg('ov', o.at, o.dur, o.src, `${o.src} (${o.layout})`)),
          ...edit.titles.map((t) => seg('title', t.at, t.dur, t.text, 'Title: ' + t.text))
        )
      )
    );
  const caps = state.liveEdit ? [] : v?.captions || [];
  if (caps.length)
    lanes.push(
      h(
        'div',
        { class: 'lane' },
        h('span', {}, 'Words'),
        h('div', { class: 'track' }, ...caps.map((c) => seg('cap', c.at, c.dur, c.parts.map((p) => p.text).join(' '))))
      )
    );
  const notes = state.project.notes.filter((n) => (n.t !== null || n.range) && (!v || n.version === v.id));
  const sel = h(
    'div',
    { class: 'track notesel', id: 'noteTrack', title: 'Drag here to select the part of the video a note is about' },
    ...notes.map((n) =>
      n.range
        ? h('div', {
            class: 'seg nrange ' + n.status,
            style: { left: pct(n.range[0]), width: pct(n.range[1] - n.range[0]) },
            title: n.text,
          })
        : h('div', { class: `pin ${n.status} ${n.kind || ''}`, style: { left: pct(Math.min(n.t, D)) }, title: n.text })
    ),
    state.range
      ? h('div', {
          class: 'seg nrange new',
          style: { left: pct(state.range[0]), width: pct(state.range[1] - state.range[0]) },
        })
      : null
  );
  lanes.push(h('div', { class: 'lane' }, h('span', {}, 'Notes'), sel));
  const wrap = h('div', { class: 'tl-wrap' }, h('div', { class: 'playhead' }), ...lanes);
  // Click anywhere to jump. Drag on the Notes lane to select a stretch for a note.
  let drag = null;
  const at = (e) => {
    const r = sel.getBoundingClientRect();
    return Math.min(D, Math.max(0, ((e.clientX - r.left) / r.width) * D));
  };
  sel.addEventListener('pointerdown', (e) => {
    sel.setPointerCapture(e.pointerId);
    drag = at(e);
    video()?.pause();
  });
  sel.addEventListener('pointermove', (e) => {
    if (drag === null) return;
    const t = at(e);
    if (Math.abs(t - drag) > 0.15) {
      state.range = [Math.min(drag, t), Math.max(drag, t)];
      const el = $('.nrange.new', sel) || sel.appendChild(h('div', { class: 'seg nrange new' }));
      el.style.left = pct(state.range[0]);
      el.style.width = pct(state.range[1] - state.range[0]);
    }
  });
  sel.addEventListener('pointerup', (e) => {
    if (drag === null) return;
    const t = at(e);
    const start = drag;
    drag = null;
    if (Math.abs(t - start) <= 0.15) {
      state.range = null;
      seek(t);
      paintTimeline();
    } else {
      seek(state.range[0]);
      state.pinned = true;
      $('#noteText')?.focus();
    }
    paintTools();
  });
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('#noteTrack')) return;
    const r = $('#cutTrack').getBoundingClientRect();
    if (e.clientX >= r.left) seek(((e.clientX - r.left) / r.width) * D);
  });
  box.replaceChildren(
    wrap,
    h(
      'div',
      { class: 'tl-foot' },
      h('span', { id: 'tlNow' }, fmt(video()?.currentTime || 0)),
      h('span', {}, scenes ? `${scenes.length} scenes` : state.keptText || ''),
      h('span', {}, fmt(D))
    )
  );
  onTime();
}

function paintNotes() {
  const box = $('#notes');
  if (!box) return;
  const notes = [...state.project.notes].sort((a, b) =>
    a.status === b.status ? (b.at || '').localeCompare(a.at || '') : a.status === 'open' ? -1 : 1
  );
  const jump = (n) => {
    if (n.version && n.version !== state.versionId && state.project.versions.some((v) => v.id === n.version)) {
      state.versionId = n.version;
      paintEditor();
    }
    state.focusNote = n.id;
    if (n.range) seek(n.range[0]);
    else if (n.t !== null) seek(n.t);
    placeMarks();
  };
  box.replaceChildren(
    ...(notes.length
      ? notes.map((n) =>
          h(
            'div',
            { class: `note ${n.status} ${n.kind || ''}`, onclick: () => jump(n) },
            h(
              'div',
              { class: 'meta' },
              n.kind === 'love' ? icon('heart', 13) : n.kind === 'dislike' ? icon('down', 13) : null,
              h(
                'span',
                { class: 'when' },
                n.range ? `${fmt(n.range[0])}–${fmt(n.range[1])}` : n.t !== null ? fmt(n.t) : 'whole video'
              ),
              n.region ? h('span', { title: 'About a marked part of the picture' }, icon('area', 13)) : null,
              n.scope === 'style'
                ? h('span', { class: 'tag-style', title: 'A rule for every future video' }, icon('always', 13))
                : null,
              n.status === 'applied' ? h('span', {}, `done in ${n.applied_in || ''}`) : null,
              ib('x', 'Delete this note', {
                class: 'ib x',
                onclick: async (e) => {
                  e.stopPropagation();
                  await api(`/projects/${state.project.id}/notes/${n.id}`, { method: 'DELETE' }).catch(fail);
                  await reload();
                },
              })
            ),
            h('p', {}, n.text)
          )
        )
      : [
          h(
            'div',
            { class: 'empty' },
            'Watch the cut. Stop where something is off and say it.',
            h('br'),
            h('br'),
            '"I repeat myself here." "Punch in." "Captions bigger, always."'
          ),
        ])
  );
  paintSend();
  paintTabs();
}

// ---------- the note box ----------

function buildComposer() {
  const box = $('#composer');
  const ta = h('textarea', { id: 'noteText', placeholder: 'Say or type what should change…', rows: 1 });
  const grow = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(160, ta.scrollHeight) + 'px';
  };
  ta.addEventListener('input', grow);
  ta.addEventListener('focus', () => video()?.pause());
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  const mic = SR
    ? h(
        'button',
        {
          class: 'mic',
          type: 'button',
          title: 'Speak your note',
          'aria-label': 'Speak your note',
          onclick: () => {
            if (rec) return rec.stop();
            rec = new SR();
            rec.lang = navigator.language || 'en-US';
            rec.interimResults = true;
            rec.continuous = true;
            const base = ta.value ? ta.value.trimEnd() + ' ' : '';
            video()?.pause();
            rec.onresult = (e) => {
              ta.value = base + [...e.results].map((r) => r[0].transcript).join(' ');
              grow();
            };
            rec.onend = () => {
              rec = null;
              mic.classList.remove('on');
              mic.replaceChildren(icon('mic', 20));
              ta.focus();
            };
            rec.onerror = (e) => {
              if (e.error !== 'no-speech' && e.error !== 'aborted')
                toast(
                  e.error === 'not-allowed'
                    ? 'Allow the microphone for this page to speak your notes.'
                    : 'Microphone: ' + e.error,
                  true
                );
            };
            try {
              rec.start();
              mic.classList.add('on');
              mic.replaceChildren(icon('stop', 18));
            } catch {
              rec = null;
            }
          },
        },
        icon('mic', 20)
      )
    : null;
  const add = async (kind = 'note') => {
    const text = ta.value.trim();
    if (!text && kind === 'note') return false;
    rec?.stop();
    try {
      await api(`/projects/${state.project.id}/notes`, {
        method: 'POST',
        body: {
          text,
          kind,
          t: state.pinned && video() ? video().currentTime : null,
          range: state.range,
          region: state.region,
          version: state.versionId,
          scope: state.scope,
        },
      });
      ta.value = '';
      grow();
      state.scope = 'video';
      state.range = state.region = null;
      state.marking = null;
      state.drawing = false;
      await reload();
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };
  state.addNote = add;
  ta.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape' && video()) {
      // Back to watching: leave the box and play on.
      e.preventDefault();
      ta.blur();
      video()
        .play()
        .catch(() => {});
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && video() && !ta.value.trim()) {
      // Enter on an empty box resumes playback.
      e.preventDefault();
      video()
        .play()
        .catch(() => {});
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      await add();
      sendNotes();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      add();
    }
  });
  box.replaceChildren(
    h('div', { class: 'where', id: 'where' }),
    h('div', { class: 'inputrow' }, ta, mic),
    h('div', { class: 'tools', id: 'ntools' }),
    h(
      'button',
      {
        class: 'btn primary send',
        id: 'sendBtn',
        type: 'button',
        onclick: async () => {
          await add();
          sendNotes();
        },
      },
      ''
    ),
    h(
      'div',
      { class: 'hint' },
      h(
        'span',
        {},
        'Pause and type · ',
        h('kbd', {}, 'Enter'),
        ' pins it · ',
        h('kbd', {}, 'Esc'),
        ' plays on · ',
        h('kbd', {}, 'Ctrl'),
        ' ',
        h('kbd', {}, 'Enter'),
        ' sends all'
      ),
      state.app?.active ? aiControls() : null
    )
  );
  paintTools();
}

function paintWhere() {
  const where = $('#where');
  if (!where) return;
  const has = Boolean(video());
  const t = video()?.currentTime || 0;
  const bits = [];
  if (state.marking !== null) bits.push(`from ${fmt(state.marking)} to…`);
  else if (state.range) bits.push(`${fmt(state.range[0])} – ${fmt(state.range[1])}`);
  else if (state.pinned && has) bits.push(`at ${fmt(t)}`);
  else bits.push('whole video');
  if (state.region) bits.push('the marked part of the picture');
  if (state.scope === 'style') bits.push('every future video');
  where.textContent = bits.join(' · ');
  where.classList.toggle('strong', Boolean(state.range || state.region || state.scope === 'style'));
}

function paintTools() {
  const box = $('#ntools');
  if (!box) return;
  const has = Boolean(video());
  const tool = (name, label, on, onclick, cls = '') =>
    ib(name, label, {
      class: 'ib tool' + (on ? ' on' : '') + cls,
      'aria-pressed': String(Boolean(on)),
      onclick,
      disabled: !has && name !== 'always',
    });
  const now = () => video()?.currentTime || 0;
  box.replaceChildren(
    tool(
      'clock',
      state.pinned
        ? 'This note is about this moment. Click to make it about the whole video.'
        : 'This note is about the whole video. Click to pin it to this moment.',
      state.pinned,
      () => {
        state.pinned = !state.pinned;
        if (!state.pinned) {
          state.range = null;
          state.marking = null;
        }
        paintTools();
        paintTimeline();
      }
    ),
    tool(
      'range',
      state.marking !== null
        ? 'Click again where the part ends'
        : 'Select a part: click where it starts, play or scrub, click again where it ends. Or drag on the Notes line under the video.',
      Boolean(state.range) || state.marking !== null,
      () => {
        if (state.range) state.range = null;
        else if (state.marking === null) {
          state.marking = now();
          toast('Start marked. Play or scrub to the end of the part, then click again.');
        } else {
          if (Math.abs(now() - state.marking) > 0.15)
            state.range = [Math.min(state.marking, now()), Math.max(state.marking, now())];
          state.marking = null;
          state.pinned = true;
        }
        paintTools();
        paintTimeline();
      }
    ),
    tool('area', 'Point at something: draw a box on the picture', state.drawing || Boolean(state.region), () => {
      if (state.region || state.drawing) {
        state.region = null;
        state.drawing = false;
      } else {
        state.drawing = true;
        video()?.pause();
      }
      placeMarks();
      paintTools();
    }),
    tool(
      'always',
      state.scope === 'style'
        ? 'A rule for every future video. Click for this video only.'
        : 'Make this note a rule for every future video',
      state.scope === 'style',
      () => {
        state.scope = state.scope === 'style' ? 'video' : 'style';
        paintTools();
      }
    ),
    h('span', { class: 'spacer' }),
    tool(
      'down',
      'I do not like this (one tap; add words if you want)',
      false,
      () => state.addNote('dislike'),
      ' react'
    ),
    tool('heart', 'I love this: keep it and do more like it', false, () => state.addNote('love'), ' react love')
  );
  paintWhere();
}

function paintSend() {
  const b = $('#sendBtn');
  if (!b) return;
  const open = state.project.notes.filter((n) => n.status === 'open').length;
  const has = state.project.versions.length > 0;
  b.disabled = state.running || !has;
  b.replaceChildren(
    icon('send', 16),
    state.running
      ? 'Working…'
      : !has
        ? 'Notes are sent after the first cut'
        : open
          ? `Send ${open} note${open === 1 ? '' : 's'}`
          : 'Send notes'
  );
}

function sendNotes() {
  if (state.running || !state.project.versions.length) return;
  if (!state.project.notes.some((n) => n.status === 'open')) return toast('Leave a note first: what should change?');
  if (!state.app.active) return connectDialog();
  run('revise');
}

async function run(action, body = {}) {
  try {
    askToNotify();
    state.events = [];
    await api(`/projects/${state.project.id}/run`, { method: 'POST', body: { action, ...body } });
    state.running = true;
    if (!state.started || Date.now() - state.started > 5000) {
      state.started = Date.now();
      state.eta = null;
    }
    paintPlayer();
    paintSend();
  } catch (err) {
    fail(err);
  }
}

async function reload() {
  await loadProject(state.project.id, true);
  paintEditor();
}

// ---------- right column ----------

function paintTabs() {
  const box = $('#tabs');
  if (!box) return;
  const issues = currentVersion()?.check?.findings.filter((f) => f.level !== 'info').length || 0;
  const open = state.project.notes.filter((n) => n.status === 'open').length;
  const go = (id) => {
    state.tab = id;
    paintTabs();
    paintPane();
  };
  const tab = (id, label, n) =>
    h(
      'button',
      { class: 'tab', role: 'tab', 'aria-selected': String(state.tab === id), onclick: () => go(id) },
      label,
      n ? h('span', { class: 'n' }, n) : null
    );
  const side = (id, name, label, n) =>
    h(
      'button',
      {
        class: 'ib sidebtn' + (state.tab === id ? ' on' : ''),
        type: 'button',
        title: label,
        'aria-label': label,
        'aria-pressed': String(state.tab === id),
        onclick: () => go(state.tab === id ? 'notes' : id),
      },
      icon(name, 17),
      n ? h('span', { class: 'dotn' }, n) : null
    );
  box.replaceChildren(
    tab('notes', 'Notes', open),
    tab('editor', 'Chat'),
    h('span', { class: 'spacer' }),
    side('check', 'gauge', 'The check: what was measured in this version', issues),
    side('style', 'palette', 'Your style'),
    side('media', 'folder', 'Files')
  );
  const t = state.tab;
  $('#notes').hidden = t !== 'notes';
  $('#composer').hidden = t !== 'notes';
  $('#pane').hidden = t === 'notes';
  $('#chatbox').hidden = t !== 'editor';
}

function buildChatbox() {
  const input = h('input', { type: 'text', placeholder: 'Ask or tell the editor…' });
  const send = async () => {
    const message = input.value.trim();
    if (!message || state.running) return;
    if (!state.project.versions.length) return toast('Make the first version, then tell the editor what to change.');
    if (!state.app.active) return connectDialog();
    input.value = '';
    state.project.chat.push({ role: 'you', text: message });
    paintPane();
    await run('revise', { message });
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && send());
  $('#chatbox').replaceChildren(input, ib('send', 'Send', { class: 'ib sendchat', onclick: send }));
}

function paintPane() {
  const box = $('#pane');
  if (!box || state.tab === 'notes') return;
  const p = state.project;
  const v = currentVersion();
  if (state.tab === 'editor') {
    fill(
      box,
      ...(p.chat.length
        ? p.chat.map((m) =>
            h(
              'div',
              { class: `msg ${m.role === 'you' ? 'you' : ''} ${m.error ? 'error' : ''}` },
              h('div', { class: 'who' }, m.role === 'you' ? 'You' : 'Editor', m.version ? ` · ${m.version}` : ''),
              h('p', {}, m.text),
              m.spine
                ? h(
                    'dl',
                    { class: 'spine' },
                    ...Object.entries(m.spine)
                      .filter(([, val]) => val)
                      .flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, String(val))])
                  )
                : null,
              ...(m.lessons || []).map((l) => h('div', { class: 'lesson' }, 'Learned for your style: ', l.rule)),
              m.asks?.length
                ? h('div', { class: 'asks' }, h('b', {}, 'Needs you'), ...m.asks.map((a) => h('div', {}, a)))
                : null
            )
          )
        : [
            h(
              'div',
              { class: 'empty' },
              'The editor explains each version here: what it kept, what it removed and why, and what it needs from you.'
            ),
          ]),
      v?.script
        ? h('details', { class: 'script' }, h('summary', {}, 'The script of this version'), h('p', {}, v.script))
        : null
    );
    box.scrollTop = box.scrollHeight;
  } else if (state.tab === 'check') {
    if (!v?.check)
      return box.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          'Every version is checked after it renders: the opening, cuts inside words, dead air, captions too fast to read, loudness.'
        )
      );
    const c = v.check;
    box.replaceChildren(
      h(
        'div',
        { class: 'facts' },
        h('div', { class: 'fact' }, h('b', {}, fmt(c.stats.duration)), h('small', {}, 'length')),
        h('div', { class: 'fact' }, h('b', {}, c.measured?.lufs ?? '–'), h('small', {}, 'LUFS')),
        h('div', { class: 'fact' }, h('b', {}, c.stats.words_per_minute || '–'), h('small', {}, 'words / min'))
      ),
      ...(c.findings.length
        ? c.findings.map((f) =>
            h(
              'button',
              { class: 'finding', onclick: () => f.t !== undefined && seek(f.t) },
              h('span', { class: 'lv ' + f.level }),
              h('span', {}, f.message, h('small', {}, `${f.t !== undefined ? fmt(f.t) + ' · ' : ''}rule ${f.rule}`))
            )
          )
        : [h('div', { class: 'empty' }, 'Nothing found. Watch it once with sound and once muted before you post.')]),
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          { class: 'link', onclick: () => docDialog('CRAFT.md', 'What makes a cut good') },
          'The rules behind these checks'
        )
      )
    );
  } else if (state.tab === 'style') paintStyle(box);
  else if (state.tab === 'media') paintMedia(box);
}

function paintStyle(box) {
  const p = state.project;
  const s = p.style;
  const nameInput = h('input', {
    type: 'text',
    placeholder: 'Name your style',
    value:
      s.raw.title && !state.app.styles.some((x) => x.origin === 'starter' && x.title === s.raw.title)
        ? s.raw.title
        : '',
  });
  const save = async (lock) => {
    if (!nameInput.value.trim()) return nameInput.focus();
    try {
      const { id } = await api(`/projects/${p.id}/style/save`, {
        method: 'POST',
        body: { name: nameInput.value.trim(), lock },
      });
      await refreshApp();
      toast(
        lock ? `Locked as "${id}". It can now run on its own.` : `Saved as "${id}". It is offered for every new video.`
      );
    } catch (err) {
      fail(err);
    }
  };
  const lessons = s.lessons
    .split('\n')
    .filter((l) => /^\|/.test(l) && !/^\|\s*(Date|---)/.test(l))
    .map((l) =>
      l
        .split('|')
        .map((x) => x.trim())
        .filter(Boolean)
    );
  // Brand: a colour and a logo, kept in the style. The colour wins over each video's own palette; the logo is drawn in
  // the scenes and graphics.
  const hex = (c) => (/^#[0-9a-f]{6}/i.test(String(c)) ? String(c).slice(0, 7) : '#ffd23f');
  const accent = h('input', {
    type: 'color',
    value: hex(s.raw.brand?.accent || s.values.captions.accent),
    title: 'Accent colour',
  });
  const images = Object.keys(p.media).filter((n) => p.media[n].kind === 'image');
  const logo = h(
    'select',
    {},
    h('option', { value: '' }, 'No logo'),
    ...images.map((n) => h('option', { value: n, selected: s.raw.brand?.logo === n }, n))
  );
  const saveBrand = async () => {
    const raw = structuredClone(s.raw);
    raw.captions = { ...(raw.captions || {}), accent: accent.value };
    raw.scenes = { ...(raw.scenes || {}), theme: { ...(raw.scenes?.theme || {}), accent: accent.value } };
    raw.brand = { ...(raw.brand || {}), accent: accent.value, logo: logo.value || null };
    try {
      await api(`/projects/${p.id}/style`, { method: 'PUT', body: { raw } });
      toast('Saved. It shows from the next version.');
      await reload();
    } catch (err) {
      fail(err);
    }
  };
  accent.addEventListener('change', saveBrand);
  logo.addEventListener('change', saveBrand);
  box.replaceChildren(
    h('span', { class: 'label' }, 'Brand'),
    h('div', { class: 'brand' }, h('label', {}, accent, h('span', {}, 'Accent')), h('label', { class: 'grow' }, logo)),
    h(
      'p',
      { class: 'tip', style: { margin: '6px 0 16px' } },
      images.length
        ? 'Fonts, more colours and layout: just tell the editor ("use our green, Montserrat for titles").'
        : 'Add your logo in Media to use it. Fonts and colours: just tell the editor.'
    ),
    h(
      'div',
      { class: 'kv' },
      h('span', {}, 'Frame'),
      h('b', {}, `${s.values.format.width}×${s.values.format.height} @ ${s.values.format.fps}`),
      h('span', {}, 'Pace'),
      h('b', {}, `a change every ${s.values.pace.max_still}s`),
      h('span', {}, 'Captions'),
      h(
        'b',
        {},
        s.values.captions.enabled
          ? `${s.values.captions.max_words} words${s.values.captions.uppercase ? ', upper case' : ''}`
          : 'off'
      ),
      h('span', {}, 'Feeling'),
      h('b', {}, s.values.feeling || '–')
    ),
    h('span', { class: 'label' }, `What it has learned (${lessons.length})`),
    ...(lessons.length
      ? lessons.map((l) =>
          h('div', { class: 'note' }, h('p', {}, l[2] || l[1]), h('p', { class: 'said' }, `You said: ${l[1]}`))
        )
      : [
          h(
            'div',
            { class: 'empty' },
            'Notes you mark for every future video, and things you love, become rules here.'
          ),
        ]),
    h(
      'div',
      { class: 'stack' },
      h('span', { class: 'label' }, 'Keep this style'),
      nameInput,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', onclick: () => save(false) }, 'Save'),
        h(
          'button',
          { class: 'btn primary', title: 'Locked means: good enough to run without you', onclick: () => save(true) },
          'Lock it'
        )
      ),
      h(
        'button',
        { class: 'link', onclick: () => docDialog('AUTOMATE.md', 'Automate a locked style') },
        'How to automate once it is locked'
      ),
      p.references.length ? h('span', { class: 'label', style: { marginTop: '10px' } }, 'References') : null,
      ...p.references.map((r) =>
        h(
          'div',
          { class: 'media-row' },
          h(
            'span',
            {},
            r.name,
            h(
              'small',
              {},
              `${r.analysis.duration}s · ${r.analysis.cuts_per_minute} cuts/min${r.analysis.words_per_minute ? ` · ${r.analysis.words_per_minute} wpm` : ''}${r.likes ? ' · ' + r.likes : ''}`
            )
          )
        )
      ),
      h(
        'button',
        { class: 'btn', disabled: state.running, onclick: () => (state.app.active ? run('style') : connectDialog()) },
        p.references.length ? 'Rewrite the style from my references' : 'Write the style from my description'
      )
    ),
    h('span', { class: 'label', style: { marginTop: '18px' } }, 'The style, in words'),
    md(s.doc)
  );
}

function paintMedia(box) {
  const p = state.project;
  const upload = async (files) => {
    for (const f of files) {
      toast(`Copying ${f.name}…`);
      await api(`/projects/${p.id}/media?name=${encodeURIComponent(f.name)}`, {
        method: 'PUT',
        body: f,
        raw: true,
      }).catch(fail);
    }
    await reload();
  };
  const input = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: 'video/*,image/*,audio/*',
    onchange: () => upload([...input.files]),
  });
  const zone = h(
    'div',
    { class: 'drop', role: 'button', tabindex: 0, onclick: () => input.click() },
    h('b', {}, 'Add footage, pictures, a logo, music'),
    h('br'),
    'Drop files or click',
    input
  );
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    upload([...e.dataTransfer.files]);
  });
  // Everything in the project, sorted by what it is for.
  const made = (n) =>
    /^(scenes-\d+\.mp4|narration-\d+\.wav|score-\d+\.wav|sfx-[\w-]+\.wav|music-made\.wav|music-[\w-]+-[0-9a-f]{6}\.mp3)$/.test(
      n
    );
  const groups = [
    ['Raw footage', []],
    ['Pictures and logo', []],
    ['Voice, music and sound', []],
    ['Made by the editor', []],
    ['Other', []],
  ];
  for (const [name, m] of Object.entries(p.media))
    groups[made(name) ? 3 : m.kind === 'video' ? 0 : m.kind === 'image' ? 1 : m.kind === 'audio' ? 2 : 4][1].push([
      name,
      m,
    ]);
  const row = ([name, m]) =>
    h(
      'div',
      { class: 'media-row' },
      h(
        'span',
        {},
        name,
        h(
          'small',
          {},
          m.error
            ? 'cannot be read'
            : `${m.duration ? fmt(m.duration) + ' · ' : ''}${m.width ? `${m.width}×${m.height} · ` : ''}${size(m.size)}${m.transcript ? ` · ${m.words} words heard` : ''}`
        )
      ),
      ib('x', 'Remove from the project', {
        class: 'ib x',
        // Removing deletes the project's copy, which may be the only one: the first click asks, the second removes.
        onclick: async (e) => {
          const btn = e.currentTarget;
          if (!btn.classList.contains('armed')) {
            btn.classList.add('armed');
            btn.title = btn.ariaLabel = `Click again to remove ${name} from this project`;
            toast(`Click the × again to remove ${name}. The project's copy is deleted.`);
            setTimeout(() => {
              btn.classList.remove('armed');
              btn.title = btn.ariaLabel = 'Remove from the project';
            }, 4000);
            return;
          }
          await api(`/projects/${p.id}/media/${encodeURIComponent(name)}`, { method: 'DELETE' }).catch(fail);
          await reload();
        },
      })
    );
  fill(
    box,
    zone,
    ...groups
      .filter(([, list]) => list.length)
      .flatMap(([title, list]) => [
        h('span', { class: 'label group' }, title, h('small', {}, String(list.length))),
        ...list.map(row),
      ]),
    p.references.length
      ? h('span', { class: 'label group' }, 'References', h('small', {}, String(p.references.length)))
      : null,
    ...p.references.map((r) =>
      h(
        'div',
        { class: 'media-row' },
        h(
          'span',
          {},
          r.name,
          h(
            'small',
            {},
            `${r.analysis.duration}s · ${r.analysis.cuts_per_minute} cuts/min${r.likes ? ' · ' + r.likes : ''}`
          )
        )
      )
    ),
    h('span', { class: 'label group' }, 'Versions', h('small', {}, String(p.versions.length))),
    ...p.versions.map((v) =>
      h(
        'div',
        { class: 'media-row' },
        h('span', {}, v.id, h('small', {}, `${fmt(v.edit.duration)}${v.final ? ' · final rendered' : ' · draft'}`)),
        v.final
          ? h(
              'a',
              { class: 'link', href: fileUrl(`versions/${v.id}/final.mp4`), download: `${p.name}-${v.id}.mp4` },
              'Download'
            )
          : null
      )
    ),
    h(
      'div',
      { class: 'stack' },
      h('span', { class: 'label' }, 'Your request'),
      h('div', { class: 'doc' }, p.brief || '(none given)'),
      h(
        'button',
        { class: 'link', onclick: toolsDialog },
        'Need b-roll, 3D, a better voice or generated shots? See Tools'
      )
    )
  );
}

// ---------- keys and routing ----------

document.addEventListener('keydown', (e) => {
  if (!state.project || !dialog.hidden) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  const vid = video();
  if (e.key === ' ' && vid) {
    e.preventDefault();
    vid.paused ? vid.play() : vid.pause();
  } else if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    $('#noteText')?.focus();
  } else if (e.key === 'ArrowLeft' && vid) seek(vid.currentTime - (e.shiftKey ? 5 : 1));
  else if (e.key === 'ArrowRight' && vid) seek(vid.currentTime + (e.shiftKey ? 5 : 1));
});
window.addEventListener('resize', () => state.project && onTime());

// Only the newest navigation paints: a slow earlier one must not draw over it.
let routeSeq = 0;
async function router() {
  const seq = ++routeSeq;
  closeMenu();
  await refreshApp();
  if (seq !== routeSeq) return;
  const m = location.hash.match(/^#\/p\/(.+)$/);
  if (m) return renderEditor(decodeURIComponent(m[1]));
  renderHome();
}
window.addEventListener('hashchange', () => router().catch(fail));
router().catch(fail);
