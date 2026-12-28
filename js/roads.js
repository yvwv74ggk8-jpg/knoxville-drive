// The street network traffic and people use: lanes, turns through junctions, signals, sidewalks and crosswalks. No graphics, no Rapier.
// Everything a car can drive along is a "path". A street lane is one path, a turn through a junction is another.
const key = p => p.x.toFixed(2) + ',' + p.z.toFixed(2), hyp = Math.hypot, unit = (x, z) => { const l = hyp(x, z) || 1; return [x / l, z / l]; };
export const CYCLE = 34;
export function light(j, group, clock) { // 0 red, 1 yellow, 2 green: 13 green, 3 yellow, 1 all red for each of the two groups
  const t = (((clock + j.offset - group * 17) % CYCLE) + CYCLE) % CYCLE; return t < 13 ? 2 : t < 16 ? 1 : 0;
}

function lanesFor(r, forward) { // lane centres in metres right of the middle, leftmost first, matching the paint in tools/build_map.py
  const h = r.half;
  if (r.oneway) { let n = Math.max(1, Math.round(2 * h / 3.7)); const w = 2 * h / n; if (n > 1 && r.rank >= 3 && r.rank <= 5 && h >= 4.4 && !r.link) n--; return Array.from({ length: n }, (_, k) => -h + w * (k + .5)); }
  if (h < 3) return [h / 2];
  if (h <= 5) return [forward ? 1.13 : 1.5];
  if (h <= 6.5) return [1.75];
  return r.rank >= 6 ? [1.8, 5.2] : [1.8];
}

function path(list, more) { // a polyline with its running length
  const n = list.length, x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n);
  list.forEach((p, i) => { [x[i], y[i], z[i]] = p; if (i) s[i] = s[i - 1] + hyp(x[i] - x[i - 1], z[i] - z[i - 1]); });
  return { x, y, z, s, len: s[n - 1], next: [], w: [], ...more };
}
// Position and direction a distance s along a path, written into o
export function sample(p, s, o) {
  const S = p.s; let a = 0, b = S.length - 1; while (b - a > 1) { const m = a + b >> 1; if (S[m] > s) b = m; else a = m; }
  const l = S[b] - S[a] || 1, t = Math.min(1, Math.max(0, (s - S[a]) / l)); o.x = p.x[a] + (p.x[b] - p.x[a]) * t; o.y = p.y[a] + (p.y[b] - p.y[a]) * t; o.z = p.z[a] + (p.z[b] - p.z[a]) * t; o.dx = (p.x[b] - p.x[a]) / l; o.dz = (p.z[b] - p.z[a]) / l; o.dy = (p.y[b] - p.y[a]) / l; return o;
}

