// Traffic and parked cars: one smooth lofted shell per type, cheap enough to draw by the hundred. Invented designs.
// Vertex colour multiplies the instance paint, so paint is white. uv.x marks lamps (5 head, 6 tail), uv.y 1 keeps its own colour (glass, rims, lamps).
import * as THREE from 'three';

const B = [1, 1, 1], K = [.02, .024, .03], T = [.018, .018, .02], LINE = [.045, .045, .048], BED = [.1, .1, .1], RIM = [.42, .43, .45], HEAD = [.85, .86, .86], TAIL = [.45, .015, .01], PLATE = [.8, .82, .8], LENS = [.1, .12, .15];
const lerp = (a, b, t) => a + (b - a) * t;
const at = (curve, z) => { let i = 0; while (i < curve.length - 2 && z > curve[i + 1][0]) i++; const [a, u] = curve[i], [b, v] = curve[i + 1]; return lerp(u, v, Math.min(1, Math.max(0, (z - a) / (b - a)))); };

// Metres: z from the middle (+ is the nose), heights from the ground. belt: top of the body sides. plan: width, as a share.
// cab: windscreen base, roof front, roof rear, rear window base. glass: side windows from and to. pillar: painted or black posts [z, painted]
const TYPES = [
  { r: .31, axle: [1.3, -1.28], belt: [[-2.05, .93], [-1.9, 1.04], [0, .97], [.85, .94], [1.5, .84], [1.9, .73], [2.05, .63]], low: .2, cab: [1.05, .12, -1.5, -1.98], roof: 1.45, glass: [-1.45, .93], pillar: [[-.32, 0], [-1.12, 1]], doors: [.88, -.32, -1.08] },
  { r: .33, axle: [1.45, -1.38], belt: [[-2.4, .91], [-2.25, 1.04], [-1.6, 1.06], [0, .96], [.95, .93], [1.7, .83], [2.2, .73], [2.4, .62]], low: .2, cab: [1.12, .22, -.8, -1.68], roof: 1.42, glass: [-1.28, 1], pillar: [[-.22, 0]], doors: [.9, -.22, -1.12] },
  { r: .38, axle: [1.52, -1.42], belt: [[-2.45, 1.06], [-2.3, 1.16], [0, 1.12], [1.1, 1.09], [1.8, 1.01], [2.3, .93], [2.45, .84]], low: .29, cab: [1.25, .55, -2.05, -2.38], roof: 1.695, glass: [-2, 1.14], pillar: [[-.2, 0], [-1.28, 0]], doors: [1.02, -.2, -1.2], rails: true },
  { r: .41, axle: [1.95, -1.75], belt: [[-2.9, 1.2], [-2.8, 1.24], [1.6, 1.22], [2.4, 1.15], [2.78, 1.08], [2.9, .96]], low: .38, cab: [1.68, 1.0, -.42, -.52], roof: 1.89, glass: [-.34, 1.55], pillar: [[.4, 0]], doors: [1.42, .4, -.38], bed: true },
];

