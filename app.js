import * as G from './core.js';
import * as HC from './handicap.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rd = Math.round;

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { courses: svg('M6 21V3l12 5-12 5'), rounds: svg('M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01'), bag: svg('M7 9h10v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM9 9V3M12 9V5M15 9V3M7 14h10'), stats: svg('M5 20v-7M12 20V4M19 20v-11'), menu: svg('M4 7h16M4 12h16M4 17h16'), prev: svg('M15 5l-7 7 7 7'), next: svg('M9 5l7 7-7 7'), close: svg('M6 6l12 12M18 6L6 18'), minus: svg('M6 12h12'), plus: svg('M6 12h12M12 6v12') };

// ---------- saved data (this phone only) ----------
const BAG = [['Driver', 230], ['3 Wood', 210], ['5 Wood', 195], ['4 Iron', 180], ['5 Iron', 170], ['6 Iron', 160], ['7 Iron', 150], ['8 Iron', 140], ['9 Iron', 130], ['Pitching Wedge', 115], ['Gap Wedge', 100], ['Sand Wedge', 85], ['Lob Wedge', 65]].map(([name, yd]) => ({ name, yd }));
const db = Object.assign({ bag: BAG, rounds: [], active: null, custom: [], pars: {}, ratings: {}, all: false, loc: null, auto: false }, read());
function read() { try { return JSON.parse(localStorage.getItem('freebirdie')) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem('freebirdie', JSON.stringify(db)); return true; } catch { toast('Could not save. Storage on this phone is full.'); return false; } }

let courses = [], tab = 'courses', query = '', online = null, busy = '';
const label = c => c.multi ? `${c.name} (${c.holes.length} holes${c.par ? ', par ' + c.par : ''})` : c.name;
const findCourse = id => courses.find(c => c.id === id);

let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

// Only the front layer can be reached by touch, keyboard or VoiceOver.
let back;
function layers() { const open = !$('#sheet').hidden, round = !$('#round').hidden; $('#round').inert = open; $('#page').inert = $('#tabs').inert = open || round; }
function sheet(html) {
  const el = $('#sheet'); if (el.hidden) back = document.activeElement;
  el.innerHTML = html; el.hidden = $('#shade').hidden = false; layers();
  const h = el.querySelector('h3'), head = document.createElement('div');
  h.id = 'sheet-title'; head.className = 'head'; h.before(head); head.append(h);
  head.insertAdjacentHTML('beforeend', `<button class="sq" data-a="close" aria-label="Close">${ICON.close}</button>`);
  el.scrollTop = 0; el.focus();
}
function close() { $('#sheet').hidden = $('#shade').hidden = true; layers(); back?.isConnected && back.focus(); }

