// 2017 Cadillac Escalade. Numbers were read off photos of the real car (metres; see carbody.js for what each list means).
import * as THREE from 'three';
import { rbox, flat } from '../carbody.js';

export const data = {
  plan: [[0, 2.39], [.30, 2.375], [.50, 2.335], [.65, 2.27], [.76, 2.19], [.845, 2.09], [.91, 1.97], [.96, 1.80], [.99, 1.55], [.995, 1.20], [.99, 0], [.995, -1.30], [.99, -1.90], [.97, -2.35], [.945, -2.56], [.89, -2.68], [.78, -2.745], [.50, -2.778], [0, -2.79]],
  front: [[.27, .16], [.40, .10], [.49, .04], [.62, 0], [.92, 0], [1.05, .03], [1.16, .10], [1.24, .16]],
  rear: [[.42, .20], [.53, .06], [.62, 0], [.915, 0], [.945, .05], [1.16, .08], [1.33, .105], [1.37, .115]],
  side: [[.34, .07], [.43, .04], [.55, .015], [.75, 0], [.95, 0], [1.15, .018], [1.28, .045], [1.37, .075]],
  belt: [[-2.79, 1.365], [-1.34, 1.36], [-.26, 1.34], [.80, 1.305], [1.21, 1.265], [1.42, 1.245], [1.78, 1.225], [2.05, 1.195], [2.30, 1.14]],
  sill: [[-2.79, .50], [-1.95, .42], [-1.0, .376], [.95, .337], [1.90, .253], [2.39, .275]],
  cabin: [[0, 1.07, 1.36], [.50, 1.02, 1.355], [.80, .88, 1.34], [.885, .70, 1.325], [.91, .30, 1.335], [.915, -1.0, 1.36], [.91, -2.0, 1.375], [.885, -2.40, 1.375], [.825, -2.57, 1.37], [.70, -2.65, 1.368], [.40, -2.668, 1.365], [0, -2.672, 1.365]],
  roof: [[0, .42, 1.797], [.45, .38, 1.80], [.72, .24, 1.80], [.752, .05, 1.805], [.755, -1.0, 1.812], [.74, -2.0, 1.805], [.725, -2.36, 1.785], [.66, -2.42, 1.775], [0, -2.44, 1.775]],
  match: [[[.995, 1.05], 2, 2], [[.97, -2.35], 7, 5], [[.89, -2.68], 8, 6], [[.78, -2.745], 9, 7]], // where the A and D pillars meet the plan, and which cabin and roof points they are
  crown: [[-2.44, 1.835], [-2.28, 1.858], [-1.65, 1.865], [-.96, 1.865], [-.27, 1.858], [0, 1.847], [.21, 1.825], [.42, 1.80]],
  hood: [[1.07, 1.358], [1.46, 1.318], [1.80, 1.285], [2.08, 1.232], [2.28, 1.16], [2.39, 1.06]],
  roll: [[1.0, 0], [1.9, .06]],
  arch: { half: .485, top: .945, n: 2.6, flare: .024, lip: .045 },
  round: [.045, .09],
  // the two creases down the bonnet
  bonnet: (x, z) => .011 * Math.max(0, 1 - ((x - .50 - (1.2 - z) * -.07) / .09) ** 2) ** 2,
};

