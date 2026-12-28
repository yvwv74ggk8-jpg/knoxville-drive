// Car physics. Runs with Rapier only (no graphics), so it can be tested outside the browser.
// Local axes: +Z forward, +X left, +Y up. The rigid body's origin is the centre of mass.
import { GROUP } from './course.js';
import { tune, aero, weigh, springRate } from './parts.js';
// Each car's real size, weight, gearing and engines, in metres, kg, Nm and hp. front, rear, nose and tail are measured
// from the centre of mass. The springs are matched to the car's own weight, so a load makes it sit lower, float more and
// bottom out sooner. unsprung = one wheel, tyre, brake and axle end, which hops over broken pavement.
// com = height of the balance point: half the track divided by the static stability factor the US safety agency (NHTSA) uses for rollovers,
// about 1.17 for big truck-based SUVs, 1.22 for crossovers and 1.47 for the Lexus IS. guard = the car brakes its outer wheels when it is about to tip.
// share = how much of the power goes to the rear wheels: 1 rear drive, 0 front drive.
// voice = which bank each cylinder fires on, in firing order, and how the engine sounds: see enginesound.js.
// The last number is how much heavier (or lighter) the engine is than the one the car came with, in kg.
const E = (name, hp, hpAt, nm, nmAt, red, cyl, idle, voice, kg = 0) => ({ name, hp, hpAt, nm, nmAt, red, cyl, idle, voice, kg });
export const CARS = {
  escalade: { name: '2017 Cadillac Escalade', drive: 'Four-wheel drive', mass: 2504, com: .745, guard: true, radius: .408, front: 1.45, rear: -1.496, track: .87, nose: 2.39, tail: -2.79, half: 1.0225, belt: 1.15, low: .34, top: 1.86, cabin: [-2.65, .85, .72],
    inertia: [5250, 5800, 1450], unsprung: 72, tyreHz: 9.8, tyreDamping: .34, rest: .47, sink: .14, arb: 1.5, share: .6, grip: .79, drag: .95, lift: .1, gears: [4.56, 2.97, 2.08, 1.69, 1.27, 1, .85, .65], reverse: 3.82, final: 3.23, color: '#0c0d0f',
    engines: [E('6.2L V8', 420, 5600, 624, 4100, 6000, 8, 600, 'gmv8'), E('5.3L V8', 355, 5600, 519, 4100, 5800, 8, 600, 'gmv8', -4), E('7.0L V8 (LS7)', 505, 6300, 637, 4800, 7000, 8, 750, 'ls7', -8)], throttles: [87, 95, 103] },
  is350: { name: '2007 Lexus IS 350', drive: 'Rear-wheel drive', mass: 1558, com: .525, radius: .331, front: 1.29, rear: -1.441, track: .77, nose: 2.09, tail: -2.485, half: .90, belt: .78, low: .22, top: 1.42, cabin: [-1.45, .75, .60],
    inertia: [2400, 2700, 620], unsprung: 42, tyreHz: 11.5, tyreDamping: .32, rest: .42, sink: .115, arb: .85, share: 1, grip: .96, drag: .48, lift: .1, gears: [3.52, 2.042, 1.4, 1, .716, .586], reverse: 3.22, final: 3.727, color: '#b9bec5',
    engines: [E('3.5L V6', 306, 6400, 376, 4800, 6600, 6, 650, 'lexusv6'), E('2.5L V6 (IS 250)', 204, 6400, 251, 4800, 6600, 6, 650, 'lexusv6', -8), E('5.0L V8 (IS F)', 416, 6600, 503, 5200, 6800, 8, 700, 'isf', 48)], throttles: [76, 82, 90] },
  terrain: { name: '2011 GMC Terrain', drive: 'Front-wheel drive', mass: 1748, com: .65, guard: true, radius: .365, front: 1.22, rear: -1.638, track: .79, nose: 2.14, tail: -2.567, half: .925, belt: 1.02, low: .28, top: 1.66, cabin: [-2.4, .75, .64],
    inertia: [3000, 3350, 820], unsprung: 48, tyreHz: 10.6, tyreDamping: .33, rest: .44, sink: .125, arb: 1.15, share: 0, grip: .84, drag: .72, lift: .1, gears: [4.58, 2.96, 1.91, 1.45, 1, .75], reverse: 2.94, final: 3.23, color: '#7d1520',
    engines: [E('2.4L 4-cylinder', 182, 6700, 233, 4900, 7000, 4, 680, 'ecotec'), E('3.0L V6', 264, 6950, 301, 5100, 7100, 6, 650, 'gmv6', 42), E('3.6L V6 (2013)', 301, 6500, 369, 4800, 7000, 6, 650, 'gmv6', 44)], throttles: [65, 70, 76] },
};
// Grip on pavement and off it, how soft the tyre is over bumps, and the extra weight of a set in kg
export const TYRES = {
  street: { name: 'All-season', note: 'Balanced everywhere', road: 1, dirt: 1, spring: 1 },
  sport: { name: 'Sport', note: 'Grips pavement best', road: 1.14, dirt: .85, spring: 1.1, kg: 4 },
  drift: { name: 'Drift', note: 'Slides early and easily', road: .8, dirt: .85, spring: 1.05, kg: 2 },
  offroad: { name: 'Off-road', note: 'Best on grass and potholes', road: .9, dirt: 1.45, spring: .75, kg: 28 },
};
const G = 9.81;
const V0 = 2.5;                           // below this speed (m/s) tyres act like dampers

