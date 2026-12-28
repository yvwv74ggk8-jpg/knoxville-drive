// 2011 GMC Terrain. Numbers were read off photos of the real car (metres; see carbody.js for what each list means).
import * as THREE from 'three';
import { rbox, flat } from '../carbody.js';

// The squared-off fender blisters, as [z, y] outlines. They are part of the surface itself, so the arch lips and cuts follow them.
const BLISTERS = [
  [[.70, .30], [.709, .704], [.741, .915], [.865, 1.018], [1.66, 1.018], [1.76, .93], [1.76, .30]],
  [[-1.127, .30], [-1.127, .64], [-1.159, .922], [-1.235, 1.05], [-2.061, 1.071], [-2.135, 1.01], [-2.17, .30]],
];
const depth = (poly, z, y) => { // distance inside the outline, negative outside
  let d = 9, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [az, ay] = poly[i], [bz, by] = poly[j], ez = bz - az, ey = by - ay, t = Math.max(0, Math.min(1, ((z - az) * ez + (y - ay) * ey) / (ez * ez + ey * ey)));
    d = Math.min(d, Math.hypot(z - az - ez * t, y - ay - ey * t));
    if ((ay > y) !== (by > y) && z < ez * (y - ay) / ey + az) inside = !inside;
  }
  return inside ? d : -d;
};

export const data = {
  plan: [[0, 2.14], [.30, 2.125], [.46, 2.085], [.60, 2.03], [.70, 1.95], [.765, 1.85], [.80, 1.74], [.85, 1.63], [.895, 1.52], [.905, 1.22], [.885, .75], [.88, 0], [.885, -.90], [.90, -1.20], [.905, -1.64], [.89, -2.0], [.86, -2.20], [.80, -2.38], [.70, -2.49], [.45, -2.55], [0, -2.567]],
  front: [[.25, .16], [.41, .08], [.50, .02], [.62, 0], [.80, .015], [.92, .05], [1.00, .08], [1.07, .13]],
  rear: [[.38, .05], [.55, 0], [.74, .005], [.80, .05], [.89, .07], [1.06, .09], [1.17, .12], [1.26, .15]],
  side: [[.28, .04], [.43, .012], [.55, 0], [.85, 0], [1.0, .02], [1.10, .045], [1.25, .08]],
  belt: [[-2.567, 1.25], [-2.12, 1.25], [-1.31, 1.238], [-.38, 1.20], [.58, 1.163], [1.0, 1.13], [1.40, 1.095], [1.70, 1.07], [1.95, 1.035], [2.14, 1.00]],
  sill: [[-2.567, .39], [-2.06, .342], [-1.22, .318], [.80, .286], [1.62, .25], [2.14, .265]],
  cabin: [[0, .99, 1.215], [.45, .94, 1.21], [.70, .78, 1.195], [.78, .58, 1.18], [.805, .10, 1.195], [.81, -1.20, 1.24], [.795, -1.80, 1.255], [.725, -2.18, 1.26], [.66, -2.33, 1.26], [.35, -2.40, 1.255], [0, -2.41, 1.255]],
  roof: [[0, .27, 1.585], [.40, .23, 1.58], [.60, .08, 1.575], [.635, -.10, 1.585], [.635, -1.20, 1.605], [.605, -1.85, 1.605], [.57, -2.02, 1.60], [.35, -2.07, 1.605], [0, -2.08, 1.61]],
  match: [[[.885, .85], 2, 2], [[.80, -2.38], 8, 6]],
  crown: [[-2.08, 1.63], [-1.81, 1.652], [-1.28, 1.66], [-.61, 1.654], [-.15, 1.642], [.08, 1.618], [.27, 1.588]],
  hood: [[.99, 1.21], [1.38, 1.152], [1.71, 1.108], [1.94, 1.077], [2.04, 1.035], [2.14, 1.00]],
  roll: [[-2.12, .03], [-1.6, 0], [1.1, 0], [1.7, .05]],
  arch: { half: .405, top: .85, n: 3.6, lip: .045 },
  round: [.04, .075],
  relief: (z, y) => { let d = -9; for (const b of BLISTERS) d = Math.max(d, depth(b, z, y)); const t = Math.max(0, Math.min(1, d / .048 + .5)); return .026 * t * t * (3 - 2 * t); },
  // the raised middle of the bonnet
  bonnet: (x, z) => .014 * Math.max(0, Math.min(1, (.47 - x + (z - 1.5) * .05) / .11)),
};

