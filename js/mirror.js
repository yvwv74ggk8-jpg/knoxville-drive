// Real reflections in the river and the ponds: the city is drawn once more, upside down through the water's surface, at low
// size, and only while some water can actually be seen.
import * as THREE from 'three';
import { NIGHT, patch } from './night.js';

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1), U = { map: { value: blank }, res: { value: new THREE.Vector2(1, 1) }, plane: { value: 0 }, on: { value: 0 } };
export const reflective = mat => patch(mat, 'mirror', s => {
  Object.assign(s.uniforms, { uMir: U.map, uRes: U.res, uPlane: U.plane, uOn: U.on, uDark: NIGHT });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <project_vertex>', '#include <project_vertex>\nvY=(modelMatrix*vec4(transformed,1.)).y;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY; uniform sampler2D uMir; uniform vec2 uRes; uniform float uPlane,uOn,uDark;').replace('#include <opaque_fragment>', `if(uOn>0.&&abs(vY-uPlane)<.3){ vec3 w=inverseTransformDirection(normal,viewMatrix); vec2 q=gl_FragCoord.xy/uRes; q.x=1.-q.x; float f=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),3.); q+=w.xz*vec2(.10,.22);
      vec3 r=vec3(0.); for(int i=0;i<5;i++) r+=min(texture2D(uMir,q+vec2(0.,float(i-2)*.012)).rgb,vec3(6.)); outgoingLight=mix(outgoingLight,r*.2*mix(.82,1.,uDark),(.10+.72*f)*uOn); }
      #include <opaque_fragment>`);
});

export class Mirror {
  constructor(renderer) { this.r = renderer; this.t = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }); this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(1); this.allowed = true; this.share = .4; this.n = 0; this.seen = -9; this.spots = []; this.P = new THREE.Plane(); this.v = new THREE.Vector3(); this.q = new THREE.Vector4(); this.c = new THREE.Vector4(); }
  size(w, h) { this.t.setSize(Math.max(2, w * this.share | 0), Math.max(2, h * this.share | 0)); U.res.value.set(w, h); }
  place(city) { // points on the water to look for
    this.spots = []; U.on.value = 0; this.seen = -9; if (!city) return; const { nx, nz, cell, x0, z0, G } = city;
    for (let j = 0; j <= nz; j += 5) for (let i = 0; i <= nx; i += 5) if (G[j * (nx + 1) + i] < -.6) this.spots.push({ x: x0 + i * cell, y: 0, z: z0 + j * cell, far: 1100 });
    for (const [p, y] of city.ponds) for (const k of [0, .5]) for (const q of p) { const m = p.reduce((s, a) => [s[0] + a[0] / p.length, s[1] + a[1] / p.length], [0, 0]); this.spots.push({ x: m[0] + (q[0] - m[0]) * k, y, z: m[1] + (q[1] - m[1]) * k, far: 170 }); }
  }
  look(camera, time, clear) { // is any water in view? tries a few points each time
    const c = camera.position, v = this.v; let best = null; const near = this.spots.filter(s => { const d = Math.hypot(s.x - c.x, s.z - c.z); if (d > s.far || c.y < s.y + .2) return false; v.set(s.x, s.y, s.z).project(camera); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; });
    for (let k = 0; k < Math.min(16, near.length); k++) { const s = near[near.length <= 16 ? k : Math.floor(Math.random() * near.length)]; if ((!best || s.y > best.y) && clear(c, s)) best = s; }
    if (best) { this.seen = time; U.plane.value = best.y; }
  }
  render(scene, camera, time, clear) {
    if (!this.allowed || !this.spots.length) { U.on.value = 0; return; }
    if (this.n++ % 8 === 0) this.look(camera, time, clear); const want = time - this.seen < 1.2 ? 1 : 0; U.on.value += (want - U.on.value) * .15; if (U.on.value < .02) { U.on.value = 0; return; }
    const y = U.plane.value, m = this.cam, r = this.r; camera.updateMatrixWorld(); // flip the camera under the surface
    m.position.copy(camera.position); m.position.y = 2 * y - camera.position.y; const d = camera.getWorldDirection(this.v); d.y = -d.y; const u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); u.y = -u.y; m.up.copy(u); m.lookAt(d.add(m.position)); m.updateMatrixWorld(); m.projectionMatrix.copy(camera.projectionMatrix);
    const e = m.projectionMatrix.elements; e[8] *= -1; // the picture comes out left to right, which the shader turns back
    this.P.set(new THREE.Vector3(0, 1, 0), -y - .02).applyMatrix4(m.matrixWorldInverse); this.c.set(...this.P.normal.toArray(), this.P.constant); // nothing below the surface may show
    const q = this.q; q.x = (Math.sign(this.c.x) + e[8]) / e[0]; q.y = (Math.sign(this.c.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; this.c.multiplyScalar(2 / this.c.dot(q)); e[2] = this.c.x; e[6] = this.c.y; e[10] = this.c.z + 1; e[14] = this.c.w; m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    U.map.value = blank; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.t); r.render(scene, m); r.setRenderTarget(null); r.shadowMap.autoUpdate = true; U.map.value = this.t.texture;
  }
}
