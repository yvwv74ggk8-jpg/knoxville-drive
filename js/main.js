import * as THREE from 'three';
import RAPIER from 'rapier';
import { Vehicle, CARS, TYRES } from './vehicle.js';
import { PARTS, SLOTS, ENGINE, AERO, tune, aero, weigh, springRate, throttleName } from './parts.js';
import { buildPhysics, surfaceAt, SPAWN, GROUP } from './course.js';
import { buildScenery, makeSky, Marks, Smoke, SUN, textureCut } from './scenery.js';
import { buildCar } from './carmodel.js';
import { loadCity } from './city.js';
import { Life } from './life.js';
import { buildCityscape } from './cityscape.js';
import { CityMap } from './map.js';
import { NIGHT, FIELD, CLOCK, WET, setNight } from './night.js';
import { Rain, wetGrip } from './rain.js';
import { Post } from './post.js';
import { Mirror } from './mirror.js';
import { Probe } from './shade.js';
import { DEPTH } from './walls.js';
import { GRAPHICS, PRESETS } from './graphics.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Damage } from './crash.js';
import { runsUI } from './runsui.js';
import { ladder, Adapt } from './adapt.js';
import { Settle } from './settle.js';

const $ = id => document.getElementById(id), DT = 1 / 240;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

async function boot() {
  await RAPIER.init();
  await Promise.race([document.fonts?.load?.('800 60px Overpass') ?? 0, new Promise(r => setTimeout(r, 1500))]).catch(() => {});
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .4, 6000);
  scene.fog = new THREE.Fog(0xd9bfa6, 260, 2600); const post = new Post(renderer), mirror = new Mirror(renderer), probe = new Probe(renderer);
  const sky = makeSky(); scene.add(sky); sky.layers.enable(1);
  const shine = [0, 1, 2, 3].map(i => { // reflections come from the sky plus a plain ground, one set each for day, night, wet day and wet night
    const dark = i & 1; NIGHT.value = dark; WET.value = i >> 1; const s = new THREE.Scene(); s.add(makeSky()); const g = new THREE.Mesh(new THREE.CircleGeometry(50, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: dark ? 0x0d0b09 : i ? 0x34322e : 0x5c564b })); g.position.y = -1; s.add(g);
    const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .01, .1, 100).texture; p.dispose(); NIGHT.value = WET.value = 0; return t;
  });
  const sun = new THREE.DirectionalLight(0xffd3a0, 3.4); sun.shadow.bias = -.0009; sun.shadow.normalBias = .06;
  Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 560 }); sun.layers.enable(1); scene.add(sun, sun.target);
  // Headlights: one real light for the road, and two soft beams you can see in the air
  const rig = new THREE.Group(), head = new THREE.SpotLight(0xffefd2, 0, 110, .66, .8, 1.15), beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec3 n,e; varying float k; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); k=position.z/13.; n=normalMatrix*normal; e=p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 n,e; varying float k; void main(){ float a=abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(vec3(1.,.92,.76)*a*a*pow(1.-k,2.5)*.22,0.); }' }), beams = [1, -1].map(s => { const m = new THREE.Mesh(new THREE.CylinderGeometry(2.3, .1, 13, 20, 1, true).translate(0, 6.5, 0).rotateX(Math.PI / 2), beamM); m.userData.s = s; m.rotation.x = .045; m.renderOrder = 5; rig.add(m); return m; });
  rig.add(head, head.target); scene.add(rig);

  // Two places to drive, each with its own ground, physics and scenery. Each is built the first time it is needed.
  const places = {}, damage = new Damage(); let model, place, world, events, props, car, inst, city, map, life;
  // The garage: which car, and each car's own colour, tyres, engine and engine parts
  const garage = { car: 'is350', ...store.get('knx-garage', {}) }; if (!CARS[garage.car]) garage.car = 'is350';
  const fit = id => { const g = garage[id] ||= {}; return { color: /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : CARS[id].color, tyre: TYRES[g.tyre] ? g.tyre : 'street', engine: CARS[id].engines[g.engine] ? g.engine : 0, mods: Object.fromEntries(SLOTS.map(s => [s, PARTS[s].list[g.mods?.[s]] ? g.mods[s] : 0])) }; };
  // An old car's materials wait for one picture of the new one, or three.js would drop the shaders they share and compile them again
  const trash = new Set(), scrap = root => root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [o.material].flat()) trash.add(m); } }), empty = () => { for (const m of trash) { m.map?.dispose(); m.dispose(); } trash.clear(); };
  function buildModel() {
    if (model) { scene.remove(model.root); scrap(model.root); }
    const id = garage.car, S = CARS[id], own = fit(id), old = model?.root; model = buildCar(id, own.color, own.tyre, own.mods); if (old) { model.root.position.copy(old.position); model.root.quaternion.copy(old.quaternion); } scene.add(model.root);
    // soft dark patch under the car, which seats it on the road
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 14, 64, 64, 64); q.addColorStop(0, 'rgba(0,0,0,.78)'); q.addColorStop(.55, 'rgba(0,0,0,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(S.half * 2.65, (S.nose - S.tail) * 1.18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); m.position.set(0, -S.com + .035, (S.nose + S.tail) / 2); m.renderOrder = 3; model.shade = m; model.root.add(m); model.shiny = new Set(); model.root.traverse(o => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && (m.clearcoat > .5 || m.metalness > .4)) model.shiny.add(m); }); model.shiny = [...model.shiny]; model.box = new THREE.Box3(V(-S.half * 1.25, .1 - S.com, S.tail - .3), V(S.half * 1.25, S.top - S.com + .3, S.nose + .3)); /* everything that moves with the car, but not the road under it */ probe?.reset(); damage.build(model, id);
  }
  async function build(id) {
    const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), root = new THREE.Group(), P = { id, world: w, events: new RAPIER.EventQueue(true), root }; w.timestep = DT;
    if (id === 'downtown') {
      const c = P.city = await loadCity(); P.props = c.buildPhysics(RAPIER, w).props; P.map = new CityMap(c); for (const m of [...P.map.marks].sort((a, b) => a.label.localeCompare(b.label))) $('goto').append(new Option(m.label)); const look = P.look = buildCityscape(c); P.inst = look.props; root.add(look.root);
      P.car = new Vehicle(RAPIER, w, wetGrip(c.at), GROUP.wheelRay, c.bump); P.spawn = c.spawn(); P.life = new Life(c, look, P.car, RAPIER, w); root.add(P.life.root); P.life.onHorn = a => heard() && sound.honk(a); P.life.onHit = a => heard() && sound.whee(a); P.fog = [0xcfc0b0, 320, 3300]; P.sky = new THREE.HemisphereLight(0xccd8e8, 0x9a8a74, 1.15); P.sky.layers.enable(1); root.add(P.sky); // light bouncing between buildings
    } else { const { layout, props } = buildPhysics(RAPIER, w); P.props = props; P.inst = buildScenery(root, layout); P.car = new Vehicle(RAPIER, w, wetGrip(surfaceAt), GROUP.wheelRay); P.spawn = { ...SPAWN, y: 0 }; P.fog = [0xd9bfa6, 260, 2600]; }
    scene.add(root); return P;
  }
  let shown = {}; // cones, barrels and parked cars near enough to see; the rest are not drawn
  function pickProps({ x, z }) {
    const n = {}; for (const k in inst) n[k] = 0; shown = { of: props, x, z, list: props.filter(o => { const t = o.body.translation(); return Math.hypot(t.x - x, t.z - z) < 420; }) };
    for (const o of shown.list) { o.slot = n[o.kind]++; o.still = false; if (o.color) { inst[o.kind].setColorAt(o.slot, o.color); inst[o.kind].instanceColor.needsUpdate = true; } } for (const k in inst) inst[k].count = n[k];
  }
  const marks = new Marks(scene), smoke = new Smoke(scene), input = new Input(), sound = new Sound(), rainfx = new Rain(), heard = () => sound.ctx?.state === 'running' && mode !== 'load'; // sounds asked for before the browser lets them play would all go off at the first click

  // Saved settings
  const cam = { yaw: SPAWN.yaw, pitch: 0, lag: 0, back: 0, lookX: 0, lookY: 0, shake: 0, fov: 60, y: 0, ready: false }, V = () => new THREE.Vector3(), f = V(), u = V(), vel = V(), tgt = V(), pos = V(), M4 = new THREE.Matrix4();
  const opts = { night: false, rain: false, vibration: true, sound: true, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, crash: true, flip: false, ...store.get('knx-opts', {}) };
  sound.on = opts.sound; WET.value = +opts.rain; damage.on = opts.crash; $('hud').classList.toggle('flip', opts.flip);
  const gfx = Object.fromEntries(GRAPHICS.map(([k, , list]) => [k, PRESETS.best[1][k]])); { const old = store.get('knx-gfx', {}); for (const [k, , list] of GRAPHICS) if (list[old[k]]) gfx[k] = old[k]; gfx.auto = old.auto !== false; gfx.fps = !!old.fps; }
  const pick = k => GRAPHICS.find(g => g[0] === k)[2][gfx[k]][1];
  const setCar = () => { const g = fit(garage.car); car.setCar(garage.car, g.engine, g.tyre, g.mods); sound.setEngine(car.engine); };
  const refit = () => { const g = fit(garage.car); car.fit(g.engine, g.tyre, g.mods); sound.setEngine(car.engine); };
  const put = s => { car.reset(s.x, s.y, s.z, s.yaw); life?.clear(s.x, s.z, s.yaw); snap(); snap(); cam.yaw = s.yaw; cam.ready = false; };
  const spawn = () => { runs.stop(); put(place.spawn); };
  const restart = () => { spawn(); resetProps(); life?.restart(1933); }; // everything back to how a visit starts
  // set() puts the car and the town at their start. then() runs at once, or after the loading screen if the streets there are not built
  const arrive = (set, then, always) => {
    const ready = () => { set(); for (let i = 0; i < 4; i++) life?.step(); }; // one tick: traffic and people are there, and every start finds them alike
    ready(); if (!always && !place.look?.left(car.body.translation())) return then();
    $('bar').value = 0; $('loading').textContent = city ? 'Loading downtown Knoxville…' : 'Loading the test lot…'; setMode('load'); load = { ready, then, turn: 8, most: 0, live: false, hold: 0, calm: new Settle() };
  };
  // Once per frame behind the loading screen. turn: eighths of a turn still to draw, so no shader or picture is first met while driving.
  // live: the game runs, so the frame times are honest. hold: everything is back at its start and drawn a few times before the lift
  const settle = (ms, left) => {
    if (load.hold) { if (!--load.hold) { const { then } = load; load = null; then(); } return; }
    if (!left && load.turn && !--load.turn) { probe.reset(); post.fresh = true; }
    const todo = left + load.turn, say = load.calm.feed(ms, todo, gfx.auto && auto.cut < auto.steps - 1); load.live = !todo;
    load.most = Math.max(load.most, todo); if (load.most) $('bar').value = Math.max($('bar').value, todo ? .95 * (1 - todo / load.most) : .95 + .05 * load.calm.calm / 60000);
    if (load.live) $('loading').textContent = 'Waiting for a smooth picture…';
    if (say === 'step') { auto.cut++; auto.slow = auto.good = 0; auto.sinceUp = Infinity; auto.wait = Math.max(auto.wait, 80000); level(); } // slow to step back up
    if (say !== 'lift') return;
    if (place.look) place.look.occ.on = true; load.ready(); load.turn = acc = 0; load.live = false; load.hold = 10; post.fresh = true;
  };
  const jump = s => arrive(() => { put(s); window.game.repair?.(); place.life?.restart?.(1933); resetProps(); }, go); // to the start line of a timed run
  const tint = new THREE.Color(), rain = on => { opts.rain = $('rain').checked = on; store.set('knx-opts', opts); };
  function daylight() { // sets the sun or moon, sky light, haze and every lamp for day or night, dry or wet
    const n = opts.night, w = WET.value, mix = (a, b) => a + (b - a) * w; setNight(n); $('night').checked = n; sun.color.set(n ? 0x9db8ee : 0xffd3a0); if (!n) sun.color.lerp(tint.set(0xdfe6ee), w); sun.intensity = n ? .65 : mix(3.4, .9); scene.environment = shine[+n + (w > .5 ? 2 : 0)]; scene.environmentIntensity = n ? 1.1 : mix(.62, .75); { const [c, a, b] = n ? [0x17130f, 160, 2600] : place.fog, [wc, wa, wb] = n ? [0x14161a, 70, 1300] : [0x9aa3a8, 90, 1500], far = pick('view'); const f = scene.fog; f.color.set(c).lerp(tint.set(wc), w); f.near = Math.min(mix(a, wa), far * .35); f.far = Math.min(mix(b, wb), far); }
    if (place.sky) { place.sky.intensity = n ? .24 : mix(1.15, 1.4); } head.intensity = n ? 340 : 0; rig.visible = true; for (const b of beams) b.visible = n;
  }
  const flip24 = () => { opts.night = !opts.night; store.set('knx-opts', opts); daylight(); };
  const cur = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, old = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  function snap() { old.p.copy(cur.p); old.q.copy(cur.q); cur.p.copy(car.body.translation()); cur.q.copy(car.body.rotation()); }
  async function drive(id) { // switch to a place, building it first if needed
    if (!places[id]) { $('loading').textContent = id === 'downtown' ? 'Building downtown Knoxville…' : 'Building the test lot…'; await new Promise(r => setTimeout(r, 40)); places[id] = await build(id); }
    if (place) { runs.stop(); place.root.visible = false; } place = places[id]; ({ world, events, props, car, inst, city, map, life } = { city: null, map: null, life: null, ...place }); place.root.visible = true; setCar(); FIELD.map.value = place.look?.field.map || FIELD.blank; if (city) FIELD.box.value.copy(place.look.field.box); mirror.place(city); place.look?.quality(pick('view'), pick('detail'), pick('textures')); daylight(); marks.clear(); probe.reset(); life?.amount(pick('life'));
    spawn(); world.step(events); $('home').textContent = city ? 'Back to Gay Street' : 'Restart the lot'; $('swap').textContent = city ? 'Go to the test lot' : 'Go downtown'; store.set('knx-place', id); $('mini').hidden = $('tomap').hidden = $('toruns').hidden = !city; $('trip').hidden = true;
  }

  const right = () => { // put the car back on its wheels where it is
    const p = car.body.translation(), q = car.body.rotation(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    if (city) { const s = city.recover(p, yaw); car.reset(s.x, s.y, s.z, s.yaw); life?.clear(s.x, s.z, s.yaw); snap(); snap(); cam.yaw = s.yaw; cam.ready = false; return; }
    if (Math.abs(p.x) > 1400 || Math.abs(p.z) > 1400 || p.y < -5) return spawn();
    const hit = world.castRay(new RAPIER.Ray({ x: p.x, y: 40, z: p.z }, { x: 0, y: -1, z: 0 }), 60, true, undefined, GROUP.wheelRay);
    car.reset(p.x, hit ? 40 - hit.timeOfImpact : 0, p.z, yaw); snap(); snap();
  };
  const resetProps = () => { for (const o of props) { const [x, y, z] = o.home; o.still = false; o.body.setTranslation({ x, y, z }, true); o.body.setRotation(o.turn || { x: 0, y: 0, z: 0, w: 1 }, true); o.body.setLinvel({ x: 0, y: 0, z: 0 }, true); o.body.setAngvel({ x: 0, y: 0, z: 0 }, true); } };

  let mend = 0; // until when the screen says how to repair
  const repair = () => { damage.repair(car, model); mend = 0; $('repair').hidden = true; };

  // --- screens ---
  let mode = 'load', load = null, view = 0; // load | start | drive | menu | garage | gfx | map | runs
  const VIEWS = [{ d: 6.1, h: 1.75 }, { d: 8.8, h: 2.7 }, { hood: true }];
  const setMode = m => { mode = m; $('start').hidden = m !== 'start' && m !== 'load'; $('start').classList.toggle('cover', m === 'load'); $('go').hidden = m === 'load'; $('loading').hidden = $('bar').hidden = m !== 'load'; $('menu').hidden = m !== 'menu'; $('garage').hidden = m !== 'garage'; $('map').hidden = m !== 'map'; $('gfx').hidden = m !== 'gfx'; $('hud').hidden = m !== 'drive' && m !== 'menu' && m !== 'load'; $('hud').inert = m === 'load'; /* laid out under the cover, so it costs nothing at the lift */ $('runs').hidden = m !== 'runs'; $('repair').hidden = !damage.hits.length; if (m === 'garage') runs.stop(); if (m === 'menu') $('resume').focus(); else if (m === 'garage' || m === 'gfx') $(m === 'gfx' ? 'gfx' : 'g-main').querySelector('[aria-pressed=true]')?.focus(); else if (m === 'runs') runs.focus(); else document.activeElement?.blur?.(); };
  const go = () => { sound.start(); frames = 0; setMode('drive'); }; // frames: automatic quality passes over the first ones
  $('go').onclick = go; $('resume').onclick = go; $('pause').onclick = () => setMode('menu');
  const sheet = $('map').querySelector('canvas'), corner = $('mini').querySelector('canvas');
  const heading = () => { const q = cur.q; return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); };
  let stale = false, aim = false, mouse = null, moved = 0; const box = () => [sheet.clientWidth, sheet.clientHeight], pan = (dx, dy, zoom = 1, ...at) => { map.move(dx, dy, zoom, ...box(), ...at); stale = true; moved = performance.now(); };
  const mapHelp = () => { const n = map.route, pad = input.source === 'controller', far = miles(n.left); $('clear').hidden = !n.goal; $('goto').value = n.goal?.label ?? ''; if ($('goto').selectedIndex < 0) $('goto').value = ''; $('mapkeys').textContent = n.goal ? (n.path ? `Route to ${n.goal.label}, ${far}. ` : `No street route to ${n.goal.label}. `) + (pad ? 'B / Circle to drive, X / Square clears it' : 'Close the map to drive') : pad ? 'Left stick moves, triggers zoom, A / Cross sets a waypoint' : 'Click a place or any street to go there. Drag to move, scroll to zoom'; stale = true; };
  const miles = m => m < 160 ? Math.round(m * 3.281 / 50) * 50 + ' ft' : (m / 1609).toFixed(1) + ' mi';
  const showMap = () => { if (!map) return; setMode('map'); aim = input.source === 'controller'; mouse = null; moved = 0; map.open(cur.p.x, cur.p.z, innerWidth, innerHeight); mapHelp(); };
  const setGoal = g => { if (!g) return; map.route.set(g, cur.p, heading()); mapHelp(); }, clearGoal = () => { map.route.stop(); mapHelp(); };
  $('mini').onclick = $('tomap').onclick = showMap; $('unmap').onclick = go; $('clear').onclick = clearGoal; $('zin').onclick = () => pan(0, 0, 1.4); $('zout').onclick = () => pan(0, 0, 1 / 1.4);
  $('goto').onchange = e => { const m = map.marks.find(m => m.label === e.target.value); if (m) { setGoal(m); Object.assign(map.view, { x: (m.x + cur.p.x) / 2, z: (m.z + cur.p.z) / 2, s: Math.min(1.2, box()[0] * .7 / Math.abs(m.x - cur.p.x || 1), box()[1] * .6 / Math.abs(m.z - cur.p.z || 1)) }); } else clearGoal(); e.target.blur(); };
  let press = null; sheet.onpointerdown = e => { sheet.setPointerCapture(e.pointerId); press = { x: e.clientX, y: e.clientY, far: false }; aim = false; };
  sheet.onpointerleave = () => { mouse = null; stale = true; };
  sheet.onpointermove = e => { mouse = e.pointerType === 'touch' ? null : [e.clientX, e.clientY]; aim = false; stale = true; if (!press) return; if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press.far = true; if (press.far) { pan((press.lx ?? press.x) - e.clientX, (press.ly ?? press.y) - e.clientY); press.lx = e.clientX; press.ly = e.clientY; } };
  sheet.onpointerup = e => { if (press && !press.far) setGoal(map.pick(e.clientX, e.clientY, ...box())); press = null; }; sheet.onpointercancel = () => { press = null; };
  sheet.onwheel = e => { e.preventDefault(); pan(0, 0, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? .012 : .004)), e.clientX, e.clientY); };
  const mapKeys = dt => { // move around the map with the stick, triggers or keys
    const typing = document.activeElement === $('goto'); if (input.hit('Escape', 'pad1', 'pad12', 'pad9') || (input.hit('KeyM') && !typing)) return go();
    if (input.hit('pad0')) { aim = true; setGoal(map.pick(...box().map(v => v / 2), ...box())); } if (input.hit('pad2')) clearGoal();
    const m = input.map(), v = (aim && map.over ? 260 : 750) * dt; // the crosshair slows down over a place, so it is easy to stop on
    if (!typing && (m.x || m.y || m.zoom)) { if (input.source === 'controller') aim = true; pan(m.x * v, m.y * v, Math.exp(m.zoom * dt * 1.8)); }
    const moving = performance.now() - moved < 140; if (stale || (!moving && mapKeys.was) || sheet.width !== Math.round(sheet.clientWidth * Math.min(devicePixelRatio || 1, 2))) { stale = false; mapKeys.was = moving; const hit = map.full(sheet, cur.p, heading(), { at: aim ? box().map(v => v / 2) : press?.far ? null : mouse, cross: aim, moving }); map.over = !!hit?.mark; sheet.style.cursor = press?.far ? 'grabbing' : map.over ? 'pointer' : 'crosshair'; }
  };
  $('repair').onclick = () => { repair(); $('resume').focus(); };
  $('home').onclick = () => { arrive(restart, go); };
  $('swap').onclick = async () => {
    $('bar').value = 0; $('loading').textContent = city ? 'Loading the test lot…' : 'Loading downtown Knoxville…'; setMode('load'); await new Promise(r => setTimeout(r, 40));
    try { await drive(city ? 'lot' : 'downtown'); } catch (e) { setMode('menu'); throw e; } arrive(restart, go, true);
  };
  // --- garage ---
  const picks = (box, list, now, pick) => $(box).replaceChildren(...list.map(([key, name, note, color]) => { // one row of choices
    const b = document.createElement('button'); b.type = 'button'; b.dataset.key = key; b.setAttribute('aria-pressed', key === now); if (color) { b.style.background = color; b.setAttribute('aria-label', name); b.title = name; } else { b.textContent = name; if (note) { const s = document.createElement('small'); s.textContent = note; b.append(s); } }
    b.onclick = () => { pick(key); store.set('knx-garage', garage); showGarage(); $(box).querySelector(`[data-key="${key}"]`)?.focus(); }; return b; }));
  const COLORS = [['#f06a00', 'Orange'], ['#f4f5f3', 'White'], ['#b9bec5', 'Silver'], ['#5b6168', 'Gray'], ['#0c0d0f', 'Black'], ['#7d1520', 'Dark red'], ['#c9141c', 'Red'], ['#123f8c', 'Blue'], ['#0f4a33', 'Green'], ['#e2b007', 'Yellow'], ['#4b2a7b', 'Purple'], ['#c7b08a', 'Gold']];
  function showGarage() {
    const id = garage.car, S = CARS[id], g = fit(id), own = garage[id], e = car.engine;
    picks('g-car', Object.entries(CARS).map(([k, c]) => [k, c.name]), id, k => { if (k === garage.car) return; garage.car = k; buildModel(); setCar(); right(); });
    picks('g-color', COLORS.map(([c, n]) => [c, n, '', c]), g.color, k => { own.color = k; model.paint.color.set(k); }); $('g-any').value = g.color;
    picks('g-tyre', Object.entries(TYRES).map(([k, t]) => [k, t.name, t.note]), g.tyre, k => { own.tyre = k; buildModel(); refit(); });
    picks('g-engine', S.engines.map((e, i) => [i, e.name, e.hp + ' hp']), g.engine, k => { own.engine = k; refit(); rev(); });
    $('g-spec').textContent = `${S.drive}, ${Math.round(e.hp)} hp, ${lbft(e)} lb-ft, ${pounds(car.mass)} lb, ${Math.round(weigh(S, S.engines[g.engine], car.tyre, g.mods).front * 100)}% front`; showMods();
  }
  // Engine upgrades: like the Forza Horizon shop, each part shows what it would change before you fit it
  const lbft = e => Math.round(e.nm * .7376), pounds = kg => (Math.round(kg * 2.20462 / 10) * 10).toLocaleString('en-US'), signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  function showMods(slot, i) { // slot and i: the part being looked at
    const id = garage.car, S = CARS[id], g = fit(id), base = S.engines[g.engine], now = car.engine, own = garage[id], next = slot ? { ...g.mods, [slot]: i } : g.mods, look = slot ? tune(base, next) : now, air = aero(g.mods), airLook = aero(next), press = a => a.front + a.rear;
    if (!slot) for (const s of SLOTS) {
      picks('g-' + s, PARTS[s].list.map((p, k) => { const m = { ...g.mods, [s]: k }, d = PARTS[s].aero ? press(aero(m)) - press(air) : Math.round(tune(base, m).hp) - Math.round(now.hp); return [k, p.name || throttleName(S, k), k === g.mods[s] ? 'Fitted' : signed(d) + (PARTS[s].aero ? ' lb' : ' hp')]; }), g.mods[s], k => { own.mods = { ...fit(id).mods, [s]: k }; if (PARTS[s].aero) { buildModel(); refit(); } else { refit(); rev(); } });
      [...$('g-' + s).children].forEach((b, k) => { b.onmouseenter = b.onfocus = () => showMods(s, k); b.onmouseleave = () => showMods(document.activeElement.closest?.('.wide .picks')?.id.slice(2), +document.activeElement.dataset.key); });
    }
    // each row: name, now, with the part being looked at, unit, full bar, whether less is better
    const wNow = weigh(S, base, car.tyre, g.mods), wLook = weigh(S, base, car.tyre, next), weight = ['Weight', ...[wNow, wLook].map(w => Math.round(w.kerb * 2.20462)), 'lb', 6600, true];
    // how far each end settles on its springs next to the stock car, parked and with the air pressing down
    const stock = S.mass * -S.rear / (S.front - S.rear), sag = (kg, lb = 0) => (kg * 9.81 + lb * 4.448) / 2 / springRate(S) * 39.37, ends = a => { const f = wLook.kerb * wLook.front - stock; return [sag(f, a && airLook.front), sag(wLook.kerb - S.mass - f, a && airLook.rear)].map(x => Math.abs(x) < .05 ? '0' : (x > 0 ? '−' : '+') + Math.abs(x).toFixed(1)).map((x, i) => ['front ', 'rear '][i] + x + ' in').join(', '); };
    const tip = airLook.rear - airLook.front, ride = air => air ? ['At 100 mph', ends(1) + '. ' + (tip > 110 ? 'Planted tail, runs wide' : tip < -40 ? 'Sharp nose, tail slides' : 'Even balance')] : ['Ride height', ends()];
    const fill = (box, rows, [name, value]) => { $(box + '-ride').textContent = `${name}: ${value}`; $(box).replaceChildren(...rows.flatMap(([name, a, b, unit, top, less]) => { const t = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }, bar = t('i'), d = b - a;
      for (const x of [Math.min(a, b), Math.max(a, b)]) { const n = t('b'); n.style.width = Math.min(100, x / top * 100) + '%'; bar.append(n); } return [t('span', name), bar, t('span', b.toLocaleString('en-US') + ' ' + unit), t('span', d ? signed(d) : '', (less ? d < 0 : d > 0) ? 'up' : 'down')]; })); };
    fill('g-stats', [['Power', Math.round(now.hp), Math.round(look.hp), 'hp', 1000], ['Torque', lbft(now), lbft(look), 'lb-ft', 1000], ['Top of the revs', now.red, look.red, 'rpm', 8000], weight], ride(false));
    fill('g-airstats', [['Front downforce', air.front, airLook.front, 'lb', 460], ['Rear downforce', air.rear, airLook.rear, 'lb', 460], ['Air drag', 100, Math.round((S.drag + airLook.drag) / (S.drag + air.drag) * 100), '%', 130, true], weight], ride(true));
    const p = slot && PARTS[slot].list[i], about = PARTS[slot]?.aero ? 'g-airabout' : 'g-about';
    $('g-about').textContent = `${S.name}, ${base.name}`; $('g-airabout').textContent = 'Downforce grows with speed: a quarter as much at 50 mph.';
    if (p) $(about).textContent = `${p.name || throttleName(S, i)}: ${p.note}.` + (PARTS[slot].aero ? '' : ` Peak power at ${look.hpAt.toLocaleString('en-US')} rpm.`);
  }
  const page = id => { for (const k of ['g-main', 'g-mods', 'g-aero']) $(k).hidden = k !== id; $(id).querySelector('[aria-pressed=true]')?.focus(); };
  const strip = slots => { const own = garage[garage.car], m = { ...own.mods }; for (const s of slots) delete m[s]; own.mods = m; store.set('knx-garage', garage); buildModel(); refit(); showGarage(); }; // back to stock
  const blip = { t: 9, rpm: 0, boost: 0 }, rev = () => { sound.start(); blip.t = 0; }; // revs the parked car so you can hear it
  for (const [open, id, done] of [['g-tomods', 'g-mods', 'g-done'], ['g-toaero', 'g-aero', 'g-airdone']]) { $(open).onclick = () => page(id); $(done).onclick = () => { page('g-main'); $(open).focus(); }; }
  $('g-rev').onclick = rev; $('g-stock').onclick = () => { strip(ENGINE); rev(); }; $('g-airstock').onclick = () => strip(AERO);
  $('g-any').oninput = e => { garage[garage.car].color = e.target.value; model.paint.color.set(e.target.value); store.set('knx-garage', garage); }; $('g-any').onchange = showGarage;
  $('togarage').onclick = () => { showGarage(); page('g-main'); setMode('garage'); }; $('g-drive').onclick = go; $('g-back').onclick = () => setMode('menu');
  for (const k of ['night', 'rain', 'vibration', 'sound', 'shake', 'crash', 'flip']) { $(k).checked = opts[k]; $(k).onchange = e => { opts[k] = e.target.checked; if (k === 'night') daylight(); sound.on = opts.sound; damage.on = opts.crash; if (!damage.on) repair(); $('hud').classList.toggle('flip', opts.flip); store.set('knx-opts', opts); }; }
  const back = () => !$('g-mods').hidden ? $('g-done').click() : !$('g-aero').hidden ? $('g-airdone').click() : setMode('menu'); // one step out of the garage
  const menuPad = () => { // use the menu with a controller
    const items = [...$(mode).querySelectorAll('button,input')].filter(e => e.offsetParent && e.type !== 'color'), i = items.indexOf(document.activeElement), el = items[i], row = mode !== 'menu' && el?.closest('.picks'), { nav } = input, step = nav === 13 ? 1 : nav === 12 ? -1 : 0;
    if (!el && (nav || input.hit('pad0'))) return (items.find(e => e.getAttribute('aria-pressed') === 'true') || items.find(e => e.type !== 'checkbox')).focus(); // the mouse was used last, so show where we are first
    if (row) { // left and right move within a row, up and down between rows
      const n = [...row.children], k = n.indexOf(el); if (nav > 13) return n[(k + (nav === 15 ? 1 : -1) + n.length) % n.length].focus();
      if (step) { let j = i; do j = (j + step + items.length) % items.length; while (items[j].closest('.picks') === row); const r = items[j].closest('.picks'); return (r?.querySelector('[aria-pressed=true]') || items[j]).focus(); }
    }
    if (step) return items[(i + step + items.length) % items.length].focus();
    if (input.hit('pad0') && el) el.click(); if (input.hit('pad1')) { if (mode === 'garage') back(); else if (mode === 'gfx') setMode('menu'); else if (mode === 'runs') runs.back(); else go(); }
  };

  // --- picture size, lowered automatically if the computer struggles ---
  let scale = 1, levels, auto;
  const resize = () => { const w = innerWidth || 1, h = innerHeight || 1; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); const c = renderer.domElement; post.size(c.width, c.height); mirror.size(c.width, c.height); camera.aspect = w / h; camera.updateProjectionMatrix(); smoke.m.uniforms.h.value = h * scale * 1.0; };
  addEventListener('resize', resize); renderer.domElement.addEventListener('webglcontextrestored', () => location.reload()); // the browser took the graphics chip away and gave it back
  const shadowSize = n => { sun.castShadow = n > 0; if (!n || sun.shadow.mapSize.x === n) return; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; const w = n > 1024 ? 72 : 45; Object.assign(sun.shadow.camera, { left: -w, right: w, top: w, bottom: -w }); sun.shadow.camera.updateProjectionMatrix(); };
  function quality() { // puts every graphics setting to work
    scale = Math.min(devicePixelRatio || 1, pick('sharp')); levels = ladder({ scale, mirror: pick('mirror') > 0, ssr: pick('screen'), fog: pick('fog'), shadows: pick('shadows') }); auto = new Adapt(levels.length); // any change of settings starts again from the top
    mirror.share = pick('mirror') || .1; mirror.allowed = pick('mirror') > 0; post.glow = pick('glow'); post.edges = pick('edges'); post.ao = pick('contact'); post.fog = pick('fog'); post.ssr = pick('screen'); post.fresh = true; probe.on = pick('screen') > 0; DEPTH.value = pick('depth'); shadowSize(pick('shadows')); textureCut(pick('textures')); resize();
    if (place) { place.look?.quality(pick('view'), pick('detail'), pick('textures')); daylight(); life?.amount(pick('life')); } $('fps').hidden = !gfx.fps;
  }
  const adapt = ms => {
    if (gfx.auto && !document.hidden && ms <= 200 && auto.feed(ms)) level();
  };
  const level = () => { // puts the automatic quality's level to work
    const to = levels[auto.cut]; mirror.allowed = to.mirror; post.ssr = to.ssr; post.fog = to.fog; shadowSize(to.shadows);
    if (to.scale !== scale) { scale = to.scale; resize(); }
  };
  // --- graphics settings ---
  function showGfx() {
    const save = () => { store.set('knx-gfx', gfx); quality(); showGfx(); }, row = (key, name, list, now, choose) => { const h = document.createElement('h3'), box = document.createElement('div'); h.textContent = name; h.id = 'x-' + key; box.className = 'picks'; box.dataset.n = list.length; box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', h.id); box.append(...list.map((label, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.k = key + i; b.setAttribute('aria-pressed', i === now); b.onclick = () => { choose(i); save(); $('x-rows').querySelector(`[data-k="${key + i}"]`)?.focus(); }; return b; })); const out = document.createElement('div'); out.append(h, box); return out; };
    const sets = Object.values(PRESETS); $('x-rows').replaceChildren(row('preset', 'Quick choice', sets.map(p => p[0]), sets.findIndex(p => GRAPHICS.every(([k]) => p[1][k] === gfx[k])), i => Object.assign(gfx, sets[i][1])), ...GRAPHICS.map(([k, name, list]) => row(k, name, list.map(o => o[0]), gfx[k], i => { gfx[k] = i; })));
    for (const k of ['auto', 'fps']) $('x-' + k).checked = gfx[k];
  }
  for (const k of ['auto', 'fps']) $('x-' + k).onchange = e => { gfx[k] = e.target.checked; store.set('knx-gfx', gfx); quality(); };
  $('togfx').onclick = () => { showGfx(); setMode('gfx'); }; $('x-done').onclick = () => setMode('menu'); quality();

  // --- camera ---
  const lerpEye = S => S.belt - S.com + .37; // just above the bonnet
  const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
  function moveCamera(dt, c, t) {
    f.set(0, 0, 1).applyQuaternion(model.root.quaternion); u.set(0, 1, 0).applyQuaternion(model.root.quaternion); vel.copy(car.body.linvel()); const sp = vel.length();
    const show = mode === 'garage', S = car.spec, long = S.nose - S.tail, bulk = long - 4.5;
    if (mode === 'start' || show) { const a = (show ? cam.yaw + 2.55 - cam.spin : 0) + (show ? 0 : t * .12 + 2.5), wide = innerWidth > 820; pos.set(Math.sin(a) * (6.6 + bulk * 1.5), 1.5 + bulk * .4, Math.cos(a) * (6.6 + bulk * 1.5)).add(model.root.position); camera.fov = 48; camera.updateProjectionMatrix(); camera.position.copy(pos); camera.lookAt(tgt.copy(model.root.position).setY(model.root.position.y + .25)); if (wide) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * (show ? .21 : .2), 0, innerWidth, innerHeight); else camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (show ? .30 : .28), innerWidth, innerHeight); return; }
    if (camera.view?.enabled) camera.clearViewOffset();
    const head = Math.atan2(f.x, f.z); let want = head;
    if (sp > 3 && car.speed > 0 && u.y > .3) want = head + angle(Math.atan2(vel.x, vel.z) - head) * .55;          // look into the slide
    if (Math.abs(f.y) < .9) cam.yaw += angle(want - cam.yaw) * (1 - Math.exp(-dt * (2.2 + Math.min(sp, 30) * .16)));
    cam.back += ((c.lookBack ? 1 : 0) - cam.back) * (1 - Math.exp(-dt * 22)); cam.lookX += (c.lookX * 2.4 - cam.lookX) * (1 - Math.exp(-dt * 9)); cam.lookY += (c.lookY - cam.lookY) * (1 - Math.exp(-dt * 9));
    cam.shake *= Math.exp(-dt * 6); const sh = cam.shake * .12, v = VIEWS[view], tall = S.top - S.com - .8;
    const fast = Math.min(1, sp / 45), rush = fast * fast * (3 - 2 * fast); // 0 parked, 1 at 100 mph
    const fov = (v.hood ? 66 : 57) + Math.min(17, sp * .30); cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 4)); camera.fov = cam.fov; camera.near = v.hood ? .12 : .4; camera.updateProjectionMatrix();
    const p = model.root.position;
    if (v.hood) { pos.set(0, lerpEye(S), S.cabin[1] + .33).applyQuaternion(model.root.quaternion).add(p); camera.up.copy(u); const a = -cam.lookX + cam.back * Math.PI; tgt.set(Math.sin(a), -.06 - cam.lookY * .3, Math.cos(a)).applyQuaternion(model.root.quaternion).add(pos); }
    else {
      camera.up.set(0, 1, 0); const acc = Math.max(-1, Math.min(1, (sp - (cam.sp ?? sp)) / Math.max(dt, .001) / 9)); cam.sp = sp; cam.lag += (acc * .55 - cam.lag) * (1 - Math.exp(-dt * 2.5));
      if (!cam.ready) { cam.y = p.y; cam.ready = true; } cam.y += (p.y - cam.y) * (1 - Math.exp(-dt * 9));
      const a = cam.yaw - cam.lookX + cam.back * Math.PI, d = (v.d + bulk * 1.2 + tall * 1.5) * (1 + .20 * rush) + cam.lag;                                                      // pulls back 20% by 100 mph
      pos.set(p.x - Math.sin(a) * d, cam.y + v.h + tall * 1.3 + cam.lookY * 1.4, p.z - Math.cos(a) * d);
      const g = world.castRay(new RAPIER.Ray({ x: pos.x, y: pos.y + 6, z: pos.z }, { x: 0, y: -1, z: 0 }), 12, true, undefined, GROUP.wheelRay); if (g && !city) pos.y = Math.max(pos.y, pos.y + 6 - g.timeOfImpact + .5);
      if (city) { // stay out of buildings and off the ground
        pos.y = Math.max(pos.y, city.ground(pos.x, pos.z) + .6); const o = { x: p.x, y: p.y + .7, z: p.z }, dx = pos.x - o.x, dy = pos.y - o.y, dz = pos.z - o.z, l = Math.hypot(dx, dy, dz), h = world.castRay(new RAPIER.Ray(o, { x: dx / l, y: dy / l, z: dz / l }), l + .4, true, undefined, GROUP.cameraRay, undefined, car.body), want = h ? Math.max(1.8, h.timeOfImpact - .4) / l : 1;
        cam.squeeze = Math.min(want, (cam.squeeze ?? 1) + dt * .9); if (cam.squeeze < 1) pos.set(o.x + dx * cam.squeeze, o.y + dy * cam.squeeze + (1 - cam.squeeze) * .6, o.z + dz * cam.squeeze);
      }
      tgt.set(p.x + Math.sin(a) * 1.8, cam.y + .72 + tall * .8, p.z + Math.cos(a) * 1.8);
    }
    pos.x += (Math.random() - .5) * sh; pos.y += (Math.random() - .5) * sh; camera.position.copy(pos); camera.lookAt(tgt);
    if (load?.turn) camera.rotateOnWorldAxis(V().set(0, 1, 0), load.turn * Math.PI / 4); // behind the loading screen: look every way once, ending at home
    // A faint, smooth buzz that starts around 45 mph and only while the wheels are on the road
    const buzz = opts.shake && car.grounded ? Math.max(0, Math.min(1.3, (sp - 20) / 25)) : 0; cam.buzz = (cam.buzz || 0) + (buzz - (cam.buzz || 0)) * (1 - Math.exp(-dt * 5));
    if (cam.buzz > .001) { const k = cam.buzz * .0016; camera.rotateX(k * (Math.sin(t * 71) * .6 + Math.sin(t * 113 + 1) * .4)); camera.rotateY(k * .6 * Math.sin(t * 83 + 2)); camera.rotateZ(k * .8 * Math.sin(t * 59 + 4)); }
  }

  // --- main loop ---
  let last = performance.now(), acc = 0, time = 0, flip = 0, hint = 0, frames = 0; const idle = { throttle: 0, brake: 0, steer: 0, pitch: 0, handbrake: true, lookX: 0, lookY: 0 }, m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), tp = V(), tq = new THREE.Quaternion(), marksT = V();
  // The tachometer: 270 degrees from lower left, its face redrawn only when the engine's redline changes
  let redline = 0; const needle = $('needle'), turn = (rpm, top) => 135 + 270 * Math.min(1, rpm / top), topOf = red => Math.ceil((red + 300) / 1000) * 1000;
  function face(red) {
    const top = topOf(red), at = (rpm, r) => { const a = turn(rpm, top) * Math.PI / 180; return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; };
    let html = `<path class="red" d="M${at(red, 96)}A96 96 0 0 1 ${at(top, 96)}"/>`;
    for (let r = 0; r <= top; r += 200) { const big = r % 1000 === 0, cls = (big ? 'major' : '') + (r >= red ? ' hot' : ''); html += `<path class="${cls}" d="M${at(r, big ? 86 : 93)}L${at(r, 100)}"/>`; if (big) { const [x, y] = at(r, 70).split(' '); html += `<text class="${cls}" x="${x}" y="${y}">${r / 1000}</text>`; } }
    $('ticks').innerHTML = html;
  }
  let knock = 0; const feel = e => { knock = Math.max(knock, e.totalForceMagnitude()); damage.feel(world, car, e); life?.hit(e, DT); };
  function hits() { const big = knock; knock = 0; if (damage.apply(car, model, time) > 4) mend = time + 6; life?.traffic.dents(); if (big > 0) { const a = Math.min(1, big / 260000); if (a > .05 && time > .6 && time - (hits.t || -1) > .09) { hits.t = time; if (heard()) sound.thud(a * 1.6); cam.shake = Math.max(cam.shake, a * 2.4); if (opts.vibration) input.rumble(.3 + a, .4 + a, 90 + a * 220); } } }
  const paused = () => (mode === 'load' && !load?.live) || mode === 'menu' || mode === 'map' || mode === 'gfx' || mode === 'runs';
  function frame(now, forced) {
    const ms = now - last, dt = Math.min(.05, Math.max(0, ms / 1000)); last = now; time += dt; CLOCK.value = time; if (gfx.fps && (frame.k = (frame.k || 0) + 1) && now - (frame.s || 0) > 500) { $('fps').textContent = Math.round(frame.k * 1000 / (now - (frame.s || now - 500))) + ' frames per second'; frame.k = 0; frame.s = now; } if (frames++ > 30 && mode === 'drive' && !forced) adapt(ms);
    if (WET.value !== +opts.rain) { WET.value = Math.max(0, Math.min(1, WET.value + (opts.rain ? dt : -dt) / 3)); daylight(); if (WET.value === +opts.rain) probe.reset(); } // the rain comes and goes over three seconds
    input.poll(); document.body.classList.toggle('pad', input.source === 'controller');
    if (mode === 'start' && (input.hit('pad0', 'pad9') || (input.hit('Enter') && document.activeElement !== $('go')))) go(); // Enter already clicks the button when it is selected
    else if (mode === 'menu') { if (input.hit('pad9', 'Escape', 'KeyP')) go(); else menuPad(); }
    else if (mode === 'garage') { if (input.hit('Escape')) back(); else menuPad(); cam.spin = (cam.spin || 0) + dt * .25; }
    else if (mode === 'gfx') { if (input.hit('Escape')) setMode('menu'); else menuPad(); }
    else if (mode === 'runs') { if (input.hit('Escape')) runs.back(); else menuPad(); }
    else if (mode === 'map') mapKeys(dt);
    else if (mode === 'drive') { if (input.hit('KeyM', 'pad12')) showMap(); if (input.hit('KeyN', 'pad15')) flip24(); if (input.hit('KeyG', 'pad13')) rain(!opts.rain); if (input.hit('pad9', 'Escape', 'KeyP')) setMode('menu'); if (input.hit('pad8', 'KeyC')) { view = (view + 1) % VIEWS.length; cam.ready = false; } if (input.hit('pad3', 'KeyR')) right(); if (input.hit('pad14', 'KeyT')) runs.again(); if (input.hit('pad2', 'KeyF')) repair(); }
    if (!heard() && mode === 'drive' && input.hits.size && navigator.userActivation?.isActive) sound.start();
    const c = mode === 'drive' && !runs.held ? (frame.bot || input.read(dt)) : idle;
    if (!paused()) { acc += dt; let n = 0; while (acc >= DT && n++ < 14) { car.step(DT, c); world.step(events); events.drainContactForceEvents(mode === 'load' ? () => {} : feel); life?.step(c.horn); snap(); if (mode === 'drive') runs.step(DT, cur); acc -= DT; } if (acc > DT) acc = 0; if (mode !== 'load') hits(); // behind the loading screen nothing dents or thuds
      const j = car.jolt; car.jolt = 0; if (j > .55 && mode === 'drive' && time - (frame.j || 0) > .07) { frame.j = time; const a = Math.min(1, (j - .4) / 2.2); if (heard()) sound.bump(a); if (opts.vibration && input.source === 'controller') input.rumble(a * .75, a * .5, 50 + a * 70); if (opts.shake) cam.shake = Math.max(cam.shake, a * .28); } // potholes and cracks
      if (mode !== 'load' && city && cur.p.y < -1.2) { if (heard()) sound.thud(1); right(); } }
    const a = acc / DT; model.root.position.lerpVectors(old.p, cur.p, a); model.root.quaternion.slerpQuaternions(old.q, cur.q, a);

    // wheels, lights, marks and smoke
    let skid = 0, squeal = 0, dirt = false; const vv = car.body.linvel(), sp = Math.hypot(vv.x, vv.z);
    car.wheels.forEach((w, i) => {
      const o = model.wheels[i]; o.hub.position.set(w.x + Math.sign(w.x) * .015, car.attachY - w.len, w.z); o.hub.rotation.y = w.steer; o.spin.rotation.x = w.spin;
      const s = w.contact ? Math.max(0, Math.min(1, (w.slip - 1.5) / 3)) * Math.min(1, (w.slideSpeed || 0) / 4) * Math.min(1.3, w.load / 3800) : 0;
      if (paused()) return;
      if (w.surf === 'road' || w.surf === 'walk') { skid = Math.max(skid, s); if (w.contact) squeal = Math.max(squeal, Math.min(1, (w.slip - 1) / 2) * Math.min(1, (w.slideSpeed || 0) / 3) * Math.min(1.2, w.load / 3800)); if (w.contact) { marksT.set(1, 0, 0).applyQuaternion(cur.q); marks.add(i, w.contact, w.n, marksT, s > .06 ? Math.min(.62, s * .75) : 0); } if (s > .25 && Math.random() < s * dt * 60) smoke.puff(w.contact, vv, Math.min(.26, s * .28), false); if (i > 1 && WET.value > .3 && sp > 6 && w.contact && Math.random() < dt * 40 * WET.value) smoke.puff(w.contact, vv, Math.min(.2, sp / 150), false); /* spray off the back wheels */ }
      else { marks.last[i] = null; if (w.surf === 'grass') { dirt = sp > 1; if ((sp > 7 || s > .2) && Math.random() < dt * 22 * Math.min(1, .3 + s + sp / 40)) smoke.puff(w.contact, vv, .34, true); } }
    });
    model.shine({ head: opts.night ? 7 : 1.6, tail: car.braking ? (opts.night ? 7 : 4) : opts.night ? 2.2 : .7, rev: car.reversing ? 2 : 0 }); smoke.update(paused() ? 0 : dt);
    if (opts.vibration && mode === 'drive' && input.source === 'controller' && time - (frame.r || 0) > .1) { frame.r = time; const s = Math.max(skid * .5, dirt ? Math.min(.35, sp / 60) : 0); if (s > .06) input.rumble(dirt ? s : s * .3, s, 120); }
    model.shade.visible = car.grounded > 1; if (shown.of !== props || Math.hypot(shown.x - model.root.position.x, shown.z - model.root.position.z) > 40) pickProps(model.root.position); for (const o of shown.list) { if (o.still && o.body.isSleeping()) continue; o.still = o.body.isSleeping(); inst[o.kind].setMatrixAt(o.slot, m4.compose(tp.copy(o.body.translation()), tq.copy(o.body.rotation()), one)); inst[o.kind].instanceMatrix.needsUpdate = true; }

    moveCamera(dt, c, time);
    const p = model.root.position, sx = Math.round(p.x * 8) / 8, sz = Math.round(p.z * 8) / 8; sun.target.position.set(sx, p.y, sz); sun.position.set(sx, p.y, sz).addScaledVector(SUN, 300); if (place.look) place.look.occ.on = !load?.turn; place.look?.update(p, time, camera, load ? 30 : 0); const left = load && place.look ? place.look.left(p) : 0; life?.draw(a, camera, opts.crash !== false);
    { const S = car.spec, y = S.belt - S.com - .18; rig.position.copy(p); rig.quaternion.copy(model.root.quaternion); head.position.set(0, y + .1, S.nose + .15); head.target.position.set(0, y - 2.6, S.nose + 22); let lit = 0; for (const b of beams) { const ok = !model.lights.some(l => l.kind === 'head' && l.side === b.userData.s && l.broken); b.position.set(b.userData.s * S.half * .68, y, S.nose + .02); b.visible = opts.night && ok; lit += ok; } head.intensity = opts.night ? 170 * lit : 0; } // a broken side gives no light
    if (mode === 'garage') { // up, hold, and let go
      const e = car.engine, b = blip; b.t += dt; b.gas = b.t < .9 || (b.t > 1.7 && b.t < 2.1) ? 1 : 0; b.rpm = b.gas ? Math.min(e.red - 100, b.rpm + dt * e.red * 1.25) : Math.max(e.idle, b.rpm - (b.rpm - e.idle * .6) * dt * 2.2); b.boost += ((e.air.gain ? e.boostAt(b.rpm) * b.gas : 0) - b.boost) * (1 - Math.exp(-dt / (e.air.lag * .5 || .1)));
    }
    if (sound.ctx?.state === 'running') sound.update({ ...(mode === 'garage' ? { rpm: blip.rpm, throttle: blip.gas, boost: blip.boost } : { rpm: car.rpm, throttle: mode === 'drive' ? car.throttle : 0, boost: car.boost, shift: car.shiftT > 0 }), skid: squeal, wheels: car.grounded > 1 && !dirt, speed: sp, dirt, rain: WET.value, cover: rainfx.cover, horn: c.horn, paused: (mode !== 'drive' && mode !== 'garage') || document.hidden });

    // dials
    $('mph').textContent = Math.round(Math.abs(car.speed) * 2.23694); $('gear').textContent = car.reversing ? 'R' : sp < .4 && car.throttle < .05 ? 'N' : car.gear;
    const red = car.engine.red; if (red !== redline) face(redline = red); needle.setAttribute('transform', `rotate(${turn(car.rpm, topOf(red)).toFixed(1)})`);
    if (city && (frame.n = (frame.n || 0) + 1) % 12 === 0) { const n = city.road(p.x, p.z, p.y - .5); if (n && n.d < 16) $('street').textContent = n.r.name || $('street').textContent; } else if (!city) $('street').textContent = '';
    if (map && (mode === 'drive' || (load && !left)) && (frame.m = (frame.m || 0) + 1) % 3 === 0) {
      const t = map.route, name = t.goal?.label; if (mode === 'drive' && t.follow(cur.p, heading(), .05) === 'there' && !runs.active) { frame.there = time + 4; $('trip').firstChild.textContent = 'You made it'; $('trip').lastChild.textContent = name; }
      if (t.goal) { $('trip').firstChild.textContent = t.path ? miles(t.left) : 'No route'; $('trip').lastChild.textContent = name; } $('trip').hidden = !t.goal && !(frame.there > time); map.mini(corner, cur.p, heading(), sp);
    }
    const up = 1 - 2 * (cur.q.x ** 2 + cur.q.z ** 2); flip = up < .35 && sp < 2 ? flip + dt : 0;
    $('hint').textContent = flip > 1 ? `Press ${input.source === 'controller' ? 'Y / Triangle' : 'R'} to flip the car back` : time < mend ? `Press ${input.source === 'controller' ? 'X / Square' : 'F'} to repair` : '';
    if ((hint -= dt) < 0) { hint = .5; const t = input.pad ? 'Controller connected' : input.blocked ? 'This browser is blocking controllers here. Try Chrome.' : 'No controller yet. Plug one in and press any button.'; $('pad').textContent = t; $('pad').className = input.pad ? 'ok' : ''; }
    if (WET.value) rainfx.update(dt, camera, vv, world, RAPIER, head.getWorldPosition(tp), marksT.set(0, -.1, 1).applyQuaternion(model.root.quaternion), city ? -1e4 : 0);
    runs.frame(cur.p); draw.dt = dt; if (mode !== 'map' && !left) draw(); // no picture while still building: it cannot be seen
    if (load) settle(ms, left);
  }
  const clear = (a, b) => { const dx = b.x - a.x, dy = b.y + .3 - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz); return !world.castRay(new RAPIER.Ray(a, { x: dx / l, y: dy / l, z: dz / l }), l - 6, true, undefined, GROUP.cameraRay, undefined, car.body); };
  const draw = () => {
    if (post.n > 1 && (!sun.castShadow || sun.shadow.map)) { mirror.render(scene, camera, time, clear); probe.render(scene, model.root.position, model.shiny, 1); } // the first pictures have no shadows to read yet
    const occ = place.look?.occ; post.render(scene, camera, SUN, { dt: draw.dt, car: model.root.matrixWorld, box: model.box, light: sun, floor: city ? city.ground(model.root.position.x, model.root.position.z) : 0, movers: life?.table, after: occ && (t => occ.ask(renderer, camera, t)), over: WET.value ? t => rainfx.draw(renderer, t, camera) : null });
    empty();
  };
  const loop = t => { if (!window.game.hold) frame(t); requestAnimationFrame(loop); };
  const runs = runsUI({ scene, place: () => ({ city, map }), jump, go, setMode, mode: () => mode, heading, garage });
  buildModel(); await drive(store.get('knx-place', 'downtown') === 'lot' ? 'lot' : 'downtown');
  window.game = { runs, get mode() { return mode; }, get model() { return model; }, get life() { return life; }, garage, get car() { return car; }, get city() { return city; }, get map() { return map; }, showMap, get props() { return props; }, repair, damage, drive, scene, camera, frame, draw, mirror, probe, post, sun, get look() { return place.look; }, night(on) { opts.night = on; daylight(); }, rain, rainfx, setMode, spawn, input, renderer, hold: false, setView: v => { view = v; cam.ready = false; }, get scale() { return scale; } };
  for (const id of Object.keys(CARS)) if (id !== garage.car) { scrap(buildCar(id).root); await new Promise(r => setTimeout(r)); } // work out the other cars' bodies now, so picking one later does not stall
  requestAnimationFrame(t => { last = t; loop(t); });
  try { sound.start(); } catch (e) { console.warn(e); } // builds the sounds now; they stay silent until a click or key lets them play
  arrive(restart, () => { setMode('start'); $('go').focus({ preventScroll: true }); }, true);
}
boot().catch(e => { console.error(e); $('bar').hidden = true; $('loading').textContent = 'The game could not start: ' + (e?.message || e) + '. Try the latest Chrome or Edge with hardware acceleration on.'; });
