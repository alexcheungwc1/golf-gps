// Run with: node --test tools/compass.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { declination, heading, turn } from '../compass.js';

test("matches NOAA's published test values", () => {
  // year, altitude in km, latitude, longitude, declination
  for (const [y, km, lat, lon, d] of [
    [2025, 65, 43, 93, 0.5],
    [2025, 94, -29, -110, 15.74],
    [2025.5, 63, 26, 81, 0.51],
    [2025.5, 8, -66, 17, -33.14],
    [2026, 74, -57, 3, -22.51],
    [2026, 47, -72, -22, -6.32],
    [2026.5, 14, 0, 80, -3.1],
    [2026.5, 12, 33, -145, 11.96],
    [2027, 37, -66, -5, -17.22],
    [2027, 57, -43, 50, -48.27],
    [2027, 61, 59, -77, -16.48],
    [2027.5, 98, -5, 159, 7.79],
    [2027.5, 96, -46, -85, 17.93],
    [2028, 71, 5, -13, -6.47],
    [2028, 45, -46, -41, -11.68],
    [2028.5, 39, -65, -88, 29.45],
    [2028.5, 59, 32, 163, 0.15],
    [2029, 95, -70, 42, -55.06],
    [2029, 90, -55, -171, 38.65],
    [2029.5, 93, -2, 158, 7.09],
    [2029.5, 18, 9, -172, 9.24],
  ]) assert.ok(Math.abs(declination(lat, lon, y, km) - d) < 0.01, `${lat},${lon}: ${declination(lat, lon, y, km)} vs ${d}`);
});
test('Bay Area correction is about 13 degrees east', () => { const d = declination(37.9, -122.2, 2026.98); assert.ok(d > 12 && d < 13.5, d); });
test('reads iPhone and Android headings, and turns the short way', () => {
  assert.equal(heading({ webkitCompassHeading: 90, webkitCompassAccuracy: 10 }), 90);
  assert.equal(heading({ webkitCompassHeading: 90, webkitCompassAccuracy: -1 }), null);
  assert.equal(heading({ absolute: true, alpha: 270 }), 90);
  assert.equal(heading({ absolute: false, alpha: 270 }), null);
  assert.equal(heading({ webkitCompassHeading: 350 }, 90), 80);
  assert.equal(turn(10, 350), 20); assert.equal(turn(350, 10), -20);
});
