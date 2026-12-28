// The body kit: one smooth shell per car made from a few outlines, plus the pieces every car shares. No DOM here, so tests run in Node.
// Body space: metres, y from the road, z forward with 0 at the centre of mass, +x the car's left. The left half is built and mirrored.
//
// The surface is a ring of columns running from the front centre round the left side to the rear centre. Each column climbs the wall,
// crosses the bonnet, ledge or boot to the glass, climbs the cabin and crosses the roof, so neighbouring parts share their edges.
// Outlines are points on a face, ['front', x, y], ['side', z, y] or ['rear', x, y] (the "around" surfaces: walls and cabin),
// or [x, z] seen from above with { on: 'over' } (bonnet, boot and roof).
import * as THREE from 'three';
import { patch } from './night.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const curve = (pts, x) => { // smooth curve through [x, y] points, x ascending
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [a, b] = [pts[i - 1], pts[i]], p0 = pts[i - 2] || a, p3 = pts[i + 1] || b, d = b[0] - a[0], t = (x - a[0]) / d;
    const m0 = (b[1] - p0[1]) / (b[0] - p0[0]) * d, m1 = (p3[1] - a[1]) / (p3[0] - a[0]) * d, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * m1;
  }
  return pts[pts.length - 1][1];
};

// A smooth line through [x, z, y?] points that starts and ends square to the centreline, looked up by distance along it (0 to 1)
function outline(pts) {
  const v = pts.map(([x, z, y = 0]) => V(x, y, z)), flip = p => V(-p.x, p.y, p.z), n = v.length;
  const c = new THREE.CatmullRomCurve3([flip(v[1]), ...v, flip(v[n - 2])], false, 'centripetal'), tab = [], at = [0];
  for (let i = 1; i < n; i++) for (let k = i === 1 ? 0 : 1; k <= 40; k++) { const p = c.getPoint((i + k / 40) / (n + 1)); tab.push([p, tab.length ? at[at.length - 1] + p.distanceTo(tab[tab.length - 1][0]) : 0]); if (tab.length > 1) at.push(tab[tab.length - 1][1]); }
  const len = at[at.length - 1];
  const get = u => { const d = clamp(u, 0, 1) * len; let a = 0, b = tab.length - 1; while (b - a > 1) { const m = a + b >> 1; if (tab[m][1] > d) b = m; else a = m; } return tab[a][0].clone().lerp(tab[b][0], (d - tab[a][1]) / (tab[b][1] - tab[a][1] || 1)); };
  return { get, len, index: i => tab[i * 40][1] / len, out: u => { const a = get(u - .004), b = get(u + .004), t = V(b.x - a.x, 0, b.z - a.z); if (u < .004) t.set(1, 0, 0); if (u > .996) t.set(-1, 0, 0); return V(-t.z, 0, t.x).normalize(); } };
}

export const rbox = (w, h, d, r = Math.min(w, h, d) * .35) => { // a box with rounded edges
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, v = V(), c = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const bend = (x, half) => Math.abs(x) < half * .9 ? Math.sign(x) * (half - r) : x;
    v.set(bend(v.x, w / 2), bend(v.y, h / 2), bend(v.z, d / 2)); c.set(clamp(v.x, r - w / 2, w / 2 - r), clamp(v.y, r - h / 2, h / 2 - r), clamp(v.z, r - d / 2, d / 2 - r)); v.sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
};
export const flat = (pts, depth, bevel = 0) => // a flat shape cut to [x, y] points, its back at z = 0 and its face toward +z
  new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: depth - bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 4 });

// Everything the three cars are made of. paint is the one the garage recolours; its back faces are the dark headliner and pillar trim.
// The caller adds plate (a material) and label(text, w, h, options) -> mesh, which need a canvas. options.draw(g, w, h) paints a badge instead of text.
export function materials(color) {
  const std = (color, roughness, metalness = 0, o) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const paint = patch(new THREE.MeshPhysicalMaterial({ color, metalness: .25, roughness: .38, clearcoat: 1, clearcoatRoughness: .06, side: THREE.DoubleSide }), 'paint', s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if(!gl_FrontFacing) diffuseColor.rgb=vec3(.02);'); });
  paint.shadowSide = THREE.FrontSide;
  // see-through: no depth written, the tint blends and the reflections add at full strength
  const pane = (color, opacity) => patch(new THREE.MeshPhysicalMaterial({ color, opacity, transparent: true, depthWrite: false, premultipliedAlpha: true, roughness: .05, metalness: 0, specularIntensity: .25, clearcoat: .7, clearcoatRoughness: .03 }), 'pane', s => { s.fragmentShader = s.fragmentShader.replace('#include <premultiplied_alpha_fragment>', ''); });
  return {
    paint, glass: pane(0x0a0f11, .55), tint: pane(0x040506, .93), cover: pane(0x101214, .1),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x2c0205, roughness: .24, metalness: 0, specularIntensity: .3, clearcoat: .4, clearcoatRoughness: .08, side: THREE.DoubleSide }), // unlit smoked red lamp plastic
    black: std(0x0b0c0d, .82, 0, { side: THREE.DoubleSide }), gloss: new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: .12, metalness: .1, clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide }),
    chrome: std(0xf0f2f4, .09, 1, { side: THREE.DoubleSide }), satin: std(0xb6bbc1, .32, .95, { side: THREE.DoubleSide }), amber: std(0xc56a10, .18, .5),
  };
}

