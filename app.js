// Food Finders mobile app: For You / Events / Map pages over dist/events.json (built by build.mjs).
'use strict';

const TZ = 'America/New_York';
const LS_FILTERS = 'ff-app-filters';
const GROUPS = [
  { key: 'area', label: 'Location', color: 'green' },
  { key: 'food', label: 'Food', color: 'terra' },
  { key: 'meal', label: 'Meal', color: 'terra' },
  { key: 'type', label: 'Event Type', color: 'orange' },
];
const MEAL_ORDER = ['Breakfast', 'Lunch', 'Dinner', 'Late Night'];

const $ = (sel) => document.querySelector(sel);
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
const longDateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

function load(key) {
  try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const state = {
  date: null,
  events: [],
  status: 'loading', // loading | ready | error
  tab: 'foryou',
  sub: null, // 'filters' when the filter page is open
  when: 'upcoming',
  query: '',
  filters: load(LS_FILTERS).filter((f) => typeof f === 'string' && f.includes(':')), // "group:value"
  saved: new Set(), // My Events starts empty each time the app opens
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
function svgUse(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', id);
  svg.append(use);
  return svg;
}
function plusIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M5 1v8M1 5h8');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.8');
  p.setAttribute('stroke-linecap', 'round');
  svg.append(p);
  return svg;
}

// ---- data helpers ----
const isPast = (e, now) => e.end != null && Date.parse(e.end) <= now;
const byId = (id) => state.events.find((e) => e.id === id);

function timeRange(e) {
  const start = new Date(e.start);
  let s = `${dayFmt.format(start)} ${timeFmt.format(start)}`;
  if (e.end) {
    const end = new Date(e.end);
    s += ` - ${dayKey(end) === dayKey(start) ? '' : dayFmt.format(end) + ' '}${timeFmt.format(end)}`;
  }
  return s;
}
// time on the data's day, with the date in front when it falls on another day
function shortTime(iso) {
  const d = new Date(iso);
  return (dayKey(d) === state.date ? '' : dayFmt.format(d) + ' ') + timeFmt.format(d);
}

function selectedIn(group) {
  return state.filters.filter((f) => f.startsWith(group + ':')).map((f) => f.slice(group.length + 1));
}
function matches(e) {
  for (const g of GROUPS) {
    const want = selectedIn(g.key);
    if (want.length && !want.some((v) => e.tags[g.key].includes(v))) return false;
  }
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  const hay = [e.name, e.host, e.location, ...GROUPS.flatMap((g) => e.tags[g.key])].join(' ').toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}
function chip(group, value) {
  const g = GROUPS.find((x) => x.key === group);
  return el('span', { class: `chip ${g ? g.color : 'orange'}` }, value);
}
function eventChips(e) {
  return GROUPS.flatMap((g) => e.tags[g.key].map((v) => chip(g.key, v)));
}

// ---- For You ----
function renderForYou() {
  $('#date').textContent = state.date ? longDateFmt.format(new Date(state.date + 'T12:00:00Z')) : ' ';
  const mine = [...state.saved].map(byId).filter(Boolean).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  $('#my-list').replaceChildren(...mine.map((e) => {
    const row = el('li', { class: 'my-row' },
      el('div', { class: 'my-time' }, shortTime(e.start), e.end ? el('br') : null, e.end ? 'to' : null, e.end ? el('br') : null, e.end ? shortTime(e.end) : null),
      el('div', { class: 'my-info' },
        el('p', { class: 'my-name' }, e.name),
        el('p', { class: 'my-loc' }, e.location || (e.url ? el('a', { href: e.url, target: '_blank', rel: 'noopener' }, 'Location on SBEngaged') : 'Location not listed')),
      ),
      el('button', { class: 'x-btn', type: 'button', 'aria-label': `Remove ${e.name} from My Events`, onclick: () => removeRow(row, e.id) }, 'x'),
    );
    return row;
  }));
}
function removeRow(row, id) {
  row.style.pointerEvents = 'none';
  const anim = row.animate(
    [{ opacity: 1, transform: 'none', height: row.offsetHeight + 'px' }, { opacity: 0, transform: 'translateX(2rem)', height: row.offsetHeight + 'px', offset: 0.55 }, { opacity: 0, transform: 'translateX(2rem)', height: '0px' }],
    { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 380, easing: 'cubic-bezier(.2,.75,.25,1)' },
  );
  setSaved(id, false);
  renderEvents();
  anim.finished.then(renderForYou, () => {});
}
function setSaved(id, on) {
  if (on) state.saved.add(id); else state.saved.delete(id);
}

