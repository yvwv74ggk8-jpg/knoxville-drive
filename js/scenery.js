// Everything you see around the car: sky, ground, roads, trees, hills and the distant skyline.
import * as THREE from 'three';
import { NIGHT, WET, patch } from './night.js';
import { LOT, RING, STRIPS, stripMesh, rng } from './course.js';
import { plant } from './trees.js';
import { soak } from './rain.js';

export const SUN = new THREE.Vector3(-.62, .42, .55).normalize();
// Texture quality: every painted picture is kept at full size and handed to the graphics chip whole, halved or quartered
const pictures = new Set(); let cut = 1;
const fitPicture = t => {
  const full = t.userData.full, big = Math.max(full.width, full.height), k = Math.max(1, Math.min(cut, big / (cut > 2 ? 256 : 512))); let c = full;
  if (k > 1) { c = document.createElement('canvas'); c.width = Math.max(1, Math.round(full.width / k)); c.height = Math.max(1, Math.round(full.height / k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, c.width, c.height); }
  t.anisotropy = 16 / cut; if (t.version && (c.width !== t.image.width || t.userData.cut !== cut)) { t.userData.busy = true; t.dispose(); t.userData.busy = false; } t.userData.cut = cut; t.image = c; t.needsUpdate = true;
};
export const sized = t => { t.userData.full = t.image; pictures.add(t); t.addEventListener('dispose', () => { if (!t.userData.busy) pictures.delete(t); }); fitPicture(t); return t; };
export const textureCut = n => { if (n === cut) return; cut = n; pictures.forEach(fitPicture); };
export const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = sized(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
export const speckle = (base, spread, blobs, blobCol) => (g, w, h) => {
  const r = rng(7), im = g.createImageData(w, h);
  for (let i = 0; i < im.data.length; i += 4) { const n = (r() + r() - 1) * spread; for (let k = 0; k < 3; k++) im.data[i + k] = base[k] + n; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < blobs; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 70; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s); q.addColorStop(0, blobCol[i % blobCol.length]); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2); } }
};

export function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, uNight: NIGHT, uWet: WET },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float uNight,uWet;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.;a*=.5;}return s;}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.), s=max(dot(v,sun),0.);
        vec3 c=mix(vec3(1.05,.74,.46),vec3(.55,.74,.92),smoothstep(0.,.20,y)); c=mix(c,vec3(.16,.38,.68),smoothstep(.12,.85,y));
        c+=vec3(1.,.62,.28)*(pow(s,6.)*.28+pow(s,60.)*.5); 
        if(v.y>.03){ vec2 p=v.xz/(v.y+.12)*1.3; float k=smoothstep(.52,.80,fb(p*vec2(1.,1.8)))*smoothstep(.03,.2,v.y); c=mix(c,mix(vec3(.93,.80,.74),vec3(1.,.95,.86),s*.5+.5),k*.75);} 
        c+=vec3(9.,7.,4.4)*smoothstep(.9994,.9998,s);
        c=mix(c,mix(vec3(.62,.66,.70),vec3(.40,.44,.49),smoothstep(0.,.5,y))*(.9+.2*fb(v.xz/(abs(v.y)+.25)*2.)),uWet); // rain cloud from edge to edge
        float dry=1.-.95*uWet; // hides the stars and moon
        if(uNight>0.){ c=mix(vec3(.030,.022,.024),vec3(.006,.010,.022),smoothstep(0.,.45,y))+vec3(.085,.045,.018)*exp(-y*9.); // the city's own glow low down
          if(v.y>0.){ vec2 q=vec2(atan(v.z,v.x)*60.,asin(v.y)*62.), i=floor(q), f=fract(q)-.5; float a=h(i); c+=vec3(.8,.88,1.)*step(.955,a)*(.25+.75*fract(a*917.))*(1.-smoothstep(.03,.13,length(f+vec2(fract(a*71.),fract(a*313.))*.5-.25)))*smoothstep(.02,.25,v.y)*.8*dry;
            vec2 p=v.xz/(v.y+.12)*1.3; float k=smoothstep(.50,.80,fb(p*vec2(1.,1.8)))*smoothstep(.03,.2,v.y); c=mix(c,vec3(.030,.027,.032)+vec3(.05,.03,.015)*exp(-y*5.)+vec3(.10,.12,.16)*pow(s,8.),k*.85*dry); }
          c+=vec3(.20,.25,.34)*(pow(s,300.)*.5+pow(s,30.)*.10)*dry+vec3(2.1,2.2,2.3)*smoothstep(.99972,.99985,s)*(.75+.35*n(v.xy*90.))*dry; }
        gl_FragColor=vec4(c,uWet); // see-through marks open sky, for the light shafts, which rain cloud shuts off
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); o.frustumCulled = false; o.renderOrder = -10; return o;
}

