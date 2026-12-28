// Leafy trees: every crown is a cloud of little flat cards with leaves cut out of one shared picture. Four kinds up
// close, and one cheap stand-in for all of them far away. The test lot and downtown both plant from here.
import * as THREE from 'three';
import { lit, patch, CLOCK } from './night.js';
import { canvasTex, LEAVES } from './scenery.js';
import { rng } from './course.js';

// h: height, R: crown radius, y: crown middle, v: crown half height, card: size of one leaf card, cell: which leaf picture, trunk: radius at the ground
export const KINDS = {
  broad: { h: 8, R: 2.8, y: 5.3, v: 2.7, cards: 220, card: 1.25, cell: 0, trunk: .24 },
  poplar: { h: 11, R: 1.9, y: 6.6, v: 4.4, cards: 200, card: 1.1, cell: 1, trunk: .22 },
  dogwood: { h: 4.8, R: 1.9, y: 3.2, v: 1.6, cards: 150, card: 1.1, cell: 1, trunk: .16 },
  evergreen: { h: 9, R: 2, y: 4, v: 5, cards: 200, card: 1.2, cell: 2, trunk: .22, cone: 1.4 }, // cone: where the lowest boughs are
};

export function treeGeo(kind, far = false) { // tree: (1 for leaf or 0 for wood, shade from inside to outside, how much it sways)
  const k = far ? { ...KINDS.broad, cards: 40, card: 2.2 } : KINDS[kind], r = rng(far ? 5 : 11 + Object.keys(KINDS).indexOf(kind)), pos = [], nor = [], uv = [], tree = [], idx = [];
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), G = 12 / 1024, mid = V(0, k.y, 0), up = V(0, 1, 0);
  const put = (p, n, u, v, leaf, shade) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v); tree.push(leaf, shade, leaf * Math.max(0, p.y / k.h)); };
  const quad = () => { const n = pos.length / 3 - 4; idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const limb = (a, b, r0, r1, sides) => { // one tapered length of wood
    const d = b.clone().sub(a).normalize(), x = V(1, 0, 0).cross(d); if (x.lengthSq() < .01) x.set(0, 0, 1); x.normalize(); const z = d.clone().cross(x);
    const out = i => x.clone().multiplyScalar(Math.cos(i / sides * 6.2832)).addScaledVector(z, -Math.sin(i / sides * 6.2832));
    for (let i = 0; i < sides; i++) { const n = out(i), m = out(i + 1), u0 = .5 + G + (.5 - 2 * G) * i / sides, u1 = .5 + G + (.5 - 2 * G) * (i + 1) / sides;
      put(a.clone().addScaledVector(n, r0), n, u0, G, 0, 1); put(a.clone().addScaledVector(m, r0), m, u1, G, 0, 1); put(b.clone().addScaledVector(m, r1), m, u1, .5 - G, 0, 1); put(b.clone().addScaledVector(n, r1), n, u0, .5 - G, 0, 1); quad(); }
  };
  const top = k.cone ? k.h - .8 : k.y + k.v * .35;
  if (far) limb(V(0, -.3), V(0, top), k.trunk, k.trunk * .4, 4); else { limb(V(0, -.3), V(0, top * .55), k.trunk, k.trunk * .7, 7); limb(V(0, top * .55), V(0, top), k.trunk * .7, k.trunk * .2, 7); }
  if (!far) for (let i = 0; i < 5; i++) { const a = i * 2.4 + r(), y = k.cone ? k.cone + .4 + i * 1.1 : k.y - k.v * .75 + i * k.v * .14, reach = k.cone ? k.R * (1 - (y - k.cone) / (k.h - k.cone)) * .8 : k.R * .7; limb(V(0, y), V(Math.cos(a) * reach, y + (k.cone ? .1 : k.v * .5), Math.sin(a) * reach), k.trunk * .35, .025, 4); }

  const u = (k.cell % 2) * .5, v = 1 - Math.floor(k.cell / 2) * .5;
  for (let i = 0; i < k.cards; i++) {
    const out = i % 10 < 7, a = i * 2.39996 + r() * .8, size = k.card * (.88 + r() * .24); let c, deep, face;
    if (k.cone) { // boughs: wide at the bottom, a point at the top, drooping a little
      const t = 1 - Math.sqrt((i + r()) / k.cards), R = k.R * (1 - t) * (out ? .7 + r() * .3 : .2 + r() * .5); c = V(Math.cos(a) * R, k.cone + t * (k.h - k.cone - .5) - R * .15, Math.sin(a) * R); deep = out ? 1 : .35; face = V(Math.cos(a), 1.1, Math.sin(a));
    } else { // spread evenly over a ball, most of them near the outside
      const y = 1 - 2 * ((i * .7548776662) % 1), w = Math.sqrt(1 - y * y), d = V(Math.cos(a) * w, y, Math.sin(a) * w), lump = .86 + .22 * Math.sin(d.x * 4 + 1) * Math.sin(d.y * 5 + 2) + .14 * Math.sin(d.z * 6 + d.x * 3), f = (out ? .75 + r() * .25 : .25 + r() * .5) * lump; // lumps, so the outline is not a ball
      c = V(d.x * (k.R - size * .35) * f, k.y + d.y * (k.v - size * .3) * f, d.z * (k.R - size * .35) * f); deep = f; face = d;
    }
    face.add(V(r() - .5, r() - .5, r() - .5).multiplyScalar(k.cone ? .8 : 1.7)).normalize();
    const x = V(r() - .5, r() - .5, r() - .5).cross(face).normalize().multiplyScalar(size / 2), z = face.clone().cross(x), shade = (.8 + r() * .35) * (.45 + .55 * Math.max(0, Math.min(1, (deep - .35) / .6))) * (.82 + .18 * Math.max(0, Math.min(1, (c.y - mid.y) / k.v + .6)));
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([p, q]) => { const s = c.clone().addScaledVector(x, p).addScaledVector(z, q), n = s.clone().sub(k.cone ? V(0, s.y - 1.2, 0) : mid).normalize().addScaledVector(up, .25).normalize(); put(s, n, u + (p < 0 ? G : .5 - G), v - (q < 0 ? .5 - G : G), 1, shade); });
    quad();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('tree', new THREE.Float32BufferAttribute(tree, 3)); g.setIndex(idx); return g;
}

