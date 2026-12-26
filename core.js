// Geometry, course parsing and yardage maths. No browser APIs, so the build
// script and tests can use exactly the same code as the app.
// Points are [lon, lat]. Distances are metres unless a name says yd.

export const YD = 1.0936133;
const R = 6371008.8, RAD = Math.PI / 180;

export function dist(a, b) {
  const s1 = Math.sin((b[1] - a[1]) * RAD / 2), s2 = Math.sin((b[0] - a[0]) * RAD / 2);
  return 2 * R * Math.asin(Math.sqrt(s1 * s1 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * s2 * s2));
}
export const yards = (a, b) => dist(a, b) * YD;

// Local flat projection around `o`, accurate to centimetres at hole scale.
const toXY = (p, o) => [(p[0] - o[0]) * RAD * R * Math.cos(o[1] * RAD), (p[1] - o[1]) * RAD * R];
const toLL = (q, o) => [o[0] + q[0] / (RAD * R * Math.cos(o[1] * RAD)), o[1] + q[1] / (RAD * R)];

export function bearing(a, b) {
  const [x, y] = toXY(b, a);
  return (Math.atan2(x, y) / RAD + 360) % 360;
}
export function inRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export function centroid(ring) {
  const o = ring[0]; let A = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = toXY(ring[i], o), q = toXY(ring[(i + 1) % ring.length], o), k = p[0] * q[1] - q[0] * p[1];
    A += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k;
  }
  return Math.abs(A) < 1e-6 ? o : toLL([x / (3 * A), y / (3 * A)], o);
}
// A curved green can have its average point off the putting surface; use a point that is on it.
export function greenCenter(ring, end) {
  const c = centroid(ring); if (inRing(c, ring)) return c;
  if (inRing(end, ring)) return end;
  const xs = ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > c[1]) !== (b[1] > c[1]) ? [a[0] + (c[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])] : []; }).sort((a, b) => a - b);
  let best = [0, 0]; for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  return [(best[0] + best[1]) / 2, c[1]];
}
export const lineLen = l => l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0);
export function along(line, m) {
  for (let i = 1; i < line.length; i++) {
    const d = dist(line[i - 1], line[i]);
    if (m <= d && d > 0) { const t = Math.max(0, m / d); return [0, 1].map(k => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t); }
    m -= d;
  }
  return line[line.length - 1];
}
// Closest approach to a line: distance off it, and distance along it.
export function nearLine(p, line) {
  let best = { d: Infinity, m: 0 }, run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = toXY(line[i - 1], p), b = toXY(line[i], p), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    const t = L ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (L * L))) : 0;
    const d = Math.hypot(a[0] + t * dx, a[1] + t * dy);
    if (d < best.d) best = { d, m: run + t * L };
    run += L;
  }
  return best;
}
export function ringToLine(ring, line) { return Math.min(...ring.map(p => nearLine(p, line).d)); }

// Front/back edge of the green on the straight line from `p` through its centre.
export function greenYards(p, hole) {
  const c = hole.gc, center = yards(p, c);
  if (!hole.green) return { center };
  if (inRing(p, hole.green)) return { center, on: true };
  const e = toXY(c, p), L = Math.hypot(...e), u = [e[0] / L, e[1] / L], hits = [];
  hole.green.forEach((q, i, r) => {
    const a = toXY(q, p), b = toXY(r[(i + 1) % r.length], p);
    const sa = a[0] * u[1] - a[1] * u[0], sb = b[0] * u[1] - b[1] * u[0];
    if ((sa > 0) !== (sb > 0)) { const t = sa / (sa - sb); hits.push((a[0] + t * (b[0] - a[0])) * u[0] + (a[1] + t * (b[1] - a[1])) * u[1]); }
  });
  return hits.length < 2 ? { center } : { center, front: Math.min(...hits) * YD, back: Math.max(...hits) * YD };
}
// Nearest edge ("reach") and farthest edge ("carry") of a hazard.
export function hazardYards(p, ring) {
  return { reach: inRing(p, ring) ? 0 : nearLine(p, [...ring, ring[0]]).d * YD, carry: Math.max(...ring.map(q => yards(p, q))) };
}

