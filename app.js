import * as G from './core.js';
import * as HC from './handicap.js';
import * as CP from './compass.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rd = Math.round;

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { courses: svg('M6 21V3l12 5-12 5'), rounds: svg('M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01'), bag: svg('M7 9h10v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM9 9V3M12 9V5M15 9V3M7 14h10'), stats: svg('M5 20v-7M12 20V4M19 20v-11'), menu: svg('M4 7h16M4 12h16M4 17h16'), prev: svg('M15 5l-7 7 7 7'), next: svg('M9 5l7 7-7 7'), close: svg('M6 6l12 12M18 6L6 18'), minus: svg('M6 12h12'), plus: svg('M6 12h12M12 6v12') };

// ---------- saved data (this phone only) ----------
const BAG = [['Driver', 230], ['3 Wood', 210], ['5 Wood', 195], ['4 Iron', 180], ['5 Iron', 170], ['6 Iron', 160], ['7 Iron', 150], ['8 Iron', 140], ['9 Iron', 130], ['Pitching Wedge', 115], ['Gap Wedge', 100], ['Sand Wedge', 85], ['Lob Wedge', 65]].map(([name, yd]) => ({ name, yd }));
const db = Object.assign({ bag: BAG, rounds: [], active: null, custom: [], pars: {}, ratings: {}, all: false, loc: null, auto: false, spread: true }, read());
function read() { try { return JSON.parse(localStorage.getItem('freebirdie')) || {}; } catch { return {}; } }
let shotCache;
function save() { shotCache = null; try { localStorage.setItem('freebirdie', JSON.stringify(db)); return true; } catch { toast('Could not save. Storage on this phone is full.'); return false; } }

let courses = [], tab = 'courses', query = '', online = null, busy = '';
const label = c => c.multi ? `${c.name} (${c.holes.length} holes${c.par ? ', par ' + c.par : ''})` : c.name;
const findCourse = id => courses.find(c => c.id === id);

let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

// Only the front layer can be reached by touch, keyboard or VoiceOver.
let back;
let drawn = false, grown = '';
function layers() {
  const open = !$('#sheet').hidden, round = !$('#round').hidden;
  $('#round').inert = open; $('#drawer').inert = open || !drawn;
  $('#tabs').inert = open || round || drawn; $('#page').inert = open || round || drawn || !!grown;
}
function sheet(html) {
  const el = $('#sheet'); if (el.hidden) back = document.activeElement;
  el.innerHTML = html; el.hidden = $('#shade').hidden = false; layers();
  const h = el.querySelector('h3'), head = document.createElement('div');
  h.id = 'sheet-title'; head.className = 'head'; h.before(head); head.append(h);
  if (trail.length) head.insertAdjacentHTML('afterbegin', `<button class="sq" data-a="back" aria-label="Back">${ICON.prev}</button>`);
  el.querySelectorAll('.tw').forEach(t => t.classList.toggle('fit', t.scrollWidth <= t.clientWidth));
  head.insertAdjacentHTML('beforeend', `<button class="sq" data-a="close" aria-label="Close">${ICON.close}</button>`);
  el.scrollTop = 0; el.focus();
}
// Which sheet is open, and the ones it was opened from, so Back knows where to go.
const SHEETS = new Set(['menu', 'holes', 'history', 'compass', 'plan', 'setup', 'wind', 'shot', 'score', 'card', 'hcinfo', 'gpsinfo', 'gestures', 'discard', 'delround']);
let trail = [], here = null;
function run(a, v, el) {
  if (SHEETS.has(a)) { if ($('#sheet').hidden) trail = []; else if (here && here[0] !== a) trail.push(here); here = [a, v]; }
  return act[a](v, el);
}
function goBack() { const p = trail.pop(); if (!p) return close(); here = p; act[p[0]](p[1]); }
function close() { trail = []; here = null; stopCompass(); $('#sheet').hidden = $('#shade').hidden = true; layers(); back?.isConnected && back.focus(); }

