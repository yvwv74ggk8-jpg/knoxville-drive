// Timed runs on screen: the runs page, the clock, the glowing gate and the ghost of your best drive.
import * as THREE from 'three';
import { RUNS, Timer, plan, pose, medal, clock, loadBests, saveBest } from './runs.js';
import { Board } from './board.js';
import { buildCar } from './carmodel.js';
import { CARS } from './vehicle.js';

// A medal on its ribbon, stamped 1, 2 or 3 so it reads without color, or a faint empty slot. Flat shapes only: SVG gradients need ids and fail when hidden
const MEDALS = { Gold: ['#8a5a00', '#ffd23e', '#ffe98f', '#c8262c', 'M17 23.5l4-2.5v11'], Silver: ['#596672', '#c3cdd6', '#f2f6f9', '#2458b8', 'M16.5 23.5c.5-3.5 7-3.5 7 0c0 2.5-4 5-7 8.5h7.2'], Bronze: ['#5e2d12', '#c9743a', '#eda56a', '#23744a', 'M17 21h6.5l-3.8 4.5c5.5 0 5.3 6.5 0 6.5c-1.7 0-2.8-.6-3.3-1.7'] };
function icon(name) {
  const [edge, face, lit, band, digit] = MEDALS[name] || [], ring = (r, a) => `<circle cx="20" cy="26.5" r="${r}" ${a}/>`, stamp = (color, d) => `<path d="${digit}" transform="translate(${d} ${d})" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg class="medal" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${name ? `<path d="M6 0h11l8 15-9 4zM34 0H23l-8 15 9 4z" fill="${band}"/><path d="M10.5 0h3l8 16-2.700 1.200zM29.500 0h-3l-8 16 2.700 1.200z" fill="#fff" opacity=".75"/>${ring(13.5, `fill="${edge}"`)}${ring(12, `fill="${lit}"`)}${ring(10, `fill="${face}" stroke="${edge}" stroke-width=".7"`)}<path d="M10.500 24a10 10 0 0 1 9-7.500" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/>${stamp(lit, .9)}${stamp(edge, 0)}` : ring(12.5, 'fill="rgba(0,0,0,.18)" stroke="rgba(255,255,255,.28)" stroke-width="1.5" stroke-dasharray="4 3"')}</svg>`;
}
const CSS = `#runs{position:fixed;inset:0;overflow:auto;padding:14px;display:flex;background:rgba(20,12,6,.28)}
#runs .card{padding:18px 22px}#runs .card>p{margin:4px 0 8px}#r-list{display:grid;gap:5px}
#r-list button{display:grid;grid-template-columns:38px 1fr auto;gap:2px 10px;text-align:left;min-height:44px;padding:6px 12px 4px;background:rgba(255,255,255,.12);color:var(--ink);font-size:15px}#r-list button:hover{background:rgba(255,255,255,.22)}
#r-list small{font-weight:400;font-size:13px;color:#ccd6d0}#r-list button :nth-child(even){text-align:right}#r-list .medal{grid-column:1;grid-row:1/span 2;align-self:center;width:38px;height:38px}#r-time .medal{width:72px;height:72px;vertical-align:-14px;margin-right:14px}
@media(max-width:520px){#r-list button small{grid-column:2/-1}#r-list .medal{grid-row:1/span 3}}
#r-top{margin:0 0 6px;padding-left:22px;font-size:14px;font-variant-numeric:tabular-nums}#r-note{font-size:13px;color:#ccd6d0;min-height:0}#r-time{font-size:54px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}#runs .btns{margin-top:10px}
#runhud{position:absolute;left:0;right:0;top:14px;text-align:center;font-weight:800;text-shadow:0 1px 8px #000;font-variant-numeric:tabular-nums}#run-clock{font-size:40px;line-height:1}#run-cp{font-size:15px}#run-gap{font-size:22px;min-height:30px}#run-gap.up{color:#8df0a8}#run-gap.down{color:#ff7a66}#run-count{font-size:120px;line-height:1.2;margin-top:8vh}`;
const HTML = `<div class="card" role="region" aria-labelledby="r-title">
  <h2 id="r-title">Timed runs</h2>
  <p id="r-sub" role="status"></p>
  <div id="r-time" hidden></div>
  <div id="r-list"></div>
  <h3 id="r-head"></h3><ol id="r-top" aria-labelledby="r-head"></ol><p id="r-note" role="status"></p>
  <div class="btns"><button id="r-again">Again</button><button id="r-keep">Keep driving</button><button id="r-back" class="quiet">Back to menu</button></div>
</div>`;

