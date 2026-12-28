// Says when the loading screen may lift: nothing left to build and a long run of steady frames. While frames are slow it
// first asks for lower picture quality, so that is done behind the screen and not in front of the player.
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
export class Settle {
  constructor() { this.total = 0; this.calm = 0; this.drop = 0; this.slowed = this.spare = false; this.last = []; }
  // ms: one frame's time. todo: how much is still to load. lower: whether there is a lighter quality level to go to
  feed(ms, todo, lower) { // answers 'lift', 'step' (go one level down) or ''
    ms = Math.min(ms, 1000); // cut short, so a background tab cannot use up the longest wait
    if (todo) return (this.total += ms) > 60000 ? 'lift' : ''; // never stuck, even on a very slow computer
    if ((this.calm += ms) > 60000) return 'lift';
    if (this.drop) { this.drop--; return ''; } // the first frames after a step pay for it
    this.last.push(ms); if (this.last.length > 60) this.last.shift();
    if (lower && this.last.length >= 12) {
      const slow = median(this.last.slice(-12)) > 21;
      // one level to spare once it is fast enough: parked frames hide how much harder driving is
      if (slow || (this.slowed && !this.spare)) { if (slow) this.slowed = true; else this.spare = true; this.drop = 5; this.last = []; return 'step'; }
    }
    const limit = 1.5 * median(this.last) + 10;
    return this.last.length === 60 && this.last.every(t => t <= limit) ? 'lift' : '';
  }
}
