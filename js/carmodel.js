// Puts a car together: its body from the kit, the aero parts, wheels and lights. Heights are from the road; the group is shifted so its origin is the centre of mass.
import * as THREE from 'three';
import { lit } from './night.js';
import { CARS } from './vehicle.js';
import { kitBody, materials } from './carbody.js';
import { buildWheels } from './carwheels.js';
import * as escalade from './cars/escalade.js';
import * as is350 from './cars/is350.js';
import * as terrain from './cars/terrain.js';
const KIT = { escalade, is350, terrain };
const label = (text, w, h, { color = '#e8ebee', back = null, font = '800 92px Overpass, sans-serif', draw } = {}) => { // lettering on a flat piece, facing +z
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d'); if (back) { g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); }
  if (draw) draw(g, c.width, c.height); else { g.font = font; const k = Math.min(500 / g.measureText(text).width, c.height / 96); g.translate(256, c.height / 2); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 0, 6); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: draw ? .08 : .3, roughness: .4, transparent: !back, polygonOffset: true, polygonOffsetFactor: -2 }));
};

// Bakes each piece's placement into its points, so everything under body is in body space, and makes one mesh per material.
function weld(body) {
  const by = new Map();
  for (const m of [...body.children]) {
    m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry; g.applyMatrix4(m.matrix);
    (by.get(m.material) || by.set(m.material, []).get(m.material)).push(g); body.remove(m);
  }
  for (const [mat, list] of by) {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const all = new Float32Array(list.reduce((n, p) => n + p.attributes.position.count * size, 0)); let o = 0;
      for (const p of list) { if (p.attributes[name]) all.set(p.attributes[name].array, o); o += p.attributes.position.count * size; }
      g.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    body.add(new THREE.Mesh(g, mat));
  }
}

