// Downtown Knoxville: ground heights, road surfaces, bad pavement and solid objects. No graphics here.
import packed from '../data/downtown.js';
import { rng, GROUP } from './course.js';
import { stadiumWalls } from './stadium.js';
import { placeWalls } from './places.js';
import { buildRoads, fitLanes, indoors } from './roads.js';

const TYPES = { int8: Int8Array, uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array, uint32: Uint32Array, int32: Int32Array, float32: Float32Array };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Height in metres and front style (see NAMES in facades.js) for places where the map data only has a rough guess. Floor counts come from photos.
const REAL = { 'Thompson-Boling Arena': [15, 5], 'State Street Parking Garage': [11, 4], 'Tennessee Theatre': [40, 0], 'Regal Riviera Stadium 8': [13, 0], 'Emporium Building': [15, 0], 'Candy Factory': [19, 0], 'Ayres Hall': [15, 0], 'Church Street United Methodist Church': [12, 8], 'Andy Holt Tower': [38, 2], 'Medical Arts Building': [38, 1], 'Immaculate Conception Catholic Church': [12, 8], 'Kern\'s Food Hall': [9, 0], 'Bijou Theatre': [14, 0], 'Knoxville Convention Center': [14, 3], 'L&N Station': [12.8, 0], 'Blount Mansion': [6, 6], 'James White Fort': [5.7, 6], 'Knox County Courthouse': [12.1, 0], 'Howard H. Baker, Jr. United States Courthouse': [14.8, 0] };
export const CURB = .12;
// Parked cars, with their real-life weights in kg. Heavier ones are harder to shove.
export const PARKED = [
  { name: 'hatchback', mass: 1270, l: 4.1, w: 1.74, h: 1.48 }, { name: 'sedan', mass: 1520, l: 4.8, w: 1.84, h: 1.45 },
  { name: 'suv', mass: 2050, l: 4.9, w: 1.98, h: 1.78 }, { name: 'pickup', mass: 2350, l: 5.8, w: 2.03, h: 1.92 },
];

export async function loadCity() {
  const raw = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
  const buf = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), D = {};
  for (const [k, [ty, off, n]] of Object.entries(head.spec)) D[k] = new TYPES[ty](buf, 4 + hl + off, n);
  return new City(head, D);
}

