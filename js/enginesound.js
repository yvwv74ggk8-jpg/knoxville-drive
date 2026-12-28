// What each engine sounds like. Builds the exhaust pulses of a few dozen engine cycles, which audio.js plays faster or slower with the revs.
// One cycle is two crank turns, so in the sound a tone at "order 4" is four beats per turn: the main note of a V8 (a V6 has 3, a four-cylinder 2).
// bank: the side each cylinder fires into, in firing order. A cross-plane V8's sides fire unevenly, which is its rumble.
// skew: degrees later that the right side is heard (the pipes differ in length), right: how loud that side is, uneven: how different each cylinder's pipe is
// body: ringing tones of the exhaust [Hz, dB, width], cut: where the stock muffler stops letting sound through, tick: injector clatter, growl: an intake that opens up near the top
export const VOICES = {
  gmv8:    { bank: 'LRLRRLRL', skew: 30, right: .74, uneven: .20, body: [[88, 7, 1.1], [190, 4, 1], [420, -3, .8]], cut: 620, tick: .5, growl: 0 },
  ls7:     { bank: 'LRLRRLRL', skew: 20, right: .80, uneven: .13, body: [[105, 5, 1], [260, 4, 1], [700, 3, .9]], cut: 1100, tick: .15, growl: .5 },
  isf:     { bank: 'LRLLRLRR', skew: 22, right: .82, uneven: .12, body: [[120, 4, 1], [340, 4, 1], [1100, 4, 1]], cut: 1000, tick: .35, growl: 1 },
  lexusv6: { bank: 'LRLRLR', skew: 13, right: .84, uneven: .17, body: [[130, 3, 1], [330, 5, 1.1], [950, 5, 1.2]], cut: 900, tick: .35, growl: 1 },
  gmv6:    { bank: 'LRLRLR', skew: 19, right: .80, uneven: .22, body: [[115, 4, 1], [270, 4, 1], [620, 2, 1]], cut: 780, tick: .6, growl: .2 },
  ecotec:  { bank: 'LLLL', skew: 0, right: 1, uneven: .10, body: [[125, 4, 1], [390, 6, 1.4], [820, 3, 1]], cut: 820, tick: 1, growl: 0 },
};
// Exhaust steps: how loud, how much of the highs get through, how even the pipes are, and how much it pops off the gas
export const PIPES = [{ loud: .62, open: 1, even: 1, pops: 0 }, { loud: .80, open: 1.45, even: .95, pops: .12 }, { loud: 1, open: 2.1, even: .6, pops: .5 }, { loud: 1.28, open: 3.6, even: .5, pops: 1 }];
export const CYCLES = 32, SIZE = 2880, REF = 2000;                                          // samples per cycle at 48 kHz and 2000 rpm

function random(seed) { return () => (seed = seed * 16807 % 2147483647) / 2147483647; }
// kind: 'pull' on the gas, 'coast' off it, 'idle' at low revs (where a big cam stumbles), 'intake' for the breathing side, 'tick' for the injectors
export function cycles(e, kind) {
  const v = VOICES[e.voice], pipe = PIPES[e.exhaust], n = v.bank.length, N = CYCLES * SIZE, out = new Float32Array(N), rnd = random(7919), lope = e.cam?.lope || 0;
  const wide = { pull: 15, coast: 20, idle: 10, intake: 24, tick: 4 }[kind] / 720 * SIZE, vary = { pull: .05, coast: .16, idle: .12 + .1 * lope, intake: .05, tick: .3 }[kind];
  const own = [...v.bank].map((_, i) => 1 + v.uneven * pipe.even * Math.sin(i * 2.4 + 1)), late = [...v.bank].map((_, i) => v.uneven * pipe.even * 22 * Math.sin(i * 1.7 + .5));
  let weak = 1;
  for (let c = 0; c < CYCLES; c++) for (let i = 0; i < n; i++) {
    const R = v.bank[i] === 'R'; let a = own[i] * (R ? 1 - (1 - v.right) * pipe.even : 1) * (1 + vary * (rnd() * 2 - 1)), at = (c + i / n) * SIZE + (late[i] + (R ? v.skew * pipe.even : 0) + (rnd() - .5) * vary * 14) / 720 * SIZE;
    if (kind === 'intake') a = (R ? .45 : 1) * (1 + .1 * Math.sin(i * 2.4));                 // both sides breathe through one box, one side nearer
    if (kind === 'idle' && lope) { if (rnd() < .3) weak = 1 - lope * .75 * rnd(); a *= weak * (1 + lope * .45 * Math.sin(2 * Math.PI * c / 4 + i * .3)); } // valve overlap makes some beats weak
    const from = Math.floor(at), end = Math.ceil(wide * 9);
    for (let k = 1; k < end; k++) { const t = (from + k - at) / wide, s = kind === 'tick' ? (rnd() * 2 - 1) * Math.exp(-t) : t * Math.exp(1 - t) * (1 - t * .32); out[(from + k + N) % N] += a * s; }
  }
  let m = 0, p = 0; for (const x of out) m += x; m /= N; for (let i = 0; i < N; i++) { out[i] -= m; p += out[i] * out[i]; } p = .3 / Math.sqrt(p / N); for (let i = 0; i < N; i++) out[i] *= p;
  return out;
}