// letters of the badge, in a box one wide and one high
const GLYPHS = {
  G: [[1, .70], [.74, .70], [.68, .76], [.30, .76], [.25, .70], [.25, .30], [.31, .24], [.71, .24], [.75, .30], [.75, .39], [.50, .39], [.50, .59], [1, .59], [1, .18], [.82, 0], [.18, 0], [0, .18], [0, .82], [.18, 1], [.82, 1], [1, .82]],
  M: [[0, 0], [0, 1], [.27, 1], [.5, .50], [.73, 1], [1, 1], [1, 0], [.79, 0], [.79, .62], [.58, .16], [.42, .16], [.21, .62], [.21, 0]],
  C: [[1, .70], [.74, .70], [.68, .76], [.30, .76], [.25, .70], [.25, .30], [.30, .24], [.68, .24], [.74, .30], [1, .30], [1, .18], [.82, 0], [.18, 0], [0, .18], [0, .82], [.18, 1], [.82, 1], [1, .82]],
};

export function dress(K, M, light) {
  const tail = s => light('tail', s), head = s => light('head', s), rev = s => light('rev', s);
  const F = (x, y) => ['front', x, y], Sd = (z, y) => ['side', z, y], Rr = (x, y) => ['rear', x, y];
  const line = (pts, w = .007, mat = M.black, o) => K.ribbon(pts, w, mat, o);
  const box = (w, h, d, at, mat, o) => K.add(rbox(w, h, d, o?.r), mat, { at, ...o });
  // a hole in the body with its own floor and walls
  const recess = (pts, depth, floor = M.black, walls = floor, o = {}) => { K.cut(pts)(floor, -depth); K.rim(o.walls || pts, depth, walls, { closed: !o.walls }); };
  const red = new THREE.MeshStandardMaterial({ color: 0xa80c16, roughness: .3, metalness: .35 });
  const redTint = new THREE.MeshStandardMaterial({ color: 0x240004, roughness: .06, transparent: true, opacity: .42, depthWrite: false });
  const pillar = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: .22, specularIntensity: .3, side: THREE.DoubleSide }); // as dark as the privacy glass beside it
  // red GMC with a chrome edge. y is the bottom of the letters, turn faces it backwards
  const gmc = (half, h, y, z, turn = 0) => {
    const w = half / .168, dir = turn ? -1 : 1;
    for (const [c, x, wide] of [['G', -.168, .098], ['M', -.058, .118], ['C', .072, .096]]) {
      const pts = GLYPHS[c].map(([u, v]) => [u * wide * w, v * h]), at = [dir * x * w, y, z];
      K.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: .008, bevelEnabled: true, bevelSize: h * .07, bevelThickness: .003, bevelSegments: 1 }), M.chrome, { at, rot: [0, turn, 0], mirror: false });
      K.add(flat(pts, .004), red, { at: [at[0], y, z + dir * .0105], rot: [0, turn, 0], mirror: false });
    }
  };
  // a flat panel standing proud of the surface
  const panel = (pts, mat, up, o) => { K.cut(pts, typeof mat === 'function' ? M.gloss : mat, o)(mat, up); K.rim(pts, 0, mat, { lip: up, closed: false }); };

  K.under();

  // a low ridge on each blister's edge, so it catches a line of light as the pressing on the real car does
  for (const b of BLISTERS) K.sweep(K.path(b.slice(1, -1).map(([z, y]) => Sd(z, y)), { r: .045 }), [[-.016, -.001], [0, .006], [.016, -.001]], M.paint, { solid: false });

  // ---- glass, and the black pillars that run it together: side glass wraps into the rear glass ----
  const front = [Sd(.579, 1.19), Sd(.46, 1.326), Sd(.305, 1.445), Sd(.118, 1.532), Sd(-.10, 1.575), Sd(-.362, 1.584), Sd(-.322, 1.22)];
  const rear = [Sd(-.43, 1.584), Sd(-1.227, 1.592), Sd(-1.271, 1.57), Sd(-1.333, 1.36), Sd(-1.302, 1.275), Sd(-1.271, 1.258), Sd(-.41, 1.222)];
  const quarter = [Sd(-1.501, 1.59), Sd(-1.53, 1.603), Sd(-1.98, 1.598), Sd(-2.25, 1.285), Sd(-2.235, 1.268), Sd(-1.787, 1.262), Sd(-1.719, 1.274)];
  const screen = [F(0, 1.213), F(.40, 1.21), F(.735, 1.195), F(.62, 1.545), F(.58, 1.568), F(.3, 1.578), F(0, 1.582)];
  const back = [Rr(0, 1.262), Rr(.66, 1.272), Rr(.575, 1.57), Rr(.54, 1.59), Rr(0, 1.592)];
  K.cut([Sd(-1.97, 1.606), Sd(-2.29, 1.27), Rr(.66, 1.262), Rr(.578, 1.59)], pillar);
  K.cut([Sd(-.33, 1.215), Sd(-.362, 1.59), Sd(-.43, 1.59), Sd(-.41, 1.215)], M.gloss);                                    // B pillar
  K.cut(front)(M.glass, -.004); K.cut(rear)(M.tint, -.004); K.cut(quarter, null, { r: .02 })(M.tint, -.004); K.cut(screen, null, { r: .02 })(M.glass, -.004); K.cut(back)(M.tint, -.004);
  line(front, .018, M.gloss, { closed: true, out: .001 }); line(rear, .022, M.gloss, { closed: true, out: .001 });
  line(quarter, .022, M.gloss, { closed: true, r: .02, out: .002 }); line(screen, .03, M.gloss, { out: .001 }); line(back, .022, M.gloss, { out: .001 });
  line([Sd(.579, 1.17), Sd(-.38, 1.205), Sd(-1.33, 1.24)], .017, M.chrome, { out: .004 });
  // cowl and wipers, lying on the foot of the screen
  line([F(0, 1.20), F(.40, 1.197), F(.73, 1.182)], .03, M.black, { out: .004 });
  for (const [a, b] of [[F(.52, 1.215), F(.04, 1.245)], [F(-.04, 1.215), F(-.50, 1.262)]]) K.bar([a, b], .016, .014, M.black, { out: .008, mirror: false });

  // ---- grille: three bays of brick mesh under one bright U, inside a body-colour surround ----
  const grille = [F(0, .963), F(.416, .96), F(.322, .664), F(0, .652)], halfAt = y => .322 + (y - .66) * .31;
  recess(grille, .07, M.black, M.black, { walls: grille });
  const mesh = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: .3, metalness: .6 });
  for (const [y0, y1] of [[.681, .748], [.779, .852], [.880, .945]]) {
    for (let r = 0, y = y0; y <= y1 + .001; r++, y += (y1 - y0) / 3) {
      const w = halfAt(y) - .024; line([F(0, y), F(w / 2, y), F(w, y)], .006, mesh, { out: -.045 });
      if (r < 3) for (let x = r % 2 ? .0215 : 0; x < w; x += .043) K.add(new THREE.BoxGeometry(.008, (y1 - y0) / 3, .008), mesh, { at: [x, y + (y1 - y0) / 6, K.on('front', x, y, -.047).p.z], mirror: x > 0 });
    }
  }
  for (const y of [.765, .866]) K.bar([F(0, y), F(halfAt(y) / 2, y), F(halfAt(y) - .012, y)], .026, .03, M.gloss, { out: -.028 });
  const u = [F(.414, .958), F(.368, .81), F(.322, .668), F(.29, .657), F(.15, .652), F(0, .651)];
  K.bar(u, .046, .028, M.paint, { out: .012 });
  K.bar([F(.392, .955), F(.348, .81), F(.305, .684), F(.28, .678), F(.14, .674), F(0, .673)], .018, .016, M.chrome, { out: .014 });
  line([F(0, .967), F(.21, .966), F(.418, .963)], .012, M.chrome, { out: .005 });
  gmc(.168, .074, .824, K.on('front', 0, .861).p.z - .012);

  // ---- headlamps: two storeys behind one clear cover, amber round the outer end ----
  const lamp = [F(.470, .792), F(.531, .959), F(.525, 1.048), F(.735, 1.054), Sd(1.70, 1.055), Sd(1.768, .842), F(.765, .83)];
  const lens = K.cut(lamp, null, { r: .012 }); lens(M.chrome, -.052); lens(M.cover, .003); K.rim(lamp, .052, M.chrome, { r: .012 });
  line(lamp, .018, M.gloss, { closed: true, r: .012, out: .002 });
  K.bar([F(.522, .952), F(.64, .95), F(.755, .948), Sd(1.735, .946)], .016, .046, M.chrome, { out: -.028 });                  // the shelf between them
  const at = (x, y, o) => K.on('front', x, y, o).p;
  { const p = at(.60, .998, -.028); K.lamp(p.toArray(), .030, head); box(.085, .05, .012, [.685, .998, at(.685, .998, -.038).z], M.chrome, { r: .004 }); box(.06, .026, .014, [.685, .998, at(.685, .998, -.03).z], head, { r: .006 }); }
  K.lamp(at(.718, .998, -.03).toArray(), .024, M.amber);
  K.lamp(at(.668, .888, -.024).toArray(), .040, head); K.lamp(at(.570, .884, -.028).toArray(), .034, M.satin);
  for (const [a, b] of [[Sd(1.715, 1.03), Sd(1.735, .965)], [Sd(1.742, .928), Sd(1.758, .862)]]) K.bar([a, b], .045, .02, M.amber, { out: -.014 });

  // ---- upright chrome fog bezels and the slot under the bumper ----
  const fog = [F(.650, .698), F(.729, .702), F(.692, .488), F(.632, .494)];
  recess(fog, .035, M.gloss, M.chrome); K.bar(fog, .018, .014, M.chrome, { closed: true, out: .003 });
  K.bar([F(.700, .685), F(.684, .615)], .020, .03, M.chrome, { out: -.022 });
  K.lamp(at(.668, .552, -.006).toArray(), .027, head);
  const slot = [F(0, .470), F(.372, .469), F(.34, .428), F(0, .420)];
  K.cut(slot, M.black);

  // ---- black cladding all round, deeper at the back ----
  K.cut([F(0, .409), F(.729, .428), F(.886, .436), Sd(.815, .44), Sd(-1.239, .482), Sd(-2.07, .508), Rr(.707, .578), Rr(.681, .642), Rr(.503, .645), Rr(.462, .584), Rr(0, .584), Rr(0, 0), F(0, 0)], M.black);
  K.bar([Sd(.78, .372), Sd(-.2, .39), Sd(-1.19, .405)], .05, .016, M.black, { out: .006 });

  // ---- doors ----
  line([Sd(.579, 1.215), Sd(.653, 1.108), Sd(.666, .89), Sd(.672, .70), Sd(.672, .53), Sd(.66, .311)], .007, M.black, { smooth: true });
  line([Sd(-.40, 1.20), Sd(-.43, 1.20), Sd(-.40, .89), Sd(-.38, .64), Sd(-.374, .486), Sd(-.386, .318)], .007, M.black, { smooth: true });
  line([Sd(-1.252, 1.60), Sd(-1.364, 1.553), Sd(-1.439, 1.472), Sd(-1.482, 1.357), Sd(-1.482, 1.10), Sd(-1.44, .985), Sd(-1.34, .905), Sd(-1.23, .83), Sd(-1.16, .72), Sd(-1.13, .58), Sd(-1.12, .42)], .007, M.black, { smooth: true });
  line([F(0, .975), F(.30, .973), F(.512, .972), F(.515, 1.066), ['side', 1.82, 1.085], Sd(1.50, 1.118), Sd(1.2, 1.133), F(.735, 1.19)], .007);   // bonnet
  K.bar([Sd(.66, .60), Sd(-.38, .625), Sd(-1.0, .653)], .010, .005, M.paint, { out: .002 });
  K.handle(-.235, 1.096, .21, M.chrome, M.paint); K.handle(-1.22, 1.127, .21, M.chrome, M.paint);
  K.sideMirror([.885, 1.262, .44], [.175, .128, .13], { foot: .16 });
  for (const s of [1, -1]) K.text('▪ TERRAIN', .34, .038, [s * (K.on('side', .39, .59).p.x + .004), .59, .39], { rot: [0, s * Math.PI / 2, 0], color: '#4d5258', font: '700 70px Overpass, sans-serif' });

  // ---- roof: short black rails, roof spoiler, aerial ----
  const rail = Array.from({ length: 29 }, (_, i) => { const z = -.36 - 1.46 * i / 28, end = Math.min(1, Math.min(i, 28 - i) / 5); return { p: new THREE.Vector3(.545, K.over(.545, z).p.y + .004 + .050 * Math.sin(end * Math.PI / 2), z), n: new THREE.Vector3(0, 1, 0) }; });
  K.bar(null, .056, .036, M.black, { list: rail, out: 0 });
  for (const z of [-.66, -1.52]) box(.036, .056, .14, [.545, K.over(.545, z).p.y + .022, z], M.black);
  const lip = [[-.60, 0], [.60, 0], [.56, .20], [.45, .235], [-.45, .235], [-.56, .20]]; // [x, back from the roof end]
  K.add(flat(lip, .034, .012).rotateX(-Math.PI / 2), M.paint, { at: [0, 1.60, -1.94], rot: [-.14, 0, 0], mirror: false });
  box(.28, .038, .03, [0, 1.585, -2.175], M.gloss, { mirror: false, r: .01 }); box(.24, .022, .016, [0, 1.585, -2.19], light('tail', 0), { mirror: false, r: .006 });
  const foot = K.over(0, -1.70).p.y;
  box(.04, .03, .09, [0, foot + .006, -1.70], M.black, { mirror: false, r: .012 });
  K.add(new THREE.CylinderGeometry(.003, .006, .32, 6), M.black, { at: [0, foot + .155, -1.775], rot: [-.48, 0, 0], mirror: false });

  // ---- tail: red lamps wrapping the corners, a chrome bar between them ----
  const tl = [Sd(-2.13, 1.258), Rr(.717, 1.253), Rr(.649, 1.257), Rr(.42, 1.248), Rr(.33, 1.20), Rr(.362, 1.15), Rr(.342, 1.075), Rr(.792, 1.069), Sd(-2.205, 1.059), Sd(-2.13, 1.177)];
  const housing = K.cut(tl, null, { r: .012 }); housing(tail, -.012); housing(redTint, .003); K.rim(tl, .013, M.lens, { lip: .003, r: .012 });
  line(tl, .006, M.gloss, { closed: true, r: .012, out: .005 });
  line([Rr(.649, 1.256), Rr(.652, 1.16), Rr(.649, 1.07)], .008, M.gloss, { out: .007 });
  K.bar([Rr(.392, 1.115), Rr(.512, 1.115)], .060, .008, rev, { out: .004 });
  panel([Rr(0, 1.197), Rr(.325, 1.197), Rr(.343, 1.082), Rr(0, 1.082)], M.chrome, .008);
  gmc(.095, .040, 1.10, K.on('rear', 0, 1.12).p.z - .004, Math.PI);
  // wiper
  K.bar([Rr(.30, 1.305), Rr(0, 1.285), Rr(-.06, 1.262)], .022, .018, M.black, { out: .016, mirror: false });
  K.bar([Rr(-.02, 1.262), Rr(-.02, 1.225)], .05, .03, M.black, { out: .008, mirror: false });
  // tailgate, its plate recess and the pad on the bumper
  line([Rr(.66, 1.062), Rr(.642, 1.006), Rr(.619, .827), Rr(.558, .736), Rr(.3, .726), Rr(0, .724)], .007, M.black, { smooth: true });
  const gate = [Rr(0, 1.066), Rr(.337, 1.065), Rr(.30, .93), Rr(.256, .867), Rr(0, .866)];
  K.cut(gate)(M.paint, -.022); K.rim(gate, .022, M.paint, { closed: false });
  K.plate(.966, -.012);
  box(.05, .022, .02, [0, 1.074, K.on('rear', 0, 1.074).p.z + .002], M.black, { mirror: false });
  K.text('TERRAIN', .23, .032, [.41, .768, K.on('rear', .41, .768).p.z - .004], { rot: [0, Math.PI, 0], color: '#3c4046', font: '700 76px Overpass, sans-serif' });
  K.bar([Rr(0, .707), Rr(.3, .707), Rr(.483, .707)], .030, .024, M.black, { out: .009 });
  panel([Rr(.518, .612), Rr(.676, .612), Rr(.672, .585), Rr(.522, .585)], red, .004);
  // two round tips set into the black bumper, a silver muffler under it
  const ex = .575, ey = .46, circle = (r, n = 20) => Array.from({ length: n }, (_, i) => Rr(ex + r * Math.cos(i / n * 2 * Math.PI), ey + r * Math.sin(i / n * 2 * Math.PI)));
  K.cut(circle(.056), null)(M.black, -.075); K.rim(circle(.056), .075, M.black);
  const end = K.on('rear', ex, ey).p.z;
  K.add(new THREE.CylinderGeometry(.043, .043, .09, 20, 1, true).rotateX(Math.PI / 2), M.chrome, { at: [ex, ey, end + .045] });
  K.add(new THREE.TorusGeometry(.043, .005, 8, 24), M.chrome, { at: [ex, ey, end + .001] });
  box(.60, .10, .20, [0, .345, end + .22], M.satin, { mirror: false, r: .045 });
  K.add(new THREE.CylinderGeometry(.027, .027, .30, 10).rotateZ(Math.PI / 2), M.satin, { at: [.42, .355, end + .22] });
  K.add(new THREE.CylinderGeometry(.027, .027, .18, 10).rotateX(Math.PI / 2 - .5), M.satin, { at: [ex, .405, end + .145] });

  K.interior({ floor: .40, hip: .80, head: 1.42, front: -.02, rear: -1.02, dash: [.56, 1.14], wide: .38 });
}
