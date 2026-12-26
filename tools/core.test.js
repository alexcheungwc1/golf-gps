// Run with: node --test tools/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../core.js';
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);
const O = [-122.25, 37.89], M = 1 / 111195.08, at = (x, y) => [O[0] + x * M / Math.cos(O[1] * Math.PI / 180), O[1] + y * M];
const box = (x0, y0, x1, y1) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
const hole = { line: [O, at(0, 300)], green: box(-10, 290, 10, 310), gc: at(0, 300), el: [100, 100, 110] };
const courses = JSON.parse(readFileSync(new URL('../data/bay-area.json', import.meta.url))).map(G.unpack);

test('front, center and back of green', () => {
  const g = G.greenYards(O, hole); near(g.front, 290 * G.YD, .3); near(g.center, 300 * G.YD, .3); near(g.back, 310 * G.YD, .3);
  assert.equal(G.greenYards(at(0, 295), hole).on, true);
});
test('hazard reach and carry', () => { const z = G.hazardYards(O, box(-5, 200, 5, 220)); near(z.reach, 200 * G.YD, .3); near(z.carry, Math.hypot(5, 220) * G.YD, .3); });
test('plays-like adds climb and wind', () => {
  near(G.playsLike(300, O, hole.gc, hole, 'calm'), 300 + 10 * G.YD, .01);
  near(G.playsLike(100, at(0, 300), at(0, 300), hole, 'into'), 110, .01); near(G.playsLike(100, O, O, hole, 'help'), 95, .01);
});
test('default target: green when reachable, else a full shot out', () => {
  assert.deepEqual(G.defaultTarget(at(0, 150), hole, 230), hole.gc); near(G.yards(O, G.defaultTarget(O, hole, 230)), 230, 1);
});
test('camera keeps every hole on screen with the green above the tee', () => {
  const w = 390, h = 760, pad = { top: 100, bottom: 180, left: 72, right: 60 };
  for (const c of courses) for (const q of c.holes) {
    const cam = G.holeCamera(q, w, h, pad), mpp = 2 * Math.PI * 6378137 * Math.cos(cam.center[1] * Math.PI / 180) / 512 / 2 ** cam.zoom, r = cam.bearing * Math.PI / 180;
    const px = p => { const d = G.dist(cam.center, p) / mpp, a = G.bearing(cam.center, p) * Math.PI / 180 - r; return [d * Math.sin(a), d * Math.cos(a)]; };
    for (const p of [...q.line, ...(q.green || [])]) { const [x, y] = px(p); assert.ok(Math.abs(x) <= (w - 132) / 2 + 2 && Math.abs(y) <= (h - 280) / 2 + 2, `${c.name} ${q.ref}`); }
    assert.ok(px(q.gc)[1] > px(q.line[0])[1]);
  }
});
test('course data is sane', () => {
  assert.ok(courses.length >= 75);
  for (const c of courses) for (const h of c.holes) {
    const y = G.lineLen(h.line) * G.YD, g = G.greenYards(h.line[0], h);
    assert.ok(y > 40 && y < 720, `${c.name} ${h.ref} ${y}`); if (h.green) assert.ok(g.front < g.center && g.center < g.back, `${c.name} ${h.ref}`);
  }
  const t = courses.find(c => c.name.startsWith('Tilden')); assert.equal(t.holes[0].tees.white, 404); assert.equal(t.par, 70);
});
test('mapped lengths agree with listed yardages', () => {
  const off = [];
  for (const c of courses) for (const h of c.holes) { const t = Object.values(h.tees); if (!t.length) continue; const y = G.lineLen(h.line) * G.YD; if (y < Math.min(...t) - 40 || y > Math.max(...t) + 40) off.push(`${c.name} ${h.ref}: map ${Math.round(y)}, listed ${t}`); }
  console.log(off.join('\n') || 'all agree'); assert.ok(off.length < 12);
});

test('ids are unique and holes run in order, green to next tee', () => {
  assert.equal(new Set(courses.map(c => c.id)).size, courses.length);
  for (const c of courses) {
    assert.ok(c.county && c.access, c.name);
    c.holes.forEach((h, i) => { if (!i) return; const p = c.holes[i - 1]; assert.ok(h.ref > p.ref, c.name); assert.ok(G.dist(p.line.at(-1), h.line[0]) < 700, `${c.name} ${p.ref}>${h.ref}`); });
  }
});
test('packing round-trips and prefixed hole numbers parse', () => {
  assert.deepEqual(G.unpack(JSON.parse(JSON.stringify(G.pack(courses[0])))), courses[0]);
  for (const n of ['The Old Course', 'The Ocean Course']) assert.equal(courses.find(c => c.name.includes(n)).holes.length, 18, n);
});
test('missing pars are estimated, flagged and correctable', () => {
  const c = G.fillPar(structuredClone(courses.find(c => c.name.startsWith('Buchanan')))); assert.ok(c.est && c.par >= 27);
  assert.equal(G.fillPar(c, { 1: 5 }).holes[0].par, 5); assert.equal(c.holes[0].est, undefined);
});