export class City {
  constructor(head, D) {
    Object.assign(this, head); this.D = D;
    const { nx, nz, cell } = this, W = nx + 1, G = this.G = new Float32Array(W * (nz + 1));
    for (let j = 0; j <= nz; j++) { let s = 0; for (let i = 0; i <= nx; i++) { s += D.ground[j * W + i]; G[j * W + i] = s / 64; } }
    this.mx = nx * cell; this.mz = nz * cell; this.x1 = this.x0 + this.mx; this.z1 = this.z0 + this.mz;
    this.sdf = new Int8Array(D.sdf.length); for (let j = 0, k = 0; j < this.mz; j++) { let s = 0; for (let i = 0; i < this.mx; i++, k++) { s = s + D.sdf[k] << 24 >> 24; this.sdf[k] = s; } }
    this.roads = []; let o = 0;
    for (let i = 0; i < D.roadN.length; i += 5) {
      const [n, nm, rank, half, fl] = D.roadN.subarray(i, i + 5), p = [];
      for (let k = 0; k < n; k++, o++) p.push({ x: D.roadP[o * 3] / 24, z: D.roadP[o * 3 + 1] / 24, y: D.roadP[o * 3 + 2] / 24, b: D.roadB[o] });
      this.roads.push({ p, name: this.names[nm], rank, half: half / 10, oneway: !!(fl & 1), link: !!(fl & 2) });
    }
    this.index(); this.pavement(); this.at = this.at.bind(this); this.bump = this.bump.bind(this);
  }
  ground(x, z) { // height of the ground, matching the drawn triangles exactly
    const { nx, nz, cell, G } = this, W = nx + 1; let u = (x - this.x0) / cell, v = (z - this.z0) / cell;
    const i = Math.min(nx - 1, Math.max(0, Math.floor(u))), j = Math.min(nz - 1, Math.max(0, Math.floor(v))); u = Math.min(1, Math.max(0, u - i)); v = Math.min(1, Math.max(0, v - j));
    const a = G[j * W + i], b = G[j * W + i + 1], c = G[j * W + W + i], d = G[j * W + W + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  mask(x, z) { const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0); return i < 0 || j < 0 || i >= this.mx || j >= this.mz ? 1 : this.D.mask[j * this.mx + i]; }
  edge(x, z) { // metres to the kerb, negative on the road, up to 8
    let u = x - this.x0 - .5, v = z - this.z0 - .5; const i = Math.min(this.mx - 2, Math.max(0, Math.floor(u))), j = Math.min(this.mz - 2, Math.max(0, Math.floor(v))), k = j * this.mx + i, s = this.sdf; u = Math.min(1, Math.max(0, u - i)); v = Math.min(1, Math.max(0, v - j));
    return ((s[k] * (1 - u) + s[k + 1] * u) * (1 - v) + (s[k + this.mx] * (1 - u) + s[k + this.mx + 1] * u) * v) * 8 / 127;
  }
  index() { // grid of road pieces, to find the nearest street quickly
    this.near = new Map(); const S = 40;
    this.roads.forEach((r, n) => { for (let i = 0; i < r.p.length - 1; i++) { const k = Math.floor((r.p[i].x - this.x0) / S) + 1000 * Math.floor((r.p[i].z - this.z0) / S); if (!this.near.has(k)) this.near.set(k, []); this.near.get(k).push([r, i]); } });
  }
  road(x, z, y = null, reach = 1, ok = null) { // nearest street: { r, i, x, y, z, d, dx, dz }
    const S = 40, ci = Math.floor((x - this.x0) / S), cj = Math.floor((z - this.z0) / S); let best = null, bd = 1e9;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (const [r, i] of this.near.get(ci + a + 1000 * (cj + b)) || []) {
      if (ok && !ok(r)) continue; const p = r.p[i], q = r.p[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, ((x - p.x) * dx + (z - p.z) * dz) / l / l)), X = p.x + dx * t, Z = p.z + dz * t, Y = p.y + (q.y - p.y) * t;
      const d = Math.hypot(X - x, Z - z) + (y === null ? 0 : Math.max(0, Math.abs(Y - y) - 1.5) * 4); if (d < bd) { bd = d; best = { r, i, x: X, y: Y, z: Z, d, dx: dx / l, dz: dz / l }; }
    }
    return best;
  }

