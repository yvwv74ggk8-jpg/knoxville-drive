// Neyland Stadium's shape, shared by the physics and the graphics (stadiumlook.js).
const N = 112, HALF = 6.5; // seating sections around the bowl, half width of the way in
// Points around the field wall (s = 0) and the outside wall (s = 1). The way in is the gap between the last section and the first.
export function stadiumShape(city) {
  const b = city.buildings[city.places['Neyland Stadium'][2]], [cx, cz, ax, az, field] = city.stadium, w = (a, c) => [cx + a * ax - c * az, cz + a * az + c * ax];
  const out = t => { let best = 0; const dx = Math.cos(t), dc = Math.sin(t), ux = dx * ax - dc * az, uz = dx * az + dc * ax; b.p.forEach((p, i) => { const q = b.p[(i + 1) % b.p.length], ex = q[0] - p[0], ez = q[1] - p[1], d = ux * ez - uz * ex, k = ((p[0] - cx) * ez - (p[1] - cz) * ex) / d, m = ((p[0] - cx) * uz - (p[1] - cz) * ux) / d; if (k > best && m >= 0 && m <= 1) best = k; }); return best; };
  const inn = t => { const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); return Math.pow(Math.pow(c / 68, 6) + Math.pow(s / 38, 6), -1 / 6); };
  const ring = f => { let g = .1; for (let i = 0; i < 20; i++) g = Math.asin(HALF / f(g)); return Array.from({ length: N + 1 }, (_, k) => { const t = g + (2 * Math.PI - 2 * g) * k / N, r = f(k === N ? -g : t); return [Math.cos(t) * r, Math.sin(t) * r]; }); };
  const I = ring(inn), raw = ring(out), O = raw.map((p, k) => { if (k < 3 || k > N - 3) return p; let r = 0; for (let i = -2; i <= 2; i++) r += Math.hypot(...raw[k + i]) / 5; const l = Math.hypot(...p); return [p[0] / l * r, p[1] / l * r]; }); // steadier outline
  const at = (k, s) => [I[k][0] + (O[k][0] - I[k][0]) * s, I[k][1] + (O[k][1] - I[k][1]) * s];
  return { N, HALF, w, at, field, top: field + 44, wall: (k, s) => w(...at(k, s)) };
}
// Solid parts: the outside wall, the field wall and both sides of the way in
export function stadiumWalls(city, quad) {
  const S = stadiumShape(city), base = city.stadium[4] - 5, seg = (a, b) => quad(...a, ...b, base, S.top);
  for (let k = 0; k < N; k++) { seg(S.wall(k, 1), S.wall(k + 1, 1)); seg(S.wall(k, 0), S.wall(k + 1, 0)); } seg(S.wall(0, 0), S.wall(0, 1)); seg(S.wall(N, 0), S.wall(N, 1));
}
