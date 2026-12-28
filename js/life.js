// Everything downtown that moves by itself, on one clock: a fixed 60 Hz tick, every fourth physics step.
// Signals, traffic and people run on it, and this draws them.
import * as THREE from 'three';
import { light } from './roads.js';
import { Traffic, MAX, PRIMED } from './traffic.js';
import { PARKED } from './city.js';
import { People, MAXP, PARTS, SIZE, DOLL } from './people.js';
import { carPaint, PAINTS } from './cityscape.js';
import { parkedCar } from './streetcars.js';
import { patch, lit, NIGHT } from './night.js';
import { MOVERS } from './post.js';

const COLORS = [[.3, 0, .001], [.45, .17, 0], [.01, .42, .16]].map(c => new THREE.Color(...c)), OFF = new THREE.Color(0x050505), NEAR = 70; // movers cast shadows this close, in metres

// A material for instanced things that move: each writes its number into alpha, so the smoothing can follow it (post.js)
export const mover = mat => patch(mat, 'mover', s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMover; varying vec2 vMover;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMover=aMover;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMover;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=2.+floor(vMover.x+.5);');
});
// One instanced mesh of movers: filled nearest first, so only the first `close` of them cast shadows
export function crowd(geometry, material, n) {
  const mesh = new THREE.InstancedMesh(geometry, material, n), tag = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2), dent = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); geometry.setAttribute('aMover', tag); geometry.setAttribute('aDent', dent); mesh.setColorAt(0, OFF);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.userData = { tag, dent, close: 0, all: 0 };
  mesh.onBeforeShadow = () => { mesh.count = mesh.userData.close; }; mesh.onAfterShadow = () => { mesh.count = mesh.userData.all; };
  return mesh;
}