test('automatic bag distance waits for 50 shots, uses the latest 50 and ignores odd ones', () => {
  const n = (k, y) => Array(k).fill(y);
  assert.equal(G.autoYards(n(49, 150)), null);
  assert.equal(G.autoYards(n(50, 150)), 150);
  assert.equal(G.autoYards([...n(80, 150), ...n(50, 160)]), 160);
  assert.equal(G.autoYards([...n(24, 40), ...n(13, 150), ...n(13, 154)]), 152);
  assert.equal(G.autoYards([...n(49, 150), 5000]), null);
});

test('live wind and temperature change what a shot plays like', () => {
  const tee = [-122, 37], up = [-122, 37.0018], hole = { line: [tee, up], gc: up };
  const f = (w, dir, t = 70) => Math.round(G.playsLike(200, tee, up, hole, { w, dir, t }));
  assert.equal(f(10, 0), 220);   // from the north, playing north: into you
  assert.equal(f(10, 180), 190); // helping
  assert.equal(f(10, 90), 200);  // across
  assert.equal(f(0, 0, 40), 206);
  assert.equal(Math.round(G.playsLike(200, tee, up, hole, 'into')), 220);
  assert.ok(G.windOn(0, { w: 10, dir: 270 }).side > 9); // from the west: left to right
});
test('shot spread: side, size, estimate and hazards', () => {
  const at = [-122, 37], aim = [-122, 37.002], end = [-121.9998, 37.0018];
  assert.ok(Math.abs(G.offLine(at, aim, end) - 19.4) < .5);
  assert.equal(G.offLine(at, aim, [-122, 36.999]), null);
  assert.equal(G.spread([], 200).est, true);
  const s = G.spread([...Array(20)].map((_, i) => ({ y: 200 + (i % 2 ? 10 : -10), off: 12 + (i % 2 ? 6 : -6) })), 200);
  assert.equal(s.est, false); assert.equal(s.bias, 12); assert.ok(Math.abs(s.long - 10.3) < .1 && Math.abs(s.side - 6.2) < .1);
  const r = G.spreadRing(at, aim, 200, { side: 10, long: 10, bias: 0 }), d = r.map(p => G.yards(at, p));
  assert.ok(Math.abs(Math.max(...d) - 217.9) < 1 && Math.abs(Math.min(...d) - 182.1) < 1);
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  assert.equal(G.overlap(box(0, 0, 4, 1), box(1, -2, 1, 6)), true); // a creek crossing with no corner inside
  assert.equal(G.overlap(box(0, 0, 4, 4), box(1, 1, 1, 1)), true);
  assert.equal(G.overlap(box(0, 0, 1, 1), box(2, 2, 1, 1)), false);
});
test('hole history only counts this course and scored holes', () => {
  const r = (course, s, fw) => ({ course, holes: [{ ref: 1, s, p: 2, fw }, { ref: 2 }] });
  const rs = [r('a', 5, 'left'), r('a', 4, 'hit'), r('b', 9, 'right')];
  assert.deepEqual(G.history(rs, 'a', 1), { n: 2, avg: 4.5, best: 4, putts: 2, left: 1, hit: 1, right: 0 });
  assert.equal(G.history(rs, 'a', 2), null);
});

test('green slope finds the downhill direction and rejects surfaces that are not greens', () => {
  const gc = [-122, 37], k = 1 / 111195, kx = k / Math.cos(37 * Math.PI / 180), green = [[-12, -12], [12, -12], [12, 12], [-12, 12]].map(([x, y]) => [gc[0] + x * kx, gc[1] + y * k]), v = f => { const o = []; for (let x = -10; x <= 10; x += 2) for (let y = -10; y <= 10; y += 2) o.push([x, y, f(x, y)]); return o; };
  const sl = G.greenSlope(v((x, y) => 50 + y * .03), green, gc, 2021); // rises to the north, so it falls south
  assert.deepEqual(sl.slice(0, 3), [2021, 30, 180]); assert.equal((sl.length - 3) / 4, 25);
  const h = { sl, gc, green, line: [[-122, 36.997], gc] };
  assert.deepEqual(G.slopeWords(h), { s: 3, year: 2021, how: 'Moderate', to: 'front' });
  const a = G.slopeArrows(h)[0].line; assert.ok(a[1][1] < a[0][1]);
  assert.equal(G.greenSlope(v((x, y) => y * .12), green, gc, 2021), null);
  assert.equal(G.greenSlope(v((x, y) => (x * 7 + y * 3) % 5 * .2), green, gc, 2021), null);
});
test('stored green slopes sit on their greens', () => {
  const cs = JSON.parse(readFileSync(new URL('../data/bay-area.json', import.meta.url))).map(G.unpack), hs = cs.flatMap(c => c.holes).filter(h => h.sl);
  assert.ok(hs.length > 800);
  for (const h of hs) { assert.equal((h.sl.length - 3) % 4, 0); for (const a of G.slopeArrows(h)) assert.ok(a.s <= 12 && G.dist(a.line[0], h.gc) < 60); }
  assert.ok(cs.filter(c => /Poppy Ridge|Golden Gate Park/.test(c.name)).every(c => c.holes.every(h => !h.sl)));
});