// Elevation (m) at a point, read from the hole's tee-to-green profile.
export function elevAt(p, hole) {
  const e = hole.el; if (!e) return null;
  const t = Math.max(0, Math.min(1, nearLine(p, hole.line).m / lineLen(hole.line))) * (e.length - 1), i = Math.min(e.length - 2, Math.floor(t));
  return e[i] + (e[i + 1] - e[i]) * (t - i);
}
// Wind along a shot, in mph: positive is into you, and `side` is positive when it blows left to right.
// `dir` is where the wind comes from, as weather reports give it.
export function windOn(brg, wx) { const a = (wx.dir - brg) * RAD; return { head: wx.w * Math.cos(a), side: -wx.w * Math.sin(a) }; }
// Rules of thumb, in yards: one per yard of climb; 1% per mph into the wind and 0.5% per mph helping;
// 1% per 10 F away from 70 F. `wind` is live weather { w, dir, t }, or 'calm', 'into' or 'help' (10 mph).
export function playsParts(yd, from, to, hole, wind) {
  const a = elevAt(from, hole), b = elevAt(to, hole), live = wind && typeof wind === 'object';
  const head = live ? windOn(bearing(from, to), wind).head : { into: 10, help: -10 }[wind] || 0;
  return { slope: a == null ? 0 : (b - a) * YD, wind: yd * head * (head > 0 ? 0.01 : 0.005), temp: live ? yd * (70 - wind.t) / 1000 : 0 };
}
export function playsLike(yd, from, to, hole, wind) { const p = playsParts(yd, from, to, hole, wind); return yd + p.slope + p.wind + p.temp; }
export function pickClub(yd, bag) {
  return bag.filter(c => c.yd > 0).reduce((b, c) => !b || Math.abs(c.yd - yd) < Math.abs(b.yd - yd) ? c : b, null);
}
// Where a sensible next shot goes: the green if reachable, else down the hole line.
export function defaultTarget(from, hole, maxYd) {
  if (yards(from, hole.gc) <= maxYd + 10) return hole.gc;
  const total = lineLen(hole.line);
  let lo = nearLine(from, hole.line).m, hi = total;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (yards(from, along(hole.line, mid)) < maxYd) lo = mid; else hi = mid; }
  return along(hole.line, Math.min(lo, Math.max(0, total - 60)));
}
// Map view that puts the tee at the bottom and the green at the top, filling
// the space left between the on-screen panels.
export function holeCamera(hole, w, h, pad) {
  const o = hole.line[0], br = bearing(o, hole.gc), s = Math.sin(br * RAD), c = Math.cos(br * RAD);
  const q = [...hole.line, ...(hole.green || [hole.gc])].map(p => { const [x, y] = toXY(p, o); return [x * c - y * s, x * s + y * c]; });
  const X = q.map(p => p[0]), Y = q.map(p => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  const mpp = Math.max((y1 - y0) / Math.max(80, h - pad.top - pad.bottom), (x1 - x0) / Math.max(80, w - pad.left - pad.right), 0.12);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { center: toLL([mx * c + my * s, -mx * s + my * c], o), bearing: br, zoom: Math.log2(2 * Math.PI * 6378137 * Math.cos(o[1] * RAD) / 512 / mpp) };
}

// ---------- OpenStreetMap -> courses ----------
const round = p => [+p[0].toFixed(6), +p[1].toFixed(6)];
const geom = g => (g || []).filter(Boolean).map(q => [q.lon, q.lat]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// Drop points that move an outline by less than `tol` metres (Douglas-Peucker).
function simplify(ring, tol) {
  if (ring.length < 9) return ring;
  const keep = new Set([0, ring.length >> 1, ring.length - 1]), stack = [[0, ring.length >> 1], [ring.length >> 1, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let w = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const d = nearLine(ring[i], [ring[a], ring[b]]).d; if (d > w) { w = d; k = i; } }
    if (k > 0) { keep.add(k); stack.push([a, k], [k, b]); }
  }
  return ring.filter((_, i) => keep.has(i));
}

function rings(e) {
  if (e.type === 'way') { const p = geom(e.geometry); return p.length > 3 && same(p[0], p[p.length - 1]) ? [p.slice(0, -1)] : []; }
  const parts = (e.members || []).filter(m => m.type === 'way' && m.role !== 'inner').map(m => geom(m.geometry)).filter(p => p.length > 1), out = [];
  while (parts.length) {
    let cur = parts.shift();
    for (;;) {
      if (same(cur[0], cur[cur.length - 1])) break;
      const i = parts.findIndex(p => same(p[0], cur[cur.length - 1]) || same(p[p.length - 1], cur[cur.length - 1]));
      if (i < 0) break;
      const p = parts.splice(i, 1)[0];
      cur = cur.concat((same(p[0], cur[cur.length - 1]) ? p : p.slice().reverse()).slice(1));
    }
    if (cur.length > 3 && same(cur[0], cur[cur.length - 1])) out.push(cur.slice(0, -1));
  }
  return out;
}
function parseTees(tags, lenYd) {
  const t = {};
  for (const [k, v] of Object.entries(tags)) {
    if (!k.startsWith('dist:')) continue;
    const m = /^([\d.]+)\s*(yd|yds|yards|m)?$/i.exec(v.trim()); if (!m) continue;
    let n = +m[1];
    if (/^m$/i.test(m[2] || '') || (!m[2] && Math.abs(n * YD - lenYd) < Math.abs(n - lenYd))) n *= YD;
    if (n >= 40 && n <= 800) t[k.slice(5).replace(/_/g, ' ')] = Math.round(n);
  }
  return t;
}
// Hole numbers are usually "7", but multi-course sites may use "Ocean 7".
const holeRef = v => { const m = /^(.*?)\s*(\d{1,2})$/.exec((v || '').trim()); return m && +m[2] ? { ref: +m[2], sub: m[1] } : null; };
const int = v => { const n = parseInt(v, 10); return n > 0 ? n : null; };

// Sites with several courses repeat hole numbers; follow each green to the nearest next tee.
function splitRounds(holes) {
  const subs = [...new Set(holes.map(h => h.sub))];
  if (subs.length > 1) return subs.flatMap(s => splitRounds(holes.filter(h => h.sub === s)));
  const by = {}; holes.forEach(h => (by[h.ref] ||= []).push(h));
  const refs = Object.keys(by).map(Number).sort((a, b) => a - b), groups = [];
  for (const r of refs) {
    const pool = by[r].slice(), pairs = [];
    groups.forEach(g => pool.forEach(h => pairs.push([dist(g[g.length - 1].line.at(-1), h.line[0]), g, h])));
    const usedG = new Set(), usedH = new Set();
    for (const [, g, h] of pairs.sort((a, b) => a[0] - b[0])) if (!usedG.has(g) && !usedH.has(h)) { g.push(h); usedG.add(g); usedH.add(h); }
    if (r === refs[0]) pool.forEach(h => groups.push([h]));
  }
  return groups.sort((a, b) => b.length - a.length || par(b) - par(a));
}
const par = hs => hs.every(h => h.par) ? hs.reduce((s, h) => s + h.par, 0) : 0;

// `merge` maps a site id to a neighbour's id when their holes cross the mapped boundary.
export function parseCourses(elements, merge = {}) {
  const seen = new Set(), sites = [], holes = [], shapes = [];
  for (const e of elements) {
    const id = e.type + e.id; if (seen.has(id)) continue; seen.add(id);
    const t = e.tags || {}, g = t.golf;
    if (t.leisure === 'golf_course') { const rs = rings(e); if (t.name && rs.length) sites.push({ id: e.type[0] + e.id, name: t.name.split(';')[0], rs }); }
    else if (g === 'hole' && e.type === 'way') {
      const line = geom(e.geometry); const hr = holeRef(t.ref); if (line.length < 2 || !hr) continue;
      const p = int(t.par);
      holes.push({ ...hr, par: p >= 3 && p <= 6 ? p : null, si: int(t['handicap:men'] || t.handicap), line, tags: t });
    } else {
      const k = g === 'green' || g === 'bunker' || g === 'fairway' || g === 'tee' ? g : /water_hazard/.test(g || '') || t.natural === 'water' ? 'water' : null;
      if (k) rings(e).forEach(r => shapes.push({ k, r: simplify(r, k === 'fairway' ? 1.5 : k === 'water' ? 1 : 0.4) }));
    }
  }
  const greens = shapes.filter(s => s.k === 'green').map(s => ({ ...s, c: centroid(s.r) }));
  const greenAt = p => { let b = null, bd = 45; for (const g of greens) { const d = inRing(p, g.r) ? 0 : dist(p, g.c); if (d < bd) { b = g; bd = d; } } return b; };
  for (const h of holes) {
    let g = greenAt(h.line.at(-1));
    if (!g && greenAt(h.line[0])) { h.line.reverse(); g = greenAt(h.line.at(-1)); }
    h.green = g && g.r; h.gc = g ? greenCenter(g.r, h.line.at(-1)) : h.line.at(-1);
    h.tees = parseTees(h.tags, lineLen(h.line) * YD); delete h.tags;
  }
  const out = [];
  for (const s of sites) if (merge[s.id]) sites.find(x => x.id === merge[s.id])?.rs.push(...s.rs);
  const live = sites.filter(s => !merge[s.id]), home = new Map(holes.map(h => [h, []]));
  for (const h of holes) {
    const m = along(h.line, lineLen(h.line) / 2), inside = live.filter(s => s.rs.some(r => inRing(m, r)));
    if (inside.length) { home.set(h, inside); continue; }
    // Boundaries are drawn loosely, so give a stray hole to a course it touches.
    let b = null, bd = 80;
    for (const s of live) for (const r of s.rs) { if (dist(r[0], m) > 6000) continue; const d = Math.min(...[h.line[0], m, h.line.at(-1)].map(p => inRing(p, r) ? 0 : nearLine(p, [...r, r[0]]).d)); if (d < bd) { bd = d; b = s; } }
    if (b) home.set(h, [b]);
  }
  for (const s of live) {
    const mine = holes.filter(h => home.get(h).includes(s));
    if (!mine.length) continue;
    const groups = splitRounds(mine);
    groups.forEach((hs, i) => {
      if (hs.length < 6) return;
      const feats = shapes.filter(f => f.k !== 'tee' && hs.some(h => dist(f.r[0], h.line[0]) < 1500 && ringToLine(f.r, h.line) < (f.k === 'water' ? 90 : 60)));
      out.push({
        id: s.id + (i ? '-' + (i + 1) : ''), name: s.name, sub: hs[0].sub, multi: groups.filter(g => g.length >= 6).length > 1, par: par(hs), at: round(hs[0].line[0]),
        holes: hs.map(h => ({ ref: h.ref, par: h.par, si: h.si, tees: h.tees, line: h.line.map(round), green: h.green && h.green.map(round), gc: round(h.gc) })),
        feats: feats.map(f => ({ k: f.k, r: f.r.map(round) })),
      });
    });
  }
  return out;
}

// USGS 3DEP elevation along each hole (US only). Leaves holes untouched on failure.
export async function addElevation(courses, N = 9) {
  const jobs = courses.flatMap(c => c.holes.flatMap(h => Array.from({ length: N }, (_, i) => ({ h, i, p: along(h.line, lineLen(h.line) * i / (N - 1)) }))));
  const chunks = []; while (jobs.length) chunks.push(jobs.splice(0, 45 * N));
  const one = async ch => {
    const body = new URLSearchParams({ geometry: JSON.stringify({ points: ch.map(j => j.p), spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryMultipoint', returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation', f: 'json' });
    const r = await (await fetch('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples', { method: 'POST', body, signal: AbortSignal.timeout(30000) })).json();
    if (!r.samples) throw new Error('no elevation returned');
    const v = {}; r.samples.forEach(s => { const n = parseFloat(s.value); if (n > -500 && n < 9000) v[s.locationId] = +n.toFixed(1); });
    for (let k = 0; k < ch.length; k += N) { const e = ch.slice(k, k + N).map((_, i) => v[k + i]); if (e.every(x => x != null)) ch[k].h.el = e; }
  };
  // The free service drops requests under load: four at a time, up to four tries each.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let ch; (ch = chunks.shift());) for (let n = 1; n < 5; n++) try { await one(ch); break; } catch { await new Promise(ok => setTimeout(ok, 1000 * n)); }
  }));
}
export const overpassQuery = area => `[out:json][timeout:60];(way["golf"](${area});relation["golf"](${area});way["leisure"="golf_course"](${area});relation["leisure"="golf_course"](${area});way["natural"="water"](${area});relation["natural"="water"](${area}););out geom;`;

// ---------- compact course files ----------
// Outlines are stored as whole-number steps of 0.000001 degrees from the previous point.
const E6 = 1e6;
function packLine(l) { let x = 0, y = 0; return l.flatMap(p => { const a = Math.round(p[0] * E6), b = Math.round(p[1] * E6), o = [a - x, b - y]; x = a; y = b; return o; }); }
function openLine(f) { const o = []; let x = 0, y = 0; for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; o.push([x / E6, y / E6]); } return o; }
export const pack = c => ({ ...c, holes: c.holes.map(h => ({ ...h, line: packLine(h.line), green: h.green && packLine(h.green) })), feats: c.feats.map(f => [f.k[0], ...packLine(f.r)]) });
const KIND = { g: 'green', b: 'bunker', w: 'water', f: 'fairway' };
export const unpack = c => ({ ...c, holes: c.holes.map(h => ({ ...h, line: openLine(h.line), green: h.green && openLine(h.green) })), feats: c.feats.map(f => ({ k: KIND[f[0]], r: openLine(f.slice(1)) })) });

