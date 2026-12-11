// Builds the site into dist/ from today's "Free Food & Refreshments" events on SBEngaged.
// Node 22, no dependencies. Usage: node build.mjs
import { writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';

const FEED = process.env.FEED_URL || 'https://sbengaged.stonybrook.edu/ical/stonybrook/ical_stonybrook.ics';
const TAG = 'Free Food & Refreshments';
const TZ = 'America/New_York';
const ROOT = new URL('.', import.meta.url);
const DIST = new URL('./dist/', import.meta.url);
const OUT = new URL('./dist/index.html', import.meta.url);

const fmt = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...opts });
const nyDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const timeFmt = fmt({ hour: 'numeric', minute: '2-digit' });
const shortDayFmt = fmt({ month: 'short', day: 'numeric' });
const headingFmt = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const updatedFmt = fmt({ year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const unescape = (s) => s.replace(/\\([\\;,])/g, '$1');
const parseUtc = (s) => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s || '');
  return m ? new Date(Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6])) : null;
};

async function download() {
  const res = await fetch(FEED, { redirect: 'follow' });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Download failed: HTTP ${res.status}`); }
  const text = await res.text();
  if (!text.includes('BEGIN:VEVENT')) throw new Error('Feed contains no BEGIN:VEVENT');
  return text;
}

function parse(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = { categories: [], cg: {} }; continue; }
    if (line === 'END:VEVENT') { if (ev) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    // NAME, optional ;PARAMS (quoted values may contain : or ;), then :VALUE
    const m = /^([A-Za-z-]+)((?:;(?:[^":;]|"[^"]*")*)*):(.*)$/.exec(line);
    if (!m) continue;
    const [, name, params, value] = m;
    switch (name.toUpperCase()) {
      case 'CATEGORIES': {
        ev.categories.push(line);
        // CampusGroups labels each line, e.g. CATEGORIES;X-CG-CATEGORY=event_tags: Free Food & Refreshments,Social
        const kind = (/X-CG-CATEGORY=([^;:]*)/i.exec(params) || [])[1];
        if (kind) (ev.cg[kind.toLowerCase()] ||= []).push(...value.split(/(?<!\\),/).map((v) => unescape(v).trim()).filter(Boolean));
        break;
      }
      case 'UID': ev.uid = value.trim(); break;
      case 'DESCRIPTION': ev.description = unescape(value); break;
      case 'SUMMARY': ev.name = unescape(value).trim(); break;
      case 'LOCATION': ev.location = unescape(value).trim(); break;
      case 'URL': ev.url = value.trim(); break;
      case 'DTSTART': ev.start = parseUtc(value.trim()); break;
      case 'DTEND': ev.end = parseUtc(value.trim()); break;
      case 'ORGANIZER': ev.host = unescape((/CN="([^"]*)"/i.exec(params) || /CN=([^;]*)/i.exec(params) || [])[1] || '').trim(); break;
    }
  }
  return events;
}

function cleanLocation(loc) {
  if (!loc || /^sign in to download the location$/i.test(loc)) return '';
  return loc.replace(/,\s*United States$/i, '').trim();
}

function render(events, now) {
  const data = events.map((e) => ({
    name: e.name || 'Untitled event',
    url: e.url || '',
    location: cleanLocation(e.location),
    host: e.host || '',
    start: e.start.toISOString(),
    end: e.end ? e.end.toISOString() : null,
  }));
  const darkVars = [
    '--bg: #1d1916',
    '--card: #282220',
    '--border: #3c342e',
    '--text: #ece4d9',
    '--muted: #a4978a',
    '--pill: #372f29',
    '--strip: #4a4038',
    '--link: #e0936d',
    '--live: #f19070',
    '--live-strip: #d75e3c',
    '--fold: #38302a',
    '--doily: #332b25',
    '--receipt: #2a231c',
    '--grain: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix values=\'0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.025 0.025 0.025 0 0\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\'/%3E%3C/svg%3E")',
    '--napkin-grain: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix values=\'0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.025 0.025 0.025 0 0\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\'/%3E%3C/svg%3E")',
    '--weave: repeating-linear-gradient(0deg, rgb(255 255 255 / 0.02) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.02) 0 1px, transparent 1px 4px)',
    '--shadow: none',
  ].join('; ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Food Finders</title>
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="icon" href="icons/icon-192.png" type="image/png" sizes="192x192">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#f0e8da">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<style>
  :root {
    color-scheme: light dark;
    --bg: #f0e8da;
    --card: #fffefb;
    --border: #d9cbb4;
    --text: #241c12;
    --muted: #5f5344;
    --pill: #eadfc9;
    --strip: #cbb894;
    --link: #93431f;
    --live: #a02e17;
    --live-strip: #bf4423;
    --fold: #e6d9c1;
    --doily: #ddceb2;
    --receipt: #fdf6e2;
    --grain: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix values=\'0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.035 0.035 0.035 0 0\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\'/%3E%3C/svg%3E");
    --napkin-grain: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix values=\'0 0 0 0 0.33 0 0 0 0 0.26 0 0 0 0 0.17 0.07 0.07 0.07 0 0\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\'/%3E%3C/svg%3E");
    --weave: repeating-linear-gradient(0deg, rgb(88 60 30 / 0.018) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgb(88 60 30 / 0.018) 0 1px, transparent 1px 4px);
    --shadow: rgb(88 60 30 / 0.13);
  }
  @font-face {
    font-family: 'Bitter';
    font-style: normal;
    font-weight: 200 900;
    font-display: swap;
    src: url('fonts/bitter-latin-var.woff2') format('woff2');
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) { ${darkVars}; }
  }
  :root[data-theme="dark"] { ${darkVars}; }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body {
    margin: 0 auto;
    padding: 2.5rem 1.25rem;
    max-width: 40rem;
    font-family: system-ui, -apple-system, sans-serif;
    line-height: 1.5;
    color: var(--text);
    background-color: var(--bg);
    background-image: var(--grain), var(--weave);
  }
  .topline { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
  h1 { margin: 0; font-family: 'Bitter', Georgia, serif; font-size: 1.75rem; font-weight: 800; }
  .theme-btn {
    appearance: none;
    border: 1px solid var(--border);
    background: var(--card);
    border-radius: 999px;
    padding: 0.3rem 0.65rem;
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
  }
  header p { margin: 0.25rem 0 1.75rem; color: var(--muted); }
  a { color: var(--link); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.75rem; }
  .tags { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
  .stamp {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    display: inline-block;
    padding: 0.3rem 0.75rem;
    border: 2px dashed var(--live);
    border-radius: 0.75rem;
    color: var(--live);
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.08em;
  }
  .card.now .title { padding-right: 4.5rem; }
  /* on-air dot blinking inside the live stamp */
  .card.now .stamp::before {
    content: '';
    display: inline-block;
    width: 0.5rem;
    height: 0.5rem;
    margin-right: 0.4rem;
    border-radius: 50%;
    background: var(--live);
    vertical-align: baseline;
    animation: stamp-blink 1.6s steps(2, jump-none) infinite;
  }
  @keyframes stamp-blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.15; }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    * { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
  }
  .tabs {
    display: flex;
    gap: 1.5rem;
    margin-bottom: 0.375rem;
    border-bottom: 1px solid var(--border);
  }
  .doily {
    height: 8px;
    margin-bottom: 1rem;
    background-image: radial-gradient(circle 6px at 50% -2px, var(--doily) 5px, transparent 5.5px);
    background-size: 16px 8px;
    background-repeat: repeat-x;
  }
  .tab {
    appearance: none;
    border: 0;
    background: none;
    margin-bottom: -1px;
    padding: 0.5rem 0;
    border-bottom: 2px solid transparent;
    font-family: 'Bitter', Georgia, serif;
    font-size: 1rem;
    color: var(--muted);
    cursor: pointer;
  }
  .tab[aria-selected="true"] { color: var(--text); border-bottom-color: var(--text); font-weight: 600; }
  @media (min-width: 44rem) {
    body { max-width: 52rem; }
    ul { grid-template-columns: repeat(2, 1fr); }
  }
  @media (min-width: 64rem) {
    body { max-width: 72rem; }
    ul { grid-template-columns: repeat(3, 1fr); }
  }
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    padding: 1rem 1.125rem;
    background: var(--card);
    border: 1px solid var(--border);
    border-left: 4px solid var(--strip);
    border-radius: 0.75rem;
    box-shadow: 0 1px 3px var(--shadow);
    transition: box-shadow 0.15s ease, transform 0.15s ease;
  }
  .card:hover { box-shadow: 0 4px 12px var(--shadow); transform: translateY(-1px); }
  .card.now { border-left-color: var(--live-strip); }
  /* receipt card: perforated top edge and dashed check divider */
  .card.receipt { margin-top: 6px; background-color: var(--receipt); background-image: var(--grain); }
  .card.receipt::before {
    content: '';
    position: absolute;
    top: -5px;
    left: 12px;
    right: 12px;
    height: 10px;
    background-image: radial-gradient(circle 5px, var(--bg) 4px, transparent 4.5px);
    background-size: 20px 10px;
    background-position: center;
    background-repeat: repeat-x;
  }
  .card.receipt .tags { margin-bottom: 0.625rem; padding-bottom: 0.625rem; border-bottom: 1px dashed var(--border); }
  /* napkin card: folded corner, muted contents */
  .card.napkin {
    clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 0 100%);
    box-shadow: none;
    background-image: var(--napkin-grain), var(--weave);
  }
  .card.napkin::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    width: 18px;
    height: 18px;
    background: var(--fold);
    clip-path: polygon(0 0, 100% 100%, 0 100%);
  }
  .card.napkin .title { color: var(--muted); font-weight: 500; }
  .card.napkin:hover { transform: none; }
  .when {
    display: inline-block;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    background: var(--pill);
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .title { margin: 0; font-family: 'Bitter', Georgia, serif; font-weight: 600; font-size: 1.125rem; line-height: 1.35; }
  .title a { color: inherit; text-decoration: none; }
  .title a:hover { text-decoration: underline; }
  .meta { margin: auto 0 0; padding-top: 0.375rem; font-size: 0.875rem; color: var(--muted); }
  .dot { margin: 0 0.4em; color: var(--strip); }
  .empty { color: var(--muted); }
  footer { margin-top: 2.5rem; font-size: 0.8125rem; color: var(--muted); }
  footer p { margin: 0.25rem 0; }
</style>
</head>
<body>
<header>
<div class="topline">
<h1>🍽️ Food Finders</h1>
<button class="theme-btn" id="theme-toggle" type="button" aria-label="Toggle light and dark theme"></button>
</div>
<p>${headingFmt.format(now)}</p>
</header>
<main>
<nav class="tabs">
<button class="tab" id="tab-active" aria-selected="true">Today</button>
<button class="tab" id="tab-ended" aria-selected="false" hidden>Ended earlier today (<span id="ended-count">0</span>)</button>
</nav>
<div class="doily" aria-hidden="true"></div>
<noscript><p class="empty">Enable JavaScript to see today's events.</p></noscript>
<ul id="events"></ul>
<p class="empty" id="empty" hidden>No free food listed today.</p>
<section id="ended" hidden>
<ul id="ended-list"></ul>
</section>
</main>
<footer>
<p>Listed from events tagged Free Food &amp; Refreshments on SBEngaged. Last updated <time datetime="${now.toISOString()}">${updatedFmt.format(now)}</time>.</p>
</footer>
<script>
const EVENTS = ${JSON.stringify(data)};
const TZ = '${TZ}';
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const shortDayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
const nyDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

function makeCard(e, now, ended) {
  const start = new Date(e.start);
  const li = document.createElement('li');
  li.className = 'card ' + (ended ? 'napkin' : 'receipt');

  const tags = document.createElement('span');
  tags.className = 'tags';
  const when = document.createElement('span');
  when.className = 'when';
  const time = document.createElement('time');
  time.dateTime = e.start;
  const prefix = nyDay(start) === nyDay(now) ? '' : shortDayFmt.format(start) + ' ';
  time.textContent = prefix + timeFmt.format(start);
  when.append(time);
  if (e.end) {
    const end = new Date(e.end);
    const endPrefix = nyDay(end) === nyDay(start) ? '' : shortDayFmt.format(end) + ' ';
    const dash = document.createElement('span');
    dash.textContent = ' \u2013 ';
    const endTime = document.createElement('time');
    endTime.dateTime = e.end;
    endTime.textContent = endPrefix + timeFmt.format(end);
    when.append(dash, endTime);
  }
  tags.append(when);

  const live = !ended && start <= now && (!e.end || Date.parse(e.end) > now);
  if (live) {
    li.classList.add('now');
    const stamp = document.createElement('span');
    stamp.className = 'stamp';
    stamp.textContent = 'LIVE';
    li.append(stamp);
  }


  const title = document.createElement('p');
  title.className = 'title';
  if (e.url) {
    const a = document.createElement('a');
    a.href = e.url;
    a.textContent = e.name;
    title.append(a);
  } else {
    title.textContent = e.name;
  }

  const meta = document.createElement('p');
  meta.className = 'meta';
  const parts = [];
  if (e.location) {
    parts.push(e.location);
  } else if (e.url) {
    const a = document.createElement('a');
    a.href = e.url;
    a.textContent = 'Location on SBEngaged';
    parts.push(a);
  } else {
    parts.push('Location not listed');
  }
  if (e.host) parts.push(e.host);
  parts.forEach((part, i) => {
    if (i > 0) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.textContent = '\u00b7';
      meta.append(dot);
    }
    meta.append(part);
  });

  li.append(tags, title, meta);
  return li;
}

let selected = 'active';
const tabActive = document.getElementById('tab-active');
const tabEnded = document.getElementById('tab-ended');

function updateView() {
  const list = document.getElementById('events');
  const empty = document.getElementById('empty');
  const ended = document.getElementById('ended');
  tabActive.setAttribute('aria-selected', String(selected === 'active'));
  tabEnded.setAttribute('aria-selected', String(selected === 'ended'));
  list.hidden = selected !== 'active' || list.children.length === 0;
  empty.hidden = selected !== 'active' || list.children.length > 0;
  ended.hidden = selected !== 'ended';
}

function renderEvents() {
  const now = new Date();
  const active = [];
  const past = [];
  for (const e of EVENTS) {
    if (e.end && Date.parse(e.end) <= now) past.push(e);
    else active.push(e);
  }
  document.getElementById('events').replaceChildren(...active.map((e) => makeCard(e, now, false)));
  document.getElementById('ended-list').replaceChildren(...past.map((e) => makeCard(e, now, true)));
  document.getElementById('ended-count').textContent = past.length;
  tabEnded.hidden = past.length === 0;
  if (past.length === 0) selected = 'active';
  updateView();
}

tabActive.addEventListener('click', () => { selected = 'active'; updateView(); });
tabEnded.addEventListener('click', () => { selected = 'ended'; updateView(); });

const rootEl = document.documentElement;
const themeBtn = document.getElementById('theme-toggle');
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function theme() {
  return rootEl.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
}
function refreshThemeBtn() {
  themeBtn.textContent = theme() === 'dark' ? '\u2600\ufe0f' : '\ud83c\udf19';
  themeBtn.setAttribute('aria-label', theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}
let savedTheme = null;
try { savedTheme = localStorage.getItem('ff-theme'); } catch {}
if (savedTheme === 'light' || savedTheme === 'dark') rootEl.dataset.theme = savedTheme;
themeBtn.addEventListener('click', () => {
  const next = theme() === 'dark' ? 'light' : 'dark';
  rootEl.dataset.theme = next;
  try { localStorage.setItem('ff-theme', next); } catch {}
  refreshThemeBtn();
});
darkQuery.addEventListener('change', refreshThemeBtn);
refreshThemeBtn();

renderEvents();
setInterval(renderEvents, 60000);

if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
</script>
</body>
</html>
`;
}