// The picture: broad leaves, small leaves, needles and bark. Green marks what is leaf, red is how bright it is. Red is
// filled in everywhere, so the far-away shrunk copies never get dark rims.
const atlas = () => canvasTex(1024, 1024, g => {
  const r = rng(8), tone = v => `rgb(${v | 0},255,0)`; g.fillStyle = 'rgb(180,0,0)'; g.fillRect(0, 0, 1024, 1024);
  const cell = (k, draw) => { g.save(); g.beginPath(); g.rect((k % 2) * 512 + 12, Math.floor(k / 2) * 512 + 12, 488, 488); g.clip(); g.translate((k % 2) * 512 + 256, Math.floor(k / 2) * 512 + 256); draw(); g.restore(); };
  const leaf = (x, y, a, l, w) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = tone(135 + r() * 120); g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(-l * .1, -w, l / 2, 0); g.quadraticCurveTo(-l * .1, w, -l / 2, 0); g.fill(); g.strokeStyle = tone(120); g.lineWidth = 3; g.beginPath(); g.moveTo(-l / 2, 0); g.lineTo(l * .3, 0); g.stroke(); g.restore(); };
  const clump = draw => { const a = r() * 6.28, d = Math.pow(r(), .6) * 205; draw(Math.cos(a) * d, Math.sin(a) * d, a); };
  cell(0, () => { for (let i = 0; i < 190; i++) clump((x, y, a) => leaf(x, y, a + (r() - .5) * 2, 46 + r() * 22, 20 + r() * 10)); });
  cell(1, () => { for (let i = 0; i < 260; i++) clump((x, y, a) => leaf(x, y, a + (r() - .5) * 2.4, 40 + r() * 20, 19 + r() * 8)); });
  cell(2, () => { g.lineCap = 'round'; for (let i = 0; i < 100; i++) clump((x, y, a) => { g.save(); g.translate(x, y); g.rotate(a + (r() - .5)); g.strokeStyle = tone(110); g.lineWidth = 7; g.beginPath(); g.moveTo(-36, 0); g.lineTo(36, 0); g.stroke(); g.lineWidth = 6; for (let j = -32; j <= 32; j += 11) for (const s of [-1, 1]) { g.strokeStyle = tone(130 + r() * 125); g.beginPath(); g.moveTo(j, 0); g.lineTo(j + 17, s * (20 + r() * 12)); g.stroke(); } g.restore(); }); });
  cell(3, () => { g.fillStyle = tone(185); g.fillRect(-256, -256, 512, 512); for (let i = 0; i < 500; i++) { g.fillStyle = tone(70 + r() * 185); g.fillRect(r() * 500 - 250, r() * 500 - 270, 4 + r() * 9, 25 + r() * 80); } });
}, false);

