// Crash damage: dents in the car's shell, broken lamps, and a moment without the slide help. Needs no three.js.
// A hit is kept in the car's own space (y from the road), so it can be replayed on a rebuilt model.
import { GROUP } from './course.js';

const MAX = .3, KEEP = 24;
const turn = (q, x, y, z) => { const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x); return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx]; };
const size = dv => ({ depth: Math.min(.28, Math.max(0, (dv - 1.5) * .022)), radius: Math.min(1.1, Math.max(.35, .35 + .06 * dv)) });
const away = (h, x, y, z) => Math.hypot(Math.max(h.lo[0] - x, 0, x - h.hi[0]), Math.max(h.lo[1] - y, 0, y - h.hi[1]), Math.max(h.lo[2] - z, 0, z - h.hi[2])); // from the box round the contact points

// a sine made of two parabolas: smooth enough for wrinkles, and several times quicker than Math.sin over 180,000 points
const wave = t => { t = t / 6.2831853 + 1000; t -= (t + .5) | 0; return t * (8 - 16 * Math.abs(t)); }, slope = t => wave(t + 1.5707963);

// Pushes the shell in around one hit and breaks the lamps near it
export function dent(model, h) {
  const { depth, radius } = size(h.dv), [dx, dy, dz] = h.d, E = .005;
  if (h.dv > 3) for (const l of model.lights) { const g = l.mesh.geometry; g.computeBoundingSphere(); const c = g.boundingSphere.center; if (!l.broken && away(h, c.x, c.y, c.z) < radius + .1) { l.broken = true; l.mat.userData.whole = l.mat.color.clone(); l.mat.color.multiplyScalar(.12); } } // a smashed lamp is dull by day too
  const [x0, y0, z0] = h.lo, [x1, y1, z1] = h.hi, rr = radius * radius, done = new Set();
  model.body.traverse(o => {
    const g = o.geometry; if (!o.isMesh || done.has(g)) return; done.add(g);
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox; if (min.x > x1 + radius || max.x < x0 - radius || min.y > y1 + radius || max.y < y0 - radius || min.z > z1 + radius || max.z < z0 - radius) return; // nowhere near the hit
    const P = g.attributes.position, N = g.attributes.normal, p = P.array, n = N.array; let moved = false;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      // how far outside the box round the contact points, on each axis
      const ex = x < x0 ? x - x0 : x > x1 ? x - x1 : 0, ey = y < y0 ? y - y0 : y > y1 ? y - y1 : 0, ez = z < z0 ? z - z0 : z > z1 ? z - z1 : 0, q = (ex * ex + ey * ey + ez * ez) / rr; if (q >= 1) continue;
      if (!moved) { g.userData.rest ||= { p: p.slice(), n: n.slice() }; moved = true; }
      const a = 11 * x + 5 * y, b = 9 * z + 7 * y + 1, sa = wave(a), sb = wave(b), wr = 1 + .25 * sa * sb, fall = 1 - q, s = depth * fall * fall * wr;
      const r = g.userData.rest.p, ox = x + dx * s - r[i], oy = y + dy * s - r[i + 1], oz = z + dz * s - r[i + 2], l2 = ox * ox + oy * oy + oz * oz, k = l2 > MAX * MAX ? MAX / Math.sqrt(l2) : 1;
      p[i] = r[i] + ox * k; p[i + 1] = r[i + 1] + oy * k; p[i + 2] = r[i + 2] + oz * k;
      if (k < 1) continue; // flattened against the limit, so the normal stays
      // the slope of the push, which tilts the normal: the falloff first, then the wrinkles
      const u = -4 * depth * fall * wr / rr, v = .25 * depth * fall * fall, ca = slope(a) * sb * v, cb = sa * slope(b) * v;
      const gx = u * ex + 11 * ca, gy = u * ey + 5 * ca + 7 * cb, gz = u * ez + 9 * cb;
      const t = (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / Math.max(.3, 1 + gx * dx + gy * dy + gz * dz), nx = n[i] - gx * t, ny = n[i + 1] - gy * t, nz = n[i + 2] - gz * t, m = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      n[i] = nx * m; n[i + 1] = ny * m; n[i + 2] = nz * m;
    }
    // the bounds only need to stay big enough: nothing moves further than the dent is deep
    if (moved) { P.needsUpdate = N.needsUpdate = true; g.boundingBox.expandByScalar(depth * 1.25); if (g.boundingSphere) g.boundingSphere.radius += depth * 1.25; }
  });
}