// The parked cars' paint, plus their own dent and lamps. aMover.y: 0 as parked, 1 braking, 3 hazard
// lights. Lamps at the dented end are broken and stay dark
function carMaterial(time) {
  return mover(patch(carPaint(), 'moving', s => {
    s.uniforms.uBlink = time;
    // the dent pushes in and crumples; the normal is taken from two neighbours pushed the same way, so the light shows it
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aDent; varying float vBroke, vHurt;
      float dentAt(vec3 p){ float r=distance(p,aDent.xyz)/(.9+aDent.w*2.), f=max(0.,1.-r*r); return f*f; }
      vec3 dented(vec3 p){ return p-normalize(vec3(aDent.x,0.,aDent.z)+1e-4)*aDent.w*1.4*dentAt(p)*(1.+.5*sin(13.*p.x+7.*p.y)*sin(11.*p.z+9.*p.y)); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      if(aDent.w>0.){ vec3 a=normalize(cross(objectNormal,abs(objectNormal.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), b=cross(objectNormal,a), o=dented(position); objectNormal=normalize(cross(dented(position+a*.05)-o,dented(position+b*.05)-o)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBroke=step(.03,aDent.w)*step(1.,abs(aDent.z))*step(0.,aDent.z*position.z); vHurt=aDent.w>0.?dentAt(position)*min(1.,aDent.w*8.):0.;
      if(aDent.w>0.) transformed=dented(transformed);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBlink; varying float vBroke, vHurt;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=(1.-.6*vHurt)*(vLamp>4.?1.-.85*vBroke:1.); // scuffed paint, dull smashed lamps').replace('*uNight;', `*uNight*(1.-vBroke); if(vLamp>4.&&vBroke<.5){ if(vMover.y>2.5) totalEmissiveRadiance+=vec3(1.,.35,0.)*4.*step(.5,fract(uBlink*1.4)); else if(vLamp>5.5&&vMover.y>.5) totalEmissiveRadiance+=vec3(1.,.03,.015)*mix(1.6,5.,uNight); }`);
  }));
}

// People: rounded low-poly shapes. Corners marked 1 take a second colour (hair, trousers, hand, shoe), 2 are dark (eyes),
// and aPush moves them by the instance's own amount (long hair, the toe of a shoe). aDent carries the second colour
function shape(list) { // [geometry, mark, push(x, y, z) or nothing]
  const pos = [], nor = [], mark = [], push = [];
  for (const [g, k, f] of list) { const q = g.index ? g.toNonIndexed() : g, a = q.attributes.position.array, b = q.attributes.normal.array; for (let i = 0; i < a.length; i += 3) { pos.push(a[i], a[i + 1], a[i + 2]); nor.push(b[i], b[i + 1], b[i + 2]); mark.push(k); push.push(...(f?.(a[i], a[i + 1], a[i + 2]) || [0, 0, 0])); } }
  const g = new THREE.BufferGeometry(); for (const [name, a, n] of [['position', pos, 3], ['normal', nor, 3], ['aMark', mark, 1], ['aPush', push, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n)); return g;
}
const lathe = (pts, n) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
export function bodies() {
  const eye = x => new THREE.OctahedronGeometry(.11).scale(1, 1.2, .5).translate(x, .08, .94);
  return {
    torso: shape([[lathe([[0, -.55], [.7, -.52], [.8, -.34], [.74, -.2]], 8), 1], [lathe([[.74, -.2], [.82, .05], [1, .32], [.86, .46], [.4, .53], [0, .55]], 8), 0]]),
    head: shape([[new THREE.IcosahedronGeometry(1, 1).scale(.92, 1.05, .96), 0], [new THREE.CylinderGeometry(.42, .48, .8, 6, 1, true).translate(0, -1.1, -.05), 0],
      [new THREE.SphereGeometry(1.1, 9, 4, 0, Math.PI * 2, 0, Math.PI * .5).rotateX(-.45).translate(0, .03, -.03), 1, (x, y, z) => z < -.2 && y < .4 ? [0, -1, 0] : null], [eye(.34), 2], [eye(-.34), 2]]),
    limb: shape([[lathe([[0, -1.03], [.72, -.95], [1, -.08], [0, .1]], 6), 0], [new THREE.OctahedronGeometry(1).scale(1.05, .13, 1.15).translate(0, -1.03, 0), 1, (x, y, z) => [0, 0, z > .1 ? .8 : 0]]]),
  };
}
function bodyMaterial() {
  return lit(mover(patch(new THREE.MeshStandardMaterial({ roughness: .85 }), 'body', s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMark; attribute vec3 aPush; attribute vec4 aDent; varying float vMark; varying vec3 vSecond;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMark=aMark; vSecond=aDent.rgb; transformed+=aPush*aDent.w;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMark; varying vec3 vSecond;').replace('#include <color_fragment>', '#include <color_fragment>\nif(vMark>.5) diffuseColor.rgb=vMark<1.5?vSecond:vec3(.012);');
  })));
}
const tones = (...l) => l.map(c => new THREE.Color(c)), SKIN = tones(0xf1c9a5, 0xe3ac82, 0xc68a64, 0xa5714b, 0x7d5036, 0x593827), HAIR = tones(0x17120f, 0x3b2618, 0x6b4a2b, 0xc29a55, 0x8f3b1f, 0xa6a6a3),
  SHIRT = tones(0xff8200, 0xc0392b, 0x2e6fbd, 0xe8e4da, 0x2f8f5b, 0x23252b, 0x8454ad, 0xf2c230, 0x55b0c8, 0xe06a8a), PANTS = tones(0x2c3e5c, 0x1f2024, 0x8a7a5c, 0x4a5568, 0x5b3b2a, 0x41648c), SHOES = tones(0x1a1a1c, 0xe8e8e6, 0x6b4226);
const RADII = [.058, .058, .048, .048, .095, .095, .072, .072]; // arms and legs

export class Life {
  constructor(city, look, car, R, world) {
    this.city = city; this.car = car; this.lamps = look.lamps; this.shown = new Int8Array(this.lamps.list.length).fill(-1); this.clock = 0; this.sub = 0;
    this.traffic = new Traffic(city); this.traffic.physics(R, world); this.time = { value: 0 }; this.root = new THREE.Group(); this.onHorn = null;
    this.traffic.onHorn = c => this.onHorn?.(Math.max(0, 1 - Math.hypot(c.x - this.player.x, c.z - this.player.z) / 70));
    const paint = carMaterial(this.time); this.cars = PARKED.map((p, t) => { const m = crowd(parkedCar(p, t), paint, MAX); this.root.add(m); return m; }); this.paints = PAINTS.map(c => new THREE.Color(c));
    this.people = new People(city, this.traffic); this.people.physics(R, world); this.people.onHit = a => this.onHit?.(a); this.onHit = null; const skin = bodyMaterial(), G = bodies(); this.heads = crowd(G.head, skin, MAXP); this.torsos = crowd(G.torso, skin, MAXP); this.limbs = crowd(G.limb, skin, MAXP * 8); this.root.add(this.heads, this.torsos, this.limbs);
    this.who = new Int16Array(MAXP); this.wfar = new Float32Array(MAXP); this.body = new Float32Array(PARTS * 7); this.S = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.table = { n: 0, ids: new Int16Array(MOVERS), matrix: new Float32Array(16 * MOVERS), radius: new Float32Array(MOVERS) }; // for post.js
    this.player = { x: 0, y: 0, z: 0, fx: 0, fz: 1, hw: 1, hl: 2.4 }; this.view = null;
    this.order = new Int16Array(MAX); this.far = new Float32Array(MAX); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.Qa = new THREE.Quaternion(); this.frustum = new THREE.Frustum(); this.ball = new THREE.Sphere();
  }
  driver() { // the player's car as something in the road
    const p = this.car.body.translation(), q = this.car.body.rotation(), S = this.car.spec, me = this.player, x = 2 * (q.x * q.z + q.w * q.y), z = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(x, z) || 1, mid = (S.nose + S.tail) / 2;
    const v = this.car.body.linvel(); me.vx = v.x; me.vz = v.z; me.colliders = this.car.colliders; me.fx = x / l; me.fz = z / l; me.x = p.x + me.fx * mid; me.z = p.z + me.fz * mid; me.y = p.y - S.com; me.hw = S.half; me.hl = (S.nose - S.tail) / 2; return me;
  }
  step(horn) { if (++this.sub < 4) return; this.sub = 0; this.clock += 1 / 60; const me = this.driver(); this.people.tick(this.clock, me, this.view, horn); this.traffic.tick(this.clock, me, this.view); }
  restart(seed) { this.clock = 0; this.sub = 0; this.traffic.restart(seed); this.people.restart(seed + 1); const me = this.driver(); this.traffic.clear(me.x, me.z, Math.atan2(me.fx, me.fz)); } // timed runs: same traffic, people and lights every time
  clear(x, z, yaw) { this.traffic.clear(x, z, yaw); this.people.clear(); }
  hit(e, dt) { this.traffic.hit(e, dt); } // damage to traffic, from main.js's contact events
  amount(a) { this.traffic.amount = a; this.people.amount = a; if (!a) { for (const c of this.traffic.cars) this.traffic.remove(c); for (const p of this.people.people) this.people.remove(p); this.traffic.extra.length = 0; } }

  draw(alpha, camera, crash = true) { // crash: the crash damage setting
    this.traffic.crash = crash; this.time.value = this.clock;
    this.signals(); const T = this.traffic, table = this.table, c = camera.position, { M, Q, E, V, order, far } = this, k = Math.min(1, (this.sub + alpha) / 4);
    const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; (this.view ||= {}).x = c.x; this.view.z = c.z; this.view.dx = -e[8] / l; this.view.dz = -e[10] / l;
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let n = 0; for (const o of T.cars) { if (!o.on) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); this.ball.center.set(o.x, o.y, o.z); this.ball.radius = o.hl + .5; if (d > 45 && !this.frustum.intersectsSphere(this.ball)) continue; let i = n++; while (i && far[i - 1] > d) { far[i] = far[i - 1]; order[i] = order[i - 1]; i--; } far[i] = d; order[i] = o.id; } // nearest first
    for (const m of this.cars) m.userData.all = m.userData.close = 0;
    table.n = 0;
    for (let i = 0; i < n; i++) { const o = T.cars[order[i]], m = this.cars[o.type], u = m.userData, at = u.all++;
      V.set(o.px + (o.x - o.px) * k, o.py + (o.y - o.py) * k, o.pz + (o.z - o.pz) * k); M.compose(V, Q.copy(o.pq).slerp(this.Qa.copy(o.q), k), this.one);
      if (!crash) o.dent.depth = 0; const D = o.dent; u.dent.setXYZW(at, D.x, D.y, D.z, D.depth);
      m.setMatrixAt(at, M); m.setColorAt(at, this.paints[Math.floor(o.tint * this.paints.length)]); u.tag.setXY(at, o.id, o.state > PRIMED ? 3 : o.braking ? 1 : 0); if (far[i] < NEAR) u.close = at + 1;
      M.toArray(table.matrix, o.id * 16); table.radius[o.id] = o.hl + .6; table.ids[table.n++] = o.id; }
    for (const m of this.cars) { m.count = m.userData.all; if (m.count) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.userData.tag.needsUpdate = m.userData.dent.needsUpdate = true; }
    this.drawPeople(k, c);
  }
  drawPeople(k, c) {
    const list = this.people.people, { V, Q, M, S, far = this.wfar, who, body, heads, torsos, limbs, table } = this; let n = 0;
    for (const p of list) { if (!p.on) continue; const d = Math.hypot(p.x - c.x, p.z - c.z); this.ball.center.set(p.x, p.y + 1, p.z); this.ball.radius = 1.5; if (d > 140 || (d > 12 && !this.frustum.intersectsSphere(this.ball))) continue; let i = n++; while (i && this.wfar[i - 1] > d) { this.wfar[i] = this.wfar[i - 1]; who[i] = who[i - 1]; i--; } this.wfar[i] = d; who[i] = p.id; } // nearest first
    let close = 0;
    for (let i = 0; i < n; i++) { const p = list[who[i]], Z = SIZE(p), x = p.px + (p.x - p.px) * k, y = p.py + (p.y - p.py) * k, z = p.pz + (p.z - p.pz) * k, yaw = p.pyaw + Math.atan2(Math.sin(p.yaw - p.pyaw), Math.cos(p.yaw - p.pyaw)) * k;
      this.people.shape(p, x, y, z, yaw, p.pphase + (p.phase - p.pphase) * k, this.clock, body); const id = MAX + p.id, flung = p.state === DOLL && MAX + MAXP + p.doll.slot * PARTS; if (this.wfar[i] < NEAR) close = i + 1; // a ragdoll's parts each move their own way
      const put = (mesh, at, part, sx, sy, sz, len, first, second, w) => { const o = part * 7; Q.set(body[o + 3], body[o + 4], body[o + 5], body[o + 6]); V.set(0, len / 2, 0).applyQuaternion(Q); V.x += body[o]; V.y += body[o + 1]; V.z += body[o + 2]; mesh.setMatrixAt(at, M.compose(V, Q, S.set(sx, sy, sz))); mesh.setColorAt(at, first); const u = mesh.userData; u.dent.setXYZW(at, second.r, second.g, second.b, w); u.tag.setXY(at, flung ? flung + part : id, 0); if (flung) { M.compose(V.set(body[o], body[o + 1], body[o + 2]), Q, this.one).toArray(table.matrix, (flung + part) * 16); table.radius[flung + part] = .6; table.ids[table.n++] = flung + part; } };
      const skin = SKIN[p.skin], shirt = SHIRT[p.shirt], pants = PANTS[p.pants], sleeve = p.sleeves ? shirt : skin, hr = Z.head;
      put(torsos, i, 0, .21 * p.w, Z.torso * 1.04, .13 * p.w, 0, shirt, pants, 0); put(heads, i, 1, hr, hr, hr, 0, skin, HAIR[p.hair], p.long ? 1 : 0);
      for (let j = 0; j < 8; j++) { const len = j < 2 ? Z.uarm : j < 4 ? Z.farm : j < 6 ? Z.thigh : Z.shin, r = RADII[j] * p.w;
        put(limbs, i * 8 + j, 2 + j, r, len, r, len, j < 2 ? shirt : j < 4 ? sleeve : j < 6 ? pants : p.shorts ? skin : pants, j < 2 ? sleeve : j < 4 ? skin : j < 6 ? (p.shorts ? skin : pants) : SHOES[p.shoe], j > 5 ? 1 : 0); }
      if (!flung) { M.compose(V.set(x, y + .9, z), Q.setFromAxisAngle(this.up, yaw), this.one).toArray(table.matrix, id * 16); table.radius[id] = 1.4; table.ids[table.n++] = id; }
    }
    for (const [m, per] of [[heads, 1], [torsos, 1], [limbs, 8]]) { m.count = m.userData.all = n * per; m.userData.close = close * per; if (n) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.userData.tag.needsUpdate = m.userData.dent.needsUpdate = true; }
  }
  signals() { // lenses are rewritten only when a light changes
    const { mesh, list } = this.lamps; let changed = false;
    for (let i = 0; i < list.length; i++) { const q = list[i], now = light(q.junction, q.group, this.clock); if (now === this.shown[i]) continue; this.shown[i] = now; changed = true; for (let k = 0; k < 6; k++) mesh.setColorAt(q.first + k, k % 3 === 2 - now ? COLORS[2 - k % 3] : OFF); } // red on top
    if (changed) mesh.instanceColor.needsUpdate = true;
  }
}
