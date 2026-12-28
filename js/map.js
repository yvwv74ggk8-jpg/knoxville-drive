// The corner map and the full map, drawn from the same street and building data as the city.
import { Router } from './route.js';
import { CEMETERY, nearest } from './places.js';

const INK = '#1d2b26';
// Label, then a building name from the map data, a spot (x, z), the building closest to a spot, or one of the city's own spots. Earlier ones win when labels would overlap.
export const LANDMARKS = [
  ['Neyland Stadium'], ['Sunsphere', 'sunsphere'], ['Fort Sanders Regional Medical Center'], ['Pat Summitt Statue', 'statue'], ['Home Federal Bank'], ['Torchbearer Hall', 'Torchbearer Residence Hall'], ['Tennessee Theatre'], ['Market Square', [-88, -322]], ['Ayres Hall (The Hill)', 'Ayres Hall'], ['Knoxville Convention Center'], ['Old City', [58, -838]], ['Knoxville Museum of Art'],
  ['Women\'s Basketball Hall of Fame'], ['Bijou Theatre'], ['City County Building', 'Knoxville-Knox County Building'], ['Civic Auditorium and Coliseum', 'Knoxville Civic Auditorium/Coliseum'], ['World\'s Fair Park', [-540, 185]], ['Covenant Health Park', [380, -1054]], ['First Tennessee Plaza'], ['Riverview Tower'],
  ['Calhoun\'s on the River', 'Calhoun’s on the River'], ['East Tennessee History Center'], ['Knox County Courthouse'], ['Blount Mansion'], ['James White Fort'], ['Kern\'s Food Hall'], ['L&N Station'], ['Southern Rail Station'], ['Regal Headquarters', 'Regal Cinemas Headquarters'], ['The Mill & Mine'],
  ['Church Street Methodist', 'Church Street United Methodist Church'], ['McClung Museum'], ['Federal Courthouse', 'Howard H. Baker, Jr. United States Courthouse'], ['Lawson McGhee Library'], ['Krutch Park', [-7, -211]], ['Hilton Knoxville'], ['Knoxville Transit Center', 'Knoxville Area Transit Center'], ['Andrew Johnson Building', 'Andrew Johnson Hotel'],
  ['State Street Garage', 'State Street Parking Garage'], ['Thompson-Boling Arena'], ['Knoxville National Cemetery', CEMETERY.centre], ['Holston Gases', [-1450, -1800, 'building']], ['Coastal Supply', [-1104, -1674, 'building']], ['Fenco Supply', [-951, -1586, 'building']],
  ['Emporium Building'], ['Candy Factory'], ['Andy Holt Tower'], ['Hoskins Library'], ['Visitors Center', 'Visit Knoxville Visitors Center'], ['Immaculate Conception Church', 'Immaculate Conception Catholic Church'], ['Marriott Knoxville'], ['Medical Arts Building'], ['Regal Riviera', 'Regal Riviera Stadium 8'], ['The Pilot Light'],
];
export function landmarks(city) {
  const [sx, sz, ax, az] = city.stadium, door = { x: sx + ax * 125, z: sz + az * 125 }; // the way in is on the river side
  return LANDMARKS.map(([label, at = label]) => { const p = Array.isArray(at) ? at : typeof city[at]?.[0] === 'number' ? city[at] : city.places[at]; if (!p) throw new Error('No such place on the map: ' + at); return { label, x: p[0], z: p[1], b: p[2] === 'building' ? nearest(city, p[0], p[1]) : p[2] ?? -1, door: label === 'Neyland Stadium' ? door : null }; });
}

