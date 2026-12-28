// Layout of the test lot: heights, surfaces and solid objects. No graphics here.
export const LOT = { x: 120, z: 100 };
export const RING = { straight: 250, r: 170, half: 8 };
export const SPAWN = { x: 0, z: 84, yaw: Math.PI };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Raised roads that run along x. h(x) is the height.
export const STRIPS = [
  { id: 'hill', x0: 120, x1: 412, z: 0, w: 14, side: 2.2, step: 1.5,
    h: x => 9 * ss(140, 212, x) - 4 * ss(234, 268, x) - 5 * ss(292, 332, x) },
  { id: 'waves', x0: -412, x1: -120, z: 0, w: 14, side: 1.5, step: .75,
    h: x => { const t = -x; const e = ss(170, 190, t) * (1 - ss(330, 350, t)); return e * .10 * (1 - Math.cos((t - 170) / 18 * 2 * Math.PI)); } },
  { id: 'ramp', x0: 22, x1: 38.05, z: -58, w: 7, side: 0, step: .5, h: x => x > 38 ? 0 : 1.55 * Math.pow((x - 22) / 16, 1.5) },
];

export function ringDistance(x, z) {
  const dx = Math.max(0, Math.abs(x) - RING.straight);
  return Math.abs(Math.hypot(dx, z) - RING.r);
}
const ASPHALT = { mu: 1, drag: .012, kind: 'road' }, GRASS = { mu: .62, drag: .07, kind: 'grass' };
export function surfaceAt(x, z) {
  const ax = Math.abs(x), az = Math.abs(z);
  if (ax < LOT.x && az < LOT.z) return ASPHALT;
  if (ringDistance(x, z) < RING.half) return ASPHALT;
  if (ax < 7 && az < RING.r) return ASPHALT;
  if (az < 7 && ax < 412) return ASPHALT;
  return GRASS;
}

export function stripMesh(s) {
  const n = Math.max(1, Math.round((s.x1 - s.x0) / s.step)), pos = [], idx = [], xs = [];
  for (let i = 0; i <= n; i++) xs.push(s.x0 + (s.x1 - s.x0) * i / n);
  if (s.id === 'ramp') { xs.length = 0; for (let i = 0; i <= 32; i++) xs.push(22 + i * .5); xs.push(38.05); }
  for (const x of xs) {
    const h = s.h(x), e = s.w / 2 + s.side * h + (s.side ? 0 : .01);
    pos.push(x, 0, s.z - e, x, h, s.z - s.w / 2, x, h, s.z + s.w / 2, x, 0, s.z + e);
  }
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < 3; j++) {
    const a = i * 4 + j, b = a + 1, c = a + 4, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), rows: xs.length };
}

// Seeded random so the trees are in the same place for everyone
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function layout() {
  const r = rng(865), trees = [], cones = [], crates = [], poles = [], walls = [];
  while (trees.length < 430) {
    const a = r() * Math.PI * 2, d = 120 + r() * 560, x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d;
    if (Math.abs(x) < LOT.x + 10 && Math.abs(z) < LOT.z + 10) continue;
    if (ringDistance(x, z) < 17 || Math.abs(x) < 18 || Math.abs(z) < 36) continue;
    trees.push({ x, z, s: .8 + r() * .75, hue: r(), rot: r() * 6.28 });
  }
  for (let i = 0; i < 9; i++) cones.push([-88 + i * 20, 46]);                       // slalom
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; cones.push([-62 + Math.cos(a) * 17, -44 + Math.sin(a) * 17]); }
  for (const z of [-8, 2]) for (let i = 0; i < 5; i++) cones.push([60 + i * 9, z]); // braking lane
  for (let y = 0; y < 3; y++) for (let i = 0; i < 5 - y; i++) crates.push([100, .6 + y * 1.21, -82 + i * 1.3 + y * .65]);
  for (const x of [-100, -34, 34, 100]) for (const z of [-97, 97]) poles.push([x, z]);
  walls.push({ x: 0, z: -96, hx: 14, hy: .5, hz: .3 });
  return { trees, cones, crates, poles, walls };
}

export const GROUP = { ground: 0x0001ffff, prop: 0x0002ffff, wall: 0x0004ffff, wheelRay: 0xffff0001, cameraRay: 0xffff0005, car: 0x0010ffff, doll: 0x0008fff7 }; // dolls skip each other, and wheels and the camera skip dolls

export function buildPhysics(R, world) {
  const L = layout(), C = R.ColliderDesc, fixed = d => world.createCollider(d);
  fixed(C.cuboid(1600, 1, 1600).setTranslation(0, -1, 0).setFriction(.7).setCollisionGroups(GROUP.ground));
  for (const s of STRIPS) { const m = stripMesh(s); fixed(C.trimesh(m.positions, m.indices, R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(.5).setCollisionGroups(GROUP.ground)); }
  for (const t of L.trees) fixed(C.cylinder(3, .28 * t.s).setTranslation(t.x, 3, t.z).setCollisionGroups(GROUP.prop));
  for (const [x, z] of L.poles) fixed(C.cylinder(4, .16).setTranslation(x, 4, z).setCollisionGroups(GROUP.prop));
  for (const w of L.walls) fixed(C.cuboid(w.hx, w.hy, w.hz).setTranslation(w.x, w.hy, w.z).setCollisionGroups(GROUP.prop));
  const props = [];
  const dyn = (kind, x, y, z, desc) => {
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(.25).setAngularDamping(.5).setCanSleep(true));
    for (const d of desc) world.createCollider(d.setCollisionGroups(GROUP.prop), b);
    props.push({ kind, body: b, home: [x, y, z] });
  };
  for (const [x, z] of L.cones) dyn('cone', x, .36, z, [C.cone(.33, .15).setDensity(90), C.cuboid(.2, .03, .2).setTranslation(0, -.33, 0).setDensity(700).setFriction(.8)]);
  for (const [x, y, z] of L.crates) dyn('crate', x, y, z, [C.cuboid(.6, .6, .6).setDensity(16).setFriction(.6)]);
  return { layout: L, props };
}
