// Rain: the falling streaks, wet streets with puddles that mirror the lights, water in the potholes and a little less grip.
import * as THREE from 'three';
import { NIGHT, WET, CLOCK, FIELD, TALL, patch } from './night.js';
import { GROUP } from './course.js';

// Wet road grips 10% less. A copy, because the surfaces are shared constants
export const wetGrip = at => (x, z, y) => { const s = at(x, z, y); return WET.value ? { ...s, mu: s.mu * (1 - .1 * WET.value) } : s; };

const WATER = `uniform float uWet,uTime;
  float wh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float wn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y);}
  vec2 ripple(vec2 p,float t){ vec2 d=fract(p)-.5; float k=fract(t+wh(floor(p))), l=length(d), a=(l-k*.45)*34.; return d/max(l,1e-3)*sin(clamp(a,-3.14,3.14))*(1.-k)*(1.-smoothstep(.36,.5,l)); }`; // one ring in each square
const uniforms = s => Object.assign(s.uniforms, { uWet: WET, uTime: CLOCK });

// Downtown's ground: darker and glossier, with puddles along the kerbs. Goes inside the ground's own shader and uses its numbers
export function wetGround(s) {
  uniforms(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + WATER).replace('gN=vec3(pn.x,0.,-pn.y)*bump;', `vec3 gW=vec3(0.);
    if(uWet>0.){ float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y, soft=1.-w3*(1.-road), gut=smoothstep(-1.1,-.15,e)*road;
      float n=wn(p*.23)*.65+wn(p*.9)*.35+.22*gut-.35*(1.-smoothstep(.996,.9992,up))-.4*(1.-uWet);
      float pud=smoothstep(.55,.74,n)*mix(.35,1.,road)*soft, film=mix(.47,.28,uNight*near*road);
      diffuseColor.rgb*=mix(1.,mix(.8,.72,road),uWet*mix(1.,.6,w3)); gR=mix(gR,film,uWet*soft); gR=mix(gR,.07,pud); bump*=1.-.9*pud;
      vec2 rp=vec2(0.); if(pud*near>0.) rp=(ripple(p*2.6,uTime*1.3)+ripple(p*4.3+9.,uTime*1.7))*.10*pud*near;
      vec2 j=vec2(wh(gl_FragCoord.xy+uSl.z),wh(gl_FragCoord.yx+uSl.z*1.7))-.5; j*=step(.5,uSl.z); // the smoothing over time averages this into upright light streaks
      gW=vec3(rp.x+j.x*.06*uWet*soft*near,0.,rp.y+j.y*.06*uWet*soft*near); }
    gN=vec3(pn.x,0.,-pn.y)*bump+gW;`);
}

// Any other surface out in the rain: darker and shinier. pools: flat open asphalt (the test lot) also gathers puddles
export const soak = (mat, pools = false) => patch(mat, 'soak' + pools, s => {
  uniforms(s);
  if (pools) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + WATER + (pools ? '\nvarying vec3 vW; float pud;' : '')).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.46),uWet); diffuseColor.rgb*=mix(1.,.7,uWet);` + (pools ? `
    { float up=abs(inverseTransformDirection(normalize(vNormal),viewMatrix).y); vec2 p=vW.xz; pud=uWet>0.?smoothstep(.62,.80,wn(p*.23)*.65+wn(p*.9)*.35-.35*(1.-smoothstep(.996,.9992,up))-.4*(1.-uWet)):0.; roughnessFactor=mix(roughnessFactor,.07,pud); diffuseColor.rgb*=mix(1.,.7,uWet); }` : ''));
  if (pools) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance*=mix(1.,.4,uWet*(1.-pud));') // or the open lot would mirror the whole white sky
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    if(pud>0.){ vec2 rp=(ripple(vW.xz*2.6,uTime*1.3)+ripple(vW.xz*4.3+9.,uTime*1.7))*.10*pud*(1.-smoothstep(25.,70.,length(vViewPosition))); normal=normalize(normal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz); }`);
});

