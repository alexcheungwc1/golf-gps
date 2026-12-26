// Turning a phone's compass reading into "which way is the green".
// Phones report magnetic north; maps use true north. The gap (declination) comes from the
// World Magnetic Model 2025 by NOAA and the British Geological Survey, public domain, good until 2030.
// Values are g, h, yearly change in g, yearly change in h, for n = 1..12 and m = 0..n.
const WMM = [
  -29351.8,0,12,0,-1410.8,4545.4,9.7,-21.5,-2556.6,0,-11.6,0,2951.1,-3133.6,-5.2,-27.7,1649.3,-815.1,-8,-12.1,1361,0,-1.3,0,-2404.1,-56.6,-4.2,4,1243.8,237.5,0.4,-0.3,453.6,-549.5,-15.6,-4.1,895,0,-1.6,0,
  799.5,278.6,-2.4,-1.1,55.7,-133.9,-6,4.1,-281.1,212,5.6,1.6,12.1,-375.6,-7,-4.4,-233.2,0,0.6,0,368.9,45.4,1.4,-0.5,187.2,220.2,0,2.2,-138.7,-122.9,0.6,0.4,-142,43,2.2,1.7,20.9,106.1,0.9,1.9,
  64.4,0,-0.2,0,63.8,-18.4,-0.4,0.3,76.9,16.8,0.9,-1.6,-115.7,48.8,1.2,-0.4,-40.9,-59.8,-0.9,0.9,14.9,10.9,0.3,0.7,-60.7,72.7,0.9,0.9,79.5,0,-0,0,-77,-48.9,-0.1,0.6,-8.8,-14.4,-0.1,0.5,
  59.3,-1,0.5,-0.8,15.8,23.4,-0.1,0,2.5,-7.4,-0.8,-1,-11.1,-25.1,-0.8,0.6,14.2,-2.3,0.8,-0.2,23.2,0,-0.1,0,10.8,7.1,0.2,-0.2,-17.5,-12.6,0,0.5,2,11.4,0.5,-0.4,-21.7,-9.7,-0.1,0.4,
  16.9,12.7,0.3,-0.5,15,0.7,0.2,-0.6,-16.8,-5.2,-0,0.3,0.9,3.9,0.2,0.2,4.6,0,-0,0,7.8,-24.8,-0.1,-0.3,3,12.2,0.1,0.3,-0.2,8.3,0.3,-0.3,-2.5,-3.3,-0.3,0.3,-13.1,-5.2,0,0.2,
  2.4,7.2,0.3,-0.1,8.6,-0.6,-0.1,-0.2,-8.7,0.8,0.1,0.4,-12.9,10,-0.1,0.1,-1.3,0,0.1,0,-6.4,3.3,0,0,0.2,0,0.1,-0,2,2.4,0.1,-0.2,-1,5.3,-0,0.1,-0.6,-9.1,-0.3,-0.1,
  -0.9,0.4,0,0.1,1.5,-4.2,-0.1,0,0.9,-3.8,-0.1,-0.1,-2.7,0.9,-0,0.2,-3.9,-9.1,-0,-0,2.9,0,0,0,-1.5,0,-0,-0,-2.5,2.9,0,0.1,2.4,-0.6,0,-0,-0.6,0.2,0,0.1,
  -0.1,0.5,-0.1,-0,-0.6,-0.3,0,-0,-0.1,-1.2,-0,0.1,1.1,-1.7,-0.1,-0,-1,-2.9,-0.1,0,-0.2,-1.8,-0.1,0,2.6,-2.3,-0.1,0,-2,0,0,0,-0.2,-1.3,0,-0,0.3,0.7,-0,0,
  1.2,1,-0,-0.1,-1.3,-1.4,-0,0.1,0.6,-0,-0,-0,0.6,0.6,0.1,-0,0.5,-0.1,-0,-0,-0.1,0.8,0,0,-0.4,0.1,0,-0,-0.2,-1,-0.1,-0,-1.3,0.1,-0,0,-0.7,0.2,-0.1,-0.1];
const RAD = Math.PI / 180;

export function declination(lat, lon, year, km = 0) {
  const t = Math.min(5, Math.max(0, year - 2025)), p = lat * RAD, l = lon * RAD, A = 6378.137, e2 = 0.00669437999014;
  const N = A / Math.sqrt(1 - e2 * Math.sin(p) ** 2), x = (N + km) * Math.cos(p), z = (N * (1 - e2) + km) * Math.sin(p), r = Math.hypot(x, z);
  const c = z / r, s = Math.max(1e-9, x / r), P = [[1]], D = [[0]]; let X = 0, Y = 0, Z = 0, k = 0;
  for (let n = 1; n <= 12; n++) {
    P[n] = []; D[n] = [];
    for (let m = 0; m <= n; m++) {
      if (m === n) { const f = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n)); P[n][n] = f * s * P[n - 1][n - 1]; D[n][n] = f * (s * D[n - 1][n - 1] + c * P[n - 1][n - 1]); }
      else {
        const q = Math.sqrt(n * n - m * m), w = Math.sqrt(Math.max(0, (n - 1) ** 2 - m * m)), P2 = P[n - 2]?.[m] || 0, D2 = D[n - 2]?.[m] || 0;
        P[n][m] = ((2 * n - 1) * c * P[n - 1][m] - w * P2) / q; D[n][m] = ((2 * n - 1) * (c * D[n - 1][m] - s * P[n - 1][m]) - w * D2) / q;
      }
      const g = WMM[k] + t * WMM[k + 2], h = WMM[k + 1] + t * WMM[k + 3], R = (6371.2 / r) ** (n + 2), C = Math.cos(m * l), Q = Math.sin(m * l); k += 4;
      X += R * (g * C + h * Q) * D[n][m]; Y += R * m * (g * Q - h * C) * P[n][m] / s; Z -= R * (n + 1) * (g * C + h * Q) * P[n][m];
    }
  }
  const a = Math.asin(c) - p;
  return Math.atan2(Y, X * Math.cos(a) - Z * Math.sin(a)) / RAD;
}
// Magnetic heading of the top of the screen, or null. iPhones give it directly, Android counts the other way round.
export function heading(e, screenAngle = 0) {
  const h = Number.isFinite(e.webkitCompassHeading) ? (e.webkitCompassAccuracy < 0 ? null : e.webkitCompassHeading) : e.absolute && Number.isFinite(e.alpha) ? 360 - e.alpha : null;
  return h == null ? null : (h + screenAngle + 360) % 360;
}
// Degrees to turn: right is positive, left is negative.
export const turn = (to, from) => ((to - from) % 360 + 540) % 360 - 180;