// A car's body is worked out once, then copied: every call hands out its own arrays (dents bend them) and materials (callers dispose them).
const cache = new Map();
export function kitBody(id, car, S, M, light, body) {
  let c = cache.get(id);
  if (!c) {
    const K = shell(car.data, S, M), keys = new Map(Object.entries(M).map(([k, m]) => [m, k])), lamps = [];
    car.dress(K, M, (kind, side) => { const m = light(kind, side); if (!keys.has(m)) keys.set(m, lamps.push([kind, side]) - 1); return m; });
    cache.set(id, c = { K, lamps, parts: K.bake().map(([m, p, n]) => [keys.get(m) ?? m.clone(), p, n]) }); // a car's own materials are kept as unused patterns
  }
  const lit = c.lamps.map(([kind, side]) => light(kind, side)), own = new Map(), copy = m => own.get(m) || own.set(m, m.clone()).get(m);
  c.K.build(body, M, c.parts.map(([key, p, n]) => [typeof key === 'string' ? M[key] : typeof key === 'number' ? lit[key] : copy(key), p, n]));
  return c.K;
}

// ---- outlines in two dimensions ----
const inside = (px, py, x, y) => { let c = false; for (let i = 0, j = px.length - 1; i < px.length; j = i++) if ((py[i] > y) !== (py[j] > y) && x < (px[j] - px[i]) * (y - py[i]) / (py[j] - py[i]) + px[i]) c = !c; return c; };
function round(pts, r, closed) { // rounds the corners of a line
  if (!r) return pts; const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    if (!closed && (i === 0 || i === n - 1)) { out.push(p); continue; }
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ka = Math.min(r, la * .45) / (la || 1), kb = Math.min(r, lb * .45) / (lb || 1);
    const s = [mix(p[0], a[0], ka), mix(p[1], a[1], ka)], e = [mix(p[0], b[0], kb), mix(p[1], b[1], kb)];
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  }
  return out;
}