// Some maps leave out par. Estimate it from length and flag it, so it can be corrected.
export function fillPar(c, fixes = {}) {
  for (const h of c.holes) {
    if (fixes[h.ref]) { h.par = fixes[h.ref]; delete h.est; }
    else if (!h.par) { const y = lineLen(h.line) * YD; h.par = y < 245 ? 3 : y < 475 ? 4 : 5; h.est = true; }
  }
  c.par = par(c.holes); c.est = c.holes.some(h => h.est);
  return c;
}

// Automatic bag distance: needs AUTO_SHOTS tracked shots with one club, oldest first. Uses the
// latest AUTO_SHOTS, drops punch-outs and GPS slips (30% off the middle value), then takes the median.
export const AUTO_SHOTS = 50;
export const median = a => { a = [...a].sort((x, y) => x - y); const i = a.length >> 1; return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2; };
export function autoYards(shots) {
  const a = shots.filter(y => y > 0 && y <= 400); if (a.length < AUTO_SHOTS) return null;
  const last = a.slice(-AUTO_SHOTS), m = median(last);
  return Math.round(median(last.filter(y => y >= m * .7 && y <= m * 1.3)));
}

// ---------- shot spread ----------
// How far right (+) or left (-) of the aim line a shot finished, in yards.
export function offLine(at, aim, end) { const a = (bearing(at, end) - bearing(at, aim)) * RAD; return Math.cos(a) < 0.7 ? null : yards(at, end) * Math.sin(a); }
export const SPREAD_SHOTS = 10;
// Spread (one standard deviation, yards) of a club from its latest shots [{ y, off }]. Until there are
// SPREAD_SHOTS aimed shots it is a rough 7% of the distance each way, marked `est`.
export function spread(shots, yd) {
  const all = shots.filter(s => s.off != null && s.y > 0 && s.y <= 400), m = all.length ? median(all.map(s => s.y)) : 0;
  const a = all.filter(s => s.y >= m * .7 && s.y <= m * 1.3).slice(-AUTO_SHOTS);
  if (a.length < SPREAD_SHOTS) return { side: yd * .07, long: yd * .07, bias: 0, est: true, n: a.length };
  const sd = v => { const q = v.reduce((x, y) => x + y, 0) / v.length; return Math.max(yd * .02, Math.sqrt(v.reduce((x, y) => x + (y - q) ** 2, 0) / (v.length - 1))); };
  return { side: sd(a.map(s => s.off)), long: sd(a.map(s => s.y)), bias: median(a.map(s => s.off)), est: false, n: a.length };
}
// Outline holding about 8 in 10 shots hit `yd` from `from` towards `aim`.
export function spreadRing(from, aim, yd, sp) {
  const b = bearing(from, aim) * RAD, k = Math.sqrt(-2 * Math.log(.2)) / YD, ring = [];
  for (let i = 0; i < 36; i++) {
    const t = i * Math.PI / 18, f = yd / YD + Math.cos(t) * sp.long * k, r = sp.bias / YD + Math.sin(t) * sp.side * k;
    ring.push(toLL([f * Math.sin(b) + r * Math.cos(b), f * Math.cos(b) - r * Math.sin(b)], from));
  }
  return ring;
}
export function overlap(a, b) {
  if (inRing(a[0], b) || inRing(b[0], a)) return true;
  const x = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return a.some((p, i) => { const q = a[(i + 1) % a.length]; return b.some((r, j) => { const s = b[(j + 1) % b.length]; return (x(p, q, r) > 0) !== (x(p, q, s) > 0) && (x(r, s, p) > 0) !== (x(r, s, q) > 0); }); });
}

