// Engine and aero parts and what they do to power, torque, downforce, drag and weight. No graphics or sound here, so it can be tested on its own.
// Laid out like the Forza Horizon upgrade shop: conversions first, then engine parts in Stock, Street, Sport and Race steps.
export const IDLE = 900;                                                                    // the torque curves start here
// The pull of a stock engine rises gently to its peak, then falls so it makes its rated power where the real one does.
export function stockTorque(e, rpm) {
  const f = rpm < e.nmAt ? .243 * ((e.nmAt - rpm) / (e.nmAt - IDLE)) ** 2 : (1 - e.hp * 7121 / e.hpAt / e.nm) * ((rpm - e.nmAt) / (e.hpAt - e.nmAt)) ** 2;
  return e.nm * Math.max(.35, 1 - f);
}
const ramp = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// kg = added weight. at = where it sits: 1 is the nose, -1 the tail. up = how high it sits, as a share of the height of the car's waistline
// gain = extra torque at full boost. full(x) = how much of it is there at a share x of the redline. lag = seconds to build it.
export const PARTS = {
  air: { title: 'Aspiration', at: .6, up: .7, list: [
    { name: 'Natural', note: 'No boost' },
    { name: 'Twin turbo', note: 'Quick to build', gain: .52, lag: .35, kg: 45, kind: 'turbo', full: x => ramp(.16, .42, x) * (1 - .12 * ramp(.7, 1, x)) },
    { name: 'Big turbo', note: 'Laggy, most power', gain: .72, lag: .85, kg: 32, kind: 'turbo', full: x => ramp(.34, .64, x) },
    { name: 'Supercharger', note: 'Instant pull', gain: .43, lag: .06, kg: 50, kind: 'roots', full: x => ramp(-.1, .25, x) * (1 - .06 * ramp(.7, 1, x)) },
    { name: 'Centrifugal', note: 'Builds with revs', gain: .50, lag: .10, kg: 28, kind: 'centrifugal', full: x => Math.min(1, x * x * 1.12) }] },
  // stretch moves the whole curve up or down the rev range, which is what valve timing does
  cam: { title: 'Camshaft', at: .55, up: .75, list: [
    { name: 'Stock', note: 'Smooth idle' },
    { name: 'Torque', note: 'Low-end pull', kg: 1, stretch: .93, gain: .035, red: -200 },
    { name: 'Sport', note: 'Light lope', kg: 1, stretch: 1.055, gain: .015, red: 250, lope: .4 },
    { name: 'Race', note: 'Rough, high-revving', kg: 2, stretch: 1.13, gain: .012, red: 600, lope: 1 }] },
  throttle: { title: 'Throttle body', at: .55, up: .8, list: [
    { note: 'Stock size', top: 0, snap: 1 }, { note: 'Sport', top: .022, kg: 1, snap: 1.35 }, { note: 'Race', top: .042, low: -.012, kg: 1.5, snap: 1.7 }] },
  exhaust: { title: 'Exhaust', at: -.35, up: .3, list: [
    { name: 'Stock', note: 'Quiet', top: 0 },
    { name: 'Street', note: 'Cat-back', top: .025, kg: -4 },
    { name: 'Sport', note: 'Headers, cat-back', top: .06, low: .02, kg: -9 },
    { name: 'Race', note: 'Headers, straight pipe', top: .09, low: .015, kg: -18 }] },
  // Aero: front and rear = pounds of air pressing on that axle at 100 mph (four times less at 50), drag is added to the car's own
  splitter: { title: 'Front splitter', at: 1, up: .2, aero: true, list: [
    { name: 'None', note: 'Stock bumper' }, { name: 'Street', note: 'Low lip', front: 60, drag: .008, kg: 3 }, { name: 'Race', note: 'Long blade with support rods', front: 150, drag: .02, kg: 6 }] },
  canards: { title: 'Canards', at: .9, up: .45, aero: true, list: [
    { name: 'None', note: 'Clean corners' }, { name: 'Single', note: 'One fin each side', front: 35, drag: .012, kg: 1 }, { name: 'Double', note: 'Two fins each side', front: 65, drag: .026, kg: 2 }] },
  skirt: { title: 'Side skirts', at: 0, up: .25, aero: true, list: [
    { name: 'None', note: 'Stock sills' }, { name: 'Street', note: 'Seals the sides a little', front: 15, rear: 15, drag: -.006, kg: 5 }, { name: 'Race', note: 'Wide blades that seal the floor', front: 35, rear: 35, drag: -.01, kg: 8 }] },
  diffuser: { title: 'Rear diffuser', at: -.95, up: .25, aero: true, list: [
    { name: 'None', note: 'Stock bumper' }, { name: 'Street', note: 'Short, four fins', rear: 50, drag: -.005, kg: 4 }, { name: 'Race', note: 'Long, six fins', rear: 120, drag: .004, kg: 8 }] },
  wing: { title: 'Wing', at: -.95, up: 1.2, aero: true, list: [
    { name: 'None', note: 'Stock tail' }, { name: 'Spoiler', note: 'Low and in body color', rear: 65, drag: .006, kg: 4 }, { name: 'Race wing', note: 'Most rear grip, most drag', rear: 260, drag: .085, kg: 11 }] },
};
export const SLOTS = Object.keys(PARTS), ENGINE = SLOTS.filter(s => !PARTS[s].aero), AERO = SLOTS.filter(s => PARTS[s].aero);
export function aero(mods = {}) {
  const t = { front: 0, rear: 0, drag: 0 }; for (const s of AERO) { const p = pick(s, mods[s]); for (const k in t) t[k] += p[k] || 0; } return t;
}
export const throttleName = (car, i) => car.throttles[i] + ' mm';
const pick = (slot, i) => PARTS[slot].list[i] || PARTS[slot].list[0];

