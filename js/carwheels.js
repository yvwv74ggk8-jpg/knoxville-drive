// The wheels. Three meshes a wheel (rubber and rim turn, caliper does not), colours baked per vertex so one material covers many parts; all four share geometry.
// Face space: +x is out of the car. In the flat drawings u is to the right and v up as seen from outside; angles run clockwise from the top.
import * as THREE from 'three';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const DARK = 0x101113, GREY = 0x5d6267, DISC = 0x8f9193, CALIPER = 0xaeb1b4, SHADE = 0x595959, DEEP = 0x151617;
const RUBBER = 0x222327, WALL = 0x27282c, GROOVE = 0x08080a;
const STYLE = { // rimK: rim size against the tyre type; lip: inner edge of the rim's outer band; shift: pulls the wheel in so the tyre stays inside the body
  escalade: { rimK: 1.12, lip: .935, shift: .03, alloy: 0xeceff1, rough: .27, metal: .85 },
  is350: { rimK: 1.145, lip: .968, shift: .035, alloy: 0xdde1e5, rough: .36, metal: .8 },
  terrain: { rimK: 1.10, lip: .935, shift: .02, alloy: 0xf6f8fa, rough: .16, metal: 1 },
};
const TYRE = { street: [.65, 1], sport: [.72, 1.1], drift: [.70, 1.06], offroad: [.58, 1.08] };

function merge(parts) { // [geometry, colour | colour of vertex i]
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g0, color] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      c.set(typeof color === 'function' ? color(g0.index ? g0.index.getX(i) : i) : color); col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(name, new THREE.Float32BufferAttribute(a, 3));
  return out;
}
// turned about the axle: profile of [radius, x]
const lathe = (profile, seg) => new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
// lathe normals are smoothed round corners, which rings a stepped part with false highlights
const crisp = g0 => { const g = g0.toNonIndexed(); g.computeVertexNormals(); return g; };
// a flat outline pushed out from x0 to x1, with a chamfer
const slab = (pts, x0, x1, bev = 0) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: x1 - x0 - 2 * bev, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 1 }).translate(0, 0, x0 + bev).rotateY(Math.PI / 2);
const bar = (u, v, w, h, x0, x1, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return slab([[-w, -h], [w, -h], [w, h], [-w, h]].map(([p, q]) => [u + (p * c - q * s) / 2, v + (p * s + q * c) / 2]), x0, x1); };
const rod = (u, v, r, x0, x1, seg = 6) => new THREE.CylinderGeometry(r, r, x1 - x0, seg).rotateZ(-Math.PI / 2).translate((x0 + x1) / 2, v, -u);

// A thin strip up the face through key stations [v, u, width, x], turned to its angle. Section: [across as a share of the width, depth behind x]
function strip(keys, section, angle) {
  const pos = [], idx = [], n = section.length;
  for (const [v, u, w, x] of keys) for (const [s, d] of section) pos.push(x - d, v, -(u + s * w));
  for (let i = 0; i < keys.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g.rotateX(-angle);
}
const FLAT = [[-.5, 0], [.5, 0]];
const ramp = pts => x => { let i = 1; while (i < pts.length - 1 && x > pts[i][0]) i++; const [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))); };

// A window in the face, centred on angle a: rows of [radius, half width] from the inner end out (both shares of the rim), closed by an arc at `top`
function hole(r, a, rows, top) {
  const at = (rho, half) => { const t = a + Math.asin(half / rho); return new THREE.Vector2(Math.sin(t) * rho * r, Math.cos(t) * rho * r); };
  const end = rows[rows.length - 1][1], arc = [-.55, 0, .55].map(k => at(top, k * end));
  return new THREE.Path([...rows.map(([rho, h]) => at(rho, -h)), ...arc, ...rows.slice().reverse().map(([rho, h]) => at(rho, h))]);
}

// The triangulator leaves long slivers, which shade as streaks once dished: flip shared edges until the flat cap is Delaunay.
function delaunay(tris) {
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (a, b, c, d) => { const [p, q, r] = [a, b, c].map(v => [v[0] - d[0], v[1] - d[1], (v[0] - d[0]) ** 2 + (v[1] - d[1]) ** 2]); return p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]) > 1e-15; };
  for (let pass = 0, moved = true; moved && pass < 60; pass++) {
    moved = false; const edges = new Map(), done = new Set();
    tris.forEach((t, i) => t.forEach((v, k) => {
      const w = t[(k + 1) % 3], other = edges.get(w.id + '|' + v.id);
      if (!other) return edges.set(v.id + '|' + w.id, [i, k]);
      const [j, m] = other; if (done.has(i) || done.has(j)) return;
      const c = t[(k + 2) % 3], d = tris[j][(m + 2) % 3];
      if (!inside(v, w, c, d) || cross(c, v, d) <= 1e-12 || cross(d, w, c) <= 1e-12) return;
      tris[i] = [c, v, d]; tris[j] = [d, w, c]; done.add(i).add(j); moved = true;
    }));
  }
  return tris;
}

