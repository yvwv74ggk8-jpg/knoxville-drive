// Everything downtown that moves by itself, on one clock: a fixed 60 Hz tick, every fourth physics step.
// Signals and traffic run on it, and this draws them.
import * as THREE from 'three';
import { light } from './roads.js';
import { Traffic, MAX, PRIMED } from './traffic.js';
import { PARKED } from './city.js';
import { carPaint, PAINTS } from './cityscape.js';
import { parkedCar } from './streetcars.js';
import { patch, NIGHT } from './night.js';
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

export class Life {
  constructor(city, look, car, R, world) {
    this.city = city; this.car = car; this.lamps = look.lamps; this.shown = new Int8Array(this.lamps.list.length).fill(-1); this.clock = 0; this.sub = 0;
    this.traffic = new Traffic(city); this.traffic.physics(R, world); this.time = { value: 0 }; this.root = new THREE.Group(); this.onHorn = null;
    this.traffic.onHorn = c => this.onHorn?.(Math.max(0, 1 - Math.hypot(c.x - this.player.x, c.z - this.player.z) / 70));
    const paint = carMaterial(this.time); this.cars = PARKED.map((p, t) => { const m = crowd(parkedCar(p, t), paint, MAX); this.root.add(m); return m; }); this.paints = PAINTS.map(c => new THREE.Color(c));
    this.table = { n: 0, ids: new Int16Array(MOVERS), matrix: new Float32Array(16 * MOVERS), radius: new Float32Array(MOVERS) }; // for post.js
    this.player = { x: 0, y: 0, z: 0, fx: 0, fz: 1, hw: 1, hl: 2.4 }; this.view = null;
    this.order = new Int16Array(MAX); this.far = new Float32Array(MAX); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.Qa = new THREE.Quaternion(); this.frustum = new THREE.Frustum(); this.ball = new THREE.Sphere();
  }
  driver() { // the player's car as something in the road
    const p = this.car.body.translation(), q = this.car.body.rotation(), S = this.car.spec, me = this.player, x = 2 * (q.x * q.z + q.w * q.y), z = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(x, z) || 1, mid = (S.nose + S.tail) / 2;
    const v = this.car.body.linvel(); me.vx = v.x; me.vz = v.z; me.colliders = this.car.colliders; me.fx = x / l; me.fz = z / l; me.x = p.x + me.fx * mid; me.z = p.z + me.fz * mid; me.y = p.y - S.com; me.hw = S.half; me.hl = (S.nose - S.tail) / 2; return me;
  }
  step() { if (++this.sub < 4) return; this.sub = 0; this.clock += 1 / 60; this.traffic.tick(this.clock, this.driver(), this.view); }
  restart(seed) { this.clock = 0; this.sub = 0; this.traffic.restart(seed); const me = this.driver(); this.traffic.clear(me.x, me.z, Math.atan2(me.fx, me.fz)); } // timed runs: same traffic and lights every time
  clear(x, z, yaw) { this.traffic.clear(x, z, yaw); }
  hit(e, dt) { this.traffic.hit(e, dt); } // damage to traffic, from main.js's contact events
  amount(a) { this.traffic.amount = a; if (!a) for (const c of this.traffic.cars) this.traffic.remove(c); }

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
  }
  signals() { // lenses are rewritten only when a light changes
    const { mesh, list } = this.lamps; let changed = false;
    for (let i = 0; i < list.length; i++) { const q = list[i], now = light(q.junction, q.group, this.clock); if (now === this.shown[i]) continue; this.shown[i] = now; changed = true; for (let k = 0; k < 6; k++) mesh.setColorAt(q.first + k, k % 3 === 2 - now ? COLORS[2 - k % 3] : OFF); } // red on top
    if (changed) mesh.instanceColor.needsUpdate = true;
  }
}