// ---- Mobile app data (dist/events.json, read by app.js) ----
// Campus area from the listed location; first match wins, so East Campus (HSC) is checked before West.
const AREAS = [
  ['Southampton', /southampton|south hampton/i],
  ['East Campus', /\bHSC\b|health sciences? cent(er|re)|hospital|medical center|school of medicine|dental/i],
  ['West Campus', new RegExp([
    '\\bSAC\\b', 'student activities center', '\\bunion\\b', 'wang center', 'library', 'humanities', 'physics',
    'life sciences', 'earth and space', 'social and behavioral', 'career center', 'javits', 'frey hall', 'staller',
    'engineering', 'chemistry', 'harriman', 'pit stop', 'hillel', 'uniti', 'avram', 'fine arts', 'charles b\\.? wang',
    'west [a-i]? ?commons', 'west apartments', '\\b(roth|tabler|kelly|mendelsohn|roosevelt|h) (quad|community center)',
    '\\b(langmuir|benedict|o\'?neill|dreiser|eisenhower|dewey|cardozo|stimson|greeley|hendrix|toscanini|sanger|whitman|lauterbur|gershwin|ammann|schomburg|chapin|yang)\\b',
    '\\b(james|hand|gray|irving|keller|baruch|mount|hamilton|douglass|wagner) (hall|lounge|lobby|classroom|college)',
  ].join('|'), 'i')],
];
const FOODS = [
  ['Halal', /\bhalal\b/i],
  ['Kosher', /\bkosher\b/i],
  ['Vegetarian', /\bvegetarian\b/i],
  ['Vegan', /\bvegan\b/i],
  ['Gluten-Free', /gluten[\s-]?free/i],
];
const nyHour = (d) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(d));
function meal(start) {
  const h = nyHour(start);
  return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 21 ? 'Dinner' : 'Late Night';
}