const flat = (positions, indices, uvScale) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.setIndex(indices);
  const uv = []; for (let i = 0; i < positions.length; i += 3) uv.push(positions[i] / uvScale, positions[i + 2] / uvScale);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
};
class Paint { // collects flat painted shapes into one mesh
  constructor() { this.p = []; this.i = []; }
  quad(a, b, c, d) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  line(x0, z0, x1, z1, w = .12, y = .02) { const l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l * w / 2, nz = (x1 - x0) / l * w / 2; this.quad([x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz], [x0 - nx, y, z0 - nz]); }
  path(pts, w, dash) { for (let i = 0; i < pts.length - 1; i++) { if (dash && i % dash[0] >= dash[1]) continue; const [a, b] = [pts[i], pts[i + 1]]; this.quad([a[0] + a[2] * w / 2, .02, a[1] + a[3] * w / 2], [b[0] + b[2] * w / 2, .02, b[1] + b[3] * w / 2], [b[0] - b[2] * w / 2, .02, b[1] - b[3] * w / 2], [a[0] - a[2] * w / 2, .02, a[1] - a[3] * w / 2]); } }
  mesh(color) { const m = new THREE.Mesh(flat(this.p, this.i, 1), soak(new THREE.MeshStandardMaterial({ color, roughness: .75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))); m.receiveShadow = true; return m; }
}
function ringPath(off = 0) { // points [x, z, nx, nz] around the outer road
  const R = RING.r + off, S = RING.straight, out = [], ds = 3, push = (x, z, nx, nz) => out.push([x, z, nx, nz]);
  const ns = Math.round(2 * S / ds), na = Math.round(Math.PI * RING.r / ds);
  for (let i = 0; i < ns; i++) push(-S + 2 * S * i / ns, R, 0, 1);
  for (let i = 0; i < na; i++) { const a = Math.PI / 2 - Math.PI * i / na; push(S + Math.cos(a) * R, Math.sin(a) * R, Math.cos(a), Math.sin(a)); }
  for (let i = 0; i < ns; i++) push(S - 2 * S * i / ns, -R, 0, -1);
  for (let i = 0; i <= na; i++) { const a = -Math.PI / 2 - Math.PI * i / na; push(-S + Math.cos(a) * R, Math.sin(a) * R, Math.cos(a), Math.sin(a)); }
  out.push([...out[0]]); return out;
}

export const LEAVES = [0x6f7d2c, 0x87862f, 0xb4832a, 0xc9691f, 0xa8431f, 0x5d7030];
// Hazy ridges, like the Smokies
export function ridges(scene, lift = 0) {
  const all = new THREE.Group(); scene.add(all);
  const ridge = (R, h, color, seed) => {
    const pos = [], idx = [], n = 260; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, y = h * (.55 + .22 * Math.sin(a * 5 + seed) + .15 * Math.sin(a * 11 + seed * 2) + .08 * Math.sin(a * 23 + seed * 3) + .035 * Math.sin(a * 57 + seed)); pos.push(Math.cos(a) * R, 0, Math.sin(a) * R, Math.cos(a) * R, y, Math.sin(a) * R); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const o = new THREE.Mesh(g, patch(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }), 'ridge', s => { s.uniforms.uNight = NIGHT; s.uniforms.uWet = WET; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight,uWet;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.46,.50),.8*uWet)*mix(1.,.035,uNight);'); })); o.position.y = lift; all.add(o);
  };
  ridge(2900, 330, 0xa9b4bf, 1.3); ridge(2500, 215, 0x8796a0, 4.1); ridge(2100, 118, 0x687a78, 7.7); return all;
}