export function indoors(city) { // is a point inside a building? A grid keeps the search short
  const grid = new Map(), S = 40;
  for (const b of city.buildings) { const xs = b.p.map(q => q[0]), zs = b.p.map(q => q[1]); for (let i = Math.floor(Math.min(...xs) / S); i <= Math.floor(Math.max(...xs) / S); i++) for (let k = Math.floor(Math.min(...zs) / S); k <= Math.floor(Math.max(...zs) / S); k++) { const g = i * 4096 + k; if (!grid.has(g)) grid.set(g, []); grid.get(g).push(b); } }
  return (x, z) => (grid.get(Math.floor(x / S) * 4096 + Math.floor(z / S)) || []).some(b => { let c = false; for (let i = 0, k = b.p.length - 1; i < b.p.length; k = i++) { const [ax, az] = b.p[i], [bx, bz] = b.p[k]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; });
}

export function buildRoads(city) {
  // ---------- directed edges between shared end points ----------
  const nodes = new Map(), edges = [], node = p => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { k, x: p.x, y: p.y, z: p.z, out: [], in: [], roads: [], up: k }); return nodes.get(k); };
  for (const r of city.roads) {
    if (r.rank < 2) continue; const a = node(r.p[0]), b = node(r.p[r.p.length - 1]); a.roads.push(r); b.roads.push(r);
    for (const fwd of r.oneway ? [true] : [true, false]) { const pts = fwd ? r.p : [...r.p].reverse(), e = { r, fwd, pts, from: fwd ? a : b, to: fwd ? b : a, len: pts.reduce((l, p, i) => i ? l + hyp(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0, 0) }; edges.push(e); e.from.out.push(e); e.to.in.push(e); }
  }
  const cross = (n, r) => n.roads.length < 3 ? 0 : n.roads.reduce((m, q) => q !== r && q.name !== r.name && !q.link ? Math.max(m, q.half) : m, 0);
  const painted = (n, r) => n.roads.length > 2 && !r.link && r.rank < 8 && (() => { const o = n.roads.filter(q => q.name !== r.name).map(q => q.rank); return o.length && Math.max(...o) >= 3 && Math.max(r.rank, ...o) >= 4; })();

  // ---------- signals: the map's points, grouped into junctions ----------
  const pts = []; for (let i = 0; i < city.D.signal.length; i += 2) pts.push({ x: city.D.signal[i], z: city.D.signal[i + 1], up: null });
  const find = a => { while (a.up && a.up !== a) a = a.up; return a; };
  pts.forEach((a, i) => { for (let j = 0; j < i; j++) if (hyp(a.x - pts[j].x, a.z - pts[j].z) < 25) { const p = find(a), q = find(pts[j]); if (p !== q) p.up = q; } });
  const clusters = new Map(); for (const p of pts) { const k = find(p); if (!clusters.has(k)) clusters.set(k, []); clusters.get(k).push(p); }
  // nodes that belong to one junction are joined: everything inside a signal cluster, and corners too close for a car to stand between
  const top = k => { let n = nodes.get(k); while (n.up !== n.k) n = nodes.get(n.up); return n.k; }, join = (a, b) => { a = top(a); b = top(b); if (a !== b) nodes.get(a).up = b; };
  const signals = [...clusters.values()].map(l => { const x = l.reduce((s, p) => s + p.x, 0) / l.length, z = l.reduce((s, p) => s + p.z, 0) / l.length, R = Math.max(...l.map(p => hyp(p.x - x, p.z - z))) + 12, inside = [...nodes.values()].filter(n => hyp(n.x - x, n.z - z) < R && n.roads.some(r => r.rank > 1)); return { x, z, R, inside }; });
  for (const c of signals) for (const e of edges) if (c.inside.includes(e.from) && c.inside.includes(e.to)) join(e.from.k, e.to.k);
  for (const e of edges) if (e.from.roads.length > 2 && e.to.roads.length > 2 && e.len < cross(e.from, e.r) + cross(e.to, e.r) + 9) join(e.from.k, e.to.k);
  // and any stretch too short to hold a car once the stop lines are taken off it becomes part of the junction too
  for (const c of signals) for (const n of c.inside) n.sig = Math.max(...c.inside.flatMap(m => m.roads.map(r => r.half)));
  const trim = (n, r) => { const c = cross(n, r); if (n.sig) return (c || n.sig) + 3.9; return c ? c + (painted(n, r) ? 3.9 : 2) : n.roads.length > 2 ? r.half + 1 : 1.5; };
  for (let changed = true; changed;) { changed = false; for (const e of edges) if (top(e.from.k) !== top(e.to.k) && e.len < 60 && e.len < trim(e.from, e.r) + trim(e.to, e.r) + 6) { join(e.from.k, e.to.k); changed = true; } }
  for (const e of edges) e.inner = top(e.from.k) === top(e.to.k) && e.len < 60;

  // ---------- junctions ----------
  const junctions = [], J = new Map(), junction = n => { const k = top(n.k); if (!J.has(k)) { J.set(k, { id: junctions.length, x: 0, z: 0, n: 0, signal: false, offset: 0, approaches: [] }); junctions.push(J.get(k)); } return J.get(k); };
  for (const n of nodes.values()) { const j = junction(n); j.x += n.x; j.z += n.z; j.n++; }
  for (const j of junctions) { j.x /= j.n; j.z /= j.n; }
  for (const c of signals) { if (!c.inside.length) continue; const j = junction(c.inside[0]); j.signal = true; j.x = c.x; j.z = c.z; j.offset = (((c.x + c.z) / 11) % CYCLE + CYCLE) % CYCLE; j.cross = c.inside[0].sig; }

  // ---------- street lanes ----------
  const paths = [], add = p => { p.id = paths.length; paths.push(p); return p; }, streets = edges.filter(e => !e.inner);
  const height = (x, z, p, q, t) => p.b || q.b ? p.y + (q.y - p.y) * t : city.ground(x, z);
  for (const e of streets) {
    const { r, pts: P } = e, j = junction(e.to), k = junction(e.from);
    let t0 = trim(e.from, r), t1 = trim(e.to, r); const room = e.len - 1; if (t0 + t1 > room) { const f = Math.max(0, room) / (t0 + t1); t0 *= f; t1 *= f; }
    e.t0 = t0; e.t1 = t1; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + hyp(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const dir = i => unit(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z), normal = P.map((p, i) => { const a = dir(Math.max(0, i - 1)), b = dir(Math.min(P.length - 2, i)), [x, z] = unit(a[0] + b[0], a[1] + b[1]), m = 1 / Math.max(.6, x * b[0] + z * b[1]); return [-z * m, x * m]; });
    const span = e.len - t0 - t1, steps = Math.max(1, Math.ceil(span / 2));
    e.lanes = lanesFor(r, e.fwd).map((off, index) => {
      const out = []; for (let i = 0, g = 0; i <= steps; i++) { const d = t0 + span * i / steps; while (g < P.length - 2 && cum[g + 1] < d) g++; const p = P[g], q = P[g + 1], t = Math.min(1, Math.max(0, (d - cum[g]) / (cum[g + 1] - cum[g] || 1))), n = normal[g], m = normal[g + 1], x = p.x + (q.x - p.x) * t + (n[0] + (m[0] - n[0]) * t) * off, z = p.z + (q.z - p.z) * t + (n[1] + (m[1] - n[1]) * t) * off; out.push([x, height(x, z, p, q, t), z]); }
      return add(path(out, { turn: false, edge: e, index, rank: r.rank, half: r.half, name: r.name, junction: j }));
    });
  }

  // ---------- turns ----------
  const ends = (p, at) => { const i = at ? p.x.length - 1 : 0, k = at ? i - 1 : 1; const [dx, dz] = unit((p.x[i] - p.x[k]) * (at ? 1 : -1), (p.z[i] - p.z[k]) * (at ? 1 : -1)); return { x: p.x[i], y: p.y[i], z: p.z[i], dx, dz }; };
  const curve = (a, b) => { // a quadratic where the two lane lines meet, else an S with the ends kept straight
    const l = hyp(b.x - a.x, b.z - a.z), den = a.dx * b.dz - a.dz * b.dx, u = ((b.x - a.x) * b.dz - (b.z - a.z) * b.dx) / den, v = ((b.x - a.x) * a.dz - (b.z - a.z) * a.dx) / den;
    const meet = Math.abs(den) > .3 && u > 0 && u < l * 1.2 && v < 0 && v > -l * 1.2, cx = a.x + a.dx * u, cz = a.z + a.dz * u;
    const c1 = meet ? [a.x + (cx - a.x) * .667, a.z + (cz - a.z) * .667] : [a.x + a.dx * l / 3, a.z + a.dz * l / 3], c2 = meet ? [b.x + (cx - b.x) * .667, b.z + (cz - b.z) * .667] : [b.x - b.dx * l / 3, b.z - b.dz * l / 3];
    const n = Math.max(2, Math.ceil(l / 1.5)), deck = Math.abs(a.y - city.ground(a.x, a.z)) > .5 || Math.abs(b.y - city.ground(b.x, b.z)) > .5;
    return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t, x = A * a.x + B * c1[0] + C * c2[0] + D * b.x, z = A * a.z + B * c1[1] + C * c2[1] + D * b.z; return [x, deck ? a.y + (b.y - a.y) * t : city.ground(x, z), z]; });
  };
  for (const e of streets) {
    const j = e.lanes[0].junction, seen = new Set([e.to]), outs = [];
    for (const n of seen) for (const o of n.out) if (o.inner) { if (top(o.from.k) === top(e.to.k)) seen.add(o.to); } else if (!(o.r === e.r && o.fwd !== e.fwd) && top(o.from.k) === top(e.to.k)) outs.push(o);
    const a = ends(e.lanes[0], true), moves = [];
    for (const o of outs) { const b = ends(o.lanes[0], false), angle = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); if (Math.abs(angle) < 2.6) moves.push({ o, angle, side: angle > .6 ? 1 : angle < -.6 ? -1 : 0 }); } // 1 right, -1 left
    for (const lane of e.lanes) {
      let mine = moves.filter(m => m.side === 0 || (m.side < 0 ? lane.index === 0 : lane.index === e.lanes.length - 1)); if (!mine.length) mine = moves;
      for (const m of mine) {
        const n = m.o.lanes.length, to = m.o.lanes[m.side < 0 ? 0 : m.side > 0 ? n - 1 : Math.min(n - 1, lane.index)];
        const turn = add(path(curve(ends(lane, true), ends(to, false)), { turn: true, junction: j, from: lane, to, side: m.side, angle: m.angle, rank: lane.rank, half: Math.min(lane.half, to.half), name: lane.name, conflicts: [] }));
        lane.next.push(turn.id); lane.w.push(m.side === 0 ? .7 : .15); turn.next.push(to.id); turn.w.push(1);
      }
    }
  }

  // ---------- keep only what can be driven round and round from Gay Street ----------
  const back = paths.map(() => []); for (const p of paths) for (const n of p.next) back[n].push(p.id);
  const reach = (from, list) => { const seen = new Set([from]); for (const i of seen) for (const n of list(i)) seen.add(n); return seen; };
  let keep = new Set(); for (const seed of paths.filter(p => !p.turn && /Gay Street/.test(p.name)).filter((_, i) => i % 7 === 0)) { if (keep.has(seed.id)) continue; const a = reach(seed.id, i => paths[i].next), b = reach(seed.id, i => back[i]), both = new Set([...a].filter(i => b.has(i))); if (both.size > keep.size) keep = both; }
  const id = new Map(); const kept = paths.filter(p => keep.has(p.id)); kept.forEach((p, i) => id.set(p.id, i));
  for (const p of kept) { const w = p.w.filter((_, i) => keep.has(p.next[i])); p.next = p.next.filter(n => keep.has(n)).map(n => id.get(n)); p.w = w; } kept.forEach((p, i) => p.id = i);
  const lanes = kept.filter(p => !p.turn), turns = kept.filter(p => p.turn);
  // two turns through one junction conflict if their paths come close; cars from the same lane just follow each other
  const byJ = new Map(); for (const t of turns) { if (!byJ.has(t.junction)) byJ.set(t.junction, []); byJ.get(t.junction).push(t); }
  const near = (a, b) => { if (a.to === b.to) return true; for (let i = 0; i < a.x.length; i++) for (let k = 0; k < b.x.length; k++) if (hyp(a.x[i] - b.x[k], a.z[i] - b.z[k]) < 2.4 && Math.abs(a.y[i] - b.y[k]) < 3) return true; return false; };
  for (const list of byJ.values()) for (let i = 0; i < list.length; i++) for (let k = 0; k < i; k++) if (list[i].from !== list[k].from && near(list[i], list[k])) { list[i].conflicts.push(list[k].id); list[k].conflicts.push(list[i].id); }

  // ---------- signal approaches, in two groups ----------
  const stops = new Map(); for (const l of lanes) if (l.junction.signal) stops.set(l.edge, l);
  for (const [e, l] of stops) { const a = ends(l, true); l.junction.approaches.push({ junction: l.junction, edge: e, x: e.to.x, y: e.to.y, z: e.to.z, dx: a.dx, dz: a.dz, half: e.r.half, rank: e.r.rank, cross: cross(e.to, e.r) || l.junction.cross, group: 0 }); }
  for (const j of junctions) { if (!j.approaches.length) continue; const main = j.approaches.reduce((m, a) => a.rank > m.rank || (a.rank === m.rank && a.half > m.half) ? a : m); for (const a of j.approaches) a.group = Math.abs(a.dx * main.dx + a.dz * main.dz) > .707 ? 0 : 1; }
  for (const l of lanes) l.group = l.junction.approaches.find(a => a.edge === l.edge)?.group ?? -1;

  // ---------- sidewalks and crosswalks, for people ----------
  const inside = indoors(city);
  const walks = [], crossings = [];
  for (const r of city.roads) {
    if (r.rank < 3 || r.rank > 6 || r.link) continue; const P = r.p, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + hyp(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const L = cum[cum.length - 1], end = n => { const c = cross(n, r); return c ? c + 1.5 : 0; }, a = end(nodes.get(key(P[0]))), b = L - end(nodes.get(key(P[P.length - 1])));
    for (const side of [1, -1]) {
      let run = []; const cut = () => { if (run.length > 1) walks.push({ pts: run, rank: r.rank, half: r.half }); run = []; };
      for (let n = Math.ceil((b - a) / 4), i = 0, g = 0; n > 0 && i <= n; i++) { const d = a + (b - a) * i / n; while (g < P.length - 2 && cum[g + 1] < d) g++; const p = P[g], q = P[g + 1], [dx, dz] = unit(q.x - p.x, q.z - p.z), t = (d - cum[g]) / (cum[g + 1] - cum[g] || 1), x = p.x + (q.x - p.x) * t - dz * side * (r.half + 1.5), z = p.z + (q.z - p.z) * t + dx * side * (r.half + 1.5); if (p.b || q.b || city.edge(x, z) <= .3 || inside(x, z)) cut(); else run.push({ x, y: city.ground(x, z), z }); }
      cut();
    }
  }
  for (const e of streets) if (painted(e.to, e.r)) { const l = e.lanes[0], a = ends(l, true), back = e.t1 - (cross(e.to, e.r) + 1.8), x = e.to.x - a.dx * (e.t1 - back), z = e.to.z - a.dz * (e.t1 - back), h = e.r.half + 1.5; crossings.push({ x, z, ax: x + a.dz * h, az: z - a.dx * h, bx: x - a.dz * h, bz: z + a.dx * h, half: e.r.half, junction: l.junction, group: l.group }); }

  return { paths: kept, lanes, turns, nodes, edges: streets, junctions, walks, crossings };
}

