// How each picture is finished. The scene is drawn with real brightness first; then contact shading, fog, smoothing over
// time, glow, light shafts, exposure and colour grading are added from its colour and depth.
import * as THREE from 'three';
import { NIGHT, FIELD, TALL, WET } from './night.js';
import { SCREEN } from './shade.js';

const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (uniforms, frag, o) => new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 v;\n' + frag, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const target = o => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), M4 = () => new THREE.Matrix4(), V3 = () => new THREE.Vector3();
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true; const bare = new THREE.DepthTexture(1, 1); bare.compareFunction = THREE.LessEqualCompare; bare.needsUpdate = true;
export const MOVERS = 256; // things that move by themselves write 2 + their number into the picture's alpha
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5]);

export class Post {
  constructor(renderer) {
    this.r = renderer; this.glow = this.edges = this.ao = true; this.fog = 14; this.ssr = 0; this.n = 0; this.fresh = true; this.sun = V3(); this.dir = V3(); this.was = { p: V3(), view: M4(), proj: M4(), car: M4() };
    // one row per mover: the matrix from where its dots are now to where they were on screen, and a ball round it
    this.rows = new Float32Array(20 * MOVERS); this.table = new THREE.DataTexture(this.rows, 5, MOVERS, THREE.RGBAFormat, THREE.FloatType); this.table.needsUpdate = true; this.last = new Float32Array(16 * MOVERS); this.seen = new Int32Array(MOVERS); this.used = []; this.m = [M4(), M4(), M4(), M4()]; this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false;
    this.mains = [0, 1].map(() => target({ depthBuffer: true, depthTexture: new THREE.DepthTexture(2, 2, THREE.FloatType) })); this.done = [target(), target()]; this.mix = target(); this.shade = [0, 1].map(() => target({ format: THREE.RGFormat })); this.air = target(); this.mips = Array.from({ length: 6 }, () => target()); this.rays = target(); this.eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    const px = { value: new THREE.Vector2() }, t = { value: null }, U = this.U = { tD: { value: null }, uLens: { value: new THREE.Vector2() }, uP: { value: new THREE.Vector4() }, uR: { value: M4() }, uN: { value: 0 }, uPrev: { value: M4() }, uNow: { value: M4() }, uCarIn: { value: M4() }, uCarWas: { value: M4() }, uCarLow: { value: V3() }, uCarTop: { value: V3() }, tWas: { value: null }, uCam: { value: V3() }, uSunM: { value: M4() }, tSun: { value: null }, uSunOn: { value: 0 }, uSunDir: { value: V3() }, uFloor: { value: 0 }, uAir: { value: new THREE.Vector2(1, 14) } };
    const deep = `uniform highp sampler2D tD; uniform vec2 uLens; uniform vec4 uP; uniform float uN; float Z(vec2 q){ return uLens.x*uLens.y/(uLens.y-texture2D(tD,q).r*(uLens.y-uLens.x)); } vec3 at(vec2 q,float z){ return vec3((q*2.-1.+uP.zw)*uP.xy*z,-z); } float noise(vec2 p){ return fract(52.9829189*fract(dot(p+uN*5.588238,vec2(.06711056,.00583715)))); }\n`;
    // Contact shading: looks around each dot for nearby things that block light from the sky
    this.contact = pass({ ...U, px }, deep + `uniform vec2 px; vec3 see(vec2 q){ vec2 s=vec2(textureSize(tD,0)); q=(floor(q*s)+.5)/s; return at(q,Z(q)); } void main(){ float z=Z(v); if(z>260.){ gl_FragColor=vec4(1.,z,0.,1.); return; } vec3 p=see(v), a=see(v+vec2(px.x,0.))-p, b=p-see(v-vec2(px.x,0.)), c=see(v+vec2(0.,px.y))-p, d=p-see(v-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); float R=1.7, s=0., w=min(R/z/uP.y*.5,.22), h=noise(gl_FragCoord.xy-uN*5.588238)*6.2832; if(w<px.y*1.5){ gl_FragColor=vec4(1.,z,0.,1.); return; }
      for(int i=0;i<12;i++){ float k=(float(i)+.6)/12., g=h+float(i)*2.39996; vec2 q=v+vec2(cos(g)*uP.y/uP.x,sin(g))*w*k; vec3 e=see(q)-p; float l=dot(e,e); s+=max(0.,dot(e,n)-.015-z*.0012)/(l+.06)*max(0.,1.-l/(R*R)); }
      gl_FragColor=vec4(max(.0,1.-s*.155),z,0.,1.); }`);
    this.soften = pass({ t, px }, `uniform sampler2D t; uniform vec2 px; void main(){ vec2 m=texture2D(t,v).rg; float s=0.,w=0.; for(int x=-2;x<2;x++) for(int y=-2;y<2;y++){ vec2 q=texture2D(t,v+(vec2(x,y)+.5)*px).rg; float k=max(0.,1.-abs(q.y-m.y)/(m.y*.03+.05))+.0001; s+=q.x*k; w+=k; } gl_FragColor=vec4(s/w,m.y,0.,1.); }`);
    // Fog you can see light in: steps along each line of sight and adds the sun (where it is not blocked) or the street lamps
    this.haze = pass({ ...U, uNight: NIGHT, uWet: WET, tField: FIELD.map, uField: FIELD.box }, deep + `uniform mat4 uR,uSunM; uniform highp sampler2DShadow tSun; uniform vec3 uCam,uSunDir; uniform float uSunOn,uFloor,uNight,uWet; uniform vec2 uAir; uniform sampler2D tField; uniform vec4 uField;
      void main(){ float z=Z(v); vec3 e=(uR*vec4(at(v,1.),0.)).xyz; float len=length(e), D=min(z*len,420.); vec3 d=e/len; if(uWet>0.&&z>uLens.y*.99&&d.y<0.) D=min(D,max(0.,uCam.y-uFloor)/-d.y); // the lot's flat ground leaves no depth, and rain haze would swallow it
        float mu=dot(d,uSunDir), ph=.25*(1.-.42)/pow(1.42-1.30*mu,1.5)*.8+.04, j=noise(gl_FragCoord.xy), T=1., was=0.; vec3 L=vec3(0.); int N=int(uAir.y);
        for(int i=0;i<N;i++){ float k=(float(i)+j)/uAir.y, s=D*k*k, dt=D*(2.*float(i)+1.)/(uAir.y*uAir.y); vec3 p=uCam+d*s; float h=max(0.,p.y-uFloor), q=uAir.x*mix(.00040,.0011,uNight)*exp(-h/mix(26.,17.,uNight))*(1.+.35*sin(p.x*.021+p.z*.013)*sin(p.z*.027-p.x*.009))*(1.+2.2*uWet);
          float a=exp(-q*dt), lit=1.; if(uSunOn>0.){ vec3 c=(uSunM*vec4(p,1.)).xyz; if(all(greaterThan(c.xy,vec2(0.)))&&all(lessThan(c.xy,vec2(1.)))) lit=texture(tSun,vec3(c.xy,c.z-.0015)); }
          vec3 S=mix(mix(vec3(3.4,2.5,1.7)*2.6*lit*ph+vec3(.46,.55,.70)*.6,vec3(.50,.55,.60),uWet*.85),vec3(.10,.13,.20)*lit*ph*1.4*(1.-.9*uWet)+vec3(.020,.017,.018),uNight);
          if(uNight>0.){ vec4 f=texture2D(tField,(p.xz-uField.xy)*uField.zw); float y=p.y-f.a*${TALL}.; S+=f.rgb*f.rgb*3.4*smoothstep(10.,5.,y)*smoothstep(-4.,1.,y); }
          L+=T*S*(1.-a); T*=a; } gl_FragColor=vec4(L,T); }`);
    this.blend = pass({ ...U, t, tA: { value: null }, tF: { value: null }, qA: { value: new THREE.Vector2() }, uUse: { value: new THREE.Vector2() } }, deep + `uniform sampler2D t,tA,tF; uniform vec2 qA,uUse; void main(){ vec4 c=texture2D(t,v); 
      if(uUse.x>0.){ float z=Z(v), s=0., w=0.; vec2 g=floor(v/qA-.5)+.5; for(int i=0;i<4;i++){ vec2 q=(g+vec2(i&1,i>>1))*qA; vec2 a=texture2D(tA,q).rg; vec2 f=1.-abs(v-q)/qA; float k=max(.001,f.x*f.y)*(max(0.,1.-abs(a.y-z)/(z*.04+.08))+.001); s+=a.x*k; w+=k; } float o=s/w, l=dot(c.rgb,vec3(.3,.6,.1)); o*=o; c.rgb*=mix(o,1.,smoothstep(.25,1.5,l)*.75); }
      if(uUse.y>0.){ vec4 f=vec4(0.); float z=Z(v), w=0.; vec2 q=1./vec2(textureSize(tF,0)), g=floor(v/q-.5)+.5; for(int i=0;i<9;i++){ vec2 u=(g+vec2(i%3,i/3)-.5)*q, r=abs(v-u)/q; float k=exp(-dot(r,r)*.7)*(1./(1.+abs(Z(u)-z)*6./z)+.0001); k*=k; f+=texture2D(tF,u)*k; w+=k; } f/=w; c.rgb=c.rgb*f.a+f.rgb; } gl_FragColor=c; }`);
    // Smoothing over time: finds where each dot was in the last picture and averages the two. The car carries its own movement.
    this.blur = pass({ ...U, t, tH: { value: null }, px, uKeep: { value: 0 }, tM: { value: this.table } }, deep + `uniform sampler2D tM; uniform sampler2D t,tH; uniform vec2 px; uniform mat4 uR,uPrev,uNow,uCarIn,uCarWas; uniform vec3 uCarLow,uCarTop; uniform highp sampler2D tWas; uniform float uKeep; bool within(vec3 p,float o){ return all(greaterThan(p,uCarLow-o))&&all(lessThan(p,uCarTop+o)); }
      vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 rg(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); } vec3 dim(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 un(vec3 c){ return c/max(1e-4,1.-max(c.r,max(c.g,c.b))); }
      vec3 old(vec2 u){ vec2 S=1./px, p=u*S, c=floor(p-.5)+.5, f=p-c, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2, a=(c-1.)*px, b=(c+w2/w)*px, d=(c+2.)*px;
        return max(vec3(0.),(texture2D(tH,vec2(b.x,a.y)).rgb*w.x*w0.y+texture2D(tH,vec2(a.x,b.y)).rgb*w0.x*w.y+texture2D(tH,b).rgb*w.x*w.y+texture2D(tH,vec2(d.x,b.y)).rgb*w3.x*w.y+texture2D(tH,vec2(b.x,d.y)).rgb*w.x*w3.y)/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y)); }
      void main(){ vec4 c=texture2D(t,v); float z=1e9; vec2 o=v; vec3 m=vec3(0.), s=vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 q=v+vec2(x,y)*px; vec3 k=yc(dim(max(texture2D(t,q).rgb,0.))); m+=k; s+=k*k; float d=Z(q); if(d<z){ z=d; o=q; } }
        m/=9.; s=sqrt(max(s/9.-m*m,0.)); vec4 w=vec4((uR*vec4(at(o,z),0.)).xyz,1.), a=uNow*w, b=uPrev*w, l=uCarIn*w; bool mine=within(l.xyz,0.), near=!mine&&uCarTop.x>0.&&within(l.xyz,2.5); if(mine) b=uCarWas*l;
        float id=texture2D(t,o).a; if(id>1.5){ int i=min(int(id-1.5),${MOVERS - 1}); vec4 S=texelFetch(tM,ivec2(4,i),0); if(distance(w.xyz,S.xyz)<S.w){ b=mat4(texelFetch(tM,ivec2(0,i),0),texelFetch(tM,ivec2(1,i),0),texelFetch(tM,ivec2(2,i),0),texelFetch(tM,ivec2(3,i),0))*w; near=false; } } // the ball keeps out smoke and glass, which muddle the number
        vec2 u=v-(a.xy/a.w-b.xy/b.w)*.5; vec3 n=yc(dim(max(c.rgb,0.))); if(uKeep<=0.||b.w<=0.||u.x<0.||u.x>1.||u.y<0.||u.y>1.){ gl_FragColor=c; return; }
        float zw=uLens.x*uLens.y/(uLens.y-texture2D(tWas,u).r*(uLens.y-uLens.x)); bool bare=zw<b.w*.96-.1; // something nearer, such as the car, covered this dot a moment ago, so its old colour is no use
        vec3 h=bare?m:yc(dim(old(u))), e=s*(near?.7:1.15)+.002, d=h-m, r=abs(d/e); float k=max(r.x,max(r.y,r.z)); if(k>1.) h=m+d/k; float mv=length((v-u)/px); gl_FragColor=vec4(un(rg(mix(n,h,bare?.88:near?min(uKeep,.72):uKeep-min(.06,mv*.003)))),c.a); }`);
    // The eye getting used to the light: one dot that remembers how bright the picture has been
    this.look = pass({ t, tH: { value: null }, uDt: { value: 1 } }, `uniform sampler2D t,tH; uniform float uDt; void main(){ float s=0.; for(int x=0;x<8;x++) for(int y=0;y<8;y++) s+=log(.02+dot(min(texture2D(t,(vec2(x,y)+.5)/8.).rgb,vec3(6.)),vec3(.2126,.7152,.0722))); s=exp(s/64.); float w=texture2D(tH,vec2(.5)).r; gl_FragColor=vec4(uDt>=1.||!(w>0.)?s:mix(w,s,uDt),0.,0.,1.); }`);
    this.bright = pass({ t, px, uNight: NIGHT }, `uniform sampler2D t; uniform vec2 px; uniform float uNight; vec3 s(vec2 o){ vec3 c=min(texture2D(t,v+o*px).rgb,vec3(24.)); float l=max(c.r,max(c.g,c.b)); return c*smoothstep(mix(1.5,.75,uNight),mix(4.,2.2,uNight),l)/(1.+l*.12); }
      void main(){ gl_FragColor=vec4((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,1.); }`);
    this.down = pass({ t, px }, `uniform sampler2D t; uniform vec2 px; vec3 s(float x,float y){ return texture2D(t,v+vec2(x,y)*px).rgb; } void main(){ gl_FragColor=vec4(s(0.,0.)*.25+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125+(s(-2.,0.)+s(2.,0.)+s(0.,-2.)+s(0.,2.))*.0625,1.); }`);
    this.up = pass({ t, px }, `uniform sampler2D t; uniform vec2 px; vec3 s(float x,float y){ return texture2D(t,v+vec2(x,y)*px).rgb; } void main(){ gl_FragColor=vec4((s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))/16.*.85,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    // Light shafts: walk from each dot toward the sun and count how much open sky (alpha 0) is on the way
    this.shaft = pass({ t, uSun: { value: new THREE.Vector4() } }, `uniform sampler2D t; uniform vec4 uSun; void main(){ vec2 d=(uSun.xy-v)/22., p=v+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5); float a=0., w=1.; for(int i=0;i<22;i++){ a+=(1.-min(1.,texture2D(t,p).a))*w*step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.); w*=.955; p+=d; } vec2 q=(v-uSun.xy)*vec2(uSun.w,1.); gl_FragColor=vec4(vec3(a/13.7*uSun.z*exp(-dot(q,q)*1.6)),1.); }`);
    this.out = pass({ t, px, tB: { value: null }, tR: { value: null }, tE: { value: null }, uSharp: { value: 0 }, uNight: NIGHT }, `uniform sampler2D t,tB,tR,tE; uniform vec2 px; uniform float uNight,uSharp;
      void main(){ vec3 c=texture2D(t,v).rgb; if(uSharp>0.){ vec3 a=texture2D(t,v+vec2(px.x,0.)).rgb,b=texture2D(t,v-vec2(px.x,0.)).rgb,d=texture2D(t,v+vec2(0.,px.y)).rgb,e=texture2D(t,v-vec2(0.,px.y)).rgb, lo=min(c,min(min(a,b),min(d,e))), hi=max(c,max(max(a,b),max(d,e))); c=clamp(c+(c-(a+b+d+e)*.25)*uSharp,lo*.85,hi*1.12); }
        c+=texture2D(tB,v).rgb*mix(.16,.34,uNight)+texture2D(tR,v).r*mix(vec3(1.,.66,.36)*.15,vec3(.35,.48,.75)*.05,uNight);
        float l0=texture2D(tE,vec2(.5)).r; c*=mix(clamp(pow(.42/max(l0,.02),.38),.80,1.32),clamp(pow(.075/max(l0,.02),.22),.88,1.15),uNight); gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        c=clamp(gl_FragColor.rgb,0.,1.); float l=dot(c,vec3(.2126,.7152,.0722)); // grading: cool shadows, warm highlights, a little more colour and contrast
        c+=mix(mix(vec3(-.002,.001,.004),vec3(-.004,.002,.012),uNight),mix(vec3(.022,.008,-.018),vec3(.026,.006,-.020),uNight),smoothstep(.0,.65,l))*smoothstep(0.,.08,l);
        c=mix(vec3(l),c,mix(1.04,1.0,uNight)); vec3 k=sqrt(max(c,0.)); k=mix(k,k*k*(3.-2.*k),mix(.16,.10,uNight)); c=k*k; vec2 q=v-.5; c*=1.-dot(q,q)*mix(.32,.55,uNight); gl_FragColor.rgb=c;
        #include <colorspace_fragment>
      }`, { toneMapped: true });
  }
  size(w, h) {
    this.w = w; this.h = h; this.fresh = true; const at = k => [Math.max(2, Math.ceil(w / k)), Math.max(2, Math.ceil(h / k))]; for (const t of [...this.mains, ...this.done, this.mix]) t.setSize(w, h); for (const t of this.shade) t.setSize(...at(2)); this.air.setSize(...at(3));
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); this.rays.setSize(...at(4));
  }
  move(movers, camera, wasClip, n) { // movers: { n, ids, matrix (16 per id), radius (per id) }
    const R = this.rows, [now, was, out, here] = this.m, c = camera.position, W = this.was; for (const i of this.used) R[i * 20 + 19] = 0; this.used.length = 0;
    here.makeTranslation(c.x, c.y, c.z);
    for (let k = 0; k < (movers?.n || 0); k++) { const i = movers.ids[k]; now.fromArray(movers.matrix, i * 16); if (this.seen[i] === n - 1 && !this.fresh) was.fromArray(this.last, i * 16); else was.copy(now); this.seen[i] = n; now.toArray(this.last, i * 16);
      out.makeTranslation(-W.p.x, -W.p.y, -W.p.z).multiply(was).multiply(now.invert()).multiply(here).premultiply(wasClip).toArray(R, i * 20);
      const e = movers.matrix, o = i * 16; R[i * 20 + 16] = e[o + 12] - c.x; R[i * 20 + 17] = e[o + 13] - c.y; R[i * 20 + 18] = e[o + 14] - c.z; R[i * 20 + 19] = movers.radius[i]; this.used.push(i); }
    this.table.needsUpdate = true;
  }
  draw(mat, from, to, step = 1) { const u = mat.uniforms; if (from) { if (u.t) u.t.value = from.texture; u.px?.value.set(step / from.width, step / from.height); } this.quad.material = mat; this.r.setRenderTarget(to); this.r.render(this.quad, cam); }
  render(scene, camera, sun, { dt = .016, car = null, box = null, light = null, floor = 0, after = null, over = null, movers = null } = {}) {
    const r = this.r, m = this.mips, U = this.U, W = this.was, P = camera.projectionMatrix, e = P.elements, n = ++this.n, [main, last] = n & 1 ? this.mains : [this.mains[1], this.mains[0]], jump = camera.position.distanceTo(W.p) > 25 || W.night !== NIGHT.value; if (jump) this.fresh = true;
    // where this picture's dots were in the last one, worked out near the camera so far-away numbers stay exact
    camera.updateMatrixWorld(); const turn = M4().extractRotation(camera.matrixWorld), back = turn.clone().transpose(), move = M4().makeTranslation(camera.position.x - W.p.x, camera.position.y - W.p.y, camera.position.z - W.p.z), wasClip = M4().multiplyMatrices(W.proj, W.view);
    U.uNow.value.multiplyMatrices(P, back); U.uPrev.value.multiplyMatrices(wasClip, move); U.uR.value.copy(turn); U.uCam.value.copy(camera.position); U.uN.value = n % 64; U.uLens.value.set(camera.near, camera.far);
    if (car) { U.uCarIn.value.copy(car).invert().multiply(M4().makeTranslation(camera.position.x, camera.position.y, camera.position.z)); U.uCarWas.value.copy(wasClip).multiply(M4().makeTranslation(-W.p.x, -W.p.y, -W.p.z)).multiply(this.fresh ? car : W.car); U.uCarLow.value.copy(box.min); U.uCarTop.value.copy(box.max); } else U.uCarTop.value.copy(U.uCarLow.value.set(0, 0, 0));
    if (movers?.n || this.used.length) this.move(movers, camera, wasClip, n);
    W.p.copy(camera.position); W.view.copy(back); W.proj.copy(P); if (car) W.car.copy(car); W.night = NIGHT.value;
    if (this.edges) { const [x, y] = JITTER[n % 8]; e[8] += x * 2 / this.w; e[9] += y * 2 / this.h; camera.projectionMatrixInverse.copy(P).invert(); } U.uP.value.set(1 / e[0], 1 / e[5], e[8], e[9]);
    const S = SCREEN; S.on.value = this.ssr && !this.fresh ? 1 : 0; S.color.value = this.done[(n + 1) & 1].texture; S.depth.value = this.fresh ? S.none : last.depthTexture; S.to.value.copy(U.uPrev.value).multiply(turn); S.lens.value.set(camera.near, camera.far, this.edges ? n % 64 + 1 : 0, WET.value ? Math.min(this.ssr, 16) : this.ssr); // fewer steps: wet ground reflects far more of the screen
    r.setRenderTarget(main); r.render(scene, camera); S.on.value = 0; S.color.value = S.depth.value = S.none; const auto = r.autoClear, info = r.info.autoReset; r.autoClear = false; r.shadowMap.autoUpdate = false; r.info.autoReset = false; after?.(main);
    U.tD.value = main.depthTexture; U.tWas.value = this.fresh ? main.depthTexture : last.depthTexture; let now = main;
    if (this.ao) { this.draw(this.contact, this.shade[0], this.shade[0], 1); this.draw(this.soften, this.shade[0], this.shade[1]); }
    if (this.fog) { const s = light?.castShadow && light.shadow.map; U.uSunOn.value = s ? 1 : 0; U.tSun.value = s ? s.depthTexture : bare; if (s) U.uSunM.value.copy(light.shadow.matrix); U.uSunDir.value.copy(sun); U.uFloor.value += (floor - U.uFloor.value) * (this.fresh ? 1 : Math.min(1, dt)); U.uAir.value.y = this.fog; this.draw(this.haze, null, this.air); }
    const u0 = this.blend.uniforms; if (this.fog) { u0.tF.value = this.air.texture; u0.uUse.value.set(0, 1); this.draw(this.blend, main, this.mix); now = this.mix; }
    const done = this.done[n & 1], u = this.blur.uniforms; u.tH.value = this.done[(n + 1) & 1].texture; u.uKeep.value = this.edges && !this.fresh ? .92 : 0; if (this.edges || this.ssr) { this.draw(this.blur, now, done); now = done; }
    if (this.ao) { const to = now === this.mix ? done : this.mix; u0.tA.value = this.shade[1].texture; u0.qA.value.set(1 / this.shade[1].width, 1 / this.shade[1].height); u0.uUse.value.set(1, 0); this.draw(this.blend, now, to); now = to; } // after the smoothing, or the shade under the car would be dragged along the road
    const eye = this.eye[n & 1]; this.look.uniforms.tH.value = this.eye[(n + 1) & 1].texture; this.look.uniforms.uDt.value = this.fresh ? 1 : Math.min(.5, dt * 1.6); this.draw(this.look, now, eye);
    if (this.glow) {
      this.draw(this.bright, now, m[0]); for (let i = 1; i < m.length; i++) this.draw(this.down, m[i - 1], m[i]); for (let i = m.length - 1; i > 0; i--) this.draw(this.up, m[i], m[i - 1]);
      camera.getWorldDirection(this.dir); const facing = this.dir.dot(sun), s = this.sun.copy(camera.position).addScaledVector(sun, 1000).project(camera); this.shaft.uniforms.uSun.value.set(s.x * .5 + .5, s.y * .5 + .5, Math.max(0, Math.min(1, facing * 2 - .3)), this.w / this.h);
      this.draw(this.shaft, main, this.rays);
    }
    const o = this.out.uniforms; o.tB.value = this.glow ? m[0].texture : black; o.tR.value = this.glow ? this.rays.texture : black; o.tE.value = eye.texture; o.uSharp.value = this.edges ? .35 : 0; this.draw(this.out, now, null);
    P.copy(W.proj); camera.projectionMatrixInverse.copy(P).invert(); this.fresh = false; over?.(main); r.autoClear = auto; r.shadowMap.autoUpdate = true; r.info.autoReset = info;
  }
}