export function buildScenery(scene, L) {
  const asphalt = canvasTex(512, 512, speckle([84, 85, 90], 26, 26, ['rgba(40,42,48,.16)', 'rgba(150,146,140,.10)']));
  const grassT = canvasTex(512, 512, speckle([122, 128, 62], 34, 40, ['rgba(150,130,50,.25)', 'rgba(60,84,34,.28)']));
  const roadM = new THREE.MeshStandardMaterial({ map: asphalt, roughness: .88, side: THREE.DoubleSide });
  // Flat ground layers are drawn first, in order, without depth, so they never flicker against each other.
  const add = (g, m, layer = 0) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.renderOrder = layer; if (layer < 0) m.depthWrite = false; scene.add(o); return o; };
  const plate = (x0, z0, x1, z1, y) => flat([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], [0, 1, 2, 0, 2, 3], 9);

  const gg = plate(-3000, -3000, 3000, 3000, 0); add(gg, new THREE.MeshStandardMaterial({ map: grassT, roughness: 1 }), -9);
  const r1 = soak(roadM.clone(), true), r2 = soak(roadM, true);
  add(plate(-7, -RING.r, 7, RING.r, 0), r1, -8);
  const ring = ringPath(), rp = [], ri = [];
  ring.forEach(([x, z, nx, nz], i) => { const h = RING.half; rp.push(x + nx * h, .008, z + nz * h, x - nx * h, .008, z - nz * h); if (i) { const a = i * 2; ri.push(a - 2, a - 1, a, a - 1, a + 1, a); } });
  add(flat(rp, ri, 9), r1, -8); add(plate(-LOT.x, -LOT.z, LOT.x, LOT.z, 0), r1, -7);
  const bank = soak(new THREE.MeshStandardMaterial({ map: grassT, roughness: 1, side: THREE.DoubleSide })), white = new Paint(), yellow = new Paint(), white2 = new Paint(), yellow2 = new Paint(); // 2: on the raised roads
  const wood = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: .8, side: THREE.DoubleSide });
  for (const s of STRIPS) {
    const m = stripMesh(s), p = Array.from(m.positions), top = [], sides = []; for (let i = 1; i < p.length; i += 3) p[i] += .012;
    for (let i = 0; i < m.indices.length; i += 6) (Math.floor(i / 6) % 3 === 1 ? top : sides).push(...m.indices.slice(i, i + 6));
    const g1 = flat(p, top, 9), g2 = flat(p, sides, 9), t = add(g1, s.id === 'ramp' ? wood : r2), e = add(g2, s.id === 'ramp' ? wood : bank);
    if (s.id !== 'waves') t.castShadow = e.castShadow = true;
    if (s.id !== 'ramp') for (let i = 0; i < m.rows - 1; i++) {
      const at = (k, z) => [p[(i + k) * 12], p[(i + k) * 12 + 4] + .012, z];
      for (const [z, w] of [[-6.6, .12], [6.6, .12]]) white2.quad(at(0, z), at(1, z), at(1, z + w), at(0, z + w));
      for (const z of [-.17, .07]) yellow2.quad(at(0, z), at(1, z), at(1, z + .1), at(0, z + .1));
    }
  }
  // Paint
  white.path(ringPath(7.3), .14); white.path(ringPath(-7.3), .14); yellow.path(ringPath(.14), .11); yellow.path(ringPath(-.14), .11); white.path(ringPath(3.7), .12, [5, 2]); white.path(ringPath(-3.7), .12, [5, 2]);
  for (const s of [-1, 1]) for (let x = -96; x <= 96; x += 2.8) if (Math.abs(x) > 12) white.line(x, s * 90, x, s * 95.5, .1);
  for (const s of [-1, 1]) for (const q of [-1, 1]) white.line(q * 12.4, s * 90, q * 96, s * 90, .1);
  const circle = (x, z, r, w, P) => { for (let i = 0; i < 90; i++) { const a = i / 90 * 2 * Math.PI, b = (i + 1) / 90 * 2 * Math.PI; P.line(x + Math.cos(a) * r, z + Math.sin(a) * r, x + Math.cos(b) * r, z + Math.sin(b) * r, w); } };
  circle(-62, -44, 18, .16, white); circle(-62, -44, 34, .16, white);
  for (const z of [-9, 3]) yellow.line(48, z, 108, z, .15);
  for (let i = 0; i < 6; i++) white.line(60 + i * 9, -9, 60 + i * 9, 3, i ? .1 : .5);
  for (let x = 21; x > 2; x -= 6) { yellow.line(x - 2, -60, x, -58, .3); yellow.line(x - 2, -56, x, -58, .3); }
  for (const s of [-1, 1]) for (let z = s * 104; Math.abs(z) < 160; z += s * 6) yellow.line(0, z, 0, z + s * 3, .14);
  for (const [p, c, flatLayer] of [[white, 0xe9e6db, 1], [yellow, 0xe8a81c, 1], [white2, 0xe9e6db, 0], [yellow2, 0xe8a81c, 0]]) { const m = p.mesh(c); if (flatLayer) { m.renderOrder = -6; m.material.depthWrite = false; } else m.renderOrder = 1; scene.add(m); }
  const word = canvasTex(1024, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#f0ece0'; g.font = '800 190px Overpass, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KNOXVILLE', w / 2, h / 2 + 10, w - 20); });
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(44, 11), new THREE.MeshStandardMaterial({ map: word, alphaTest: .4, depthWrite: false, roughness: .8 })); wm.rotation.set(-Math.PI / 2, 0, 0); wm.position.set(0, .022, 14); wm.receiveShadow = true; wm.renderOrder = -5; scene.add(wm);

  // Trees in fall colours, all of them leafy: the lot is small
  for (const m of plant(L.trees).near) { m.frustumCulled = false; scene.add(m); }

  // Light poles and low wall
  const steel = new THREE.MeshStandardMaterial({ color: 0x7d8388, metalness: .6, roughness: .45 });
  for (const [x, z] of L.poles) { const g = new THREE.Group(), s = z < 0 ? 1 : -1; const a = new THREE.Mesh(new THREE.CylinderGeometry(.09, .15, 9, 10).translate(0, 4.5, 0), steel), b = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, 2.4).translate(0, 8.9, s * 1.1), steel), c = new THREE.Mesh(new THREE.BoxGeometry(.4, .12, .8).translate(0, 8.85, s * 2.3), steel); g.add(a, b, c); g.position.set(x, 0, z); g.children.forEach(o => o.castShadow = true); scene.add(g); }
  for (const w of L.walls) { const o = new THREE.Mesh(new THREE.BoxGeometry(w.hx * 2, w.hy * 2, w.hz * 2), new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: .9 })); o.position.set(w.x, w.hy, w.z); o.castShadow = o.receiveShadow = true; scene.add(o); }

  ridges(scene);

  // Distant downtown with the Sunsphere (81 m tall)
  const city = new THREE.Group(), rc = rng(21), cm = [0x9b8a7c, 0xb3a596, 0x7e8790, 0xa07058, 0xc3b8a8].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 }));
  for (let i = 0; i < 34; i++) { const h = 14 + Math.pow(rc(), 2.5) * 80, w = 18 + rc() * 22, o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 18 + rc() * 20), cm[i % 5]); o.position.set((rc() - .5) * 460 + (i % 2 ? 90 : 60), h / 2, rc() * 160); city.add(o); }
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2ab22, metalness: .9, roughness: .22, flatShading: true, emissive: 0x8a4a00, emissiveIntensity: .45 }), green = new THREE.MeshStandardMaterial({ color: 0x4c6b62, roughness: .6, metalness: .4 });
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(11.5, 3), gold); ball.position.set(-190, 69.5, -20); const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5, 59, 6), green); shaft.position.set(-190, 29.5, -20); city.add(ball, shaft);
  city.position.set(60, 0, -760); scene.add(city);

  // Loose props
  const coneG = new THREE.LatheGeometry([[.2, -.36], [.2, -.31], [.145, -.30], [.03, .36], [0, .36]].map(p => new THREE.Vector2(...p)), 16), coneT = canvasTex(8, 64, (g, w, h) => { g.fillStyle = '#ff5a12'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 12, w, 12); });
  const crateT = canvasTex(128, 128, (g) => { g.fillStyle = '#c79a63'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#8d6638'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118); g.beginPath(); g.moveTo(8, 8); g.lineTo(120, 120); g.stroke(); g.lineWidth = 2; for (let i = 32; i < 128; i += 32) { g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } });
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
  return { cone: inst(coneG, new THREE.MeshStandardMaterial({ map: coneT, roughness: .6 }), L.cones.length), crate: inst(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshStandardMaterial({ map: crateT, roughness: .85 }), L.crates.length) };
}

// Tyre marks and smoke
export class Marks {
  constructor(scene, max = 2600) {
    this.max = max; this.n = 0; this.last = [null, null, null, null];
    const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(max * 12); this.al = new Float32Array(max * 4); const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) idx.set([0, 1, 2, 1, 3, 2].map(k => k + i * 4), i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, vertexShader: 'attribute float al; varying float a; void main(){a=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a; void main(){gl_FragColor=vec4(.03,.03,.035,a);}' });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; scene.add(o);
  }
  clear() { this.al.fill(0); this.g.attributes.al.needsUpdate = true; this.last = [null, null, null, null]; }
  add(i, p, nrm, side, alpha) {
    if (alpha <= 0) { this.last[i] = null; return; }
    const w = .11, y = .03, a = [p.x + side.x * w + nrm.x * y, p.y + side.y * w + nrm.y * y, p.z + side.z * w + nrm.z * y], b = [p.x - side.x * w + nrm.x * y, p.y - side.y * w + nrm.y * y, p.z - side.z * w + nrm.z * y], L = this.last[i];
    if (L) {
      if (Math.hypot(p.x - L.p.x, p.z - L.p.z) < .22) return;
      const k = this.n++ % this.max; this.pos.set([...L.a, ...L.b, ...a, ...b], k * 12); this.al.set([L.al, L.al, alpha, alpha], k * 4);
      this.g.attributes.position.needsUpdate = this.g.attributes.al.needsUpdate = true;
    }
    this.last[i] = { p: { ...p }, a, b, al: alpha };
  }
}
export class Smoke {
  constructor(scene, max = 220) {
    this.max = max; this.k = 0; this.d = Array.from({ length: max }, () => ({ t: 9, life: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 1, a: 0 }));
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); g.setAttribute('inf', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 }, uNight: NIGHT }, vertexShader: 'attribute vec3 inf; varying vec3 i; uniform float h; void main(){i=inf;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(inf.x*h/max(-p.z,.5),420.);}', fragmentShader: 'varying vec3 i; uniform float uNight; void main(){vec2 c=gl_PointCoord-.5;float r=length(c)*2.;float a=smoothstep(1.,.1,r)*i.y;gl_FragColor=vec4(mix(vec3(.87,.83,.79),vec3(.50,.40,.24),i.z)*mix(1.,.3,uNight),a);}' });
    const o = new THREE.Points(g, this.m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o);
  }
  puff(p, vel, amount, dust) { Object.assign(this.d[this.k++ % this.max], { t: 0, life: .9 + Math.random() * .8, x: p.x + (Math.random() - .5) * .3, y: p.y + .12, z: p.z + (Math.random() - .5) * .3, vx: vel.x * .25 + (Math.random() - .5) * 1.2, vy: .5 + Math.random() * .7, vz: vel.z * .25 + (Math.random() - .5) * 1.2, s: .6 + Math.random() * .4, a: amount, dust: dust ? 1 : 0 }); }
  update(dt) {
    const p = this.g.attributes.position, q = this.g.attributes.inf;
    this.d.forEach((o, i) => { o.t += dt; const f = o.t / o.life; if (f >= 1) { q.setXYZ(i, 0, 0, 0); return; } const dr = Math.exp(-dt * 1.4); o.vx *= dr; o.vz *= dr; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; p.setXYZ(i, o.x, o.y, o.z); q.setXYZ(i, o.s * (1 + f * 3.2), o.a * (1 - f) * Math.min(1, f * 8), o.dust); });
    p.needsUpdate = q.needsUpdate = true;
  }
}