// Parked cars must leave the lanes clear: a lane bends away by up to 0.4 m, and a car that still sticks out is taken away
export function fitLanes(roads, parked) { // parked: { x, y, z, w, l, yaw }; returns the ones to remove
  const grid = new Map(), cell = (x, z) => Math.floor(x / 20) * 4096 + Math.floor(z / 20);
  for (const p of roads.paths) { const seen = new Set(); for (let i = 0; i < p.x.length; i++) { const k = cell(p.x[i], p.z[i]); if (!seen.has(k)) { seen.add(k); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); } } }
  const out = [], o = {};
  for (const c of parked) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), near = new Set(); for (const a of [-20, 0, 20]) for (const b of [-20, 0, 20]) for (const p of grid.get(cell(c.x + a, c.z + b)) || []) near.add(p);
    const hits = []; let gone = false;
    for (const p of near) for (let s = 0; s <= p.len; s += .5) {
      sample(p, s, o); if (Math.abs(o.y - c.y) > 2.5) continue; const wide = (p.half > 5 ? 1.015 : .92) + .1, along = (o.x - c.x) * fx + (o.z - c.z) * fz; if (Math.abs(along) > c.l / 2 + 1) continue;
      const side = (o.x - c.x) * fz - (o.z - c.z) * fx, need = c.w / 2 + wide - Math.abs(side); if (need > 0) { if (need > .4 || p.turn) { gone = true; break; } hits.push({ p, s, need, side: Math.sign(side) || 1 }); }
    }
    if (gone) out.push(c); else for (const { p, s, need, side } of hits) for (let i = 0; i < p.x.length; i++) { const f = Math.max(0, 1 - Math.max(0, Math.abs(p.s[i] - s) - 3) / 6), move = need * f * side; if (!f) continue; const had = (p.moved ||= new Float32Array(p.x.length))[i]; if (Math.abs(move) > Math.abs(had)) { p.x[i] += fz * (move - had); p.z[i] -= fx * (move - had); p.moved[i] = move; } }
  }
  return out;
}
