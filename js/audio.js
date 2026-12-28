// All sound is generated here, so there are no audio files. The engines' own voices are in enginesound.js.
import { VOICES, PIPES, CYCLES, SIZE, REF, cycles } from './enginesound.js';

export class Sound {
  constructor() { this.on = true; }
  start(ctx) { // ctx: only given by the tests, which record the sound instead of playing it
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!ctx && !C) return;
    const c = this.ctx = ctx || new C(), G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.master = G(.0001, c.destination); const comp = c.createDynamicsCompressor(); comp.connect(this.master);
    const F = (type, f, q, to) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise; const src = to => { const s = c.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(); };
    // engine: pulses on and off the gas and at idle are mixed, then go through the exhaust's own ringing tones and the muffler
    const motor = G(.6, comp); this.motor = motor; this.eng = G(0, motor); this.lift = F('highshelf', 150, .7, this.eng); this.lp2 = F('lowpass', 900, .5, this.lift); this.lp = F('lowpass', 900, .7, this.lp2); let to = this.lp; this.body = [0, 1, 2].map(() => to = F('peaking', 200, 1, to));
    const sh = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 1.7 + .12) - Math.tanh(.12); } sh.curve = cv; sh.oversample = '2x'; sh.connect(to);
    this.breath = G(0, motor); this.breathF = F('bandpass', 420, .9, this.breath); this.tick = G(0, motor); const tickF = F('bandpass', 3800, 1.1, this.tick);
    this.mix = { pull: G(0, sh), coast: G(0, sh), idle: G(0, sh), intake: G(1, this.breathF), tick: G(1, tickF) };
    this.air = G(0, motor); this.airF = F('bandpass', 900, .7, this.air); src(this.airF);
    // boost: a whistle and a rush of air for turbos, a gear whine for superchargers
    this.whine = G(0, motor); this.whineF = F('lowpass', 5200, .5, this.whine); this.spin = [[1, .6, 'sine'], [2, .28, 'sine'], [3, .10, 'triangle']].map(([m, g, t]) => { const o = c.createOscillator(); o.type = t; o.connect(G(g, this.whineF)); o.start(); return [o, m]; });
    this.rush = G(0, motor); this.rushF = F('bandpass', 3000, 1.2, this.rush); src(this.rushF);
    this.skid = G(0, comp); this.skidF = F('bandpass', 1050, 7, this.skid); src(this.skidF); const s2 = F('bandpass', 1650, 9, this.skid); src(s2);
    this.roll = G(0, comp); this.rollF = F('bandpass', 500, .6, this.roll); src(this.rollF);
    this.wind = G(0, comp); src(F('lowpass', 520, .4, this.wind)); this.dirt = G(0, comp); src(F('lowpass', 260, .6, this.dirt));
    this.patter = G(0, comp); src(F('bandpass', 2400, .4, this.patter)); this.hiss = G(0, comp); src(F('highpass', 3000, .5, this.hiss)); // rain on the car, and tyres on a wet road
    this.hornG = G(0, comp); for (const f of [392, 494]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(F('lowpass', 1800, .7, this.hornG)); o.start(); }
    this.comp = comp; if (this.engine) this.setEngine(this.engine); if (!ctx) c.resume().catch(() => {});
  }
  setEngine(e) { // call when the engine or a part changes
    this.engine = e; if (!this.ctx) return; const c = this.ctx, t = c.currentTime + .02, v = VOICES[e.voice]; this.old?.forEach(s => s.stop(t));
    this.old = Object.keys(this.mix).map(k => { const b = c.createBuffer(1, CYCLES * SIZE, 48000), s = c.createBufferSource(); b.copyToChannel(cycles(e, k), 0); s.buffer = b; s.loop = true; s.playbackRate.value = e.idle / REF; s.connect(this.mix[k]); s.start(t); return s; }); // all started together, so the layers stay in step
    v.body.forEach(([f, g, q], i) => { const n = this.body[i]; n.frequency.value = f; n.gain.value = g; n.Q.value = q; }); this.load = this.turbo = this.hot = 0;
  }
  update(s) {
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (p, v, k = .04) => p.setTargetAtTime(v, t, k);
    set(this.master.gain, this.on && !s.paused ? .55 : .0001, .08);
    const e = this.engine, now = t, dt = Math.min(.1, now - (this.then ?? now)); this.then = now;
    if (e) {
      const v = VOICES[e.voice], pipe = PIPES[e.exhaust], lope = e.cam.lope || 0, load = s.shift ? 0 : s.throttle, x = Math.min(1.1, s.rpm / e.red), low = Math.max(0, 1 - Math.max(0, s.rpm - e.idle) / 1100), kind = e.air.kind, boost = kind ? s.boost : 0;
      const hunt = low * (1 - load) * (8 + 55 * lope) * (Math.sin(now * 5.3) + Math.sin(now * 8.7 + 1)) * .5; // the idle wanders, more with a big cam
      this.old.forEach(b => set(b.playbackRate, (s.rpm + hunt) / REF, .018));
      set(this.mix.idle.gain, low * (1 - load), .05); set(this.mix.pull.gain, (1 - low * (1 - load)) * (.12 + .88 * load) * (1 + .35 * boost), .03); set(this.mix.coast.gain, (1 - low) * (1 - load) * .55, .04);
      const cut = Math.min(9000, v.cut * pipe.open * (.75 + .75 * load + .75 * x) * (kind === 'turbo' ? .82 : 1)); set(this.lp.frequency, cut, .04); set(this.lp2.frequency, cut * 1.6, .04); // a turbo sits in the exhaust and softens it
      set(this.eng.gain, pipe.loud * (.30 + .26 * load + .20 * x), .04);
      set(this.lift.gain, 11 * low); // a slow idle is so deep that laptop speakers would lose it
      const wide = [0, .35, .8][e.throttle], roar = Math.max(0, Math.min(1, (x - .68) / .12)) * v.growl; // bigger throttle bodies let more intake noise out
      set(this.breath.gain, load * (.10 + .34 * wide + .34 * roar) * (.4 + x) * (kind === 'turbo' ? .5 : 1), .05); set(this.breathF.frequency, 260 + 420 * x + 160 * wide, .05);
      set(this.air.gain, load * x * (.035 + .05 * wide), .05); set(this.airF.frequency, 600 + s.rpm * .22); set(this.tick.gain, v.tick * (.05 + .05 * low), .05);
      if (kind === 'turbo') { // the shaft takes time to spin up, and lifting off dumps the air
        const big = e.air.lag > .5, was = this.turbo; this.turbo += (Math.max(boost, x * .25) - this.turbo) * (1 - Math.exp(-dt * (boost > was ? 6 : 1.6)));
        this.spin.forEach(([o, m]) => set(o.frequency, (big ? 2100 : 3000) * (.35 + this.turbo) * (m === 1 ? 1 : 1 + .5 * m), .03)); set(this.whineF.frequency, 9000); set(this.whine.gain, (big ? .045 : .028) * this.turbo ** 2, .04); set(this.rush.gain, .10 * boost * load + .01 * this.turbo, .04); set(this.rushF.frequency, 1800 + 2600 * this.turbo);
        if (this.load > .5 && load < .25 && this.hot > .35 && !s.paused) this.dump(this.hot, big); this.hot = Math.max(boost, this.hot - dt * 1.2);
      } else if (kind) { // belt driven, so the whine follows the revs exactly
        const roots = kind === 'roots'; this.spin.forEach(([o, m]) => set(o.frequency, s.rpm / 60 * (roots ? 9.6 : 34) * (roots ? m : [0, 1, 1.5, 2][m]), .018)); set(this.whineF.frequency, roots ? 4200 : 7000); set(this.whine.gain, (roots ? .050 + .120 * load : .015 + .070 * load) * x, .04); set(this.rush.gain, .05 * boost * load, .04); set(this.rushF.frequency, 2600);
      } else { set(this.whine.gain, 0); set(this.rush.gain, 0); }
      if (this.load > .6 && load < .2) this.burn = pipe.pops; this.burn = load > .3 || x < .35 ? 0 : (this.burn || 0) * Math.exp(-dt * 1.1); // leftover fuel pops in a freer exhaust
      if (!s.paused && this.burn > .04 && Math.random() < this.burn * dt * 26) this.pop(.25 + Math.random() * .6 * this.burn);
      this.load = load > this.load ? load : Math.max(load, this.load - dt * 5);
    }
    set(this.skid.gain, Math.min(2, s.skid * 2), .05); set(this.roll.gain, s.wheels ? Math.min(.32, s.speed / 95) : 0, .06); set(this.rollF.frequency, 380 + s.speed * 9); // squeal, then the hum of tread on pavement
    set(this.skidF.frequency, 900 + Math.min(500, s.speed * 12)); set(this.wind.gain, Math.min(.35, s.speed * s.speed / 9000)); set(this.dirt.gain, s.dirt ? Math.min(.9, s.speed / 18) : 0); set(this.hornG.gain, s.horn ? .16 : 0, .01);
    const rain = s.rain || 0; set(this.patter.gain, .10 * rain * (1 - .6 * (s.cover || 0)), .2); set(this.hiss.gain, s.wheels ? rain * Math.min(.12, s.speed / 250) : 0, .06);
  }
  honk(a) { // another driver's horn, quieter the farther away
    if (!this.ctx || !this.on || a <= 0) return; const c = this.ctx, t = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(a * .14, t + .02); g.gain.setValueAtTime(a * .14, t + .32); g.gain.exponentialRampToValueAtTime(.0005, t + .42); g.connect(this.comp);
    for (const f of [370, 466]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + .45); }
  }
  burst(a, type, from, to, q, secs) { // one short puff of noise
    if (!this.on) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + secs);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(a, t + Math.min(.012, secs * .1)); g.gain.exponentialRampToValueAtTime(.0005, t + secs); s.connect(f); f.connect(g); g.connect(this.motor); s.start(t, Math.random()); s.stop(t + secs + .02);
  }
  whee(a) { // someone sent flying: a slide whistle going up, and a soft bonk
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime;
    for (const [type, from, to, secs, loud] of [['sine', 500, 1900, .7, .10], ['triangle', 320, 90, .16, .3]]) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + secs); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud * (.4 + .6 * a), t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + secs); o.connect(g); g.connect(this.comp); o.start(t); o.stop(t + secs + .02); }
  }
  pop(a) { this.burst(a, 'bandpass', 900 + Math.random() * 500, 160, .8, .07); }
  dump(a, big) { this.burst(a * .28, 'bandpass', 4200, big ? 900 : 1500, 1.4, big ? .55 : .32); this.load = 0; this.hot = 0; }
  bump(a) { // a wheel dropping into a hole: a low knock with a little rattle
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(105 + Math.random() * 20, t); o.frequency.exponentialRampToValueAtTime(42, t + .09); g.gain.setValueAtTime(.12 + a * .55, t); g.gain.exponentialRampToValueAtTime(.001, t + .14); o.connect(g); g.connect(this.comp); o.start(t); o.stop(t + .15); this.thud(.06 + a * .22);
  }
  thud(a) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(90, t + .25); g.gain.setValueAtTime(Math.min(1, a), t); g.gain.exponentialRampToValueAtTime(.001, t + .35); s.connect(f); f.connect(g); g.connect(this.comp); s.start(t, Math.random()); s.stop(t + .4);
  }
}
