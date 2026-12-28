// How Neyland Stadium looks: two decks of seats, brick arches, press box, scoreboards and the field.
import * as THREE from 'three';
import { glow } from './night.js';
import { rng } from './course.js';
import { canvasTex } from './scenery.js';
import { stadiumShape } from './stadium.js';

// Seats rise in two decks: [share of the way out, height above the field]
const LOW = [[0, 1.6], [.46, 17]], CLUB = [[.46, 21.5], [.5, 21.5]], UP = [[.5, 22.5], [1.03, 43]];
export function buildStadium(root, city, Geo, lin) {
  const S = stadiumShape(city), { N, w, at, field } = S, seats = new Geo(), frame = new Geo(), front = new Geo(), lawn = new Geo(), yaw = Math.atan2(city.stadium[2], city.stadium[3]), P = (k, s, y) => { const [x, z] = S.wall(k, s); return [x, y, z]; };
  const conc = lin(0xcbc3b4), dark = lin(0x3a3936), brick = lin(0x9a5a45), steel = lin(0xe9e6de), shade = lin(0x77726a), one = [1, 1, 1], orange = lin(0xff8200);
  const deck = (k, n, [s0, y0], [s1, y1], u) => { const a = P(k, s0, field + y0), b = P(n, s0, field + y0), c = P(n, s1, field + y1), d = P(k, s1, field + y1); seats.quad(a, b, c, d, null, [u / 8, 0, (u + 1) / 8, (y1 - y0) / 21], one); frame.quad(...[a, b, c, d].map(p => [p[0], p[1] - 1.3, p[2]]), null, null, shade, conc); };
  const up = (k, n, s, y0, y1, col, col2, g = frame, uv) => g.quad(P(k, s, y0), P(n, s, y0), P(n, s, y1), P(k, s, y1), null, uv, col, col2);
  for (let k = 0; k < N; k++) {
    const n = k + 1, g = Math.max(-5, Math.min(city.ground(...S.wall(k, 1)), city.ground(...S.wall(n, 1))) - 1 - field) + field;
    up(k, n, 0, field - .5, field + 1.7, brick, brick); deck(k, n, ...LOW, k); up(k, n, .46, field + 17, field + 21.5, dark, dark); deck(k, n, ...CLUB, k); up(k, n, .5, field + 21.5, field + 22.5, orange, orange); deck(k, n, ...UP, k + 3);
    const [a, b] = [P(k, 1.03, field + 43), P(n, 1.03, field + 43)]; frame.quad(a, b, [b[0], b[1] + 1.3, b[2]], [a[0], a[1] + 1.3, a[2]], null, null, steel); up(k, n, 1.03, field + 41, field + 43, conc, steel);
    // outside: brick arches below, open walkways above, all behind a row of columns
    const len = Math.hypot(...[0, 1].map(i => S.wall(k, 1)[i] - S.wall(n, 1)[i])), h = field + 33 - g; up(k, n, .985, g, field + 33, one, one, front, [0, 1 - h / 40, Math.max(1, Math.round(len / 6)) / 2, 1]);
    for (let y = field + 9; y < field + 34; y += 6) { const o = P(k, 1.015, y), q = P(n, 1.015, y), i = P(k, .97, y), j = P(n, .97, y); frame.quad(o, q, [q[0], y + .9, q[2]], [o[0], y + .9, o[2]], null, null, conc, steel); frame.quad(i, j, q, o, [0, -1, 0], null, dark); const m = v => [v[0], y + .9, v[2]]; frame.quad(m(o), m(q), m(j), m(i), [0, 1, 0], null, conc); }
    if (k % 2 === 0) { const [x, z] = S.wall(k, 1.012), [i, j] = S.wall(k, .9), l = Math.hypot(x - i, z - j), dir = Math.atan2(x - i, z - j), H = field + 40; frame.box(x, (g + H) / 2, z, .32, (H - g) / 2, .5, dir, conc); frame.box((x + i) / 2, field + 34.5, (z + j) / 2, .3, .35, l / 2 + 1, dir, steel, -.35); }
  }
  { // the river end: the way in, with seats carrying on above it
    const A = N, B = 0, hall = 7; for (const k of [A, B]) { const y = s => field + Math.min(hall, 1.6 + s * 33); let last = 0; for (const s of [.16, 1.015]) { frame.quad(P(k, last, field - 4), P(k, s, field - 4), P(k, s, y(s)), P(k, last, y(last)), null, null, shade, conc); last = s; } }
    const s0 = .19; frame.quad(P(A, s0, field + hall), P(B, s0, field + hall), P(B, 1, field + hall), P(A, 1, field + hall), [0, -1, 0], null, shade); deck(A, B, [s0, 1.6 + s0 / .46 * 15.4 + .6], LOW[1], 3); up(A, B, .46, field + 17, field + 21.5, dark, dark); deck(A, B, ...UP, 3); up(A, B, s0, field + hall - .1, field + 8.8, orange, orange);
    up(A, B, .985, field + hall, field + 33, one, one, front, [0, .35, 1, 1]); up(A, B, 1.03, field + 41, field + 44.3, conc, steel);
  }
  const beam = (a, c, y, ha, hy, hc, col) => { const [x, z] = w(a, c); frame.box(x, y, z, hc, hy, ha, yaw, col); };
  const tower = canvasTex(256, 256, (g) => { g.fillStyle = '#cfc4b0'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 4; y++) { g.fillStyle = '#232c33'; g.fillRect(0, y * 64 + 18, 256, 30); g.fillStyle = '#b9ad98'; g.fillRect(0, y * 64 + 58, 256, 4); for (let x = 0; x < 256; x += 32) { g.fillStyle = '#cfc4b0'; g.fillRect(x, y * 64 + 18, 4, 30); } } }), suites = new Geo();
  for (const [side, len, h, back] of [[1, 62, 57, 0], [-1, 52, 53, 0]]) { // press box on the west side, club seats on the east
    const kk = Math.round(N * (side > 0 ? .25 : .75)), r = Math.abs(at(kk, 1)[1]) - 5 + back, y0 = field + 30, y1 = field + h, c0 = side * (r - 9), c1 = side * (r + 7), pt = (a, c, y) => { const [x, z] = w(a, c); return [x, y, z]; };
    for (const [p, q] of [[[-len, c0], [len, c0]], [[len, c0], [len, c1]], [[len, c1], [-len, c1]], [[-len, c1], [-len, c0]]]) suites.quad(pt(...p, y0), pt(...q, y0), pt(...q, y1), pt(...p, y1), null, [0, 0, Math.hypot(p[0] - q[0], p[1] - q[1]) / 26, (y1 - y0) / 17], one);
    frame.quad(pt(-len, c0, y1), pt(len, c0, y1), pt(len, c1, y1), pt(-len, c1, y1), [0, 1, 0], null, shade); frame.quad(pt(-len, c0, y0), pt(len, c0, y0), pt(len, c1, y0), pt(-len, c1, y0), [0, -1, 0], null, dark);
    for (let a = -len; a <= len; a += len / 6) { const g = city.ground(...w(a, c1)); beam(a, c1 - side, (g + y0) / 2, .8, (y0 - g) / 2, .8, conc); } for (const a of [-.7, -.2, .45]) beam(a * len, (c0 + c1) / 2, y1 + 1.8, 7, 1.8, 4, conc);
  }
  // ---------- scoreboards ----------
  const board = (big) => canvasTex(1024, big ? 384 : 256, (g, W, H) => {
    g.fillStyle = '#101214'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; const t = (s, x, y, px, c, m) => { g.font = `800 ${px}px Overpass, sans-serif`; g.fillStyle = c; g.fillText(s, x, y, m); };
    if (big) { t('NEYLAND STADIUM', W / 2, 44, 60, '#ff8200', 900); for (const [i, c, s, k] of [[0, '#f4f1e8', 'VOLS', '#ff8200'], [1, '#ff8200', 'T', '#fff'], [2, '#f4f1e8', '24  17', '#ff8200']]) { g.fillStyle = c; g.fillRect(24 + i * 330, 84, 316, 220); t(s, 182 + i * 330, 202, i === 1 ? 210 : 104, k, 290); } t('HOME OF THE VOLS', W / 2, 348, 50, '#f4f1e8', 900); }
    else { g.fillStyle = '#ff8200'; g.fillRect(16, 16, W - 32, H - 32); t('TENNESSEE', W / 2, H / 2 + 6, 150, '#fff', 920); }
  });
  const screen = (a, y, hw, hh, big) => { const m = canvasTex(4, 4, g => { g.fillStyle = '#1a1c1e'; g.fillRect(0, 0, 4, 4); }), t = board(big), lit = glow(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, roughness: .4 }), .3, 1.5), side = new THREE.MeshStandardMaterial({ map: m }), o = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, hh * 2, 2.4), [side, side, side, side, lit, lit]), [x, z] = w(a, 0); o.position.set(x, y, z); o.rotation.y = yaw; o.castShadow = true; root.add(o); };
  const south = at(0, 1)[0], north = -at(N / 2, 1)[0]; screen(south + 4, field + 57, 29, 10.9, true); screen(-north + 5, field + 51, 17, 4.3, false);
  for (const c of [-20, 20]) for (const a of [2, 6]) { const g = city.ground(...w(south + a, c)); beam(south + a, c, (g + field + 47) / 2, .9, (field + 47 - g) / 2, .9, steel); } for (const c of [-10, 10]) beam(-north + 5, c, field + 45, .6, 3, .6, steel);
  // ---------- field ----------
  const turf = canvasTex(2048, 1024, (g, W, H) => { // 120 by 53 yards, plus the sidelines; long side runs from the campus end to the river end
    const X = v => W / 2 + v * W / 136, Y = v => H / 2 + v * H / 68, r = rng(5); g.fillStyle = '#3f7a35'; g.fillRect(0, 0, W, H); for (let i = -6; i < 6; i++) { g.fillStyle = i % 2 ? '#478539' : '#397031'; g.fillRect(X(i * 9.144), 0, X(9.144) - X(0), H); }
    const e = 54.86, m = 24.38; for (const s of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 32; j++) { g.fillStyle = (i + j) % 2 ? '#ff8200' : '#f6f4ec'; const x0 = s * (45.72 + i * 1.524), y0 = -m + j * 1.524; g.fillRect(Math.min(X(x0), X(x0 + s * 1.524)), Y(y0), W / 136 * 1.54, H / 68 * 1.54); }
    g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 16; g.strokeRect(X(-e), Y(-m), X(e) - X(-e), Y(m) - Y(-m)); g.lineWidth = 4; for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(X(i * 4.572), Y(-m)); g.lineTo(X(i * 4.572), Y(m)); g.stroke(); } for (let i = -50; i <= 50; i++) for (const y of [-m + .6, -6.1, 6.1, m - .9]) g.fillRect(X(i * .9144) - 1, Y(y), 3, 10);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 58px Overpass, sans-serif'; for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) { g.save(); g.translate(X(i * 9.144), Y(s * 15)); if (s < 0) g.rotate(Math.PI); g.fillText([10, 20, 30, 40, 50][4 - Math.abs(i)], 0, 0); g.restore(); }
    g.save(); g.translate(X(0), Y(0)); g.rotate(-Math.PI / 2); g.fillStyle = '#fff'; g.font = '800 250px Overpass, sans-serif'; g.strokeStyle = '#fff'; g.lineWidth = 18; g.strokeText('T', 0, 12); g.fillStyle = '#ff8200'; g.fillText('T', 0, 12); g.restore(); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '190,220,120'},.05)`; g.fillRect(r() * W, r() * H, 3, 3); }
  });
  { const y = field + .15, q = (a, c) => { const [x, z] = w(a, c); return [x, y, z]; }; lawn.quad(q(-68, -34), q(68, -34), q(68, 34), q(-68, 34), [0, 1, 0], [0, 1, 1, 0], one); }
  for (const s of [-1, 1]) { const y = field + .1, yel = lin(0xf2c419); beam(s * 56.7, 0, y + 1.5, .12, 1.5, .12, yel); beam(s * 55.6, 0, y + 3.05, 1.2, .1, .1, yel); beam(s * 54.9, 0, y + 3.05, .09, .09, 2.82, yel); for (const c of [-2.82, 2.82]) beam(s * 54.9, c, y + 7.6, .06, 4.6, .06, yel); }

  // Benches full of fans, dressed by section for a checkerboard game
  const crowd = canvasTex(2048, 512, (g, W, H) => { const r = rng(31), sw = W / 8, rows = 24, rh = H / rows; for (let s = 0; s < 8; s++) { const o = s % 2; for (let j = 0; j < rows; j++) { g.fillStyle = o ? '#c4600c' : j % 2 ? '#a5a198' : '#b8b4aa'; g.fillRect(s * sw, j * rh, sw, rh); for (let x = 14; x < sw - 6; x += 7.4) { if (r() < .05) continue; const v = r(), a = r() < .9 ? o : 1 - o; g.fillStyle = a ? `rgb(${244 + v * 11},${104 + v * 20},0)` : `rgb(${222 + v * 30},${218 + v * 30},${206 + v * 34})`; g.fillRect(s * sw + x + r() * 2, j * rh + 6 + r() * 3, 6, rh - 6); g.fillStyle = a ? '#c25a10' : ['#d8c4b0', '#b89a82', '#8b6a50'][Math.floor(r() * 3)]; g.fillRect(s * sw + x + 1.5 + r() * 2, j * rh + 2 + r() * 3, 3.6, 5); } } g.fillStyle = '#b9b5ab'; g.fillRect(s * sw, 0, 10, H); } });
  const arches = canvasTex(512, 1024, (g, W, H) => { // two bays, 40 m tall: brick arches at the bottom, open walkways above
    const r = rng(3), px = H / 40; g.fillStyle = '#4a4742'; g.fillRect(0, 0, W, H); for (let f = 0; f < 5; f++) { const y = f * 6 * px, q = g.createLinearGradient(0, y, 0, y + 6 * px); q.addColorStop(0, '#1b1b1b'); q.addColorStop(1, '#6a655c'); g.fillStyle = q; g.fillRect(0, y, W, 6 * px); g.fillStyle = '#c9c1b2'; g.fillRect(0, y + 4.6 * px, W, 1.4 * px); g.fillStyle = 'rgba(40,40,40,.7)'; for (let x = 0; x < W; x += 16) g.fillRect(x, y + 3.5 * px, 2, 1.1 * px); g.fillRect(0, y + 3.5 * px, W, 3); for (let x = 0; x < 2; x++) { g.fillStyle = '#a89f8f'; g.fillRect(x * 256, y, 20, 6 * px); } }
    const y0 = 24 * px; g.fillStyle = '#9b5b46'; g.fillRect(0, y0, W, H - y0); for (let y = y0; y < H; y += 7) for (let x = -20; x < W; x += 20) { const v = r() * 26; g.fillStyle = `rgb(${138 + v},${76 + v},${58 + v * .8})`; g.fillRect(x + (y % 14 ? 10 : 0), y, 18, 5.6); }
    g.fillStyle = '#d8cfbd'; g.fillRect(0, y0, W, 16); for (const rowY of [y0 + 1.6 * px, y0 + 8.6 * px]) for (const x of [128, 384]) { const R = 78; g.fillStyle = '#d8cfbd'; g.beginPath(); g.arc(x, rowY + R, R + 12, Math.PI, 0); g.rect(x - R - 12, rowY + R, 2 * R + 24, 3.2 * px); g.fill(); const q = g.createLinearGradient(0, rowY, 0, rowY + 6 * px); q.addColorStop(0, '#15171a'); q.addColorStop(1, '#4a4238'); g.fillStyle = q; g.beginPath(); g.arc(x, rowY + R, R, Math.PI, 0); g.rect(x - R, rowY + R, 2 * R, 3.2 * px); g.fill(); }
  });
  const M = (map, o, night = .3) => glow(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .85, side: THREE.DoubleSide, emissive: map ? 0xffffff : 0x8a8a88, emissiveMap: map, ...o }), 0, night); // under the floodlights at night
  root.add(seats.mesh(M(crowd)), front.mesh(M(arches)), suites.mesh(M(tower, { roughness: .6 })), lawn.mesh(M(turf, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, .75), { cast: false }), frame.mesh(M(null, {}, .12)));
}
