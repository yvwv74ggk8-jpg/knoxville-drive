// How downtown looks: ground, pavement damage, paint, buildings, landmarks, bridges, trees and street furniture.
import * as THREE from 'three';
import { rng } from './course.js';
import { CURB, PARKED } from './city.js';
import { canvasTex, sized, speckle, ridges } from './scenery.js';
import { plant } from './trees.js';
import { wetGround, soak, wetHoles } from './rain.js';
import { buildRiver } from './river.js';
import { buildStadium } from './stadiumlook.js';
import { handmade, riviera } from './places.js';
import { buildPlaces } from './placeslook.js';
import { buildSigns } from './signs.js';
import { Kit } from './kit.js';
import { parkedCar } from './streetcars.js';
import { glow, lit, windows, neon, patch, addLight, bakeLights, NIGHT, FIELD } from './night.js';
import { landmarks } from './map.js';
import { shops, normalFrom, BAY, FLOOR } from './facades.js';
import { Walls, PLAIN, parallax } from './walls.js';
import { Occlusion } from './occlude.js';

const CH = 240, lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
class Geo { // collects shapes into one mesh
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.l = []; this.k = null; } // k: which wall picture the next shapes use, l: the same for every corner
  quad(a, b, c, d, n, uv, col, col2 = col) { // a b along the bottom, c d back along the top
    if (this.k !== null) this.l.push(this.k, this.k, this.k, this.k); const k = this.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], x = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (!n) { const l = Math.hypot(...x) || 1; n = x.map(q => q / l); } const ok = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] >= 0;
    this.p.push(...a, ...b, ...c, ...d); this.n.push(...n, ...n, ...n, ...n); this.c.push(...col, ...col, ...col2, ...col2);
    const [u0, v0, u1, v1] = uv || [0, 0, 1, 1]; this.u.push(...(ok ? [u0, v0, u1, v0, u1, v1, u0, v1] : [u1, v0, u0, v0, u0, v1, u1, v1])); this.i.push(...(ok ? [k, k + 1, k + 2, k, k + 2, k + 3] : [k, k + 2, k + 1, k, k + 3, k + 2]));
  }
  box(x, y, z, hx, hy, hz, yaw, col, tilt = 0) { // centre, half sizes
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), P = (a, b, d) => { const Y = b * hy * ct - d * hz * st, Z = b * hy * st + d * hz * ct, X = a * hx; return [x + X * c + Z * s, y + Y, z - X * s + Z * c]; };
    for (const f of [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]) this.quad(...f.map(q => P(...q)), null, null, col);
  }
  mesh(mat, { cast = true, receive = true, order = 0 } = {}) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); if (this.u.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); if (this.l.length) g.setAttribute('look', new THREE.Float32BufferAttribute(this.l, 1)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = receive; m.renderOrder = order; m.matrixAutoUpdate = false; return m;
  }
}
class Chunks { // one Geo per map square, so squares out of view cost nothing
  constructor() { this.m = new Map(); } at(x, z) { const k = Math.floor(x / CH) * 100 + Math.floor(z / CH); if (!this.m.has(k)) this.m.set(k, new Geo()); return this.m.get(k); }
  add(root, mat, o, each) { for (const g of this.m.values()) if (g.i.length) { const m = g.mesh(mat, o); root.add(m); each?.(m); } }
}
const texData = (d, w, h, f) => { const t = new THREE.DataTexture(d, w, h, f); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

export function buildCityscape(city) {
  const root = new THREE.Group(), { D, x0, z0, nx, nz, cell, mx, mz } = city, W = nx + 1, G = city.G, shared = { car: { value: new THREE.Vector3() }, time: { value: 0 } };
  const ranged = [], range = (o, from, to, dark = false) => { if (!o.isInstancedMesh) o.geometry.computeBoundingSphere(); ranged.push({ o, c: (o.isInstancedMesh ? o : o.geometry).boundingSphere.center, from, to, dark }); }; let seen = null; // shown only when the car is this far away, in metres

  // ---------- ground ----------
  const sd = new Uint8Array(mx * mz), cov = new Uint8Array(mx * mz * 4);
  for (let i = 0; i < sd.length; i++) { const k = D.mask[i]; sd[i] = city.sdf[i] + 128; cov[i * 4] = (k & 3) === 1 ? 255 : 0; cov[i * 4 + 1] = (k & 3) === 2 ? 255 : 0; cov[i * 4 + 2] = (k & 3) === 3 ? 255 : 0; cov[i * 4 + 3] = (k >> 4) * 17; }
  const sdT = texData(sd, mx, mz, THREE.RedFormat), covT = texData(cov, mx, mz, THREE.RGBAFormat);
  const asphalt = canvasTex(1024, 1024, (g, w, h) => { speckle([92, 92, 95], 54, 60, ['rgba(40,42,48,.12)', 'rgba(150,146,140,.08)'])(g, w, h); const r = rng(9); for (let i = 0; i < 5200; i++) { const v = 60 + r() * 120; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); } });
  const pebble = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d', { willReadFrequently: true }), r = rng(4); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 15000; i++) { const v = 60 + r() * 150, x = r() * 512, y = r() * 512, s = 1 + r() * 3.4; g.fillStyle = `rgba(${v},${v},${v},.8)`; for (const a of [0, -512]) for (const b of [0, -512]) { g.beginPath(); g.arc(x + (x > 500 ? a : 0), y + (y > 500 ? b : 0), s, 0, 7); g.fill(); } } const t = new THREE.CanvasTexture(normalFrom(c, 2.2)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t; })();
  const grassT = canvasTex(512, 512, speckle([112, 120, 58], 44, 40, ['rgba(150,130,50,.25)', 'rgba(60,84,34,.30)'])), slab = canvasTex(512, 512, speckle([176, 170, 158], 26, 40, ['rgba(110,104,96,.16)', 'rgba(220,214,200,.12)'])), brickT = canvasTex(256, 256, (g) => { const r = rng(2); g.fillStyle = '#8d8276'; g.fillRect(0, 0, 256, 256); for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const v = r() * 34; g.fillStyle = `rgb(${142 + v},${82 + v * .8},${64 + v * .7})`; g.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); } });
  const groundMat = deck => {
    const m = new THREE.MeshStandardMaterial({ roughness: .92, color: 0xffffff }); if (deck) { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1; }
    patch(m, 'ground' + deck, s => {
      Object.assign(s.uniforms, { tS: { value: sdT }, tC: { value: covT }, tA: { value: asphalt }, tP: { value: pebble }, tG: { value: grassT }, tL: { value: slab }, tB: { value: brickT }, uCar: shared.car, uO: { value: new THREE.Vector4(x0, z0, 1 / mx, 1 / mz) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 wp; uniform sampler2D tS,tC,tA,tP,tG,tL,tB; uniform vec3 uCar; uniform vec4 uO; vec3 gN; float gR;
        float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 p=wp.xz, q=(p-uO.xy)*uO.zw; float e=${deck ? '-6.' : '(texture2D(tS,q).r*255.-128.)*8./127.'}; vec4 c=texture2D(tC,q); vec2 h=uO.zw*.8; c.rgb=(c.rgb+texture2D(tC,q+h).rgb+texture2D(tC,q-h).rgb+texture2D(tC,q+vec2(h.x,-h.y)).rgb+texture2D(tC,q+vec2(-h.x,h.y)).rgb)*.2; float dist=length(p-uCar.xz), near=1.-smoothstep(25.,70.,dist);
          float big=nn(p*.06)*.6+nn(p*.31)*.4, fine=nn(p*1.7); vec3 pn=texture2D(tP,p*1.45).xyz*2.-1.; vec3 col; float bump=0.;
          float road=1.-smoothstep(-.03,.03,e);
          vec3 a=texture2D(tA,p*.46).rgb*texture2D(tA,p.yx*.047+.3).rgb*vec3(5.15,4.7,3.95); a*=mix(.78,1.22,big); a=mix(a,a*vec3(1.09,1.03,.95),fine*.5); a*=1.-.38*smoothstep(-.75,0.,e)*step(-5.,e)-.10*smoothstep(-2.6,-.6,e);
          vec2 r=mat2(.857,.515,-.515,.857)*p; vec2 j=abs(fract(r/1.55)-.5)*1.55; float joint=smoothstep(.745,.768,max(j.x,j.y))*near;
          vec3 k=texture2D(tL,p*.27).rgb*mix(.82,1.1,hh(floor(r/1.55+.5))*.4+big*.6); k*=1.-.45*joint; k*=mix(.72,1.,smoothstep(0.,.05,e)); k=mix(k*1.12,k,smoothstep(.15,.19,e)); k*=1.-.35*(1.-smoothstep(.17,.20,abs(e-.17)*4.))*near;
          vec3 pave=k*vec3(.93,.93,.94), lot=a*1.18, plaza=texture2D(tB,r*.5).rgb*mix(.8,1.1,big), turf=texture2D(tG,p*.13).rgb*texture2D(tG,p.yx*.021).rgb*3.1*mix(.75,1.25,big);
          vec3 b=pave; float w1=smoothstep(.35,.65,c.g), w2=smoothstep(.35,.65,c.b), w3=smoothstep(.3,.7,c.r+(fine-.5)*.35); b=mix(b,lot,w1); b=mix(b,plaza,w2); b=mix(b,turf,w3*smoothstep(1.7,1.8,e));
          col=mix(b,a,road); bump=mix(mix(.12,.55,w3),.5,road)*near; gR=mix(mix(.9,1.,w3),.80+.15*fine,road);
          float far=smoothstep(52.,72.,dist)*${deck ? '0.' : 'c.a'}; col*=mix(vec3(1.),vec3(.40,.46,.58),far);
          diffuseColor.rgb=pow(col,vec3(1.)); gN=vec3(pn.x,0.,-pn.y)*bump; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);');
      wetGround(s);
    });
    return lit(m);
  };
  const gm = groundMat(false), dm = groundMat(true), H = (i, j) => G[Math.min(nz, Math.max(0, j)) * W + Math.min(nx, Math.max(0, i))];
  const slope = (x, z) => { const u = (x - x0) / cell, v = (z - z0) / cell, i = Math.min(nx - 1, Math.floor(u)), j = Math.min(nz - 1, Math.floor(v)), a = u - i, b = v - j, gx = (i, j) => (H(i + 1, j) - H(i - 1, j)) / (2 * cell), gz = (i, j) => (H(i, j + 1) - H(i, j - 1)) / (2 * cell), mix = f => (f(i, j) * (1 - a) + f(i + 1, j) * a) * (1 - b) + (f(i, j + 1) * (1 - a) + f(i + 1, j + 1) * a) * b; const X = -mix(gx), Z = -mix(gz), l = Math.hypot(X, 1, Z); return [X / l, 1 / l, Z / l]; };
  const ground = [], far0 = {}; { // whole grid squares, then the pieces cut along the kerb line; everything off the road stands one kerb higher
    const S = 40, tiles = new Map(); for (let cj = 0; cj < nz; cj += S) for (let ci = 0; ci < nx; ci += S) {
      const g = new Geo(), seen = new Map(), vert = (i, j, up) => { const k = i + j * 2000 + (up ? 1e7 : 0); if (seen.has(k)) return seen.get(k); const n = g.p.length / 3; g.p.push(x0 + i * cell, H(i, j) + (up ? CURB : 0), z0 + j * cell); g.n.push(...slope(x0 + i * cell, z0 + j * cell)); seen.set(k, n); return n; };
      for (let j = cj; j < Math.min(nz, cj + S); j++) for (let i = ci; i < Math.min(nx, ci + S); i++) { const t = D.cell[j * nx + i]; if (t > 1) continue; const u = t === 0, a = vert(i, j, u), b = vert(i + 1, j, u), c = vert(i, j + 1, u), d = vert(i + 1, j + 1, u); g.i.push(a, c, b, b, c, d); }
      tiles.set(ci / S + cj / S * 1000, g);
    }
    for (const [arr, up] of [[D.cutBlock, CURB], [D.cutRoad, 0]]) for (let i = 0; i < arr.length; i += 6) { const g = tiles.get(Math.min(Math.ceil(nx / S) - 1, Math.floor((arr[i] / 24 - x0) / cell / S)) + Math.min(Math.ceil(nz / S) - 1, Math.floor((arr[i + 1] / 24 - z0) / cell / S)) * 1000), k = g.p.length / 3, q = [0, 2, 4].map(o => [arr[i + o] / 24, arr[i + o + 1] / 24]); for (const [x, z] of q) { g.p.push(x, city.ground(x, z) + up, z); g.n.push(...slope(x, z)); } const s = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); g.i.push(...(s > 0 ? [k, k + 2, k + 1] : [k, k + 1, k + 2])); }
    // Far away the ground is a coarse sheet, drawn all at once. The street picture on it is the same, so nothing seems to change.
    const list = [...tiles].filter(t => t[1].i.length), step = 5, coarse = list.map(([k]) => { const ci = k % 1000 * S, cj = Math.floor(k / 1000) * S, g = new Geo(), n = S / step + 3; for (let b = -1; b < n - 1; b++) for (let a = -1; a < n - 1; a++) { const edge = a < 0 || b < 0 || a > n - 3 || b > n - 3, i = Math.min(nx, ci + Math.max(0, Math.min(S, a * step))), j = Math.min(nz, cj + Math.max(0, Math.min(S, b * step))), X = x0 + i * cell, Z = z0 + j * cell; g.p.push(X, H(i, j) - (edge ? 4 : 0), Z); g.n.push(...slope(X, Z)); if (a >= 0 && b >= 0) { const q = (b + 1) * n + a + 1; g.i.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); } } const m = g.mesh(gm).geometry; m.computeBoundingBox(); return m; });
    const wide = groundMat(false); wide.polygonOffset = true; wide.polygonOffsetFactor = wide.polygonOffsetUnits = 2; const sheet = new THREE.BatchedMesh(list.length, coarse.reduce((q, g) => q + g.attributes.position.count, 0), coarse.reduce((q, g) => q + g.index.count, 0), wide); sheet.sortObjects = false; sheet.receiveShadow = true; root.add(sheet);
    list.forEach(([, g], i) => { sheet.addInstance(sheet.addGeometry(coarse[i])); const m = g.mesh(gm, { cast: false }); root.add(m); const b = coarse[i].boundingBox, box = b.clone(); box.min.y += 3.5; ground.push({ m, box, i, hid: false, show: true }); }); far0.sheet = sheet;
    const C = new Chunks(), col = lin(0xb7b0a3), low = lin(0x6e6a64); let o = 0; for (const n of D.curbN) { for (let k = 0; k < n - 1; k++) { let ax = D.curb[(o + k) * 2] / 24, az = D.curb[(o + k) * 2 + 1] / 24; const ex = D.curb[(o + k) * 2 + 2] / 24, ez = D.curb[(o + k) * 2 + 3] / 24, l = Math.hypot(ex - ax, ez - az), m = Math.ceil(l / 2.5), sx = (ex - ax) / m, sz = (ez - az) / m; for (let t = 0; t < m; t++) { const bx = ax + sx, bz = az + sz, y0 = city.ground(ax, az), y1 = city.ground(bx, bz); C.at(ax, az).quad([ax, y0 - .06, az], [bx, y1 - .06, bz], [bx, y1 + CURB + .004, bz], [ax, y0 + CURB + .004, az], null, null, low, col); ax = bx; az = bz; } } o += n; }
    C.add(root, soak(lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }))), { cast: false }, m => { m.userData.dry = true; range(m, 0, 420); });
  }
  { // land past the edge of the map, and the river
    const g = new Geo(), ring = []; for (let i = 0; i <= nx; i += 4) ring.push([i, 0]); for (let j = 4; j <= nz; j += 4) ring.push([nx, j]); for (let i = nx - 4; i >= 0; i -= 4) ring.push([i, nz]); for (let j = nz - 4; j >= 0; j -= 4) ring.push([0, j]);
    const P = (k, f) => { const [i, j] = ring[k], x = x0 + i * cell, z = z0 + j * cell, y = H(i, j); return [x * (1 + f), f ? y * Math.exp(-f * 2) + (y < 1 ? -2 : 14 + 9 * Math.sin(k * .21) * Math.cos(k * .13)) * (1 - Math.exp(-f * 2)) : y + (D.cell ? CURB : 0), z * (1 + f)]; };
    for (let k = 0; k < ring.length; k++) for (const [a, b] of [[0, .12], [.12, .5], [.5, 1.6]]) { const n = (k + 1) % ring.length; const t = lin(0x5d6a34), q = lin(0x59683b); g.quad(P(k, a), P(n, a), P(n, b), P(k, b), [0, 1, 0], null, t, q); }
    root.add(g.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { cast: false }));
    buildRiver(root, city, shared, Geo, lin);
  }
  const hills = ridges(root, 6); hills.scale.setScalar(1.5); // they move with the car, so it never reaches them

  // ---------- bridges ----------
  {
    const C = new Chunks(), U = new Chunks(), grey = lin(0x8d877c), dark = lin(0x5b5751), rail = lin(0xb9b2a5), steel = lin(0x4d6157);
    for (let i = 0; i < D.deck.length; i += 9) { const q = [0, 3, 6].map(o => [D.deck[i + o] / 24, D.deck[i + o + 2] / 24, D.deck[i + o + 1] / 24]), s = (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]); if (s > 0) q.reverse();
      const g = C.at(q[0][0], q[0][2]), k = g.p.length / 3; for (const p of q) { g.p.push(p[0], p[1] + .012, p[2]); g.n.push(0, 1, 0); } g.i.push(k, k + 1, k + 2); const u = U.at(q[0][0], q[0][2]), m = u.p.length / 3; for (const p of q) { u.p.push(p[0], p[1] - 1, p[2]); u.n.push(0, -1, 0); u.c.push(...dark); u.u.push(0, 0); } u.i.push(m, m + 2, m + 1); }
    C.add(root, dm, { cast: false });
    for (let i = 0; i < D.barrier.length; i += 6) { const [ax, az, ay, bx, bz, by] = Array.from(D.barrier.subarray(i, i + 6), v => v / 24), l = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / l * .15, nzz = -(bx - ax) / l * .15, g = U.at(ax, az);
      for (const s of [1, -1]) g.quad([ax + nx * s, ay - 1.05, az + nzz * s], [bx + nx * s, by - 1.05, bz + nzz * s], [bx + nx * s, by + .85, bz + nzz * s], [ax + nx * s, ay + .85, az + nzz * s], [nx * s / .15, 0, nzz * s / .15], null, grey, rail); g.quad([ax - nx, ay + .85, az - nzz], [bx - nx, by + .85, bz - nzz], [bx + nx, by + .85, bz + nzz], [ax + nx, ay + .85, az + nzz], [0, 1, 0], null, rail); }
    let last = null; for (let i = 0; i < D.pier.length; i += 7) { const [x, z, y1, y0, half, yaw, arch] = D.pier.subarray(i, i + 7), g = U.at(x, z), c = arch === 2 ? steel : grey;
      const b = Math.max(y0, -5), hy = (y1 - 1 - b) / 2; if (arch) g.box(x, b + hy, z, half * .85, hy, arch === 2 ? .7 : 1.1, yaw, arch === 2 ? grey : c); else { for (const s of [-1, 1]) g.box(x + Math.cos(yaw) * half * .55 * s, b + hy, z - Math.sin(yaw) * half * .55 * s, .6, hy, .6, yaw, c); g.box(x, y1 - 1.6, z, half * .95, .6, .8, yaw, c); }
      if (arch && last && last.arch === arch && Math.hypot(x - last.x, z - last.z) < 40) { // curved ribs with posts, between two piers
        const L = Math.hypot(x - last.x, z - last.z), ang = Math.atan2(x - last.x, z - last.z), N = 10, f = t => { const top = last.y1 + (y1 - last.y1) * t - 1.7; return top - (Math.min(top - 2, 13)) * Math.pow(Math.abs(2 * t - 1), 2.2); }, col = arch === 2 ? steel : rail, th = arch === 2 ? .3 : .65;
        for (const s of [-.75, 0, .75]) for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N, m = (a + b) / 2, ya = f(a), yb = f(b), ox = Math.cos(yaw) * half * s, oz = -Math.sin(yaw) * half * s, px = last.x + (x - last.x) * m + ox, pz = last.z + (z - last.z) * m + oz, len = Math.hypot(L / N, yb - ya); g.box(px, (ya + yb) / 2, pz, th, th, len / 2 + .15, ang, col, Math.atan2(ya - yb, L / N)); const top = last.y1 + (y1 - last.y1) * m - 1; if (top - f(m) > 1) g.box(px, (top + f(m)) / 2, pz, th * .45, (top - f(m)) / 2, th * .45, yaw, col); }
      }
      last = { x, z, y1, arch }; }
    U.add(root, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 })));
  }

  // ---------- lane paint and broken pavement ----------
  const lay = (x, y, z) => { const g = city.ground(x, z); return Math.abs(y - g) < 1 ? Math.max(g, y - .05) : y; };
  {
    const C = new Chunks(), white = lin(0xd9d6cb), yel = lin(0xd79a1e), P = D.paint, up = [0, 1, 0];
    for (let i = 0, k = 0; i < P.length; i += 6, k += 2) { const ax = P[i] / 24, az = P[i + 1] / 24, bx = P[i + 3] / 24, bz = P[i + 4] / 24, l = Math.hypot(bx - ax, bz - az) || 1, w = D.paintK[k + 1] / 200, nx = -(bz - az) / l * w, n2 = (bx - ax) / l * w, y0 = P[i + 2] / 24, y1 = P[i + 5] / 24, q = (x, y, z) => [x, lay(x, y, z) + .022, z], u = (ax * 1.7 + az) % 7; C.at(ax, az).quad(q(ax - nx, y0, az - n2), q(bx - nx, y1, bz - n2), q(bx + nx, y1, bz + n2), q(ax + nx, y0, az + n2), up, [u, 0, u + l * .35, w * .7], D.paintK[k] ? yel : white); }
    const worn = canvasTex(256, 256, (g, w, h) => { const r = rng(6); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(0,0,0,${r() * .6})`; g.beginPath(); g.arc(r() * w, r() * h, r() * r() * 7, 0, 7); g.fill(); } });
    C.add(root, soak(lit(new THREE.MeshStandardMaterial({ map: worn, vertexColors: true, transparent: true, depthWrite: false, roughness: .75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))), { cast: false, order: 1 }, m => { m.userData.dry = true; range(m, 0, 620); });

    const A = 256, col = document.createElement('canvas'), hgt = document.createElement('canvas'); col.width = col.height = hgt.width = hgt.height = 1024; const g = col.getContext('2d'), d = hgt.getContext('2d', { willReadFrequently: true }), r = rng(12); d.fillStyle = '#808080'; d.fillRect(0, 0, 1024, 1024);
    const cellAt = (k, f) => { for (const c of [g, d]) { c.save(); c.beginPath(); c.rect((k % 4) * A + 2, Math.floor(k / 4) * A + 2, A - 4, A - 4); c.clip(); c.translate((k % 4) * A + 128, Math.floor(k / 4) * A + 128); } f(); g.restore(); d.restore(); };
    const blob = (c, R, wob, seed) => { c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 2 * Math.PI, q = R * (1 + wob * (Math.sin(a * 3 + seed) * .5 + Math.sin(a * 7 + seed * 2) * .35 + Math.sin(a * 13 + seed) * .25)); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); };
    const crack = (len, wid, amp, n) => { for (let m = 0; m < n; m++) { let x = -len, y = (r() - .5) * amp; const pts = [[x, y]]; while (x < len) { x += 6 + r() * 14; y += (r() - .5) * amp; y *= .93; pts.push([x, y]); } for (const [c, s, w] of [[g, 'rgba(12,12,13,.9)', wid], [g, 'rgba(120,118,112,.25)', wid * 2.6], [d, '#101010', wid * 1.2]]) { c.strokeStyle = s; c.lineWidth = w; c.lineJoin = 'round'; if (c === g && w > wid) c.globalCompositeOperation = 'destination-over'; c.beginPath(); pts.forEach(p => c.lineTo(...p)); c.stroke(); c.globalCompositeOperation = 'source-over'; } } };
    for (let k = 0; k < 4; k++) cellAt(k, () => { const s = r() * 9; g.fillStyle = 'rgba(38,37,36,.35)'; blob(g, 116, .10, s); g.fill(); g.fillStyle = '#4a463f'; blob(g, 98, .13, s); g.fill(); const q = g.createRadialGradient(0, 0, 8, 0, 0, 98); q.addColorStop(0, '#4d463b'); q.addColorStop(.6, '#2e2a25'); q.addColorStop(1, '#0d0d0d'); g.fillStyle = q; blob(g, 90, .14, s); g.fill(); for (let i = 0; i < 130; i++) { const a = r() * 6.3, z = r() * 78, v = 60 + r() * 90; g.fillStyle = `rgba(${v},${v * .95},${v * .85},.8)`; g.beginPath(); g.arc(Math.cos(a) * z, Math.sin(a) * z, 1 + r() * 4, 0, 7); g.fill(); }
      for (let i = 0; i < 12; i++) { d.fillStyle = `rgb(${128 - i * 9},${128 - i * 9},${128 - i * 9})`; blob(d, 100 - i * 4, .13, s); d.fill(); } });
    for (let k = 4; k < 8; k++) cellAt(k, () => crack(126, k === 6 ? 26 : 13, 30, k === 7 ? 2 : 1));
    for (const k of [8, 9]) cellAt(k, () => { g.fillStyle = k === 8 ? 'rgba(28,28,30,.93)' : 'rgba(112,109,104,.85)'; g.fillRect(-114, -114, 228, 228); g.strokeStyle = 'rgba(10,10,11,.9)'; g.lineWidth = 7; g.strokeRect(-114, -114, 228, 228); d.fillStyle = k === 8 ? '#a8a8a8' : '#5c5c5c'; d.fillRect(-114, -114, 228, 228); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(150,150,150,${r() * .16})`; g.fillRect(r() * 228 - 114, r() * 228 - 114, 3, 3); } });
    cellAt(10, () => { g.fillStyle = '#2a2826'; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.fill(); g.fillStyle = '#5a5552'; g.beginPath(); g.arc(0, 0, 104, 0, 7); g.fill(); d.fillStyle = '#404040'; d.beginPath(); d.arc(0, 0, 112, 0, 7); d.fill(); for (let a = -90; a <= 90; a += 20) for (let b = -90; b <= 90; b += 20) if (Math.hypot(a, b) < 92) { g.fillStyle = '#3d3936'; g.fillRect(a - 6, b - 6, 12, 12); d.fillStyle = '#8c8c8c'; d.fillRect(a - 6, b - 6, 12, 12); } });
    cellAt(11, () => { for (let i = 0; i < 9; i++) { g.save(); d.save(); const a = r() * 3; g.rotate(a); d.rotate(a); g.translate(0, (r() - .5) * 150); d.translate(0, 0); crack(70 + r() * 30, 5, 22, 1); g.restore(); d.restore(); } });
    cellAt(12, () => { g.fillStyle = '#26282a'; g.fillRect(-128, -60, 256, 120); g.fillStyle = '#6d6e6c'; g.fillRect(-128, -46, 256, 36); g.fillRect(-128, 12, 256, 36); d.fillStyle = '#202020'; d.fillRect(-128, -10, 256, 20); });
    const F = new Chunks(), one = [1, 1, 1];
    for (const f of city.flaws) {
      const k = f.kind, tile = k === 0 ? Math.floor(f.v * 4) : k === 1 ? 4 + Math.floor(f.v * 4) : k === 2 ? 11 : k === 3 ? (f.h > 0 ? 8 : 9) : k === 4 ? 10 : 12, a = k === 0 ? f.a * 1.28 : k === 4 ? .38 : f.a, b = k === 0 ? f.b * 1.28 : k === 1 ? .42 : k === 4 ? .38 : k === 5 ? .34 : f.b, n = Math.ceil(a * 2 / 1.6), m = Math.ceil(b * 2 / 1.6), U0 = (tile % 4) / 4 + .003, V0 = 1 - Math.floor(tile / 4) / 4 - .003, S = .244, g = F.at(f.x, f.z);
      const pt = (s, t) => { const x = f.x + f.dx * a * s - f.dz * b * t, z = f.z + f.dz * a * s + f.dx * b * t; return [x, (f.deck ? lay(x, f.y, z) : city.ground(x, z)) + .016, z]; };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const s0 = i / n * 2 - 1, s1 = (i + 1) / n * 2 - 1, t0 = j / m * 2 - 1, t1 = (j + 1) / m * 2 - 1; g.quad(pt(s0, t0), pt(s1, t0), pt(s1, t1), pt(s0, t1), [0, 1, 0], [U0 + S * (i + 1) / n, V0 - S * (1 - j / m), U0 + S * i / n, V0 - S * (1 - (j + 1) / m)], one); }
    }
    const ct = sized(new THREE.CanvasTexture(col)), nt = sized(new THREE.CanvasTexture(normalFrom(hgt, 5, true))); ct.colorSpace = THREE.SRGBColorSpace;
    F.add(root, wetHoles(soak(lit(parallax(new THREE.MeshStandardMaterial({ map: ct, normalMap: nt, transparent: true, depthWrite: false, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), .11, 14)))), { cast: false, order: 0.5 }, m => { m.userData.dry = true; range(m, 0, 450); });
  }

  // ---------- buildings ----------
  const tints = [[0xa8705c, 0xb57f68, 0x93604f, 0xc4a084, 0x9f7664, 0xd2c5b2, 0x986556], [0xcfc4ae, 0xc2b59e, 0xb9b2a6], [0xc4beb2, 0xb5afa6, 0xd0c8b8], [0xffffff], [0xd0c9bc, 0xbfb9ae], [0xb9c0c2, 0xc9c4b4, 0x9fb0b4], [0xf4efe2, 0xd8dfe0, 0xe8dcc0, 0xc8cfc0], [0xe6e2d8, 0xcfd2d0, 0xd9cdb8], [0xcdb48c, 0xc4b69c, 0xb99c74]].map(a => a.map(lin));
  const dim = (c, k) => c.map(x => x * k), special = city.places['Neyland Stadium']?.[2], own = handmade(city), arena = city.places['Thompson-Boling Arena'][2], named = new Set([riviera(city), ...landmarks(city).map(m => m.b)]), kit = new Kit(root, Geo), walls = new Walls(), shopM = lit(parallax(windows(glow(new THREE.MeshStandardMaterial({ ...shops(), vertexColors: true, envMapIntensity: 1.1 }), 0, 1.7), '8.,1', .85), .24)), PIECE = 120, cells = new Map(); walls.load(1024);
  // Colours and sizes of one building. Its own dice, so it looks the same whenever it is built.
  const skin = bi => { const b = city.buildings[bi], r = rng(bi * 7919 + 77), L = b.look, pick = tints[L][Math.floor(r() * tints[L].length)], tint = bi === own[0] ? [1.1, 2.1, 2.1] : bi === arena ? lin(0xd6bf9b) : pick, house = L === 6; return { b, r, L, tint, house, n: b.p.length, c: b.p.reduce((s, q) => [s[0] + q[0] / b.p.length, s[1] + q[1] / b.p.length], [0, 0]), par: house ? 0 : L === 3 ? 1.2 : .75, trim: L === 3 ? lin(0x6b6e70) : L === 0 ? lin(0xcfc3ad) : dim(tint, 1.12), roof: lin(house ? [0x4d4742, 0x5a4a40, 0x3f454a][Math.floor(r() * 3)] : [0x8b867c, 0x77736c, 0xa8a398][Math.floor(r() * 3)]) }; };
  const cap = (T, b, y, up, col, tri) => { const k0 = T.p.length / 3; for (const q of b.p) { T.p.push(q[0], y, q[1]); T.n.push(0, up, 0); T.c.push(...col); T.u.push(0, 0); T.l.push(PLAIN); } for (const [i, j, k] of tri) { const A = b.p[i], B = b.p[j], C = b.p[k], s = ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) * up; T.i.push(k0 + i, ...(s > 0 ? [k0 + k, k0 + j] : [k0 + j, k0 + k])); } };
  const span = (b, L, l, bi, k, y0, y1, r) => { const rows = Math.max(1, Math.round((y1 - y0) / FLOOR[L])), bays = Math.max(1, Math.round(l / BAY[L])), u = Math.floor(r * 4) / 4 + (bi * 7 + k * 3) % 37, v = (bi + k * 5) % 29; return l < 1.7 ? [.002, 0, .03, rows / 4] : [u, v, u + bays / 4, v + rows / 4]; }; // whole steps along the picture change nothing by day, but give each wall its own lit windows
  // From far away a building is just its walls and roof
  function simple(T, bi) {
    const { b, tint, L, house, c: [cx, cz], par, trim, roof } = skin(bi), top = b.top + par;
    b.p.forEach((a, k) => { const c = b.p[(k + 1) % b.p.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < .8) return; const y0 = b.over ? b.lo : b.lo - 1.2, quad = (y0, y1, uv, c0, c1) => T.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], [-dz / l * b.s, 0, dx / l * b.s], uv, c0, c1); T.k = L; quad(y0, b.top, span(b, L, l, bi, k, b.lo, b.top, .3), tint, tint); T.k = PLAIN; if (par) quad(b.top, top, null, trim, trim);
      if (house) { const q = p => [p[0] + (p[0] - cx) * .06, b.top - .1, p[1] + (p[1] - cz) * .06], h = [cx, b.top + Math.min(3.4, 1 + Math.sqrt(b.area) * .16), cz]; T.quad(q(a), q(c), h, h, null, null, roof); } });
    if (!house) cap(T, b, top - .02, 1, roof, THREE.ShapeUtils.triangulateShape(b.p.map(q => new THREE.Vector2(...q)), []));
  }
  // Up close it gets shop fronts, ledges, awnings, roof edges and machinery. S takes the shop fronts, T the rest.
  function detailed(S, T, bi, first) {
    const { b, r, L, tint, house, n, c: [cx, cz], par, trim, roof } = skin(bi), top = b.top, mine = own.includes(bi); T.k = PLAIN;
    b.p.forEach((a, k) => {
      const c = b.p[(k + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < .05) return; const ox = -dz / l * b.s, oz = dx / l * b.s, N = [ox, 0, oz], mxx = (a[0] + c[0]) / 2, mzz = (a[1] + c[1]) / 2, g0 = b.over ? b.lo : Math.min(city.ground(...a), city.ground(...c)) + CURB, face = city.edge(mxx + ox * 2.5, mzz + oz * 2.5) < 4.5;
      const wall = (g, y0, y1, uv, c0, c1 = c0, k = PLAIN) => { if (y1 - y0 > .02) { if (g === T) g.k = k; g.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], N, uv, c0, c1); T.k = PLAIN; } };
      const store = !mine && !named.has(bi) && face && l > 4 && (L === 0 || L === 1 || L === 7) && top - g0 > 4.6, ys = store ? g0 + 4.3 : g0; if (!b.over) wall(T, b.lo - 1.2, g0, null, dim(trim, .45), dim(trim, .5));
      if (store) { const m = Math.max(1, Math.round(l / 4)), o = Math.floor(r() * 8); wall(S, g0, ys, [bi % 31 + o / 8, bi % 17, bi % 31 + (o + m) / 8, bi % 17 + 1], [.62, .62, .62], [1, 1, 1]); }
      const uv = span(b, L, l, bi, k, ys, top, r());
      if (first && top > ys && bi !== own[0]) kit.add({ a, c, l, ox, oz, look: L, ys, top, g0, trim, cornice: L < 2 && l > 2 && b.h < 60 && !!par, store });
      if (top > ys) { const mid = Math.min(top, ys + 5); wall(T, ys, mid, [uv[0], uv[1], uv[2], uv[1] + (uv[3] - uv[1]) * (mid - ys) / (top - ys)], dim(tint, store ? .82 : .6), tint, L); wall(T, mid, top, [uv[0], uv[1] + (uv[3] - uv[1]) * (mid - ys) / (top - ys), uv[2], uv[3]], tint, tint, L); }
      if (par) { wall(T, top, top + par, null, dim(trim, .8), trim); const w = .35, i = (p, y) => [p[0] - ox * w, y, p[1] - oz * w]; T.quad([a[0], top + par, a[1]], [c[0], top + par, c[1]], i(c, top + par), i(a, top + par), [0, 1, 0], null, trim); T.quad(i(a, top), i(c, top), i(c, top + par), i(a, top + par), [-ox, 0, -oz], null, dim(trim, .5), dim(trim, .7)); }
      const ledge = (y, h, w, col) => { const ex = dx / l * w, ez = dz / l * w, A = [a[0] - ex, a[1] - ez], B = [c[0] + ex, c[1] + ez], o = (p, y) => [p[0] + ox * w, y, p[1] + oz * w], q = (p, y) => [p[0], y, p[1]]; T.quad(o(A, y), o(B, y), o(B, y + h), o(A, y + h), N, null, dim(col, .85), col); T.quad(q(A, y), q(B, y), o(B, y), o(A, y), [0, -1, 0], null, dim(col, .4)); T.quad(o(A, y + h), o(B, y + h), q(B, y + h), q(A, y + h), [0, 1, 0], null, col); };
      if (l > 2 && par) { if (L < 2 && b.h < 60) { ledge(top - .1, .55, .42, trim); if (store) ledge(ys - .12, .28, .16, trim); } else if (L === 2) ledge(top - .5, .5, .12, trim); }
      if (store && l > 5 && r() < .5) { const col = lin([0x7a2f22, 0x2b4a3a, 0x23364d, 0xb9702a, 0xcdbf9f][Math.floor(r() * 5)]), m = Math.max(1, Math.round(l / 4)), y = g0 + 3.15, w = 1.25; for (let i = 0; i < m; i++) { if (r() < .35) continue; const t0 = (i + .1) / m, t1 = (i + .9) / m, p = (t, o, y) => [a[0] + dx * t + ox * o, y, a[1] + dz * t + oz * o]; T.quad(p(t0, w, y - .55), p(t1, w, y - .55), p(t1, .02, y + .35), p(t0, .02, y + .35), null, null, col); T.quad(p(t1, w, y - .56), p(t0, w, y - .56), p(t0, .02, y + .34), p(t1, .02, y + .34), null, null, dim(col, .35)); T.quad(p(t0, w, y - .85), p(t1, w, y - .85), p(t1, w, y - .55), p(t0, w, y - .55), N, null, dim(col, .8)); } }
      if (house) { const P = q => [q[0] + (q[0] - cx) * .06, top - .1, q[1] + (q[1] - cz) * .06], A = P(a), B = P(c), h = [cx, top + Math.min(3.4, 1 + Math.sqrt(b.area) * .16), cz]; T.quad(A, B, h, h, null, null, roof); }
    });
    if (house) return;
    {
      const tri = THREE.ShapeUtils.triangulateShape(b.p.map(q => new THREE.Vector2(...q)), []); cap(T, b, top + .02, 1, roof, tri); if (b.over) cap(T, b, b.lo, -1, [.12, .12, .12], tri);
      if (b.area > 260 && !mine) for (let i = 0; i < Math.min(6, b.area / 400); i++) { const t = tri[Math.floor(r() * tri.length)], x = (b.p[t[0]][0] + b.p[t[1]][0] + b.p[t[2]][0]) / 3, z = (b.p[t[0]][1] + b.p[t[1]][1] + b.p[t[2]][1]) / 3, h = .6 + r() * 1.1; T.box(x, top + h, z, .9 + r() * 1.6, h, .8 + r() * 1.3, .5, lin(0x9a9c98)); }
    }
  }
  city.buildings.forEach((b, bi) => { if (bi === special) return buildStadium(root, city, Geo, lin); const [x, z] = skin(bi).c, i = Math.floor(x / PIECE), j = Math.floor(z / PIECE), k = i * 1000 + j; if (!cells.has(k)) cells.set(k, { list: [], box: new THREE.Box3(), near: null, kit: false, hid: false }); cells.get(k).list.push(bi); });
  // Every square's simple buildings live in two big batches, each drawn with one call: one for the main view, one for reflections
  const simpleOnes = [...cells.values()].map(c => { const g = new Geo(); g.k = PLAIN; for (const bi of c.list) simple(g, bi); const o = g.mesh(walls.mat).geometry; o.computeBoundingBox(); c.box.copy(o.boundingBox); return o; }), total = f => simpleOnes.reduce((s, g) => s + f(g), 0);
  const [far, ghost] = [0, 1].map(k => { const m = new THREE.BatchedMesh(cells.size, total(g => g.attributes.position.count), total(g => g.index.count), walls.mat); m.sortObjects = false; m.castShadow = !k; m.receiveShadow = true; m.userData.dry = true; for (const g of simpleOnes) m.addInstance(m.addGeometry(g)); if (k) m.layers.set(1); root.add(m); return m; }); [...cells.values()].forEach((c, i) => { c.i = i; }); for (const g of simpleOnes) g.dispose();
  const build = c => { const S = new Geo(), T = new Geo(); for (const bi of c.list) detailed(S, T, bi, !c.kit); c.kit = true; kit.at = null; c.near = [T.mesh(walls.mat), ...(S.i.length ? [S.mesh(shopM)] : [])]; root.add(...c.near); }, drop = c => { for (const m of c.near) { root.remove(m); m.geometry.dispose(); } c.near = null; };

  const solidFrom = root.children.length; buildPlaces(root, city, Geo, lin); const before = root.children.length, signs = buildSigns(root, city, Geo, lin); for (const o of root.children.slice(before)) if (o.position.lengthSq()) ranged.push({ o, c: o.position, from: 0, to: 750 });
  for (const o of root.children) if (o.userData.far) range(o, 0, o.userData.far);

  // ---------- trees, lamps, signals ----------
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), color = new THREE.Color();
  const scatter = (list, build) => { const m = new Map(); for (const o of list) { const k = Math.floor(o.x / CH) * 100 + Math.floor(o.z / CH); if (!m.has(k)) m.set(k, []); m.get(k).push(o); } for (const l of m.values()) build(l); };
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  scatter(city.trees, l => { // leafy trees up close, cheap ones far off. Both are measured from one middle, so none shows twice or goes missing
    const { near, far } = plant(l), f = far(); f.computeBoundingSphere(); f.boundingSphere.radius += 4; root.add(f); range(f, 300, 1e9);
    for (const m of near) { m.boundingSphere = f.boundingSphere; root.add(m); range(m, 0, 300); }
  });
  { // street lamps: tall ones on most streets, old-style twin globes on Gay Street and around the square. Each kind is a post, its glowing part, and a soft cone of light.
    const c = lin(0x23272a), black = lin(0x15181a), w = lin(0xffc98a), tall = [new Geo(), new Geo()], twin = [new Geo(), new Geo()], post = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3 })), bulb = neon(.25, 6, { side: THREE.FrontSide });
    { const [g, h] = tall; g.box(0, .3, 0, .2, .3, .2, 0, c); g.box(0, 3.5, 0, .065, 3.5, .065, .78, c); g.box(0, 6.95, .8, .04, .04, .85, 0, c); g.box(0, 6.86, 1.65, .16, .07, .34, 0, c); h.box(0, 6.78, 1.65, .12, .02, .28, 0, w); }
    { const [g, h] = twin; g.box(0, .35, 0, .2, .35, .2, .78, black); g.box(0, 2.1, 0, .07, 2.1, .07, .78, black); g.box(0, 3.95, 0, .72, .05, .05, 0, black); for (const s of [-1, 1]) { g.box(s * .7, 4.08, 0, .1, .1, .1, 0, black); for (const [y, r] of [[4.3, .15], [4.42, .2], [4.56, .15]]) for (const a of [0, .78]) h.box(s * .7, y, 0, r, .1, r, a, lin(0xffdfae)); } }
    const cone = new THREE.ConeGeometry(3.6, 6.7, 20, 1, true).translate(0, 3.4, 1.65), beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec3 n,e; varying float h; void main(){ vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); h=position.y/6.75; n=normalMatrix*mat3(instanceMatrix)*normal; e=p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 n,e; varying float h; void main(){ float k=abs(dot(normalize(n),normalize(e))), d=length(e); gl_FragColor=vec4(vec3(1.,.72,.40)*k*k*pow(max(h,0.),2.2)*.30*(1.-smoothstep(120.,230.,d))*smoothstep(1.,7.,d),0.); }' });
    const old = [], modern = []; for (const t of city.lamps) (/^(South|North) Gay|^Market S|^Wall Ave|^Union Ave/.test(city.road(t.x, t.z)?.r.name || '') ? old : modern).push(t);
    for (const [list, [g, h], isTall] of [[modern, tall, 1], [old, twin, 0]]) { const G = g.mesh().geometry, B = h.mesh().geometry; scatter(list, l => { const a = inst(G, post, l.length), b = new THREE.InstancedMesh(B, bulb, l.length); l.forEach((t, i) => { a.setMatrixAt(i, M.compose(P.set(t.x, t.y - .1, t.z), Q.setFromEuler(E.set(0, t.yaw, 0)), S.set(1, 1, 1))); addLight(t.x + Math.sin(t.yaw) * 1.65 * isTall, t.z + Math.cos(t.yaw) * 1.65 * isTall, isTall ? 19 : 15, isTall ? 0xffb878 : 0xffcf9c, isTall ? .95 : .85); }); b.instanceMatrix = a.instanceMatrix; root.add(b); a.computeBoundingSphere(); b.boundingSphere = a.boundingSphere; range(a, 0, 600); range(b, 0, 1500);
      if (isTall) { const f = new THREE.InstancedMesh(cone, beam, l.length); f.instanceMatrix = a.instanceMatrix; f.boundingSphere = a.boundingSphere; f.userData.dry = true; f.renderOrder = 4; root.add(f); range(f, 0, 330, true); } }); }
  }
  const lamps = { mesh: null, list: city.signals.map((s, i) => ({ junction: s.junction, group: s.group, first: i * 6 })) }; { // signal poles; the lenses are one instanced mesh, coloured by js/life.js
    const g = new Geo(), c = lin(0x2b2f31), y = lin(0xd9a21c), k = lin(0x111111), lens = new THREE.PlaneGeometry(.2, .2); lens.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
    const on = lamps.mesh = inst(lens, neon(3, 9, { side: THREE.FrontSide }), city.signals.length * 6); on.castShadow = on.receiveShadow = false; on.frustumCulled = false; let n = 0;
    for (const s of city.signals) { const { x, z, h, ux, uz, arm, fx, fz } = s, yaw = Math.atan2(ux, uz), a = Math.atan2(fx, fz); g.box(x, h + 3.1, z, .1, 3.1, .1, yaw, c); g.box(x + ux * arm / 2, h + 6.1, z + uz * arm / 2, .06, .06, arm / 2, yaw, c);
      for (const t of [arm * .55, arm - .2]) { const X = x + ux * t, Z = z + uz * t; g.box(X, h + 5.7, Z, .19, .55, .14, a, y); g.box(X + fx * .14, h + 5.7, Z + fz * .14, .145, .5, .006, a, k); for (let i = 0; i < 3; i++) { on.setMatrixAt(n, M.compose(P.set(X + fx * .15, h + 5.35 + i * .35, Z + fz * .15), Q.setFromEuler(E.set(0, a, 0)), S.set(1, 1, 1))); on.setColorAt(n++, color.setHex(0x050505)); } } }
    root.add(g.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }))); } // not lit by the lamp field, which would wash the lights out at night

  // ---------- things that move ----------
  const props = {}, count = {}; for (const p of city.props) count[p.kind] = (count[p.kind] || 0) + 1;
  const barrelT = canvasTex(8, 64, (g, w, h) => { g.fillStyle = '#ff5f12'; g.fillRect(0, 0, w, h); g.fillStyle = '#f7f4ea'; g.fillRect(0, 12, w, 9); g.fillRect(0, 34, w, 9); });
  if (count.barrel) props.barrel = inst(new THREE.LatheGeometry([[0, .5], [.19, .5], [.2, .44], [.235, .1], [.25, -.4], [.33, -.42], [.33, -.5]].map(p => new THREE.Vector2(...p)).reverse(), 14), new THREE.MeshStandardMaterial({ map: barrelT, roughness: .55, side: THREE.DoubleSide }), count.barrel);
  const pm = carPaint(); // life.js has its own for the moving cars
  PARKED.forEach((c, t) => { const n = count['car' + t]; if (n) props['car' + t] = inst(parkedCar(c, t), pm, n); }); for (const p of city.props) if (p.tint !== undefined) p.color = new THREE.Color(PAINTS[Math.floor(p.tint * PAINTS.length)]);
  for (const k in props) props[k].frustumCulled = false;
  root.traverse(o => { if (o.isMesh && !o.userData.dry) o.layers.enable(1); }); // everything but the paint, the kit and the water can be reflected
  for (const m of root.children.slice(solidFrom)) if (m.isMesh && !m.isInstancedMesh && !m.isBatchedMesh && !ranged.some(q => q.o === m)) { m.geometry.computeBoundingSphere(); const q = m.geometry.boundingSphere; if (q.radius < 400) ranged.push({ o: m, c: q.center, from: 0, to: 1e9, r: q.radius }); } // hidden past the view distance setting
  const occ = new Occlusion(), blocks = new Map(), size = new THREE.Vector3(); for (const c of [...cells.values(), ...ground]) occ.add(c);
  root.updateMatrixWorld(true); for (const q of ranged) { const b = new THREE.Box3().setFromObject(q.o); if (b.isEmpty() || b.getSize(size).x > 500 || size.z > 500) continue; const m = b.getCenter(size), k = Math.floor(m.x / CH) * 100 + Math.floor(m.z / CH); if (!blocks.has(k)) blocks.set(k, { box: new THREE.Box3(), hid: false }); q.block = blocks.get(k); q.block.box.union(b); }
  for (const b of blocks.values()) occ.add(b);
  let view = 1e9, fine = 300; const field = bakeLights(city), all = [...cells.values()], frustum = new THREE.Frustum(), away = (c, p) => Math.hypot(Math.max(0, c.box.min.x - p.x, p.x - c.box.max.x), Math.max(0, c.box.min.z - p.z, p.z - c.box.max.z)); let dark = NIGHT.value;
  // Streaming: detailed squares are built nearest in view first, one each picture (more for up to ms), and squares left behind are dropped
  function stream(car, camera, ms = 0) {
    for (const c of ground) { const d = c.d = away(c, car), show = d >= 380 && !c.hid && d < view; c.skip = d > 420; if (c.skip) c.hid = false; c.m.visible = d < 380 && !c.hid; if (c.show !== show) far0.sheet.setVisibleAt(c.i, c.show = show); }
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const end = performance.now() + ms; let best;
    do { let score = 1e9; best = null; for (const c of all) { const d = c.d = away(c, car); if (c.near ? d > fine * 1.3 : d < fine) { if (c.near) { drop(c); continue; } const s = d * (frustum.intersectsBox(c.box) ? 1 : 3); if (s < score) { score = s; best = c; } } } if (best) build(best); } while (best && performance.now() < end);
    for (const c of all) { const close = !!c.near && c.d < fine * 1.3, show = !close && !c.hid && c.d < view; if (c.near) for (const m of c.near) m.visible = close && !c.hid && c.d < view; if (c.show !== show) far.setVisibleAt(c.i, c.show = show); }
  }
  return { root, props, lamps, shared, signs, field, occ, walls, cells: all, left(p) { return walls.left + all.filter(c => !c.near && away(c, p) < fine).length; }, quality(metres, detail, textures) { view = metres; fine = detail > 60 ? 300 : detail ? 200 : 110; kit.reach(detail); walls.load(1024 / textures); seen = null; }, update(car, t, camera, ms) { // camera: where this picture is taken from. ms: time to spend building, when nobody is looking
    kit.update(car.x, car.z); walls.step(ms || 3); occ.update(camera); stream(car, camera, ms); if (dark !== NIGHT.value || !seen) { dark = NIGHT.value; seen = null; } shared.car.value.copy(car); shared.time.value = t; hills.position.set(car.x, 0, car.z);
    if (!seen || Math.hypot(seen.x - car.x, seen.z - car.z) >= 25) { seen = { x: car.x, z: car.z }; for (const q of ranged) { const { c, from, to, dark: only, r = 0 } = q, d = Math.hypot(c.x - car.x, c.z - car.z); q.near = d >= from && d < to && d - r < view && (!only || !!dark); } }
    for (const q of ranged) q.o.visible = q.near && !q.block?.hid; } };
}

export const PAINTS = [0xe8e8e6, 0xe8e8e6, 0x16181b, 0x16181b, 0x7f868c, 0xa9aeb2, 0x8f1f1c, 0x23406b, 0x51606a, 0x3f4a38, 0xb5a789];
export function carPaint() {
  const pm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, metalness: .15, clearcoat: .8, clearcoatRoughness: .15, side: THREE.DoubleSide });
  return soak(lit(patch(pm, 'cars', s => { // lamps are marked in the uv: 5 a headlight, 6 a tail light; v 1 is not painted
    s.uniforms.uNight = NIGHT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp=uv.x; if(uv.y>.5) vColor.rgb=color.rgb;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp;').replace('#include <emissivemap_fragment>', 'if(vLamp>4.) totalEmissiveRadiance+=(vLamp>5.5?vec3(1.,.03,.015)*3.:vec3(1.,.92,.78)*5.)*uNight;');
  })));
}
