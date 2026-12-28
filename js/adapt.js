// Steps the picture quality down when the game runs slowly, and back up once it has run well for a while.

// Every level from the chosen settings (first) down to the lightest. Each one differs from the one before it.
export function ladder(base) {
  const steps = [{ ...base }];
  const add = change => { const was = steps.at(-1), s = { ...was, ...change }; if (s.scale < 1) s.shadows = Math.min(s.shadows, 2048); if (Object.keys(s).some(k => s[k] !== was[k])) steps.push(s); };
  while (steps.at(-1).scale > 1) add({ scale: steps.at(-1).scale * .84 });
  add({ mirror: false }); // water reflections go first
  add({ ssr: 0, fog: Math.min(base.fog, 8) }); // then screen reflections and the finer fog
  while (steps.at(-1).scale > .7) add({ scale: Math.max(.7, steps.at(-1).scale * .84) });
  return steps;
}

export class Adapt {
  constructor(steps) { this.steps = steps; this.cut = 0; this.slow = 0; this.good = 0; this.wait = 20000; this.sinceUp = Infinity; }
  feed(ms) { // one frame's time. Answers -1 to step down, 1 to step back up, 0 to stay
    this.sinceUp += ms;
    if (ms > 21) this.slow = Math.min(51, this.slow + 1); else { this.slow = Math.max(0, this.slow - .5); this.good += ms; }
    if (this.slow > 10) this.good = 0;
    if (this.slow > 50 && this.cut < this.steps - 1) { // a step up that did not hold makes the next one wait longer
      if (this.sinceUp < 15000) this.wait = Math.min(320000, this.wait * 2);
      this.sinceUp = Infinity; this.slow = 0; this.cut++; return -1;
    }
    if (this.good >= this.wait && this.cut > 0) { this.good = 0; this.sinceUp = 0; this.cut--; return 1; }
    return 0;
  }
}
