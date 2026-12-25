// Run with: node --test tools/handicap.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { handicap, courseHandicap, strokes, showIndex, validRating, whyNot } from '../handicap.js';
const DAY = 864e5;
// A par-72 round that shoots `over` par, spread evenly so no hole hits the scoring cap.
const round = (over, day, o = {}) => ({ date: day * DAY, rating: { cr: 72, slope: 113 }, holes: Array.from({ length: o.n || 18 }, (_, i) => ({ ref: i + 1, par: 4, si: i + 1, yd: 400, s: 4 + Math.floor(over / (o.n || 18)) + (i < over % (o.n || 18) ? 1 : 0) })), ...o });
const idx = a => handicap(a.map((x, i) => round(x, i))).index;

test('needs three scores, then follows the fewer-than-20 table', () => {
  assert.equal(idx([10, 12]), null);
  assert.equal(idx([10, 12, 14]), 8);        // lowest 1, minus 2
  assert.equal(idx([10, 12, 14, 16]), 9);    // lowest 1, minus 1
  assert.equal(idx([10, 12, 14, 16, 18]), 10);
  assert.equal(idx([10, 12, 14, 16, 18, 18]), 10); // average of 10 and 12, minus 1
  assert.equal(idx([10, 12, 14, 16, 18, 18, 18]), 11);
});
test('best 8 of the latest 20', () => {
  assert.equal(idx([...Array(8).fill(10), ...Array(12).fill(14)]), 10);
  assert.equal(idx([...Array(8).fill(10), ...Array(20).fill(12)]), 12);
});
test('slope and rating change the result', () => {
  const r = { rating: { cr: 70, slope: 130 } }; const h = handicap([1, 2, 3, 4, 5].map(d => round(18, d, r)));
  assert.equal(h.index, 17.4); // 113/130 x (90-70)
});
test('one blow-up hole is capped', () => {
  const a = [1, 2, 3, 4, 5].map(d => round(18, d)); a[0].holes[0].s = 15;
  assert.equal(handicap(a).by.get(a[0]).adjusted, 90 - 5 + 9);
  const b = [...a.slice(1), round(18, 9), round(18, 10)]; b[5].holes[0].s = 15;
  assert.equal(handicap(b).by.get(b[5]).adjusted, 85 + 7); // net double bogey: 4 + 2 + 1 stroke
});
test('exceptional score lowers the whole record', () => {
  assert.equal(idx([20, 20, 20, 20, 20, 12]), 14); // (11 + 19) / 2 - 1
});
test('rise is capped after 20 scores', () => {
  assert.equal(idx([...Array(20).fill(10), ...Array(20).fill(30)]), 15);
});
test('two nines make one score; practice and unrated rounds are left out', () => {
  const n = { n: 9, rating: { cr: 36, slope: 113 } }, h = handicap([1, 2, 3, 4, 5, 6, 7].map(d => round(5, d, n)));
  assert.equal(h.count, 3); assert.equal(h.index, 8); assert.equal(h.waiting, true);
  assert.equal(handicap([1, 2, 3].map(d => round(9, d, { skip: true }))).count, 0);
  assert.match(whyNot(round(9, 1, { rating: null })), /rating/);
});
test('course handicap and stroke allocation', () => {
  assert.equal(courseHandicap(15, { cr: 70.5, slope: 125 }, 72, 18), 15);
  assert.equal(courseHandicap(15, { cr: 35, slope: 113 }, 36, 9), 7);
  const hs = round(0, 1).holes; assert.deepEqual(strokes(hs, 20).slice(0, 3), [2, 2, 1]);
  const plus = strokes(hs, -2); assert.equal(plus[17], -1); assert.equal(plus[0], 0);
  assert.equal(showIndex(-1.2), '+1.2'); assert.equal(validRating({ cr: 47, slope: 113 }), false);
});