// ---------- pages ----------
const TABS = { courses: 'Courses', rounds: 'Rounds', bag: 'My Bag', stats: 'Stats' };
function page() {
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-a="tab" data-v="${k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${ICON[k]}<span>${v}</span></button>`).join('');
  $('#page').innerHTML = { courses: coursesPage, rounds: roundsPage, bag: bagPage, stats: statsPage }[tab]();
}
function coursesPage() {
  const a = db.active;
  return `<h1>Courses</h1>
  ${a ? `<h2>Round in progress</h2><div class="card"><button class="row" data-a="resume"><span class="pair"><b>${esc(a.name)}</b><span class="dim sub">Hole ${a.holes[a.i].ref}, ${a.holes.filter(h => h.s).length} of ${a.holes.length} scored</span></span>${ICON.next}</button></div>` : ''}
  <div class="bar"><input id="q" type="search" placeholder="Search courses" aria-label="Search courses" value="${esc(query)}"><button class="btn" data-a="near">Near me</button></div>
  <div class="chips" role="group" aria-label="Which courses">${[['', 'Public'], ['1', 'All']].map(([v, l]) => `<button class="chip ${!!v === db.all ? 'on' : ''}" aria-pressed="${!!v === db.all}" data-a="filter" data-v="${v}">${l}</button>`).join('')}</div>
  <div id="list">${courseList()}</div>
  <p class="small">Course maps © OpenStreetMap contributors. Imagery and elevation: USGS.</p>`;
}
function courseList() {
  const q = query.trim().toLowerCase();
  let cs = courses.filter(c => (q || db.all || c.access !== 'private') && `${label(c)} ${c.county || ''}`.toLowerCase().includes(q)).map(c => ({ c, mi: db.loc ? G.dist(db.loc, c.at) / 1609.34 : null }));
  cs.sort((x, y) => db.loc ? x.mi - y.mi : x.c.name.localeCompare(y.c.name));
  const item = ({ c, mi }) => `<button class="row" data-a="setup" data-v="${esc(c.id)}"><span class="pair"><b>${esc(c.name)}</b><span class="dim sub">${[c.holes.length + ' holes', 'Par ' + c.par, c.multi && rd(c.holes.reduce((s, h) => s + G.lineLen(h.line), 0) * G.YD) + ' yd', c.county].filter(Boolean).join(', ')}</span>${notes(c) ? `<span class="tag">${notes(c)}</span>` : ''}</span>${mi != null ? `<span class="dim sub num">${mi < 10 ? mi.toFixed(1) : rd(mi)} mi</span>` : ''}${ICON.next}</button>`;
  return `<h2>${q ? 'Matches' : db.loc ? 'Closest first' : 'Saved courses'}</h2><div class="card wide">${cs.map(item).join('') || '<div class="row dim">No saved course matches.</div>'}</div>
  ${q ? `<button class="btn" data-a="find" ${busy ? 'disabled' : ''}>${busy || 'Search OpenStreetMap for this course'}</button>` : '<p class="sub">Playing somewhere else? Search for its name to add it.</p>'}
  ${online ? `<div class="card">${online.map((p, i) => `<button class="row" data-a="add" data-v="${i}"><span class="pair">${esc(p.display_name)}</span><span class="link">Add</span></button>`).join('') || '<div class="row dim">Nothing found. Try the full course name and city.</div>'}</div>` : ''}`;
}
const notes = c => [{ private: 'Private club', check: 'Call first: access may be limited' }[c.access], missing(c)].filter(Boolean).join('. ');
function missing(c) {
  const n = c.holes.length, last = c.holes.at(-1).ref, gaps = [];
  for (let i = 1; i <= last; i++) if (!c.holes.some(h => h.ref === i)) gaps.push(i);
  return gaps.length ? `Hole ${gaps.join(', ')} not mapped` : n !== 9 && n !== 18 ? 'Partly mapped' : '';
}
const total = r => { const p = r.holes.filter(h => h.s); return { n: p.length, s: p.reduce((a, h) => a + h.s, 0), par: p.reduce((a, h) => a + (h.par || 0), 0), full: p.every(h => h.par) }; };
const rel = n => n === 0 ? 'E' : n > 0 ? '+' + n : '' + n;
function roundsPage() {
  return `<h1>Rounds</h1><h2>${db.rounds.length} saved on this phone</h2><div class="card wide">${db.rounds.map((r, i) => ({ r, i })).reverse().map(({ r, i }) => { const t = total(r); return `<button class="row" data-a="card" data-v="${i}"><span class="pair"><b>${esc(r.name)}</b><span class="dim sub">${new Date(r.date).toLocaleDateString()}, ${t.n} holes</span></span><span class="big">${t.s}</span><span class="dim num">${t.full ? rel(t.s - t.par) : ''}</span>${ICON.next}</button>`; }).join('') || '<div class="row dim">Finished rounds appear here.</div>'}</div>
  <div class="btns"><button class="btn" data-a="export">Export backup</button><button class="btn" data-a="import">Import backup</button></div><p class="sub">Rounds live only on this phone. Export a backup now and then.</p>`;
}
function tracked() {
  const m = {};
  for (const r of [...db.rounds, ...(db.active ? [db.active] : [])]) for (const h of r.holes) shotYards(h).forEach((y, i) => { if (y) (m[h.shots[i].club] ||= []).push(y); });
  return m;
}
const { median } = G;
// Returns a short list of what changed, e.g. ['Driver 241 yd'].
function autoBag() {
  if (!db.auto) return [];
  const t = tracked(), out = [];
  for (const c of db.bag) { const y = G.autoYards(t[c.name] || []); if (y && y !== c.yd) { c.yd = y; out.push(`${c.name} ${y} yd`); } }
  if (out.length) save();
  return out;
}
function bagPage() {
  const t = tracked();
  return `<h1>My Bag</h1><p>How far you normally hit each club. These drive the club suggestions, so change them to your own numbers.</p><div class="card"><button class="row" role="switch" aria-checked="${db.auto}" data-a="auto"><span class="pair"><b>Automatic updates</b><span class="dim sub">Updates a club after each round, once you've tracked ${G.AUTO_SHOTS} shots with it.</span></span><span class="switch"></span></button></div><h2>Clubs, in yards</h2><div class="card wide">${db.bag.map((c, i) => { const s = t[c.name], on = db.auto && G.autoYards(s || []) != null; return `<div class="row"><span class="pair"><b>${esc(c.name)}</b>${s ? `<span class="dim sub">Tracked: ${rd(median(s))} yd over ${s.length} shot${s.length > 1 ? 's' : ''}</span>` : ''}${on ? '<span class="dim sub">Updates automatically</span>' : db.auto && s ? `<span class="dim sub">${G.AUTO_SHOTS - Math.min(G.AUTO_SHOTS - 1, s.length)} more to update automatically</span>` : ''}</span>${!on && s?.length > 2 && rd(median(s)) !== c.yd ? `<button class="link" data-a="use" data-v="${i}">Use</button>` : ''}<input class="num" type="number" inputmode="numeric" min="0" max="400" data-club="${i}" aria-label="${esc(c.name)} yards" value="${c.yd}" ${on ? 'disabled' : ''}><button class="sq" data-a="delclub" data-v="${i}" aria-label="Remove ${esc(c.name)}">${ICON.close}</button></div>`; }).join('')}</div><div class="bar"><input id="newclub" maxlength="24" placeholder="Add a club, e.g. 7 Wood" aria-label="New club name"><button class="btn" data-a="addclub">Add</button></div>`;
}
// ---------- handicap ----------
const rateKey = (course, tee) => `${course}|${tee || ''}`;
const ratingFields = (v, nine) => `<div class="fields"><label class="group"><span class="sub">Course rating</span><input id="cr" type="number" inputmode="decimal" step="0.1" placeholder="${nine ? 'e.g. 34.6' : 'e.g. 69.8'}" value="${v ? +v.cr : ''}"></label><label class="group"><span class="sub">Slope</span><input id="slope" type="number" inputmode="numeric" placeholder="e.g. 121" value="${v ? +v.slope : ''}"></label></div>`;
// null = left blank, false = not usable
function readRating() {
  const a = $('#cr')?.value, b = $('#slope')?.value; if (!a && !b) return null;
  const v = { cr: +a, slope: +b }; if (HC.validRating(v)) return v;
  toast('Check those numbers. Rating is usually 60 to 78 (half that for 9 holes) and slope is 55 to 155.'); return false;
}
function handicapCard() {
  const h = HC.handicap(db.rounds), need = 3 - h.count, last = h.history.at(-2), un = db.rounds.filter(x => HC.whyNot(x).startsWith('Add')).length;
  const move = last && h.index !== last.index ? `${h.index < last.index ? 'Down' : 'Up'} ${Math.abs(h.index - last.index).toFixed(1)} since your last score` : '';
  return `<div class="tile"><span class="sub dim">Free Birdie Handicap</span><b class="num">${HC.showIndex(h.index)}</b><span class="dim sub">${h.index == null ? `Finish ${need} more 18-hole round${need > 1 ? 's' : ''} with a course rating and slope. Two 9-hole rounds count as one.` : [move, `Based on ${h.count} score${h.count > 1 ? 's' : ''}`].filter(Boolean).join('. ')}</span>${h.waiting ? '<span class="dim sub">One 9-hole score is waiting for a second nine.</span>' : ''}${un ? `<span class="tag">${un} saved round${un > 1 ? 's need' : ' needs'} a rating. Open ${un > 1 ? 'them' : 'it'} in Rounds to add one.</span>` : ''}<button class="link" data-a="hcinfo">How this works</button></div>`;
}
function statsPage() {
  const hs = db.rounds.flatMap(r => r.holes).filter(h => h.s), P = hs.filter(h => h.par), fw = P.filter(h => h.par > 3 && h.fw), pt = hs.filter(h => h.p != null);
  if (!hs.length) return `<h1>Stats</h1>${handicapCard()}<p>Finish a round to see your scoring, fairways, greens and putting.</p>`;
  const gir = P.filter(h => h.p != null), pct = (a, b) => b.length ? rd(100 * a.length / b.length) + '%' : 'n/a';
  const tile = (v, l) => `<div class="tile"><b class="num">${v}</b><span class="dim sub">${l}</span></div>`;
  const d = P.map(h => h.s - h.par), k = f => d.filter(f).length;
  return `<h1>Stats</h1>${handicapCard()}<h2>${db.rounds.length} round${db.rounds.length > 1 ? 's' : ''}, ${hs.length} holes</h2><div class="tiles">
  ${tile(P.length ? (x => (x > 0 ? '+' : '') + x.toFixed(1))(18 * d.reduce((a, b) => a + b, 0) / P.length) : 'n/a', 'Average to par, per 18')}${tile(pt.length ? (18 * pt.reduce((a, h) => a + h.p, 0) / pt.length).toFixed(1) : 'n/a', 'Putts per 18')}
  ${tile(pct(fw.filter(h => h.fw === 'hit'), fw), 'Fairways hit')}${tile(pct(gir.filter(h => h.s - h.p <= h.par - 2), gir), 'Greens in regulation')}</div>
  <h2>Scores</h2><div class="card wide">${[['Birdie or better', k(x => x < 0)], ['Par', k(x => x === 0)], ['Bogey', k(x => x === 1)], ['Double or worse', k(x => x > 1)]].map(([l, n]) => `<div class="row"><span class="pair">${l}</span><b class="num">${n}</b></div>`).join('')}</div>`;
}