  // Knoxville's pavement: potholes, cracks, heaves, patches and sunken covers, in the same places for everyone.
  // kind 0 pothole, 1 crack, 2 heave, 3 patch, 4 manhole, 5 bridge joint. a = half length along (dx,dz), b = half width, h = height
  pavement() {
    const r = rng(1933), F = this.flaws = [], put = (kind, x, y, z, dx, dz, a, b, h, deck) => { if (deck || this.edge(x, z) < -.35) F.push({ kind, x, y, z, dx, dz, a, b, h, deck, v: r() }); };
    for (const R of this.roads) {
      const bad = R.rank >= 7 ? .35 : R.rank === 6 ? .7 : R.rank === 5 ? .85 : R.rank >= 3 ? 1.15 : 1.35; let run = r() * 12, joint = 0, was = 0;
      for (let i = 0; i < R.p.length - 1; i++) {
        const p = R.p[i], q = R.p[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz); if (l < .1) continue; const ux = dx / l, uz = dz / l, deck = p.b && q.b;
        const spot = (t, off) => [p.x + dx * t - uz * off, p.y + (q.y - p.y) * t, p.z + dz * t + ux * off];
        if (deck !== was || (deck && (joint += l) > 26)) { joint = 0; put(5, ...spot(0, 0), -uz, ux, R.half, .09, -.018, true); } was = deck;
        run -= l * bad * (deck ? .35 : 1);
        while (run < 0) {
          run += 2.5 + r() * 9; const k = r(), t = r(), lane = (r() < .5 ? -1 : 1) * R.half * (.18 + r() * .62), a = (r() - .5) * .5, c = Math.cos(a), s = Math.sin(a), ax = -uz * c + ux * s, az = ux * c + uz * s;
          if (k < .27) { const n = r() < .3 ? 2 : 1; for (let m = 0; m < n; m++) { const w = .20 + r() * r() * .38; put(0, ...spot(t, lane + m * .7), ux, uz, w * (1 + r() * .5), w, -(.045 + w * .13 + r() * .03), deck); } }
          else if (k < .60) put(1, ...spot(t, lane * .4), ax, az, R.half * (.35 + r() * .5), .055 + r() * .035, -(.014 + r() * .018), deck);
          else if (k < .79) put(2, ...spot(t, lane * .7), -uz, ux, 1 + r() * 1.4, .45 + r() * .5, .035 + r() * .05, deck);
          else if (k < .94) put(3, ...spot(t, lane), ux, uz, .8 + r() * 2.2, .55 + r() * .8, r() < .55 ? .02 : -.02, deck);
          else if (!deck) put(4, ...spot(t, lane * .5), ux, uz, .33, .33, -.022, deck);
        }
      }
    }
    this.fgrid = new Map();
    for (const f of F) { const m = Math.max(f.a, f.b) + .4; for (let i = Math.floor((f.x - m) / 4); i <= Math.floor((f.x + m) / 4); i++) for (let j = Math.floor((f.z - m) / 4); j <= Math.floor((f.z + m) / 4); j++) { const k = i * 8192 + j; if (!this.fgrid.has(k)) this.fgrid.set(k, []); this.fgrid.get(k).push(f); } }
  }
  // How far the real surface sits above or below the smooth ground here, in metres.
  bump(x, y, z) {
    const deck = y > this.ground(x, z) + 1 || (this.mask(x, z) & 4) !== 0, e = deck ? -4 : this.edge(x, z);
    let h = .011 * Math.sin(x * 1.13 + 2 * Math.sin(z * .37)) * Math.sin(z * .97 + 1.7 * Math.sin(x * .41)) + .0025 * Math.sin(x * 3.7 + z * 1.9) * Math.sin(z * 4.3 - x * 1.1);
    if (deck) h *= .5; else if (e > 0) { h += CURB * ss(0, .3, e); if ((this.mask(x, z) & 3) === 1) h += ss(2.5, 5, e) * .022 * Math.sin(x * 2.1 + z) * Math.sin(z * 2.6 - x * .7); }
    const L = e < .3 && this.fgrid.get(Math.floor(x / 4) * 8192 + Math.floor(z / 4));
    if (L) for (const f of L) {
      const rx = x - f.x, rz = z - f.z; if (Math.abs(y - f.y) > 2.5) continue; const u = Math.abs(rx * f.dx + rz * f.dz), v = Math.abs(rz * f.dx - rx * f.dz);
      if (f.kind === 0) { const d = Math.hypot(u / f.a, v / f.b); if (d < 1.25) h += f.h * (1 - ss(.55, 1.05, d)) + .008 * ss(.8, 1.02, d) * (1 - ss(1.05, 1.25, d)); }
      else if (f.kind === 2) { const d = Math.hypot(u / f.a, v / f.b); if (d < 1) h += f.h * (1 - ss(0, 1, d)); }
      else if (u < f.a + .1 && v < f.b + .1) h += f.h * (1 - ss(f.a - .02, f.a + .1, u)) * (1 - ss(f.b * (f.kind === 1 ? .3 : 1) - .02, f.b + .05, v));
    }
    return h;
  }
  at(x, z, y = 0) { // grip and drag under a wheel
    const g = this.ground(x, z); if ((g < -.3 || this.mask(x, z) & 8) && y < g + 1) return WATER; if (y > g + 1 || this.mask(x, z) & 4 || this.edge(x, z) < 0) return ROAD;
    return (this.mask(x, z) & 3) === 1 && this.edge(x, z) > 3 ? GRASS : WALK;
  }