export function runsUI({ scene, place, jump, go, setMode, mode, heading, garage }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const page = document.createElement('div'); page.id = 'runs'; page.hidden = true; page.innerHTML = HTML; document.body.append(page);
  const hud = document.createElement('div'); hud.id = 'runhud'; hud.hidden = true; hud.innerHTML = '<div id="run-clock"></div><div id="run-cp"></div><div id="run-gap" role="status"></div><div id="run-count" role="status"></div>'; document.getElementById('hud').append(hud);
  const $ = id => document.getElementById(id), text = (tag, t) => { const n = document.createElement(tag); n.textContent = t; return n; };
  const board = new Board(loadBests, () => { if (!page.hidden) showTop(shown); }); board.start().catch(e => console.warn(e));
  let run = null, timer = null, course = null, best = null, goal = null, result = null, shown = RUNS[0].id, seq = 0, gapFor = 0, ghost = null;

  // The gate: two glowing posts, a bar over them and a faint curtain
  const glow = new THREE.MeshBasicMaterial({ color: 0x2cff9a, toneMapped: false }), veil = new THREE.MeshBasicMaterial({ color: 0x2cff9a, transparent: true, opacity: .14, depthWrite: false, side: THREE.DoubleSide });
  const gate = new THREE.Group(), post = new THREE.CylinderGeometry(.18, .18, 5, 8), posts = [1, -1].map(s => { const m = new THREE.Mesh(post, glow); m.position.y = 2.5; m.userData.s = s; gate.add(m); return m; });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1, .25, .25), glow), curtain = new THREE.Mesh(new THREE.PlaneGeometry(1, 5), veil); bar.position.y = 5; curtain.position.y = 2.5; gate.add(bar, curtain); gate.visible = false; scene.add(gate);
  const moveGate = () => { const c = course.cps[timer.i], last = timer.i === course.cps.length - 1; gate.position.set(c.x, c.y, c.z); gate.rotation.y = c.yaw; for (const p of posts) p.position.x = p.userData.s * c.half; bar.scale.x = curtain.scale.x = c.half * 2; glow.color.set(last ? 0xffc23d : 0x2cff9a); veil.color.copy(glow.color); gate.visible = true; };

  const spectre = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: .18, depthWrite: false });
  function makeGhost(rec) {
    const S = CARS[rec.car], m = buildCar(rec.car);
    m.root.traverse(o => { if (!o.isMesh) return; for (const mat of [o.material].flat()) { mat.map?.dispose(); mat.dispose(); } o.material = spectre; o.castShadow = o.receiveShadow = false; });
    m.wheels.forEach((w, i) => w.hub.position.set((i % 2 ? -1 : 1) * S.track, S.radius - S.com, i < 2 ? S.front : S.rear));
    scene.add(m.root); return { root: m.root, g: rec.g };
  }
  function dropGhost() { if (!ghost) return; scene.remove(ghost.root); ghost.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); ghost = null; }

  function stop() {
    const { map } = place(); if (goal && map?.route.goal === goal) { map.route.stop(); document.getElementById('trip').hidden = true; }
    run = timer = course = goal = result = null; dropGhost(); gate.visible = false; hud.hidden = true;
  }
  function start(r) {
    const { city, map } = place(); if (!city) return; stop(); const c = plan(city, map.route, map.marks, r); if (!c) return;
    jump(c.start); run = r; course = c; timer = new Timer(c.cps); best = loadBests()[r.id] || null; if (best) ghost = makeGhost(best);
    $('run-gap').textContent = ''; gapFor = 0; hud.hidden = false; moveGate();
  }
  function finish() {
    const ms = timer.ms, fresh = saveBest(run.id, { t: ms, car: garage.car, color: garage[garage.car]?.color || CARS[garage.car].color, splits: timer.splits, g: timer.g });
    result = { ms, fresh, medal: medal(run, ms) }; gate.visible = false; if (fresh) board.finished();
  }
  function gap(i) { const was = best?.splits.length === course.cps.length && best.splits[i]; if (!was) return; const d = (timer.splits[i] - was) / 1000; $('run-gap').textContent = (d > 0 ? '+' : '-') + Math.abs(d).toFixed(2); $('run-gap').className = d > 0 ? 'down' : 'up'; gapFor = timer.time + 4; }

  async function showTop(id) {
    shown = id; const mine = ++seq, rows = board.top(id), names = await board.names(rows.map(r => r.id)); if (mine !== seq) return;
    $('r-head').textContent = `Leaderboard: ${RUNS.find(r => r.id === id).name}`; $('r-head').hidden = $('r-top').hidden = !board.db;
    $('r-top').replaceChildren(...(rows.length ? rows.map((r, i) => text('li', `${names[i]} ${clock(r.t)}, ${CARS[r.car].name}${r.id === board.me ? ' (you)' : ''}`)) : [text('li', 'No times yet')]));
    $('r-note').textContent = board.note();
  }
  function open() { // the list of runs, or the result of the one just finished
    const done = result && timer?.done, bests = loadBests();
    $('r-title').textContent = done ? `Finished: ${run.name}` : 'Timed runs';
    $('r-sub').textContent = done ? `${result.medal ? result.medal + ' medal' : 'No medal this time'}.${result.fresh ? ' New best!' : ` Your best is ${clock(bests[run.id]?.t ?? result.ms)}.`}` : 'Pick a run. You start at its first place and drive through each glowing gate.';
    $('r-time').hidden = !done; if (done) { $('r-time').textContent = clock(result.ms); if (result.medal) $('r-time').insertAdjacentHTML('afterbegin', icon(result.medal)); }
    $('r-list').hidden = !!done; $('r-again').hidden = $('r-keep').hidden = !done; $('r-back').hidden = !!done;
    $('r-list').replaceChildren(...(done ? [] : RUNS.map(r => {
      const b = document.createElement('button'), mine = bests[r.id]; b.type = 'button'; b.dataset.run = r.id;
      b.append(text('span', r.name), text('span', mine ? `${medal(r, mine.t) || 'Best'} ${clock(mine.t)}` : 'Not driven'), text('small', `${r.from} to ${r.to}`), text('small', `${['Gold', 'silver', 'bronze'].map((m, i) => `${m} ${clock(r.medals[i] * 1000).slice(0, -3)}`).join(', ')}`));
      b.insertAdjacentHTML('beforeend', icon(mine && medal(r, mine.t)));
      b.onclick = () => start(r); b.onfocus = b.onmouseenter = () => showTop(r.id); return b;
    })));
    setMode('runs'); showTop(done ? run.id : shown);
  }
  const back = () => { if (result) { stop(); go(); } else setMode('menu'); };
  $('r-again').onclick = () => start(run); $('r-keep').onclick = back; $('r-back').onclick = back;
  document.getElementById('toruns').onclick = () => { if (result) stop(); open(); };

  return {
    stop, back,
    focus: () => (result ? $('r-again') : page.querySelector(`[data-run="${shown}"]`))?.focus(),
    again: () => { if (run) start(run); },
    get held() { return !!timer?.held; }, get active() { return !!timer; }, get timer() { return timer; }, get course() { return course; }, get ghost() { return ghost?.root; }, get gate() { return gate; }, board,
    step(dt, cur) { // once per physics step while driving
      if (!timer) return; const e = timer.step(dt, cur.p, cur.q);
      if (e === 'gate' || e === 'finish') { gap(timer.i - 1); if (e === 'gate') moveGate(); else finish(); }
    },
    frame(car) { // once per drawn frame
      if (!timer) return; const { city, map } = place(), t = timer;
      $('run-clock').textContent = clock(t.ms); $('run-cp').textContent = `${run.name}: checkpoint ${Math.min(t.i + 1, course.cps.length)} of ${course.cps.length}`;
      $('run-count').textContent = t.count > 0 ? Math.ceil(t.count) : !t.done && t.time < .8 ? 'Go' : ''; if (gapFor && t.time > gapFor) { gapFor = 0; $('run-gap').textContent = ''; }
      if (ghost) pose(ghost.g, t.ms, ghost.root.position, ghost.root.quaternion);
      if (!t.done) { // the map line leads to the next gate only
        const c = course.cps[t.i], label = t.i === course.cps.length - 1 ? 'Finish' : `Checkpoint ${t.i + 1}`; if (goal?.label !== label) goal = { x: c.x, y: c.y, z: c.z, label };
        const R = map.route; if (R.goal !== goal && Math.hypot(car.x - c.x, car.z - c.z) > 22) { R.goal = goal; R.end = city.road(c.x, c.z, c.y, 2); R.find(car, heading()); }
      } else if (map.route.goal === goal) { map.route.stop(); document.getElementById('trip').hidden = true; }
      if (t.done && t.since >= 1.5 && mode() === 'drive' && !t.seen) { t.seen = true; open(); }
    },
  };
}
