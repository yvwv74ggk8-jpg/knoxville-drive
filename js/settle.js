// Says when the loading screen may lift: nothing left to build and the latest frames steady, or it has waited long enough.
export class Settle {
  constructor() { this.total = 0; this.calm = 0; this.last = []; }
  feed(ms, todo) { // one frame's time, and how much is still to load
    ms = Math.min(ms, 1000); this.total += ms; // cut short, so a background tab cannot use up the longest wait
    if (todo) return this.total > 60000; // never stuck, even on a very slow computer
    this.calm += ms; this.last.push(ms); if (this.last.length > 30) this.last.shift();
    const limit = 1.5 * [...this.last].sort((a, b) => a - b)[this.last.length >> 1] + 10;
    return this.calm > 6000 || (this.last.length === 30 && this.last.every(t => t <= limit));
  }
}