// ---------- adding courses from OpenStreetMap ----------
async function getJSON(url, opt = {}) { const r = await fetch(url, { signal: AbortSignal.timeout(60000), ...opt }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
const relist = () => { if ($('#list')) $('#list').innerHTML = courseList(); };
async function find() {
  busy = 'Searching…'; online = null; relist();
  try { online = await getJSON('https://nominatim.openstreetmap.org/search?format=json&limit=6&q=' + encodeURIComponent(query)); }
  catch { toast('Search failed. Check your signal and try again.'); }
  busy = ''; relist();
}
async function add(p) {
  busy = 'Downloading course map…'; relist();
  try {
    const at = [+p.lon, +p.lat], dy = 0.02, dx = dy / Math.cos(at[1] * Math.PI / 180);
    const q = G.overpassQuery([at[1] - dy, at[0] - dx, at[1] + dy, at[0] + dx].map(n => n.toFixed(5)).join(','));
    const found = G.parseCourses((await getJSON('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }) })).elements);
    const fresh = found.filter(c => !findCourse(c.id));
    if (!found.length) toast('That course has no hole-by-hole map on OpenStreetMap yet.');
    else if (!fresh.length) toast('You already have that course.');
    else {
      await G.addElevation(fresh).catch(() => {});
      db.custom.push(...fresh);
      if (save()) { courses.push(...fresh.map(c => G.fillPar(structuredClone(c)))); query = fresh[0].name; online = null; $('#q') && ($('#q').value = query); toast(`Added ${fresh.map(c => c.name).join(', ')}`); } else db.custom.splice(-fresh.length);
    }
  } catch { toast('Download failed. The map server may be busy, so try again in a minute.'); }
  busy = ''; relist();
}

// ---------- starting a round ----------
function setup(id) {
  const c = findCourse(id), tees = [...new Set(c.holes.flatMap(h => Object.keys(h.tees)))].filter(t => c.holes.every(h => h.tees[t]));
  const sum = t => c.holes.reduce((s, h) => s + h.tees[t], 0);
  tees.sort((a, b) => sum(b) - sum(a));
  const pick = tees.includes('white') ? 'white' : tees[tees.length >> 1] || '';
  sheet(`<h3>${esc(label(c))}</h3>${missing(c) ? `<p>${missing(c)}. You can still play the rest.</p>` : ''}${c.access === 'check' ? '<p>I could not confirm this one is open to everyone. Call before you go.</p>' : ''}${c.est ? '<p>Some pars are estimated from hole length. You can correct them when you enter a score.</p>' : ''}
  <h2>Tees</h2>${tees.length ? `<div class="chips" id="tee">${tees.map(t => `<button class="chip ${t === pick ? 'on' : ''}" data-a="chip" data-v="${esc(t)}">${esc(t[0].toUpperCase() + t.slice(1))} ${sum(t)}</button>`).join('')}</div>` : '<p>No tee yardages are listed for this course, so hole lengths are measured from the map.</p>'}
  <h2>Start on</h2><div class="chips" id="from">${[1, 10].filter(n => c.holes.some(h => h.ref === n)).map(n => `<button class="chip ${n === 1 ? 'on' : ''}" data-a="chip" data-v="${n}">Hole ${n}</button>`).join('')}</div>
  <h2>Course rating and slope, for your handicap</h2>${ratingFields(db.ratings[rateKey(id, pick)], c.holes.length === 9)}<p class="sub">Optional. They're printed on the scorecard for each tee, and saved for next time.</p>
  <div class="btns"><button class="btn go" data-a="start" data-v="${esc(id)}">Start round</button></div>
  <button class="link" data-a="offline" data-v="${esc(id)}">Save satellite images for offline play</button>
  ${db.custom.some(x => x.id === id) ? `<button class="link bad" data-a="delcourse" data-v="${esc(id)}">Remove this course</button>` : ''}`);
}
function start(id, sure) {
  const c = findCourse(id), tee = $('#tee .on')?.dataset.v || '', from = +($('#from .on')?.dataset.v || c.holes[0].ref), rating = readRating();
  if (rating === false) return;
  if (rating) { db.ratings[rateKey(id, tee)] = rating; save(); }
  if (db.active && db.active.holes.some(h => h.s || h.shots.length) && !sure) return sheet(`<h3>Replace your current round?</h3><p>Your unfinished round at ${esc(db.active.name)} will be deleted.</p><div class="btns"><button class="btn" data-a="close">Keep it</button><button class="btn bad" data-a="start2" data-v="${esc(id)}" data-tee="${esc(tee)}" data-from="${from}">Delete and start</button></div>`);
  begin(c, tee, from);
}
function begin(c, tee, from) {
  const rating = db.ratings[rateKey(c.id, tee)] || null, ch = HC.courseHandicap(HC.handicap(db.rounds).index, rating, c.par, c.holes.length === 9 ? 9 : 18);
  db.active = { rating, ch, course: c.id, name: label(c), date: Date.now(), tee, i: Math.max(0, c.holes.findIndex(h => h.ref === from)), wind: 'calm', holes: c.holes.map(h => ({ ref: h.ref, par: h.par, ...(h.est && { est: true }), si: h.si, yd: h.tees[tee] || rd(G.lineLen(h.line) * G.YD), shots: [] })) };
  save(); close(); openRound();
  if (ch != null) toast(`Course handicap ${ch < 0 ? '+' + -ch : ch}`);
}
const given = r => r.ch == null ? null : HC.strokes(r.holes, r.ch);

// ---------- imagery ----------
// Sharp USGS NAIP photos, drawn over the standard USGS tiles, which load faster.
// Zoom 16 at 1024 px already matches the photos' real detail (about 0.5 m per pixel),
// and using one zoom level means offline() saves exactly what the map asks for.
const NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage';
const BASE = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/';
function naipURL(z, x, y) { const W = 40075016.68557849, s = W / 2 ** z, a = -W / 2 + x * s, b = W / 2 - (y + 1) * s; return `${NAIP}?bbox=${[a, b, a + s, b + s].map(n => n.toFixed(3)).join(',')}&bboxSR=3857&imageSR=3857&size=1024,1024&format=jpg&f=image`; }
const tileXY = (p, z) => { const n = 2 ** z, r = p[1] * Math.PI / 180; return [(p[0] + 180) / 360 * n, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n].map(Math.floor); };
async function offline(id) {
  if (!('caches' in window)) return toast('This browser cannot save images.');
  const c = findCourse(id), urls = new Set();
  for (const h of c.holes) for (let m = 0, L = G.lineLen(h.line); m <= L + 40; m += 40) { const p = G.along(h.line, m); for (const dx of [-0.0007, 0, 0.0007]) { const q = [p[0] + dx, p[1]]; const [x, y] = tileXY(q, 16); urls.add(naipURL(16, x, y)); urls.add(`${BASE}16/${y}/${x}`); } }
  const list = [...urls], cache = await caches.open('fb-imagery'); let done = 0, bad = 0;
  sheet(`<h3>Saving satellite images</h3><p id="prog" class="num">0 of ${list.length}</p><p>This can take a few minutes. Keep the app open.</p>`);
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (list.length) {
      const u = list.pop();
      try { if (!await cache.match(u)) { const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) throw 0; await cache.put(u, r); } } catch { bad++; }
      done++; const el = $('#prog'); if (el) el.textContent = `${done} of ${urls.size}`;
    }
  }));
  if ($('#prog')) close();
  toast(bad ? `Saved ${done - bad} of ${done} images. Run it again to get the rest.` : 'Satellite images saved for offline play.');
}

// ---------- round screen ----------
let map, ready = false, course, me = null, gps = null, manual = null, target = null, aimed = false, atGreen = -1, watch = null, lock = null, gpsErr = '', hz = null;
const mk = {};
const R = () => db.active, H = () => course.holes[R().i], S = () => R().holes[R().i];
// Keep the hole clear of the panels: controls sit below the map in portrait, beside it on wide or short screens.
const wide = () => $('#dock').offsetWidth < $('#map').clientWidth * .6;
const pad = () => ({ top: $('#top').offsetHeight + 48, bottom: wide() ? 48 : $('#dock').offsetHeight + 48, left: wide() ? $('#yard').offsetWidth + 48 : 72, right: wide() ? $('#dock').offsetWidth + 48 : 64 });
const maxCarry = () => Math.max(100, ...db.bag.map(c => c.yd));

function openRound() {
  course = findCourse(R().course);
  if (!course) return toast('That course is no longer saved on this phone.');
  $('#round').hidden = false; layers();
  manual = null; gps = null; atGreen = -1;
  if (!map) makeMap(); else { map.resize(); drawCourse(); }
  startGPS(); wake(); goHole(R().i);
}
function closeRound() {
  $('#round').hidden = true; layers();
  if (watch != null) navigator.geolocation.clearWatch(watch); watch = null;
  lock?.release?.().catch(() => {}); lock = null; page();
}
async function wake() { try { if (!$('#round').hidden) lock = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('#round').hidden) wake(); });

