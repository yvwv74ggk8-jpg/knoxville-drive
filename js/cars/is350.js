// 2007 Lexus IS 350. Numbers were read off photos of the real car (metres; see carbody.js for what each list means).
import * as THREE from 'three';
import { rbox, flat, curve } from '../carbody.js';

export const data = {
  plan: [[0, 2.09], [.25, 2.07], [.42, 2.02], [.55, 1.95], [.66, 1.86], [.74, 1.77], [.805, 1.66], [.845, 1.53], [.868, 1.38], [.875, 1.10], [.872, .50], [.872, -.50], [.878, -1.10], [.888, -1.44], [.88, -1.80], [.845, -2.10], [.785, -2.28], [.66, -2.39], [.42, -2.455], [0, -2.485]],
  front: [[.22, .10], [.36, .03], [.46, 0], [.55, .01], [.65, .05], [.70, .09], [.75, .13]],
  rear: [[.25, .09], [.36, .035], [.50, .008], [.66, 0], [.70, .045], [.74, .075], [.875, .09], [1.01, .11], [1.10, .14]],
  side: [[.20, .06], [.30, .025], [.45, 0], [.62, 0], [.75, .012], [.88, .035], [.97, .065], [1.07, .10]],
  belt: [[-2.485, 1.085], [-2.14, 1.08], [-1.69, 1.085], [-1.12, 1.06], [-.42, 1.018], [.42, .962], [.70, .92], [1.12, .857], [1.40, .81], [1.60, .77], [1.80, .735], [2.0, .71], [2.09, .705]],
  sill: [[-2.485, .252], [-2.2, .26], [-1.82, .27], [-1.05, .239], [.91, .204], [1.68, .204], [2.09, .235]],
  cabin: [[0, .90, 1.035], [.40, .85, 1.03], [.62, .70, 1.01], [.71, .52, .995], [.755, .20, .985], [.765, -.50, 1.03], [.755, -1.10, 1.07], [.71, -1.55, 1.10], [.61, -1.85, 1.115], [.35, -1.97, 1.125], [0, -2.0, 1.13]],
  roof: [[0, .22, 1.335], [.35, .18, 1.33], [.555, .05, 1.32], [.585, -.10, 1.335], [.59, -.50, 1.37], [.575, -.95, 1.35], [.53, -1.07, 1.335], [.30, -1.15, 1.35], [0, -1.17, 1.36]],
  match: [[[.875, .65], 3, 2], [[.87, -1.80], 8, 6], [[.66, -2.39], 9, 7]],
  crown: [[-1.17, 1.365], [-.81, 1.406], [-.51, 1.42], [-.29, 1.412], [.013, 1.386], [.22, 1.337]],
  hood: [[.90, 1.035], [1.22, .99], [1.59, .92], [1.82, .84], [1.97, .745], [2.09, .705]],
  boot: [[-2.485, 1.09], [-2.34, 1.105], [-2.24, 1.115], [-2.0, 1.125]],
  roll: [[.6, 0], [1.5, .08]],
  arch: { half: .365, top: .705, n: 2.1, flare: .012, lip: .035 },
  round: [.04, .06],
  // the two bonnet creases, a V opening from the grille corners back to the screen
  bonnet: (x, z) => .018 * Math.max(0, 1 - ((x - .30 - (2.06 - z) * .2) / .075) ** 2) ** 2 * Math.min(1, Math.max(0, (2.06 - z) / .15, 0)) * Math.min(1, Math.max(0, (z - .90) / .2)),
};