export function buildCar(id, color = CARS[id].color, tyre = 'street', mods = {}) {
  const S = CARS[id], NOSE = S.nose, TAIL = S.tail;
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = -S.com; root.add(body);
  const car = KIT[id], M = materials(color), paint = M.paint;
  paint.shadowSide = THREE.FrontSide;
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: .28, metalness: .95, side: THREE.DoubleSide });
  const GLOW = { head: [0xffffff, 0xfff2d8, 1.6], tail: [0x5a0606, 0xff1208, .7], rev: [0xd4d8dc, 0xffffff, 0] }, glow = k => new THREE.MeshStandardMaterial({ color: GLOW[k][0], emissive: GLOW[k][1], emissiveIntensity: GLOW[k][2] });
  const lights = [], light = (kind, side) => (lights.find(l => l.kind === kind && l.side === side) || lights[lights.push({ kind, side, mesh: null, mat: glow(kind), broken: false }) - 1]).mat; // side: 1 left (+x), -1 right, 0 centre

  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#f4f6f2'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#1c4f8f'; g.font = '700 26px Overpass, sans-serif'; g.textAlign = 'center'; g.fillText('TENNESSEE', 128, 32); g.font = '800 62px Overpass, sans-serif'; g.fillText('KNX 865', 128, 98);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const plateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: .5 });

  const box = (w, h, d, x, y, z, m, rx = 0, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); body.add(o); return o; };
  const K = kitBody(id, car, S, Object.assign(M, { plate: plateMat, label }), light, body);
  // Aero parts, shaped to follow this car's own bumpers and sills
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0x0b0c0e, roughness: .75, clearcoat: .12, clearcoatRoughness: .4, side: THREE.DoubleSide }), { wide, low } = K, arch = car.data.arch.half;
  const sheet = (pts, t, y, m = carbon, tilt = 0, turn = 0) => { // a flat sheet cut to [x, z] points. tilt raises its back edge about turn
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1] - turn))), { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2 + tilt).translate(0, y, turn), o = new THREE.Mesh(g, m); body.add(o); return o; };
  const { splitter = 0, canards = 0, skirt = 0, diffuser = 0, wing = 0 } = mods, steps = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  if (splitter) {
    const out = splitter > 1 ? .12 : .055, y = low(NOSE) + .002;
    const ring = K.ring(low(NOSE) + .03, S.front + arch + .04, NOSE, 12), edge = ring.map(([x, z], i) => { const [ax, az] = ring[Math.max(0, i - 1)], [bx, bz] = ring[Math.min(12, i + 1)], l = Math.hypot(bx - ax, bz - az), k = out * Math.min(1, i / 5) / l; return [x && x + (bz - az) * k, z + (ax - bx) * k]; });
    sheet([...edge, ...edge.map(([x, z]) => [-x, z]).reverse()], .022, y);
    if (splitter > 1) for (const s of [1, -1]) { const foot = new THREE.Vector3(s * .36, y + .015, NOSE + .04), top = K.on('front', .36, y + .17, -.006).p; top.x = foot.x; // the stay runs from the splitter into the bumper
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, foot.distanceTo(top), 8), metal); rod.position.lerpVectors(foot, top, .5); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.sub(foot).normalize()); body.add(rod); const [x, z] = edge[6]; box(.014, .10, .26, s * (x - .005), y + .035, z - .10, carbon, 0, s * .12); }
  }
  for (let k = 0; k < canards; k++) for (const s of [1, -1]) {
    const a = NOSE - .12, b = Math.max(NOSE - .52, S.front + arch + .03), zs = steps(a, b, 8), y = low(NOSE) + .17 + k * .115; // widest at the back, like a small ramp
    sheet([...zs.map(z => [s * (wide(z) - .05), z]), ...zs.map((z, i) => [s * (wide(z) + .015 + .10 * (i / 8) ** .7 - k * .015), z]).reverse()], .014, y, carbon, .26, (a + b) / 2);
  }
  if (skirt) {
    const zs = steps(S.rear + arch + .05, S.front - arch - .05), out = skirt > 1 ? .10 : .045, y = low(0) - .01, at = z => Math.max(wide(z), id === 'escalade' ? 1.045 : 0);
    for (const s of [1, -1]) { sheet([...zs.map(z => [s * (wide(z) - .16), z]), ...zs.map(z => [s * (at(z) + out), z]).reverse()], .02, y - .03); box(.03, .085, zs[12] - zs[0], s * (at(0) - .01), y, (zs[0] + zs[12]) / 2, carbon); if (skirt > 1) box(.014, .16, .30, s * (at(zs[1]) + out - .01), y + .03, zs[0] + .16, carbon); }
  }
  if (diffuser) {
    const race = diffuser > 1, half = race ? .47 : .43, front = TAIL + .55, back = TAIL - (race ? .16 : .05), y = low(TAIL + .4) - .10, up = race ? .24 : .17, n = race ? 6 : 4;
    sheet([[-half, front], [half, front], [half, back], [-half, back]], .018, y + (front - TAIL) * Math.tan(up) , carbon, up, TAIL);
    for (let k = 0; k < n; k++) box(.014, race ? .15 : .11, front - back - .06, half * (k / (n - 1) * 2 - 1), y + (front - TAIL) * Math.tan(up) / 2 - .01, (front + back) / 2, carbon, up);
  }
  if (wing) {
    const suv = S.top > 1.5, deck = suv ? K.roofEnd : K.deckEnd, half = suv ? .70 : .64;
    if (wing === 1) { // a lip on the boot, or a longer roof edge on the tall cars
      const zs = steps(-half, half, 14), bow = x => (x / half) ** 2 * .07; sheet([...zs.map(x => [x, deck[0] + .10 + bow(x)]), ...zs.map(x => [x, deck[0] - (suv ? .24 : .11) + bow(x)]).reverse()], .026, deck[1] + (suv ? .035 : .075), paint, suv ? .10 : .30, deck[0]);
      if (!suv) box(1.16, .10, .05, 0, deck[1] + .005, deck[0] - .02, paint); else for (const s of [1, -1]) box(.03, .06, .22, s * (half - .03), deck[1] - .005, deck[0] - .12, paint);
    } else {
      const span = suv ? 1.56 : 1.62, y = deck[1] + (suv ? .24 : .34), z = suv ? deck[0] + .10 : TAIL + .06, chord = .30, foil = new THREE.Shape(); // an upside-down aircraft wing
      foil.moveTo(chord * .5, 0); foil.bezierCurveTo(chord * .48, .02, chord * .1, .012, -chord * .5, .034); foil.bezierCurveTo(-chord * .1, -.030, chord * .40, -.055, chord * .5, 0);
      const g = new THREE.ExtrudeGeometry(foil, { depth: span, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -span / 2).rotateY(-Math.PI / 2), w = new THREE.Mesh(g, carbon); w.position.set(0, y, z); w.rotation.x = .13; body.add(w);
      for (const s of [1, -1]) { box(.012, .17, chord + .06, s * span / 2, y - .015, z, carbon); const h = y - deck[1] + .05, post = box(.016, h, .13, s * .40, deck[1] - .05 + h / 2, z + .035, carbon, -.12); post.castShadow = true; }
    }
  }
  const wheels = buildWheels(id, S, tyre); for (const w of wheels) root.add(w.hub);
  weld(body);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; for (const m of [o.material].flat()) if (m.isMeshStandardMaterial) lit(m); } });
  for (const m of body.children) m.castShadow = [paint, M.black, carbon].includes(m.material); // trim, badges and lamps lie inside the body's own shadow
  for (const w of wheels) w.hub.traverse(o => { if (o.isMesh) o.castShadow = o === w.spin.children[0].children[0]; }); // the tyre's shadow covers the rim and caliper
  body.traverse(o => { if (o.isMesh && o.material.transparent && o.material.opacity < 1) { o.castShadow = o.receiveShadow = false; o.renderOrder = 3.5; } }); // see-through glass, after the road paint and shade
  for (const l of lights) l.mesh = body.children.find(m => m.material === l.mat);
  const shine = v => { for (const l of lights) l.mat.emissiveIntensity = l.broken ? 0 : v[l.kind]; };
  return { root, body, wheels, paint, lights, shine };
}
