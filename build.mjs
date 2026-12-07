// Builds index.html from today's "Free Food & Refreshments" events on SBEngaged.
// Node 22, no dependencies. Usage: node build.mjs
import { writeFileSync } from 'node:fs';

const FEED = process.env.FEED_URL || 'https://sbengaged.stonybrook.edu/ical/stonybrook/ical_stonybrook.ics';
const TAG = 'Free Food & Refreshments';
const TZ = 'America/New_York';
const OUT = new URL('./index.html', import.meta.url);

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
    if (line === 'BEGIN:VEVENT') { ev = { categories: [] }; continue; }
    if (line === 'END:VEVENT') { if (ev) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    // NAME, optional ;PARAMS (quoted values may contain : or ;), then :VALUE
    const m = /^([A-Za-z-]+)((?:;(?:[^":;]|"[^"]*")*)*):(.*)$/.exec(line);
    if (!m) continue;
    const [, name, params, value] = m;
    switch (name.toUpperCase()) {
      case 'CATEGORIES': ev.categories.push(line); break;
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
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Food Finders</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0 auto;
    padding: 2.5rem 1.25rem;
    max-width: 40rem;
    font-family: system-ui, -apple-system, sans-serif;
    line-height: 1.5;
    color: #1a1a1a;
    background: #f0f0f3;
  }
  h1 { margin: 0; font-size: 1.5rem; font-weight: 700; }
  header p { margin: 0.25rem 0 1.75rem; color: #555; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.75rem; }
  .tags { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
  .live {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    background: #fdecec;
    color: #c22f2f;
    font-size: 0.8125rem;
    font-weight: 600;
  }
  .live::before { content: ''; width: 0.45rem; height: 0.45rem; border-radius: 50%; background: #d94040; }
  .ended { margin-top: 1.5rem; }
  .ended summary {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1.125rem;
    border: 1px solid #e4e4e8;
    border-radius: 0.75rem;
    color: #555;
    font-size: 0.9375rem;
    cursor: pointer;
    list-style: none;
    user-select: none;
  }
  .ended summary::-webkit-details-marker { display: none; }
  .ended summary::before { content: '\\25B8'; transition: transform 0.15s ease; }
  .ended[open] summary::before { transform: rotate(90deg); }
  .ended[open] summary { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
  .ended ul { margin-top: 0.75rem; }
  @media (min-width: 44rem) {
    body { max-width: 52rem; }
    ul { grid-template-columns: repeat(2, 1fr); }
  }
  @media (min-width: 64rem) {
    body { max-width: 72rem; }
    ul { grid-template-columns: repeat(3, 1fr); }
  }
  @media (min-width: 82rem) {
    body { max-width: 92rem; }
    ul { grid-template-columns: repeat(4, 1fr); }
  }
  .card {
    display: flex;
    flex-direction: column;
    padding: 1rem 1.125rem;
    background: #fff;
    border: 1px solid #e4e4e8;
    border-radius: 0.75rem;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.07);
    transition: box-shadow 0.15s ease, transform 0.15s ease;
  }
  .card:hover { box-shadow: 0 4px 12px rgb(0 0 0 / 0.1); transform: translateY(-1px); }
  .when {
    display: inline-block;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    background: #f0f0f0;
    color: #555;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .title { margin: 0; font-weight: 600; font-size: 1.0625rem; }
  .title a { color: inherit; text-decoration: none; }
  .title a:hover { text-decoration: underline; }
  .meta { margin: auto 0 0; padding-top: 0.375rem; font-size: 0.875rem; color: #555; }
  .dot { margin: 0 0.4em; color: #bbb; }
  .empty { color: #555; }
  footer { margin-top: 2.5rem; font-size: 0.8125rem; color: #777; }
  footer p { margin: 0.25rem 0; }
  @media (prefers-color-scheme: dark) {
    body { color: #e8e8e8; background: #16161a; }
    a { color: #9ecbff; }
    h1 { color: #f2f2f4; }
    header p { color: #9a9aa2; }
    .card { background: #1f1f24; border-color: #2c2c33; box-shadow: none; }
    .card:hover { border-color: #45454e; }
    .when { background: #2c2c33; color: #c9c9d1; }
    .live { background: #3b2327; color: #ff9d9d; }
    .live::before { background: #ff7a7a; }
    .ended summary { background: #1f1f24; border-color: #2c2c33; color: #9a9aa2; }
    .meta, footer { color: #9a9aa2; }
    .dot { color: #55555e; }
  }
</style>
</head>
<body>
<header>
<h1>Food Finders</h1>
<p>${headingFmt.format(now)}</p>
</header>
<main>
<noscript><p class="empty">Enable JavaScript to see today's events.</p></noscript>
<ul id="events"></ul>
<p class="empty" id="empty" hidden>No free food listed today.</p>
<details class="ended" id="ended" hidden>
<summary>Ended earlier today (<span id="ended-count">0</span>)</summary>
<ul id="ended-list"></ul>
</details>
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

function makeCard(e, now) {
  const start = new Date(e.start);
  const li = document.createElement('li');
  li.className = 'card';

  const tags = document.createElement('span');
  tags.className = 'tags';
  const when = document.createElement('span');
  when.className = 'when';
  const time = document.createElement('time');
  time.dateTime = e.start;
  const prefix = nyDay(start) === nyDay(now) ? '' : shortDayFmt.format(start) + ' ';
  time.textContent = prefix + timeFmt.format(start);
  when.append(time);
  tags.append(when);

  const live = start <= now && (!e.end || Date.parse(e.end) > now);
  if (live) {
    const badge = document.createElement('span');
    badge.className = 'live';
    badge.textContent = 'Live';
    tags.append(badge);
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

function renderEvents() {
  const now = new Date();
  const list = document.getElementById('events');
  const empty = document.getElementById('empty');
  const ended = document.getElementById('ended');
  const endedList = document.getElementById('ended-list');
  const active = [];
  const past = [];
  for (const e of EVENTS) {
    if (e.end && Date.parse(e.end) <= now) past.push(e);
    else active.push(e);
  }
  list.replaceChildren(...active.map((e) => makeCard(e, now)));
  list.hidden = active.length === 0;
  empty.hidden = active.length !== 0;
  ended.hidden = past.length === 0;
  document.getElementById('ended-count').textContent = past.length;
  endedList.replaceChildren(...past.map((e) => makeCard(e, now)));
}

renderEvents();
setInterval(renderEvents, 60000);
</script>
</body>
</html>
`;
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
  writeFileSync(OUT, render(events, now));
  console.log(`Parsed ${all.length} events; ${events.length} free-food event(s) today (${today}). Wrote index.html.`);
} catch (err) {
  console.error(`Error: ${err.message}. index.html was not changed.`);
  process.exitCode = 1;
}
