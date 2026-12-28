// Keyboard and controller. read() returns one combined set of controls.
const dead = (x, d = .1) => Math.abs(x) < d ? 0 : Math.sign(x) * (Math.abs(x) - d) / (1 - d);
export class Input {
  constructor() {
    this.keys = new Set(); this.steer = 0; this.gas = 0; this.prev = []; this.pressed = new Set(); this.pad = null; this.source = 'keyboard'; this.blocked = false;
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat && e.code === 'Space') e.preventDefault(); // a handbrake still held must not press a button on a page that just opened
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && !(e.target.closest && e.target.closest('input,button'))) e.preventDefault();
      if (!e.repeat) { this.keys.add(e.code); this.pressed.add(e.code); }
      this.source = 'keyboard';
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  gamepad() {
    try { this.blocked = false; return [...navigator.getGamepads()].filter(g => g && g.connected && g.buttons.length > 7).sort((a, b) => (b.mapping === 'standard') - (a.mapping === 'standard') || b.timestamp - a.timestamp)[0] || null; }
    catch { this.blocked = true; return null; }
  }
  poll() { // once per frame: works out which buttons were just pressed
    const g = this.pad = this.gamepad(), now = g ? g.buttons.map(b => b.pressed || b.value > .5) : [];
    this.hits = new Set(this.pressed); this.pressed.clear();
    now.forEach((p, i) => { if (p && !this.prev[i]) { this.hits.add('pad' + i); this.source = 'controller'; } });
    this.prev = now;
    // One step in a menu, from the D-pad or left stick: on the first push, then again and again while it is held
    const [x = 0, y = 0] = g ? g.axes : [], far = this.way ? .35 : .55, way = [12, 13, 14, 15].find(i => now[i]) || (Math.max(Math.abs(x), Math.abs(y)) < far ? 0 : Math.abs(y) >= Math.abs(x) ? (y < 0 ? 12 : 13) : x < 0 ? 14 : 15), t = performance.now();
    this.nav = 0; if (way !== this.way) { this.way = this.nav = way; this.again = t + 420; } else if (way && t > this.again) { this.nav = way; this.again = t + 130; } if (this.nav) this.source = 'controller';
    if (g && (Math.abs(g.axes[0]) > .3 || now[6] || now[7])) this.source = 'controller';
  }
  hit(...names) { return names.some(n => this.hits.has(n)); }
  read(dt) {
    const k = (...c) => c.some(x => this.keys.has(x)), g = this.pad, b = i => g && g.buttons[i] ? g.buttons[i].value || +g.buttons[i].pressed : 0;
    const want = +k('KeyA', 'ArrowLeft') - +k('KeyD', 'ArrowRight'), rate = want === 0 || want * this.steer < 0 ? 7 : 3.6;
    this.steer += Math.max(-rate * dt, Math.min(rate * dt, want - this.steer));
    // Keys are only on or off, so they pick a gas level: W eases off while turning, left Shift drifts, right Shift floors it.
    const goal = k('ShiftRight') ? 1 : k('ShiftLeft') ? .72 : k('KeyW', 'ArrowUp') ? (want ? .34 : .75) : 0, gr = goal === 1 ? 6 : goal > this.gas ? 1.8 : 5;
    this.gas += Math.max(-gr * dt, Math.min(gr * dt, goal - this.gas));
    let steer = this.steer, pitch = 0; // only the stick tips the car in the air; the gas key must not
    if (g) { const x = dead(g.axes[0] || 0, .08); if (x) steer = -Math.sign(x) * Math.pow(Math.abs(x), 1.45); const y = dead(g.axes[1] || 0, .4); if (y) pitch = -y; }
    const trig = i => Math.max(0, (b(i) - .04) / .96);
    return {
      throttle: Math.min(1, Math.max(this.gas, trig(7))), brake: Math.min(1, Math.max(+k('KeyS', 'ArrowDown'), trig(6))),
      steer: Math.max(-1, Math.min(1, steer)), pitch: Math.max(-1, Math.min(1, pitch)), handbrake: k('Space') || b(0) > .5 || b(5) > .5,
      lookX: g ? dead(g.axes[2] || 0, .15) : 0, lookY: g ? dead(g.axes[3] || 0, .15) : 0, lookBack: k('KeyQ') || b(11) > .5, horn: k('KeyH') || b(10) > .5,
    };
  }
  map() { // moving and zooming the full map
    const k = (...c) => +c.some(x => this.keys.has(x)), g = this.pad, b = i => g?.buttons[i]?.value || 0, a = i => g ? dead(g.axes[i] || 0, .15) : 0;
    return { x: k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA') + a(0), y: k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW') + a(1), zoom: k('Equal', 'NumpadAdd') - k('Minus', 'NumpadSubtract') + b(7) - b(6) };
  }
  rumble(strong, weak, ms) { try { this.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {}); } catch {} }
}