// ---------- pages ----------
const TABS = { courses: 'Courses', rounds: 'Rounds', bag: 'My Bag', stats: 'Stats' };
const pageOf = t => ({ courses: coursesPage, rounds: roundsPage, bag: bagPage, stats: statsPage })[t]();
function page() {
  tabBar();
  $('#page').innerHTML = pageOf(tab);
  $('#bar').innerHTML = `<b class="num">${$('.lead').innerHTML}</b><span>${$('#page h1').innerHTML}</span>`;
  photo(); onScroll();
}
// The course the app opens on: your round, else the closest, else the last one played, else Harding Park.
const HOME = 'w16753068';
const isOpen = c => c.access === 'public' && !missing(c);
function featured() {
  const a = db.active && findCourse(db.active.course); if (a) return { c: a, why: 'Round in progress' };
  const by = db.loc && courses.filter(isOpen).reduce((m, c) => !m || G.dist(db.loc, c.at) < G.dist(db.loc, m.at) ? c : m, null); if (by) return { c: by, why: 'Closest to you' };
  const last = findCourse(db.rounds.at(-1)?.course); if (last) return { c: last, why: 'Last played' };
  const c = findCourse(HOME); return c && { c, why: 'Bay Area public course' };
}
// The featured course from above. Until its photo arrives, the built-in one is shown out of focus.
let shown = HOME, wanted = '', photoURL = '';
async function photo() {
  const c = featured()?.c, el = document.documentElement; if (!c) return;
  el.classList.toggle('soft', shown !== c.id);
  if (shown === c.id) { wanted = c.id; return; }
  if (wanted === c.id) return;
  wanted = c.id;
  if (c.id === HOME) { shown = HOME; el.style.removeProperty('--photo'); el.classList.remove('soft'); return; }
  try {
    const mid = k => c.holes.map(h => h.gc[k]).sort((a, b) => a - b)[c.holes.length >> 1], W = 6378137, x = mid(0) * Math.PI / 180 * W, y = Math.asinh(Math.tan(mid(1) * Math.PI / 180)) * W, r = 550;
    const res = await fetch(`${NAIP}?bbox=${[x - r, y - r, x + r, y + r].map(n => n.toFixed(0)).join(',')}&bboxSR=3857&imageSR=3857&size=1200,1200&format=jpg&f=image`, { signal: AbortSignal.timeout(60000) });
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) throw 0;
    const url = URL.createObjectURL(await res.blob()), im = new Image(); im.src = url; await im.decode();
    if (wanted !== c.id) return URL.revokeObjectURL(url);
    el.style.setProperty('--photo', `url("${url}")`); if (photoURL) URL.revokeObjectURL(photoURL); photoURL = url; shown = c.id; el.classList.remove('soft');
  } catch { if (wanted === c.id) wanted = ''; }
}
const hero = (title, lead, sub, btns = '', cls = '') => `<header class="hero ${cls}"><div class="text"><h1>${title}</h1><p class="lead num">${lead}</p>${sub ? `<p>${sub}</p>` : ''}${btns ? `<div class="btns">${btns}</div>` : ''}</div></header>`;
function coursesPage() {
  const a = db.active;
  const f = featured(), top = a ? hero('Round in progress', esc(findCourse(a.course)?.name || a.name), `Hole ${a.holes[a.i].ref}, ${a.holes.filter(h => h.s).length} of ${a.holes.length} scored`, '<button class="btn go" data-a="resume">Resume round</button>', 'tall')
    : f ? hero(f.why, esc(f.c.name), [f.c.holes.length + ' holes', 'Par ' + f.c.par, f.c.county].filter(Boolean).join(', '), `<button class="btn go" data-a="setup" data-v="${esc(f.c.id)}">Play here</button>`, 'tall') : hero('Free Birdie', 'Courses', '');
  return `${top}<div class="body">
  <div class="bar"><input id="q" type="search" placeholder="Search courses" aria-label="Search courses" value="${esc(query)}"><button class="btn" data-a="near">Near me</button></div>
  <div class="chips" role="group" aria-label="Which courses">${[['', 'Public'], ['1', 'All']].map(([v, l]) => `<button class="chip ${!!v === db.all ? 'on' : ''}" aria-pressed="${!!v === db.all}" data-a="filter" data-v="${v}">${l}</button>`).join('')}</div>
  <div id="list">${courseList()}</div>
  <p class="small">Course maps © OpenStreetMap contributors. Imagery and elevation: USGS. Weather: <a href="https://open-meteo.com/">Open-Meteo.com</a>.</p></div>`;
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
  const r = db.rounds.at(-1), t = r && total(r);
  return `${r ? hero('Last round', `${t.s}${t.full && t.n ? ` <small>${rel(t.s - t.par)}</small>` : ''}`, `${esc(r.name)}. ${new Date(r.date).toLocaleDateString()}, ${t.n} holes`, '', 'stat') : hero('Rounds', 'No rounds yet', 'Your scores will show up here.')}<div class="body"><h2>${db.rounds.length} saved on this phone</h2><div class="card wide">${db.rounds.map((r, i) => ({ r, i })).reverse().map(({ r, i }) => { const t = total(r); return `<button class="row" data-a="card" data-v="${i}"><span class="pair"><b>${esc(r.name)}</b><span class="dim sub">${new Date(r.date).toLocaleDateString()}, ${t.n} holes</span></span><span class="big">${t.s}</span><span class="dim num">${t.full ? rel(t.s - t.par) : ''}</span>${ICON.next}</button>`; }).join('') || '<div class="row dim">Finished rounds appear here.</div>'}</div>
  <div class="btns"><button class="btn" data-a="export">Export backup</button><button class="btn" data-a="import">Import backup</button></div><p class="sub">Rounds live only on this phone. Export a backup now and then.</p></div>`;
}
// Every measured shot by club, oldest first: distance, and yards right (+) or left (-) of the aim if known.
function shots() {
  if (shotCache) return shotCache;
  const m = {};
  for (const r of [...db.rounds, ...(db.active ? [db.active] : [])]) for (const h of r.holes) shotYards(h).forEach((y, i) => { const s = h.shots[i]; if (y) (m[s.club] ||= []).push({ y, off: s.aim ? G.offLine(s.at, s.aim, h.shots[i + 1]?.at || h.end) : null }); });
  return shotCache = m;
}
const tracked = () => Object.fromEntries(Object.entries(shots()).map(([k, v]) => [k, v.map(s => s.y)]));
const spreadOf = c => G.spread(shots()[c.name] || [], c.yd);
const lean = b => Math.abs(b) < 3 ? 'centered on your aim' : `usually ${rd(Math.abs(b))} yd ${b > 0 ? 'right' : 'left'} of your aim`;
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
  return `${hero('My Bag', `${db.bag.length} clubs`, 'How far you normally hit each club. These drive the club suggestions, so change them to your own numbers.')}<div class="body"><div class="card"><button class="row" role="switch" aria-checked="${db.auto}" data-a="auto"><span class="pair"><b>Automatic updates</b><span class="dim sub">Updates a club after each round, once you've tracked ${G.AUTO_SHOTS} shots with it.</span></span><span class="switch"></span></button></div><h2>Clubs, in yards</h2><div class="card wide">${db.bag.map((c, i) => { const s = t[c.name], on = db.auto && G.autoYards(s || []) != null, sp = spreadOf(c); return `<div class="row"><span class="pair"><b>${esc(c.name)}</b>${s ? `<span class="dim sub">Tracked: ${rd(median(s))} yd over ${s.length} shot${s.length > 1 ? 's' : ''}</span>` : ''}${sp.est ? '' : `<span class="dim sub">Finishes ${lean(sp.bias)}</span>`}${on ? '<span class="dim sub">Updates automatically</span>' : db.auto && s ? `<span class="dim sub">${G.AUTO_SHOTS - Math.min(G.AUTO_SHOTS - 1, s.length)} more to update automatically</span>` : ''}</span>${!on && s?.length > 2 && rd(median(s)) !== c.yd ? `<button class="link" data-a="use" data-v="${i}">Use</button>` : ''}<input class="num" type="number" inputmode="numeric" min="0" max="400" data-club="${i}" aria-label="${esc(c.name)} yards" value="${c.yd}" ${on ? 'disabled' : ''}><button class="sq" data-a="delclub" data-v="${i}" aria-label="Remove ${esc(c.name)}">${ICON.close}</button></div>`; }).join('')}</div><div class="bar"><input id="newclub" maxlength="24" placeholder="Add a club, e.g. 7 Wood" aria-label="New club name"><button class="btn" data-a="addclub">Add</button></div></div>`;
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
  const none = h.index == null, say = none ? `Finish ${need} more 18-hole round${need > 1 ? 's' : ''} with a course rating and slope. Two 9-hole rounds count as one.` : [move, `Based on ${h.count} score${h.count > 1 ? 's' : ''}`].filter(Boolean).join('. ');
  return `${hero('Free Birdie Handicap', none ? 'Not yet' : HC.showIndex(h.index), say, '', none ? '' : 'stat')}<div class="body">${h.waiting || un ? `<div class="tile">${h.waiting ? '<span class="dim sub">One 9-hole score is waiting for a second nine.</span>' : ''}${un ? `<span class="tag">${un} saved round${un > 1 ? 's need' : ' needs'} a rating. Open ${un > 1 ? 'them' : 'it'} in Rounds to add one.</span>` : ''}</div>` : ''}<button class="link" data-a="hcinfo">How this works</button>`;
}
function statsPage() {
  const hs = db.rounds.flatMap(r => r.holes).filter(h => h.s), P = hs.filter(h => h.par), fw = P.filter(h => h.par > 3 && h.fw), pt = hs.filter(h => h.p != null);
  if (!hs.length) return `${handicapCard()}<p>Finish a round to see your scoring, fairways, greens and putting.</p></div>`;
  const gir = P.filter(h => h.p != null), pct = (a, b) => b.length ? rd(100 * a.length / b.length) + '%' : 'n/a';
  const tile = (v, l) => `<div class="tile"><b class="num">${v}</b><span class="dim sub">${l}</span></div>`;
  const d = P.map(h => h.s - h.par), k = f => d.filter(f).length;
  return `${handicapCard()}<h2>${db.rounds.length} round${db.rounds.length > 1 ? 's' : ''}, ${hs.length} holes</h2><div class="tiles">
  ${tile(P.length ? (x => (x > 0 ? '+' : '') + x.toFixed(1))(18 * d.reduce((a, b) => a + b, 0) / P.length) : 'n/a', 'Average to par, per 18')}${tile(pt.length ? (18 * pt.reduce((a, h) => a + h.p, 0) / pt.length).toFixed(1) : 'n/a', 'Putts per 18')}
  ${tile(pct(fw.filter(h => h.fw === 'hit'), fw), 'Fairways hit')}${tile(pct(gir.filter(h => h.s - h.p <= h.par - 2), gir), 'Greens in regulation')}</div>
  <h2>Scores</h2><div class="card wide">${[['Birdie or better', k(x => x < 0)], ['Par', k(x => x === 0)], ['Bogey', k(x => x === 1)], ['Double or worse', k(x => x > 1)]].map(([l, n]) => `<div class="row"><span class="pair">${l}</span><b class="num">${n}</b></div>`).join('')}</div></div>`;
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
      await Promise.all([G.addElevation(fresh), G.addSlopes(fresh.flatMap(c => c.holes))]).catch(() => {});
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
  ${played(id) ? `<button class="link" data-a="history" data-v="${esc(id)}">Your history here</button>` : ''}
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
  db.active = { rating, ch, course: c.id, name: label(c), date: Date.now(), tee, i: Math.max(0, c.holes.findIndex(h => h.ref === from)), wind: 'auto', holes: c.holes.map(h => ({ ref: h.ref, par: h.par, ...(h.est && { est: true }), si: h.si, yd: h.tees[tee] || rd(G.lineLen(h.line) * G.YD), shots: [] })) };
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
let map, ready = false, course, me = null, gps = null, manual = null, target = null, aimed = false, atGreen = -1, plan = null, onGreen = false, watch = null, lock = null, gpsErr = '', hz = null;
const mk = {};
const R = () => db.active, H = () => course.holes[R().i], S = () => R().holes[R().i];
// Keep the hole clear of the panels: controls sit below the map in portrait, beside it on wide or short screens.
const wide = () => $('#dock').offsetWidth < $('#map').clientWidth * .6;
const pad = () => ({ top: $('#top').offsetHeight + 48, bottom: wide() ? 48 : $('#dock').offsetHeight + 48, left: wide() ? $('#yard').offsetWidth + 48 : onGreen ? $('#yard').offsetWidth + 24 : 72, right: wide() ? $('#dock').offsetWidth + 48 : onGreen ? $('#tools').offsetWidth + 24 : 64 });

function openRound() {
  course = findCourse(R().course);
  if (!course) return toast('That course is no longer saved on this phone.');
  $('#round').hidden = false; if (drawn) drawer(false); layers();
  manual = null; gps = null; atGreen = -1;
  if (!map) makeMap(); else { map.resize(); drawCourse(); }
  startGPS(); wake(); goHole(R().i); weather();
}
function closeRound() {
  $('#round').hidden = true; layers();
  if (watch != null) navigator.geolocation.clearWatch(watch); watch = null;
  lock?.release?.().catch(() => {}); lock = null; page();
}
async function wake() { try { if (!$('#round').hidden) lock = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('#round').hidden) { wake(); weather(); } });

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
        spread: { type: 'geojson', data: fc([]) }, slope: { type: 'geojson', data: fc([]) },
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
        { id: 'spread', type: 'fill', source: 'spread', paint: { 'fill-color': '#fff', 'fill-opacity': .2 } },
        { id: 'spreadl', type: 'line', source: 'spread', paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 2] } },
        { id: 'aimb', type: 'line', source: 'lines', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#000', 'line-opacity': .45, 'line-width': 5 } },
        { id: 'aim', type: 'line', source: 'lines', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#fff', 'line-width': 2.5 } },
        { id: 'slopeb', type: 'line', source: 'slope', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-opacity': .6, 'line-width': 6 } },
        { id: 'slope', type: 'line', source: 'slope', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['step', ['get', 's'], '#fff', 2, '#ffd84a', 4, '#ff8a5c'], 'line-width': 3 } },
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
    if (onGreen) return;
    const b = 8, f = map.queryRenderedFeatures([[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]], { layers: ['bunker', 'water'] })[0];
    hz = f ? course.feats[f.properties.n] : null;
    if (!f) { target = [e.lngLat.lng, e.lngLat.lat]; aimed = true; }
    refresh();
  });
  new ResizeObserver(() => { if (!$('#round').hidden) { map.resize(); frame(); } }).observe($('#map'));
  new ResizeObserver(credit).observe($('#dock'));
}
function drawCourse() {
  if (!ready) return;
  const g = H().green && H().green[0];
  map.getSource('course').setData(fc(course.feats.map((f, n) => poly(f.r, { k: f.k, n, cur: !!g && f.k === 'green' && f.r[0][0] === g[0] && f.r[0][1] === g[1] }))));
}
// Keep the map credit clear of the bottom panel, including after a rotation.
function credit() { $('#round').style.setProperty('--credit', wide() ? '8px' : $('#dock').offsetHeight + 8 + 'px'); }
function frame() { const h = H(); map.jumpTo({ ...G.holeCamera(onGreen ? { ...h, line: [[0, 1].map(k => h.gc[k] + (h.line[0][k] - h.gc[k]) * .01), h.gc] } : h, $('#map').clientWidth, $('#map').clientHeight, pad()), padding: pad() }); }
function goHole(i) {
  R().i = i; save(); target = null; hz = null; manual = null; onGreen = false;
  refresh(); drawCourse(); frame(); refresh(); weather();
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
  if (!aimed || G.dist(target, h.gc) > G.dist(me, h.gc) + 5) { target = planFor(db.bag.reduce((a, c) => c.yd > a.yd ? c : a)).to; aimed = false; plan = null; }
  const g = G.greenYards(me, h), pl = G.playsLike(g.center, me, h.gc, h, windNow());
  const d1 = G.yards(me, target), d2 = G.yards(target, h.gc), atPin = d2 < 6;
  const need = atPin ? pl : G.playsLike(d1, me, target, h, windNow()), club = suggested();
  const fall = onGreen && G.slopeWords(h);
  const zone = !onGreen && db.spread && club && !g.on && d1 >= 30 ? shotZone(club, target, plan == null && Math.min(d1, reach(club, target))) : null, risk = zone ? risks(zone) : '';
  $('#top').innerHTML = `<button class="pane sq" data-a="menu" aria-label="Round menu">${ICON.menu}</button><div class="pane hole"><button class="sq" data-a="prev" aria-label="Previous hole" ${R().i ? '' : 'disabled'}>${ICON.prev}</button><button class="mid" data-a="holes"><b>Hole ${h.ref}</b><span>${[s.par && 'Par ' + s.par + (s.est ? '?' : ''), s.yd + ' yd', h.si && 'SI ' + h.si].filter(Boolean).join(', ')}</span></button><button class="sq" data-a="next" aria-label="Next hole" ${R().i < course.holes.length - 1 ? '' : 'disabled'}>${ICON.next}</button></div>`;
  $('#yard').className = $('#tools').className = 'pane';
  $('#yard').innerHTML = g.on ? '<div class="c"><b class="word">On the green</b></div>' : `<div class="c">Center<b>${rd(g.center)}</b></div>${g.back || g.front ? `<div class="fb">${g.front ? `<div>Front<b>${rd(g.front)}</b></div>` : ''}${g.back ? `<div>Back<b>${rd(g.back)}</b></div>` : ''}</div>` : ''}${Math.abs(pl - g.center) >= 2 ? `<div class="pl">Plays like<b>${rd(pl)}</b></div>` : ''}`;
  $('#tools').innerHTML = `<button data-a="center">Fit hole</button><button data-a="green" aria-pressed="${onGreen}">Green</button><button data-a="plan">Plan shot</button><button data-a="wind">${windLabel()}</button>${o.src === 'man' ? '<button data-a="usegps">Reset spot</button>' : ''}`;
  const tr = s.shots.length && !s.end;
  $('#dock').className = 'pane';
  $('#dock').innerHTML = `<button class="src ${o.src}" data-a="gpsinfo"><i></i><span>${esc(o.msg)}</span>${ICON.next}</button>
  ${onGreen ? fall ? `<div class="club"><b>${fall.how === 'Nearly flat' ? 'Nearly flat overall' : `${fall.how} slope, down to the ${fall.to}`}</b><b class="num">${fall.s.toFixed(1)}%</b></div><p class="small">Arrows point downhill. Longer is steeper.${fall.year ? ` Surveyed around ${fall.year}.` : ''}</p>` : '<p class="sub">No reliable slope data for this green.</p>' : ''}
  ${club && !g.on && !onGreen ? `<div class="club pick"><span class="pair"><span class="dim sub">${atPin ? 'To the green' : 'To your target'}</span><b>${esc(club.name)}</b></span><b class="num">${club.yd} yd</b></div>` : ''}${risk ? `<div class="tag">${risk} in range</div>` : ''}
  <div class="btns"><button class="btn" data-a="shot">${tr ? 'Next shot' : 'Track shot'}</button>${tr ? '<button class="btn" data-a="ongreen">On green</button>' : ''}<button class="btn go" data-a="score">${s.s ? 'Score: ' + s.s : 'Enter score'}</button></div>`;
  credit();
  if (!ready) return;
  const pts = [...s.shots.map(x => x.at), ...(s.end ? [s.end] : [])];
  map.getSource('slope').setData(fc(onGreen ? G.slopeArrows(h).map(a => ({ type: 'Feature', properties: { s: a.s }, geometry: { type: 'LineString', coordinates: a.line } })) : []));
  const hide = g.on || onGreen;
  map.getSource('lines').setData(fc([...(hide ? [] : [lineF([me, target], 'aim')]), ...(atPin || hide ? [] : [lineF([target, h.gc], 'aim')]), ...(pts.length > 1 ? [lineF(pts, 'shot')] : [])]));
  map.getSource('spread').setData(fc(zone ? [poly(zone, {})] : []));
  put('pin', onGreen ? null : h.gc);
  put('me', me); if (mk.me.isDraggable() !== (o.src !== 'gps')) mk.me.setDraggable(o.src !== 'gps'); mk.me.getElement().className = mk.me.getElement().className.replace(/ man\b/, '') + (o.src === 'gps' ? '' : ' man');
  put('tgt', hide ? null : target); put('d1', hide ? null : mid(me, target), rd(d1)); put('d2', atPin || hide ? null : mid(target, h.gc), rd(d2));
  if (hz && !onGreen) { const y = G.hazardYards(me, hz.r); put('haz', G.centroid(hz.r), `${hz.k === 'water' ? 'Water' : 'Bunker'}<br>Reach <b>${rd(y.reach)}</b> Carry <b>${rd(y.carry)}</b>`); } else put('haz', null);
}