export class Damage {
  hits = []; on = true; pending = new Map(); recent = [];
  // One contact force event, read right after the physics step that made it, while the contact points are still there
  feel(world, car, e) {
    const a = e.collider1(), b = e.collider2(), mine = car.colliders.find(c => c.handle === a || c.handle === b); if (!this.on || !mine) return;
    const other = world.getCollider(mine.handle === a ? b : a), q = car.body.rotation(), inv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
    if (other.collisionGroups() === GROUP.ground && 1 - 2 * (q.x * q.x + q.z * q.z) > .3) return; // kerbs and landings, unless it is on its side or roof
    let h = this.pending.get(other.handle); if (!h) this.pending.set(other.handle, h = { dv: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], d: [0, 0, 0] });
    h.dv += e.totalForceMagnitude() * world.timestep / car.mass;
    const at = car.body.translation();
    world.contactPair(mine, other, (m, flipped) => {
      const k = m.numSolverContacts(), nn = m.normal(), s = flipped ? 1 : -1, d = turn(inv, nn.x * s, nn.y * s, nn.z * s); // into the car
      for (let i = 0; i < k; i++) {
        const w = m.solverContactPoint(i), p = turn(inv, w.x - at.x, w.y - at.y, w.z - at.z); p[1] += car.spec.com;
        for (let j = 0; j < 3; j++) { h.lo[j] = Math.min(h.lo[j], p[j]); h.hi[j] = Math.max(h.hi[j], p[j]); h.d[j] += d[j]; }
      }
    });
  }
  // Once a frame: turns what was felt into dents. Returns the hardest new hit, as a change of speed in m/s
  apply(car, model, now) {
    let big = 0; this.recent = this.recent.filter(r => now - r.t < .15);
    for (const h of this.pending.values()) {
      const l = Math.hypot(...h.d); if (h.dv <= 1.5 || !l) continue; h.d = h.d.map(v => v / l);
      const mid = h.lo.map((v, j) => (v + h.hi[j]) / 2); if (this.recent.some(r => Math.hypot(...mid.map((v, j) => v - r.mid[j])) < .5)) continue; this.recent.push({ t: now, mid });
      this.hits.push(h); dent(model, h); big = Math.max(big, h.dv);
      if (h.dv > 4) car.stun = Math.max(car.stun, Math.min(1.2, h.dv * .08));
    }
    this.pending.clear();
    while (this.hits.length > KEEP) this.hits.splice(this.hits.reduce((m, h, i, a) => h.dv < a[m].dv ? i : m, 0), 1);
    return big;
  }
  // A new model: the same car gets its damage back, a different one starts clean
  build(model, id) { if (id !== this.id) this.hits = []; for (const h of this.hits) dent(model, h); this.id = id; }
  repair(car, model) {
    model.body.traverse(o => { const g = o.geometry, r = g?.userData.rest; if (!r) return; for (const [k, a] of [['position', r.p], ['normal', r.n]]) { g.attributes[k].array.set(a); g.attributes[k].needsUpdate = true; } g.boundingBox = null; g.computeBoundingSphere(); });
    for (const l of model.lights) if (l.broken) { l.broken = false; l.mat.color.copy(l.mat.userData.whole); }
    this.hits = []; this.recent = []; this.pending.clear(); car.stun = 0;
  }
}
