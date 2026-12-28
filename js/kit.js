// The facade kit: real 3D window frames, sills, shutters, fins and brackets that snap onto the bays and floors of each wall.
// Only walls near the car are filled in, by reusing one small part of each kind many times.
import * as THREE from 'three';
import { BAY, FLOOR } from './facades.js';
import { lit } from './night.js';

const CELL = 60, MOVE = 18, W = [1, 1, 1], D = [.55, .55, .55], G = [.30, .32, .34];
// Each part is a list of blocks: middle x and y (share of a bay and a floor), half width and height (same), depth in metres, colour
const PARTS = [
  /* brick    */ [[0, .815, .285, .034, .10, W], [0, .143, .295, .030, .17, W], [-.247, .475, .013, .305, .07, W], [.247, .475, .013, .305, .07, W], [0, .47, .24, .014, .05, W], [0, .755, .24, .014, .05, W]],
  /* stone    */ [[0, .915, .39, .026, .30, W], [0, .885, .36, .018, .20, W], [0, .098, .38, .030, .24, W], [-.315, .49, .030, .37, .13, W], [.315, .49, .030, .37, .13, W], [0, .49, .016, .335, .08, D], [0, .43, .29, .014, .07, D]],
  /* concrete */ [[-.5, .5, .042, .5, .42, W], [0, .725, .5, .022, .30, W], [0, .175, .5, .020, .22, W]],
  /* glass    */ [[-.5, .5, .011, .5, .13, G], [0, .5, .008, .5, .09, G], [0, .56, .5, .008, .11, G], [0, .5, .5, .008, .11, G]],
  /* garage   */ [[-.5, .5, .035, .5, .22, W], [0, .30, .5, .02, .16, W]],
  /* shed     */ [[0, .985, .5, .012, .10, D]],
  /* house    */ [[-.295, .49, .075, .31, .06, D], [.295, .49, .075, .31, .06, D], [0, .165, .24, .018, .16, W], [0, .815, .24, .022, .12, W]],
  /* panel    */ [[-.5, .5, .018, .5, .20, W], [0, .235, .5, .016, .14, W], [0, .655, .5, .014, .26, W]],
  /* church   */ [[-.5, .45, .045, .45, .55, W], [-.5, .92, .032, .05, .35, W], [0, .175, .19, .012, .22, W]],
];
const slab = (g, x, y, hx, hy, d, c) => { const a = [x - hx, x + hx], b = [y - hy, y + hy]; // no back face; it is inside the wall
  g.quad([a[0], b[0], d], [a[1], b[0], d], [a[1], b[1], d], [a[0], b[1], d], [0, 0, 1], null, c); for (const s of [0, 1]) g.quad([a[s], b[0], 0], [a[s], b[0], d], [a[s], b[1], d], [a[s], b[1], 0], [s * 2 - 1, 0, 0], null, c); g.quad([a[0], b[1], 0], [a[1], b[1], 0], [a[1], b[1], d], [a[0], b[1], d], [0, 1, 0], null, c); g.quad([a[0], b[0], 0], [a[1], b[0], 0], [a[1], b[0], d], [a[0], b[0], d], [0, -1, 0], null, c); };

export class Kit {
  constructor(root, Geo) {
    this.grid = new Map(); this.at = null; this.near = 115; const mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 }));
    const make = blocks => { const g = new Geo(); for (const [x, y, hx, hy, d, c] of blocks) slab(g, x, y, hx, hy, d, c); const o = new THREE.InstancedMesh(g.mesh(mat).geometry, mat, 3000); o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = o.userData.dry = true; o.setColorAt(0, new THREE.Color()); root.add(o); return o; };
    this.bays = PARTS.map(make); this.bracket = make([[0, 0, .5, .5, .40, W], [0, -.62, .34, .16, .24, W]]); this.post = make([[0, .5, .5, .5, .20, W], [0, .03, .62, .03, .27, W], [0, .955, .66, .045, .30, W]]);
  }
  add(w) { const k = Math.floor((w.a[0] + w.c[0]) / 2 / CELL) * 1000 + Math.floor((w.a[1] + w.c[1]) / 2 / CELL); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(w); }
  reach(metres) { this.near = metres; this.at = null; }
  update(x, z) {
    const NEAR = this.near;
    if (this.at && Math.hypot(x - this.at[0], z - this.at[1]) < MOVE) return; this.at = [x, z]; const n = Math.ceil(NEAR / CELL), near = [], sets = [...this.bays, this.bracket, this.post]; for (const o of sets) o.count = 0;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const w of this.grid.get((Math.floor(x / CELL) + i) * 1000 + Math.floor(z / CELL) + j) || []) { const t = Math.max(0, Math.min(1, ((x - w.a[0]) * (w.c[0] - w.a[0]) + (z - w.a[1]) * (w.c[1] - w.a[1])) / (w.l * w.l))), d = Math.hypot(w.a[0] + (w.c[0] - w.a[0]) * t - x, w.a[1] + (w.c[1] - w.a[1]) * t - z); if (d < NEAR) near.push([d, w]); }
    near.sort((a, b) => a[0] - b[0]); const col = new THREE.Color();
    for (const [, w] of near) {
      const ux = (w.c[0] - w.a[0]) / w.l, uz = (w.c[1] - w.a[1]) / w.l, s = ux * w.oz - uz * w.ox > 0 ? 1 : -1; // keep every part the right way round
      const put = (o, t, y, sx, sy) => { if (o.count >= 3000 || Math.hypot(w.a[0] + ux * t - x, w.a[1] + uz * t - z) > NEAR) return; const e = o.instanceMatrix.array, k = o.count * 16; e[k] = ux * sx * s; e[k + 1] = 0; e[k + 2] = uz * sx * s; e[k + 3] = 0; e[k + 4] = e[k + 6] = e[k + 7] = 0; e[k + 5] = sy; e[k + 8] = w.ox; e[k + 9] = 0; e[k + 10] = w.oz; e[k + 11] = 0; e[k + 12] = w.a[0] + ux * t; e[k + 13] = y; e[k + 14] = w.a[1] + uz * t; e[k + 15] = 1; o.setColorAt(o.count++, col.setRGB(...w.trim)); };
      const bays = Math.max(1, Math.round(w.l / BAY[w.look])), rows = Math.max(1, Math.round((w.top - w.ys) / FLOOR[w.look])), bw = w.l / bays, rh = (w.top - w.ys) / rows, tall = Math.min(rows, 16); // higher floors are too far up to tell
      if (w.l >= 1.7) for (let r = 0; r < tall; r++) for (let i = 0; i < bays; i++) put(this.bays[w.look], (i + .5) * bw, w.ys + r * rh, bw, rh);
      if (w.cornice && w.l > 2) { const m = Math.max(2, Math.round(w.l / 1.15)); for (let i = 0; i < m; i++) put(this.bracket, (i + .5) * w.l / m, w.top - .42, .17, .55); }
      if (w.store) { const m = Math.max(1, Math.round(w.l / 4)); for (let i = 0; i <= m; i++) put(this.post, Math.max(.2, Math.min(w.l - .2, i * w.l / m)), w.g0, .36, w.ys - w.g0); }
    }
    for (const o of sets) { o.instanceMatrix.needsUpdate = o.instanceColor.needsUpdate = true; }
  }
}