const fc = f => ({ type: 'FeatureCollection', features: f });
const poly = (r, p) => ({ type: 'Feature', properties: p, geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] } });
const lineF = (c, k) => ({ type: 'Feature', properties: { k }, geometry: { type: 'LineString', coordinates: c } });
function makeMap() {
  maplibregl.addProtocol('naip', async (p, ab) => {
    // The USGS server is slow and sometimes drops requests, so try each image three times.
    const url = naipURL(...p.url.split('://')[1].split('/').map(Number));
    for (let n = 1; ; n++) {
      try {
        const r = await fetch(url, { signal: ab.signal });
        if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) throw new Error('imagery ' + r.status);
        return { data: await r.arrayBuffer() };
      } catch (e) { if (ab.signal.aborted || n === 3) throw e; await new Promise(ok => setTimeout(ok, 1200 * n)); }
    }
  });
  const cam = G.holeCamera(H(), innerWidth, innerHeight, { top: 100, bottom: 180, left: 72, right: 60 });
  map = new maplibregl.Map({
    container: 'map', ...cam, minZoom: 12, maxZoom: 19.5, pitchWithRotate: false, dragRotate: false, attributionControl: { compact: true, customAttribution: '© OpenStreetMap contributors | USGS' },
    style: {
      version: 8, sources: {
        base: { type: 'raster', tiles: [BASE + '{z}/{y}/{x}'], tileSize: 256, maxzoom: 16 },
        naip: { type: 'raster', tiles: ['naip://{z}/{x}/{y}'], tileSize: 512, minzoom: 16, maxzoom: 16 },
        course: { type: 'geojson', data: fc([]) }, lines: { type: 'geojson', data: fc([]) },
      }, layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#2c4733' } },
        { id: 'fw', type: 'fill', source: 'course', filter: ['==', ['get', 'k'], 'fairway'], paint: { 'fill-color': '#5d9a5b' } },
        { id: 'base', type: 'raster', source: 'base' },
        { id: 'naip', type: 'raster', source: 'naip', minzoom: 15.5 },
        { id: 'water', type: 'fill', source: 'course', filter: ['==', ['get', 'k'], 'water'], paint: { 'fill-color': '#3aa0ff', 'fill-opacity': .3 } },
        { id: 'bunker', type: 'fill', source: 'course', filter: ['==', ['get', 'k'], 'bunker'], paint: { 'fill-color': '#ffe2a0', 'fill-opacity': .45 } },
        { id: 'green', type: 'fill', source: 'course', filter: ['==', ['get', 'k'], 'green'], paint: { 'fill-color': '#5dff9b', 'fill-opacity': ['case', ['get', 'cur'], .28, .1] } },
        { id: 'greenl', type: 'line', source: 'course', filter: ['==', ['get', 'k'], 'green'], paint: { 'line-color': '#fff', 'line-width': ['case', ['get', 'cur'], 2.5, .8] } },
        { id: 'aimb', type: 'line', source: 'lines', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#000', 'line-opacity': .45, 'line-width': 5 } },
        { id: 'aim', type: 'line', source: 'lines', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#fff', 'line-width': 2.5 } },
        { id: 'shots', type: 'line', source: 'lines', filter: ['==', ['get', 'k'], 'shot'], paint: { 'line-color': '#ffb020', 'line-width': 3, 'line-dasharray': [1.5, 1.2] } },
      ],
    },
  });
  map.touchZoomRotate.disableRotation(); map.touchPitch.disable(); map.keyboard.disableRotation();
  const m = (k, cls, opt = {}) => { const el = document.createElement('div'); el.className = cls; return mk[k] = new maplibregl.Marker({ element: el, ...opt }); };
  m('d1', 'bub'); m('d2', 'bub'); m('pin', 'pin', { anchor: 'bottom-left' }); m('me', 'me', { draggable: true }); m('tgt', 'tgt', { draggable: true }); m('haz', 'haz', { anchor: 'bottom', offset: [0, -8] });
  mk.tgt.on('drag', () => { const p = mk.tgt.getLngLat(); target = [p.lng, p.lat]; aimed = true; refresh(); });
  mk.me.on('drag', () => { const p = mk.me.getLngLat(); manual = [p.lng, p.lat]; refresh(); });
  map.once('style.load', () => { ready = true; drawCourse(); frame(); refresh(); });
  map.on('click', e => {
    const b = 8, f = map.queryRenderedFeatures([[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]], { layers: ['bunker', 'water'] })[0];
    hz = f ? course.feats[f.properties.n] : null;
    if (!f) { target = [e.lngLat.lng, e.lngLat.lat]; aimed = true; }
    refresh();
  });
  new ResizeObserver(() => { if (!$('#round').hidden) { map.resize(); frame(); } }).observe($('#map'));
}
function drawCourse() {
  if (!ready) return;
  const g = H().green && H().green[0];
  map.getSource('course').setData(fc(course.feats.map((f, n) => poly(f.r, { k: f.k, n, cur: !!g && f.k === 'green' && f.r[0][0] === g[0] && f.r[0][1] === g[1] }))));
}
function frame() { map.jumpTo({ ...G.holeCamera(H(), $('#map').clientWidth, $('#map').clientHeight, pad()), padding: pad() }); }
function goHole(i) {
  R().i = i; save(); target = null; hz = null; manual = null;
  refresh(); drawCourse(); frame(); refresh();
}

