// People on the sidewalks: walking, standing, waiting at the kerb, crossing, and running from cars. No graphics here.
// Walking people have no physics at all; one that is hit becomes one of a few ragdolls until it lies still. Where a person is = a point on a sidewalk line, a bit to the right of it, plus an
// offset that fades away as they walk (after a jump aside, or at a corner).
import { rng, GROUP } from './course.js';
import { CURB } from './city.js';
import { light, sample, indoors, CYCLE } from './roads.js';
import { AWAY, density, RAILS, PRIMED } from './traffic.js';

export const MAXP = 70, PARTS = 10; // parts: torso, head, upper arms, forearms, thighs, shins (left then right)
export const WALK = 0, IDLE = 1, WAIT = 2, CROSS = 3, FLEE = 4, DOLL = 5, RISE = 6, FIST = 7;
const DOLLS = 6, R_BODY = .3, P = {}, hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const crowdDensity = (x, z) => .04 + .96 * (density(x, z) - .15) / .85; // 1 on downtown Gay Street, .04 far out

export class People {
  constructor(city, traffic, seed = 2) {
    this.city = city; this.traffic = traffic; this.inside = indoors(city); this.amount = 1; this.ride = 0;
    this.people = Array.from({ length: MAXP }, (_, id) => ({ id, on: false, doll: null, fall: new Float32Array(PARTS * 7), state: WALK, x: 0, y: 0, z: 0, yaw: 0, phase: 0, px: 0, py: 0, pz: 0, pyaw: 0, pphase: 0, v: 0, ox: 0, oz: 0, box: { x: 0, y: 0, z: 0, fx: 0, fz: 1, hw: .7, hl: .7 } }));
    this.dolls = []; this.onHit = null; this.scratch = new Float32Array(PARTS * 7); this.threats = []; this.me = { x: 0, y: 0, z: 0, fx: 0, fz: 1, hw: 1, hl: 2.4, vx: 0, vz: 0 }; this.spare = []; this.near = [];
    this.build(); this.restart(seed);
  }