// ---- Events ----
function renderCurrentFilters() {
  const chips = GROUPS.flatMap((g) => selectedIn(g.key).map((v) => chip(g.key, v)));
  $('#cur-filters').replaceChildren(...(chips.length ? chips : [el('span', { class: 'none' }, 'None')]));
}
function renderEvents(slideFrom) {
  const list = $('#ev-list');
  const now = Date.now();
  const past = state.when === 'past';
  let content;
  if (state.status !== 'ready') {
    content = [el('li', { class: 'empty' }, state.status === 'loading' ? 'Loading events...' : 'Couldn’t load events...')];
  } else {
    const inTab = state.events.filter((e) => isPast(e, now) === past);
    const shown = inTab.filter(matches);
    content = shown.length ? shown.map((e) => eventItem(e, past)) : [el('li', { class: 'empty' },
      inTab.length ? 'No events match your search...' : past ? 'No past events today...' : 'No more events today...')];
  }
  const keepScroll = slideFrom ? 0 : list.scrollTop;
  list.replaceChildren(...content);
  list.scrollTop = keepScroll;
  if (slideFrom) {
    list.classList.remove('from-left', 'from-right');
    void list.offsetWidth;
    list.classList.add(slideFrom === 'left' ? 'from-left' : 'from-right');
  }
}
function eventItem(e, past) {
  const on = state.saved.has(e.id);
  let btn = null;
  // past events can't be added; one already in My Events can still be removed
  if (!past || on) {
    btn = el('button', { class: 'add-btn' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': `${on ? 'Remove' : 'Add'} ${e.name} ${on ? 'from' : 'to'} My Events` }, plusIcon());
    btn.addEventListener('click', () => {
      const next = !state.saved.has(e.id);
      setSaved(e.id, next);
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-pressed', String(next));
      btn.setAttribute('aria-label', `${next ? 'Remove' : 'Add'} ${e.name} ${next ? 'from' : 'to'} My Events`);
      if (!next && past) btn.hidden = true;
      renderForYou();
    });
  }
  const thumb = el('div', { class: 'thumb', 'aria-hidden': 'true' });
  thumb.append(svgUse('#i-slice'));
  return el('li', { class: 'ev' },
    thumb,
    el('div', { class: 'ev-body' },
      el('p', { class: 'ev-name' }, e.name),
      el('div', { class: 'chips' }, ...eventChips(e)),
      el('p', { class: 'ev-when' }, timeRange(e)),
      e.url ? el('p', { class: 'ev-post' }, el('a', { href: e.url, target: '_blank', rel: 'noopener' }, 'SBEngaged Post')) : null,
    ),
    btn,
  );
}

// ---- Filters page ----
function renderFilterPage() {
  $('#fl-groups').replaceChildren(...GROUPS.map((g) => {
    const values = new Set([...state.events.flatMap((e) => e.tags[g.key]), ...selectedIn(g.key)]);
    const sorted = [...values].sort(g.key === 'meal' ? (a, b) => MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b) : (a, b) => a.localeCompare(b));
    const opts = sorted.map((v) => {
      const id = `${g.key}:${v}`;
      const b = el('button', { class: `fl-opt ${g.color}`, type: 'button', 'aria-pressed': String(state.filters.includes(id)) }, v);
      b.addEventListener('click', () => {
        const on = !state.filters.includes(id);
        state.filters = on ? [...state.filters, id] : state.filters.filter((f) => f !== id);
        save(LS_FILTERS, state.filters);
        b.setAttribute('aria-pressed', String(on));
        b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
        renderCurrentFilters();
        renderEvents();
      });
      return b;
    });
    return el('div', { class: 'fl-group' },
      el('h3', {}, g.label),
      opts.length ? el('div', { class: 'fl-opts' }, ...opts) : el('p', { class: 'empty' }, 'None today'));
  }));
}

// ---- pages and navigation ----
const TABS = ['foryou', 'events', 'map'];
function show(tab, sub = null) {
  const pageId = sub === 'filters' ? 'page-filters' : `page-${tab}`;
  const changed = state.tab !== tab || state.sub !== sub;
  state.tab = tab;
  state.sub = sub;
  for (const page of document.querySelectorAll('.page')) {
    const active = page.id === pageId;
    page.hidden = !active;
    if (active && changed) { page.classList.remove('enter'); void page.offsetWidth; page.classList.add('enter'); }
  }
  for (const btn of document.querySelectorAll('.nav-item')) {
    if (btn.dataset.tab === tab) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  }
  $('#nav-pill').style.transform = `translateX(${TABS.indexOf(tab) * 100}%)`;
  if (sub === 'filters') renderFilterPage();
}
for (const btn of document.querySelectorAll('.nav-item')) btn.addEventListener('click', () => show(btn.dataset.tab));
$('#add-more').addEventListener('click', () => show('events'));
$('#edit-filters').addEventListener('click', () => show('events', 'filters'));
$('#fl-done').addEventListener('click', () => show('events'));
$('#fl-clear').addEventListener('click', () => {
  state.filters = [];
  save(LS_FILTERS, state.filters);
  renderFilterPage();
  renderCurrentFilters();
  renderEvents();
});
$('#q').addEventListener('input', (ev) => { state.query = ev.target.value; renderEvents(); });
$('#q').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });

// ---- Upcoming / Past tab: swipe either way (or tap a dot) to switch ----
const whenTab = $('#when-tab');
const whenLabel = $('#when-label');
function setWhen(next, dir) { // dir: the way the content moves, 'left' or 'right'
  if (next === state.when) return;
  state.when = next;
  for (const d of document.querySelectorAll('.dot')) d.setAttribute('aria-pressed', String(d.dataset.when === next));
  const out = (dir === 'right' ? 1 : -1) * whenTab.offsetWidth / 2;
  const from = { transform: whenLabel.style.transform || 'none', opacity: whenLabel.style.opacity || '1' };
  // the old label slides out as a ghost copy while the new one slides in from the other side
  for (const g of whenTab.querySelectorAll('.ghost')) g.remove();
  for (const a of whenLabel.getAnimations()) a.cancel();
  const ghost = whenLabel.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('ghost');
  ghost.setAttribute('aria-hidden', 'true');
  whenLabel.after(ghost);
  ghost.animate([from, { transform: `translateX(${out}px)`, opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
    .finished.then(() => ghost.remove(), () => {});
  whenLabel.textContent = next === 'past' ? 'Past' : 'Upcoming';
  whenLabel.style.transform = '';
  whenLabel.style.opacity = '';
  whenLabel.animate([{ transform: `translateX(${-out}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: 60, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
  renderEvents(dir === 'right' ? 'left' : 'right');
}
const other = () => (state.when === 'upcoming' ? 'past' : 'upcoming');
let drag = null;
whenTab.addEventListener('pointerdown', (ev) => {
  if (ev.target.closest('.dot')) return;
  drag = { x: ev.clientX, dx: 0, id: ev.pointerId };
  whenTab.setPointerCapture(ev.pointerId);
});
whenTab.addEventListener('pointermove', (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  drag.dx = ev.clientX - drag.x;
  whenLabel.style.transform = `translateX(${drag.dx}px)`;
  whenLabel.style.opacity = String(1 - Math.min(Math.abs(drag.dx) / whenTab.offsetWidth, 0.7));
});
function endDrag(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  const { dx } = drag;
  drag = null;
  if (Math.abs(dx) > 40) {
    setWhen(other(), dx > 0 ? 'right' : 'left');
  } else {
    const from = whenLabel.style.transform || 'none';
    whenLabel.style.transform = '';
    whenLabel.style.opacity = '';
    whenLabel.animate([{ transform: from }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,1.35,.45,1)' });
  }
}
whenTab.addEventListener('pointerup', endDrag);
whenTab.addEventListener('pointercancel', endDrag);
whenTab.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') setWhen(other(), ev.key === 'ArrowRight' ? 'right' : 'left');
});
for (const d of document.querySelectorAll('.dot')) {
  d.addEventListener('click', () => setWhen(d.dataset.when, d.dataset.when === 'past' ? 'left' : 'right'));
}

// ---- custom scrollbars (mobile browsers hide native ones) ----
function scrollbar(wrap) {
  const view = wrap.querySelector(':scope > .scroll-view');
  const sb = wrap.querySelector(':scope > .sb');
  const thumb = sb.querySelector('.sb-thumb');
  const horizontal = sb.classList.contains('sb-x');
  const dims = () => horizontal
    ? { size: view.clientWidth, full: view.scrollWidth, pos: view.scrollLeft, track: sb.clientWidth }
    : { size: view.clientHeight, full: view.scrollHeight, pos: view.scrollTop, track: sb.clientHeight };
  function update() {
    const over = (horizontal ? view.scrollWidth - view.clientWidth : view.scrollHeight - view.clientHeight) > 1;
    sb.hidden = !over;
    if (!over) return;
    const { size, full, pos, track } = dims();
    const len = Math.max(track * size / full, 16);
    const off = (track - len) * Math.min(Math.max(pos / (full - size), 0), 1);
    thumb.style[horizontal ? 'width' : 'height'] = len + 'px';
    thumb.style.transform = horizontal ? `translateX(${off}px)` : `translateY(${off}px)`;
  }
  view.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(view);
  new MutationObserver(update).observe(view, { childList: true, subtree: true, characterData: true });
  thumb.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    thumb.setPointerCapture(ev.pointerId);
    const start = horizontal ? ev.clientX : ev.clientY;
    const startPos = horizontal ? view.scrollLeft : view.scrollTop;
    const move = (m) => {
      const { size, full, track } = dims();
      const len = Math.max(track * size / full, 16);
      const delta = ((horizontal ? m.clientX : m.clientY) - start) * (full - size) / Math.max(track - len, 1);
      if (horizontal) view.scrollLeft = startPos + delta; else view.scrollTop = startPos + delta;
    };
    const up = () => { thumb.removeEventListener('pointermove', move); thumb.removeEventListener('pointerup', up); thumb.removeEventListener('pointercancel', up); };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
    thumb.addEventListener('pointercancel', up);
  });
  update();
  return update;
}
const scrollUpdaters = [...document.querySelectorAll('.scroll-wrap')].map(scrollbar);
document.fonts?.ready.then(() => scrollUpdaters.forEach((u) => u()));

// ---- data ----
function renderAll() {
  renderForYou();
  renderCurrentFilters();
  renderEvents();
  if (state.sub === 'filters') renderFilterPage();
}
async function loadEvents() {
  try {
    const res = await fetch('events.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.date = data.date;
    state.events = Array.isArray(data.events) ? data.events : [];
    state.status = 'ready';
    // My Events holds today's events only: drop saved events that are no longer listed
    const ids = new Set(state.events.map((e) => e.id));
    state.saved = new Set([...state.saved].filter((id) => ids.has(id)));
  } catch {
    if (state.status !== 'ready') state.status = 'error';
  }
  renderAll();
}

try { localStorage.removeItem('ff-app-saved'); } catch {} // clear My Events saved by earlier versions
show('foryou');
renderAll();
loadEvents();
setInterval(renderAll, 60000); // move events from Upcoming to Past as they end
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.date && dayKey(new Date()) !== state.date) loadEvents();
});
if ('serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