// The cast face, all one piece: a bevelled disc with its windows cut out, then dished. The spokes are what is left, so they flow into rim and hub.
function casting(r, radius, core, holes, dish, b, bevelSegments) {
  const shape = new THREE.Shape(Array.from({ length: 36 }, (_, i) => new THREE.Vector2(Math.sin(i / 36 * TAU) * radius * r, Math.cos(i / 36 * TAU) * radius * r)));
  // the middle is open under the cap, so no long triangles get drawn across the wheel
  shape.holes = [new THREE.Path(Array.from({ length: 12 }, (_, i) => new THREE.Vector2(Math.sin(i / 12 * TAU) * core * r, Math.cos(i / 12 * TAU) * core * r))), ...holes];
  const g = new THREE.ExtrudeGeometry(shape, { depth: .012, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments }), p = g.attributes.position, front = .012 + b;
  const rho = v => Math.hypot(v[0], v[1]) / r, tris = [];
  // long radial edges are split so the dish is a curve; the rule looks only at the edge, so neighbours always agree
  const long = (a, c) => Math.abs(rho(a) - rho(c)) > .3, mid = (a, c) => a.map((v, k) => (v + c[k]) / 2);
  const split = (a, c, d) => {
    for (const [x, y, z] of [[a, c, d], [c, d, a], [d, a, c]]) if (long(x, y)) { const m = mid(x, y); split(x, m, z); split(m, y, z); return; }
    tris.push([a, c, d]);
  };
  const cap = [], rest = [], id = v => v.map(x => Math.round(x * 1e5)).join();
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
    for (const v of t) v.id = id(v);
    // the back is never seen, and the outer wall and the core are hidden
    if (t.every(v => v[2] <= 1e-5) || (t.every(v => rho(v) > radius - .015) && t.some(v => v[2] < front - 1e-5)) || (core > .2 && t.every(v => rho(v) < core + .03))) continue;
    (t.every(v => v[2] > front - 1e-5) ? cap : rest).push(t);
  }
  for (const t of [...delaunay(cap), ...rest]) split(...t);
  // smooth normals, broken at creases over 35 degrees
  const V = THREE.Vector3, at = new Map(), faces = [];
  for (const t of tris) {
    for (const v of t) v.id ??= id(v);
    const [a, c, d] = t.map(v => new V(v[0], v[1], v[2] - front + dish(rho(v)))), n = c.clone().sub(a).cross(d.clone().sub(a));
    if (n.length() < 1e-10) continue;
    n.normalize(); const f = { v: [a, c, d], n, id: t.map(v => v.id), flat: t.every(v => v[2] > front - 1e-5) }; faces.push(f);
    f.v.forEach((v, k) => { const angle = f.v[(k + 1) % 3].clone().sub(v).angleTo(f.v[(k + 2) % 3].clone().sub(v)); (at.get(f.id[k]) ?? at.set(f.id[k], []).get(f.id[k])).push([n, angle]); });
  }
  const pos = [], nor = [], crease = Math.cos(35 * DEG), sum = new V();
  for (const f of faces) f.v.forEach((v, k) => {
    // on the face itself the normal comes from the dish's slope, so it does not depend on how the face was triangulated
    if (f.flat) { const q = Math.hypot(v.x, v.y) / r, slope = (dish(q + .02) - dish(q - .02)) / (.04 * r) / (q * r || 1); sum.set(-slope * v.x, -slope * v.y, 1); }
    else { sum.set(0, 0, 0); for (const [n, w] of at.get(f.id[k])) if (n.dot(f.n) > crease) sum.addScaledVector(n, w); }
    sum.normalize(); pos.push(v.x, v.y, v.z); nor.push(sum.x, sum.y, sum.z);
  });
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out.rotateY(Math.PI / 2);
}

