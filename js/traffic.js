// Ambient traffic. Cars run on rails along the paths from roads.js until the driver is about to hit one, which then gets
// a real body with a parked car's weight. No graphics here.
// One mechanism does following, stopping and waiting: each car looks along its own path for the first thing in the way.
import { rng, GROUP } from './course.js';
import { PARKED } from './city.js';
import { light, sample } from './roads.js';

export const MAX = 48;
const BODIES = 12;
export const AWAY = { x: 0, y: -500, z: 0 }; // switched-off bodies wait here, because in Rapier they still collide where they were left
// What a car is doing: on its rails, about to be hit, knocked loose, left as a wreck, or easing back into its lane
export const RAILS = 0, PRIMED = 1, LOOSE = 2, WRECK = 3, EASING = 4;
const SPEED = [4, 6, 8, 9, 11, 13, 15, 18, 22]; // m/s by street rank, as route.js has it
const GAY = [-90, -531, 246, 173];
export function density(x, z) { // 1 along downtown Gay Street, falling to .15 far from it
  const [ax, az, bx, bz] = GAY, dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), m = Math.hypot(x - ax - dx * t, z - az - dz * t);
  return .15 + .85 * Math.exp(-((m / 260) ** 2));
}
// Do two boxes on the ground overlap? { x, z, fx, fz (heading), hw, hl }, a grown by m
export function overlap(a, b, m = 0) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [x, z] of [[a.fx, a.fz], [a.fz, -a.fx], [b.fx, b.fz], [b.fz, -b.fx]]) { const r = (q, g) => (q.hl + g) * Math.abs(x * q.fx + z * q.fz) + (q.hw + g) * Math.abs(x * q.fz - z * q.fx); if (Math.abs(dx * x + dz * z) > r(a, m) + r(b, 0)) return false; }
  return true;
}
const P = {}, buf = new Float32Array(64 * 4);