  // ---------- where people can go ----------
  clear_(x, z, road = .15) { return this.city.edge(x, z) > road && !this.inside(x, z); }
  // is the straight way between two points all off the road and outside buildings?
  open(ax, az, bx, bz) { const n = Math.ceil(hyp(bx - ax, bz - az) * 10) || 1; for (let i = 0; i <= n; i++) if (!this.clear_(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; }
  build() {
    const G = this.city.graph, links = this.links = [], nodes = this.nodes = [], grid = new Map(), cell = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
    const nodeAt = (x, z, make) => {
      let best = null, bd = 2.5; for (const i of [-8, 0, 8]) for (const k of [-8, 0, 8]) for (const n of grid.get(cell(x + i, z + k)) || []) { const d = hyp(n.x - x, n.z - z); if (d < bd) { bd = d; best = n; } }
      if (!best && make) { best = { x, z, links: [] }; nodes.push(best); const c = cell(x, z); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(best); }
      return best;
    };
    const link = (pts, a, b, cross = null) => {
      const n = pts.length, l = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), s: new Float32Array(n), a, b, cross };
      pts.forEach(([x, z], i) => { l.x[i] = x; l.z[i] = z; if (i) l.s[i] = l.s[i - 1] + hyp(x - l.x[i - 1], z - l.z[i - 1]); });
      l.len = l.s[n - 1]; a.links.push(l); b.links.push(l); links.push(l); return l;
    };
    const line = (ax, az, bx, bz) => { const n = Math.max(1, Math.ceil(hyp(bx - ax, bz - az))); return Array.from({ length: n + 1 }, (_, i) => [ax + (bx - ax) * i / n, az + (bz - az) * i / n]); };
    // turning cars cut some corners, so a sidewalk bends away from where they drive
    const driven = new Map(), at = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4); for (const path of G.paths) for (let s = 0; s <= path.len; s += 1) { sample(path, s, P); const k = at(P.x, P.z); if (!driven.has(k)) driven.set(k, []); driven.get(k).push(P.x, P.z); }
    const keepOff = (x, z) => {
      let bx, bz, d = 2.4; for (const i of [-4, 0, 4]) for (const k of [-4, 0, 4]) { const L = driven.get(at(x + i, z + k)) || []; for (let n = 0; n < L.length; n += 2) { const e = hyp(x - L[n], z - L[n + 1]); if (e < d) { d = e; bx = L[n]; bz = L[n + 1]; } } }
      return bx === undefined || d < .05 ? [x, z] : [bx + (x - bx) / d * 2.4, bz + (z - bz) / d * 2.4];
    };
    const runs = [];
    for (const w of G.walks) { // every metre is checked, and the line is cut where it strays into the road or a wall
      let run = []; const cut = () => { if (run.length > 2) runs.push(run); run = []; };
      for (let i = 0; i < w.pts.length - 1; i++) for (let [x, z] of line(w.pts[i].x, w.pts[i].z, w.pts[i + 1].x, w.pts[i + 1].z).slice(i ? 1 : 0)) {
        [x, z] = keepOff(x, z); const q = run[run.length - 1];
        if (!this.clear_(x, z)) cut(); else { if (q && [.1, .2, .3, .4, .5, .6, .7, .8, .9].some(t => this.inside(x + (q[0] - x) * t, z + (q[1] - z) * t))) cut(); run.push([x, z]); }
      }
      cut();
    }
    // the painted crosswalks, plus one before every light that has none
    const crossings = [...G.crossings];
    for (const j of G.junctions) for (const a of j.approaches) { const x = a.x - a.dx * (a.cross + 1.8), z = a.z - a.dz * (a.cross + 1.8), h = a.half + 1.5; if (!crossings.some(c => hyp(c.x - x, c.z - z) < 7)) crossings.push({ x, z, ax: x + a.dz * h, az: z - a.dx * h, bx: x - a.dz * h, bz: z + a.dx * h, half: a.half, junction: j, group: a.group }); }
    // where a crosswalk meets a sidewalk partway along, the sidewalk is divided there
    const points = new Map(); for (const run of runs) run.forEach((p, i) => { const k = cell(p[0], p[1]); if (!points.has(k)) points.set(k, []); points.get(k).push(run, i); });
    const meet = (x, z) => { let best = null, at = 0, bd = 5; for (const i of [-8, 0, 8]) for (const k of [-8, 0, 8]) { const L = points.get(cell(x + i, z + k)) || []; for (let n = 0; n < L.length; n += 2) { const p = L[n][L[n + 1]], d = hyp(p[0] - x, p[1] - z); if (d < bd) { bd = d; best = L[n]; at = L[n + 1]; } } } if (best) (best.cuts ||= new Set()).add(at); return best && best[at]; };
    const ends = crossings.map(c => [c, meet(c.ax, c.az), meet(c.bx, c.bz)]);
    for (const run of runs) { let from = 0; const at = [...(run.cuts || [])].filter(i => i > 2 && i < run.length - 3).sort((a, b) => a - b); for (const to of [...at, run.length - 1]) { if (to - from < 2) continue; const part = run.slice(from, to + 1), [a, b] = [part[0], part[part.length - 1]].map(p => nodeAt(p[0], p[1], true)); link(part, a, b); from = to; } }
    for (const [c, p, q] of ends) { const a = p && nodeAt(p[0], p[1]), b = q && nodeAt(q[0], q[1]); if (a && b && a !== b) link(line(a.x, a.z, b.x, b.z), a, b, c); }
    // a line that just stops is carried on to the next one, where nothing is in between (the far side of a T)
    for (const n of nodes) { if (n.links.length !== 1) continue; let best = null, bd = 25; for (const i of [-24, -16, -8, 0, 8, 16, 24]) for (const k of [-24, -16, -8, 0, 8, 16, 24]) for (const m of grid.get(cell(n.x + i, n.z + k)) || []) { const d = hyp(m.x - n.x, m.z - n.z); if (m !== n && d < bd && !n.links.some(l => l.a === m || l.b === m) && this.open(n.x, n.z, m.x, m.z) && line(n.x, n.z, m.x, m.z).every(([x, z]) => keepOff(x, z)[0] === x)) { bd = d; best = m; } } if (best) link(line(n.x, n.z, best.x, best.z), n, best); }
    // spots every 8 m, in 40 m squares, to put new people on; and every 4 m to find the way back to
    this.spots = new Map(); for (const l of links) if (!l.cross) for (let s = 0; s <= l.len; s += 4) { sample(l, s, P); const k = Math.floor(P.x / 40) * 4096 + Math.floor(P.z / 40); if (!this.spots.has(k)) this.spots.set(k, []); this.spots.get(k).push(l, s); }
    this.posts = new Map(); const post = (x, z, r) => { const k = Math.floor(x / 4) * 4096 + Math.floor(z / 4); if (!this.posts.has(k)) this.posts.set(k, []); this.posts.get(k).push(x, z, r + .3); };
    for (const l of this.city.lamps) post(l.x, l.z, .11); for (const t of this.city.trees) post(t.x, t.z, .24 * t.s); for (const s of this.city.signals) post(s.x, s.z, .12);
  }
  // step round lamps, signal poles and tree trunks; dx, dz: the way being walked
  dodge(o, dx, dz) {
    const nx = -dz, nz = dx, i = Math.floor(o.x / 4), k = Math.floor(o.z / 4);
    for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) { const L = this.posts.get(a * 4096 + b); if (!L) continue;
      for (let j = 0; j < L.length; j += 3) { const px = L[j] - o.x, pz = L[j + 1] - o.z, R = L[j + 2], along = px * dx + pz * dz, side = px * nx + pz * nz, room = R * R - along * along; if (room <= 0 || side * side >= room) continue;
        const need = Math.sqrt(room); let shift = side - (side >= 0 ? need : -need); if (!this.clear_(o.x + nx * shift, o.z + nz * shift, 0)) shift = side + (side >= 0 ? need : -need); o.x += nx * shift; o.z += nz * shift; } }
  }
  height(x, z) { const e = this.city.edge(x, z), t = clamp(e / .3, 0, 1); return this.city.ground(x, z) + CURB * t * t * (3 - 2 * t); } // the top of the pavement

  // ---------- coming and going ----------
  restart(seed = 2) { this.dice = rng(seed); this.n = 0; this.first = true; for (const p of this.people) this.remove(p); this.traffic.extra.length = 0; }
  clear() { for (const p of this.people) if (p.on && this.traffic.inZone(p.x, p.z, 1)) this.remove(p); } // the road round a car just put down (traffic.clear made the zone)
  remove(p) { if (p.doll) this.free(p.doll); p.on = false; }
  get count() { return this.people.reduce((n, p) => n + p.on, 0); }
  spawn(player, view, near) { // one try
    const p = this.people.find(p => !p.on); if (!p) return false;
    const a = this.dice() * Math.PI * 2, r = Math.sqrt(near * near + this.dice() * (110 * 110 - near * near)), list = this.spots.get(Math.floor((player.x + Math.cos(a) * r) / 40) * 4096 + Math.floor((player.z + Math.sin(a) * r) / 40)); if (!list) return false;
    const i = Math.floor(this.dice() * list.length / 2) * 2, link = list[i]; sample(link, list[i + 1], P);
    const dx = P.x - player.x, dz = P.z - player.z, d = hyp(dx, dz); if (d < near || d > 110 || this.dice() > crowdDensity(P.x, P.z) || this.traffic.inZone(P.x, P.z, 1)) return false;
    if (near >= 40 && d < 90 && view && (P.x - view.x) * view.dx + (P.z - view.z) * view.dz > .5 * hyp(P.x - view.x, P.z - view.z)) return false;
    if (this.people.some(o => o.on && hyp(o.x - P.x, o.z - P.z) < 1.5)) return false;
    this.put(p, link, list[i + 1], this.dice() < .5 ? 1 : -1); return true;
  }
  put(p, link, s, dir) {
    const q = this.dice, pick = n => Math.floor(q() * n);
    Object.assign(p, { on: true, state: WALK, link, s, dir, walk: 1.2 + q() * .4, lat: .1 + q() * .45, latNow: 0, ox: 0, oz: 0, v: 0, timer: 0, threat: 0, alert: 0, phase: q(), next: null, phone: q() < .25,
      h: .9 + q() * .18, w: .85 + q() * q() * .55, skin: pick(6), hair: pick(6), shirt: pick(10), pants: pick(6), shoe: pick(3), sleeves: q() < .6, shorts: q() < .25, long: q() < .4 });
    this.place(p); p.latNow = p.lat; this.place(p); p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; p.pphase = p.phase; return p;
  }
  // the person's spot from their place on the line
  place(p, turn = 1) {
    const l = p.link; sample(l, p.s, P); const L = hyp(P.dx, P.dz) || 1, dx = P.dx / L * p.dir, dz = P.dz / L * p.dir;
    let lat = l.cross ? p.latNow * .8 : p.latNow; if (!l.cross && !this.clear_(P.x - dz * lat, P.z + dx * lat, .05)) lat = 0;
    const o = this.at ||= {}; o.x = P.x - dz * lat; o.z = P.z + dx * lat; if (!l.cross) { this.dodge(o, dx, dz); if (this.inside(o.x, o.z)) { o.x = P.x; o.z = P.z; } }
    p.x = o.x + p.ox; p.z = o.z + p.oz; p.y = this.height(p.x, p.z); if (turn) p.hx = dx, p.hz = dz;
  }
  face(p, x, z, rate = 6) { p.yaw += clamp(wrap(Math.atan2(x, z) - p.yaw), -rate / 60, rate / 60); }

  // At the end of a line: carry on along another. Crosswalks are taken now and then, turning back only at a dead end
  choose(p, node) {
    let total = 0; const L = node.links, weight = l => l === p.link ? 0 : l.cross ? .45 : 1; for (const l of L) total += weight(l);
    if (!total) return p.link; let r = this.dice() * total; for (const l of L) if (weight(l) && (r -= weight(l)) <= 0) return l; return L[L.length - 1];
  }
  take(p, link, node) { // step onto a new line, keeping where they are and easing over to it
    const x = p.x, z = p.z; p.link = link; p.dir = link.a === node ? 1 : -1; p.s = p.dir > 0 ? 0 : link.len; p.next = null; p.ox = p.oz = 0; this.place(p); p.ox = x - p.x; p.oz = z - p.z; p.x = x; p.z = z;
  }
  // May they step off the kerb? At a light: this street on red and the other having just turned green. And no car about to arrive
  allowed(p, c, clock) {
    let T = 6; p.hurry = 0;
    if (c.group >= 0 && c.junction.signal) { const t = (((clock + c.junction.offset - (1 - c.group) * 17) % CYCLE) + CYCLE) % CYCLE; if (t > 5) return false; T = 2.5; p.hurry = 15.5 - t; }
    const coming = (x, z, fx, fz, v) => { const dx = c.x - x, dz = c.z - z, ahead = dx * fx + dz * fz; return v > .3 && ahead > -3 && ahead < v * T + 4 && Math.abs(dx * fz - dz * fx) < c.half + 2; };
    for (const o of this.traffic.cars) if (o.on && !o.loose && coming(o.x, o.z, o.fx, o.fz, o.v)) return false;
    const m = this.me, v = hyp(m.vx, m.vz); return !(v > 1 && coming(m.x, m.z, m.vx / v, m.vz / v, v));
  }

  // ---------- cars ----------
  dangers(player) { // the driver, and any traffic car knocked off its rails
    const L = this.threats; L.length = 0; const me = this.me; me.x = player.x; me.y = player.y; me.z = player.z; me.fx = player.fx; me.fz = player.fz; me.hw = player.hw; me.hl = player.hl; me.vx = player.vx || 0; me.vz = player.vz || 0; L.push(me);
    let n = 0; for (const c of this.traffic.cars) { if (!c.on || c.state === RAILS || c.state === PRIMED || !c.body) continue; const v = c.body.body.linvel(), b = this.spare[n] ||= {}; n++; b.x = c.x; b.y = c.y - c.ride; b.z = c.z; b.fx = c.fx; b.fz = c.fz; b.hw = c.hw; b.hl = c.hl; b.vx = v.x; b.vz = v.z; L.push(b); }
  }
  // a moving car right in front: stand and let it go by
  passing(p) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    for (const o of this.traffic.cars) { if (!o.on || o.loose || o.v < .5) continue; const dx = o.x - p.x, dz = o.z - p.z; if (dx * dx + dz * dz > 20 || Math.abs(o.y - o.ride - p.y) > 2) continue; const along = dx * o.fx + dz * o.fz, side = dx * o.fz - dz * o.fx; if (dx * fx + dz * fz > 0 && Math.abs(along) < o.hl + .6 && Math.abs(side) < o.hw + .6) return true; }
    return false;
  }
  // Is a car about to run this person over? Most jump; the rest are looking at their phones
  lookOut(p) {
    for (const t of this.threats) {
      const v2 = t.vx * t.vx + t.vz * t.vz; if (v2 < 16) continue; const rx = p.x - t.x, rz = p.z - t.z, k = clamp((rx * t.vx + rz * t.vz) / v2, 0, 1.2); if (!k || hyp(rx - t.vx * k, rz - t.vz * k) > 2.5 || Math.abs(p.y - t.y) > 2.5) continue;
      if (!p.threat && (p.alert > 0 || this.dice() < .7)) { const v = Math.sqrt(v2), side = (rz * t.vx - rx * t.vz) >= 0 ? 1 : -1; p.state = FLEE; p.timer = .9; p.fx = -t.vz / v * side; p.fz = t.vx / v * side; }
      p.threat = 1.5; return;
    }
  }
  // Is a car in the same place? Under 2 m/s it is a shove and a shaken fist
  touched(p) {
    for (const t of this.threats) {
      const rx = p.x - t.x, rz = p.z - t.z; if (p.state === DOLL || rx * rx + rz * rz > 16 || p.y - t.y > 1.8 || t.y - p.y > 1.5) continue;
      const along = rx * t.fx + rz * t.fz, side = rx * t.fz - rz * t.fx, a = t.hl + R_BODY - Math.abs(along), b = t.hw + R_BODY - Math.abs(side); if (a <= 0 || b <= 0) continue;
      const v = hyp(t.vx, t.vz);
      if (v > 2 && rx * t.vx + rz * t.vz > 0) { this.struck(p, t, v); return; }
      // shoved out of the way, by the shortest side
      let mx, mz; if (a < b) { const s = Math.sign(along) || 1; mx = t.fx * s * a; mz = t.fz * s * a; } else { const s = Math.sign(side) || 1; mx = t.fz * s * b; mz = -t.fx * s * b; }
      p.x += mx; p.z += mz; p.ox += mx; p.oz += mz; if (p.state === RISE) return; if (p.state !== FIST) { p.state = FIST; p.timer = 1.6; } p.yaw = Math.atan2(-rx, -rz); return;
    }
  }
  struck(p, t, v) {
    if (this.R) return this.launch(p, t, v);
    // without physics they can only jump aside
    const side = ((p.z - t.z) * t.vx - (p.x - t.x) * t.vz) >= 0 ? 1 : -1, x = -t.vz / v * side * 1.6, z = t.vx / v * side * 1.6; p.x += x; p.z += z; p.ox += x; p.oz += z; p.state = FIST; p.timer = 1.5;
  }

  // ---------- ragdolls ----------
  // A few dolls of ten weighted capsules each, built once and switched off until someone is hit
  physics(R, world) {
    this.R = R; this.world = world; const none = { x: 0, y: 0, z: 0 };
    for (let slot = 0; slot < DOLLS; slot++) {
      const bodies = MASS.map((mass, i) => world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, AWAY.y, 0).setEnabled(false).setLinearDamping(.05).setAngularDamping(.8).setCcdEnabled(i === 0).setAdditionalSolverIterations(8)));
      const cols = bodies.map((b, i) => world.createCollider((i === 1 ? R.ColliderDesc.ball(.12) : R.ColliderDesc.capsule(.15, .08)).setMass(MASS[i]).setRestitution(.35).setFriction(.7).setCollisionGroups(GROUP.doll), b));
      const joints = PARENT.map((up, i) => { const j = world.createImpulseJoint(R.JointData.spherical(none, none), bodies[up], bodies[i + 1], true); j.setContactsEnabled(false); return j; });
      this.dolls.push({ slot, bodies, cols, joints, p: null, t: 0, calm: 0 });
    }
  }
  free(d) { for (const b of d.bodies) { b.setTranslation(AWAY, false); b.setEnabled(false); } if (d.p) d.p.doll = null; d.p = null; }
  // Off they go: a bit faster than the car, up, to one side and spinning
  launch(p, t, v) {
    let d = p.doll || this.dolls.find(d => !d.p);
    if (!d) { d = this.dolls.reduce((a, b) => b.t > a.t ? b : a); this.getUp(d.p); } // all busy: the one that has lain longest gets up
    const out = this.shape(p, p.x, p.y, p.z, p.yaw, p.phase, this.n / 60, this.scratch), S = SIZE(p), q = this.dice;
    const side = ((p.z - t.z) * t.vx - (p.x - t.x) * t.vz) >= 0 ? 1 : -1, away = q() * 3 * side, lin = { x: t.vx * 1.25 - t.vz / v * away, y: Math.min(14, 3 + .35 * v), z: t.vz * 1.25 + t.vx / v * away };
    const high = p.y - this.city.ground(p.x, p.z), lift = high < .5 ? high : 0, len = [S.torso, S.head * 2, S.uarm, S.uarm, S.farm, S.farm, S.thigh, S.thigh, S.shin, S.shin], rad = [.15 * p.w, S.head, .055 * p.w, .055 * p.w, .046 * p.w, .046 * p.w, .085 * p.w, .085 * p.w, .065 * p.w, .065 * p.w];
    for (let i = 0; i < PARTS; i++) {
      const b = d.bodies[i], o = i * 7, col = d.cols[i];
      col.setRadius(rad[i]); if (i !== 1) col.setHalfHeight(Math.max(.01, len[i] / 2 - rad[i] * (i ? .6 : 1))); col.setCollisionGroups(NOCAR); // for a moment the car goes through them, so they are not caught inside it
      b.setEnabled(true); b.setTranslation({ x: out[o], y: out[o + 1] - lift + .03, z: out[o + 2] }, true); b.setRotation({ x: out[o + 3], y: out[o + 4], z: out[o + 5], w: out[o + 6] }, true); b.setLinvel(lin, true);
      b.setAngvel(i ? { x: (q() - .5) * 8, y: (q() - .5) * 8, z: (q() - .5) * 8 } : { x: (q() - .5) * 20, y: (q() - .5) * 12, z: (q() - .5) * 20 }, true);
    }
    d.joints.forEach((j, k) => { const c = k + 1, o = c * 7, up = PARENT[k] * 7, at = turn(out, o, 0, (c === 1 ? -.75 : .5) * len[c], 0); j.setAnchor1(turn(out, up, at.x + out[o] - out[up], at.y + out[o + 1] - out[up + 1], at.z + out[o + 2] - out[up + 2], true)); j.setAnchor2({ x: 0, y: (c === 1 ? -.75 : .5) * len[c], z: 0 }); });
    d.p = p; p.doll = d; d.t = 0; d.calm = 0; p.state = DOLL; p.v = 0; p.threat = 0; this.onHit?.(Math.min(1, v / 20), p);
  }
  tumble(p, player, dt) {
    const d = p.doll, torso = d.bodies[0], t = torso.translation(), v = torso.linvel(), g = this.city.ground(t.x, t.z);
    const was = d.t; d.t += dt; if (was < .15 && d.t >= .15) for (const c of d.cols) c.setCollisionGroups(GROUP.doll);
    p.x = t.x; p.y = t.y - 1; p.z = t.z;
    if (t.y < g - 3 || hyp(t.x - player.x, t.z - player.z) > 150 || ((g < -.3 || this.city.mask(t.x, t.z) & 8) && t.y < g + .3)) return this.remove(p); // off the map, far behind or in the river
    d.calm = hyp(v.x, v.y, v.z) < .3 ? d.calm + dt : 0; if (d.calm > 1.5 || d.t > 6) this.getUp(p);
  }
  // Back on their feet: blend from how they lie to standing, dust off, then walk to the nearest sidewalk
  getUp(p) {
    const d = p.doll, t = d.bodies[0].translation(), q = d.bodies[0].rotation(), g = this.city.ground(t.x, t.z);
    this.shape(p, 0, 0, 0, 0, 0, 0, p.fall);
    p.x = t.x; p.z = t.z; p.y = this.height(t.x, t.z); p.yaw = Math.atan2(2 * (q.x * q.y - q.w * q.z), 2 * (q.y * q.z + q.w * q.x)); // facing the way their head lay
    const high = t.y - g > 3 || this.inside(p.x, p.z); this.free(d);
    if (high || !this.wayBack(p)) return this.remove(p); // up on a roof, or nowhere to go
    p.state = RISE; p.rise = 0; p.v = 0;
  }
  wayBack(p) {
    let best = null, at = 0, bd = 1e9; const i = Math.floor(p.x / 40), k = Math.floor(p.z / 40);
    for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) { const L = this.spots.get(a * 4096 + b) || []; for (let n = 0; n < L.length; n += 2) { sample(L[n], L[n + 1], P); const e = hyp(P.x - p.x, P.z - p.z); if (e >= bd) continue; let clear = true; for (let s = 1; s < e && clear; s++) clear = !this.inside(p.x + (P.x - p.x) * s / e, p.z + (P.z - p.z) * s / e); if (clear) { bd = e; best = L[n]; at = L[n + 1]; } } }
    if (!best) return false;
    const x = p.x, z = p.z; p.link = best; p.s = at; p.next = null; p.ox = p.oz = 0; this.place(p); p.ox = x - p.x; p.oz = z - p.z; p.x = x; p.z = z; p.y = this.height(x, z); return true;
  }
  // the ten parts of a person as they are now: walking, flung about, or getting up
  shape(p, x, y, z, yaw, phase, t, out) {
    if (p.doll) {
      for (let i = 0; i < PARTS; i++) { const b = p.doll.bodies[i], a = b.translation(), q = b.rotation(), o = i * 7, g = this.city.ground(a.x, a.z); out[o] = a.x; out[o + 1] = a.y + (a.y < g + 1 ? this.height(a.x, a.z) - g : 0); out[o + 2] = a.z; out[o + 3] = q.x; out[o + 4] = q.y; out[o + 5] = q.z; out[o + 6] = q.w; } // the pavement is only drawn: physics has the ground a kerb lower
      return out;
    }
    pose(p, x, y, z, yaw, phase, t, out);
    if (p.state === RISE && p.rise < .8) { const k = p.rise / .8, e = k * k * (3 - 2 * k), F = p.fall;
      for (let o = 0; o < PARTS * 7; o += 7) { for (let j = 0; j < 3; j++) out[o + j] = F[o + j] + (out[o + j] - F[o + j]) * e; const s = F[o + 3] * out[o + 3] + F[o + 4] * out[o + 4] + F[o + 5] * out[o + 5] + F[o + 6] * out[o + 6] < 0 ? -1 : 1; let l = 0; for (let j = 3; j < 7; j++) { out[o + j] = F[o + j] * (1 - e) * s + out[o + j] * e; l += out[o + j] ** 2; } l = Math.sqrt(l) || 1; for (let j = 3; j < 7; j++) out[o + j] /= l; } }
    return out;
  }

  // ---------- one 60 Hz step ----------
  walkOn(p, speed, dt) {
    const off = hyp(p.ox, p.oz); if (off > .001) { const k = Math.max(0, off - speed * dt * (off > .8 ? 1 : .35)) / off; p.ox *= k; p.oz *= k; }
    if (off > .8) { const x = p.x, z = p.z; this.place(p); p.v = speed; this.face(p, p.x - x, p.z - z); return; } // on the way back to the line
    p.s += p.dir * speed * dt; p.v = speed;
    if (p.s <= 0 || p.s >= p.link.len) {
      p.s = clamp(p.s, 0, p.link.len); const node = p.dir > 0 ? p.link.b : p.link.a, next = p.next || this.choose(p, node);
      if (next.cross) { p.next = next; p.state = WAIT; p.timer = 0; p.v = 0; this.place(p); return; }
      if (next === p.link) { p.dir = -p.dir; p.next = null; } else this.take(p, next, node);
      if (this.dice() < .12) { p.state = IDLE; p.timer = 3 + this.dice() * 9; }
    } else this.place(p);
    this.face(p, p.hx, p.hz);
  }
  update(p, clock, dt) {
    if (p.state === FLEE) {
      const x = p.fx * 5 * dt, z = p.fz * 5 * dt; if (!this.inside(p.x + x * 6, p.z + z * 6)) { p.x += x; p.z += z; p.ox += x; p.oz += z; p.v = 5; } else p.v = 0;
      p.y = this.height(p.x, p.z); this.face(p, p.fx, p.fz, 20); if ((p.timer -= dt) <= 0) { p.state = p.link.cross ? CROSS : WALK; p.hurry = 0; }
    } else if (p.state === FIST) { p.v = 0; p.y = this.height(p.x, p.z); if ((p.timer -= dt) <= 0) p.state = p.link.cross ? CROSS : WALK; }
    else if (p.state === IDLE) { p.v = 0; if ((p.timer -= dt) <= 0) p.state = WALK; }
    else if (p.state === WAIT) {
      p.v = 0; p.timer += dt; const node = p.dir > 0 ? p.link.b : p.link.a, c = p.next.cross; this.face(p, (p.next.a === node ? p.next.b : p.next.a).x - p.x, (p.next.a === node ? p.next.b : p.next.a).z - p.z);
      if ((this.n + p.id) % 15 === 0 && this.allowed(p, c, clock)) { this.take(p, p.next, node); p.state = CROSS; }
      else if (p.timer > 45) { p.next = null; p.state = WALK; p.dir = -p.dir; }
    } else { // walking a sidewalk or a crosswalk
      const speed = p.link.cross ? (p.hurry ? Math.max(p.walk * 1.15, p.link.len / Math.max(5, p.hurry)) : p.walk * 1.15) : p.walk;
      this.walkOn(p, speed, dt); if (p.state === WALK || p.state === CROSS) p.state = p.link.cross ? CROSS : WALK;
    }
  }
  // player: { x, y (road), z, fx, fz, hw, hl, vx, vz }; view: where the camera is and looks; horn: held down
  tick(clock, player, view, horn = false) {
    const dt = 1 / 60; this.n++; this.dangers(player);
    const want = Math.round(this.amount * MAXP * crowdDensity(player.x, player.z));
    if (this.first) { this.first = false; for (let i = 0; i < 6000 && this.count < want; i++) this.spawn(player, view, 8); }
    else if (this.count < want) for (let i = 0; i < 4 && !this.spawn(player, view, 40); i++);
    const extra = this.traffic.extra; extra.length = 0; let count = this.count;
    for (const p of this.people) {
      if (!p.on) continue; p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; p.pphase = p.phase;
      const d = hyp(p.x - player.x, p.z - player.z); if (d > 130 || (count > want && d > 70)) { this.remove(p); count--; continue; }
      if (horn && d < 20) p.alert = 4;
      p.alert = Math.max(0, p.alert - dt); p.threat = Math.max(0, p.threat - dt);
      if (p.state === DOLL) this.tumble(p, player, dt);
      else {
        if (p.state === RISE) { p.v = 0; p.rise += dt; if (p.rise >= 2) p.state = p.link.cross ? CROSS : WALK; }
        else { if (p.state !== FLEE) this.lookOut(p); if (p.state !== FLEE && this.passing(p)) p.v = 0; else this.update(p, clock, dt); }
        if (p.on) this.touched(p);
      }
      p.phase += p.v * dt / (p.state === FLEE ? 2.2 : 1.25 * p.h);
      if (p.on && this.city.edge(p.x, p.z) < 2.5) { const b = p.box; b.x = p.x; b.y = p.state === DOLL ? this.city.ground(p.x, p.z) : p.y; b.z = p.z; extra.push(b); } // in or near the road (turning cars cut the corners): traffic stops for them
    }
  }
}