// F is the x of the rim's outer edge, r the rim radius. Each returns [geometry, colour] pairs.
const DESIGNS = {
  escalade(F, r, A) { // nine grey recessed pockets and nine open windows between them; flat cap with the crest
    const dish = ramp([[0, F - .030], [.4, F - .028], [.68, F - .019], [.95, F - .005]]), holes = [];
    const pocket = [[.38, .07], [.41, .082], [.66, .10], [.91, .122], [.93, .108]];
    const out = [], floor = (rows, grow, drop, a) => strip(rows.map(([v, h]) => [v * r, 0, (2 * h + grow) * r, dish(v) - drop]), FLAT, a);
    for (let k = 0; k < 9; k++) {
      const a = k * 40 * DEG;
      holes.push(hole(r, a, pocket, .93), hole(r, a + 20 * DEG, [[.40, .012], [.44, .033], [.63, .084], [.83, .134], [.865, .13]], .882));
      out.push([floor([pocket[0], pocket[2], [.80, .112], [.95, .11]], .02, .013, a), 0x6f757b]);
      out.push([floor([[.55, -.004], [.64, .018], [.76, .027], [.86, .03]], 0, .0122, a), DARK]);
    }
    out.push([casting(r, .95, .30, holes, dish, .0042, 2), A]);
    const x = F - .018;
    out.push([lathe([[.385 * r, x - .03], [.375 * r, x - .006], [.33 * r, x], [.315 * r, x - .004], [.30 * r, x + .006], [.16 * r, x + .009], [0, x + .010]], 22), A]);
    const shield = (w, h) => [[-w, h], [w, h], [w * .85, -h * .2], [0, -h], [-w * .85, -h * .2]];
    out.push([slab(shield(.185 * r, .10 * r), x + .008, x + .0115), 0xf2f4f6], [slab(shield(.17 * r, .087 * r), x + .009, x + .0122), 0xa6abb0]);
    for (const [u, v] of [[-.068, .04], [.068, .04], [-.068, -.012], [.068, -.012]]) out.push([bar(u * r, v * r, .11 * r, .038 * r, x + .01, x + .0127), 0xe6e8ea]);
    return out;
  },
  is350(F, r, A) { // five wide Y-shaped twin spokes: a slot inside each, a broad window between; deeply dished, five lugs round a small cap
    const out = [], holes = [], xh = F - .042;
    for (let k = 0; k < 5; k++) {
      const a = k * 72 * DEG, b = a + 36 * DEG, u = Math.sin(b) * .23 * r, v = Math.cos(b) * .23 * r; // lugs sit between the pairs, one at the bottom
      holes.push(hole(r, a, [[.42, .008], [.45, .025], [.66, .066], [.875, .108], [.90, .10]], .915));
      holes.push(hole(r, b, [[.305, .006], [.36, .048], [.45, .108], [.59, .172], [.75, .228], [.895, .272]], .935));
      out.push([rod(u, v, .066 * r, xh - .004, xh + .0008, 10), 0x969a9f], [rod(u, v, .043 * r, xh, xh + .008), 0xe8eaec], [rod(u, v, .024 * r, xh + .008, xh + .0115), 0xf4f5f6]);
    }
    out.push([casting(r, .975, .10, holes, ramp([[0, xh], [.30, xh], [.44, F - .046], [.58, F - .039], [.76, F - .023], [.92, F - .009], [.98, F - .006]]), .0065, 3), A]);
    out.push([lathe([[.135 * r, xh - .002], [.125 * r, xh + .010], [.10 * r, xh + .013], [0, xh + .014]], 20), 0x9ca1a6]);
    out.push([new THREE.TorusGeometry(.078 * r, .0065 * r, 3, 24).scale(1.25, .95, .8).rotateY(Math.PI / 2).translate(xh + .0147, 0, 0), 0xffffff]);
    out.push([bar(-.016 * r, .004 * r, .011 * r, .112 * r, xh + .013, xh + .0158, -28 * DEG), 0xffffff], [bar(.018 * r, -.044 * r, .085 * r, .011 * r, xh + .013, xh + .0158), 0xffffff]);
    return out;
  },
  terrain(F, r, A) { // six broad chrome spokes with a step halfway and a short raised centre line; big flat GMC cap
    const dish = ramp([[0, F - .024], [.36, F - .022], [.62, F - .010], [.66, F - .019], [.95, F - .020]]), out = [], holes = [];
    for (let k = 0; k < 6; k++) {
      holes.push(hole(r, k * 60 * DEG, [[.42, .02], [.45, .056], [.63, .153], [.85, .265], [.88, .25]], .905));
      out.push([strip([.33, .42, .52, .60].map(v => [v * r, 0, .07 * r, dish(v) + .0045]), [[-.5, .0055], [-.15, 0], [.15, 0], [.5, .0055]], (30 + k * 60) * DEG), A]);
    }
    out.push([casting(r, .95, .28, holes, dish, .0065, 3), A]);
    const x = F - .012;
    out.push([lathe([[.37 * r, x - .035], [.355 * r, x - .006], [.33 * r, x], [.31 * r, x - .004], [.295 * r, x + .003], [0, x + .007]], 22), A]);
    const h = .085 * r, t = .024 * r, L = (u, v, w, ht, a) => out.push([bar(u * r, v, w, ht, x + .004, x + .0092, a), 0xa4a9af]);
    // G
    L(-.13, h / 2, .075 * r, t); L(-.13, -h / 2, .075 * r, t); L(-.156, 0, t, h); L(-.104, -h * .3, t, h * .4); L(-.114, -h * .08, .03 * r, t);
    // M
    L(-.042, 0, t, h + t); L(.042, 0, t, h + t); L(-.02, h / 5, t, h * .75, 32 * DEG); L(.02, h / 5, t, h * .75, -32 * DEG);
    // C
    L(.13, h / 2, .075 * r, t); L(.13, -h / 2, .075 * r, t); L(.104, 0, t, h);
    for (const s of [-1, 1]) L(s * .235, 0, .09 * r, .014 * r);
    return out;
  },
};