// ---------- hole history ----------
export function history(rounds, course, ref) {
  const hs = rounds.filter(r => r.course === course).flatMap(r => r.holes.filter(h => h.ref === ref && h.s)); if (!hs.length) return null;
  const pt = hs.filter(h => h.p != null), fw = k => hs.filter(h => h.fw === k).length;
  return { n: hs.length, avg: hs.reduce((a, h) => a + h.s, 0) / hs.length, best: Math.min(...hs.map(h => h.s)), putts: pt.length ? pt.reduce((a, h) => a + h.p, 0) / pt.length : null, left: fw('left'), hit: fw('hit'), right: fw('right') };
}

// ---------- green slope ----------
// From the 1 m USGS lidar survey. h.sl = [survey year, overall slope, direction, then x, y, slope, direction
// per arrow]: x and y in 5 m steps from the green's center, slope in tenths of a percent, compass direction downhill.
function plane(v) {
  const n = v.length, m = k => v.reduce((a, q) => a + q[k], 0) / n, mx = m(0), my = m(1), mz = m(2); let a = 0, b = 0, d = 0, e = 0, f = 0;
  for (const q of v) { const x = q[0] - mx, y = q[1] - my, z = q[2] - mz; a += x * x; b += x * y; d += y * y; e += x * z; f += y * z; }
  const D = a * d - b * b; if (D < 1e-6) return null;
  const gx = (e * d - f * b) / D, gy = (f * a - e * b) / D;
  return { s: Math.hypot(gx, gy) * 100, dir: (Math.atan2(-gx, -gy) / RAD + 360) % 360, rms: Math.sqrt(v.reduce((t, q) => t + (q[2] - mz - gx * (q[0] - mx) - gy * (q[1] - my)) ** 2, 0) / n) };
}
// `v` is [x, y, height] in metres around the center. Returns null when the surface does not look like a green,
// for example because it was rebuilt after the survey.
export function greenSlope(v, green, gc, year) {
  const all = v.length > 11 && plane(v); if (!all || all.s > 8 || all.rms > .2) return null;
  const out = [year, Math.round(all.s * 10), Math.round(all.dir)], bad = []; let n = 0;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    if (!inRing(toLL([i * 5, j * 5], gc), green)) continue;
    const near = v.filter(q => Math.hypot(q[0] - i * 5, q[1] - j * 5) <= 4.5), p = near.length > 6 && plane(near); if (!p) continue;
    n++; if (p.s > 12 || p.rms > .08) { bad.push(p); continue; }
    out.push(i, j, Math.round(p.s * 10), Math.round(p.dir));
  }
  return n && bad.length <= n * .15 ? out : null;
}
export async function addSlopes(holes) {
  const jobs = holes.filter(h => h.green).map(h => {
    const q = h.green.map(p => toXY(p, h.gc)), X = q.map(p => p[0]), Y = q.map(p => p[1]), pts = [];
    for (let x = Math.ceil(Math.min(...X) / 2) * 2; x <= Math.max(...X); x += 2) for (let y = Math.ceil(Math.min(...Y) / 2) * 2; y <= Math.max(...Y); y += 2) if (inRing(toLL([x, y], h.gc), h.green)) pts.push([x, y]);
    return { h, pts: pts.slice(0, 900) };
  }), chunks = []; let size = 1e9;
  for (const j of jobs) { if (size + j.pts.length > 900) { chunks.push([]); size = 0; } chunks.at(-1).push(j); size += j.pts.length; }
  const one = async ch => {
    const points = ch.flatMap(j => j.pts.map(p => toLL(p, j.h.gc)));
    const body = new URLSearchParams({ geometry: JSON.stringify({ points, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryMultipoint', returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation', outFields: 'Name', f: 'json' });
    const r = await (await fetch('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples', { method: 'POST', body, signal: AbortSignal.timeout(30000) })).json();
    if (!r.samples) throw new Error('no elevation returned');
    const at = {}; for (const s of r.samples) at[s.locationId] = s; let k = 0;
    for (const j of ch) {
      const got = j.pts.map((p, i) => ({ p, s: at[k + i] })).filter(x => x.s && x.s.resolution <= 1.5 && Number.isFinite(parseFloat(x.s.value))); k += j.pts.length;
      const name = got[0]?.s.attributes?.Name || '', y = name.match(/_(20[12]\d)_/)?.[1] || (name.match(/_[A-D](\d\d)$/) ? 20 + name.slice(-2) : 0);
      const sl = got.length >= j.pts.length * .9 && greenSlope(got.map(x => [...x.p, parseFloat(x.s.value)]), j.h.green, j.h.gc, +y); if (sl) j.h.sl = sl;
    }
  };
  let failed = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let ch; (ch = chunks.shift());) for (let n = 1; ; n++) try { await one(ch); break; } catch { if (n === 4) { failed += ch.length; break; } await new Promise(ok => setTimeout(ok, 1000 * n)); } }));
  return failed;
}
// Arrows pointing downhill, longer where it is steeper: [{ s: percent, line }].
export function slopeArrows(h) {
  const out = [];
  for (let i = 3; i < (h.sl?.length || 0); i += 4) {
    const [x, y, s10, dir] = h.sl.slice(i, i + 4), s = s10 / 10, L = Math.min(4, 1 + s * .5), at = (d, a, o) => [o[0] + d * Math.sin(a * RAD), o[1] + d * Math.cos(a * RAD)];
    const tail = at(-L / 2, dir, [x * 5, y * 5]), tip = at(L / 2, dir, [x * 5, y * 5]);
    out.push({ s, line: [tail, tip, at(1, dir + 145, tip), tip, at(1, dir - 145, tip)].map(p => toLL(p, h.gc)) });
  }
  return out;
}
// Overall fall in words, as seen walking up from the tee.
export function slopeWords(h) {
  if (!h.sl) return null;
  const s = h.sl[1] / 10, r = (h.sl[2] - bearing(h.line[0], h.gc) + 360) % 360;
  return { s, year: h.sl[0], how: s < 1 ? 'Nearly flat' : s < 3 ? 'Gentle' : s < 5 ? 'Moderate' : 'Steep', to: ['back', 'back right', 'right', 'front right', 'front', 'front left', 'left', 'back left'][Math.round(r / 45) % 8] };
}
