// Finds the quickest way along the streets to a waypoint, and keeps track of it while you drive.
const SPEED = [4, 6, 8, 9, 11, 13, 15, 18, 22]; // m/s by street rank, alleys to freeways
const key = p => p.x.toFixed(1) + ',' + p.z.toFixed(1);
const len = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

export class Router {
  constructor(city) {
    this.city = city; this.out = new Map(); this.stop();
    const link = (a, b, p, cost) => { if (!this.out.has(a)) this.out.set(a, []); this.out.get(a).push({ to: b, p, cost }); };
    for (const r of city.roads) { const p = r.p, a = key(p[0]), b = key(p[p.length - 1]); let l = 0; for (let i = 1; i < p.length; i++) l += len(p[i - 1], p[i]); const c = l / SPEED[r.rank] + 1.5; link(a, b, p, c); link(b, a, [...p].reverse(), r.oneway ? c * 50 + 2000 : c); } // the wrong way only when nothing else gets there
    this.main = new Set(); for (const start of this.out.keys()) { if (this.main.has(start)) continue; const seen = new Set([start]); for (const n of seen) for (const o of this.out.get(n)) seen.add(o.to); if (seen.size > this.main.size) this.main = seen; } // skip loose bits of street that join nothing
  }
  stop() { this.goal = null; this.path = null; this.left = 0; }
  joined(r) { return this.main.has(key(r.p[0])); }
  // Both ways out of a spot part-way along a street: the points to the end, and the junction there
  ways(n, back) {
    const { r, i } = n, at = { x: n.x, y: n.y, z: n.z }, fwd = [at, ...r.p.slice(i + 1)], rev = [at, ...r.p.slice(0, i + 1).reverse()], w = [back ? rev : fwd]; // arriving is leaving in reverse
    if (!r.oneway) w.push(back ? fwd : rev);
    return w.map(p => { let l = 0; for (let k = 1; k < p.length; k++) l += len(p[k - 1], p[k]); return { p, node: key(p[p.length - 1]), cost: l / SPEED[r.rank] }; });
  }
  set(goal, car, yaw) { this.goal = goal; const { x, z } = goal.door || goal; this.end = this.city.road(x, z, null, 6, r => r.rank < 7 && !r.link && this.joined(r)) || this.city.road(x, z, null, 60, r => this.joined(r)); return this.find(car, yaw); }
  find(car, yaw) {
    const s = this.city.road(car.x, car.z, car.y - .5, 2, r => this.joined(r)) || this.city.road(car.x, car.z, null, 12, r => this.joined(r)), e = this.end, dx = Math.sin(yaw), dz = Math.cos(yaw); this.path = null; this.k = 0; this.lost = 0; if (!s || !e) return false;
    const best = new Map(), open = [], add = (node, cost, from, p) => { if (cost < (best.get(node)?.cost ?? 1e9)) { best.set(node, { cost, from, p }); open.push([cost, node]); } };
    for (const w of this.ways(s, false)) { const q = w.p.find(o => len(o, s) > 1) || s; add(w.node, w.cost + ((q.x - s.x) * dx + (q.z - s.z) * dz < 0 ? 12 : 0), null, w.p); } // turning round costs a little
    const ends = this.ways(e, true); let done = null;
    if (s.r === e.r) { const a = s.r.p.slice(Math.min(s.i, e.i) + 1, Math.max(s.i, e.i) + 1), f = s.i < e.i || (s.i === e.i && len(s.r.p[s.i], s) < len(s.r.p[s.i], e)); if (f || !s.r.oneway) { const p = [s, ...(f ? a : a.reverse()), e]; let l = 0; for (let k = 1; k < p.length; k++) l += len(p[k - 1], p[k]); done = { cost: l / SPEED[s.r.rank], p }; } }
    while (open.length) {
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [cost, node] = open[m]; open[m] = open[open.length - 1]; open.pop(); if (done && cost >= done.cost) break; if (cost > best.get(node).cost) continue;
      for (const w of ends) if (w.node === node && (!done || cost + w.cost < done.cost)) done = { cost: cost + w.cost, node, tail: [...w.p].reverse() };
      for (const o of this.out.get(node) || []) add(o.to, cost + o.cost, node, o.p);
    }
    if (!done) return false; let p = done.p; if (!p) { const legs = [done.tail]; for (let n = done.node; n; n = best.get(n).from) legs.unshift(best.get(n).p); p = legs.flat(); }
    this.path = p.filter((q, i) => !i || len(q, p[i - 1]) > .2).map(q => ({ x: q.x, y: q.y, z: q.z })); this.sum = [0]; for (let i = this.path.length - 1; i > 0; i--) this.sum.unshift(this.sum[0] + len(this.path[i], this.path[i - 1])); this.left = this.sum[0]; return true;
  }
  // Call a few times a second. Answers 'there' on arrival.
  follow(car, yaw, dt) {
    if (!this.goal) return; if (len(car, this.goal) < 22) { this.stop(); return 'there'; } if (!this.path) return;
    let bd = 1e9, bi = this.k, bt = 0; const P = this.path; for (let i = Math.max(0, this.k - 6), run = 0; i < P.length - 1 && run < 260; i++) { const a = P[i], b = P[i + 1], l = len(a, b) || 1, t = Math.max(0, Math.min(1, ((car.x - a.x) * (b.x - a.x) + (car.z - a.z) * (b.z - a.z)) / l / l)), d = Math.hypot(a.x + (b.x - a.x) * t - car.x, a.z + (b.z - a.z) * t - car.z) + Math.max(0, Math.abs(a.y - car.y) - 3) * 4; run += l; if (d < bd - .01) { bd = d; bi = i; bt = t; } }
    if (bd < 24) { this.k = bi; this.lost = 0; this.left = this.sum[bi + 1] + len(P[bi], P[bi + 1]) * (1 - bt); if (this.left < 14) { this.stop(); return 'there'; } }
    else if ((this.lost += dt) > .8) this.find(car, yaw);
  }
}