// The whole car's weight with this engine, these tyres and parts. Its springs stay the stock ones, so weight added at one end makes that end sit lower.
// shift = metres the balance point moves forward, lift = metres it moves up, height = how high it ends up, spin = what the added weight does to how hard the car is to turn, front = share on the front wheels
export function weigh(S, base, tyre, mods = {}) {
  let kg = tyre.kg || 0, zkg = 0, ykg = kg * (S.radius - S.com), spin = kg * 2; const put = (m, at, up) => { const z = at > 0 ? at * S.nose : -at * S.tail; kg += m; zkg += m * z; ykg += m * (up * S.belt - S.com); spin += m * z * z; };
  put(base.kg || 0, .6, .6); for (const s of SLOTS) put(pick(s, mods[s]).kg || 0, PARTS[s].at, PARTS[s].up);
  const kerb = S.mass + kg, shift = zkg / kerb, lift = ykg / kerb; return { kerb, shift, lift, height: S.com + lift, spin, front: (shift - S.rear) / (S.front - S.rear) };
}
// How hard each spring is, from the stock car's weight
export const springRate = S => S.mass * 9.81 / 4 / S.sink / 1.2;

// Puts the chosen parts on an engine. Returns the numbers the physics, the sound and the menu use.
export function tune(base, mods = {}) {
  const air = pick('air', mods.air), cam = pick('cam', mods.cam), th = pick('throttle', mods.throttle), ex = pick('exhaust', mods.exhaust);
  const red = base.red + (cam.red || 0), breathe = air.gain ? 1.5 : 1;                        // a boosted engine gains more from a freer flow
  const e = { ...base, exhaust: PARTS.exhaust.list.indexOf(ex), throttle: PARTS.throttle.list.indexOf(th), red, air, cam, th, ex, idle: base.idle + 200 * (cam.lope || 0), snap: th.snap };
  e.boostAt = rpm => air.gain ? air.full(rpm / red) : 0;                                     // boost it settles at with the gas held
  e.torque = (rpm, boost = e.boostAt(rpm)) => {
    if (rpm > red + 200) return 0; const x = rpm / red, flow = p => (p.low || 0) * (1 - x) + (p.top || 0) * breathe * x * x;
    return stockTorque(base, Math.max(IDLE, rpm / (cam.stretch || 1))) * (1 + (cam.gain || 0)) * (1 + flow(th) + flow(ex)) * (1 + (air.gain || 0) * boost);
  };
  e.hp = e.nm = 0; for (let r = 1000; r <= red; r += 25) { const t = e.torque(r), hp = t * r / 7121; if (hp > e.hp) { e.hp = hp; e.hpAt = r; } if (t > e.nm) { e.nm = t; e.nmAt = r; } }
  return e;
}
