// Day and night. One switch that every glowing thing listens to, plus the "light field": a picture of the whole city from
// above that says how much lamp and sign light falls on each spot, so thousands of lamps cost nothing.
import * as THREE from 'three';

export const NIGHT = { value: 0 }; // 0 day, 1 night; shared with every shader that cares
export const WET = { value: 0 }; // 0 dry, 1 pouring; eases between
export const CLOCK = { value: 0 }; // seconds since the game started, for things that sway or ripple
const glows = [], lights = [], blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
export const FIELD = { map: { value: blank }, box: { value: new THREE.Vector4() }, blank }, TALL = 110; // TALL: metres of ground height the picture can hold

export const glow = (mat, day, night) => { glows.push([mat, day, night]); mat.emissiveIntensity = NIGHT.value ? night : day; return mat; };
export function setNight(on) { NIGHT.value = +on; for (const [m, day, night] of glows) m.emissiveIntensity = on ? night : day; }
export const addLight = (x, z, radius, color, power = 1) => lights.push([x, z, radius, new THREE.Color(color), power]);

export function bakeLights(city) { // one dot every ground grid step; red, green, blue hold the light and alpha the height it falls on
  const { nx, nz, cell, x0, z0, G } = city, W = nx + 1, H = nz + 1, sum = new Float32Array(W * H * 3), px = new Uint8Array(W * H * 4);
  for (const [x, z, R, c, k] of lights) {
    const i0 = Math.max(0, Math.ceil((x - R - x0) / cell)), i1 = Math.min(nx, Math.floor((x + R - x0) / cell)), j0 = Math.max(0, Math.ceil((z - R - z0) / cell)), j1 = Math.min(nz, Math.floor((z + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * cell - x, z0 + j * cell - z) / R; if (d >= 1) continue; const f = (1 - d * d) ** 2 * k, o = (j * W + i) * 3; sum[o] += c.r * f; sum[o + 1] += c.g * f; sum[o + 2] += c.b * f; }
  }
  for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.min(255, Math.sqrt(sum[i * 3 + k] / 2) * 255); px[i * 4 + 3] = Math.max(0, Math.min(255, G[i] / TALL * 255)); }
  const t = new THREE.DataTexture(px, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; lights.length = 0;
  return { map: t, box: new THREE.Vector4(x0 - cell / 2, z0 - cell / 2, 1 / (W * cell), 1 / (H * cell)) };
}

// Changes a material's shader without losing changes made before
export function patch(mat, name, fn) {
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey(); mat.onBeforeCompile = (s, r) => { was.call(mat, s, r); fn(s); }; mat.customProgramCacheKey = () => key + name; return mat;
}
// A glowing material whose colour comes from each corner's own colour
export const neon = (day, night, o) => glow(patch(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, side: THREE.DoubleSide, ...o }), 'neon', s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=vColor.rgb;'); }), day, night);
// Lets lamp and sign light from the field fall on a material
export const lit = mat => mat.userData.lit ? mat : (mat.userData.lit = true, patch(mat, 'lit', s => {
  Object.assign(s.uniforms, { uNight: NIGHT, tField: FIELD.map, uField: FIELD.box });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vField;').replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 q=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      q=instanceMatrix*q;
    #endif
    vField=(modelMatrix*q).xyz; }`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vField; uniform sampler2D tField; uniform vec4 uField; uniform float uNight;').replace('#include <lights_fragment_begin>', `if(uNight>0.){ vec4 f=texture2D(tField,(vField.xz-uField.xy)*uField.zw); float h=vField.y-f.a*${TALL}., k=smoothstep(13.,2.,h)*smoothstep(-6.,-2.,h); vec3 w=inverseTransformDirection(normal,viewMatrix); totalEmissiveRadiance+=diffuseColor.rgb*f.rgb*f.rgb*2.4*k*(.62+.38*w.y); }
    #include <lights_fragment_begin>`);
}));
// Windows that are lit or dark one by one. cells: how many across and up in one repeat of the picture; share: how many are lit
export const windows = (mat, cells, share) => patch(mat, 'win' + cells + share, s => {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nfloat hw(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4758.5453);}').replace('#include <emissivemap_fragment>', `if(emissive.r*1.>0.){ vec2 q=vEmissiveMapUv*vec2(${cells}.), c=floor(q); float far=clamp(max(fwidth(q.x),fwidth(q.y))*1.6-.4,0.,1.);
    float on=mix(step(hw(c),${share.toFixed(2)})*(.45+.8*hw(c+7.)),${(share * .8).toFixed(2)},far); vec3 t=mix(mix(vec3(1.,.66,.34),vec3(.80,.92,1.),step(.78,hw(c+3.))),vec3(1.,.76,.48),far); totalEmissiveRadiance*=texture2D(emissiveMap,vEmissiveMapUv).rgb*t*on; }`);
});
