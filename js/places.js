// Shapes of the hand-made places, shared by what you see (placeslook.js) and what the car hits.
export const SUN = { top: 81.08, ball: 11.43, waist: 17, tower: 6, foot: 10.6 }; // metres: 266 ft tall, 75 ft ball, blue tower that flares out below the waist
export const STATUE = { h: 2.62, wall: 9, tall: 4.2, from: -2.75, to: -.55 };       // 8 ft 7 in bronze; curved wall behind it: radius, height, start and end angle
// The national cemetery: its wall, the middle of the rings of graves, the way in from Tyson Street, and the 60 ft Union monument
export const CEMETERY = { wall: [[-837.5, -1296.2], [-665.8, -1439.2], [-778.9, -1573], [-832.4, -1529.6], [-955, -1426.6]], centre: [-789, -1450], tower: [-691, -1447] };
export const inCemetery = (x, z, gap = 0) => CEMETERY.wall.every((a, k) => { const b = CEMETERY.wall[(k + 1) % 5], dx = b[0] - a[0], dz = b[1] - a[1]; return ((x - a[0]) * dz - (z - a[1]) * dx) / Math.hypot(dx, dz) > gap; });
export const cemeteryWall = city => CEMETERY.wall.flatMap((a, k) => { const b = CEMETERY.wall[(k + 1) % 5], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4), at = i => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]; return Array.from({ length: n }, (_, i) => [at(i), at(i + 1)]); }).filter(([a, b]) => city.edge(...a) > .6 && city.edge(...b) > .6); // open where a street goes through
// Holston Gases' white tanks, in a row by the end of the building: x, z, radius, height
export const TANKS = [[-13, 1.75, 12], [-6.5, 1.75, 13.5], [0, 1.75, 13.5], [6.5, 1.75, 12.5], [12, 1.3, 6.5]].map(([s, r, h]) => [-1403.6 + s * .816, -1735.5 - s * .578, r, h]);

// The building whose middle is closest to a spot
export const nearest = (city, x, z) => { const far = b => { const n = b.p.length, m = b.p.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]); return Math.hypot(m[0] - x, m[1] - z); }; return city.buildings.reduce((w, b, i, l) => far(b) < far(l[w]) ? i : w, 0); };

// The outside wall of a building that faces a street, near it and long: middle, direction out, length
export function front(city, b, street) {
  let best = null; b.p.forEach((a, k) => {
    const c = b.p[(k + 1) % b.p.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 6) return; const ox = -dz / l * b.s, oz = dx / l * b.s, m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], q = city.road(m[0] + ox * 6, m[1] + oz * 6);
    const d = q ? q.d - l * .1 : 0; if (q?.r.name.startsWith(street) && (!best || d < best.d)) best = { d, m, ox, oz, l };
  }); return best;
}
// The Riviera's way in is a narrow building on Gay Street; the cinema itself stands behind it, on State Street
export const riviera = city => city.buildings.reduce((w, b, i, l) => { const f = q => Math.hypot(q.p[0][0] - 58, q.p[0][1] + 286) + Math.abs(q.area - 640) * .1; return f(b) < f(l[w]) ? i : w; }, 0);
// Buildings with hand-made fronts, which get no made-up shops. The last is the bank's navy blue front next door.
export function handmade(city) {
  const n = ['Knoxville Convention Center', 'Torchbearer Residence Hall', 'Fort Sanders Regional Medical Center', 'Home Federal Bank'].map(k => city.places[k][2]), far = b => b.p.reduce((s, q) => s + Math.hypot(q[0] + 62, q[1] + 166), 0) / b.p.length;
  return [...n, city.buildings.reduce((w, b, i, l) => far(b) < far(l[w]) ? i : w, 0)];
}
// The tent roof of the Tennessee Amphitheater: height above its ground at a share t (0 the peak, 1 the edge) toward corner k
export function tent(city) {
  const p = city.tent, n = p.length, c = p.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]), peak = [c[0] - 5, c[1] - 3], r = p.map(q => Math.hypot(q[0] - c[0], q[1] - c[1])), mean = r.reduce((a, b) => a + b) / n;
  const tips = p.map((q, k) => r[k] > r[(k + 1) % n] && r[k] > r[(k + n - 1) % n] && r[k] > mean ? 1 : 0), y = city.ground(...c), edge = r.map(q => 9.5 - Math.min(6, Math.max(0, (q - mean * .72) / mean * 9.5)));
  return { peak, tips, y, edge, top: 19, at: (k, t) => ({ x: peak[0] + (p[k][0] - peak[0]) * t, z: peak[1] + (p[k][1] - peak[1]) * t, y: y + edge[k] + (19 - edge[k]) * Math.pow(1 - t, 1.9) }) };
}

export function placeWalls(city, quad, post) {
  for (const [a, b] of cemeteryWall(city)) { const y = Math.min(city.ground(...a), city.ground(...b)); quad(...a, ...b, y - .5, y + 1.5); }
  { const [x, z] = CEMETERY.tower, y = city.ground(x, z); post(x, z, 4.6, y - 1, y + 18); const c = CEMETERY.centre; post(...c, .3, city.ground(...c) - .5, city.ground(...c) + 9); }
  for (const [x, z, r, h] of TANKS) { const y = city.ground(x, z); post(x, z, r + .3, y - 1, y + h); }
  { const [x, z] = city.sunsphere, y = city.ground(x, z) - 1; post(x, z, 9.4, y, y + 10); post(x, z, SUN.tower + .4, y + 10, y + 59); }
  { const T = tent(city); post(...T.peak, .5, T.y - 1, T.y + 19); T.tips.forEach((q, k) => { if (q) post(...city.tent[k], .3, city.ground(...city.tent[k]) - 1, T.y + T.edge[k]); }); }
  { const [x, z] = city.statue, y = city.ground(x, z), N = 10, S = STATUE, p = k => { const a = S.from + (S.to - S.from) * k / N; return [x + Math.cos(a) * S.wall, z + Math.sin(a) * S.wall]; }; post(x, z, .5, y - .5, y + S.h); for (let k = 0; k < N; k++) quad(...p(k), ...p(k + 1), y - 2, y + S.tall); }
}