export function dress(K, M, light) {
  const reflector = new THREE.MeshStandardMaterial({ color: 0xa81a0c, roughness: .22, metalness: .35 });
  const tail = s => light('tail', s), head = s => light('head', s), rev = s => light('rev', s);
  const F = (x, y) => ['front', x, y], Sd = (z, y) => ['side', z, y], Rr = (x, y) => ['rear', x, y];
  const line = (pts, w = .006, mat = M.black, o) => K.ribbon(pts, w, mat, o), seam = pts => line(pts, .006, M.black, { smooth: true }); // shut lines bend through their points
  const box = (w, h, d, at, mat, o) => K.add(rbox(w, h, d, o?.r), mat, { at, ...o });
  // a hole in the body with its own floor and walls
  const recess = (pts, depth, floor = M.black, walls = floor, o = {}) => { K.cut(pts)(floor, -depth); K.rim(o.walls || pts, depth, walls, { closed: !o.walls }); };
  const oval = (z, y, a, b, n = 20) => Array.from({ length: n }, (_, i) => Sd(z + a * Math.cos(i / n * 2 * Math.PI), y + b * Math.sin(i / n * 2 * Math.PI)));
  // the oval badge with its L, standing on a face that looks along dir (1 front, -1 back)
  const badge = ([x, y, z], k, dir) => {
    const add = (g, dx, dy, rz = 0) => K.add(g, M.chrome, { at: [x + dir * dx * k, y + dy * k, z], rot: [0, 0, dir * rz], mirror: false });
    add(new THREE.TorusGeometry(.052 * k, .006 * k, 8, 28).scale(1.22, .78, 1), 0, 0); add(new THREE.BoxGeometry(.011 * k, .072 * k, .006), -.006, .003, -.55); add(new THREE.BoxGeometry(.056 * k, .010 * k, .006), .016, -.026);
  };

  K.under();

  // ---- glass: a black surround, no bright strip ----
  const front = [Sd(.40, 1.095), Sd(.34, 1.135), Sd(.14, 1.245), Sd(-.072, 1.318), Sd(-.283, 1.355), Sd(-.405, 1.360), Sd(-.385, 1.028), Sd(.34, .985)];
  const rear = [Sd(-.475, 1.362), Sd(-.774, 1.362), Sd(-1.04, 1.312), Sd(-1.07, 1.30), Sd(-1.07, 1.072), Sd(-.51, 1.032)];
  const quarter = [Sd(-1.10, 1.288), Sd(-1.23, 1.238), Sd(-1.315, 1.180), Sd(-1.255, 1.122), Sd(-1.10, 1.076)];
  const screen = [F(0, 1.037), F(.45, 1.022), F(.678, .995), F(.605, 1.22), F(.555, 1.308), F(.35, 1.328), F(0, 1.335)];
  const back = [Rr(0, 1.135), Rr(.40, 1.130), Rr(.588, 1.120), Rr(.555, 1.275), Rr(.515, 1.325), Rr(0, 1.338)];
  for (const g of [front, rear, quarter]) K.cut(g, null, { r: .025 })(M.glass, -.004);
  K.cut(screen, null, { r: .02 })(M.glass, -.004); K.cut(back, null, { r: .02 })(M.glass, -.004);
  const frame = [Sd(.46, 1.082), Sd(.34, 1.155), Sd(.14, 1.267), Sd(-.07, 1.340), Sd(-.29, 1.378), Sd(-.60, 1.385), Sd(-.80, 1.384), Sd(-1.07, 1.330), Sd(-1.25, 1.256), Sd(-1.362, 1.180), Sd(-1.27, 1.104), Sd(-1.13, 1.055), Sd(-.45, 1.008), Sd(.34, .962)];
  K.cut([Sd(-.40, 1.361), Sd(-.48, 1.363), Sd(-.515, 1.030), Sd(-.38, 1.025)], M.gloss);                              // B pillar
  line(frame, .026, M.gloss, { closed: true, r: .03, out: .002 });
  for (const g of [front, rear, quarter]) line(g, .018, M.black, { closed: true, r: .025, out: .001 });
  line([Sd(-1.085, 1.30), Sd(-1.085, 1.072)], .03, M.gloss, { out: .003 });
  line(screen, .028, M.gloss, { out: .001 }); line(back, .03, M.gloss, { out: .001 });
  for (const w of [[F(.50, 1.038), F(.28, 1.056), F(.04, 1.058)], [F(.62, 1.022), F(.45, 1.040), F(.20, 1.046)]]) line(w, .012, M.black, { out: .012, mirror: false });

  // ---- grille: an upside-down trapezoid, thin chrome frame, upright slats ----
  const grille = [F(0, .688), F(.302, .685), F(.25, .552), F(0, .545)];
  recess(grille, .05, M.black, M.black, { walls: grille });
  for (let x = .011; x < .29; x += .022) line([F(x, Math.max(.553, .55 + (x - .25) * 2.6)), F(x, .68)], .006, M.gloss, { out: -.036 });
  K.bar(grille, .017, .018, M.chrome, { out: .002 });
  const nz = K.on('front', 0, .625).p.z;
  K.add(new THREE.CylinderGeometry(.05, .05, .05, 24).rotateX(Math.PI / 2).scale(1.22, .78, 1), M.gloss, { at: [0, .618, nz - .032], mirror: false }); badge([0, .618, nz - .004], 1, 1);

  // ---- headlamps: long, swept back to a point; chrome inside, a clear projector outboard and a reflector bowl inboard ----
  const brow = [[.355, .596], [.42, .646], [.49, .692], [.565, .731], [.62, .754], [.68, .768]]; // the upper edge, one sweep
  const top = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n).map(x => F(x, curve(brow, x)));
  const tip = [F(.355, .596), F(.43, .598), ...top(.43, .355, 3).slice(0, -1)];
  const body = [F(.43, .598), F(.60, .610), Sd(1.742, .632), Sd(1.655, .690), Sd(1.545, .762), Sd(1.60, .772), Sd(1.66, .775), ...top(.68, .43, 10)];
  const lamp = [F(.355, .596), F(.43, .598), F(.60, .610), Sd(1.742, .632), Sd(1.655, .690), Sd(1.545, .762), Sd(1.60, .772), Sd(1.66, .775), ...top(.68, .38, 12)];
  K.cut(tip)(M.gloss, -.045);
  K.cut(body)(new THREE.MeshStandardMaterial({ color: 0xaab0b8, roughness: .16, metalness: 1, side: THREE.DoubleSide }), -.045); const cover = K.cut(lamp); // a second cut over holes only: the clear cover needs its own surface
  K.cut(lamp); K.rim(lamp, .045, M.chrome); line(lamp, .008, M.gloss, { closed: true, out: .002 });
  for (const [x, y, rad, projector] of [[.645, .682, .050, true], [.500, .650, .036, false]]) {
    const q = K.on('front', x, y), yaw = Math.atan2(q.n.x, q.n.z) * .8;
    for (const s of [1, -1]) { // yaw differs per side, so each lamp is placed once per side
      const at = d => [s * (q.p.x - d * Math.sin(yaw)), y, q.p.z - d * Math.cos(yaw)], rot = [0, s * yaw, 0];
      K.lamp(at(.028), rad, projector ? M.chrome : head(s), { rot, mirror: false });
      if (!projector) continue;
      K.add(new THREE.SphereGeometry(rad * .72, 20, 12).scale(1, 1, .6), M.glass, { at: at(.020), rot, mirror: false }); K.add(new THREE.SphereGeometry(rad * .34, 14, 8).scale(1, 1, .5), head(s), { at: at(.004), rot, mirror: false });
    }
  }
  K.bar([Sd(1.715, .645), Sd(1.66, .692), Sd(1.60, .738)], .034, .010, M.amber, { out: -.020 });

  // ---- lower intake (black mesh) and corner fog pockets, tapering inward to a point ----
  const dark = new THREE.MeshBasicMaterial({ color: 0x030304, side: THREE.DoubleSide });
  const low = [F(0, .394), F(.455, .400), F(.42, .345), F(.366, .290), F(0, .287)];
  recess(low, .045, dark, dark, { walls: low });
  for (let j = 0; j < 4; j++) { const y = .310 + j * .024, end = .36 + (y - .29) * .8; line(Array.from({ length: 30 }, (_, i) => F(i * .0145, y + ((i + j) % 2 ? .011 : -.011))).filter(p => p[1] < end), .0035, M.gloss, { out: -.030 }); }
  const fog = [F(.505, .336), F(.60, .382), F(.67, .424), F(.743, .442), F(.734, .342), F(.69, .327), F(.59, .329)];
  recess(fog, .035, dark);
  { const q = K.on('front', .690, .380), yaw = Math.atan2(q.n.x, q.n.z); for (const s of [1, -1]) {
    const at = d => [s * (q.p.x - d * Math.sin(yaw)), .380, q.p.z - d * Math.cos(yaw)], rot = [0, s * yaw, 0];
    K.lamp(at(.016), .042, M.satin, { rot, mirror: false }); K.add(new THREE.SphereGeometry(.035, 18, 10).scale(1, 1, .4), M.glass, { at: at(.010), rot, mirror: false });
  } }
  line([F(.485, .492), F(.525, .492), F(.525, .455), F(.485, .455)], .0025, M.black, { closed: true, mirror: false });

  // ---- shut lines and side details ----
  { // the bonnet's edge: one curve from the grille corner, along the lamp's inner edge and back to the screen
    const ctrl = [...[[0, .711], [.16, .710], [.31, .708], [.43, .711], [.50, .719], [.565, .744]].map(([x, y]) => K.on('front', x, y).p), ...[[.652, 1.73], [.675, 1.52], [.697, 1.22], [.722, .92]].map(([x, z]) => K.over(x, z).p)];
    // splined seen from above and then dropped onto the skin, so a small error in height cannot wriggle it along the bonnet
    const list = new THREE.CatmullRomCurve3(ctrl.map(p => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal').getSpacedPoints(70).map(p => p.x < .58 ? K.on('front', p.x, curve([[0, .711], [.16, .710], [.31, .708], [.43, .711], [.50, .719], [.565, .744], [.65, .785]], p.x)) : K.over(p.x, p.z));
    K.sweep(list, [[-.003, .003], [.003, .003]], M.black);
  }
  seam([Sd(1.93, .611), Sd(1.67, .626), Sd(1.45, .650)]);
  seam([Sd(.49, 1.015), Sd(.63, .962), Sd(.693, .878), Sd(.714, .68), Sd(.714, .47), Sd(.693, .318), Sd(.655, .283)]); seam([Sd(.655, .283), Sd(.1, .292), Sd(-.437, .308), Sd(-.914, .316)]);
  seam([Sd(-.451, 1.366), Sd(-.43, 1.03), Sd(-.40, .82), Sd(-.395, .61), Sd(-.41, .435), Sd(-.437, .308)]);
  seam([Sd(-1.345, 1.180), Sd(-1.406, 1.137), Sd(-1.42, 1.032), Sd(-1.392, .857), Sd(-1.30, .75), Sd(-1.16, .646), Sd(-1.04, .505), Sd(-.978, .358), Sd(-.914, .316)]);
  line([Sd(.70, .272), Sd(0, .272), Sd(-1.01, .295)], .005);                                    // the crease above the sill skirt
  line([Sd(-1.53, 1.035), Sd(-1.72, 1.035), Sd(-1.72, .892), Sd(-1.53, .892)], .006, M.black, { closed: true, r: .035, mirror: false });
  for (const [z, y] of [[-.245, .872], [-1.19, .915]]) { // a scoop in the door with the handle bridging it
    const cup = oval(z - .01, y + .004, .115, .043); recess(cup, .022, M.paint);
    const q = K.on('side', z, y);
    box(.026, .032, .215, [q.p.x - .002, y + .006, z], M.paint, { r: .012 });
  }
  { // teardrop mirrors: a rounded nose forward, a flat glass face, drawn out and back to a soft point outboard
    const g = new THREE.SphereGeometry(1, 28, 18).rotateY(-Math.PI / 2), p = g.attributes.position, round = c => Math.sign(c) * Math.abs(c) ** .75;
    for (let i = 0; i < p.count; i++) {
      const x = round(p.getX(i)), y = round(p.getY(i)), z = p.getZ(i), out = Math.max(0, x);
      p.setXYZ(i, x * .108, y * .075 * (1 - .42 * out * out) + .016 * out * out - .010 * Math.max(0, -x), (z > 0 ? z * .082 * (1 - .45 * out) : Math.max(z * .05, -.022)) - .030 * out * out);
    }
    g.computeVertexNormals(); const at = [.928, 1.018, .44];
    K.add(g, M.paint, { at });
    K.add(new THREE.CircleGeometry(1, 28).rotateY(Math.PI).scale(.074, .050, 1), M.satin, { at: [at[0] - .008, at[1], at[2] - .0235] });
    const q = K.on('side', .43, .935), dx = at[0] - .06 - q.p.x + .03;
    box(dx, .05, .075, [q.p.x - .03 + dx / 2, .958, .43], M.paint, { r: .016 }); box(.05, .05, .12, [q.p.x - .004, .938, .42], M.black, { r: .018 });
  }

  // ---- roof ----
  line([[0, .10], [.36, .09], [.36, -.38], [0, -.39]], .0045, M.black, { on: 'over', r: .09 });
  K.add(flat([[0, 0], [.13, 0], [.02, .045], [0, .05]], .024, .010).rotateY(-Math.PI / 2).translate(.012, 0, 0), M.paint, { at: [0, K.over(0, -.99).p.y - .008, -1.06], mirror: false });
  box(.22, .022, .03, [0, 1.15, -1.86], tail(0), { mirror: false, r: .008 }); box(.3, .05, .08, [0, 1.12, -1.84], M.black, { mirror: false });

  // ---- tail: full red lenses over the whole lamp, a darker bowl outboard, amber low beside the lid line, a small clear reverse block ----
  const tl = [Sd(-2.02, 1.028), Rr(.772, 1.030), Rr(.653, 1.002), Rr(.433, .962), Rr(.372, .853), Rr(.392, .830), Rr(.649, .838), Rr(.788, .844), Sd(-2.18, .868), Sd(-2.095, .925)];
  const redTint = new THREE.MeshStandardMaterial({ color: 0x240004, roughness: .06, transparent: true, opacity: .42, depthWrite: false });
  const housing = K.cut(tl); housing(tail, -.012); housing(redTint, .001); K.rim(tl, .013, M.lens); line(tl, .005, M.gloss, { closed: true, out: .002 });
  const deep = new THREE.MeshStandardMaterial({ color: 0x5a050b, roughness: .15, metalness: .3 }); // the rim of the bowl, seen through the red
  K.bar(Array.from({ length: 24 }, (_, i) => Rr(.716 + .036 * Math.cos(i / 24 * 2 * Math.PI), .956 + .031 * Math.sin(i / 24 * 2 * Math.PI))), .010, .006, deep, { closed: true, out: -.004 });
  K.bar([Rr(.660, .876), Rr(.748, .878)], .056, .006, M.amber, { out: .002 });
  K.bar([Rr(.505, .880), Rr(.600, .882)], .024, .006, rev, { out: .002 });
  K.bar([Rr(.650, 1.000), Rr(.650, .840)], .006, .006, M.gloss, { out: .001 });

  // ---- boot lid ----
  // one line from the rear glass, over the top of the lid and down its side
  K.sweep([...K.path([[.56, -2.02], [.62, -2.14], [.645, -2.29]], { on: 'over' }), ...K.path([Rr(.646, 1.04), Rr(.653, .79), Rr(.606, .697), Rr(.4, .678), Rr(0, .672)])], [[-.003, .003], [.003, .003]], M.black);
  { // the lip along the top of the lid: its height is one smooth curve, so it does not follow every facet
    const at = [[0, -2.375], [.15, -2.372], [.30, -2.36], [.45, -2.335], [.55, -2.305], [.62, -2.27]], ys = at.map(([x, z]) => [x, K.over(x, z).p.y]);
    K.bar(null, .045, .016, M.paint, { list: Array.from({ length: 25 }, (_, i) => { const x = .62 * i / 24; return { p: new THREE.Vector3(x, curve(ys, x), curve(at, x)), n: new THREE.Vector3(0, 1, 0) }; }), out: -.002 });
  }
  const well = [Rr(0, .947), Rr(.332, .943), Rr(.312, .920), Rr(.290, .752), Rr(.265, .737), Rr(0, .736)];
  recess(well, .022, M.paint, M.paint, { walls: well });
  K.plate(.838, -.014);
  badge([0, 1.022, K.on('rear', 0, 1.022).p.z - .004], 1.08, -1);
  for (const [str, x, w] of [['LEXUS', .505, .15], ['IS 350', -.505, .16]]) { const q = K.on('rear', Math.abs(x), .738); if (x < 0) q.n.x *= -1; K.text(str, w, .032, [x, .738, q.p.z - .012], { rot: [0, Math.atan2(q.n.x, q.n.z), 0], color: '#4d525a', font: '600 80px Overpass, sans-serif' }); }

  // ---- rear bumper: seam, reflectors, the two oval tips set into it ----
  line([Rr(.652, .765), Rr(.72, .750), Sd(-2.17, .735), Sd(-1.97, .709), Sd(-1.69, .642)]);
  K.bar([Rr(.645, .474), Rr(.762, .478)], .050, .012, reflector, { out: .001 });
  line([Rr(.475, .495), Rr(.525, .495), Rr(.525, .450), Rr(.475, .450)], .0025, M.black, { closed: true });
  const cup = [Rr(.53, .312), Rr(.555, .352), Rr(.63, .372), Rr(.705, .352), Rr(.73, .312), Rr(.705, .272), Rr(.63, .258), Rr(.555, .272)];
  const tz = K.on('rear', .63, .375).p.z + .006; recess(cup, .09);
  const oblong = (r, len, open) => new THREE.CylinderGeometry(r, r, len, 24, 1, open).rotateX(Math.PI / 2).scale(1.3, .9, 1);
  K.add(oblong(.043, .13, true), M.chrome, { at: [.63, .312, tz + .065] }); K.add(new THREE.TorusGeometry(.043, .006, 8, 28).scale(1.3, .9, 1), M.chrome, { at: [.63, .312, tz] });
  K.add(oblong(.041, .02), M.black, { at: [.63, .312, tz + .08] });
  box(1.36, .05, .12, [0, .31, tz + .20], M.black, { mirror: false });

  K.interior({ floor: .31, hip: .52, head: 1.17, front: -.05, rear: -.93, dash: [.58, .93], wide: .37 });
}
