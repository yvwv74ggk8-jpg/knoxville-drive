// Screen space reflections. Every shiny material (paint, glass, metal) follows its reflected ray through the last finished
// picture and its depth, and shows what the ray hits. Where the ray leaves the picture, the sky or street reflection stays.
import * as THREE from 'three';

const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
export const SCREEN = { on: { value: 0 }, color: { value: none }, depth: { value: none }, to: { value: new THREE.Matrix4() }, lens: { value: new THREE.Vector4() }, none }; // to: from this view into the last picture; lens: near, far, frame number, steps
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (s) {
  Object.assign(s.uniforms, { uSs: SCREEN.on, tSc: SCREEN.color, tSd: SCREEN.depth, uSm: SCREEN.to, uSl: SCREEN.lens });
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    uniform float uSs; uniform sampler2D tSc; uniform highp sampler2D tSd; uniform mat4 uSm; uniform vec4 uSl;
    float sDeep(vec2 q){ return uSl.x*uSl.y/(uSl.y-texture2D(tSd,q).r*(uSl.y-uSl.x)); }
    vec4 screenHit(vec3 p,vec3 n,vec3 v){ vec3 r=reflect(-v,n); if(r.z>.35) return vec4(0.); // toward the camera: nothing on screen to find
      float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+uSl.z*5.588238,vec2(.06711056,.00583715)))), t=.25+.02*length(p), g=1.; int N=int(uSl.w); float k=pow(60./t,1./uSl.w), a=t; t*=mix(1.,k,j); p+=n*.04;
      for(int i=0;i<N;i++){ vec4 c=uSm*vec4(p+r*t,1.); if(c.w<=0.) return vec4(0.); vec2 q=c.xy/c.w*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec4(0.); float d=c.w-sDeep(q);
        if(d>0.&&d<(t-a)*1.4+.25){ float b=t; for(int m=0;m<4;m++){ float h=(a+b)*.5; c=uSm*vec4(p+r*h,1.); if(c.w>sDeep(c.xy/c.w*.5+.5)) b=h; else a=h; } c=uSm*vec4(p+r*b,1.); q=c.xy/c.w*.5+.5; vec2 e=smoothstep(vec2(0.),vec2(.12),q)*smoothstep(vec2(0.),vec2(.12),1.-q); return vec4(min(texture2D(tSc,q).rgb,vec3(12.)),e.x*e.y*(1.-smoothstep(.1,.35,r.z))*(1.-smoothstep(35.,60.,b))); }
        a=t; t*=k; } return vec4(0.); }`).replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
    if(uSs>0.){
      #ifdef USE_CLEARCOAT
        vec4 sH=screenHit(geometryPosition,geometryClearcoatNormal,geometryViewDir); clearcoatRadiance=mix(clearcoatRadiance,sH.rgb,sH.a); radiance=mix(radiance,sH.rgb,sH.a*(1.-smoothstep(.2,.5,material.roughness)));
      #else
        if(material.roughness<.45){ vec4 sH=screenHit(geometryPosition,normal,geometryViewDir); radiance=mix(radiance,sH.rgb,sH.a*(1.-smoothstep(.25,.45,material.roughness))); }
      #endif
    }`);
};

// The car's own reflections: the street around it is drawn onto the six sides of a small cube, one side a frame
export class Probe {
  constructor(renderer) { this.r = renderer; this.cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }); this.rig = new THREE.CubeCamera(.5, 2500, this.cube); this.rig.children.forEach(c => c.layers.set(1)); this.gen = new THREE.PMREMGenerator(renderer); this.sky = [null, null]; this.n = -1; this.k = 0; this.at = new THREE.Vector3(1e9, 0, 0); this.on = true; }
  reset() { this.at.x = 1e9; this.n = -1; }
  render(scene, p, mats, power) { // returns true when it drew something
    if (!this.on) { for (const m of mats) if (m.envMap) m.envMap = null; return; }
    if (this.n < 0) { if (this.at.distanceTo(p) < 5 && mats.every(m => m.envMap)) return; this.at.copy(p); this.rig.position.set(p.x, p.y + .5, p.z); if (this.rig.coordinateSystem !== this.r.coordinateSystem) { this.rig.coordinateSystem = this.r.coordinateSystem; this.rig.updateCoordinateSystem(); } this.rig.updateMatrixWorld(); this.n = 0; }
    const r = this.r, all = !mats.every(m => m.envMap), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    do { r.setRenderTarget(this.cube, this.n); r.render(scene, this.rig.children[this.n]); } while (++this.n < 6 && all); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto;
    if (this.n >= 6) { this.n = -1; this.k ^= 1; this.sky[this.k] = this.gen.fromCubemap(this.cube.texture, this.sky[this.k]); for (const m of mats) { if (!m.envMap) m.needsUpdate = true; m.envMap = this.sky[this.k].texture; m.envMapIntensity = power; } }
    return true;
  }
}
