// Timed runs: the list of runs, planning one along the streets, the clock and checkpoints, and saved best times. No graphics here.
import { CARS } from './vehicle.js';

export const KEY = 'knx-runs', GATE = 18;
// from and to are names on the map. medals: gold, silver and bronze times in seconds. All are 20 s under what the test driver's times give,
// as the user asked on 2026-12-28. Before that 20 s: gold is its time on empty streets (tests/runs.mjs), or where default traffic costs it over 3%
// a typical clean drive through that traffic, silver 1.2x that and bronze 1.5x
export const RUNS = [
  { id: 'gay-oldcity-1', name: 'Gay Street Sprint', from: 'Tennessee Theatre', to: 'Old City', medals: [37, 48, 66] },
  { id: 'sun-ney-1', name: 'Sunsphere to Neyland', from: 'Sunsphere', to: 'Neyland Stadium', medals: [67, 84, 110] },
  { id: 'river-ney-1', name: 'River Run', from: 'Calhoun\'s on the River', to: 'Neyland Stadium', medals: [101, 125, 162] },
  { id: 'gases-sun-1', name: 'Gas Works to the Sunsphere', from: 'Holston Gases', to: 'Sunsphere', medals: [104, 128, 165] },
  { id: 'fort-market-1', name: 'Fort Sanders Dash', from: 'Fort Sanders Regional Medical Center', to: 'Market Square', medals: [122, 150, 193] },
  { id: 'old-arena-1', name: 'Cross-town', from: 'Old City', to: 'Thompson-Boling Arena', medals: [147, 179, 229] },
];
export const medal = (run, ms) => ['Gold', 'Silver', 'Bronze'].find((_, i) => ms <= run.medals[i] * 1000) || null;
export const clock = ms => { const c = Math.floor(ms / 10); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };

// Where the run starts, the line it follows and where its checkpoints stand. The router is borrowed and left empty.
export function plan(city, route, marks, run) {
  const from = marks.find(m => m.label === run.from), to = marks.find(m => m.label === run.to);
  route.set(from, { x: from.x, y: 0, z: from.z }, 0); route.set(to, route.end, 0); const path = route.path; route.stop(); if (!path) return null;
  const s = [0]; for (let i = 1; i < path.length; i++) s.push(s[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  const len = s[s.length - 1], heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const gate = i => { const p = path[i], n = city.road(p.x, p.z, p.y, 1); return { x: p.x, y: p.y, z: p.z, s: s[i], yaw: heading(path[Math.max(0, i - 2)], path[Math.min(path.length - 1, i + 2)]), half: Math.max(5, n?.r.half ?? 5) }; };
  const cps = [], count = Math.max(1, Math.round(len / 300));
  for (let k = 1, i = 1; k < count; k++) {
    for (; i < path.length - 1; i++) { const p = path[i], n = s[i] >= len * k / count && city.road(p.x, p.z, p.y, 1); if (n && Math.abs(n.y - p.y) < 1) break; }
    if (len - s[i] > 100) cps.push(gate(i));
  }
  cps.push(gate(path.length - 1));
  const a = path[0], yaw = heading(a, path[Math.max(1, s.findIndex(v => v > 8))]), n = city.road(a.x, a.z, a.y, 2), off = n && !n.r.oneway ? n.r.half * .28 : 0; // start in the right-hand lane
  return { start: { x: a.x - Math.cos(yaw) * off, y: a.y, z: a.z + Math.sin(yaw) * off, yaw }, path, cps, len };
}

// One attempt: 3 s countdown, then the clock. step() is called once per physics step, so pausing stops it.
export class Timer {
  constructor(cps) { this.cps = cps; this.count = 3; this.time = 0; this.i = 0; this.splits = []; this.g = []; this.done = false; this.since = 0; }
  get held() { return this.count > 0; }
  get ms() { return Math.round(this.time * 1000); }
  sample(p, q) { this.g.push(Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100), Math.round(q.x * 1000), Math.round(q.y * 1000), Math.round(q.z * 1000), Math.round(q.w * 1000)); }
  step(dt, p, q) { // answers 'go', 'gate' or 'finish' on the step where that happens
    if (this.count > 0) { this.count -= dt; if (this.count > 1e-9) return; this.count = 0; this.sample(p, q); return 'go'; }
    if (this.done) { this.since += dt; return; }
    this.time += dt; if (this.time * 10 >= this.g.length / 7 - 1e-6 && this.g.length < 7 * 36000) this.sample(p, q);
    const c = this.cps[this.i]; if (Math.hypot(p.x - c.x, p.z - c.z) > GATE || Math.abs(p.y - c.y) > 5) return;
    this.splits.push(this.ms); if (++this.i < this.cps.length) return 'gate';
    this.done = true; return 'finish';
  }
}

// Where a recorded drive was at a time, from its 10-a-second samples
export function pose(g, ms, p = {}, q = {}) {
  const last = g.length / 7 - 1, f = Math.max(0, Math.min(last, ms / 100)), i = Math.min(Math.floor(f), Math.max(0, last - 1)), t = last ? f - i : 0, a = i * 7, b = last ? a + 7 : a, mix = k => g[a + k] + (g[b + k] - g[a + k]) * t;
  p.x = mix(0) / 100; p.y = mix(1) / 100; p.z = mix(2) / 100;
  const s = [3, 4, 5, 6].reduce((n, k) => n + g[a + k] * g[b + k], 0) < 0 ? -1 : 1, v = [3, 4, 5, 6].map(k => g[a + k] * (1 - t) + g[b + k] * t * s), l = Math.hypot(...v) || 1;
  q.x = v[0] / l; q.y = v[1] / l; q.z = v[2] / l; q.w = v[3] / l; return { p, q };
}

// Best times saved on this computer. Anything damaged is left out.
const time = t => Number.isInteger(t) && t > 0 && t < 3600000;
const good = r => r && time(r.t) && Object.hasOwn(CARS, r.car) && Array.isArray(r.splits) && r.splits.every(time) && Array.isArray(r.g) && r.g.length >= 7 && r.g.length % 7 === 0 && r.g.every(Number.isFinite);
let kept = null; // this visit's bests, for when the browser's storage is blocked or full
export function loadBests(store) {
  try { const all = (!store && kept) || JSON.parse((store || localStorage).getItem(KEY)); return Object.fromEntries(RUNS.filter(r => good(all?.[r.id])).map(r => [r.id, all[r.id]])); } catch { return {}; }
}
export function saveBest(id, rec, store) { // true if it is a new best
  const all = loadBests(store); if (all[id] && all[id].t <= rec.t) return false;
  all[id] = rec; if (!store) kept = all; try { (store || localStorage).setItem(KEY, JSON.stringify(all)); } catch {} return true;
}