  spawn() { // Gay Street by the Tennessee Theatre, right lane, heading north
    const [tx, tz] = this.places['Tennessee Theatre'] || [-20, 0], n = this.road(tx, tz, null, 2, r => r.name === 'South Gay Street' && r.rank === 5) || this.road(0, 0, null, 4), s = n.dz < 0 ? 1 : -1, off = n.r.half * .28;
    return this.on(n, s, off);
  }
  on(n, s, off) { const dx = n.dx * s, dz = n.dz * s; return { x: n.x - dz * off, y: n.y, z: n.z + dx * off, yaw: Math.atan2(dx, dz) }; }
  recover(p, yaw) { // back onto the nearest street, keeping the direction of travel
    const n = (p.y > 0 && this.road(p.x, p.z, p.y, 1)) || this.road(p.x, p.z, null, 12); if (!n) return this.spawn();
    const s = n.r.oneway || Math.sin(yaw) * n.dx + Math.cos(yaw) * n.dz >= 0 ? 1 : -1; return this.on(n, s, n.r.oneway ? 0 : n.r.half * .3);
  }

  buildPhysics(R, world) {
    const { D, nx, nz, cell, G } = this, W = nx + 1, C = R.ColliderDesc, fixed = d => world.createCollider(d), T = R.TriMeshFlags.FIX_INTERNAL_EDGES;
    const v = new Float32Array(W * (nz + 1) * 3), ix = new Uint32Array(nx * nz * 6);
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) v.set([this.x0 + i * cell, G[k], this.z0 + j * cell], k * 3);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k += 6) { const a = j * W + i; ix.set([a, a + W, a + 1, a + 1, a + W, a + W + 1], k); }
    fixed(C.trimesh(v, ix).setFriction(.7).setCollisionGroups(GROUP.ground));
    { const p = new Float32Array(D.deck.length); // bridge decks, stored as x, z, y; every triangle must face up or the wheels won't find it
      for (let i = 0; i < p.length; i += 9) { const q = [0, 3, 6].map(o => [D.deck[i + o] / 24, D.deck[i + o + 2] / 24, D.deck[i + o + 1] / 24]); if ((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > 0) q.reverse(); p.set(q.flat(), i); }
      fixed(C.trimesh(p, Uint32Array.from({ length: p.length / 3 }, (_, i) => i)).setFriction(.7).setCollisionGroups(GROUP.ground)); }
    // Every fixed object goes into a few big shells, one per 160 m square. Thousands of separate ones would slow each physics step.
    const shells = new Map(), quad = (x0, z0, x1, z1, y0, y1) => { const k = Math.floor((x0 - this.x0) / 160) * 100 + Math.floor((z0 - this.z0) / 160); if (!shells.has(k)) shells.set(k, { p: [], i: [] }); const m = shells.get(k), n = m.p.length / 3; m.p.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0); m.i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    const post = (x, z, r, y0, y1) => { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, b = a + Math.PI / 3; quad(x + Math.cos(b) * r, z + Math.sin(b) * r, x + Math.cos(a) * r, z + Math.sin(a) * r, y0, y1); } };
    for (let i = 0; i < D.barrier.length; i += 6) { const q = D.barrier.subarray(i, i + 6), y = Math.min(q[2], q[5]) / 24; quad(q[0] / 24, q[1] / 24, q[3] / 24, q[4] / 24, y - .3, Math.max(q[2], q[5]) / 24 + .85); }
    this.buildings = []; let o = 0; const real = new Map(Object.entries(this.places).filter(([k]) => /Church$|Cathedral$/.test(k)).map(([, p]) => [p[2], [0, 8]])); for (const k in REAL) real.set(this.places[k]?.[2], REAL[k]);
    for (let i = 0; i < D.bldN.length; i += 4) {
      const [n, look0, h0, lift] = D.bldN.subarray(i, i + 4), fix = real.get(i / 4), h = fix?.[0] * 10 || h0, look = fix?.[1] ?? look0, p = []; for (let k = 0; k < n; k++, o++) p.push([D.bld[o * 2] / 24, D.bld[o * 2 + 1] / 24]);
      let area = 0, lo = 1e9, hi = -1e9; p.forEach((a, k) => { const b = p[(k + 1) % n], y = this.ground(...a); area += a[0] * b[1] - b[0] * a[1]; lo = Math.min(lo, y); hi = Math.max(hi, y); });
      if (lift) lo = hi = lift / 10; // stands over a road
      const s = area > 0 ? -1 : 1; this.buildings.push({ p, look, h: h / 10, lo, hi, top: hi + h / 10, s, area: Math.abs(area / 2), over: !!lift });
      if (i / 4 !== this.places['Neyland Stadium'][2]) p.forEach((a, k) => { const b = p[(k + 1) % n]; quad(...a, ...b, lift ? lo : lo - 1, hi + h / 10); });
    }
    stadiumWalls(this, quad);
    for (let i = 0; i < D.pier.length; i += 7) { const [x, z, y1, y0] = D.pier.subarray(i, i + 7); if (y0 > -1) post(x, z, .9, y0, y1); }
    const { x0, z0, x1, z1 } = this; for (const q of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) { const dx = q[2] - q[0], dz = q[3] - q[1]; fixed(C.cuboid(Math.abs(dx) / 2 + 2, 80, Math.abs(dz) / 2 + 2).setTranslation((q[0] + q[2]) / 2 + (dx ? 0 : Math.sign(q[0]) * 2), 60, (q[1] + q[3]) / 2 + (dz ? 0 : Math.sign(q[1]) * 2)).setCollisionGroups(GROUP.wall)); }
    this.trees = []; const r = rng(5);
    for (let i = 0; i < D.tree.length; i += 2) { const x = D.tree[i] / 24, z = D.tree[i + 1] / 24, s = .7 + r() * .6, y = this.ground(x, z); if (Math.hypot(x - this.stadium[0], z - this.stadium[1]) < 90) continue; this.trees.push({ x, y, z, s, hue: r(), rot: r() * 6.28 }); post(x, z, .24 * s, y - .5, y + 5); }
    this.lamps = []; for (let i = 0; i < D.lamp.length; i += 3) { const [x, z, yaw] = D.lamp.subarray(i, i + 3), y = this.ground(x, z) + CURB; this.lamps.push({ x, y, z, yaw }); post(x, z, .11, y - .5, y + 7); }
    placeWalls(this, quad, post);
    // Signal poles stand on the far right corner of each approach, or the near one, with an arm over the street
    const roads = this.graph = buildRoads(this); this.signals = []; let bare = 0;
    const inside = indoors(this);
    for (const j of roads.junctions) for (const a of j.approaches) {
      const rx = -a.dz, rz = a.dx, put = along => { const bx = a.x + a.dx * along, bz = a.z + a.dz * along; let t = a.half + .5; while (t < a.half + 9 && this.edge(bx + rx * t, bz + rz * t) < .7) t += .5;
        const x = bx + rx * t, z = bz + rz * t, h = this.ground(x, z) + CURB, c = this.road(x, z, a.y); if (this.edge(x, z) < .5 || (c && c.d < c.r.half + .3) || Math.abs(h - a.y) > 1.5 || inside(x, z) || this.signals.some(q => Math.hypot(q.x - x, q.z - z) < 7)) return false;
        this.signals.push({ x, z, h, ux: -rx, uz: -rz, arm: Math.min(9, t), fx: -a.dx, fz: -a.dz, junction: j, group: a.group }); post(x, z, .12, h - .5, h + 6); return true; };
      if (![a.cross + 1, a.cross + 4, -a.cross - 1.5, -a.cross - 5].some(put)) bare++;
    }
    this.bare = bare;
    for (const m of shells.values()) fixed(C.trimesh(new Float32Array(m.p), new Uint32Array(m.i)).setFriction(.25).setCollisionGroups(GROUP.wall));

    // Things that move when hit
    const props = this.props = [], home = (kind, body, extra) => { const t = body.translation(), q = body.rotation(); props.push({ kind, body, home: [t.x, t.y, t.z], turn: { x: q.x, y: q.y, z: q.z, w: q.w }, ...extra }); };
    const body = (x, y, z, q) => world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setLinearDamping(.25).setAngularDamping(.6).setCanSleep(true));
    const barrel = (x, z) => { const b = body(x, this.ground(x, z) + .53, z, { x: 0, y: 0, z: 0, w: 1 }); world.createCollider(C.cylinder(.5, .27).setMass(16).setFriction(.6).setCollisionGroups(GROUP.prop), b); home('barrel', b); };
    for (let i = 0; i < D.end.length; i += 6) { const [x, z, y, half, dx, dz] = D.end.subarray(i, i + 6), l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l; if (Math.abs(this.ground(x, z) - y) > 1) continue; for (let o = -half + .8; o < half; o += 1.6) barrel(x + ux * 5 - uz * o, z + uz * 5 + ux * o); }
    const q = rng(41), taken = [], S = this.spawn();
    for (const Rd of this.roads) {
      if (Rd.rank < 3 || Rd.rank > 5 || Rd.link || Rd.half < 4.4 || Rd.p.length < 6) continue; let run = 10 + q() * 8;
      for (let i = 2; i < Rd.p.length - 3; i++) {
        const a = Rd.p[i], b = Rd.p[i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); if ((run -= l) > 0) continue; run = 6.4 + (q() < .55 ? 0 : q() * 26); if (a.b || b.b) continue;
        for (const s of Rd.oneway || Rd.half < 5 ? [1] : [1, -1]) {
          if (q() < .68) continue; const type = Math.floor(q() * 4), P = PARKED[type], ux = dx / l * s, uz = dz / l * s, off = Rd.half - P.w / 2 - .22, x = a.x - uz * off, z = a.z + ux * off, e = this.edge(x, z);
          if (e > -.7 || e < -2 || Math.hypot(x - S.x, z - S.z) < 13 || taken.some(t => Math.abs(t[0] - x) < 6.6 && Math.abs(t[1] - z) < 6.6 && Math.hypot(t[0] - x, t[1] - z) < 6.4)) continue; taken.push([x, z]);
          const yaw = Math.atan2(ux, uz), g0 = this.ground(x + ux * 1.4, z + uz * 1.4), g1 = this.ground(x - ux * 1.4, z - uz * 1.4), pit = -Math.atan2(g0 - g1, 2.8), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pit / 2), sp = Math.sin(pit / 2);
          const bd = body(x, (g0 + g1) / 2 + P.h * .42 + .03, z, { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp }); // sits on its tyres, so it slides grudgingly
          world.createCollider(C.roundCuboid(P.w / 2 - .1, P.h * .42 - .1, P.l / 2 - .1, .1).setMass(P.mass).setFriction(.75).setCollisionGroups(GROUP.prop).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(1e9), bd); home('car' + type, bd, { tint: q(), low: P.h * .42 });
        }
      }
    }
    // the lanes must be clear of the parked cars
    const parked = props.filter(p => p.kind.startsWith('car')).map(p => { const t = p.body.translation(), q = p.turn, P = PARKED[+p.kind[3]]; return { x: t.x, y: t.y - p.low, z: t.z, w: P.w, l: P.l, yaw: Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), prop: p }; });
    for (const c of fitLanes(roads, parked)) { world.removeRigidBody(c.prop.body); props.splice(props.indexOf(c.prop), 1); }
    for (const p of props) p.body.sleep();
    return { props };
  }
}
const ROAD = { mu: 1, drag: .012, kind: 'road' }, WALK = { mu: .95, drag: .014, kind: 'walk' }, GRASS = { mu: .62, drag: .07, kind: 'grass' }, WATER = { mu: .3, drag: .5, kind: 'water' };