export function parkedCar(c, t) {
  const S = TYPES[t], W = c.w / 2, L = c.l / 2, R = S.r, Ra = R + .065, faces = [];
  const tri = (p, col, lamp) => { const [a, b, d] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...n) > 1e-7) faces.push({ p, n, col, lamp }); };
  // corners go round; out is roughly where the face looks, and settles the winding
  const quad = (a, b, d, e, out, col, lamp = 0) => { for (const p of [[a, b, d], [a, d, e]]) { const [i, j, k] = p, x = (j[1] - i[1]) * (k[2] - i[2]) - (j[2] - i[2]) * (k[1] - i[1]), y = (j[2] - i[2]) * (k[0] - i[0]) - (j[0] - i[0]) * (k[2] - i[2]), z = (j[0] - i[0]) * (k[1] - i[1]) - (j[1] - i[1]) * (k[0] - i[0]); tri(x * out[0] + y * out[1] + z * out[2] < 0 ? [i, k, j] : p, col, lamp); } };
  const box = (x, y, z, hx, hy, hz, col, lamp) => { for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const P = (i, j) => { const q = [0, 0, 0]; q[a] = s; q[(a + 1) % 3] = i; q[(a + 2) % 3] = j; return [x + q[0] * hx, y + q[1] * hy, z + q[2] * hz]; }, out = [0, 0, 0]; out[a] = s; quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), out, col, lamp); } };

  // ---------- body: cross sections from nose to tail ----------
  const end = L - .05, plan = [[-L, .8], [-L + .12, .9], [-L + .38, .97], [-L + 1, 1], [L - 1.1, 1], [L - .45, .96], [L - .15, .87], [L, .72]];
  const width = z => (W - .005) * at(plan, z), sill = z => at([[-L, S.low + .2], [-L + .25, S.low + .05], [-L + .5, S.low], [L - .5, S.low], [L - .2, S.low + .02], [L, S.low + .1]], z);
  const arch = z => { for (const a of S.axle) if (Math.abs(z - a) <= Ra + 1e-6) return R + Math.sqrt(Math.max(0, Ra * Ra - (z - a) ** 2)); return 0; };
  const [zc, zf, zr, zb] = S.cab, deep = S.bed ? .5 : 0;
  // half a section, side +1: 0 sill inside, 1 sill, 2 widest, 3 crease, 4 shoulder, 5 belt edge, 6..8 across the top (or down into the bed)
  const section = (z, bed) => {
    const w = width(z), top = at(S.belt, z), lo = sill(z), a = arch(z), mid = lerp(lo, top, .48), x5 = w * .9;
    const p = [[w * .84, lo], [w * .955, lo + .11], [w, mid], [w * .992, top - .17], [w * .96, top - .06], [x5, top]].map(([x, y], k) => [x, a ? Math.max(y, a + k * .012) : y]);
    if (bed) p.push([x5 - .09, top], [x5 - .11, top - deep], [0, top - deep]); else { const crown = z < zb && S.bed ? 0 : .045; for (const f of [.6, .2, 0]) p.push([x5 * f, top + crown * (1 - f * f)]); }
    return p.map(([x, y], k) => [x, y, z + (Math.abs(z) >= end ? Math.sign(z) * .05 * (1 - Math.min(1, x / (k > 5 ? x5 : p[k][0] || 1)) ** 2) : 0)]);
  };
  const zs = [-end, -L + .16, -L + .34, -L + .65, -.9, -.1, .8, L - .65, L - .38, L - .17, end, zc, zb];
  for (const a of S.axle) { zs.push(a - Ra - .002, a + Ra + .002); for (let i = 0; i <= 6; i++) zs.push(a - Ra * Math.cos(i / 6 * Math.PI)); }
  const keep = [...new Set(zs.filter(z => Math.abs(z) <= end))].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > .0015);
  const st = []; for (const z of keep) { const inBed = S.bed && z > -L + .14 && z < zb - .001; st.push({ z, p: section(z, inBed) }); }
  if (S.bed) { // inside face of the tailgate, and the wall behind the cab
    const g = -L + .13, add = (z, bed) => st.push({ z, p: section(z, bed) }); for (let i = st.length; i--;) if (Math.abs(st[i].z - zb) < .02) st.splice(i, 1);
    add(g, false); add(g + .001, true); add(zb - .002, true); add(zb, false); st.sort((a, b) => a.z - b.z);
  }
  const m = (p, s) => [s * p[0], p[1], p[2]];
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1], z = (a.z + b.z) / 2, inBed = S.bed && z > -L + .13 && z < zb;
    for (const s of [1, -1]) for (let k = 0; k < 8; k++) {
      let col = B, lamp = 0; if (k === 0) col = T; else if (k === 1 && Math.abs(z) > L - .42) col = LINE; // dark lower bumpers
      if ((k === 3 || k === 4) && z > L - .39) { col = k === 3 ? HEAD : LENS; lamp = 5; } if (z < -L + .2 && (k === 3 || k === 4)) { col = TAIL; lamp = 6; }
      if (inBed && k >= 5) col = k === 5 ? LINE : BED;
      const P = [m(a.p[k], s), m(b.p[k], s), m(b.p[k + 1], s), m(a.p[k + 1], s)];
      // in the bed the inner wall looks in and the floor looks up; otherwise away from the middle line
      const out = k >= 5 ? (inBed && k === 6 ? [-s, 0, 0] : b.z - a.z < .01 && S.bed ? [0, 0, z < 0 && z > -L + .5 ? -1 : 1] : [0, 1, 0]) : [s, k === 0 ? -1 : .1, 0];
      quad(...P, out, col, lamp);
    }
    quad(a.p[0], b.p[0], m(b.p[0], -1), m(a.p[0], -1), [0, -1, 0], T);
  }
  // nose and tail faces, in the same rows as the sides
  for (const d of [1, -1]) {
    const p = section(d * end, false), x5 = p[5][0], cols = [-1, -.6, -.2, 0, .2, .6, 1], bul = f => d * (end + .05 * (1 - f * f));
    const row = k => cols.map(f => k < 6 ? [f * p[k][0], p[k][1], bul(f)] : [f * x5, at(S.belt, d * end) + (S.bed && d < 0 ? 0 : .045) * (1 - f * f), bul(f)]);
    for (let k = 0; k < 6; k++) { const a = row(k), b = row(k + 1); for (let i = 0; i < 6; i++) {
      const outer = i === 0 || i === 5, inner = !outer; let col = B, lamp = 0;
      if (k === 0) col = T; else if (k === 1) col = LINE; else if (d > 0 && inner && (k === 2 || (S.bed || S.rails) && k === 3)) col = T; // grille
      if ((k === 3 || k === 4) && outer) { col = d < 0 ? TAIL : k === 3 ? HEAD : LENS; lamp = d > 0 ? 5 : 6; }
      quad(a[i], a[i + 1], b[i + 1], b[i], [0, 0, d], col, lamp);
    } }
  }
  box(0, at(S.belt, -end) - (S.bed ? .34 : .24), -L + .004, .16, .065, .008, PLATE);
  box(0, sill(L) + .12, L - .004, .15, .055, .008, PLATE);

  // ---------- cab: glass house with painted pillars ----------
  const crownH = S.roof, roofAt = z => crownH - .05 * ((z - (zf + zr) / 2) / ((zf - zr) / 2 || 1)) ** 2 * (z >= zr && z <= zf ? 1 : 0);
  const cabAt = z => {
    const base = at(S.belt, z), xb = width(z) * .895;
    let H, u = 1; if (z > zf) { u = (zc - z) / (zc - zf); H = lerp(base + .045, roofAt(zf), u) + .025 * Math.sin(u * Math.PI); } else if (z < zr) { u = (z - zb) / (zr - zb); H = lerp(base + .045, roofAt(zr), u) + .02 * Math.sin(u * Math.PI); } else H = roofAt(z);
    const xr = lerp(xb, W * (S.bed ? .78 : .73), Math.min(1, u)), h = H - base;
    return [[xb, base], [lerp(xb, xr, .48), base + h * .48], [lerp(xb, xr, .9), base + h * .9], [xr, base + h * .985 - .005], [xr * .6, H + .022], [0, H + .03]].map(([x, y]) => [x, y, z]);
  };
  const posts = S.pillar.flatMap(([z]) => [z - .05, z + .05]), cz = [...new Set([zb, lerp(zb, zr, S.bed ? .25 : .5), zr, ...posts, ...S.glass.filter(z => z > zb && z < zc), lerp(zr, zf, .5), zf, lerp(zf, zc, .5), zc])].sort((a, b) => a - b);
  for (let i = 0; i < cz.length - 1; i++) {
    const a = cabAt(cz[i]), b = cabAt(cz[i + 1]), z = (cz[i] + cz[i + 1]) / 2, post = S.pillar.find(p => Math.abs(z - p[0]) < .05), win = z > S.glass[0] && z < S.glass[1];
    for (const s of [1, -1]) for (let k = 0; k < 5; k++) {
      let col = B;
      if (k < 2) col = post ? (post[1] ? B : LINE) : win ? K : B;
      else if (k > 2 && (z > zf || z < zr) && !(S.bed && z < lerp(zb, zr, .25))) col = K; // windscreen and rear window
      quad(m(a[k], s), m(b[k], s), m(b[k + 1], s), m(a[k + 1], s), [s * (k < 3 ? 1 : .1), k < 3 ? .25 : 1, k < 3 ? 0 : z > zf ? .5 : z < zr ? -.5 : 0], col);
    }
  }

  // ---------- trim on the sides ----------
  const sideX = (z, y) => { let i = 0; while (i < st.length - 2 && z > st[i + 1].z) i++; const a = st[i], b = st[i + 1], f = Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z || 1))), p = a.p.slice(0, 6).map((q, k) => [lerp(q[0], b.p[k][0], f), lerp(q[1], b.p[k][1], f)]); let k = 0; while (k < 4 && y > p[k + 1][1]) k++; return lerp(p[k][0], p[k + 1][0], Math.min(1, Math.max(0, (y - p[k][1]) / (p[k + 1][1] - p[k][1] || 1)))); };
  for (const s of [1, -1]) {
    const on = (z, y, o = .006) => [s * (sideX(z, y) + o), y, z], strip = (a, b, col) => quad(a[0], b[0], b[1], a[1], [s, 0, 0], col);
    for (const z of S.doors) { const lo = Math.max(S.low + .1, arch(z) + .06), hi = at(S.belt, z) - .005, y = [lo, lerp(lo, hi, .35), lerp(lo, hi, .7), hi]; for (let i = 0; i < 3; i++) strip([on(z - .006, y[i]), on(z - .006, y[i + 1])], [on(z + .006, y[i]), on(z + .006, y[i + 1])], LINE); }
    for (const z of S.doors.slice(1)) box(s * (sideX(z + .16, at(S.belt, z) - .11) + .008), at(S.belt, z + .16) - .11, z + .16, .012, .016, .075, LINE);
    for (let i = 0; i < 2; i++) { const z0 = lerp(S.glass[0], S.glass[1], i / 2), z1 = lerp(S.glass[0], S.glass[1], (i + 1) / 2), e = z => [on(z, at(S.belt, z) - .022, .004), [s * (width(z) * .9 + .008), at(S.belt, z) + .006, z]]; strip(e(z0), e(z1), LINE); }
    for (const a of S.axle) { // the dark inside of the wheel well
      const x = s * (W - .34); quad([x, S.low - .02, a - Ra], [x, S.low - .02, a + Ra], [x, R + Ra, a + Ra], [x, R + Ra, a - Ra], [s, 0, 0], T);
      wheel(s, a);
    }
    const mz = zc - .2, my = at(S.belt, mz) + .1, mx = width(mz) * .9;
    box(s * (mx + .115), my, mz, .075, .06, .045, B); box(s * (mx + .115), my, mz - .048, .062, .047, .004, K); box(s * (mx + .03), my - .04, mz, .045, .015, .025, LINE);
    if (S.rails) { box(s * W * .6, c.h - .022, (zf + zr) / 2 - .1, .022, .022, (zf - zr) * .4, LINE); for (const k of [-1, 1]) box(s * W * .6, c.h - .055, (zf + zr) / 2 - .1 + k * (zf - zr) * .36, .018, .03, .05, LINE); }
  }
  function wheel(s, z) {
    const N = 16, x = s * (W - .035), ring = (r, dx, k) => { const q = k / N * 2 * Math.PI; return [x - s * dx, R + Math.sin(q) * r * R, z + Math.cos(q) * r * R]; }, out = [s, 0, 0];
    for (let k = 0; k < N; k++) {
      const q = (k + .5) / N * 2 * Math.PI, rad = [0, Math.sin(q), Math.cos(q)], band = (r0, d0, r1, d1, col, o = out) => quad(ring(r0, d0, k), ring(r0, d0, k + 1), ring(r1, d1, k + 1), ring(r1, d1, k), o, col);
      band(1, .23, 1, .035, T, rad); band(1, .035, .9, 0, T); band(.9, 0, .68, .004, T); band(.68, .004, .57, .05, RIM); band(.57, .05, .2, .045, T); band(.2, .02, 0, .012, RIM);
    }
    for (let i = 0; i < 5; i++) { const q = i / 5 * 2 * Math.PI + .3, P = (r, da, dx) => [x - s * dx, R + Math.sin(q + da) * r * R, z + Math.cos(q + da) * r * R]; quad(P(.18, -.55, .022), P(.58, -.14, .008), P(.58, .14, .008), P(.18, .55, .022), out, RIM); }
  }

  // ---------- smooth where faces meet gently, hard where they turn sharply; then share corners ----------
  const key = p => p.map(v => Math.round(v * 2000)).join(), touch = new Map();
  for (const f of faces) { f.unit = f.n.map(v => v / Math.hypot(...f.n)); for (const p of f.p) { const k = key(p); if (!touch.has(k)) touch.set(k, []); touch.get(k).push(f); } }
  const pos = [], nor = [], uv = [], colour = [], index = [], seen = new Map(), y0 = -c.h * .42;
  for (const f of faces) for (const p of f.p) {
    const n = [0, 0, 0]; for (const g of touch.get(key(p))) if (f.unit[0] * g.unit[0] + f.unit[1] * g.unit[1] + f.unit[2] * g.unit[2] > .76) for (let i = 0; i < 3; i++) n[i] += g.n[i];
    const l = Math.hypot(...n), N = n.map(v => v / l), id = [key(p), N.map(v => v.toFixed(2)), f.col, f.lamp].join();
    let v = seen.get(id); if (v === undefined) { seen.set(id, v = pos.length / 3); pos.push(p[0], p[1] + y0, p[2]); nor.push(...N); uv.push(f.lamp, f.col === B ? 0 : 1); colour.push(...f.col); }
    index.push(v);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', colour, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(index); return g;
}