// ---------- weather ----------
// Live conditions for the course from Open-Meteo. Only the course's rounded position is sent.
const FRESH = 15 * 60e3, STALE = 2 * 3600e3;
let wxBusy = false, wxTry = 0;
async function weather(force) {
  const r = R(); if (!r || !course || wxBusy || (!force && (Date.now() - (r.wx?.at || 0) < FRESH || Date.now() - wxTry < 60e3))) return;
  wxBusy = true; wxTry = Date.now();
  try {
    const p = course.holes[0].line[0], c = (await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p[1].toFixed(2)}&longitude=${p[0].toFixed(2)}&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`, { signal: AbortSignal.timeout(15000) })).current;
    const wx = { w: c.wind_speed_10m, dir: c.wind_direction_10m, g: c.wind_gusts_10m, t: c.temperature_2m, at: Date.now() };
    if ([wx.w, wx.dir, wx.t].every(Number.isFinite)) { r.wx = wx; save(); }
  } catch { /* no signal: keep the last reading until it is stale */ }
  wxBusy = false;
  if (R() === r && !$('#round').hidden) refresh();
}
const live = () => R().wx && Date.now() - R().wx.at < STALE ? R().wx : null;
const windNow = () => R().wind === 'auto' ? live() || 'calm' : R().wind;
const WIND = { auto: 'Live', calm: 'Calm or across', into: 'Into you', help: 'Helping' };
function windWords(b) {
  const { head, side } = G.windOn(b, live()), h = rd(Math.abs(head)), s = rd(Math.abs(side));
  return [h && `${h} mph ${head > 0 ? 'into you' : 'helping'}`, s && `${s} mph ${side > 0 ? 'left to right' : 'right to left'}`].filter(Boolean).join(', ') || 'Calm';
}
function windLabel() {
  const w = live();
  if (R().wind !== 'auto') return `Wind<br>${{ calm: 'calm', into: 'into', help: 'helping' }[R().wind]}`;
  if (!w) return `Wind<br>${wxBusy ? 'loading' : 'not set'}`;
  // The arrow points where the wind is blowing, with the hole running up the screen.
  return `<svg viewBox="0 0 24 24" role="img" aria-label="Wind, ${windWords(G.bearing(H().line[0], H().gc))}"><g transform="rotate(${rd(w.dir + 180 - G.bearing(H().line[0], H().gc))} 12 12)"><path d="M12 20V4M6 10l6-6 6 6"/></g></svg>${rd(w.w)} mph`;
}
function windSheet() {
  const w = live(), auto = R().wind === 'auto', b = G.bearing(me, target), yd = G.yards(me, H().gc), p = G.playsParts(yd, me, H().gc, H(), windNow());
  const from = w && ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][rd(w.dir / 45) % 8], sign = n => `${rd(n) > 0 ? '+' : ''}${rd(n) || 0} yd`;
  sheet(`<h3>Wind and weather</h3>${auto ? w ? `<p><b>${windWords(b)}</b> on the line to your target.</p><p>${rd(w.w)} mph from the ${from}${w.g > w.w + 3 ? `, gusting to ${rd(w.g)}` : ''}. ${rd(w.t)}°F. Checked at ${new Date(w.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>` : '<p>Live weather could not be loaded, so wind is left out. Try again, or set it yourself.</p>' : '<p>You set the wind yourself, at roughly 10 mph.</p>'}
  <div class="chips">${Object.entries(WIND).map(([k, l]) => `<button class="chip ${R().wind === k ? 'on' : ''}" aria-pressed="${R().wind === k}" data-a="setwind" data-v="${k}">${l}</button>`).join('')}</div>
  <h2>To the center of the green</h2><div class="card">${[['Measured', rd(yd) + ' yd'], ['Slope', sign(p.slope)], ['Wind', sign(p.wind)], ...(auto && w ? [['Temperature', sign(p.temp)]] : []), ['Plays like', rd(yd + p.slope + p.wind + p.temp) + ' yd']].map(([l, v]) => `<div class="row"><span class="pair">${l}</span><b class="num">${v}</b></div>`).join('')}</div>
  <p class="sub">These are rules of thumb. Live wind is an area forecast, so trust what you feel on the course.</p>`);
}

// ---------- shot planning ----------
const suggested = () => plan != null && db.bag[plan] || G.pickClub(G.playsLike(G.yards(me, target), me, target, H(), windNow()), db.bag);
// How far a club really goes from here once slope, wind and temperature are counted.
function reach(c, to) { const d = G.yards(me, to), n = G.playsLike(d, me, to, H(), windNow()); return d > 1 && n > 1 ? c.yd * Math.min(1.5, Math.max(.6, d / n)) : c.yd; }
function shotZone(c, to, at) { const y = at || reach(c, to), sp = spreadOf(c), k = y / (c.yd || y); return G.spreadRing(me, to, y, { side: sp.side * k, long: sp.long * k, bias: sp.bias * k }); }
function risks(ring) {
  const f = course.feats.filter(x => (x.k === 'bunker' || x.k === 'water') && G.overlap(x.r, ring)), b = f.filter(x => x.k === 'bunker').length;
  return [b && `${b} bunker${b > 1 ? 's' : ''}`, f.length > b && 'water'].filter(Boolean).join(' and ').replace(/^./, x => x.toUpperCase());
}
function planFor(c) { const h = H(), a = G.defaultTarget(me, h, c.yd), y = reach(c, a), to = G.defaultTarget(me, h, y); return { y, to }; }
const played = id => db.rounds.some(r => r.course === id);
function planSheet() {
  const h = H(), dg = G.yards(me, h.gc), past = G.history(db.rounds, course.id, h.ref), cur = suggested();
  const list = db.bag.map((c, i) => ({ c, i, ...(c.yd > 0 && planFor(c)) })).filter(x => x.y && x.y <= dg + 15).sort((a, b) => b.y - a.y).slice(0, 8);
  sheet(`<h3>Plan this shot</h3>${past ? `<p>${pastWords(past)}</p>` : ''}
  <div class="card">${list.map(({ c, i, y, to }) => { const z = risks(shotZone(c, to, y)), left = rd(Math.max(0, dg - y)); return `<button class="row" data-a="useclub" data-v="${i}" aria-pressed="${plan === i}"><span class="pair"><b>${esc(c.name)}</b><span class="dim sub">Goes about ${rd(y)} yd. ${left > 10 ? `About ${left} yd left` : 'Reaches the green'}</span>${z ? `<span class="tag">${z} in range</span>` : ''}</span>${plan === i ? '<span class="link">Chosen</span>' : ICON.next}</button>`; }).join('') || '<div class="row dim">You are closer than your shortest club. Play a partial shot.</div>'}</div>
  <button class="btn" data-a="compass" data-v="green">Can't see it? Use the compass</button>
  ${plan != null ? '<button class="link" data-a="autoclub">Let the app choose the club</button>' : ''}
  <div class="card"><button class="row" role="switch" aria-checked="${db.spread}" data-a="spread"><span class="pair"><b>Show shot spread</b><span class="dim sub">The outlined area holds about 8 in 10 shots.</span></span><span class="switch"></span></button></div>
  <p class="sub">${cur && !spreadOf(cur).est ? `Your ${esc(cur.name)} spread comes from ${spreadOf(cur).n} tracked shots.` : `Spread is a rough estimate until you've tracked ${G.SPREAD_SHOTS} shots with a club. Put the white circle where you're aiming before you mark each one.`} Only bunkers and water on the course map are checked, not trees or out of bounds.</p>`);
}

// ---------- blind shot compass ----------
let cmp = null;
const ORIENT = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
function stopCompass() { if (cmp) { removeEventListener(ORIENT, cmp.on); clearTimeout(cmp.t); cmp = null; } }
function compassSheet(to) {
  stopCompass();
  const now = new Date(), decl = CP.declination(H().gc[1], H().gc[0], now.getFullYear() + now.getMonth() / 12), src = origin().src;
  sheet(`<h3>Blind shot compass</h3><div class="chips" role="group" aria-label="Point me to">${[['green', 'Green'], ['target', 'White circle']].map(([k, l]) => `<button class="chip ${k === to ? 'on' : ''}" aria-pressed="${k === to}" data-a="compass" data-v="${k}">${l}</button>`).join('')}</div>
  <svg id="dial" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92"/><path d="M100 2v16"/><g id="needle" hidden><path d="M100 28 136 132 100 112 64 132Z"/></g></svg>
  <p id="cmp-word" class="big">Starting compass</p><p id="cmp-sub"></p>
  <p class="sub">Hold the phone flat, top edge pointing away from you, and turn until the arrow points straight up.${src === 'gps' ? '' : ` This is measured from ${src === 'tee' ? 'the tee' : 'the spot you set'}, not your GPS position.`}</p>
  <p class="sub">Phone compasses are often 5 to 10 degrees off, and more near carts, clubs or magnetic cases. Use it for a rough line, then pick a landmark. Make sure nobody is ahead of you.</p>`);
  const me2 = cmp = { v: null };
  cmp.on = e => {
    if (cmp !== me2 || $('#sheet').hidden || !$('#dial')) return stopCompass();
    const h = CP.heading(e, screen.orientation?.angle ?? window.orientation ?? 0); if (h == null) return;
    // Smooth the jitter, working on the circle so 359 and 1 average to 0.
    const a = h * Math.PI / 180, k = cmp.v ? .25 : 1, v = cmp.v || [0, 0]; cmp.v = [v[0] + (Math.sin(a) - v[0]) * k, v[1] + (Math.cos(a) - v[1]) * k];
    const goal = to === 'green' ? H().gc : target, t = CP.turn(G.bearing(me, goal), Math.atan2(cmp.v[0], cmp.v[1]) * 180 / Math.PI + decl), n = rd(Math.abs(t)), acc = e.webkitCompassAccuracy;
    $('#needle').removeAttribute('hidden'); $('#needle').setAttribute('transform', `rotate(${t.toFixed(1)} 100 100)`); $('#dial').classList.toggle('on', n <= 3);
    $('#cmp-word').textContent = n <= 3 ? 'On line' : n > 150 ? 'Behind you' : `Turn ${t > 0 ? 'right' : 'left'} ${n}°`;
    $('#cmp-sub').textContent = `${rd(G.yards(me, goal))} yd to the ${to === 'green' ? 'center of the green' : 'white circle'}.${acc > 0 ? ` Your phone rates its compass as within ${rd(acc)}°.` : ''}${acc > 15 ? ' Wave the phone in a figure 8 to improve it.' : ''}`;
  };
  const fail = m => { if (cmp === me2 && !cmp.v && $('#cmp-word')) { $('#cmp-word').textContent = 'Compass not available'; $('#cmp-sub').textContent = m; } };
  const listen = () => { if (cmp !== me2) return; addEventListener(ORIENT, cmp.on); cmp.t = setTimeout(() => fail('This device is not sending compass readings.'), 4000); };
  // iPhones only show the permission question straight after a tap.
  const ask = window.DeviceOrientationEvent?.requestPermission;
  if (!ask) return listen();
  ask.call(DeviceOrientationEvent).then(r => r === 'granted' ? listen() : fail('Motion access was not allowed. Close the app fully, open it again and tap Allow.')).catch(() => fail('Close this and open the compass again.'));
}

// ---------- hole history ----------
function pastWords(p) {
  const tee = p.left + p.hit + p.right, miss = p.left === p.right ? '' : p.left > p.right ? ' You miss left more than right.' : ' You miss right more than left.';
  return `You've played this hole ${p.n === 1 ? 'once' : p.n + ' times'}. Average ${p.avg.toFixed(1)}, best ${p.best}.${tee ? ` Fairway hit ${p.hit} of ${tee}.${miss}` : ''}`;
}
function historySheet(id) {
  const c = findCourse(id), rs = db.rounds.filter(r => r.course === id), full = rs.map(total).filter(t => t.n === c?.holes.length).map(t => t.s);
  const side = p => p.left + p.right ? p.left === p.right ? 'Both' : p.left > p.right ? 'Left' : 'Right' : '';
  sheet(`<h3>${esc(rs[0]?.name || label(c))}</h3><p>${rs.length} round${rs.length === 1 ? '' : 's'}${full.length ? `. Best full round ${Math.min(...full)}` : ''}</p>
  <div class="tw"><table><tr><th>Hole</th><th>Par</th><th>Average</th><th>Best</th><th>Miss</th></tr>${(c?.holes || []).map(h => { const p = G.history(db.rounds, id, h.ref); return `<tr><td>${h.ref}</td><td>${h.par || ''}</td><td>${p ? p.avg.toFixed(1) : ''}</td><td>${p ? p.best : ''}</td><td>${p ? side(p) : ''}</td></tr>`; }).join('')}</table></div>
  <p class="sub">Miss is the side your tee shots miss most, from the scores you saved.</p>`);
}

// ---------- shots and scores ----------
function shotYards(h) { return h.shots.map((x, i) => { const to = h.shots[i + 1]?.at || h.end; return to ? rd(G.yards(x.at, to)) : null; }); }
function shotSheet() {
  const s = S(), y = shotYards(s), hint = suggested();
  sheet(`<h3>Which club?</h3><p>Pick it while standing at your ball, with the white circle on your aim. The distance fills in when you mark the next one.</p><div class="chips">${db.bag.map((c, i) => `<button class="chip ${c === hint ? 'on' : ''}" data-a="club" data-v="${i}">${esc(c.name)}</button>`).join('')}</div>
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
  return d && Array.isArray(d.bag) && d.bag.every(c => typeof c.name === 'string' && num(c.yd)) && Array.isArray(d.rounds) && d.rounds.every(r => typeof r.name === 'string' && num(r.date) && (r.rating == null || HC.validRating(r.rating) && num(r.rating.cr) && num(r.rating.slope)) && opt(r.ch) && Array.isArray(r.holes) && r.holes.every(h => num(h.ref) && num(h.yd) && opt(h.par) && opt(h.s) && opt(h.p) && Array.isArray(h.shots) && h.shots.every(s => pt(s.at) && (s.aim == null || pt(s.aim)) && typeof s.club === 'string') && (h.end == null || pt(h.end))));
}

// ---------- tab bar, drawer and gestures ----------
const NAMES = Object.keys(TABS), calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches, clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const parts = ds => `<svg viewBox="0 0 24 24" aria-hidden="true">${ds.map(d => `<path d="${d}"/>`).join('')}</svg>`;
const TABICON = { courses: parts(['M6 21V3', 'M6 3l12 5-12 5']), rounds: parts(['M4 6h.01M9 6h11', 'M4 12h.01M9 12h11', 'M4 18h.01M9 18h11']), bag: parts(['M9 9V3M12 9V5M15 9V3', 'M7 9h10v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM7 14h10']), stats: parts(['M5 20v-7', 'M12 20V4', 'M19 20v-11']), more: parts(['M4 7h16', 'M4 12h16', 'M4 17h16']) };
function tabBar() {
  const k = $('#keys');
  if (!k.children.length) k.innerHTML = `<i id="dot"></i>${NAMES.map(t => `<button data-a="tab" data-v="${t}">${TABICON[t]}<span>${TABS[t]}</span></button>`).join('')}<button data-a="more" aria-label="Menu" aria-expanded="false" aria-controls="menu">${TABICON.more}</button>`;
  k.querySelectorAll('[data-a=tab]').forEach(b => { const on = b.dataset.v === tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  dot(NAMES.indexOf(tab));
}
const dot = i => $('#keys').style.setProperty('--i', i);

// Moves an element sideways. A newer move on the same element replaces the older one.
const moves = new WeakMap();
function move(el, x, ms = 0) {
  const id = {}; moves.set(el, id); if (calm()) ms = 0;
  el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1)` : 'none'; el.style.transform = `translateX(${x}px)`;
  const end = () => { const ok = moves.get(el) === id; if (ok && !x) el.style.transition = el.style.transform = ''; return ok; };
  return ms ? new Promise(r => setTimeout(() => r(end()), ms)) : Promise.resolve(end());
}
const slideIn = (el, from, ms = 240) => { move(el, from); el.offsetWidth; return move(el, 0, ms); };
function showTab(v, from = 0) { if (v !== tab) { tab = v; page(); scrollTo(0, 0); onScroll(); if (from) slideIn($('#page'), from); } }

// The tab bar shrinks in step with the scroll: 0 is full size, 1 is icons only, over 120 px of travel.
// It can stop anywhere while a finger is down, then settles to the nearer end.
const TRAVEL = 120;
let lastY = 0, small = 0, touching = false, settleT;
function shrinkTo(m, follow) { small = m; const t = $('#tabs'); t.classList.toggle('follow', !!follow); t.style.setProperty('--m', +m.toFixed(3)); document.documentElement.classList.toggle('mini', m === 1); }
function settle() { clearTimeout(settleT); settleT = setTimeout(() => { if (!touching) shrinkTo(small > .5 && scrollY > TRAVEL / 2 ? 1 : 0); }, 120); }
for (const k of ['touchstart', 'touchend', 'touchcancel']) addEventListener(k, e => { touching = e.touches.length > 0; if (!touching && small % 1) settle(); }, { passive: true });
// The hero title hands over to the small one.
function onScroll() {
  const max = document.documentElement.scrollHeight - innerHeight, y = clamp(scrollY, 0, Math.max(0, max)), d = y - lastY, lead = $('.lead');
  lastY = y;
  // A jump, such as changing tabs, animates instead of following.
  if (d) { const m = Math.min(clamp(small + d / TRAVEL, 0, 1), y / TRAVEL); if (m !== small) shrinkTo(m, Math.abs(d) < 200); settle(); }
  if (!lead) return;
  const bar = $('#bar'), p = clamp((bar.offsetTop + bar.offsetHeight + 24 - lead.getBoundingClientRect().bottom) / 48, 0, 1);
  lead.style.opacity = 1 - p; bar.style.opacity = p; bar.classList.toggle('on', p > 0);
}
addEventListener('scroll', () => { if (grown) shrink(); onScroll(); }, { passive: true });
addEventListener('resize', () => { onScroll(); if (drawn) push(1); });

// The tab bar grows into a menu: everything from the menu button, or one tab's shortcuts when it is held.
function shortcuts(k) {
  const f = featured(), last = db.rounds.length - 1, play = db.active ? ['Resume round', 'resume'] : f && [`Play ${f.c.name}`, 'setup', f.c.id], near = ['Courses near me', 'nearby'], card = last >= 0 && ['Last scorecard', 'card', last], hc = ['How the handicap works', 'hcinfo'], club = ['Add a club', 'newclub'];
  return { more: [play, near, card, club, ['Settings and more', 'drawer']], courses: [play, ['Search courses', 'search'], near], rounds: [card, ['Export backup', 'export'], ['Import backup', 'import']], bag: [club, [`Turn automatic updates ${db.auto ? 'off' : 'on'}`, 'auto', 'menu']], stats: [card, hc] }[k].filter(Boolean);
}
function grow(k) {
  grown = k; shrinkTo(0);
  $('#menu').innerHTML = `<p class="small">${k === 'more' ? 'Menu' : TABS[k] + ' shortcuts'}</p>${shortcuts(k).map(([l, a, v]) => `<button data-a="${a}" ${v != null ? `data-v="${esc(v)}"` : ''}>${esc(l)}</button>`).join('')}`;
  $('#tabs').classList.add('open'); $('[data-a=more]').setAttribute('aria-expanded', 'true'); $('[data-a=more]').setAttribute('aria-label', 'Close menu');
  $('#veil').hidden = false; $('#veil').style.opacity = ''; layers(); $('#menu button').focus({ preventScroll: true });
}
function shrink() {
  if (!grown) return; grown = '';
  $('#tabs').classList.remove('open'); const m = $('[data-a=more]'); m.setAttribute('aria-expanded', 'false'); m.setAttribute('aria-label', 'Menu');
  if ($('#menu').contains(document.activeElement)) m.focus({ preventScroll: true });
  $('#veil').hidden = !drawn; layers(); setTimeout(() => { if (!grown) $('#menu').innerHTML = ''; }, 260);
}

// The drawer pushes the page aside. p runs from 0 (closed) to 1 (open).
function drawerPage() {
  const sw = (a, on, t, s) => `<button class="row" role="switch" aria-checked="${on}" data-a="${a}" data-v="drawer"><span class="pair"><b>${t}</b><span class="dim sub">${s}</span></span><span class="switch"></span></button>`, go = (a, t) => `<button class="row" data-a="${a}"><b class="pair">${t}</b>${ICON.next}</button>`;
  $('#drawer').innerHTML = `<div class="head"><h3>Free Birdie</h3><button class="sq" data-a="undraw" aria-label="Close">${ICON.close}</button></div>
  <h2>Settings</h2><div class="card">${sw('auto', db.auto, 'Automatic bag updates', `After ${G.AUTO_SHOTS} tracked shots per club`)}${sw('spread', db.spread, 'Show shot spread', 'The dashed outline on the map')}</div>
  <h2>Your data</h2><div class="card">${go('export', 'Export backup')}${go('import', 'Import backup')}</div>
  <h2>Help</h2><div class="card">${go('gestures', 'Gestures')}${go('hcinfo', 'How the handicap works')}</div>
  <p class="small">Rounds live only on this phone.</p>`;
}
function push(p, ms = 0) {
  const d = $('#drawer'), w = d.offsetWidth; $('#veil').style.transition = ms && !calm() ? `opacity ${ms}ms` : 'none'; $('#veil').style.opacity = p;
  return Promise.all([...['#page', '#tabs', '#bar'].map(s => move($(s), p * w, ms)), move(d, (p - 1) * w || 0, ms)]);
}
function openDrawer() { if ($('#drawer').hidden) { drawerPage(); $('#drawer').hidden = false; push(0); $('#drawer').offsetWidth; } $('#veil').hidden = false; }
async function drawer(on) {
  if (on) openDrawer(); const was = drawn; drawn = on; layers();
  if (on) $('#drawer').focus({ preventScroll: true }); else if (was) $('[data-a=more]').focus({ preventScroll: true });
  const [ok] = await push(+on, 280);
  if (ok && !on && !drawn) { $('#drawer').hidden = true; $('#veil').hidden = !grown; $('#veil').style.opacity = ''; }
}

// One sideways swipe at a time. Where it starts decides what it does; the map keeps its own gestures.
let sw = null, mute = false, hold = 0;
function zone(t) {
  if (t.closest('#sheet')) return 'sheet';
  if (drawn) return 'drawer';
  if (grown) return '';
  if (t.closest('#round')) return t.closest('.pane') ? 'round' : '';
  return t.closest('#page') ? 'tabs' : '';
}
// Shows the neighboring tab beside this one while swiping. It is only a picture until the swipe is finished.
let peeked = '';
function peek(t) {
  if (t === peeked) return; peeked = t; $('#peek').hidden = !t;
  $('#peek').innerHTML = t ? pageOf(t).replace(/ id="[^"]*"/g, '') : '';
}
function dragTo(s) {
  const dx = s.dx, w = innerWidth, i = NAMES.indexOf(tab);
  if (s.z === 'sheet') return move($('#sheet'), Math.max(0, dx));
  if (s.z === 'round') return move($('#round'), Math.max(0, dx));
  if (s.z === 'drawer') return push(clamp(1 + dx / $('#drawer').offsetWidth, 0, 1));
  if (!i && dx > 0) { openDrawer(); move($('#page'), 0); return push(clamp(dx / $('#drawer').offsetWidth, 0, 1)); }
  if (!$('#drawer').hidden) { push(0); $('#drawer').hidden = $('#veil').hidden = true; }
  const to = NAMES[i - Math.sign(dx)] || ''; peek(to); if (to) move($('#peek'), dx - Math.sign(dx) * w);
  dot(clamp(i - dx / w, 0, NAMES.length - 1)); return move($('#page'), to ? dx : dx * .25);
}
async function drop(s, cancel) {
  $('#keys').classList.remove('drag');
  const dx = s.dx, w = innerWidth, far = !cancel && (Math.abs(dx) > Math.min(w * .3, 140) || Math.abs(s.v) > .4 && Math.abs(dx) > 32 && s.v * dx > 0), i = NAMES.indexOf(tab);
  if (s.z === 'sheet') {
    const el = $('#sheet'); if (!far || dx < 0) return move(el, 0, 200);
    if (await move(el, w, 160)) { const more = trail.length; goBack(); more ? slideIn(el, -48) : move(el, 0); }
  } else if (s.z === 'round') {
    const el = $('#round'); if (!far || dx < 0) return move(el, 0, 200);
    if (await move(el, w, 160)) { closeRound(); move(el, 0); toast('Round saved. Resume any time.'); }
  } else if (s.z === 'drawer') drawer(!(far && dx < 0));
  else if (!i && dx > 0) drawer(far);
  else {
    const to = NAMES[i - Math.sign(dx)], el = $('#page');
    const go = far && to, side = Math.sign(dx) * w;
    dot(go ? NAMES.indexOf(to) : i); if (to) move($('#peek'), go ? 0 : -side, 200);
    if (await move(el, go ? side : 0, 200)) { if (go) { showTab(to); move(el, 0); } peek(''); }
  }
}
document.addEventListener('pointerdown', e => {
  if (!e.isPrimary) { if (sw?.on) drop(sw, true); sw = null; clearTimeout(hold); return; }
  mute = false; clearTimeout(hold); if (sw?.on) drop(sw, true); sw = null;
  const b = e.target.closest('#keys [data-a=tab]');
  if (b && !grown) hold = setTimeout(() => { mute = true; hold = 0; grow(b.dataset.v); }, 450);
  if (e.pointerType === 'mouse') return;
  const z = zone(e.target); if (z || b) sw = { z, x: e.clientX, y: e.clientY, dx: 0, v: 0, t: e.timeStamp, id: e.pointerId };
}, true);
document.addEventListener('pointermove', e => {
  if (!sw || e.pointerId !== sw.id) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (Math.hypot(dx, dy) > 10) clearTimeout(hold);
  if (!sw.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) || !sw.z) return void (Math.hypot(dx, dy) > 10 && (sw = null));
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && (sw.z === 'sheet' || sw.z === 'round')) return void (sw = null);
    sw.on = mute = true; sw.x += Math.sign(dx) * 12; $('#keys').classList.add('drag'); if (sw.z === 'round') page();
    // Panels redraw as GPS updates, so follow the finger from an element that stays.
    try { $({ sheet: '#sheet', round: '#round', tabs: '#page', drawer: '#veil' }[sw.z]).setPointerCapture(e.pointerId); } catch { /* finger already lifted */ }
  }
  const nx = e.clientX - sw.x, dt = e.timeStamp - sw.t; if (dt > 0) { sw.v = sw.v * .4 + (nx - sw.dx) / dt * .6; sw.t = e.timeStamp; }
  sw.dx = nx; dragTo(sw);
});
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, e => { clearTimeout(hold); if (!sw || e.pointerId !== sw.id) return; const s = sw; sw = null; if (e.timeStamp - s.t > 100) s.v = 0; if (s.on) drop(s, k === 'pointercancel'); });
// Lifting the finger after a hold or a swipe is not a tap.
document.addEventListener('click', e => { if (mute && e.detail) { e.stopPropagation(); e.preventDefault(); } mute = false; }, true);
$('#tabs').addEventListener('contextmenu', e => { const b = e.target.closest('[data-a=tab]'); if (!b) return; e.preventDefault(); clearTimeout(hold); if (!grown) grow(b.dataset.v); });
$('#veil').addEventListener('click', () => { if (grown) shrink(); else drawer(false); });