function startGPS() {
  gpsErr = '';
  if (watch != null) navigator.geolocation.clearWatch(watch);
  if (!navigator.geolocation) { gpsErr = 'This browser has no GPS'; return; }
  watch = navigator.geolocation.watchPosition(p => {
    const first = !gps; gpsErr = '';
    gps = { p: [p.coords.longitude, p.coords.latitude], acc: p.coords.accuracy, t: Date.now() };
    if (first) { db.loc = gps.p; save(); target = null; }
    if (!$('#round').hidden) { autoAdvance(); refresh(); }
  }, e => { gpsErr = e.code === 1 ? 'Location is blocked. Tap for help' : 'Looking for GPS signal'; if (e.code === 1) gps = null; refresh(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
const near = () => gps && G.nearLine(gps.p, H().line).d < 900;
// Move on once you have been at this green and then reach the next tee.
function autoAdvance() {
  if (manual || !near() || gps.acc > 30 || !$('#sheet').hidden) return;
  const i = R().i, dg = G.yards(gps.p, H().gc), nx = course.holes[i + 1];
  if (dg < 35) atGreen = i;
  if (atGreen === i && nx) { const dt = G.yards(gps.p, nx.line[0]); if (dt < 30 && dt < dg) { goHole(i + 1); toast(`Hole ${nx.ref}`); } }
}
function origin() {
  if (manual) return { p: manual, src: 'man', msg: 'Position set by hand' };
  if (near()) return { p: gps.p, src: 'gps', msg: `GPS, accurate to ${Math.max(1, rd(gps.acc * G.YD))} yd` };
  return { p: H().line[0], src: 'tee', msg: gps ? `You're ${(G.dist(gps.p, H().line[0]) / 1609.34).toFixed(1)} mi away. Showing from the tee` : (gpsErr || 'Finding you') + (gpsErr.includes('blocked') ? '' : '. Showing from the tee') };
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// addTo() removes and re-adds a marker, which would cut off a drag, so only add it when it is not on the map.
function put(k, at, html) { const m = mk[k]; if (!m) return; if (!at) return m.remove(); if (html != null) m.getElement().innerHTML = html; m.setLngLat(at); if (!m.getElement().isConnected) m.addTo(map); }

function refresh() {
  if ($('#round').hidden || !course) return;
  const h = H(), s = S(), o = origin(); me = o.p;
  // Your own aim point stays put until you walk past it; otherwise keep suggesting one.
  if (!target) aimed = false;
  if (!aimed || G.dist(target, h.gc) > G.dist(me, h.gc) + 5) { target = G.defaultTarget(me, h, maxCarry()); aimed = false; }
  const g = G.greenYards(me, h), pl = G.playsLike(g.center, me, h.gc, h, R().wind);
  const d1 = G.yards(me, target), d2 = G.yards(target, h.gc), atPin = d2 < 6;
  const need = atPin ? pl : G.playsLike(d1, me, target, h, R().wind), club = G.pickClub(need, db.bag);
  $('#top').innerHTML = `<button class="pane sq" data-a="menu" aria-label="Round menu">${ICON.menu}</button><div class="pane hole"><button class="sq" data-a="prev" aria-label="Previous hole" ${R().i ? '' : 'disabled'}>${ICON.prev}</button><button class="mid" data-a="holes"><b>Hole ${h.ref}</b><span>${[s.par && 'Par ' + s.par + (s.est ? '?' : ''), s.yd + ' yd', h.si && 'SI ' + h.si].filter(Boolean).join(', ')}</span></button><button class="sq" data-a="next" aria-label="Next hole" ${R().i < course.holes.length - 1 ? '' : 'disabled'}>${ICON.next}</button></div>`;
  $('#yard').className = 'pane';
  $('#yard').innerHTML = g.on ? '<div class="c"><b class="word">On the green</b></div>' : `${g.back ? `<div>Back<b>${rd(g.back)}</b></div>` : ''}<div class="c">Center<b>${rd(g.center)}</b></div>${g.front ? `<div>Front<b>${rd(g.front)}</b></div>` : ''}${Math.abs(pl - g.center) >= 2 ? `<div class="pl">Plays like<b>${rd(pl)}</b></div>` : ''}`;
  $('#tools').innerHTML = `<button class="pane" data-a="center">Fit hole</button><button class="pane" data-a="wind">Wind<br>${WIND[R().wind]}</button>${o.src === 'man' ? '<button class="pane" data-a="usegps">Reset spot</button>' : ''}`;
  const tr = s.shots.length && !s.end;
  $('#dock').className = 'pane';
  $('#dock').innerHTML = `<button class="src ${o.src}" data-a="gpsinfo"><i></i><span>${esc(o.msg)}</span>${ICON.next}</button>
  ${club && !g.on ? `<div class="club"><span class="dim">${atPin ? 'To the green' : 'To your target'}</span><b>${esc(club.name)}, ${club.yd} yd</b></div>` : ''}
  <div class="btns"><button class="btn" data-a="shot">${tr ? 'Next shot' : 'Track shot'}</button>${tr ? '<button class="btn" data-a="ongreen">On green</button>' : ''}<button class="btn go" data-a="score">${s.s ? 'Score: ' + s.s : 'Enter score'}</button></div>`;
  $('#round').style.setProperty('--credit', wide() ? '8px' : $('#dock').offsetHeight + 8 + 'px');
  if (!ready) return;
  const pts = [...s.shots.map(x => x.at), ...(s.end ? [s.end] : [])];
  map.getSource('lines').setData(fc([...(g.on ? [] : [lineF([me, target], 'aim')]), ...(atPin || g.on ? [] : [lineF([target, h.gc], 'aim')]), ...(pts.length > 1 ? [lineF(pts, 'shot')] : [])]));
  put('pin', h.gc);
  put('me', me); if (mk.me.isDraggable() !== (o.src !== 'gps')) mk.me.setDraggable(o.src !== 'gps'); mk.me.getElement().className = mk.me.getElement().className.replace(/ man\b/, '') + (o.src === 'gps' ? '' : ' man');
  put('tgt', g.on ? null : target); put('d1', g.on ? null : mid(me, target), rd(d1)); put('d2', atPin || g.on ? null : mid(target, h.gc), rd(d2));
  if (hz) { const y = G.hazardYards(me, hz.r); put('haz', G.centroid(hz.r), `${hz.k === 'water' ? 'Water' : 'Bunker'}<br>Reach <b>${rd(y.reach)}</b> Carry <b>${rd(y.carry)}</b>`); } else put('haz', null);
}
const WIND = { calm: 'calm', into: 'into', help: 'helping' };

// ---------- shots and scores ----------
function shotYards(h) { return h.shots.map((x, i) => { const to = h.shots[i + 1]?.at || h.end; return to ? rd(G.yards(x.at, to)) : null; }); }
function shotSheet() {
  const s = S(), y = shotYards(s), hint = G.pickClub(G.playsLike(G.yards(me, target), me, target, H(), R().wind), db.bag);
  sheet(`<h3>Which club?</h3><p>Pick it while standing at your ball. The distance fills in when you mark the next one.</p><div class="chips">${db.bag.map((c, i) => `<button class="chip ${c === hint ? 'on' : ''}" data-a="club" data-v="${i}">${esc(c.name)}</button>`).join('')}</div>
  ${s.shots.length ? `<h2>This hole</h2><div class="group">${s.shots.map((x, i) => `<p>${i + 1}. ${esc(x.club)}${y[i] ? ', ' + y[i] + ' yd' : ''}</p>`).join('')}</div><button class="link" data-a="undo">Undo last</button>` : ''}`);
}
let ed;
function scoreSheet(fresh = true) {
  const s = S(), par = s.par || 4;
  if (fresh) { const p = s.p ?? 2; ed = { p, s: s.s || (s.shots.length && s.end ? s.shots.length + p : par), fw: s.fw || '', pen: s.pen || 0 }; }
  const step = (l, k) => `<div class="step"><span>${l}</span><div><button data-a="step" data-v="${k}" data-d="-1" aria-label="Fewer ${l}">${ICON.minus}</button><output>${ed[k]}</output><button data-a="step" data-v="${k}" data-d="1" aria-label="More ${l}">${ICON.plus}</button></div></div>`;
  sheet(`<h3>Hole ${s.ref}${s.par ? ', par ' + s.par : ''}</h3>${step('Strokes', 's')}${step('Putts', 'p')}${step('Penalties', 'pen')}<p class="sub">Strokes is your total, including putts and penalties.${given(R())?.[R().i] > 0 ? ` Your handicap gives you ${given(R())[R().i]} here.` : ''}</p>
  ${s.est ? `<h2>Par is estimated. Tap to correct it</h2><div class="chips">${[3, 4, 5].map(n => `<button class="chip ${n === s.par ? 'on' : ''}" data-a="setpar" data-v="${n}">Par ${n}</button>`).join('')}</div>` : ''}
  ${par > 3 ? `<h2>Tee shot</h2><div class="chips">${[['left', 'Left'], ['hit', 'Fairway'], ['right', 'Right']].map(([k, l]) => `<button class="chip ${ed.fw === k ? 'on' : ''}" data-a="fw" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
  <div class="btns"><button class="btn go" data-a="savescore">${R().i < course.holes.length - 1 ? 'Save and go to next hole' : 'Save'}</button></div>`);
}
function cardSheet(r, idx) {
  const live = r === db.active, t = total(r), g = given(r), net = g && t.n ? t.s - r.holes.reduce((a, h, i) => a + (h.s ? g[i] : 0), 0) : null;
  const why = HC.whyNot(r), res = live ? null : HC.handicap(db.rounds).by.get(r);
  const hcp = live ? '' : `<h2>Handicap</h2><p>${why ? why + '.' : `Counts toward your handicap. Score differential ${res.diff.toFixed(1)}${res.waiting ? ', waiting for a second nine' : ''}.`}</p>${why.startsWith('Add') ? `${ratingFields(r.rating, HC.scored(r).length === 9)}<button class="btn" data-a="rate" data-v="${idx}">Save rating</button>` : ''}<button class="link" data-a="skip" data-v="${idx}">${r.skip ? 'Count this round' : 'Mark as practice'}</button>`;
  const rows = (hs, n) => hs.length ? hs.map(h => `<tr><td class="${live ? 'go' : ''}">${live ? `<button data-a="go" data-v="${r.holes.indexOf(h)}" aria-label="Go to hole ${h.ref}">${h.ref}</button>` : h.ref}</td><td>${h.par || ''}</td><td>${h.yd}</td><td><span class="s ${h.s && h.par ? (h.s < h.par ? 'u' : h.s > h.par ? 'o' : '') : ''}">${h.s || ''}</span></td><td>${h.p ?? ''}</td></tr>`).join('') + `<tr class="sum"><td>${n}</td><td>${hs.reduce((a, h) => a + (h.par || 0), 0) || ''}</td><td>${hs.reduce((a, h) => a + h.yd, 0)}</td><td>${hs.reduce((a, h) => a + (h.s || 0), 0) || ''}</td><td>${hs.reduce((a, h) => a + (h.p || 0), 0) || ''}</td></tr>` : '';
  sheet(`<h3>${esc(r.name)}</h3><p>${new Date(r.date).toLocaleDateString()}${t.n ? `. ${t.s} through ${t.n}${t.full ? ` (${rel(t.s - t.par)})` : ''}` : ''}${net != null ? `. Net ${net}` : ''}</p><div class="tw"><table><tr><th>Hole</th><th>Par</th><th>Yards</th><th>Score</th><th>Putts</th></tr>${rows(r.holes.filter(h => h.ref < 10), 'Out')}${rows(r.holes.filter(h => h.ref > 9), 'In')}</table></div>${hcp}
  ${live ? '' : `<button class="link bad" data-a="delround" data-v="${idx}">Delete round</button>`}`);
}
const confirmSheet = (h, p, a, v, yes) => sheet(`<h3>${h}</h3><p>${p}</p><div class="btns"><button class="btn" data-a="close">Cancel</button><button class="btn bad" data-a="${a}" data-v="${v}">${yes}</button></div>`);

function validBackup(d) {
  const num = x => typeof x === 'number' && isFinite(x), opt = x => x == null || num(x), pt = p => Array.isArray(p) && p.length === 2 && p.every(num);
  return d && Array.isArray(d.bag) && d.bag.every(c => typeof c.name === 'string' && num(c.yd)) && Array.isArray(d.rounds) && d.rounds.every(r => typeof r.name === 'string' && num(r.date) && (r.rating == null || HC.validRating(r.rating) && num(r.rating.cr) && num(r.rating.slope)) && opt(r.ch) && Array.isArray(r.holes) && r.holes.every(h => num(h.ref) && num(h.yd) && opt(h.par) && opt(h.s) && opt(h.p) && Array.isArray(h.shots) && h.shots.every(s => pt(s.at) && typeof s.club === 'string') && (h.end == null || pt(h.end))));
}

// ---------- actions ----------
const act = {
  tab: v => { tab = v; page(); scrollTo(0, 0); }, close, resume: openRound, setup, start: id => start(id),
  start2: (id, el) => begin(findCourse(id), el.dataset.tee, +el.dataset.from),
  chip: (v, el) => {
    el.parentNode.querySelectorAll('.chip').forEach(c => { c.classList.toggle('on', c === el); c.setAttribute('aria-pressed', c === el); });
    if (el.parentNode.id === 'tee') { const x = db.ratings[rateKey($('[data-a=start]').dataset.v, v)]; $('#cr').value = x ? x.cr : ''; $('#slope').value = x ? x.slope : ''; }
  },
  rate: i => { const v = readRating(), r = db.rounds[i]; if (!v) return v === null ? toast('Enter both numbers.') : 0; r.rating = v; db.ratings[rateKey(r.course, r.tee)] = v; save(); page(); cardSheet(r, +i); },
  skip: i => { const r = db.rounds[i]; r.skip = !r.skip; save(); page(); cardSheet(r, +i); },
  hcinfo: () => sheet(`<h3>Your handicap</h3><p>It estimates how many strokes over a standard course you play when you play well. Lower is better.</p><p>Each round is adjusted for how hard the course and tees are, then the best 8 of your latest 20 are averaged. Fewer are used until you have 20. Very bad holes are capped, so one blow-up won't ruin it.</p><p>It follows the World Handicap System method, but it is not an official Handicap Index and can't be used where one is required.</p>`),
  near: () => navigator.geolocation?.getCurrentPosition(p => { db.loc = [p.coords.longitude, p.coords.latitude]; save(); page(); }, () => toast('Location is off or blocked for this site.'), { timeout: 15000 }),
  find, add: i => add(online[i]), offline,
  delcourse: id => { if (db.active?.course === id) return toast('Finish your round there first.'); db.custom = db.custom.filter(c => c.id !== id); courses = courses.filter(c => c.id !== id); save(); close(); page(); },
  prev: () => goHole(R().i - 1), next: () => goHole(R().i + 1), go: i => { close(); goHole(+i); },
  center: () => { target = null; hz = null; frame(); refresh(); }, usegps: () => { manual = null; target = null; refresh(); },
  holes: () => cardSheet(R()),
  menu: () => sheet(`<h3>${esc(R().name)}</h3><div class="btns col"><button class="btn" data-a="holes">Scorecard</button><button class="btn" data-a="leave">Leave and resume later</button><button class="btn go" data-a="finish">Finish round</button><button class="btn bad" data-a="discard">Discard round</button></div>`),
  leave: () => { close(); closeRound(); },
  finish: () => { if (!total(R()).n) return toast('Enter at least one score first.'); const { i, wind, ...r } = R(); db.rounds.push(r); db.active = null; save(); const ch = autoBag(); tab = 'rounds'; closeRound(); cardSheet(r, db.rounds.length - 1); if (ch.length) toast(`Bag updated: ${ch.join(', ')}`); },
  auto: () => { db.auto = !db.auto; save(); const ch = autoBag(); page(); $('[data-a=auto]').focus(); if (ch.length) toast(`Bag updated: ${ch.join(', ')}`); },
  discard: () => confirmSheet('Discard this round?', 'Its scores and shots will be deleted.', 'discard2', '', 'Discard'), discard2: () => { db.active = null; save(); close(); closeRound(); },
  wind: () => sheet(`<h3>Wind</h3><p>Adjusts "plays like" for roughly a 10 mph wind.</p><div class="chips">${Object.keys(WIND).map(k => `<button class="chip ${R().wind === k ? 'on' : ''}" data-a="setwind" data-v="${k}">${{ calm: 'Calm or across', into: 'Into you', help: 'Helping' }[k]}</button>`).join('')}</div>`),
  setwind: v => { R().wind = v; save(); close(); refresh(); },
  gpsinfo: () => sheet(gpsErr.includes('blocked') ? `<h3>Turn on location</h3><p>1. Open iPhone Settings, then Privacy &amp; Security, then Location Services.</p><p>2. Tap Safari Websites, choose While Using the App and turn on Precise Location.</p><p>3. In Safari, tap the page menu beside the address, open Website Settings, and set Location to Allow.</p><p>Until then, drag the orange dot to your position.</p><div class="btns"><button class="btn go" data-a="retry">Try again</button></div>` : `<h3>Your position</h3><p>${esc(origin().msg)}.</p><p>Yardages follow your GPS on the course. When GPS isn't available, drag the orange dot to where you are.</p><div class="btns"><button class="btn go" data-a="retry">Restart GPS</button></div>`),
  retry: () => { close(); manual = null; startGPS(); refresh(); },
  shot: shotSheet,
  club: i => { const s = S(), n = s.shots.length; delete s.end; s.shots.push({ club: db.bag[i].name, at: me.map(x => +x.toFixed(6)) }); save(); close(); target = null; refresh(); const y = n && shotYards(s)[n - 1]; toast(y ? `${s.shots[n - 1].club}: ${y} yd` : `${db.bag[i].name} marked. Go hit it.`); },
  ongreen: () => { const s = S(); s.end = me.map(x => +x.toFixed(6)); save(); refresh(); toast(`${s.shots.at(-1).club}: ${shotYards(s).at(-1)} yd`); },
  undo: () => { const s = S(); if (s.end) delete s.end; else s.shots.pop(); save(); refresh(); s.shots.length ? shotSheet() : close(); },
  score: () => scoreSheet(), step: (k, el) => { const lo = k === 's' ? Math.max(1, ed.p) : 0; ed[k] = Math.max(lo, Math.min(20, ed[k] + +el.dataset.d)); if (k === 'p') ed.s = Math.max(ed.s, ed.p + 1); const v = el.dataset.d; scoreSheet(false); $(`[data-a=step][data-v=${k}][data-d="${v}"]`).focus(); },
  filter: v => { db.all = !!v; save(); page(); },
  setpar: v => { const s = S(), n = +v; if (ed.s === s.par) ed.s = n; s.par = n; (db.pars[course.id] ||= {})[s.ref] = n; G.fillPar(course, db.pars[course.id]); if (n < 4) ed.fw = ''; save(); scoreSheet(false); refresh(); },
  fw: v => { ed.fw = ed.fw === v ? '' : v; scoreSheet(false); },
  savescore: () => { Object.assign(S(), ed); save(); close(); if (R().i < course.holes.length - 1) goHole(R().i + 1); else { refresh(); act.menu(); } },
  card: i => cardSheet(db.rounds[i], +i),
  delround: i => confirmSheet('Delete this round?', 'This cannot be undone.', 'delround2', i, 'Delete'), delround2: i => { db.rounds.splice(i, 1); save(); close(); page(); },
  use: i => { db.bag[i].yd = rd(median(tracked()[db.bag[i].name])); save(); page(); },
  delclub: i => { if (db.bag.length < 2) return toast('Keep at least one club.'); db.bag.splice(i, 1); save(); page(); },
  addclub: () => { const n = $('#newclub').value.trim(); if (!n) return; if (db.bag.some(c => c.name.toLowerCase() === n.toLowerCase())) return toast('That club is already in your bag.'); db.bag.push({ name: n, yd: 150 }); save(); page(); },
  export: async () => {
    const f = new File([JSON.stringify({ bag: db.bag, rounds: db.rounds, ratings: db.ratings, pars: db.pars, auto: db.auto })], `free-birdie-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) return navigator.share({ files: [f] }).catch(() => {});
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import: () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let d; try { d = JSON.parse(await i.files[0].text()); } catch { /* handled below */ }
      if (!validBackup(d)) return toast('That file is not a Free Birdie backup.');
      const have = new Set(db.rounds.map(r => r.date)), fresh = d.rounds.filter(r => !have.has(r.date));
      db.rounds = [...db.rounds, ...fresh].sort((a, b) => a.date - b.date); db.bag = d.bag; if (typeof d.auto === 'boolean') db.auto = d.auto;
      for (const [k, v] of Object.entries(d.ratings || {})) if (HC.validRating(v)) db.ratings[k] = { cr: +v.cr, slope: +v.slope };
      for (const [k, v] of Object.entries(d.pars || {})) for (const [n, p] of Object.entries(v || {})) if ([3, 4, 5].includes(p)) (db.pars[k] ||= {})[+n] = p;
      save(); page(); toast(`Added ${fresh.length} rounds and restored your bag.`);
    }; i.click();
  },
};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && !el.disabled) act[el.dataset.a](el.dataset.v, el); });
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; online = null; relist(); } });
document.addEventListener('change', e => { const i = e.target.dataset.club; if (i != null) { db.bag[i].yd = Math.max(0, Math.min(400, rd(+e.target.value) || 0)); e.target.value = db.bag[i].yd; save(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.id === 'q' && query.trim()) find(); });
$('#shade').addEventListener('click', close);

try { courses = (await getJSON('data/bay-area.json')).map(G.unpack); } catch { toast('Course data did not load. Reload the page to try again.'); }
courses.push(...db.custom.filter(c => !findCourse(c.id)));
courses = courses.map(c => G.fillPar(structuredClone(c), db.pars[c.id]));
page();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