// small vector helpers on plain {x,y,z}
const v = (x, y, z) => ({ x, y, z });
const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => v(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const norm = a => { const l = Math.hypot(a.x, a.y, a.z) || 1; return mul(a, 1 / l); };
const rot = (q, p) => {
  const t = mul(cross(q, p), 2);
  return add(add(p, mul(t, q.w)), cross(q, t));
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const toward = (x, t, d) => x < t ? Math.min(t, x + d) : Math.max(t, x - d);

// Tyre curve: grip builds to a broad peak at slip 1, then fades gently to SLIDE as the tyre lets go.
// The broad top and soft fade are what make a slide something you can hold.
const SLIDE = 0.78;
const curve = s => s < 1 ? s * (1.5 - .5 * s * s) : SLIDE + (1 - SLIDE) / (1 + .55 * (s - 1) * (s - 1));
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// What the driving help allows at each gas level. This is the heart of the car's character:
//   gentle (under ~40%)  the rear tyres hold, even with full steering
//   medium (~50 to 90%)  the rear steps out and the slide is held at an angle you steer
//   full   (over ~95%)   with the wheel well turned there is no help: the car comes around.
//                        With the wheel half turned or less it stays a big, held slide.
// steer is after the stick curve: half stick is about .37
export const gasLevels = (gas, steer = 1) => ({
  slip: .07 + .26 * ramp(.42, .85, gas),        // wheelspin allowed before power is trimmed
  angle: .09 + .38 * ramp(.42, .85, gas),       // slide angle allowed, radians
  help: 1 - ramp(.90, .99, gas) * ramp(.42, .75, Math.abs(steer)),   // how much help is left
});

export class Vehicle {
  // surfaceAt(x, z) -> { mu, drag, kind }
  // bumpAt(x, y, z) -> how far the real surface is above the smooth ground, in metres (optional)
  constructor(RAPIER, world, surfaceAt, groundGroups, bumpAt = null) {
    this.bumpAt = bumpAt; this.jolt = 0;
    this.R = RAPIER; this.world = world; this.surfaceAt = surfaceAt; this.groups = groundGroups;
    const b = this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true));
    this.colliders = [];
    this.wheels = [0, 1, 2, 3].map(i => ({ front: i < 2, omega: 0, spin: 0, len: 0, load: 0, contact: null, slip: 0, slipX: 0, surf: 'air', steer: 0, raw: 0, hub: 0, hubV: 0, hop: 0 }));
    this.setCar('is350');
    this.reset(0, 0, 0, 0);
  }

  // Swap the whole car. Call reset() after it, since the new one stands at its own height.
  setCar(id, engine = 0, tyre = 'street', mods = {}) {
    const S = this.spec = CARS[id];
    this.attachY = -(S.com - S.radius) + (S.rest - S.sink);
    for (const c of this.colliders) this.world.removeCollider(c, false);
    const R = this.R, col = (hx, y0, y1, z0, z1) => this.world.createCollider(
      R.ColliderDesc.roundCuboid(hx - .08, (y1 - y0) / 2 - .08, (z1 - z0) / 2 - .08, .08).setTranslation(0, (y0 + y1) / 2 - S.com, (z0 + z1) / 2).setCollisionGroups(GROUP.car)
        .setDensity(0).setFriction(0.35).setRestitution(0.12)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(9000), this.body);
    this.colliders = [col(S.half - .065, S.low, S.belt, S.tail + .04, S.nose - .02), col(S.cabin[2], S.belt - .03, S.top - .15, S.cabin[0], S.cabin[1])];
    this.wheels.forEach((w, i) => { w.x = i % 2 ? -S.track : S.track; w.z = i < 2 ? S.front : S.rear; w.len = S.rest - S.sink; });
    this.fit(engine, tyre, mods);
  }
  fit(engine, tyre, mods = {}) { this.engine = tune(this.spec.engines[engine], mods); this.tyre = TYRES[tyre]; this.boost = 0; this.aero = aero(mods);
    const S = this.spec, [ix, iy, iz] = S.inertia, W = weigh(S, S.engines[engine], this.tyre, mods); this.mass = W.kerb; this.shift = W.shift; this.lift = W.lift;
    this.body.setAdditionalMassProperties(W.kerb, v(0, W.lift, W.shift), v(ix + W.spin, iy + W.spin, iz), { x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.recomputeMassPropertiesFromColliders();
  }

  reset(x, y, z, yaw) {
    const b = this.body;
    b.setTranslation(v(x, y + this.spec.com + 0.05, z), true);
    b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    b.setLinvel(v(0, 0, 0), true); b.setAngvel(v(0, 0, 0), true);
    for (const w of this.wheels) { w.omega = 0; w.slip = 0; w.hub = w.hubV = w.raw = w.hop = 0; }
    Object.assign(this, { steer: 0, gear: 1, rpm: this.engine.idle, boost: 0, shiftT: 0, gearT: 0, throttle: 0, brake: 0, speed: 0, beta: 0, airT: 0, braking: false, latG: 0, load: 0, reversing: false, stun: 0 });
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1 (left +), handbrake bool, pitch -1..1 }
  step(dt, input) {
    const S = this.spec, MASS = S.mass, RADIUS = S.radius, REST = S.rest, RED = this.engine.red, IDLE = this.engine.idle, big = MASS / 1560, pitchy = S.inertia[0] / 2350, yawy = S.inertia[1] / 2650; // the feel was set on a 1560 kg car
    const b = this.body, q = b.rotation(), pos = b.translation(), com = add(pos, rot(q, v(0, this.lift, this.shift))), vel = b.linvel(), ang = b.angvel();
    const fwd = rot(q, v(0, 0, 1)), left = rot(q, v(1, 0, 0)), up = rot(q, v(0, 1, 0));
    const vF = dot(vel, fwd), vL = dot(vel, left), spd = Math.hypot(vel.x, vel.y, vel.z);
    this.speed = vF;
    this.beta = spd > 2 && this.grounded !== 0 ? Math.atan2(vL, Math.abs(vF)) : 0;

    // Pedals: the brake becomes reverse once the car has stopped, like GTA.
    let gas = input.throttle, brk = input.brake;
    if (this.reversing) { if (gas > .05 && vF > -1.5) this.reversing = false; }
    else if (brk > .05 && gas < .05 && vF < 0.6) this.reversing = true;
    if (this.reversing) [gas, brk] = [brk, gas];
    this.throttle = toward(this.throttle, gas, dt * 7 * this.engine.snap);
    this.brake = toward(this.brake, brk, dt * 9);
    this.braking = brk > .05;

    // Steering: full stick asks for roughly the most the front tyres can use at this speed.
    const maxSteer = clamp(0.155 + (S.front - S.rear + .02) * 10.5 / Math.max(vF * vF, 1), 0.1, 0.62);
    const asked = input.steer * maxSteer;
    let target = asked;
    if (vF > 5 && !this.reversing) {
      const ex = Math.sign(this.beta) * Math.max(0, Math.abs(this.beta) - .05);
      target += clamp(ex * (.2 + .6 * gasLevels(this.throttle, input.steer).help), -.55, .55);                                      // help countersteer
    }
    target = clamp(target, -.62, .62);
    this.steer += (target - this.steer) * (1 - Math.exp(-dt * 11));

    const force = v(0, 0, 0), torque = v(0, 0, 0);
    const push = (F, p) => { const t = cross(sub(p, com), F); force.x += F.x; force.y += F.y; force.z += F.z; torque.x += t.x; torque.y += t.y; torque.z += t.z; };

    // Suspension
    const down = mul(up, -1), k = springRate(S), c = 2 * 0.36 * Math.sqrt(k * MASS / 4);
    let grounded = 0;
    for (const w of this.wheels) {
      const a = add(pos, rot(q, v(w.x, this.attachY, w.z)));
      const hit = this.world.castRayAndGetNormal(new this.R.Ray(a, down), REST + RADIUS + (this.bumpAt ? .2 : 0), true, undefined, this.groups, undefined, b);
      let on = hit && dot(hit.normal, up) > .3;
      if (on && this.bumpAt) {
        // The tyre is a spring too. It rounds off sharp edges, then throws the wheel's own weight up or lets it drop.
        const p = add(a, mul(down, hit.timeOfImpact)); let raw = 0;
        for (const o of [-.11, 0, .11]) raw += this.bumpAt(p.x + fwd.x * o, p.y, p.z + fwd.z * o) / 3;
        if (!w.contact) { w.hub = raw; w.hubV = 0; }
        const W = 2 * Math.PI * S.tyreHz * this.tyre.spring, acc = clamp(W * W * (raw - w.hub) - 2 * S.tyreDamping * W * w.hubV, -160, 260);
        w.hubV += acc * dt; w.hub += w.hubV * dt; w.raw = raw; w.hop = acc * (S.unsprung + (this.tyre.kg || 0) / 4);
        this.jolt = Math.max(this.jolt, Math.abs(w.hubV));
        on = hit.timeOfImpact - w.hub < REST + RADIUS;
      }
      if (on) {
        const toi = hit.timeOfImpact - (this.bumpAt ? w.hub : 0);
        w.len = Math.max(.12, toi - RADIUS); w.n = hit.normal; w.contact = add(a, mul(down, toi)); grounded++;
        w.surface = this.surfaceAt(w.contact.x, w.contact.z, w.contact.y);
      } else { w.contact = null; w.load = 0; w.len = toward(w.len, REST, dt * 2.5); w.surf = 'air'; w.slip = 0; }
    }
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]; if (!w.contact) continue;
      const o = this.wheels[i ^ 1], comp = REST - w.len;
      const r = sub(w.contact, com), pv = add(vel, cross(ang, r)), vn = dot(pv, w.n) - w.hubV;          // a wheel moving up squeezes its damper
      const arb = (w.front ? 6500 : 4000) * big * S.arb * (o.len - w.len);
      const stop = comp > REST - .19 ? 160000 * big * (comp - REST + .19) : 0;
      w.pv = pv; w.r = r;
      // the stock springs: they hold the stock car at its own height, and added weight squeezes them further
      const s = MASS * G / 4 + k * (comp - S.sink);
      w.load = clamp(s + arb + stop - c * vn * (vn > 0 ? 1.15 : .85), 0, 26000 * big);
      push(mul(w.n, w.load), w.contact);
      if (this.bumpAt) w.load = clamp(w.load + w.hop, 0, 26000 * big);                           // what the tyre itself feels decides its grip
    }

    // Engine and gearbox
    const W = this.wheels, wAvg = (W[2].omega + W[3].omega) / 2 * S.share + (W[0].omega + W[1].omega) / 2 * (1 - S.share);
    const ratio = (this.reversing ? -S.reverse : S.gears[this.gear - 1]) * S.final;
    const free = Math.abs(wAvg * ratio) * 9.549;
    const launch = IDLE + 2600 * RED / 6900 * this.throttle;                                             // clutch slip off the line
    const rpmT = clamp(Math.max(free, launch * clamp(1 - Math.abs(vF) / 9, 0, 1), IDLE), IDLE, RED + 200);
    this.rpm += (rpmT - this.rpm) * (1 - Math.exp(-dt * 22));
    this.gearT += dt; this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.reversing) this.gear = 1;
    else if (this.shiftT === 0 && this.gearT > .45) {
      const at = g => Math.abs(vF) / RADIUS * S.gears[g - 1] * S.final * 9.549;
      const upAt = (3600 + 2950 * this.throttle) * RED / 6900, dnAt = (1700 + 2300 * this.throttle) * RED / 6900;
      if (this.gear < S.gears.length && at(this.gear) > upAt) { this.gear++; this.shiftT = .16; this.gearT = 0; }
      else if (this.gear > 1 && at(this.gear) < dnAt && at(this.gear - 1) < upAt - 500) { this.gear--; this.shiftT = .12; this.gearT = 0; }
    }
    const air = this.engine.air; if (air.gain) { const want = this.engine.boostAt(this.rpm) * ramp(.05, .8, this.throttle); this.boost += (want - this.boost) * (1 - Math.exp(-dt / (want > this.boost ? air.lag : .12))); }
    let drive = this.shiftT > 0 || free > RED + 150 ? 0 : this.engine.torque(this.rpm, this.boost) * this.throttle * .88;
    // Off the gas, the engine drags on the rear wheels: more at high revs, a little right down to a stop.
    // That little bit also holds the car on a slight slope, while a real hill gets it rolling.
    const coast = big * (27 + 120 * clamp((free - 700) / 4000, 0, 1)) * Math.abs(ratio) / 2 * clamp(1 - this.throttle / .12, 0, 1);
    // Traction help lets the tyres spin a bit, but not uselessly.
    const slipNow = (S.share === 1 ? Math.max(W[2].slipX, W[3].slipX) : S.share ? Math.max(...W.map(w => w.slipX)) : Math.max(W[0].slipX, W[1].slipX)) * (this.reversing ? -1 : 1);
    const lv = gasLevels(this.throttle, input.steer);
    // Flooring it in a straight line only spins the wheels. Add steering and it is on its own.
    if (Math.abs(this.beta) < .25) lv.help = Math.max(lv.help, .9 * (1 - ramp(.12, .35, Math.abs(input.steer))));
    if (drive > 0 && !input.handbrake) drive *= 1 - gasLevels(this.throttle, input.steer).help * clamp((slipNow - lv.slip) / .12, 0, .9);
    const perWheel = drive * ratio / 2;
    // Rollover protection, like the real SUVs have: when the inner wheels are close to lifting, the outer ones are braked, which
    // lets the tyres slide a little instead of tipping the car over.
    const L = W[0].load + W[2].load, Rt = W[1].load + W[3].load, outer = L > Rt ? 0 : 1, tip = S.guard && grounded > 1 && Math.abs(vF) > 6 ? 1 - ramp(.02, .13, Math.min(L, Rt) / Math.max(1, L + Rt)) : 0;
    const engI = .14 * ratio * ratio / 2, lsd = [0, 2].map(i => clamp(140 * (W[i].omega - W[i + 1].omega), -900, 900));

    // Tyres
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.steer = w.front ? this.steer : 0;
      const share = w.front ? 1 - S.share : S.share, stop = big * RADIUS / .345;          // share: this axle's part of the engine
      const I = 1.5 * S.unsprung / 44 + engI * share;
      let Td = share ? perWheel * share - (i % 2 ? -1 : 1) * lsd[i >> 1] : 0;
      let Tb = coast * share + this.brake * stop * (w.front ? 2350 : 1350);
      if (i % 2 === outer) Tb += tip * stop * 5200;
      if (!w.front && input.handbrake) Tb = 4200 * stop;
      else if (w.slipX < -.13 && Math.abs(vF) > 3) Tb *= .25;                               // anti-lock brakes
      let Fx = 0;
      if (w.contact && w.load > 0) {
        const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
        let f = add(mul(fwd, cs), mul(left, sn)); f = norm(sub(f, mul(w.n, dot(f, w.n))));
        const l = cross(w.n, f);
        const vx = dot(w.pv, f), vy = dot(w.pv, l), den = Math.max(Math.abs(vx), V0);
        const load0 = MASS * G / 4;
        const mu = w.surface.mu * S.grip * (w.surface.kind === 'road' || w.surface.kind === 'walk' ? this.tyre.road : this.tyre.dirt) * (w.front ? 1.10 : 1.17) * clamp(1.07 - .07 * w.load / load0, .7, 1.1);
        const pkX = .12, pkY = w.front ? .165 : .16;
        const tyre = om => {
          const sx = (om * RADIUS - vx) / den / pkX, sy = -vy / den / pkY, s = Math.hypot(sx, sy);
          const F = s < 1e-5 ? 0 : mu * w.load * curve(s) / s;
          return [F * sx, F * sy, s, F / (den * pkX)];                                      // last: N per m/s of slip
        };
        const K = tyre(w.omega);
        const den2 = I + dt * RADIUS * RADIUS * K[3];
        w.omega += dt * (Td - K[0] * RADIUS) / den2;
        w.omega = toward(w.omega, 0, dt * Tb / den2);
        const [fx, fy, s] = tyre(w.omega);
        Fx = fx; w.slip = s; w.slipX = (w.omega * RADIUS - vx) / den; w.slideSpeed = Math.hypot(w.omega * RADIUS - vx, vy);
        w.surf = w.surface.kind;
        const drag = -w.surface.drag * w.load * clamp(vx / .5, -1, 1);
        push(add(mul(f, fx + drag), mul(l, fy)), add(w.contact, mul(up, .05)));
      } else {
        w.omega = toward(w.omega + dt * Td / I, 0, dt * (Tb + 4) / I); w.slipX = 0;
      }
      w.spin = (w.spin + w.omega * dt) % (Math.PI * 2);
    }

    // Air
    push(mul(vel, -(S.drag + this.aero.drag) * spd), add(pos, mul(up, .05)));
    if (grounded > 2) {
      push(mul(up, -S.lift * spd * spd), pos); const lb = 4.448 * spd * spd / 44.7 ** 2 * clamp(vF / Math.max(spd, 1), 0, 1); // the parts only work with the air coming from the front
      for (const [n, z] of [[this.aero.front, S.front], [this.aero.rear, S.rear]]) if (n) push(mul(up, -n * lb), add(pos, mul(fwd, z)));
    }

    // Stability help: holds the slide at the angle the gas level allows, then steps back at full gas.
    this.help = 0; this.stun = Math.max(0, this.stun - dt); // a hard crash takes the help away for a moment
    if (grounded > 2 && vF > 1.5 && !this.stun && !input.handbrake && Math.abs(this.beta) < 1.25) {
      const yaw = dot(ang, up), side = Math.sign(this.beta) || 1;                          // side: + when sliding left
      const into = clamp(-input.steer * side, -1, 1);                                      // + steering into the turn, - countersteering
      const straight = (1 - ramp(.12, .35, Math.abs(input.steer))) * ramp(.8, .95, this.throttle), allow = Math.max(.09, lv.angle * (.62 + .38 * into)) * (1 - straight) + .01 * straight;
      const path = (force.x * left.x + force.y * left.y + force.z * left.z) / this.mass / Math.max(spd, 4), rate = (path - yaw) * side;  // how fast the slide grows
      const past = Math.abs(this.beta) + rate * .22 - allow;
      if (past > 0) {
        const s = side * Math.min(past * 26000, 9000) * yawy * lv.help * clamp((vF - 1.5) / 3, 0, 1);
        torque.x += up.x * s; torque.y += up.y * s; torque.z += up.z * s; this.help = s;
      }
    }
    // Jumps. As the front wheels leave a ramp the rear is still being pushed up, which would throw the nose down.
    // So that kick is damped, and in the air the car settles along its flight path. The stick can still tip it a little.
    this.airT = grounded ? 0 : this.airT + dt;
    const noseDown = dot(ang, left), frontUp = !this.wheels[0].contact && !this.wheels[1].contact;
    if (frontUp && up.y > .3 && spd > 4) {
      let tip = -Math.max(0, noseDown) * 9000, lean = 0;
      if (!grounded) {
        const nose = Math.asin(clamp(fwd.y, -1, 1)), aim = clamp(Math.atan2(vel.y, Math.hypot(vel.x, vel.z)) * .5, -.10, .16) - (input.pitch || 0) * .22;
        tip = (nose - aim) * 15000 - noseDown * 10500;
        lean = -Math.asin(clamp(left.y, -1, 1)) * 3500 - dot(ang, fwd) * 1500 - input.steer * 500;
      }
      const s = mul(add(add(mul(left, tip), mul(fwd, lean)), mul(up, grounded ? 0 : -dot(ang, up) * 700)), pitchy);
      torque.x += s.x; torque.y += s.y; torque.z += s.z;
    }
    this.grounded = grounded;
    this.latG = (force.x * left.x + force.y * left.y + force.z * left.z) / this.mass / G;
    b.applyImpulse(mul(force, dt), true);
    b.applyTorqueImpulse(mul(torque, dt), true);
  }
}