// ---------- actions ----------
const act = {
  tab: v => { shrink(); if (v === tab) return scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); showTab(v, 48 * Math.sign(NAMES.indexOf(v) - NAMES.indexOf(tab))); },
  close, back: goBack, resume: openRound, setup, more: () => grown ? shrink() : grow('more'), drawer: () => drawer(true), undraw: () => drawer(false),
  search: () => { showTab('courses'); $('#q').focus(); }, nearby: () => { showTab('courses'); act.near(); }, newclub: () => { showTab('bag'); $('#newclub').focus(); },
  gestures: () => sheet(`<h3>Gestures</h3><div class="card">${[['Swipe left or right', 'Move between tabs. On Courses, swipe right for settings.'], ['Hold a tab', 'See shortcuts for it.'], ['Swipe right on a sheet', 'Go back.'], ['Swipe right on a hole panel', 'Leave the round and resume later. Swiping the map still moves the map.'], ['Tap the current tab', 'Jump to the top.']].map(([a, b]) => `<div class="row"><span class="pair"><b>${a}</b><span class="dim sub">${b}</span></span></div>`).join('')}</div><p class="sub">Everything here also has a button, so you never need a gesture.</p>`), start: id => start(id),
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
  green: () => { onGreen = !onGreen; refresh(); frame(); }, center: () => { onGreen = false; target = null; hz = null; refresh(); frame(); refresh(); }, usegps: () => { manual = null; target = null; refresh(); },
  holes: () => cardSheet(R()),
  menu: () => sheet(`<h3>${esc(R().name)}</h3><div class="btns col"><button class="btn" data-a="holes">Scorecard</button>${played(R().course) ? `<button class="btn" data-a="history" data-v="${esc(R().course)}">Your history here</button>` : ''}<button class="btn" data-a="leave">Leave and resume later</button><button class="btn go" data-a="finish">Finish round</button><button class="btn bad" data-a="discard">Discard round</button></div>`),
  leave: () => { close(); closeRound(); },
  finish: () => { if (!total(R()).n) return toast('Enter at least one score first.'); const { i, wind, wx, ...r } = R(); db.rounds.push(r); db.active = null; save(); const ch = autoBag(); tab = 'rounds'; closeRound(); cardSheet(r, db.rounds.length - 1); if (ch.length) toast(`Bag updated: ${ch.join(', ')}`); },
  auto: v => { db.auto = !db.auto; save(); const ch = autoBag(); page(); if (v === 'drawer') drawerPage(); $(`${v === 'drawer' ? '#drawer' : '#page'} [data-a=auto]`)?.focus(); if (ch.length || v === 'menu') toast(ch.length ? `Bag updated: ${ch.join(', ')}` : `Automatic updates ${db.auto ? 'on' : 'off'}`); },
  discard: () => confirmSheet('Discard this round?', 'Its scores and shots will be deleted.', 'discard2', '', 'Discard'), discard2: () => { db.active = null; save(); close(); closeRound(); },
  wind: () => windSheet(),
  setwind: async v => { R().wind = v; save(); refresh(); if (v === 'auto' && !live()) await weather(true); if (!$('#sheet').hidden && $('[data-a=setwind]')) { windSheet(); $(`[data-a=setwind][data-v=${v}]`).focus(); } },
  compass: v => { compassSheet(v); $(`#sheet [data-a=compass][data-v=${v}]`).focus(); },
  plan: () => { if (onGreen) act.green(); planSheet(); },
  useclub: i => { const p = planFor(db.bag[i]); plan = +i; target = p.to; aimed = true; close(); refresh(); },
  autoclub: () => { plan = null; target = null; close(); refresh(); },
  spread: v => { db.spread = !db.spread; save(); refresh(); if (v === 'drawer') drawerPage(); else planSheet(); $(`${v === 'drawer' ? '#drawer' : '#sheet'} [data-a=spread]`).focus(); },
  history: historySheet,
  gpsinfo: () => sheet(gpsErr.includes('blocked') ? `<h3>Turn on location</h3><p>1. Open iPhone Settings, then Privacy &amp; Security, then Location Services.</p><p>2. Tap Safari Websites, choose While Using the App and turn on Precise Location.</p><p>3. In Safari, tap the page menu beside the address, open Website Settings, and set Location to Allow.</p><p>Until then, drag the orange dot to your position.</p><div class="btns"><button class="btn go" data-a="retry">Try again</button></div>` : `<h3>Your position</h3><p>${esc(origin().msg)}.</p><p>Yardages follow your GPS on the course. When GPS isn't available, drag the orange dot to where you are.</p><div class="btns"><button class="btn go" data-a="retry">Restart GPS</button></div>`),
  retry: () => { close(); manual = null; startGPS(); refresh(); },
  shot: shotSheet,
  club: i => { const s = S(), n = s.shots.length; delete s.end; s.shots.push({ club: db.bag[i].name, at: me.map(x => +x.toFixed(6)), aim: target.map(x => +x.toFixed(6)) }); save(); close(); target = null; refresh(); const y = n && shotYards(s)[n - 1]; toast(y ? `${s.shots[n - 1].club}: ${y} yd` : `${db.bag[i].name} marked. Go hit it.`); },
  ongreen: () => { const s = S(); s.end = me.map(x => +x.toFixed(6)); save(); refresh(); toast(`${s.shots.at(-1).club}: ${shotYards(s).at(-1)} yd`); },
  undo: () => { const s = S(); if (s.end) delete s.end; else s.shots.pop(); save(); refresh(); s.shots.length ? shotSheet() : close(); },
  score: () => scoreSheet(), step: (k, el) => { const lo = k === 's' ? Math.max(1, ed.p) : 0; ed[k] = Math.max(lo, Math.min(20, ed[k] + +el.dataset.d)); if (k === 'p') ed.s = Math.max(ed.s, ed.p + 1); const v = el.dataset.d; scoreSheet(false); $(`[data-a=step][data-v=${k}][data-d="${v}"]`).focus(); },
  filter: v => { db.all = !!v; save(); page(); },
  setpar: v => { const s = S(), n = +v; if (ed.s === s.par) ed.s = n; s.par = n; (db.pars[course.id] ||= {})[s.ref] = n; G.fillPar(course, db.pars[course.id]); if (n < 4) ed.fw = ''; save(); scoreSheet(false); refresh(); },
  fw: v => { ed.fw = ed.fw === v ? '' : v; scoreSheet(false); },
  savescore: () => { Object.assign(S(), ed); save(); close(); if (R().i < course.holes.length - 1) goHole(R().i + 1); else { refresh(); run('menu'); } },
  card: i => cardSheet(db.rounds[i], +i),
  delround: i => confirmSheet('Delete this round?', 'This cannot be undone.', 'delround2', i, 'Delete'), delround2: i => { db.rounds.splice(i, 1); save(); close(); page(); },
  use: i => { db.bag[i].yd = rd(median(tracked()[db.bag[i].name])); save(); page(); },
  delclub: i => { if (db.bag.length < 2) return toast('Keep at least one club.'); db.bag.splice(i, 1); save(); page(); },
  addclub: () => { const n = $('#newclub').value.trim(); if (!n) return; if (db.bag.some(c => c.name.toLowerCase() === n.toLowerCase())) return toast('That club is already in your bag.'); db.bag.push({ name: n, yd: 150 }); save(); page(); },
  export: async () => {
    const f = new File([JSON.stringify({ bag: db.bag, rounds: db.rounds, ratings: db.ratings, pars: db.pars, auto: db.auto, spread: db.spread })], `free-birdie-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) return navigator.share({ files: [f] }).catch(() => {});
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import: () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let d; try { d = JSON.parse(await i.files[0].text()); } catch { /* handled below */ }
      if (!validBackup(d)) return toast('That file is not a Free Birdie backup.');
      const have = new Set(db.rounds.map(r => r.date)), fresh = d.rounds.filter(r => !have.has(r.date));
      db.rounds = [...db.rounds, ...fresh].sort((a, b) => a.date - b.date); db.bag = d.bag; if (typeof d.auto === 'boolean') db.auto = d.auto; if (typeof d.spread === 'boolean') db.spread = d.spread;
      for (const [k, v] of Object.entries(d.ratings || {})) if (HC.validRating(v)) db.ratings[k] = { cr: +v.cr, slope: +v.slope };
      for (const [k, v] of Object.entries(d.pars || {})) for (const [n, p] of Object.entries(v || {})) if ([3, 4, 5].includes(p)) (db.pars[k] ||= {})[+n] = p;
      save(); page(); toast(`Added ${fresh.length} rounds and restored your bag.`);
    }; i.click();
  },
};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; if (el.closest('#menu')) shrink(); run(el.dataset.a, el.dataset.v, el); });
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; online = null; relist(); } });
document.addEventListener('change', e => { const i = e.target.dataset.club; if (i != null) { db.bag[i].yd = Math.max(0, Math.min(400, rd(+e.target.value) || 0)); e.target.value = db.bag[i].yd; save(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#sheet').hidden) close(); else if (grown) shrink(); else if (drawn) drawer(false); } if (e.key === 'Enter' && e.target.id === 'q' && query.trim()) find(); });
$('#shade').addEventListener('click', close);

try { courses = (await getJSON('data/bay-area.json')).map(G.unpack); } catch { toast('Course data did not load. Reload the page to try again.'); }
courses.push(...db.custom.filter(c => !findCourse(c.id)));
courses = courses.map(c => G.fillPar(structuredClone(c), db.pars[c.id]));
page();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