export class Traffic {
  constructor(city, seed = 1) {
    this.city = city; this.roads = city.graph; this.paths = this.roads.paths; this.held = new Uint8Array(this.paths.length); this.amount = 1;
    this.cars = Array.from({ length: MAX }, (_, id) => ({ id, on: false, box: true, route: [], claims: [], state: 0, loose: false, body: null, q: { x: 0, y: 0, z: 0, w: 1 }, pq: { x: 0, y: 0, z: 0, w: 1 }, dent: { x: 0, y: 0, z: 0, depth: 0 }, dv: 0, x: 0, y: 0, z: 0, fx: 0, fz: 1, yaw: 0, pitch: 0, px: 0, py: 0, pz: 0, pyaw: 0, ppitch: 0, v: 0, hw: .9, hl: 2.4 }));
    this.extra = []; // other things standing in the road, as boxes { x, y, z, fx, fz, hw, hl }: people put themselves here
    this.moved = []; this.player = null; this.pool = []; this.crash = true;
    // every lane, marked every 8 m, in 40 m squares, so a new car can be put near the driver
    this.spots = new Map(); for (const l of this.roads.lanes) for (let s = 0; s < l.len; s += 8) { sample(l, s, P); const k = Math.floor(P.x / 40) * 4096 + Math.floor(P.z / 40); if (!this.spots.has(k)) this.spots.set(k, []); this.spots.get(k).push(l, s); }
    // how fast each path can be taken: by its street, and slower round a bend
    for (const p of this.paths) { let bend = 0; for (let s = 0; s + 6 < p.len; s += 3) { sample(p, s, P); const ax = P.dx, az = P.dz; sample(p, s + 6, P); bend = Math.max(bend, Math.acos(Math.min(1, (ax * P.dx + az * P.dz) / (Math.hypot(ax, az) * Math.hypot(P.dx, P.dz) || 1))) / 6); } if (p.turn) bend = Math.max(bend, Math.abs(p.angle) / Math.max(4, p.len)); p.limit = Math.min(SPEED[p.rank], bend > .001 ? Math.max(3, Math.sqrt(2.5 / bend)) : 99); }
    this.restart(seed);
  }
  restart(seed = 1) { this.dice = rng(seed); this.n = 0; this.first = true; this.zone = null; for (const c of this.cars) this.remove(c); this.moved.length = 0; }
  // Empties the road around a car that was just put down, and keeps it empty for 4 seconds
  clear(x, z, yaw) {
    this.zone = { x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), until: this.n + 240 };
    for (const c of this.cars) if (c.on && (this.inZone(c.x, c.z, c.v * c.v / 8 + c.hl + 3))) this.remove(c);
  }
  inZone(x, z, m = 0) { const Z = this.zone; if (!Z || this.n > Z.until) return false; const dx = x - Z.x, dz = z - Z.z, a = dx * Z.fx + dz * Z.fz; return Math.hypot(dx, dz) < 25 + m || (a > 0 && a < 80 + m && Math.abs(dx * Z.fz - dz * Z.fx) < 6 + Math.min(m, 3)); }
  remove(c) { if (c.on) this.release(c); this.drop(c); c.on = false; c.claims.length = 0; c.route.length = 0; }
  release(c) { for (const q of c.claims) this.held[q.turn.id]--; c.claims.length = 0; c.turn = null; }

  // Bodies for the cars near the driver: they follow their car until it is hit
  physics(R, world) {
    this.R = R; this.world = world;
    for (let i = 0; i < BODIES; i++) { const body = world.createRigidBody(R.RigidBodyDesc.kinematicVelocityBased().setTranslation(0, AWAY.y, 0).setEnabled(false).setLinearDamping(.05).setAngularDamping(.6));
      const col = world.createCollider(R.ColliderDesc.roundCuboid(.8, .5, 2, .1).setFriction(.25).setFrictionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(GROUP.prop).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(1e9), body); this.pool.push({ body, col, car: null }); }
  }
  take(c, slot) { // give this car a body, where it is now
    const S = PARKED[c.type], { body, col } = slot; if (slot.car) slot.car.body = null; slot.car = c; c.body = slot;
    col.setHalfExtents({ x: S.w / 2 - .1, y: c.ride - .1, z: S.l / 2 - .1 }); col.setMass(S.mass);
    body.setBodyType(this.R.RigidBodyType.KinematicVelocityBased, true); body.setTranslation(c, true); body.setRotation(this.turned(c.yaw, c.pitch, c.q), true); body.setLinvel({ x: 0, y: 0, z: 0 }, false); body.setAngvel({ x: 0, y: 0, z: 0 }, false); body.setEnabled(true);
  }
  drop(c) { const b = c.body; if (!b) return; b.body.setTranslation(AWAY, false); b.body.setEnabled(false); b.car = null; c.body = null; }
  turned(yaw, pitch, q) { const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2); q.x = cy * sp; q.y = sy * cp; q.z = -sy * sp; q.w = cy * cp; return q; }
  share(player) { // hand the bodies to the nearest cars within 45 m; loose ones keep theirs
    for (const c of this.cars) {
      if (!c.on) continue; const d = Math.hypot(c.x - player.x, c.z - player.z);
      if (c.body) { if (c.state === RAILS && d > 50) this.drop(c); continue; }
      if (d > 45) continue; let best = null, far = d;
      for (const s of this.pool) { if (!s.car) { best = s; break; } const e = Math.hypot(s.car.x - player.x, s.car.z - player.z); if (s.car.state === RAILS && e > far + 3) { far = e; best = s; } }
      if (best) this.take(c, best);
    }
  }
  // Is the driver about to touch this car? Then it must be a real body before he does.
  threatened(c, me) {
    const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz) || 1; if (Math.abs(c.y - c.ride - me.y) > 3 || d > 16) return false;
    const closing = Math.max(0, (dx * ((me.vx || 0) - c.fx * c.v) + dz * ((me.vz || 0) - c.fz * c.v)) / d), mine = Math.hypot(me.vx || 0, me.vz || 0);
    return mine > .5 && closing > .5 ? overlap(me, c, Math.max(1.5, .15 * closing)) : overlap(me, c, .25); // standing still, he is only an obstacle
  }
  prime(c) { // dynamic, but still driven along until something actually hits it
    const b = c.body.body; c.state = PRIMED; c.since = this.n; b.setBodyType(this.R.RigidBodyType.Dynamic, true); b.setLinvel({ x: c.fx * c.v, y: 0, z: c.fz * c.v }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  struck(c, me) { // did anything push it since the last tick?
    const v = c.body.body.linvel(); if (Math.hypot(v.x - c.fx * c.v, v.z - c.fz * c.v) > .4) return true;
    let touch = false; for (const k of me.colliders || []) this.world.contactPair(k, c.body.col, m => { if (m.numContacts() && m.contactDist(0) < .02) touch = true; }); return touch;
  }
  knock(c) { c.state = LOOSE; c.loose = true; c.calm = 0; this.release(c); c.why = ''; c.blocker = null; c.wait = 0; c.queued = false; c.braking = false; }

  // A car that is no longer on its rails: follow its body, then drive back or give up
  tumble(c, player, view) {
    const b = c.body.body, t = b.translation(), q = b.rotation(), dt = 1 / 60; Object.assign(c.pq, c.q);
    if (c.state === EASING) { // back into the lane over a second and a half
      c.ease = Math.min(1, c.ease + dt / 1.5); const k = c.ease * c.ease * (3 - 2 * c.ease), F = c.back; this.place(c); const tx = c.x, ty = c.y, tz = c.z, yaw = c.yaw, x = F.x + (tx - F.x) * k, y = F.y + (ty - F.y) * k, z = F.z + (tz - F.z) * k, a = F.yaw + Math.atan2(Math.sin(yaw - F.yaw), Math.cos(yaw - F.yaw)) * k;
      c.x = x; c.y = y; c.z = z; c.yaw = a; c.fx = Math.sin(a); c.fz = Math.cos(a); Object.assign(c.q, this.turned(a, c.pitch, c.q)); b.setLinvel({ x: (x - t.x) / dt, y: (y - t.y) / dt, z: (z - t.z) / dt }, true); b.setRotation(c.q, true);
      if (c.ease === 1) { c.state = RAILS; c.loose = false; c.pyaw = c.yaw; c.ppitch = c.pitch; this.fill(c); this.decide(c, this.clock); }
      return;
    }
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(fx, fz) || 1, v = b.linvel(), speed = Math.hypot(v.x, v.z);
    c.x = t.x; c.y = t.y; c.z = t.z; c.fx = fx / l; c.fz = fz / l; c.yaw = Math.atan2(fx, fz); c.pitch = 0; c.v = speed; Object.assign(c.q, q);
    if (c.state === WRECK) {
      if (speed > 1) { c.state = LOOSE; c.calm = 0; } else if (this.n - c.since > 1800 && this.unseen(c, player, view)) this.remove(c);
      return;
    }
    c.calm = speed < .5 ? c.calm + dt : 0; if (c.calm < 4 && c.y > -20) return;
    // is its lane close, and clear?
    let best = null, bd = 4, at = 0;
    for (const p of [c.path, c.route[0]]) if (p) for (let s = 0; s <= p.len; s += 1) { sample(p, s, P); const d = Math.hypot(P.x - t.x, P.z - t.z); if (d < bd && Math.abs(P.y + c.ride - t.y) < 1.5) { bd = d; best = p; at = s; } }
    if (best && 1 - 2 * (q.x * q.x + q.z * q.z) > .9) { sample(best, at, P); const l = Math.hypot(P.dx, P.dz) || 1, spot = { x: P.x, z: P.z, fx: P.dx / l, fz: P.dz / l, hw: c.hw, hl: c.hl };
      if (overlap(spot, player, 1) || this.cars.some(o => o.on && o !== c && Math.abs(o.y - c.y) < 2 && overlap(spot, o, .3))) { c.calm = 2; return; } // wait for a gap
      if (best !== c.path) c.path = c.route.shift(); c.s = at; c.v = 0; c.state = EASING; c.ease = 0; c.back = { x: t.x, y: t.y, z: t.z, yaw: c.yaw }; b.setBodyType(this.R.RigidBodyType.KinematicVelocityBased, true); return; }
    c.state = WRECK; c.since = this.n;
  }
  unseen(c, player, view) { const d = Math.hypot(c.x - player.x, c.z - player.z); return d > 150 || (d > 40 && (!view || (c.x - view.x) * view.dx + (c.z - view.z) * view.dz < 0)); }

  // Damage: main.js hands over each contact force. The speed change over one picture decides the dent.
  hit(e, dt) {
    const a = e.collider1(), b = e.collider2();
    for (const s of this.pool) { if (!s.car || (s.col.handle !== a && s.col.handle !== b)) continue; const c = s.car; c.dv += e.totalForceMagnitude() * dt / PARKED[c.type].mass;
      const other = this.world.getCollider(s.col.handle === a ? b : a); this.world.contactPair(s.col, other, m => { if (m.numSolverContacts()) c.point = m.solverContactPoint(0); }); c.from = other; } // events are read once a picture, and by then the two may have bounced apart
  }
  dents() {
    for (const c of this.cars) {
      if (!c.on || !c.dv) continue; const dv = c.dv, p = c.point || c.from.translation(); c.dv = 0; c.point = null; const depth = Math.min(.28, (dv - 1.5) * .022); if (!this.crash || depth <= c.dent.depth) continue;
      const q = c.body.body.rotation(), t = c.body.body.translation(), rx = p.x - t.x, ry = p.y - t.y, rz = p.z - t.z, qx = -q.x, qy = -q.y, qz = -q.z, ux = 2 * (qy * rz - qz * ry), uy = 2 * (qz * rx - qx * rz), uz = 2 * (qx * ry - qy * rx); // into the car's own space
      const on = (v, h) => Math.max(-h, Math.min(h, v)); // on the car's own box, even when the point is the other thing's middle
      Object.assign(c.dent, { x: on(rx + q.w * ux + qy * uz - qz * uy, c.hw), y: on(ry + q.w * uy + qz * ux - qx * uz, c.ride), z: on(rz + q.w * uz + qx * uy - qy * ux, c.hl), depth });
    }
  }
  get count() { return this.cars.reduce((n, c) => n + c.on, 0); }

  fill(c) { // keep enough of the way ahead chosen
    let left = c.path.len - c.s, p = c.path; for (const q of c.route) { left += q.len; p = q; }
    while (left < 130 && c.route.length < 24) { let r = this.dice() * p.w.reduce((a, b) => a + b, 0), i = 0; while (i < p.next.length - 1 && (r -= p.w[i]) > 0) i++; p = this.paths[p.next[i]]; c.route.push(p); left += p.len; }
  }
  spawn(player, view, near, clock) { // one try at putting a car on the road
    const c = this.cars.find(c => !c.on); if (!c) return false;
    const a = this.dice() * Math.PI * 2, r = Math.sqrt(near * near + this.dice() * (230 * 230 - near * near)), list = this.spots.get(Math.floor((player.x + Math.cos(a) * r) / 40) * 4096 + Math.floor((player.z + Math.sin(a) * r) / 40)); if (!list) return false;
    const i = Math.floor(this.dice() * list.length / 2) * 2, lane = list[i], s = Math.min(lane.len, list[i + 1] + this.dice() * 8); sample(lane, s, P);
    const dx = P.x - player.x, dz = P.z - player.z, d = Math.hypot(dx, dz); if (d < near || d > 230 || this.dice() > density(P.x, P.z) || this.inZone(P.x, P.z, 4)) return false;
    if (near > 100 && d < 180 && view && (P.x - view.x) * view.dx + (P.z - view.z) * view.dz > .5 * Math.hypot(P.x - view.x, P.z - view.z)) return false;
    if (this.cars.some(o => o.on && Math.hypot(o.x - P.x, o.z - P.z) < 12)) return false;
    const types = lane.half > 5 ? 4 : 2; this.put(c, lane, s, this.dice() < .8 ? Math.floor(this.dice() * 2) : Math.floor(this.dice() * types), clock); return true;
  }
  put(c, lane, s, type, clock, speed = null) {
    const S = PARKED[type]; Object.assign(c, { on: true, type, tint: this.dice(), state: RAILS, loose: false, dv: 0, eager: .85 + this.dice() * .25, path: lane, s, v: 0, odo: 0, wait: 0, queued: false, braking: false, ignore: 0, honk: 0, honked: false, why: '', blocker: null, turn: null, toLine: 1e9, gap: 0, cap: 0, hw: S.w / 2, hl: S.l / 2, ride: S.h * .42 }); c.dent.depth = 0;
    this.fill(c); this.place(c); c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.ppitch = c.pitch;
    this.turned(c.yaw, c.pitch, c.q); Object.assign(c.pq, c.q); this.decide(c, clock); c.v = speed ?? Math.min(c.cap * .7, Math.sqrt(6 * Math.max(0, c.gap))); return c;
  }
  place(c) { sample(c.path, c.s, P); c.x = P.x; c.y = P.y + c.ride; c.z = P.z; const l = Math.hypot(P.dx, P.dz) || 1; c.fx = P.dx / l; c.fz = P.dz / l; c.yaw = Math.atan2(P.dx, P.dz); c.pitch = -Math.atan2(P.dy, l); }

  // May this car go into this turn now? d: metres from its front to the line
  grant(c, T, d, clock) {
    const L = T.from, j = T.junction;
    if (j.signal && L.group >= 0) { const now = light(j, L.group, clock); if (now === 0 || (now === 1 && (d >= c.v * c.v / 8 || c.v < 2))) return 'red'; }
    for (const i of T.conflicts) if (this.held[i] && !c.claims.some(q => q.turn.id === i)) return 'taken';
    // never stop in the middle of a junction: there must be room on the far side
    const to = this.paths[T.next[0]]; let rear = to.len, ahead = 0, others = false; c.behind = null;
    for (const o of this.cars) { if (!o.on || o === c) continue; if (o.path === to) { if (o.s - o.hl < rear) { rear = o.s - o.hl; c.behind = o; } others = true; } else for (const q of o.claims) if (q.turn.next[0] === to.id && o.path !== to) { ahead += o.hl * 2 + 2; others = true; } }
    if (others && rear - ahead < c.hl * 2 + 1.5) return 'full';
    // left turns, and smaller streets without lights, let a car that is nearly there go first
    const rank = (t, side) => t.rank * 2 + (side !== -1); for (const o of this.cars) { const U = o.turn; if (!o.on || o === c || !U || o.v < 1 || o.toLine > o.v * 4 || rank(U, U.side) <= rank(T, T.side) || !T.conflicts.includes(U.id)) continue; if (j.signal && U.from.group >= 0 && !light(j, U.from.group, clock)) continue; return 'yield'; }
    return '';
  }

  // Looks along the way ahead: how far this car may still go (gap) and how fast (cap)
  decide(c, clock) {
    const stop = c.v * c.v / 6, look = 6 + c.v * 1.5 + stop;
    let gap = 1e9, cap = c.path.limit * c.eager, why = '', blocker = null;
    // things in the way: points every 2 m along the path, tested against each thing's box
    let n = 0, p = c.path, d = -c.s, k = -1;
    for (let a = .5; a < c.hl + look && n < 64; a += 2) { while (a - d > p.len && k + 1 < c.route.length) { d += p.len; p = c.route[++k]; } sample(p, a - d, P); buf[n * 4] = P.x; buf[n * 4 + 1] = P.y; buf[n * 4 + 2] = P.z; buf[n * 4 + 3] = a; n++; }
    const R = c.hl + look + 8, scan = (b, y, kind) => {
      const ex = b.x - c.x, ez = b.z - c.z; if (ex * ex + ez * ez > (R + b.hl) ** 2 || ex * c.fx + ez * c.fz < -1) return;
      for (let i = 0; i < n; i++) { const a = buf[i * 4 + 3]; if (a - c.hl - 1.7 >= gap) return; const dx = buf[i * 4] - b.x, dz = buf[i * 4 + 2] - b.z; if (Math.abs(dx * b.fx + dz * b.fz) > b.hl + .3 || Math.abs(dx * b.fz - dz * b.fx) > b.hw + c.hw + .2 || Math.abs(buf[i * 4 + 1] - y) > 2.5) continue; gap = a - c.hl - 1.7; why = kind; blocker = b; return; }
    };
    const ignoring = this.n < c.ignore;
    for (const o of this.cars) if (o.on && o !== c && !ignoring && (o.loose || o.fx * c.fx + o.fz * c.fz > -.5)) scan(o, o.y - o.ride, 'car');
    for (const b of this.moved) scan(b, b.y, 'wreck');
    for (const b of this.extra) scan(b, b.y, 'person');
    if (this.player) scan(this.player, this.player.y, 'player');
    if (this.zone && this.n <= this.zone.until) for (let i = 0; i < n; i++) { const a = buf[i * 4 + 3]; if (a - c.hl - 1 < gap && this.inZone(buf[i * 4], buf[i * 4 + 2])) { gap = a - c.hl - 2.5; why = 'zone'; break; } }
    // then lights and junctions, and slower bends ahead
    p = c.path; d = -c.s; c.turn = null; c.toLine = 1e9;
    for (let k = -1; k < c.route.length; k++, d += p.len, p = c.route[k]) {
      if (k >= 0 && d < look + 20) cap = Math.min(cap, Math.sqrt((p.limit * c.eager) ** 2 + 4 * Math.max(0, d - c.hl)));
      if (p.turn && k >= 0) {
        const line = d - c.hl; let q = c.claims.find(q => q.turn === p);
        if (!c.turn) { c.turn = p; c.toLine = line; }
        if (q && p.junction.signal && p.from.group >= 0 && (line > c.v * c.v / 8 || c.v < 2) && light(p.junction, p.from.group, clock) < 2) { this.held[p.id]--; c.claims.splice(c.claims.indexOf(q), 1); q = null; } // the light changed while there was still room to stop
        if (q && line > .5 && c.v < .3 && gap < line - 1) { this.held[p.id]--; c.claims.splice(c.claims.indexOf(q), 1); q = null; } // held up short of the line: let others go
        if (!q) { if (line > stop + 8 || gap < line - 1) break; /* never reserve a junction past something in the way */ const no = this.grant(c, p, line, clock); if (no) { if (line - .2 < gap) { gap = line - .2; why = no; } break; } this.held[p.id]++; c.claims.push({ turn: p, until: c.odo + d + p.len + c.hl }); }
      }
      if (d > look + 20) break;
    }
    c.gap = gap; c.cap = cap; c.why = why; c.blocker = blocker;
  }

  // Parked cars that have been shoved out of place are in the way too
  shoved() {
    this.moved.length = 0;
    for (const o of this.city.props) { if (o.kind[0] !== 'c' || o.kind[1] !== 'a') continue; const t = o.body.translation(); if (Math.hypot(t.x - o.home[0], t.z - o.home[2]) < .5) continue; const q = o.body.rotation(), S = PARKED[+o.kind[3]], fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(fx, fz) || 1; this.moved.push({ x: t.x, y: t.y - o.low, z: t.z, fx: fx / l, fz: fz / l, hw: S.w / 2, hl: S.l / 2 }); }
  }

  // One 60 Hz step. player: { x, y (road), z, fx, fz, hw, hl }; view: where the camera is and looks, so cars don't appear in sight
  tick(clock, player, view) {
    const dt = 1 / 60; this.n++; this.player = player; this.clock = clock;
    if (this.n % 30 === 1) this.shoved();
    const want = Math.round(this.amount * MAX * density(player.x, player.z));
    if (this.first) { this.first = false; for (let i = 0; i < 3000 && this.count < want; i++) this.spawn(player, view, 40, clock); }
    else if (this.count < want) this.spawn(player, view, 120, clock);
    else if (this.count > want) { let far = null, d = 150; for (const c of this.cars) { if (!c.on) continue; const e = Math.hypot(c.x - player.x, c.z - player.z); if (e > d) { d = e; far = c; } } if (far) this.remove(far); }
    for (const c of this.cars) {
      if (!c.on) continue; c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.ppitch = c.pitch;
      const d = Math.hypot(c.x - player.x, c.z - player.z); if (d > 260) { this.remove(c); continue; }
      if (c.body && (c.state === RAILS || c.state === EASING) && this.threatened(c, player)) { if (c.state === EASING) { c.loose = false; c.v = 0; } this.prime(c); }
      else if (c.state === PRIMED) { if (this.struck(c, player)) this.knock(c); else if (this.n - c.since > 30 && !this.threatened(c, player)) { c.state = RAILS; c.body.body.setBodyType(this.R.RigidBodyType.KinematicVelocityBased, true); } }
      if (c.state > PRIMED) { this.tumble(c, player, view); continue; }
      if ((this.n + c.id) % 4 === 0) this.decide(c, clock);
      const target = Math.min(c.cap, Math.sqrt(6 * Math.max(0, c.gap))), was = c.v; c.v = target > c.v ? Math.min(target, c.v + 2.5 * dt) : Math.max(target, c.v - (c.gap < c.v * c.v / 12 ? 9 : 6) * dt); if (c.v < .05 && target < .05) c.v = 0;
      c.braking = c.v < was - .005 || c.v < .2; const go = (was + c.v) / 2 * dt; c.s += go; c.odo += go; c.gap -= go; c.toLine -= go;
      while (c.s > c.path.len && c.route.length) { c.s -= c.path.len; c.path = c.route.shift(); if (c.path === c.turn) c.turn = null; this.fill(c); }
      for (let i = c.claims.length - 1; i >= 0; i--) if (c.odo > c.claims[i].until) { this.held[c.claims[i].turn.id]--; c.claims.splice(i, 1); }
      this.place(c); Object.assign(c.pq, c.q); this.turned(c.yaw, c.pitch, c.q);
      if (c.body) { const b = c.body.body, t = b.translation(); // the body follows: exactly while it is kinematic, and as its own drive while primed
        if (c.state === RAILS) { b.setLinvel({ x: (c.x - t.x) / dt, y: (c.y - t.y) / dt, z: (c.z - t.z) / dt }, true); b.setRotation(c.q, true); }
        else { const v = b.linvel(); b.setLinvel({ x: c.fx * c.v, y: v.y, z: c.fz * c.v }, true); } }
      // standing still: honk at the driver, give way in a stand-off, and clear away what never moves
      c.queued = c.v <= .3 && (c.why === 'red' || (c.why === 'car' && !!c.blocker.queued) || (c.why === 'full' && !!c.behind?.queued)); // standing for a light, or behind someone who is
      if (c.v > .3) { c.wait = 0; c.honked = false; continue; }
      if (c.queued) { c.wait = 0; continue; } c.wait += dt;
      if (c.why === 'player') { if (c.wait > 4 && this.n >= c.honk) { c.honked = true; c.honk = this.n + 360 + Math.floor(this.dice() * 240); this.onHorn?.(c); } continue; }
      if (c.wait > 12 && c.why === 'car' && c.blocker.blocker === c && c.blocker.id > c.id) c.ignore = this.n + 180;
      if (c.wait > 25 && this.unseen(c, player, view)) this.remove(c);
    }
    if (this.R) this.share(player);
  }
}
