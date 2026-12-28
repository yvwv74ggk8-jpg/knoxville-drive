// One material for every wall in the city. The nine looks sit in one stack of pictures, so any mix of buildings can be drawn
// together. Windows and brick have real depth (parallax). Pictures start small and the sharp ones follow a little at a time.
import * as THREE from 'three';
import { NAMES, sheet } from './facades.js';
import { NIGHT, lit, patch } from './night.js';

export const PLAIN = NAMES.length, DEPTH = { value: 1 }; // PLAIN: the look with no picture, for roofs and trim
const N = NAMES.length, first = 128;
// Which way the picture runs along the surface (gu, gv: change of picture place per metre), and the normal it sits on
const frame = uv => `vec3 n0=normalize(vNormal)*(gl_FrontFacing?1.:-1.), q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition), a=cross(q1,n0), b=cross(n0,q0); vec2 dx=dFdx(${uv}), dy=dFdy(${uv}); float det=dot(q0,a); det=abs(det)<1e-14?0.:1./det; vec3 gu=(a*dx.x+b*dy.x)*det, gv=(a*dx.y+b*dy.y)*det; wT=gu/max(length(gu),1e-9); wB=gv/max(length(gv),1e-9); float far=length(vViewPosition);`;
// Follows the line of sight down into the height picture until it meets the surface
const dig = (deep, steps) => `float deep=uDeep*${deep.toFixed(3)}*(1.-smoothstep(45.,75.,far)); if(deep>0.){ vec3 V=vViewPosition/far; vec2 P=-vec2(dot(gu,V),dot(gv,V))/max(dot(n0,V),.2)*deep; float d=0., h=hollow(wU), ph=h, pd=0.; for(int i=0;i<${steps}&&d<h;i++){ pd=d; ph=h; d+=1./${steps}.; h=hollow(wU+P*d); } float k=(ph-pd)/max(1e-4,(ph-pd)+(d-h)); wU+=P*mix(pd,d,clamp(k,0.,1.)); }`;
const bend = 'normal=normalize(wT*m.x+wB*m.y+normal*sqrt(max(.05,1.-dot(m.xy,m.xy))));';
// The same depth for any material whose normal picture was made with its height kept in blue
export const parallax = (mat, deep, steps = 10) => patch(mat, 'deep' + deep, s => { s.uniforms.uDeep = DEPTH;
  s.fragmentShader = s.fragmentShader.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
    uniform float uDeep; vec2 wU; vec3 wT,wB; vec2 rawUv(){ return vNormalMapUv; }
    ${['Map', 'NormalMap', 'RoughnessMap', 'MetalnessMap', 'AoMap', 'EmissiveMap'].map(k => `#define v${k}Uv wU`).join('\n')}
    `).replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nvec2 hX,hY; float hollow(vec2 u){ return clamp(1.-textureGrad(normalMap,u,hX,hY).b*2.,0.,1.); }')
    .replace('#include <map_fragment>', `wU=rawUv(); hX=dFdx(wU); hY=dFdy(wU); { ${frame('rawUv()')} ${dig(deep, steps)} }\n#include <map_fragment>`)
    .replace('#include <normal_fragment_maps>', `{ vec3 m=texture2D(normalMap,wU).xyz*2.-1.; ${bend} }`);
});
export class Walls {
  constructor() {
    const stack = srgb => { const t = new THREE.DataArrayTexture(new Uint8Array(4 * N), 1, 1, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    this.maps = [stack(true), stack(false), stack(false), stack(true)]; this.size = 0; this.left = 0; this.job = null; for (const t of this.maps) t.onUpdate = () => { t.sent = t.version; }; this.sheets = []; const U = this.U = { tFc: { value: this.maps[0] }, tFn: { value: this.maps[1] }, tFo: { value: this.maps[2] }, tFe: { value: this.maps[3] }, uDeep: DEPTH, uDusk: NIGHT };
    this.mat = lit(patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1.2 }), 'walls', s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float look; varying vec2 vWu; varying float vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWu=uv; vLook=look;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vWu; varying float vLook; uniform highp sampler2DArray tFc,tFn,tFo,tFe; uniform float uDeep,uDusk; vec2 wU,wX,wY; float wL; vec3 wT,wB,wO; bool wP;
        const float SHARE[9]=float[9](.34,.34,.34,.42,1.,.5,.5,.34,.8);
        float hw(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4758.5453); } float hollow(vec2 u){ return clamp(1.-textureGrad(tFn,vec3(u,wL),wX,wY).b*2.,0.,1.); }`)
        .replace('#include <map_fragment>', `wL=floor(vLook+.5); wP=wL<${N - 1}.5; wU=vWu; wX=dFdx(vWu); wY=dFdy(vWu); wO=vec3(1.,.9,0.);
        if(wP){ ${frame('vWu')} ${dig(.26, 12)}
          diffuseColor.rgb*=textureGrad(tFc,vec3(wU,wL),wX,wY).rgb; wO=textureGrad(tFo,vec3(wU,wL),wX,wY).rgb; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wO.g;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=wO.b;')
        .replace('#include <normal_fragment_maps>', `if(wP){ vec3 m=textureGrad(tFn,vec3(wU,wL),wX,wY).xyz*2.-1.; ${bend} }`)
        .replace('#include <emissivemap_fragment>', `if(wP&&uDusk>0.){ vec2 q=wU*(wL==3.?8.:4.), c=floor(q); float s=SHARE[int(wL)], far=clamp(max(fwidth(vWu.x),fwidth(vWu.y))*(wL==3.?12.8:6.4)-.4,0.,1.), on=mix(step(hw(c),s)*(.45+.8*hw(c+7.)),s*.8,far); // windows come on one by one
          vec3 t=mix(mix(vec3(1.,.66,.34),vec3(.80,.92,1.),step(.78,hw(c+3.))),vec3(1.,.76,.48),far); totalEmissiveRadiance+=textureGrad(tFe,vec3(wU,wL),wX,wY).rgb*t*on*(wL==4.?.7:1.25)*uDusk; }`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=wO.r; reflectedLight.indirectSpecular*=wO.r;');
    }));
  }
  *paint(n) { // fills the stack: every look small first, then each one sharp
    const sizes = [n, n, n >> 1, n >> 1], data = sizes.map(s => new Uint8Array(s * s * 4 * N));
    for (const size of [first, n]) for (let i = 0; i < N; i++) {
      const s = this.sheets[i] ||= sheet(NAMES[i]); yield; const got = yield* s.layers(NAMES[i] === 'garage' ? 5 : 3.2, size);
      got.forEach((px, k) => { const S = sizes[k], m = Math.sqrt(px.length / 4), to = data[k]; const src = new Uint32Array(px.buffer, px.byteOffset, m * m), dst = new Uint32Array(to.buffer, i * S * S * 4, S * S), f = S / m; for (let y = 0; y < S; y++) { const Y = m - 1 - (y / f | 0), row = y * S; if (f === 1) dst.set(src.subarray(Y * m, Y * m + m), row); else for (let x = 0; x < S; x++) dst[row + x] = src[Y * m + (x / f | 0)]; } // the bottom row comes first
        if (size === n) { const t = this.maps[k]; if (t.sent) t.addLayerUpdate(i); t.needsUpdate = true; } }); // a stack not yet sent goes whole, or only these layers would arrive
      if (size === n) this.left--; yield;
      if (size === first && i === N - 1) { this.maps.forEach((t, k) => { t.dispose(); t.clearLayerUpdates(); t.sent = 0; t.image = { data: data[k], width: sizes[k], height: sizes[k], depth: N }; t.needsUpdate = true; }); yield 'small'; }
    }
  }
  load(n) { if (n === this.size) return; this.size = n; this.left = N; this.done = false; this.job = this.paint(n); if (!this.ready) { while (this.job.next().value !== 'small'); this.ready = true; } } // the small set is needed before the first picture
  step(ms) { if (!this.job) { if (this.done && this.sheets.length && this.maps.every(t => t.sent === t.version)) { this.sheets = []; for (const t of this.maps) t.image.data = null; } return; } const t = performance.now(); do if (this.job.next().done) { this.job = null; this.done = true; return; } while (performance.now() - t < ms); }
}