export function dress(K, M, light) {
  const tail = s => light('tail', s), head = s => light('head', s), rev = s => light('rev', s);
  const F = (x, y) => ['front', x, y], Sd = (z, y) => ['side', z, y], Rr = (x, y) => ['rear', x, y];
  const line = (pts, w = .007, mat = M.black, o) => K.ribbon(pts, w, mat, o);
  const box = (w, h, d, at, mat, o) => K.add(rbox(w, h, d, o?.r), mat, { at, ...o });
  // a hole in the body with its own floor and walls
  const recess = (pts, depth, floor = M.black, walls = floor, o = {}) => { K.cut(pts)(floor, -depth); K.rim(o.walls || pts, depth, walls, { closed: !o.walls }); };

  K.under();

  // ---- glass ----
  const front = [Sd(.83, 1.33), Sd(.69, 1.46), Sd(.51, 1.615), Sd(.32, 1.722), Sd(.16, 1.766), Sd(-.25, 1.776), Sd(-.26, 1.342)];
  const rear = [Sd(-.37, 1.344), Sd(-.37, 1.778), Sd(-1.11, 1.78), Sd(-1.29, 1.375), Sd(-1.25, 1.357)];
  const quarter = [Sd(-1.405, 1.775), Sd(-2.27, 1.77), Sd(-2.42, 1.385), Sd(-1.69, 1.374), Sd(-1.64, 1.40)];
  const screen = [F(0, 1.368), F(.52, 1.362), F(.80, 1.348), F(.855, 1.35), F(.73, 1.73), F(.68, 1.762), F(.4, 1.772), F(0, 1.775)];
  const back = [Rr(0, 1.368), Rr(.718, 1.368), Rr(.655, 1.73), Rr(.62, 1.76), Rr(0, 1.765)];
  K.cut(front)(M.glass, -.004); K.cut(rear)(M.tint, -.004); K.cut(quarter, null, { r: .03 })(M.tint, -.004); K.cut(screen, null, { r: .02 })(M.glass, -.004); K.cut(back)(M.tint, -.004);
  K.cut([Sd(-.25, 1.342), Sd(-.25, 1.776), Sd(-.37, 1.778), Sd(-.37, 1.344)], M.gloss);                                                             // B pillar
  line([Sd(.83, 1.33), Sd(.69, 1.46), Sd(.51, 1.615), Sd(.32, 1.722), Sd(.16, 1.766), Sd(-.3, 1.778), Sd(-1.11, 1.78), Sd(-1.29, 1.375)], .022, M.chrome, { out: .003 });
  line([Sd(.85, 1.318), Sd(-.26, 1.34), Sd(-1.33, 1.362)], .024, M.chrome, { out: .004 });
  line(front, .016, M.gloss, { closed: true, out: .001 }); line(rear, .016, M.gloss, { closed: true, out: .001 });
  line(quarter, .02, M.gloss, { closed: true, r: .03, out: .002 }); line(screen, .03, M.gloss, { out: .001 }); line(back, .028, M.gloss, { out: .001 });

  // ---- grille ----
  const grille = [F(0, 1.078), F(.567, 1.066), F(.473, .728), F(0, .668)];
  recess(grille, .075, M.black, M.black, { walls: grille });
  for (let y = .715; y < 1.05; y += .037) line([F(0, y), F(Math.min(.54, .475 + (y - .73) * .27), y)], .006, M.gloss, { out: -.060 });
  for (const x of [.08, .17, .26, .35, .43]) line([F(x, .70 + x * .09), F(x, 1.06)], .008, M.gloss, { out: -.056 });
  for (const [yc, yo, x] of [[.963, .981, .525], [.865, .895, .50], [.773, .808, .485]]) K.bar([F(0, yc), F(.12, yc + .003), F(x, yo)], .040, .028, M.chrome, { out: -.018 });
  for (const [yc, yo, x] of [[1.015, 1.025, .53], [.915, .937, .505], [.820, .850, .48], [.725, .765, .46]]) line([F(0, yc), F(.12, yc + .002), F(x, yo)], .009, M.satin, { out: -.035 });
  K.bar(grille, .030, .026, M.chrome, { out: .004 });

  // crest: a chrome frame holding the painted quarters. Not lit on the real car.
  const shield = k => [[-.127, .050], [.127, .050], [.116, .000], [.078, -.036], [0, -.052], [-.078, -.036], [-.116, 0]].map(([x, y]) => [x * k, y * k]);
  const quarters = (g, w, h) => { // the same outline as the frame, in canvas units
    g.beginPath(); shield(1).forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](w / 2 + x / .254 * w, h / 2 - y / .102 * h)); g.clip();
    const band = (x, y, bw, bh, c) => { g.fillStyle = c; g.fillRect(x * w, y * h, bw * w, bh * h); };
    band(0, 0, 1, 1, '#d9a92a');
    for (const [x, y] of [[.5, 0], [0, .5]]) { band(x, y, .5, .5, '#e8e8e8'); band(x, y + .06, .5, .14, '#a3141c'); band(x, y + .28, .5, .14, '#1d3f94'); }
    for (const [x, y] of [[0, 0], [.5, .5]]) for (const k of [.17, .33]) band(x, y + k, .5, .045, '#141414');
    for (const x of [.25, .75]) band(x - .006, 0, .012, 1, '#22262b'); band(.493, 0, .014, 1, '#e6e8ea'); band(0, .48, 1, .045, '#e6e8ea');
  };
  const badge = (y, z, k, ry = 0) => { const d = ry ? -1 : 1; K.add(flat(shield(k), .022 * k, .005 * k), M.chrome, { at: [0, y, z], rot: [0, ry, 0], mirror: false }); K.text('', .254 * .86 * k, .102 * .86 * k, [0, y, z + d * (.022 * k + .0015)], { rot: [0, ry, 0], draw: quarters }); };
  badge(.935, K.on('front', 0, .935).p.z - .012, 1);

  // ---- headlamps: a tall stack of projectors with a light blade inboard and an amber strip outboard ----
  const lamp = [F(.648, .815), F(.700, 1.128), F(.775, 1.14), Sd(2.036, 1.176), Sd(1.875, 1.202), Sd(1.745, 1.208), Sd(1.80, 1.156), Sd(2.004, 1.095), Sd(2.075, .888), F(.76, .80)];
  const lens = K.cut(lamp); lens(M.gloss, -.062); lens(M.cover, .002); K.rim(lamp, .062, M.gloss); line(lamp, .016, M.satin, { closed: true, out: .003 });
  for (const y of [1.072, 1.024, .976, .928, .880]) {
    const q = K.on('front', .757 - (1.07 - y) * .08, y, -.03);
    box(.062, .044, .025, [q.p.x, y, q.p.z - .012], M.satin, { r: .006 }); box(.046, .034, .022, [q.p.x, y, q.p.z - .002], M.chrome, { r: .007 }); box(.026, .019, .012, [q.p.x, y, q.p.z + .010], head, { r: .005 });
  }
  K.bar([F(.685, .845), F(.722, 1.09), F(.745, 1.12)], .016, .016, head, { out: -.018 });
  K.bar([Sd(2.06, .925), Sd(2.02, 1.06), Sd(1.96, 1.10)], .016, .012, M.amber, { out: -.02 });
  K.bar([Sd(1.98, 1.125), Sd(1.87, 1.165), Sd(1.80, 1.183)], .014, .012, head, { out: -.02 });

  // ---- fog lamps and lower grille ----
  const fog = [F(.778, .705), F(.838, .712), F(.828, .506), F(.756, .490), F(.592, .488), F(.600, .552), F(.750, .576)];
  const fogLens = K.cut(fog); fogLens(M.gloss, -.045); fogLens(M.cover, .001); K.rim(fog, .045, M.gloss); line(fog, .012, M.chrome, { closed: true, out: .002 });
  K.bar([F(.806, .515), F(.808, .70)], .022, .02, M.satin, { out: -.02 }); K.bar([F(.792, .55), F(.792, .69)], .006, .01, head, { out: -.012 });
  for (const x of [.635, .680, .725]) { const q = K.on('front', x, .522, -.022); box(.036, .034, .022, [x, .522, q.p.z], M.chrome, { r: .006 }); box(.020, .020, .012, [x, .522, q.p.z + .012], M.amber, { r: .004 }); }
  K.bar([F(.50, .462), F(.62, .474), F(.76, .478), F(.846, .496)], .020, .018, M.chrome, { out: .006 });
  const low = [F(0, .522), F(.44, .529), F(.452, .515), F(.40, .432), F(.37, .424), F(0, .420)];
  recess(low, .05, M.black, M.black, { walls: low });
  for (const y of [.447, .474, .500]) line([F(0, y), F(.38 + (y - .43) * .65, y)], .008, M.gloss, { out: -.035 });
  K.bar([F(.446, .530), F(.452, .515), F(.40, .430), F(.37, .421), F(0, .417)], .018, .018, M.chrome, { out: .004 });
  for (const x of [.27, .60]) { const q = K.on('front', x, .63, .002); K.add(new THREE.CylinderGeometry(.013, .013, .006, 14).rotateX(Math.PI / 2), M.satin, { at: q.p.toArray() }); }

  // ---- black lower body, running boards, side details ----
  K.cut([F(0, .405), F(.77, .409), F(.849, .432), Sd(1.90, .436), Sd(.9, .44), Sd(-1.2, .465), Sd(-1.96, .525), Sd(-2.55, .562), Rr(0, .564), Rr(0, 0), F(0, 0)], M.black);
  box(.19, .045, 1.93, [1.00, .345, -.02], M.gloss, { r: .018 }); box(.13, .014, 1.84, [1.02, .372, -.02], M.black, { r: .006 }); box(.014, .016, 1.88, [1.091, .352, -.02], M.chrome, { r: .006 });
  for (const z of [.62, -.66]) box(.2, .04, .07, [.90, .36, z], M.black);
  for (const [a, b] of [[Sd(.80, .742), Sd(-.255, .762)], [Sd(-.285, .762), Sd(-.90, .775)]]) { K.bar([a, b], .038, .014, M.chrome, { out: .008 }); line([[a[0], a[1], a[2] - .027], [b[0], b[1], b[2] - .027]], .014, M.gloss, { out: .003 }); }
  line([Sd(.87, 1.33), Sd(.90, 1.20), Sd(.902, .95), Sd(.875, .66), Sd(.82, .475)], .007, M.black, { smooth: true }); line([Sd(.82, .475), Sd(-.284, .47)]);
  line([Sd(-.30, 1.79), Sd(-.272, 1.22), Sd(-.256, .87), Sd(-.262, .67), Sd(-.286, .47)], .007, M.black, { smooth: true }); line([Sd(-.286, .47), Sd(-.945, .485)]);
  line([Sd(-1.30, 1.34), Sd(-1.305, 1.10), Sd(-1.27, .965), Sd(-1.15, .875), Sd(-1.02, .76), Sd(-.955, .62), Sd(-.945, .485)], .007, M.black, { smooth: true });
  line([F(0, 1.108), F(.55, 1.106), F(.66, 1.135), F(.775, 1.160), Sd(1.78, 1.214), Sd(1.42, 1.245), Sd(1.207, 1.264), Sd(1.12, 1.335)]);
  K.handle(-.05, 1.16, .24, M.chrome, M.paint); K.handle(-1.08, 1.19, .24, M.chrome, M.paint);
  line(Array.from({ length: 24 }, (_, i) => Sd(-2.12 + .083 * Math.cos(i / 24 * 2 * Math.PI), 1.063 + .083 * Math.sin(i / 24 * 2 * Math.PI))), .007, M.black, { closed: true, mirror: false });
  K.sideMirror([1.045, 1.44, .64], [.215, .185, .14], { line: M.chrome });
  line([F(.60, 1.385), F(.30, 1.40), F(.03, 1.39)], .016, M.gloss, { out: .010 }); line([F(.62, 1.375), F(.06, 1.372)], .010, M.black, { out: .010 });

  // ---- roof ----
  const rail = Array.from({ length: 25 }, (_, i) => { const z = -.22 - 1.93 * i / 24, end = Math.min(1, Math.min(i, 24 - i) / 3); return { p: new THREE.Vector3(.68, K.over(.68, z).p.y + .008 + .034 * Math.sin(end * Math.PI / 2), z), n: new THREE.Vector3(0, 1, 0) }; });
  K.bar(null, .045, .024, M.satin, { list: rail, out: 0 });
  for (const z of [-.36, -1.2, -2.0]) box(.04, .04, .09, [.68, K.over(.68, z).p.y + .018, z], M.black);
  // spoiler: swept across the roof so its front edge lies in the roof skin
  K.sweep(Array.from({ length: 9 }, (_, i) => ({ p: new THREE.Vector3(.655 * i / 8, K.over(.655 * i / 8, -2.22).p.y, -2.22), n: new THREE.Vector3(0, 1, 0) })), [[-.08, -.004], [.10, .002], [.29, -.022], [.285, -.048], [.12, -.045]], M.paint);
  const hy = K.over(0, -2.22).p.y - .034; box(.47, .026, .02, [0, hy, -2.505], M.gloss, { mirror: false, r: .008 }); box(.43, .014, .01, [0, hy, -2.515], light('tail', 0), { mirror: false, r: .004 });
  K.add(flat([[0, 0], [.20, 0], [.04, .075], [0, .085]], .030, .012).rotateY(-Math.PI / 2).translate(.015, 0, 0), M.paint, { at: [0, K.over(0, -2.0).p.y - .008, -2.10], mirror: false });

  // ---- tail ----
  const tl = [Rr(.672, 1.762), Rr(.700, 1.60), Rr(.738, 1.40), Rr(.750, 1.34), Rr(.764, .958), Rr(.93, .942), Sd(-2.50, .95), Sd(-2.455, 1.36), Sd(-2.40, 1.56), Sd(-2.33, 1.762)];
  K.cut(tl)(M.lens, -.006); K.rim(tl, .008, M.gloss); line(tl, .016, M.gloss, { closed: true, out: .001 });
  const blade = [Rr(.700, 1.74), Rr(.748, 1.52), Rr(.790, 1.36), Rr(.822, 1.20), Rr(.842, 1.06)];
  K.bar(null, .018, .008, tail, { list: K.path(blade, { smooth: true }), out: .001 });
  K.ribbon(blade.map(([f, x, y]) => [f, x + .032, y - .02]), .006, M.satin, { out: -.002, smooth: true }); // the paler line beside the blade
  for (const y of [1.018, .982]) K.bar([Rr(.815, y), Rr(.875, y)], .030, .012, rev, { out: -.006 });
  line([Rr(.745, 1.355), Rr(.764, 1.19), Rr(.760, .775), Rr(.6, .762), Rr(0, .756)]);
  const gate = [Rr(0, 1.19), Rr(.349, 1.189), Rr(.342, .971), Rr(.305, .911), Rr(0, .905)];
  K.cut(gate)(M.paint, -.022); K.rim(gate, .022, M.paint, { closed: false });
  K.bar([Rr(0, .925), Rr(.29, .932)], .05, .04, M.paint, { out: -.002 }); box(.09, .034, .03, [0, .895, K.on('rear', 0, .895).p.z + .004], M.black, { mirror: false });
  K.plate(1.07, -.012);
  K.bar([Rr(0, 1.318), Rr(.14, 1.328), Rr(.722, 1.361)], .028, .016, M.chrome, { out: .006 });
  line([Rr(0, 1.297), Rr(.14, 1.308), Rr(.722, 1.343)], .012, M.gloss, { out: .003 });
  badge(1.32, K.on('rear', 0, 1.32).p.z - .010, .62, Math.PI);
  K.text('ESCALADE', .34, .045, [.565, .846, K.on('rear', .60, .846).p.z - .012], { rot: [0, Math.PI, 0], color: '#565b62', font: '600 80px Overpass, sans-serif' });
  K.bar([Rr(0, .733), Rr(.6, .733), Rr(.79, .735)], .040, .030, M.black, { out: .012 });
  K.bar([Rr(.38, .528), Rr(.755, .528)], .026, .014, M.lens, { out: .002 });
  line([Rr(0, .69), Rr(.33, .688), Rr(.345, .57)], .006);
  for (const x of [.20, .62]) { const q = K.on('rear', x, .66, .002); K.add(new THREE.CylinderGeometry(.013, .013, .006, 14).rotateX(Math.PI / 2), M.satin, { at: q.p.toArray() }); }
  box(1.1, .08, .14, [0, .515, K.on('rear', 0, .57).p.z + .17], M.black, { mirror: false }); // hitch and silencer, tucked under; the real tips hide there too

  K.interior({ floor: .47, hip: .95, head: 1.62, front: .08, rear: -.98, dash: [.66, 1.30], wide: .42 });
  for (const x of [-.42, 0, .42]) box(.40, .50, .12, [x, 1.12, -1.95], M.black, { mirror: false, r: .05, rot: [-.15, 0, 0] });
}