// the inside of the barrel, shadowed. Drawn with the rubber: a metal goes white at grazing angles however dark its tint.
const barrel = (F, r, hw) => [[lathe([[.95 * r, F - .012], [.915 * r, F - .018], [.90 * r, F - .055], [.89 * r, -hw * .85]], 32), i => [SHADE, SHADE, 0x333436, DEEP][i % 4]], [lathe([[.90 * r, -hw * .84], [.35 * r, -hw * .84]], 24), DEEP]];
// lip, then the brake behind the spokes: vented disc on a hat
function wheelMetal(F, r, hw, A, lip) {
  const out = [
    [lathe([[lip * r, F - .016], [(lip + .012) * r, F - .002], [.985 * r, F], [1.012 * r, F - .004], [1.035 * r, F + .002], [1.05 * r, F - .004], [1.035 * r, F - .016]], 40), A],
    [lathe([[.90 * r, -hw * .85], [.95 * r, -hw * .9], [1.02 * r, -hw * .88]], 16), DEEP],
    [rod(0, .93 * r, .018 * r, F - .03, F + .002), DARK], // valve
  ];
  const xd = F - .095; // front face of the disc
  for (const [x, c] of [[xd, DISC], [xd - .026, GREY]]) out.push([crisp(lathe([[.76 * r, x - .008], [.76 * r, x], [.42 * r, x], [.42 * r, x - .008]], 20)), c]);
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; out.push([bar(Math.sin(a) * .66 * r, Math.cos(a) * .66 * r, .022 * r, .18 * r, xd - .026, xd - .008, -a - .25), DARK]); }
  out.push([crisp(lathe([[.42 * r, xd - .004], [.37 * r, xd], [.34 * r, xd + .026], [.31 * r, xd + .03], [0, xd + .03]], 20)), GREY]);
  return out;
}
function caliper(F, r) {
  const xd = F - .095, arc = (rad, from, to) => Array.from({ length: 7 }, (_, i) => { const a = (from + (to - from) * i / 6) * DEG; return [Math.sin(a) * rad * r, Math.cos(a) * rad * r]; });
  const out = [[slab([...arc(.84, 58, 122), ...arc(.55, 118, 62)], xd - .048, xd + .020, .006), CALIPER]];
  for (const a of [70, 110]) out.push([rod(Math.sin(a * DEG) * .66 * r, Math.cos(a * DEG) * .66 * r, .045 * r, xd + .019, xd + .024, 10), GREY]);
  out.push([slab([...arc(.80, 80, 100), ...arc(.70, 100, 80)], xd + .018, xd + .023), GREY]);
  return out;
}