export class CityMap {
  constructor(city) {
    this.city = city; this.marks = landmarks(city); const star = new Set(this.marks.map(m => m.b));
    // ground colours, one dot per metre
    const { mx, mz, x0, z0 } = city, c = this.base = document.createElement('canvas'); c.width = mx; c.height = mz; const g = c.getContext('2d'), im = g.createImageData(mx, mz), px = new Uint32Array(im.data.buffer), rgb = h => 0xff000000 | (h & 255) << 16 | h & 0xff00 | h >> 16, kinds = [0xe4e0d3, 0xc3d3a4, 0xd2cfc6, 0xdccdb6].map(rgb), water = rgb(0x8fb9cf);
    for (let j = 0, k = 0; j < mz; j++) for (let i = 0; i < mx; i++, k++) px[k] = city.D.mask[k] & 8 || city.ground(x0 + i + .5, z0 + j + .5) < -.15 ? water : kinds[city.D.mask[k] & 3]; g.putImageData(im, 0, 0);
    this.plain = new Path2D(); this.star = new Path2D(); for (const [i, b] of city.buildings.entries()) { const p = star.has(i) ? this.star : this.plain; b.p.forEach((q, k) => k ? p.lineTo(...q) : p.moveTo(...q)); p.closePath(); }
    this.roads = new Map(); for (const r of city.roads) { const w = Math.round(r.half * 2); if (!this.roads.has(w)) this.roads.set(w, { w, minor: new Path2D(), major: new Path2D() }); const p = this.roads.get(w)[r.rank > 3 ? 'major' : 'minor']; r.p.forEach((q, k) => k ? p.lineTo(q.x, q.z) : p.moveTo(q.x, q.z)); }
    const best = new Map(); for (const r of city.roads) { if (!r.name || r.rank < 3 || r.link) continue; for (let i = 0; i + 6 < r.p.length; i += 3) { const a = r.p[i], b = r.p[i + 6], l = Math.hypot(b.x - a.x, b.z - a.z), m = r.p[i + 3], s = l + r.rank * 8 - Math.hypot(m.x, m.z) * .03; if (!best.has(r.name) || best.get(r.name).s < s) best.set(r.name, { s, rank: r.rank, x: m.x, z: m.z, a: Math.atan((b.z - a.z) / ((b.x - a.x) || 1e-6)) }); } }
    this.names = [...best].map(([label, o]) => ({ label: label.replace(/ (Southwest|Southeast|Northwest|Northeast)$/, ''), ...o })).sort((a, b) => b.rank - a.rank || b.s - a.s);
    { const k = 1.25, c = this.sheet = document.createElement('canvas'); c.width = mx * k; c.height = mz * k; const g = c.getContext('2d'); g.scale(k, k); g.translate(-x0, -z0); this.land(g, .62, true); } // drawn once, so the corner map stays cheap while driving
    this.view = { x: 0, z: 0, s: 1 }; this.route = new Router(city);
    this.water = this.wetSpots();
  }
  wetSpots() { // places along the river with room for its name
    const { city } = this, out = []; for (let x = city.x0 + 50; x < city.x1 - 10; x += 60) { let a = null, best = null; for (let z = city.z0 + 30; z < city.z1; z += 10) { const wet = city.ground(x, z) < -.3; if (wet && a === null) a = z; if ((!wet || z > city.z1 - 20) && a !== null) { if (!best || z - a > best[1] - best[0]) best = [a, z]; a = null; } } if (best && best[1] - best[0] > 90) { const mid = (best[0] + best[1]) / 2; out.push({ x, z: mid }); } }
    return out.map((p, i) => { const q = out[i + 1] || out[i - 1] || p; return { ...p, a: Math.atan((q.z - p.z) / ((q.x - p.x) || 1)) }; });
  }
  land(g, s, minor) { // everything but the words, in metres
    const { base, city } = this; g.imageSmoothingEnabled = true; g.drawImage(base, city.x0, city.z0); g.lineJoin = g.lineCap = 'round';
    g.fillStyle = '#c4b9a6'; g.fill(this.plain); g.fillStyle = '#e98a35'; g.fill(this.star); g.strokeStyle = '#9d4f10'; g.lineWidth = 1 / s; g.stroke(this.star);
    for (const pass of [0, 1]) for (const k of minor ? ['minor', 'major'] : ['major']) for (const r of this.roads.values()) { g.strokeStyle = pass ? (k === 'major' ? '#fff6d8' : '#ffffff') : '#8f8a7c'; g.lineWidth = Math.max(r.w, 1.6 / s) + (pass ? 0 : 1.6 / s); g.stroke(r[k]); }
  }
  // Where every name goes, worked out once for the whole map. Each keeps one fixed place beside its dot and a zoom level
  // from which it shows, so moving the map never shuffles names and zooming in only adds more.
  layout(size) {
    if (this.plan?.size === size) return this.plan; const g = document.createElement('canvas').getContext('2d'), F = 'Overpass, Arial, sans-serif', plan = this.plan = { size, list: [] }, steps = Array.from({ length: 34 }, (_, i) => 4 * Math.pow(.9, i)), placed = [];
    const place = (o, spots, w, h, pad = 0) => { let win = null; for (const [dx, dy] of spots) { let min = null; for (const s of steps) { const X = o.x * s + dx, Y = o.z * s + dy; if (placed.some(q => q.min <= s && Math.abs(q.x * s + q.dx - X) < (q.w + w) / 2 + (pad && q.pad ? pad : 0) && Math.abs(q.z * s + q.dy - Y) < (q.h + h) / 2)) break; min = s; } if (min !== null && (!win || min < win.min * .8)) win = { ...o, dx, dy, w, h, min, pad }; } if (win) { placed.push(win); plan.list.push(win); } };
    for (const m of this.marks) placed.push({ x: m.x, z: m.z, dx: 0, dy: 0, w: 12, h: 12, min: .2 });
    g.font = `800 ${size}px ${F}`; for (const m of this.marks) { const w = g.measureText(m.label).width + 10; place({ label: m.label, x: m.x, z: m.z, a: 0, font: g.font, col: INK, halo: 'rgba(250,248,240,.94)', mark: m }, [[0, -size - 2], [0, size + 4], [w / 2 + 8, 0], [-w / 2 - 8, 0]], w, size + 5); }
    const turned = (o, pad) => { const w = g.measureText(o.label).width + 10; place(o, [[0, 0]], Math.abs(Math.cos(o.a)) * w + 14, Math.abs(Math.sin(o.a)) * w + 14, pad); };
    g.font = `italic 800 ${size + 5}px ${F}`; for (const q of this.water) turned({ label: 'Tennessee River', ...q, font: g.font, col: '#20506b', halo: 'rgba(143,185,207,.9)' }, 260);
    g.font = `600 ${size - 1}px ${F}`; for (const q of this.names) turned({ ...q, font: g.font, col: '#4b5a52', halo: 'rgba(250,248,240,.94)' }); return plan;
  }
  text(g, o, x, y) { g.save(); g.translate(x, y); g.rotate(o.a || 0); g.font = o.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = o.halo; g.strokeText(o.label, 0, 1); g.fillStyle = o.col; g.fillText(o.label, 0, 1); g.restore(); }
  dot(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#c4520a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
  line(g, path, k, s, w) { if (!path) return; g.lineJoin = g.lineCap = 'round'; g.beginPath(); path.forEach((p, i) => i < k ? 0 : i === k ? g.moveTo(p.x, p.z) : g.lineTo(p.x, p.z)); g.strokeStyle = '#fff'; g.lineWidth = (w + 4) / s; g.stroke(); g.strokeStyle = '#1767e0'; g.lineWidth = w / s; g.stroke(); }
  flag(g, x, y, k = 1) { g.save(); g.translate(x, y); g.scale(k, k); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-3, -9, -11, -13, -11, -22); g.arc(0, -22, 11, Math.PI, 0); g.bezierCurveTo(11, -13, 3, -9, 0, 0); g.fillStyle = '#1767e0'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(0, -22, 4.5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.restore(); }
  arrow(g, x, y, a, k) { g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fillStyle = '#ff5a00'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.restore(); }
  size(cv) { const d = Math.min(devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); } return [W, H, d]; }
  // Corner map: turns so the way you are driving is up. Heading 0 faces south (+z).
  mini(cv, car, yaw, speed) {
    const { x, z } = car, [W, H, d] = this.size(cv), g = cv.getContext('2d'), s = .62 - Math.min(.27, speed * .007), cx = W / 2, cy = H * .62, a = Math.PI + yaw, c = Math.cos(a), n = Math.sin(a), { path, goal, k } = this.route;
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#e4e0d3'; g.fillRect(0, 0, W, H); g.save(); g.translate(cx, cy); g.rotate(a); g.scale(s, s); g.translate(-x, -z); g.drawImage(this.sheet, this.city.x0, this.city.z0, this.city.mx, this.city.mz); if (path) this.line(g, [car, ...path.slice(k + 1)], 0, s, 6); g.restore();
    const to = (X, Z) => { const u = (X - x) * s, v = (Z - z) * s; return [cx + u * c - v * n, cy + u * n + v * c]; }, far = m => Math.hypot(m.x - x, m.z - z); let near = null;
    for (const m of this.marks) { this.dot(g, ...to(m.x, m.z), 4); const f = far(m); if (f < 110 && (!near || f < far(near))) near = m; } if (this.near && far(this.near) < 130 && near && far(this.near) < far(near) + 20) near = this.near; this.near = near; // only the closest place is named, and it keeps its name until another is clearly closer
    if (near) { const o = { label: near.label, font: '800 13px Overpass, Arial, sans-serif', col: INK, halo: 'rgba(250,248,240,.94)' }; g.font = o.font; const w = g.measureText(o.label).width / 2 + 6, [X, Y] = to(near.x, near.z); if (X > 0 && X < W && Y > 0 && Y < H) this.text(g, o, Math.max(w, Math.min(W - w, X)), Math.max(12, Math.min(H - 12, Y - 14))); }
    if (goal) { const [X, Y] = to(goal.x, goal.z); this.flag(g, Math.max(14, Math.min(W - 14, X)), Math.max(34, Math.min(H - 4, Y)), .85); } this.arrow(g, cx, cy, 0, .95);
    const r = Math.min(cx, H / 2) - 12, nx = cx + n * r, ny = H / 2 - c * r; g.beginPath(); g.arc(nx, ny, 9, 0, 7); g.fillStyle = 'rgba(16,22,20,.85)'; g.fill(); g.fillStyle = '#fff'; g.font = '800 12px Overpass, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 1);
  }
  pick(px, py, W, H) { // what is under a click: a named place if the click is on its dot or name, else that spot
    const v = this.view, sx = X => W / 2 + (X - v.x) * v.s, sy = Z => H / 2 + (Z - v.z) * v.s; let best = null, bd = 24;
    for (const m of this.marks) { const d = Math.hypot(sx(m.x) - px, sy(m.z) - py); if (d < bd) { bd = d; best = m; } }
    if (!best) best = this.plan?.list.find(o => o.mark && o.min <= v.s && Math.abs(sx(o.x) + o.dx - px) < o.w / 2 && Math.abs(sy(o.z) + o.dy - py) < o.h / 2)?.mark;
    if (best) return { ...best, mark: true }; const { city } = this, x = v.x + (px - W / 2) / v.s, z = v.z + (py - H / 2) / v.s; if (x < city.x0 || x > city.x1 || z < city.z0 || z > city.z1) return null; const n = city.road(x, z, null, 2); return { x, z, label: n?.r.name || 'Waypoint' };
  }
  open(x, z, W, H) { const k = Math.min(W / this.city.mx, H / this.city.mz); this.view = { x, z, s: Math.max(k, .8) }; }
  move(dx, dz, zoom, W, H, px = W / 2, py = H / 2) { // any spot can be brought to the middle, at any zoom, and the spot under the pointer stays under it
    const v = this.view, { city } = this, was = v.s, all = Math.min(W / city.mx, H / city.mz) * .95; v.s = Math.max(all, Math.min(4, v.s * zoom)); v.x += (px - W / 2) * (1 / was - 1 / v.s) + dx / v.s; v.z += (py - H / 2) * (1 / was - 1 / v.s) + dz / v.s;
    if (v.s < was && v.s < all * 2) { const t = (was - v.s) / (was - all); v.x += ((city.x0 + city.x1) / 2 - v.x) * t; v.z += ((city.z0 + city.z1) / 2 - v.z) * t; } // near the end of zooming out, slide the whole city into view
    v.x = Math.max(city.x0, Math.min(city.x1, v.x)); v.z = Math.max(city.z0, Math.min(city.z1, v.z));
  }
  // The sharp picture of the streets takes a moment to draw, so while the map moves the last one is slid along instead.
  sharp(W, H, d) {
    const v = this.view, c = this.crisp ||= { cv: document.createElement('canvas') }; if (c.x === v.x && c.z === v.z && c.s === v.s && c.W === W && c.H === H) return; Object.assign(c, v, { W, H }); c.cv.width = Math.round(W * d); c.cv.height = Math.round(H * d); const g = c.cv.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#b9b39f'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.scale(v.s, v.s); g.translate(-v.x, -v.z); this.land(g, v.s, v.s > .45);
  }
  // north is up. at: where the pointer or the crosshair is, or null. moving: still being dragged or zoomed
  full(cv, car, yaw, { at = null, cross = false, moving = false } = {}) {
    const [W, H, d] = this.size(cv), g = cv.getContext('2d'); this.move(0, 0, 1, W, H); if (!moving || !this.crisp) this.sharp(W, H, d); const v = this.view, c = this.crisp, k0 = v.s / c.s, to = (X, Z) => [W / 2 + (X - v.x) * v.s, H / 2 + (Z - v.z) * v.s], { path, goal, k } = this.route;
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#b9b39f'; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H / 2); g.scale(v.s, v.s); g.translate(-v.x, -v.z); if (moving) g.drawImage(this.sheet, this.city.x0, this.city.z0, this.city.mx, this.city.mz);
    if (!moving || (k0 > .7 && k0 < 1.5)) g.drawImage(c.cv, c.x - c.W / 2 / c.s, c.z - c.H / 2 / c.s, c.W / c.s, c.H / c.s); if (path) this.line(g, [car, ...path.slice(k + 1)], 0, v.s, 7); g.restore();
    for (const m of this.marks) this.dot(g, ...to(m.x, m.z), v.s < .5 ? 4 : 5.5); for (const o of this.layout(W < 700 ? 13 : 16).list) if (o.min <= v.s) { const [x, y] = to(o.x, o.z), X = x + o.dx, Y = y + o.dy; if (X > -o.w && X < W + o.w && Y > -o.h && Y < H + o.h) this.text(g, o, X, Y); }
    if (goal) this.flag(g, ...to(goal.x, goal.z), 1.3); this.arrow(g, ...to(car.x, car.z), Math.PI - yaw, 1.6);
    const hit = at && this.pick(...at, W, H); if (hit) { // names what a click here would choose
      const [x, y] = hit.mark ? to(hit.x, hit.z) : at; if (hit.mark) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.lineWidth = 4; g.strokeStyle = '#1767e0'; g.stroke(); this.dot(g, x, y, 6); }
      if (hit.mark || cross) { g.font = '800 16px Overpass, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(hit.label).width + 24, X = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, x)), Y = y < 90 ? y + 38 : y - 38; g.fillStyle = '#1767e0'; g.beginPath(); g.roundRect(X - w / 2, Y - 16, w, 32, 8); g.fill(); g.fillStyle = '#fff'; g.fillText(hit.label, X, Y + 2); }
    }
    if (cross) { g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(W / 2 + a * 7, H / 2 + b * 7); g.lineTo(W / 2 + a * 20, H / 2 + b * 20); } g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 7; g.stroke(); g.strokeStyle = '#1767e0'; g.lineWidth = 3.5; g.stroke(); }
    return hit;
  }
}