let mat;
export function treeMat() { // one material for every tree
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ alphaMap: atlas(), alphaTest: .5, side: THREE.DoubleSide, roughness: 1 });
  return lit(patch(mat, 'tree', s => {
    s.uniforms.uTime = CLOCK;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tree; varying vec3 vTree; uniform float uTime;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvTree=tree; vColor.rgb=mix(vec3(.05,.038,.03),vColor.rgb*tree.y,tree.x);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float ph=dot(instanceMatrix[3].xz,vec2(.37,.21)); transformed.xz+=tree.z*(.035*sin(uTime*1.2+ph)*vec2(1.,.6)+.012*sin(uTime*4.1+ph+position.yx*3.)); }`); // shortcut: the shadow does not sway
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTree;')
      // leaves get fatter in the shrunk copies, or far crowns would thin away to nothing
      .replace('#include <alphamap_fragment>', `{ vec2 t=texture2D(alphaMap,vAlphaMapUv).rg, S=vec2(textureSize(alphaMap,0)), a=dFdx(vAlphaMapUv)*S, b=dFdy(vAlphaMapUv)*S;
        float mip=.5*log2(max(max(dot(a,a),dot(b,b)),1.)); diffuseColor.rgb*=t.x*mix(1.,.55,uNight); diffuseColor.a=t.y*(1.+mip*.13); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);') // lit from outside the crown, on both faces
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vTree.x*vTree.y*.22*pow(max(dot(-geometryViewDir,directLight.direction),0.),3.);`); // sun coming through the leaves
  }));
}

const geos = {}, geo = (kind, far) => geos[far ? 'far' : kind] ||= treeGeo(kind, far), MIX = ['broad', 'broad', 'broad', 'poplar', 'dogwood', 'evergreen'];
// Which kind a tree is: mostly whatever grows in its 60 m square, so rows look planted, and one in four its own
export const kindOf = t => { const own = (t.hue * 97) % 1 < .25, h = Math.abs(Math.sin(Math.floor(t.x / 60) * 127.1 + Math.floor(t.z / 60) * 311.7) * 43758.5453) % 1; return MIX[Math.floor((own ? (t.hue * 31) % 1 : h) * MIX.length)]; };

// Makes the meshes for a list of trees: near, one for each kind present, and far, one for all of them
export function plant(list) {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), kinds = list.map(kindOf);
  const paint = (t, kind) => (kind === 'evergreen' ? c.setHex(0x2f4a2c) : c.setHex(LEAVES[kind === 'dogwood' ? 4 : Math.floor(t.hue * LEAVES.length)])).multiplyScalar(1.15 + ((t.rot * 7) % 1) * .35);
  const mesh = (g, trees, size) => { const m = new THREE.InstancedMesh(g, treeMat(), trees.length); m.receiveShadow = true; trees.forEach(([t, kind], i) => { const [w, h] = size(kind); m.setMatrixAt(i, M.compose(P.set(t.x, t.y || 0, t.z), Q.setFromAxisAngle(up, t.rot), S.set(t.s * w, t.s * h, t.s * w))); m.setColorAt(i, paint(t, kind)); }); return m; };
  const near = Object.keys(KINDS).map(kind => [kind, list.filter((t, i) => kinds[i] === kind).map(t => [t, kind])]).filter(a => a[1].length).map(([kind, l]) => { const m = mesh(geo(kind), l, () => [1, 1]); m.castShadow = true; return m; });
  const far = () => mesh(geo('broad', true), list.map((t, i) => [t, kinds[i]]), kind => [KINDS[kind].R / KINDS.broad.R, KINDS[kind].h / KINDS.broad.h]); // shortcut: far evergreens are not cones
  return { near, far };
}
