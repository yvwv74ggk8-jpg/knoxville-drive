// The Tennessee River: moving water that shows its depth, rocky banks, docks and boats.
import * as THREE from 'three';
import { rng } from './course.js';
import { canvasTex, SUN } from './scenery.js';
import { NIGHT, lit } from './night.js';
import { reflective } from './mirror.js';

export function buildRiver(root, city, shared, Geo, lin) {
  const { x0, z0, nx, nz, cell, G } = city, W = nx + 1;
  // Water. The picture of river depth makes shallows lighter and greener and puts broken foam along the banks.
  const depth = new Uint8Array(W * (nz + 1)); for (let i = 0; i < depth.length; i++) depth[i] = Math.max(0, Math.min(255, 128 - G[i] * 30));
  const dT = new THREE.DataTexture(depth, W, nz + 1, THREE.RedFormat); dT.unpackAlignment = 1; dT.magFilter = dT.minFilter = THREE.LinearFilter; dT.needsUpdate = true;
  const ripple = canvasTex(256, 256, (c, w, h) => { const im = c.createImageData(w, h), T = 2 * Math.PI / 256; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0, b = 0; for (const [i, j, s] of [[1, 2, .5], [-2, 3, .5], [5, -3, .5], [7, 9, .45], [-13, 5, .4], [12, -17, .35], [23, 14, .3], [-19, 27, .28], [31, -8, .22], [9, 37, .2]]) { const q = Math.cos((x * i + y * j) * T + i) * s; a += q * Math.sign(i) * .5; b += q * Math.sign(j) * .5; } im.data.set([128 + a * 30, 128 + b * 30, 250, 255], (y * w + x) * 4); } c.putImageData(im, 0, 0); }, false);
  const m = new THREE.MeshStandardMaterial({ color: 0x2b4a45, roughness: .12, metalness: 0, envMapIntensity: .6 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tN: { value: ripple }, tD: { value: dT }, uT: shared.time, uSun: { value: SUN }, uDim: NIGHT, uO: { value: new THREE.Vector4(x0 - cell / 2, z0 - cell / 2, 1 / (W * cell), 1 / ((nz + 1) * cell)) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wp; uniform sampler2D tN,tD; uniform float uT,uDim; uniform vec3 uSun; uniform vec4 uO; vec3 wN; float foam;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p=wp.xz, q=(p-uO.xy)*uO.zw; float d=clamp((texture2D(tD,q).r*255.-128.)/30.,0.,4.); if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)d=4.;
        float dist=length(p-cameraPosition.xz), soft=1./(1.+dist*.012); vec2 flow=vec2(-.8,.35);
        vec2 n=(texture2D(tN,p*.045+flow*uT*.022).xy+texture2D(tN,mat2(.62,.785,-.785,.62)*p*.0173-flow*uT*.012).xy+texture2D(tN,mat2(.29,-.957,.957,.29)*p*.0071+flow*uT*.004).xy-1.5)*2.;
        wN=vec3(n.x,0.,n.y)*.34*soft; diffuseColor.rgb=mix(vec3(.20,.21,.12),mix(vec3(.055,.105,.085),vec3(.022,.060,.062),smoothstep(1.4,3.6,d)),smoothstep(.1,1.6,d));
        float lap=.45+.16*sin(uT*.9+p.x*.15+p.y*.11)+n.x*.35; foam=(1.-smoothstep(lap-.22,lap,d))*smoothstep(.35,.62,texture2D(tN,p*.11+uT*.01).x+n.y*.3)*soft; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.74,.70),foam*.7); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.8,foam);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(wN,0.)).xyz);')
      .replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,vec3(.075,.15,.17)*mix(1.,.05,uDim),.55*(1.-foam));\n#include <opaque_fragment>') // keeps the far water blue-green instead of the colour of the sky
     ;
  };
  const w = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2), reflective(m)); w.receiveShadow = w.userData.dry = true; root.add(w);

  // Rocks along both banks
  const r = rng(47), spots = [], at = (i, j) => G[j * W + i];
  for (let j = 1; j < nz; j++) for (let i = 1; i < nx; i++) { const a = at(i, j); if (a > -.1 && a < 2.2 && Math.min(at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)) < -.2) for (let k = 0; k < 2; k++) { const x = x0 + (i + r() - .5) * cell, z = z0 + (j + r() - .5) * cell, y = city.ground(x, z); if (y < .9 && y > -.5 && city.edge(x, z) > 2) spots.push([x, y, z, .25 + r() * r() * .75]); } }
  { const g = new THREE.IcosahedronGeometry(1, 0), o = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, flatShading: true }), spots.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color(); spots.forEach(([x, y, z, s], i) => { o.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s * 1.3, s * .8, s))); const v = .07 + r() * .09; o.setColorAt(i, C.setRGB(v, v * .95, v * .86)); }); o.receiveShadow = true; root.add(o); }

  // Docks from the map data, with boats tied up beside them
  const D = new Geo(), wood = lin(0x9b8a70), post = lin(0x5a4d3e), white = lin(0xf1f0ea), navy = lin(0x22384f), orange = lin(0xff8200), glass = lin(0x1b2730), berths = [];
  const wet = (x, z) => city.ground(x, z) < -.7;
  for (const p of city.docks) {
    const v = p.map(q => new THREE.Vector2(...q)), k = D.p.length / 3; for (const q of p) { D.p.push(q[0], .62, q[1]); D.n.push(0, 1, 0); D.c.push(...wood); D.u.push(0, 0); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) { const s = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); D.i.push(k + a, ...(s > 0 ? [k + c, k + b] : [k + b, k + c])); }
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); D.quad([a[0], .1, a[1]], [b[0], .1, b[1]], [b[0], .62, b[1]], [a[0], .62, a[1]], null, null, post, wood); for (let t = 0; t + 11 < l; t += 12) berths.push([a, b, (t + 6) / l]); if (l > 6) D.box(a[0], .5, a[1], .16, .9, .16, 0, post); });
  }
  const boat = (x, z, yaw, L, B, col, kind) => { // pointed hull, cabin and windshield
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (a, y, b) => [x + a * c + b * s, y, z - a * s + b * c], st = [[-L, .86], [-L * .2, 1], [L * .45, .82], [L * .8, .42], [L, .02]], h = kind ? 1.5 : 1.0;
    for (let i = 0; i < 4; i++) for (const e of [1, -1]) { const [a, p] = st[i], [b, q] = st[i + 1], y1 = h + Math.max(0, a / L) * .5, y2 = h + Math.max(0, b / L) * .5; D.quad(P(e * B * p * .8, -.2, a), P(e * B * q * .8, -.2, b), P(e * B * q, y2, b), P(e * B * p, y1, a), null, null, col, white); if (e > 0) D.quad(P(-B * p, y1 - .15, a), P(B * p, y1 - .15, a), P(B * q, y2 - .15, b), P(-B * q, y2 - .15, b), [0, 1, 0], null, lin(0xcfc6b4)); }
    D.quad(P(-B * .8, -.2, -L), P(B * .8, -.2, -L), P(B * .86, h, -L), P(-B * .86, h, -L), null, null, col, white); D.box(...P(0, h + .5, L * .05), B * .62, .65, L * .32, yaw, white); D.box(...P(0, h + .68, L * .06), B * .64, .28, L * .33, yaw, glass); D.box(...P(0, h + 1.22, 0), B * .7, .06, L * .42, yaw, white);
    if (kind) { D.box(...P(0, h + 1.8, -L * .05), B * .5, .5, L * .2, yaw, white); D.box(...P(0, h + 1.95, -L * .05), B * .52, .22, L * .21, yaw, glass); D.box(...P(0, h + 3, -L * .3), .03, 1.4, .03, yaw, post); D.box(...P(0, h + 4, -L * .3 - .55), .02, .32, .5, yaw, orange); }
  };
  const taken = []; let n = 0; for (const [a, b, t] of berths) for (const e of [1, -1]) { if (r() < .35) continue; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), big = r() < .4, B = big ? 1.9 : 1.25, L = big ? 6 : 3.7, x = a[0] + dx * t - dz / l * e * (B + .5), z = a[1] + dz * t + dx / l * e * (B + .5), ux = dx / l * L, uz = dz / l * L; if (!wet(x, z) || !wet(x + ux, z + uz) || !wet(x - ux, z - uz) || taken.some(q => Math.hypot(q[0] - x, q[1] - z) < 9) || city.docks.some(p => inside(p, x, z) || inside(p, x + ux * .8, z + uz * .8) || inside(p, x - ux * .8, z - uz * .8))) continue; taken.push([x, z]); boat(x, z, Math.atan2(dx, dz) + (r() < .5 ? Math.PI : 0), L, B, [navy, white, orange, lin(0x7c1f1c)][Math.floor(r() * 4)], big); n++; }

  { // a paddlewheel riverboat tied up below downtown
    const best = berthFor(city, wet); if (best) { const { x, z, yaw } = best, c = Math.cos(yaw), s = Math.sin(yaw), P = (a, y, b) => [x + a * c + b * s, y, z - a * s + b * c], red = lin(0xa3221d), box = (a, y, b, hx, hy, hz, col) => D.box(...P(a, y, b), hx, hy, hz, yaw, col);
      box(0, .5, 0, 4.4, .8, 15, white); box(0, 1.32, 15.4, 2.8, .5, 1.6, white); for (const [y, l, wd] of [[2.7, 13, 3.6], [5.5, 11, 3.2]]) { box(0, y, -.5, wd, 1.2, l, white); box(0, y + .15, -.5, wd + .03, .5, l - .6, glass); for (let k = -l; k <= l; k += 1.6) for (const e of [1, -1]) { box(e * wd, y, k - .5, .06, 1.2, .16, white); box(e * 4.2, y, k - .5, .06, 1.35, .06, white); } box(0, y + 1.42, 0, 4.5, .1, l + 1.4, red); for (const e of [1, -1]) box(e * 4.25, y - .55, 0, .04, .05, l + 1, white); }
      box(0, 7.9, 5, 1.7, 1, 1.9, white); box(0, 8.1, 5, 1.73, .45, 1.93, glass); box(0, 9, 5, 2, .09, 2.3, red); for (const e of [1, -1]) { box(e * 1.5, 9.4, 8.2, .32, 2.8, .32, lin(0x1c1c1e)); box(e * 1.5, 12.1, 8.2, .5, .22, .5, orange); }
      for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * Math.PI; for (const e of [-2.8, 0, 2.8]) D.box(...P(e, 1.6 + Math.sin(a) * 1.2, -17.4 + Math.cos(a) * 1.2), .08, .08, 1.25, yaw, red, -a); box(0, 1.6 + Math.sin(a) * 2.4, -17.4 + Math.cos(a) * 2.4, 3, .22, .1, red); } }
  }
  root.add(D.mesh(lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }))));
}
const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
function berthFor(city, wet) { // open water close to the bank, between the two bridges
  for (let x = 90; x < 260; x += 6) for (let z = 330; z < 520; z += 2) { if (!wet(x, z)) continue; const e = 6, gx = city.ground(x + e, z) - city.ground(x - e, z), gz = city.ground(x, z + e) - city.ground(x, z - e), yaw = Math.atan2(-gz, gx), s = Math.sin(yaw), c = Math.cos(yaw), clear = [-20, -10, 0, 10, 20].every(k => [-5, 5].every(a => { const X = x + a * c + k * s, Z = z - a * s + k * c; return wet(X, Z) && !city.docks.some(p => inside(p, X, Z)); })); if (clear) return { x, z, yaw }; } return null;
}