const MASS = [34, 6, 3, 3, 2, 2, 8, 8, 5, 5], PARENT = [0, 0, 0, 2, 3, 0, 0, 6, 7], NOCAR = GROUP.doll & ~(GROUP.car >>> 16); // PARENT: what parts 1 to 9 hang from
// (x, y, z) turned by part o's quaternion in out, or turned back
function turn(out, o, x, y, z, back = false) {
  const s = back ? -1 : 1, qx = out[o + 3] * s, qy = out[o + 4] * s, qz = out[o + 5] * s, w = out[o + 6], ux = 2 * (qy * z - qz * y), uy = 2 * (qz * x - qx * z), uz = 2 * (qx * y - qy * x);
  return { x: x + w * ux + qy * uz - qz * uy, y: y + w * uy + qz * ux - qx * uz, z: z + w * uz + qx * uy - qy * ux };
}

// ---------- the body's shape at one moment ----------
// out: for each of the 10 parts its middle and turn (x, y, z, qx, qy, qz, qw), in the world. Used to draw people and to set up ragdolls
export const SIZE = p => ({ thigh: .43 * p.h, shin: .43 * p.h, uarm: .29 * p.h, farm: .27 * p.h, torso: .58 * p.h, head: .12 * p.h, hip: .095 * p.w, shoulder: .2 * p.w + .03 });
const Y = {};
// one part: hanging from (x, y, z) in the person's own space (up: standing on it), swung back by a and out by b. Its far end is left in END
const END = [0, 0, 0];
function seg(i, x, y, z, a, b, len, up = false) {
  const ca = Math.cos(a), sa = Math.sin(a), sb = Math.sin(b), cb = Math.cos(b), s = up ? -1 : 1, dx = sb * s, dy = -cb * ca * s, dz = -cb * sa * s;
  END[0] = x + dx * len; END[1] = y + dy * len; END[2] = z + dz * len;
  const mx = x + dx * len / 2, my = y + dy * len / 2, mz = z + dz * len / 2, o = i * 7, out = Y.out;
  out[o] = Y.x + mx * Y.cos + mz * Y.sin; out[o + 1] = Y.y + my; out[o + 2] = Y.z - mx * Y.sin + mz * Y.cos;
  const xa = Math.sin(a / 2), wa = Math.cos(a / 2), zb = Math.sin(b / 2), wb = Math.cos(b / 2), qx = xa * wb, qy = -xa * zb, qz = wa * zb, qw = wa * wb, c = Y.c, n = Y.s; // yaw, then swing, then spread
  out[o + 3] = c * qx + n * qz; out[o + 4] = c * qy + n * qw; out[o + 5] = c * qz - n * qx; out[o + 6] = c * qw - n * qy;
}
export function pose(p, x, y, z, yaw, phase, t, out) {
  const S = SIZE(p), L = S.thigh, ankle = .06 * p.h, run = p.state === FLEE, moving = p.v > .2, C = (run ? 2.2 : 1.25 * p.h);
  Y.c = Math.cos(yaw / 2); Y.s = Math.sin(yaw / 2); Y.cos = Math.cos(yaw); Y.sin = Math.sin(yaw); Y.x = x; Y.y = y; Y.z = z; Y.out = out;
  // feet: half the cycle planted and sliding back exactly as fast as the body goes forward, half swinging through
  const foot = k => { const u = ((phase + k * .5) % 1 + 1) % 1; if (!moving) return [0, 0]; if (u < .5) return [C / 4 - C * u, 0]; const w = (u - .5) * 2; return [-C / 4 + C / 2 * w * w * (3 - 2 * w), Math.sin(w * Math.PI) * (run ? .3 : .1)]; };
  const feet = [foot(0), foot(1)]; let hip = ankle + L * 1.99; for (const [fz, up] of feet) if (!up) hip = Math.min(hip, ankle + Math.sqrt(Math.max(.1, (L * 1.99) ** 2 - fz * fz)));
  const breathe = moving ? 0 : Math.sin(t * 1.7 + p.id) * .006, dust = p.state === RISE, fist = p.state === FIST, phone = p.phone && p.state === IDLE;
  const lean = run ? .28 : dust ? .3 : moving ? .05 : 0;
  seg(0, 0, hip, 0, lean, 0, S.torso, true); const sy = hip + (END[1] - hip) * .93 + breathe, sz = END[2] * .93;
  seg(1, 0, END[1] + .07 * p.h, END[2], (phone ? .45 : lean * .5), 0, S.head * 2, true);
  for (let k = 0; k < 2; k++) {
    const side = k ? -1 : 1, swing = Math.cos((phase + k * .5) * Math.PI * 2);
    let a = moving ? swing * (run ? .7 : .45) : 0, b = side * .1, bend = moving ? .25 + Math.max(0, -a) * .5 : .12;
    if (run) { a = -2.5 + swing * .7; b = side * (.45 + .3 * Math.sin(t * 17 + k * 2)); bend = .5; } // arms up and flapping
    else if (dust) { a = -.55 + .3 * Math.sin(t * 15 + k * Math.PI); bend = .7; b = side * .05; }
    else if (fist && k) { a = -2.3; b = -.2; bend = .9 + .45 * Math.sin(t * 19); }
    else if (phone && k) { a = -.3; bend = 1.6; b = .15; }
    seg(2 + k, side * S.shoulder, sy, sz, a, b, S.uarm); seg(4 + k, END[0], END[1], END[2], a - bend, b * .4, S.farm);
    const [fz, up] = feet[k], fy = ankle + up, d = Math.min(Math.hypot(fz, hip - fy), L * 1.999), base = Math.atan2(fz, hip - fy), knee = Math.acos(d / (2 * L)); // two bones reaching from the hip to the foot
    seg(6 + k, side * S.hip, hip, 0, -(base + knee), 0, L); seg(8 + k, END[0], END[1], END[2], -(base - knee), 0, L);
  }
  return out;
}