// outer sidewall with a coloured ring and two thin raised ribs, rounded shoulders, grooves
const SEG = 56;
function rubber(tyre, R, rim, hw) {
  const H = R - rim, ring = { sport: 0xc02a1c, drift: 0xd8dadc }[tyre], band = ring ?? WALL;
  const at = (h, x, c = RUBBER) => [rim + H * h, hw * x, c];
  const rib = (h, x) => [at(h - .025, x), at(h, x + .022, 0x34363a), at(h + .025, x)];
  // a coloured band needs its edges doubled, or the colour bleeds into the next ring
  const wall = ring ? [at(.34, .975, WALL), at(.385, .998, WALL), at(.39, 1, band), at(.60, 1, band), at(.605, .998, WALL), at(.66, .985, WALL)] : [at(.34, .98, WALL), at(.66, .992, WALL)];
  const shoulder = [[R - .006, hw * .86, RUBBER], [R - .001, hw * .76, RUBBER]];
  const side = [at(0, .84), ...rib(.14, .945), ...wall, ...rib(.78, .962), ...shoulder];
  const inner = [at(0, .84), at(.34, .975), at(.66, .985), ...shoulder]; // plain: it faces under the car
  const grooves = { street: [-.42, 0, .42], sport: [-.25, .25], drift: [-.3, .3], offroad: [-.3, .3] }[tyre], gw = tyre === 'sport' ? .085 : .055;
  const crown = grooves.flatMap(g => [[R, hw * (g - gw)], [R - .009, hw * (g - gw * .6), GROOVE], [R - .009, hw * (g + gw * .6), GROOVE], [R, hw * (g + gw)]]);
  const profile = [...inner.map(([r, x, c]) => [r, -x, c]), ...crown.map(([r, x, c = RUBBER]) => [r, x, c]), ...side.slice().reverse()];
  const out = [[lathe(profile.map(p => [p[0], p[1]]), SEG), i => profile[i % profile.length][2]]];
  // cuts across the shoulders, each in the middle of a flat of the lathe so it never breaks the outline
  const cuts = { street: 28, sport: 28, drift: 14 }[tyre], flush = (R - .0005) * Math.cos(Math.PI / SEG) + .0004;
  if (cuts) for (let k = 0; k < cuts; k++) for (const s of [-1, 1]) {
    const a = (k * SEG / cuts + (s > 0 ? Math.floor(SEG / cuts / 2) : 0) + .5) / SEG * TAU;
    const q = new THREE.PlaneGeometry(hw * .22, .006).rotateX(-Math.PI / 2).rotateY(s * (tyre === 'sport' ? .5 : .22)).translate(s * hw * .62, flush, 0);
    out.push([q.rotateX(a), GROOVE]);
  }
  if (tyre === 'offroad') for (let k = 0; k < 16; k++) for (const s of [-1, 0, 1]) { // blocks: staggered shoulders and a zigzag middle
    const a = (k + (s > 0 ? .5 : s ? 0 : .25)) / 16 * TAU, b = s ? new THREE.BoxGeometry(hw * .50, .024, .068 * R / .345).translate(s * hw * .64, R - .001, 0) : new THREE.BoxGeometry(hw * .40, .016, .045).rotateY(.5).translate(0, R + .001, 0);
    out.push([b.rotateX(a), RUBBER]);
  }
  return out;
}

const cache = new Map();
export function buildWheels(id, S, tyre) {
  const D = STYLE[id], R = S.radius, rim = Math.min(.78, TYRE[tyre][0] * D.rimK) * R, hw = .125 * (S.unsprung > 60 ? 1.2 : 1) * TYRE[tyre][1], F = hw - .008;
  const rubberM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 });
  const rimM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: D.rough, metalness: D.metal, side: THREE.DoubleSide });
  // the shapes are worked out once per car and tyre type, then copied: callers bend and dispose them
  let kept = cache.get(id + tyre);
  if (!kept) {
    const inward = list => merge(list).translate(-D.shift, 0, 0);
    const tyreG = inward([...rubber(tyre, R, rim, hw), ...barrel(F, rim, hw)]), rimG = inward([...wheelMetal(F, rim, hw, D.alloy, D.lip), ...DESIGNS[id](F, rim, D.alloy)]), calG = inward(caliper(F, rim));
    cache.set(id + tyre, kept = [tyreG, rimG, calG]);
  }
  const [tyreG, rimG, calG] = kept.map(g => g.clone());
  return [0, 1, 2, 3].map(i => {
    const side = i % 2 ? -1 : 1, hub = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group(), cal = new THREE.Mesh(calG, rimM);
    if (side < 0) { face.rotation.y = Math.PI; cal.rotation.set(Math.PI, Math.PI, 0); } // the caliper stays at the back on both sides
    face.add(new THREE.Mesh(tyreG, rubberM), new THREE.Mesh(rimG, rimM)); spin.add(face); hub.add(spin, cal);
    return { hub, spin };
  });
}