// Potholes fill with water. For the material that draws the broken pavement, after its depth has been added and after soak
export const wetHoles = mat => patch(mat, 'holes', s => {
  uniforms(s);
  s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    float pool=uWet*step(.75,vMapUv.y)*smoothstep(.40,.28,texture2D(normalMap,wU).b); diffuseColor.rgb*=mix(1.,.45,pool); roughnessFactor=mix(roughnessFactor,.07,pool);`)
    .replace('#include <emissivemap_fragment>', 'normal=normalize(mix(normal,normalize(vNormal),pool));\n#include <emissivemap_fragment>'); // water lies flat over the hole
});

// The falling streaks. Drawn straight onto the finished picture, so the smoothing over time cannot wash them out
const DROPS = 3500, BOX = new THREE.Vector3(36, 20, 36), FALL = new THREE.Vector3(1.5, -9, .6), mod = (a, m) => ((a % m) + m) % m;
export class Rain {
  constructor() {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(DROPS * 3); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = DROPS;
    const U = this.U = { uOff: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uFloor: { value: -1e4 }, uSlant: { value: new THREE.Vector3() }, uHead: { value: new THREE.Vector3() }, uAim: { value: new THREE.Vector3(0, 0, 1) }, uRes: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector2() }, tD: { value: null }, uCover: { value: 0 }, uWet: WET, uNight: NIGHT, tField: FIELD.map, uField: FIELD.box };
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 seed; uniform vec3 uOff,uCam,uSlant,uHead,uAim; uniform vec2 uRes; uniform float uCover,uWet,uNight,uFloor; uniform sampler2D tField; uniform vec4 uField; varying vec4 col; varying float deep; varying float side;
        void main(){ vec3 box=vec3(${BOX.x}.,${BOX.y}.,${BOX.z}.), head=mod(seed*box+uOff,box)-box*.5, tail=head-uSlant;
          vec4 h=projectionMatrix*vec4(mat3(viewMatrix)*head,1.), t=projectionMatrix*vec4(mat3(viewMatrix)*tail,1.);
          if(h.w<.5||t.w<.5||uCam.y+head.y<uFloor){ gl_Position=vec4(0.,0.,2.,1.); return; }
          vec4 p=mix(h,t,position.y); vec2 d=(t.xy/t.w-h.xy/h.w)*uRes*.5; d=d/max(length(d),1e-3);
          float want=.009*projectionMatrix[1][1]*uRes.y*.5/p.w, wide=clamp(want,1.2,4.); p.xy+=vec2(-d.y,d.x)*position.x*wide/uRes*p.w; gl_Position=p; deep=p.w; side=position.x;
          float a=uWet*min(1.,want/1.2+.35)*smoothstep(.6,1.,p.w)*(1.-smoothstep(14.,18.,length(head)))*(1.-.6*position.y)*mix(1.,smoothstep(6.,12.,p.w),uCover);
          vec3 c=vec3(.82,.86,.90); float k=.55;
          if(uNight>0.){ vec3 w=uCam+head; vec4 f=texture2D(tField,(w.xz-uField.xy)*uField.zw); float y=w.y-f.a*${TALL}.; vec3 l=f.rgb*f.rgb*1.6*smoothstep(10.,5.,y)*smoothstep(-4.,1.,y);
            vec3 r=w-uHead; float far=length(r); l+=vec3(1.,.92,.76)*smoothstep(.82,.95,dot(r/max(far,1e-3),uAim))*.9/(1.+far*far*.008);
            float b=max(l.r,max(l.g,l.b)); c=min(vec3(1.),(vec3(.5,.58,.72)*.12+l)/(.12+b)*min(1.,.35+b)); k=clamp(.18+b*.7,0.,.8); }
          col=vec4(c,a*k); }`,
      fragmentShader: `uniform highp sampler2D tD; uniform vec2 uRes,uLens; varying vec4 col; varying float deep; varying float side;
        void main(){ float z=uLens.x*uLens.y/(uLens.y-texture2D(tD,gl_FragCoord.xy/uRes).r*(uLens.y-uLens.x)); float a=col.a*smoothstep(0.,.4,z-deep)*(1.-.6*abs(side)); if(a<.004) discard; gl_FragColor=vec4(col.rgb,a); }` });
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o); this.cover = 0; this.under = false; this.n = 0;
  }
  // eye: the camera, vel: how fast it moves with the car, lamp and aim: where the headlights are and point
  update(dt, eye, vel, world, R, lamp, aim, floor) { // floor: where the ground is, on the lot, whose ground keeps no depth
    const U = this.U, c = eye.position, t = CLOCK.value;
    U.uCam.value.copy(c); U.uFloor.value = floor; for (const k of ['x', 'y', 'z']) U.uOff.value[k] = mod(FALL[k] * t - c[k], BOX[k]);
    U.uSlant.value.copy(FALL).sub(vel).divideScalar(50); U.uHead.value.copy(lamp); U.uAim.value.copy(aim).normalize();
    if (this.n++ % 8 === 0) this.under = !!world.castRay(new R.Ray(c, { x: 0, y: 1, z: 0 }), 30, true, undefined, GROUP.wheelRay); // shortcut: only bridge decks count, roofs have nothing to hit
    this.cover += ((this.under ? 1 : 0) - this.cover) * Math.min(1, dt * 4); U.uCover.value = this.cover;
  }
  draw(renderer, main, camera) {
    const U = this.U; U.tD.value = main.depthTexture; U.uRes.value.set(main.width, main.height); U.uLens.value.set(camera.near, camera.far); renderer.render(this.scene, camera);
  }
}