export function shell(D, S, M) {
  const plan = outline(D.plan), cabin = outline(D.cabin), roof = outline(D.roof), nose = S.nose, tail = S.tail, L = plan.len;
  const belt = z => curve(D.belt, z), low = z => curve(D.sill, z), hood = z => curve(D.hood, z), crown = z => curve(D.crown, z), R = S.radius, A = D.arch;
  const zf = S.front + A.half + .02, zr = S.rear - A.half - .02, Xmax = Math.max(...D.plan.map(p => p[0]));
  const archAt = (z, y) => { let d = 9; for (const a of [S.front, S.rear]) { const u = Math.abs(z - a) / A.half, v = Math.max(0, y - R) / (A.top - R); d = Math.min(d, ((u ** A.n + v ** A.n) ** (1 / A.n) - 1) * A.half); } return d; };
  const wall = (s, y, P = plan.get(s)) => { // the lower body: the plan outline, pulled in by the front, rear and side profiles
    let z = P.z; if (z > zf) z -= curve(D.front, y) * ((z - zf) / (nose - zf)) ** 1.5; else if (z < zr) z += curve(D.rear, y) * ((zr - z) / (zr - tail)) ** 1.5;
    const w = Math.min(1, P.x / Xmax), pull = curve(D.side, y) + (D.roll ? curve(D.roll, z) * smooth(.10, 0, belt(z) - y) : 0);
    const out = (A.flare ? A.flare * smooth(.13, .01, archAt(z, y)) : 0) + (D.relief ? D.relief(z, y) : 0);
    return V(Math.max(0, P.x + (out - pull) * w), y, z);
  };
  const low0 = P => low(P.z);
  // Where the cabin's corners sit on the plan, so that pillars do not lean sideways
  const nearest = ([x, z]) => { let best = 0, d = 9; for (let i = 0; i <= 600; i++) { const p = plan.get(i / 600), k = Math.hypot(p.x - x, p.z - z); if (k < d) { d = k; best = i / 600; } } return best; };
  const anchors = [[0, 0, 0], ...D.match.map(([at, c, r]) => [nearest(at), cabin.index(c), roof.index(r)]), [1, 1, 1]];
  const onRing = (s, k) => { let i = 1; while (i < anchors.length - 1 && s > anchors[i][0]) i++; const a = anchors[i - 1], b = anchors[i]; return mix(a[k], b[k], (s - a[0]) / (b[0] - a[0])); };
  const sA = anchors[1][0], sC = anchors[anchors.length - 2][0];

  // ---- columns ----
  const cols = [0];
  { let acc = 0, prev = plan.get(0), dir = plan.out(0); for (let i = 1; i <= 1200; i++) { const s = i / 1200, p = plan.get(s), n = plan.out(s); acc += p.distanceTo(prev) + .16 * n.angleTo(dir); prev = p; dir = n; if (acc >= .056) { cols.push(s); acc = 0; } } if (1 - cols[cols.length - 1] < .004) cols.pop(); cols.push(1); }
  const roofEnds = [roof.get(0).z, roof.get(1).z], roofMid = (roofEnds[0] + roofEnds[1]) / 2, roofK = 1 - .7 / (roofEnds[0] - roofEnds[1]);
  const beltPt = s => { const P = plan.get(s); let y = belt(P.z); for (let i = 0; i < 2; i++) y = belt(wall(s, y, P).z); return wall(s, y, P); };
  const B = cols.map(beltPt), front = []; for (let i = 0; i < cols.length && cols[i] < .5; i++) if (!front.length || B[i].z < front[front.length - 1][0] - 1e-4) front.push([B[i].z, B[i].x]); front.reverse();
  const back = []; for (let i = cols.length - 1; i >= 0 && cols[i] > .5; i--) if (!back.length || B[i].z > back[back.length - 1][0] + 1e-4) back.push([B[i].z, B[i].x]);
  const line = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return mix(t[i - 1][1], t[i][1], (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0])); return t[t.length - 1][1]; };
  const lid = (x, z, table, mid, e) => { const b = belt(z); return b + (mid(z) - b) * (1 - Math.min(1, x / Math.max(.05, line(table, z))) ** e); };
  const boot = D.boot && (z => curve(D.boot, z));

  const pos = [], nor = [], col = [], tris = []; // vertices: position, normal, column distance. tris: [a, b, c, material, over]
  const vert = (p, s) => { pos.push(p.x, p.y, p.z); nor.push(0, 0, 0); col.push(s); return col.length - 1; };
  const bez = (a, c, b, t) => a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(b, t * t);
  const columns = cols.map((s, i) => {
    const P = plan.get(s), yb = B[i].y, y0 = low0(P), b = B[i], c = cabin.get(onRing(s, 1)), r = roof.get(onRing(s, 2)), out = cabin.out(onRing(s, 1));
    const wf = 1 - smooth(sA * .6, sA, s), wr = boot ? smooth(sC, sC + (1 - sC) * .4, s) : 0;
    const deck = t => {
      const p = b.clone().lerp(c, t);
      for (const [w, table, mid] of [[wf, front, hood], [wr, back, boot]]) if (w) p.y += w * (lid(p.x, p.z, table, mid, 3) - mix(lid(b.x, b.z, table, mid, 3), lid(c.x, c.z, table, mid, 3), t));
      if (D.bonnet && wf) p.y += wf * D.bonnet(p.x, p.z) * Math.sin(Math.PI * t) ** .4;
      return p;
    };
    const cab = t => c.clone().lerp(r, t).addScaledVector(out, (D.bulge ?? .022) * 4 * t * (1 - t));
    const zs = roofMid + (r.z - roofMid) * roofK, top = t => { const z = mix(r.z, zs, t); return V(r.x * (1 - t), r.y + (crown(z) - r.y) * (1 - (1 - t) ** 2.5), z); };
    const wl = t => wall(s, mix(y0, yb, t), P);
    const lw = yb - y0, ld = b.distanceTo(c), lc = c.distanceTo(r), lr = r.distanceTo(top(1));
    const fa = Math.min(.45, D.round[0] / lw), fb = Math.min(.5, D.round[0] / (ld || 1)), fc = Math.min(.45, D.round[1] / lc), fd = Math.min(.5, D.round[1] / (lr || 1));
    const span = (n, f, t0, t1) => Array.from({ length: n + 1 }, (_, k) => vert(f(mix(t0, t1, k / n)), s));
    const bands = [], band = (ids, over) => { bands.push({ ids, over }); return ids; };
    const w = band(span(18, wl, 0, 1 - fa), 0), e1 = w[w.length - 1];
    const k1 = wl(1 - fa), k2 = deck(fb), f1 = band([e1, ...span(5, t => bez(k1, b, k2, t), .2, 1)], 0);
    band([f1[f1.length - 1], ...span(Math.max(1, Math.ceil(ld * (1 - fb) / .065)), deck, fb, 1).slice(1)], ld > .15 ? 1 : 0);
    const cb = band(span(10, cab, 0, 1 - fc), 0), g1 = cab(1 - fc), g2 = top(fd);
    const f2 = span(6, t => bez(g1, r, g2, t), 1 / 6, 1); f2.length = 6; const fl = [cb[cb.length - 1], ...f2];
    band(fl.slice(0, 4), 0); band(fl.slice(3), 1);
    band([fl[6], ...span(Math.max(2, Math.ceil(lr * (1 - fd) / .08)), top, fd, 1).slice(1)], 1);
    return { s, bands, around: [...w, ...f1.slice(1), ...cb, ...fl.slice(1, 4)] };
  });
  for (let i = 0; i + 1 < columns.length; i++) for (let k = 0; k < columns[i].bands.length; k++) { // stitch neighbours, whatever their row counts
    const a = columns[i].bands[k].ids, b = columns[i + 1].bands[k].ids, over = columns[i].bands[k].over; let p = 0, q = 0;
    while (p < a.length - 1 || q < b.length - 1) {
      if (q === b.length - 1 || (p < a.length - 1 && (p + 1) / (a.length - 1) <= (q + 1) / (b.length - 1))) { tris.push([a[p], b[q], a[p + 1], M.paint, over]); p++; }
      else { tris.push([a[p], b[q], b[q + 1], M.paint, over]); q++; }
    }
  }
  const at3 = (i, a = pos) => V(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
  for (const t of tris) { // each face counts at a corner by the angle it has there, not by its area, so uneven triangles leave no ridge
    const v = [at3(t[0]), at3(t[1]), at3(t[2])], n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    for (let k = 0; k < 3; k++) { const i = t[k] * 3, a = v[(k + 1) % 3].clone().sub(v[k]), b = v[(k + 2) % 3].clone().sub(v[k]), angle = a.lengthSq() < 1e-12 || b.lengthSq() < 1e-12 ? 0 : a.angleTo(b); nor[i] += n.x * angle; nor[i + 1] += n.y * angle; nor[i + 2] += n.z * angle; }
  }
  for (let i = 0; i < col.length; i++) {
    const n = at3(i, nor); if (pos[i * 3] < 1e-4) n.x = 0; if (n.lengthSq() < 1e-14) n.set(0, 1, 0); n.normalize(); nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
  }

  // ---- looking things up on the surface ----
  const onColumn = (i, y) => { const ids = columns[i].around; let k = 1; while (k < ids.length - 1 && pos[ids[k] * 3 + 1] < y) k++; const a = ids[k - 1], b = ids[k], ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], t = clamp((y - ya) / (yb - ya || 1), 0, 1); return { p: at3(a).lerp(at3(b), t), n: at3(a, nor).lerp(at3(b, nor), t) }; };
  const atSY = (s, y) => { let a = 0, b = columns.length - 1; s = clamp(s, 0, 1); while (b - a > 1) { const m = a + b >> 1; if (columns[m].s > s) b = m; else a = m; } const t = (s - columns[a].s) / (columns[b].s - columns[a].s), P = onColumn(a, y), Q = onColumn(b, y); return { p: P.p.lerp(Q.p, t), n: P.n.lerp(Q.n, t).normalize() }; };
  const toS = (face, a, b) => { // [distance along the plan, height] of a point drawn on the front, side or rear
    if (face !== 'side' && a <= .001) return [face === 'front' ? -.02 : 1.02, b];
    const n = columns.length, rev = face === 'rear', val = i => { const p = onColumn(i, b).p; return face === 'side' ? -p.z : p.x; }, want = face === 'side' ? -a : a;
    let prev = val(rev ? n - 1 : 0), j = rev ? n - 1 : 0;
    const id = k => rev ? n - 1 - k : k;
    for (let k = 1, last = 0; last < n - 1; k += 6) { // stride along, then look column by column
      const end = Math.min(k + 5, n - 1); if (val(id(end)) < want) { last = end; prev = val(id(end)); j = id(end); continue; }
      for (let m = last + 1; m <= end; m++) { const i = id(m), v = val(i); if (v >= want) return [mix(columns[j].s, columns[i].s, clamp((want - prev) / (v - prev || 1), 0, 1)), b]; prev = v; j = i; }
      break;
    }
    return [columns[j].s, b];
  };
  let bins = null;
  const atXZ = (x, z) => {
    const key = (i, k) => i * 1000 + k, G = .12;
    if (!bins) { bins = new Map(); for (const t of tris) if (t[4]) { const xs = [0, 1, 2].map(k => pos[t[k] * 3]), zs = [0, 1, 2].map(k => pos[t[k] * 3 + 2]); for (let i = Math.floor(Math.min(...xs) / G); i <= Math.floor(Math.max(...xs) / G); i++) for (let k = Math.floor(Math.min(...zs) / G); k <= Math.floor(Math.max(...zs) / G); k++) (bins.get(key(i, k)) || bins.set(key(i, k), []).get(key(i, k))).push(t.slice(0, 3)); } }
    let best = null, far = -1e9;
    for (const [a, b, c] of bins.get(key(Math.floor(Math.max(x, 0) / G), Math.floor(z / G))) || []) {
      const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3] - ax, bz = pos[b * 3 + 2] - az, cx = pos[c * 3] - ax, cz = pos[c * 3 + 2] - az, det = bx * cz - cx * bz; if (Math.abs(det) < 1e-10) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / det, v = (bx * (z - az) - (x - ax) * bz) / det, w = Math.min(u, v, 1 - u - v); if (w > far) { far = w; best = [a, b, c, u, v]; }
    }
    if (!best) return { p: V(x, belt(z), z), n: V(0, 1, 0) };
    const [a, b, c, u, v] = best, f = arr => at3(a, arr).multiplyScalar(1 - u - v).addScaledVector(at3(b, arr), u).addScaledVector(at3(c, arr), v);
    return { p: f(pos), n: f(nor).normalize() };
  };

  // A line of points in the two-dimensional space outlines live in: (metres round the plan, height) or (x, z)
  const flatten = (pts, { on = 'around', closed = true, step = .035, r = 0, smooth: bend = false } = {}) => {
    const conv = p => on === 'over' ? [p[0] <= .001 && p[0] > -.001 ? -.02 : p[0], p[1]] : (([s, y]) => [s * L, y])(toS(...p)), out = [];
    let pts2 = pts;
    if (on === 'over' || pts.every(p => p[0] === pts[0][0])) { // one face: round and divide in the face's own metres
      const f = on === 'over' ? pts : pts.map(p => [p[1], p[2]]), q = bend ? new THREE.SplineCurve(f.map(p => new THREE.Vector2(...p))).getSpacedPoints(f.length * 6).map(p => [p.x, p.y]) : round(f, r, closed); pts2 = on === 'over' ? q : q.map(p => [pts[0][0], ...p]);
      for (let i = 0; i < pts2.length - (closed ? 0 : 1); i++) { const a = pts2[i], b = pts2[(i + 1) % pts2.length], k = on === 'over' ? 0 : 1, n = Math.max(1, Math.ceil(Math.hypot(b[k] - a[k], b[k + 1] - a[k + 1]) / step)); for (let j = 0; j < n; j++) out.push(conv(on === 'over' ? [mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)] : [a[0], mix(a[1], b[1], j / n), mix(a[2], b[2], j / n)])); }
      if (!closed) out.push(conv(pts2[pts2.length - 1]));
      return out;
    }
    const q = round(pts.map(conv), r, closed); // across faces: straight in (distance, height), which follows the surface round a corner
    for (let i = 0; i < q.length - (closed ? 0 : 1); i++) { const a = q[i], b = q[(i + 1) % q.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < n; j++) out.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)]); }
    if (!closed) out.push(q[q.length - 1]);
    return out;
  };
  const path = (pts, o = {}) => flatten(pts, { step: .035, closed: false, ...o }).map(([a, b]) => o.on === 'over' ? atXZ(Math.max(0, a), b) : atSY(a / L, b));

  // ---- cutting ----
  const mid = new Map();
  const between = (a, b, t) => { // a new vertex on the old edge, shared by both triangles that meet there
    if (a > b) { [a, b] = [b, a]; t = 1 - t; }
    const key = a + ',' + b + ',' + Math.round(t * 1e6); let i = mid.get(key); if (i !== undefined) return i;
    i = vert(at3(a).lerp(at3(b), t), mix(col[a], col[b], t)); const n = at3(a, nor).lerp(at3(b, nor), t).normalize(); nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z; mid.set(key, i); return i;
  };
  // Splits the shell along the outline and gives what is inside a new material (null = a hole, which stays a hole).
  // Returns put(material, out): lays a copy of that piece of the surface, moved out along its normals, on both sides.
  const cut = (pts, mat = null, { on = 'around', r = 0 } = {}) => {
    const poly = flatten(pts, { on, r, step: .055 }), over = on === 'over' ? 1 : 0, px = Float64Array.from(poly, p => p[0]), py = Float64Array.from(poly, p => p[1]);
    const x0 = Math.min(...px), x1 = Math.max(...px), y0 = Math.min(...py), y1 = Math.max(...py);
    const U = i => over ? pos[i * 3] : col[i] * L, W = i => over ? pos[i * 3 + 2] : pos[i * 3 + 1], got = [], n0 = tris.length;
    const boxes = new Float64Array(poly.flatMap((p, e) => { const q = poly[(e + 1) % poly.length]; return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])]; }));
    for (let ti = 0; ti < n0; ti++) {
      const t = tris[ti]; if (t[4] !== over || t[3] === null) continue;
      const [a, b, c] = t, ax = U(a), bx = U(b), cx = U(c), ay = W(a), by = W(b), cy = W(c);
      const lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy);
      if (hx < x0 || lx > x1 || hy < y0 || ly > y1) continue;
      let pieces = [[a, b, c]];
      for (let e = 0; e < poly.length; e++) {
        if (boxes[e * 4 + 1] < lx || boxes[e * 4] > hx || boxes[e * 4 + 3] < ly || boxes[e * 4 + 2] > hy) continue;
        const p = poly[e], q = poly[(e + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1];
        const next = [];
        for (const piece of pieces) {
          let lo = 0, hi = 1, ok = true; // does the segment itself cross this convex piece?
          let area = 0; for (let k = 0; k < piece.length; k++) { const i = piece[k], j = piece[(k + 1) % piece.length]; area += U(i) * W(j) - U(j) * W(i); } const turn = Math.sign(area) || 1;
          for (let k = 0; k < piece.length && ok; k++) { const i = piece[k], j = piece[(k + 1) % piece.length], ex = U(j) - U(i), ey = W(j) - W(i), num = turn * (ex * (p[1] - W(i)) - ey * (p[0] - U(i))), den = turn * (ex * dy - ey * dx);
            if (Math.abs(den) < 1e-12) { if (num < 0) ok = false; } else { const s = -num / den; if (den > 0) lo = Math.max(lo, s); else hi = Math.min(hi, s); if (lo >= hi) ok = false; } }
          const d = ok && piece.map(i => { const v = dx * (W(i) - p[1]) - dy * (U(i) - p[0]); return Math.abs(v) < 1e-9 ? 0 : v; });
          if (!ok || !(d.some(v => v > 0) && d.some(v => v < 0))) { next.push(piece); continue; }
          const l = [], rr = [];
          for (let k = 0; k < piece.length; k++) { const j = (k + 1) % piece.length; if (d[k] >= 0) l.push(piece[k]); if (d[k] <= 0) rr.push(piece[k]); if (d[k] * d[j] < 0) { const m = between(piece[k], piece[j], d[k] / (d[k] - d[j])); l.push(m); rr.push(m); } }
          next.push(l, rr);
        }
        pieces = next;
      }
      const hit = pieces.map(pc => { let x = 0, y = 0; for (const i of pc) { x += U(i); y += W(i); } return inside(px, py, x / pc.length, y / pc.length); });
      if (!hit.some(Boolean)) continue;
      let first = true;
      pieces.forEach((pc, k) => { for (let j = 1; j + 1 < pc.length; j++) { const tri = [pc[0], pc[j], pc[j + 1], hit[k] ? mat : t[3], over]; if (first) tris[ti] = tri; else tris.push(tri); first = false; if (hit[k]) got.push(tri); } });
    }
    return (m, out = 0) => { for (const side of [1, -1]) { const p = [], n = []; for (const t of got) for (const k of side > 0 ? [0, 1, 2] : [0, 2, 1]) { const i = t[k] * 3; p.push(side * (pos[i] + nor[i] * out), pos[i + 1] + nor[i + 1] * out, pos[i + 2] + nor[i + 2] * out); n.push(side * nor[i], nor[i + 1], nor[i + 2]); } push(typeof m === 'function' ? m(side) : m, p, n); } };
  };

  // ---- loose pieces ----
  const out = new Map(), extras = [];
  const push = (mat, p, n) => { if (!mat) throw Error('carbody: missing material'); const g = out.get(mat) || out.set(mat, { p: [], n: [] }).get(mat); g.p.push(new Float32Array(p)); g.n.push(new Float32Array(n)); }; // copies kept in pieces: growing one long list was a fifth of the build
  // Adds any geometry, placed by at and rot, and by default its mirror image. mat may be a function of the side (1 left, -1 right)
  const add = (geometry, mat, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], matrix, mirror = true } = {}) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); g.applyMatrix4(matrix || new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scale)));
    const p = g.attributes.position.array, n = g.attributes.normal.array; push(typeof mat === 'function' ? mat(1) : mat, p, n);
    if (!mirror) return; const q = new Float32Array(p.length), m = new Float32Array(n.length);
    for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const a = i + k * 3, b = i + [0, 2, 1][k] * 3; q[a] = -p[b]; q[a + 1] = p[b + 1]; q[a + 2] = p[b + 2]; m[a] = -n[b]; m[a + 1] = n[b + 1]; m[a + 2] = n[b + 2]; }
    push(typeof mat === 'function' ? mat(-1) : mat, q, m);
  };
  // Sweeps a cross-section along a list of { p, n }. profile: [across, out] points; across is sideways on the surface, out is along n
  const sweep = (list, profile, mat, { closed = false, solid = profile.length > 2, mirror = true, inward = null, dir = null } = {}) => {
    const n = list.length, rows = list.map((q, i) => {
      const t = list[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p.clone().sub(list[closed ? (i + n - 1) % n : Math.max(0, i - 1)].p).normalize(), up = dir ? dir.clone().negate() : q.n, side = up.clone().cross(t).normalize();
      return profile.map(([a, o]) => q.p.clone().addScaledVector(side, a).addScaledVector(up, o));
    });
    const P = [], N = [], m = profile.length, c = V(), quadN = (a, b, d) => b.clone().sub(a).cross(d.clone().sub(a));
    const tri = (a, b, d, na, nb, nd) => { const f = quadN(a, b, d); if (f.lengthSq() < 1e-16) return; if (f.dot(na) < 0) { [b, d] = [d, b]; [nb, nd] = [nd, nb]; } for (const [v, w] of [[a, na], [b, nb], [d, nd]]) { P.push(v.x, v.y, v.z); N.push(w.x, w.y, w.z); } };
    for (let k = 0; k < (solid ? m : m - 1); k++) {
      const norms = rows.map((r, i) => { const a = r[k], b = r[(k + 1) % m], next = rows[closed ? (i + 1) % n : Math.min(n - 1, i + 1)][k], prev = rows[closed ? (i + n - 1) % n : Math.max(0, i - 1)][k];
        const f = b.clone().sub(a).cross(next.clone().sub(prev)).normalize();
        c.set(0, 0, 0); for (const v of r) c.add(v); c.divideScalar(m); const ref = inward ? inward.clone().sub(a) : solid ? a.clone().add(b).multiplyScalar(.5).sub(c) : list[i].n; if (f.dot(ref) < 0) f.negate(); return f; });
      for (let i = 0; i < n - (closed ? 0 : 1); i++) { const j = (i + 1) % n, a = rows[i][k], b = rows[i][(k + 1) % m], d = rows[j][k], e = rows[j][(k + 1) % m]; tri(a, b, e, norms[i], norms[i], norms[j]); tri(a, e, d, norms[i], norms[j], norms[j]); }
    }
    if (solid && !closed) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) { const f = list[i].p.clone().sub(list[j].p).normalize(); for (let k = 1; k + 1 < m; k++) tri(rows[i][0], rows[i][k], rows[i][k + 1], f, f, f); }
    for (const side of mirror ? [1, -1] : [1]) {
      if (side < 0) for (let i = 0; i < P.length; i += 9) { for (let k = 0; k < 3; k++) { P[i + k * 3] *= -1; N[i + k * 3] *= -1; } for (const A of [P, N]) for (let k = 0; k < 3; k++) { const t = A[i + 3 + k]; A[i + 3 + k] = A[i + 6 + k]; A[i + 6 + k] = t; } }
      push(typeof mat === 'function' ? mat(side) : mat, P, N);
    }
  };
  // A thin strip lying on the surface: shut lines, seals, chrome lines
  const ribbon = (pts, width, mat, { out: o = .003, closed = false, mirror = true, on, r = 0, smooth } = {}) => sweep(path(pts, { on, closed, r, smooth, step: .033 }), [[-width / 2, o], [width / 2, o]], mat, { closed, mirror });
  // A raised moulding with bevelled edges: w across the surface, d thick, centred out from it
  const bar = (pts, w, d, mat, { out: o = d / 2, closed = false, mirror = true, on, r = 0, list } = {}) => {
    const c = Math.min(w, d) * .28;
    sweep(list || path(pts, { on, closed, r }), [[-w / 2, o - d / 2], [-w / 2, o + d / 2 - c], [-w / 2 + c, o + d / 2], [w / 2 - c, o + d / 2], [w / 2, o + d / 2 - c], [w / 2, o - d / 2]], mat, { closed, mirror });
  };
  // Walls round an outline going into the body: recesses, grille surrounds and arch lips. lip raises their front edge
  const rim = (pts, depth, mat, { lip = 0, on, r = 0, closed = true, dir, mirror = true } = {}) => {
    const list = path(pts, { on, closed, r, step: .03 }), c = list.reduce((a, q) => a.add(q.p), V(0, 0, 0)).divideScalar(list.length).addScaledVector(list[0].n, -depth / 2);
    sweep(list, [[0, lip], [0, -depth]], mat, { closed, solid: false, mirror, inward: c, dir });
  };

  // ---- pieces the cars share ----
  const archLine = (z0, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n, c = Math.cos(a), sn = Math.sin(a); return ['side', z0 + A.half * Math.sign(c) * Math.abs(c) ** (2 / A.n), R + (A.top - R) * Math.abs(sn) ** (2 / A.n)]; });
  // Wheel openings: the hole, a painted lip turned in, a black liner behind it and the dark floor of the car
  const under = () => {
    for (const z0 of [S.front, S.rear]) {
      const edge = archLine(z0), hole = [['side', z0 + A.half, 0], ...edge, ['side', z0 - A.half, 0]];
      cut(hole, null);
      const list = path([hole[0], ...edge, hole[hole.length - 1]], {}).filter(q => q.p.y >= low(q.p.z) - .001);
      const lip = A.lip ?? .035;
      sweep(list, [[0, 0], [0, -lip]], M.paint, { solid: false, inward: V(list[0].p.x - .02, R, z0) });
      const deep = list.map(q => q.p.clone().addScaledVector(q.n, -lip));
      for (let i = 0; i + 1 < deep.length; i++) { // liner: from the lip straight across to the inner wall
        const a = deep[i], b = deep[i + 1], a2 = V(.56, a.y, a.z), b2 = V(.56, b.y, b.z), inN = V(0, R - (a.y + b.y) / 2, z0 - (a.z + b.z) / 2).normalize();
        const g = new THREE.BufferGeometry(), f = b.clone().sub(a).cross(a2.clone().sub(a)).dot(inN) > 0;
        g.setAttribute('position', new THREE.Float32BufferAttribute((f ? [a, b, a2, b, b2, a2] : [a, a2, b, b, a2, b2]).flatMap(v => v.toArray()), 3)); g.computeVertexNormals(); add(g, M.black);
      }
      add(new THREE.PlaneGeometry(2 * A.half + .08, A.top - R).rotateY(Math.PI / 2), M.black, { at: [.56, (A.top + R) / 2, z0] });
    }
    const zs = [tail + .28, S.rear - A.half - .02, S.rear + A.half + .02, S.front - A.half - .02, S.front + A.half + .02, nose - .30];
    for (let i = 0; i + 1 < zs.length; i++) {
      const a = zs[i], b = zs[i + 1], wheel = i % 2 === 1, z = (a + b) / 2, x = wheel ? .56 : Math.min(wide(a, low(a) + .04), wide(b, low(b) + .04)) - .045, y0 = Math.max(low(a), low(b)) + .015;
      add(new THREE.BoxGeometry(2 * x, .34, b - a + .002), M.black, { at: [0, y0 + .17, z], mirror: false });
    }
  };
  const wide = (z, y = low(z) + .1) => atSY(toS('side', z, y)[0], y).p.x;
  // The left side's outline at height y between two places along the car, as [x, z], rear to front
  const ring = (y, zFrom, zTo, n = 24) => { const pts = cols.map((s, i) => onColumn(i, y).p).filter(p => p.z >= zFrom && p.z <= zTo).reverse(); return Array.from({ length: n + 1 }, (_, i) => { const t = i / n * (pts.length - 1), a = Math.floor(t), b = Math.min(pts.length - 1, a + 1); return [mix(pts[a].x, pts[b].x, t - a), mix(pts[a].z, pts[b].z, t - a)]; }); };
  // A raised round or oval handle on a door, with a shadowed scoop behind it
  const handle = (z, y, len, mat, cup = M.black) => {
    const q = atSY(toS('side', z, y)[0], y);
    add(rbox(.024, .06, len * .6, .01), cup, { at: [q.p.x - .009, y - .004, z] }); add(rbox(.034, .034, len, .016), mat, { at: [q.p.x + .022, y + .006, z] });
    for (const k of [-.4, .4]) add(rbox(.04, .03, .035, .01), mat, { at: [q.p.x + .006, y + .006, z + k * len] });
  };
  // A door mirror centred at x, y, z: a rounded shell (top half upper, bottom lower), its glass facing back, and a stalk to the door
  const sideMirror = ([x, y, z], [w, h, d], { upper = M.paint, lower = M.black, line: trim = null, foot = .2 } = {}) => {
    const shape = (part, mat) => { const g = rbox(w, h, d, Math.min(w, h, d) * .42), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i) / w, py = p.getY(i), k = 1 - .35 * Math.max(0, p.getZ(i) / d * 2) ** 2; p.setXYZ(i, p.getX(i), (part > 0 ? Math.max(py, -h * .17) : Math.min(py, -h * .17)) * (1 - .12 * px), p.getZ(i) * k * (1 - .4 * Math.max(0, px))); } add(g, mat, { at: [x, y, z] }); };
    shape(1, upper); shape(-1, lower); if (trim) add(rbox(w * .96, .012, d * .7, .005), trim, { at: [x, y - h * .17, z + .012] });
    add(new THREE.PlaneGeometry(w * .82, h * .72).rotateY(Math.PI), M.satin, { at: [x, y + .003, z - d / 2 - .002] });
    const q = atSY(toS('side', z - .02, y - h * .55)[0], y - h * .55), len = Math.hypot(x - w * .3 - q.p.x + .03, h * .35);
    add(rbox(len, .04, d * .55, .018), lower, { at: [(q.p.x - .03 + x - w * .3) / 2, y - h * .42, z], rot: [0, 0, Math.atan2(h * .25, x - w * .3 - q.p.x + .03)] }); if (foot) add(rbox(.04, .07, foot, .018), lower, { at: [q.p.x, q.p.y, z - .02] });
  };
  // A projector or reflector lamp looking along +z: a chrome ring, a dark bowl and a glass lens. lit is its bright centre
  const lamp = (at, r, lit, { rot = [0, 0, 0], mirror = true } = {}) => {
    const o = { at, rot, mirror }, x = g => g.rotateX(Math.PI / 2);
    add(x(new THREE.LatheGeometry([[r * .78, -.004], [r * .86, .012], [r, .012], [r * 1.06, -.01]].map(p => new THREE.Vector2(...p)), 24)), M.chrome, o);
    add(x(new THREE.LatheGeometry([[0, -.035], [r * .5, -.028], [r * .8, -.004]].map(p => new THREE.Vector2(...p)), 24)), M.satin, o);
    add(x(new THREE.SphereGeometry(r * .5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)).scale(1, 1, .55), lit, { ...o });
  };
  // Seats, bench, dash, wheel on the left and the mirror on the glass. o: floor, hip, head (seat heights), front, rear (z), dash [z, y], wide
  const interior = o => {
    const seat = (x, z, w, mirror) => { add(rbox(w, .14, .50, .06), M.black, { at: [x, o.hip - .08, z + .06], mirror }); const h = o.head - o.hip - .26; add(rbox(w * .96, h, .13, .06), M.black, { at: [x, o.hip + h / 2 - .06, z - .22], rot: [-.2, 0, 0], mirror }); add(rbox(w * .5, .17, .10, .045), M.black, { at: [x, o.head - .09, z - .22 - h * .2], mirror }); add(rbox(w * .8, o.hip - o.floor - .12, .4, .04), M.black, { at: [x, (o.hip - .12 + o.floor) / 2, z + .03], mirror }); };
    seat(o.wide * .5, o.front, .50, true); seat(0, o.rear, o.wide * 1.7, false); for (const x of [-1, 1]) add(rbox(.24, .16, .09, .04), M.black, { at: [x * o.wide * .55, o.head - .09, o.rear - .3], mirror: false });
    const [dz, dy] = o.dash;
    add(rbox(o.wide * 2.1, .17, .42, .075), M.black, { at: [0, dy - .09, dz], mirror: false }); add(rbox(o.wide * 2.05, .3, .14, .05), M.black, { at: [0, dy - .28, dz + .02], mirror: false });
    add(rbox(.34, .07, .18, .034), M.black, { at: [o.wide * .5, dy, dz - .08], mirror: false }); add(rbox(.26, .2, .025, .01), M.gloss, { at: [0, dy - .04, dz - .23], rot: [-.15, 0, 0], mirror: false }); add(rbox(.2, .2, .7, .06), M.black, { at: [0, o.hip - .08, o.front + .16], mirror: false });
    add(new THREE.TorusGeometry(.185, .019, 8, 32), M.black, { at: [o.wide * .5, dy - .06, dz - .33], rot: [-.35, 0, 0], mirror: false }); add(rbox(.33, .06, .03, .014), M.black, { at: [o.wide * .5, dy - .07, dz - .33], rot: [-.35, 0, 0], mirror: false }); add(rbox(.11, .09, .05, .02), M.black, { at: [o.wide * .5, dy - .07, dz - .34], rot: [-.35, 0, 0], mirror: false });
    add(rbox(.2, .075, .035, .015), M.black, { at: [0, o.head + .03, dz - .42], mirror: false });
  };
  // Text on a flat card, or any ready-made mesh
  const text = (str, w, h, at, { rot = [0, 0, 0], ...o } = {}) => { extras.push({ str, w, h, at, rot, o }); };
  const plate = (y, out_ = .012) => { extras.push({ w: .31, h: .155, at: [0, y, atSY(1, y).p.z - out_], rot: [0, Math.PI, 0] }); };

  // One mesh per material, added to body. Identical points are shared, so a dent moves every copy the same way.
  const bake = () => { // [material, positions, normals] for the shell and everything added to it
    for (const side of [1, -1]) {
      const by = new Map(); for (const t of tris) if (t[3]) (by.get(t[3]) || by.set(t[3], []).get(t[3])).push(t);
      for (const [mat, list] of by) { const p = [], n = []; for (const t of list) for (const k of side > 0 ? [0, 1, 2] : [0, 2, 1]) { const i = t[k] * 3; p.push(side * pos[i], pos[i + 1], pos[i + 2]); n.push(side * nor[i], nor[i + 1], nor[i + 2]); } push(typeof mat === 'function' ? mat(side) : mat, p, n); }
    }
    const join = a => { const all = new Float32Array(a.reduce((s, v) => s + v.length, 0)); let i = 0; for (const v of a) { all.set(v, i); i += v.length; } return all; };
    return [...out].map(([mat, { p, n }]) => [mat, join(p), join(n)]);
  };
  const build = (body, m = M, parts = bake()) => {
    for (const [mat, p, n] of parts) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n.slice(), 3)); body.add(new THREE.Mesh(g, mat)); }
    const labels = new Map(); // equal labels share one material, so they become one mesh
    for (const { str, w, h, at, rot, o } of extras) {
      let mesh;
      if (str === undefined) mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m.plate);
      else { const key = str + o.color + o.draw?.name, was = labels.get(key); mesh = was ? new THREE.Mesh(new THREE.PlaneGeometry(w, h), was) : m.label(str, w, h, o); labels.set(key, mesh.material); }
      mesh.position.set(...at); mesh.rotation.set(...rot); body.add(mesh);
    }
  };

  const rEnd = roof.get(1), dz = tail + .12;
  return {
    M, D, S, wall, wide, belt, low, hood, ring, roofEnd: [rEnd.z, rEnd.y], deckEnd: [dz, (D.boot ? curve(D.boot, dz) : belt(dz)) + .03],
    s: toS, at: (s, y, o = 0) => { const q = atSY(s, y); q.p.addScaledVector(q.n, o); return q; }, on: (face, a, b, o = 0) => { const [s, y] = toS(face, a, b), q = atSY(s, y); q.p.addScaledVector(q.n, o); return q; }, over: (x, z, o = 0) => { const q = atXZ(x, z); q.p.addScaledVector(q.n, o); return q; },
    path, cut, add, sweep, ribbon, bar, rim, under, handle, sideMirror, lamp, interior, text, plate, bake, build, mesh: { pos, nor, tris },
  };
}
