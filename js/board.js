// The shared leaderboard. It uses the page's database when there is one; without it, times stay on this computer.
import { CARS } from './vehicle.js';
import { RUNS } from './runs.js';

// Other people's entries are untrusted: known runs, sensible times and real cars only
export function clean(runs) {
  return Object.fromEntries(RUNS.flatMap(r => { const e = runs?.[r.id]; return e && Number.isInteger(e.t) && e.t >= r.medals[0] * 500 && e.t <= 3600000 && Object.hasOwn(CARS, e.car) ? [[r.id, { t: e.t, car: e.car }]] : []; }));
}
export function merge(theirs, mine) {
  const runs = clean(theirs); let better = false;
  for (const [id, e] of Object.entries(clean(mine))) if (!runs[id] || e.t < runs[id].t) { runs[id] = e; better = true; }
  return { runs, better };
}

export class Board {
  constructor(mine, onchange = () => {}) { this.mine = mine; this.onchange = onchange; this.docs = new Map(); this.db = this.user = this.me = null; this.fresh = this.readOnly = this.writing = this.failed = false; }
  async start(claude = globalThis.window?.claude) { // can take a minute or never answer usefully, so nothing waits for it
    const [db, user] = await Promise.all(['db', 'user'].map(n => claude?.use?.(n))); if (!db) return;
    this.db = db; this.user = user; this.me = await user?.id(); this.onchange();
    db.collection('times').onSnapshot(snap => {
      this.docs = new Map(snap.docs.filter(d => d.exists).map(d => [d.id, clean(d.data().runs)]));
      if (!snap.metadata.fromCache) { this.fresh = true; this.sync(); }
      this.onchange();
    }, () => { this.db = null; this.onchange(); });
  }
  finished() { this.failed = false; return this.sync(); }
  async sync() {
    if (!this.db || !this.me || !this.fresh || this.readOnly || this.writing || this.failed) return;
    const { runs, better } = merge(this.docs.get(this.me), this.mine()); if (!better) return;
    this.writing = true;
    try { await this.db.doc('times/' + this.me).set({ runs }); this.docs.set(this.me, runs); }
    catch (e) { if (e?.code === 'invalid_argument') this.readOnly = true; else this.failed = true; }
    this.writing = false; this.onchange(); return this.sync();
  }
  top(run, n = 5) { return [...this.docs].flatMap(([id, runs]) => runs[run] ? [{ id, ...runs[run] }] : []).sort((a, b) => a.t - b.t).slice(0, n); }
  async names(ids) { let ps = {}; try { ps = await this.user?.profiles(ids) || {}; } catch {} return ids.map(id => ps[id]?.name || 'Someone'); }
  note() {
    if (!this.db) return 'Times are saved on this computer only.';
    if (this.readOnly || !this.me) return 'You can see other people\'s times, but yours are only saved on this computer.';
    return this.failed ? 'Your time could not be shared. It will try again after your next finish.' : '';
  }
}