function appEvent(e) {
  const location = cleanLocation(e.location);
  const text = `${e.name || ''}\n${e.description || ''}`;
  const area = AREAS.find(([, re]) => re.test(location));
  const types = [...new Set([...(e.cg.event_type || []), ...(e.cg.event_tags || [])])].filter((t) => t !== TAG);
  return {
    id: (/[?&]id=(\d+)/.exec(e.url || '') || [])[1] || e.uid || `${e.name}|${e.start.toISOString()}`,
    name: e.name || 'Untitled event',
    url: e.url || '',
    location,
    host: e.host || '',
    start: e.start.toISOString(),
    end: e.end ? e.end.toISOString() : null,
    tags: {
      area: area ? [area[0]] : [],
      food: FOODS.filter(([, re]) => re.test(text)).map(([label]) => label),
      meal: [meal(e.start)],
      type: types,
    },
  };
}

try {
  const now = new Date();
  const today = nyDay(now);
  const all = parse(await download());
  const events = all
    .filter((e) => e.start && e.categories.some((c) => c.includes(TAG)))
    .filter((e) => {
      const end = e.end && e.end > e.start ? new Date(e.end - 1) : e.start; // an event ending at midnight doesn't run the next day
      return nyDay(e.start) <= today && nyDay(end) >= today;
    })
    .sort((a, b) => a.start - b.start);
  // fresh dist/ on every successful build
  rmSync(new URL('./dist/', import.meta.url), { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  writeFileSync(OUT, render(events, now));
  writeFileSync(new URL('./dist/events.json', import.meta.url), JSON.stringify({ date: today, updated: now.toISOString(), events: events.map(appEvent) }));
  for (const asset of ['sw.js', 'manifest.webmanifest', 'icons', 'fonts', 'app.html', 'app.css', 'app.js']) {
    cpSync(new URL('./' + asset, ROOT), new URL('./dist/' + asset, ROOT), { recursive: true });
  }
  console.log(`Parsed ${all.length} events; ${events.length} free-food event(s) today (${today}). Wrote dist/.`);
} catch (err) {
  console.error(`Error: ${err.message}. dist/ was not changed.`);
  process.exitCode = 1;
}
