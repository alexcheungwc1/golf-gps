// Free Birdie Handicap: an unofficial estimate that follows the World Handicap System method.
// Differences from an official index: no daily playing-conditions adjustment, no committee
// review, and two 9-hole scores are paired to make one 18-hole result.

const r1 = x => Math.round((x + Number.EPSILON) * 10) / 10;
// Rule 5.2a: scores on record -> [how many of the lowest to average, adjustment]
const TABLE = n => n < 3 ? null : n === 3 ? [1, -2] : n === 4 ? [1, -1] : n === 5 ? [1, 0] : n === 6 ? [2, -1] : n < 9 ? [2, 0] : n < 12 ? [3, 0] : n < 15 ? [4, 0] : n < 17 ? [5, 0] : n < 19 ? [6, 0] : n === 19 ? [7, 0] : [8, 0];

export const validRating = r => !!r && r.slope >= 55 && r.slope <= 155 && ((r.cr >= 25 && r.cr <= 45) || (r.cr >= 50 && r.cr <= 85));
export const showIndex = i => i == null ? 'None yet' : i < 0 ? '+' + (-i).toFixed(1) : i.toFixed(1);

// Course rating for the holes played. Nine holes use a 9-hole rating if given, else half the 18-hole one.
const ratingFor = (cr, n) => n === 9 ? (cr > 47 ? cr / 2 : cr) : (cr > 47 ? cr : cr * 2);
export function courseHandicap(index, rating, par, n) {
  if (index == null || !validRating(rating)) return null;
  return Math.round((n === 9 ? r1(index / 2) : index) * rating.slope / 113 + ratingFor(rating.cr, n) - par);
}
// Strokes received on each hole, hardest first. Courses with no stroke index fall back to length for par.
export function strokes(holes, ch) {
  const n = holes.length, typical = { 3: 160, 4: 380, 5: 510 };
  const hard = holes.every(h => h.si) ? h => h.si : h => -(h.yd / (typical[h.par] || 380));
  const order = holes.map((_, i) => i).sort((a, b) => hard(holes[a]) - hard(holes[b]) || a - b), out = [];
  order.forEach((i, rank) => { out[i] = Math.floor(ch / n) + (rank < ((ch % n) + n) % n ? 1 : 0); });
  return out;
}
// The holes that count: a full 18, or a complete front or back nine.
export function scored(r) {
  const p = r.holes.filter(h => h.s);
  if (p.length === 18) return p;
  return p.length === 9 && (p.every(h => h.ref <= 9) || p.every(h => h.ref > 9)) ? p : null;
}
export function whyNot(r) {
  if (r.skip) return 'Marked as practice';
  if (!scored(r)) return 'Needs a full 9 or 18 holes';
  return validRating(r.rating) ? '' : 'Add course rating and slope';
}

export function handicap(rounds) {
  let diffs = [], nine = null, index = null; const history = [], by = new Map();
  for (const r of [...rounds].sort((a, b) => a.date - b.date)) {
    if (whyNot(r)) continue;
    const hs = scored(r), n = hs.length, par = hs.reduce((s, h) => s + h.par, 0), cr = ratingFor(r.rating.cr, n);
    // Rule 3.1: cap each hole at par + 5 until you have an index, then at net double bogey.
    const extra = index == null ? null : strokes(hs, courseHandicap(index, r.rating, par, n));
    const adjusted = hs.reduce((s, h, i) => s + Math.min(h.s, h.par + (extra ? Math.min(5, 2 + extra[i]) : 5)), 0);
    let d = 113 / r.rating.slope * (adjusted - cr);
    if (n === 9) {
      if (nine == null) { nine = d; by.set(r, { adjusted, diff: r1(d), waiting: true }); continue; }
      const half = d; d += nine; nine = null; by.set(r, { adjusted, diff: r1(half), paired: true });
    } else by.set(r, { adjusted, diff: r1(d) });
    const gap = index == null ? 0 : index - d;
    diffs = [...diffs, r1(d)].slice(-20);
    if (gap >= 7) diffs = diffs.map(x => x - (gap >= 10 ? 2 : 1)); // Rule 5.9, exceptional score
    const t = TABLE(diffs.length); if (!t) continue;
    const best = [...diffs].sort((a, b) => a - b).slice(0, t[0]);
    let v = best.reduce((s, x) => s + x, 0) / t[0] + t[1];
    // Rules 5.7 and 5.8: once there are 20 scores, limit rises above the past year's low.
    const lows = history.filter(h => h.full && r.date - h.date <= 365 * 864e5).map(h => h.index);
    if (lows.length) { const low = Math.min(...lows); if (v - low > 3) v = Math.min(low + 5, low + 3 + (v - low - 3) / 2); }
    index = Math.min(54, r1(v)); history.push({ date: r.date, index, full: diffs.length === 20 });
  }
  return { index, history, by, count: diffs.length, waiting: nine != null };
}
