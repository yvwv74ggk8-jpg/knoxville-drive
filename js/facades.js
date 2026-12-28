// Draws the building fronts. Each look is a 4 bay by 4 floor picture that repeats, with matching depth and shine pictures.
import * as THREE from 'three';
import { rng } from './course.js';
import { sized } from './scenery.js';

const S = 1024;
// Turns a height picture into a normal map, so window frames and brick catch the light
export function normalFrom(height, strength, deep = false) { // deep: keeps the height itself in blue, for parallax
  const w = height.width, h = height.height, d = height.getContext('2d').getImageData(0, 0, w, h).data, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), im = g.createImageData(w, h), at = (x, y) => d[(((y + h) % h) * w + (x + w) % w) * 4];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * strength / 255, dy = (at(x, y + 1) - at(x, y - 1)) * strength / 255, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4; im.data[i] = (dx / l * .5 + .5) * 255; im.data[i + 1] = (dy / l * .5 + .5) * 255; im.data[i + 2] = deep ? at(x, y) : (1 / l * .5 + .5) * 255; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb) => { const t = sized(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

class Sheet { // colour, height and shine drawn together
  constructor(w, h, seed) { this.w = w; this.h = h; this.c = canvas(w, h); this.d = canvas(w, h); this.m = canvas(w, h); this.e = canvas(w, h); this.ge = this.e.getContext('2d'); this.g = this.c.getContext('2d'); this.gd = this.d.getContext('2d', { willReadFrequently: true }); this.gm = this.m.getContext('2d', { willReadFrequently: true }); this.r = rng(seed); this.lamp(0, 0, w, h, '#000'); this.box(0, 0, w, h, '#fff', 128, .9); }
  box(x, y, w, h, color, depth, rough = .9, metal = 0) { if (color) { this.g.fillStyle = color; this.g.fillRect(x, y, w, h); } this.gd.fillStyle = `rgb(${depth},${depth},${depth})`; this.gd.fillRect(x, y, w, h); this.gm.fillStyle = `rgb(255,${rough * 255},${metal * 255})`; this.gm.fillRect(x, y, w, h); }
  lamp(x, y, w, h, color) { this.ge.fillStyle = color; this.ge.fillRect(x, y, w, h); } // what shows when the light behind it is on
  grain(amount) { const im = this.g.getImageData(0, 0, this.w, this.h); for (let i = 0; i < im.data.length; i += 4) { const n = (this.r() - .5) * amount; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } this.g.putImageData(im, 0, 0); }
  brick(x, y, w, h, bw = 16, bh = 6) { const g = this.g, r = this.r; this.box(x, y, w, h, '#b9b0a6', 118); for (let j = 0; j * bh < h; j++) for (let i = -1; i * bw < w; i++) { const X = x + i * bw + (j % 2 ? bw / 2 : 0), v = 205 + r() * 50; const a = Math.max(x, X), b = Math.min(x + w, X + bw - 1); if (b > a) { g.fillStyle = `rgb(${v},${v * .97},${v * .94})`; g.fillRect(a, y + j * bh, b - a, bh - 1); this.gd.fillStyle = 'rgb(132,132,132)'; this.gd.fillRect(a, y + j * bh, b - a, bh - 1); } } }
  glass(x, y, w, h, depth = 60, blind = true) { // a dark pane with a sky gradient, sometimes a blind or curtain behind it
    const g = this.g, r = this.r, k = r(), q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, k < .5 ? '#3c4a55' : '#2c3841'); q.addColorStop(1, '#161c22'); this.box(x, y, w, h, '#1d252c', depth, .10, .35); g.fillStyle = q; g.fillRect(x, y, w, h);
    if (blind && r() < .45) { const t = h * (.2 + r() * .6); g.fillStyle = ['#8f8a7c', '#a49a86', '#6d7278'][Math.floor(r() * 3)]; g.globalAlpha = .75; g.fillRect(x, y, w, t); g.globalAlpha = 1; this.gm.fillStyle = 'rgb(255,70,30)'; this.gm.fillRect(x, y, w, t); }
    { const v = 190 + this.r() * 65, e = this.ge.createLinearGradient(0, y, 0, y + h); e.addColorStop(0, `rgb(${v},${v},${v})`); e.addColorStop(1, `rgb(${v * .45},${v * .45},${v * .45})`); this.lamp(x, y, w, h, e); }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, h * .07); g.fillRect(x, y, w * .05, h);
  }
  // The four pictures of one wall at a given size, worked out a few rows at a time so the game never stops for it
  *layers(strength, n) {
    const k = n / this.w, small = (c, m) => { if (c.width === m) return c.getContext('2d').getImageData(0, 0, m, m).data; const q = canvas(m, m), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, m, m); return g.getImageData(0, 0, m, m).data; }, h = n >> 1;
    const color = small(this.c, n); yield; const d = small(this.d, n); yield; const orm = small(this.m, h); yield; const lamp = small(this.e, h); yield; const normal = new Uint8Array(n * n * 4), at = (x, y) => d[(((y + n) % n) * n + (x + n) % n) * 4], s = strength * k / 255;
    for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * s, dy = (at(x, y + 1) - at(x, y - 1)) * s, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4; normal[i] = (dx / l * .5 + .5) * 255; normal[i + 1] = (dy / l * .5 + .5) * 255; normal[i + 2] = at(x, y); normal[i + 3] = 255; } if (y % 64 === 63) yield; }
    const e = Math.max(1, Math.round(7 * k)); for (let y = 0; y < h; y++) { for (let x = 0; x < h; x++) { const X = x * 2, Y = y * 2, o = Math.max(0, (at(X - e, Y) + at(X + e, Y) + at(X, Y - e) + at(X, Y + e)) / 4 - at(X, Y)); orm[(y * h + x) * 4] = 255 - Math.min(150, o * 2.2); } if (y % 64 === 63) yield; }
    return [color, normal, orm, lamp];
  }
  out(strength) { // One picture holds three: red is how much light reaches into corners, green roughness, blue metal
    const d = this.gd.getImageData(0, 0, this.w, this.h).data, im = this.gm.getImageData(0, 0, this.w, this.h), w = this.w, at = (x, y) => d[(((y + this.h) % this.h) * w + (x + w) % w) * 4];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < w; x++) { const h = at(x, y), o = Math.max(0, (at(x - 7, y) + at(x + 7, y) + at(x, y - 9) + at(x, y + 5)) / 4 - h); im.data[(y * w + x) * 4] = 255 - Math.min(150, o * 2.2); }
    this.gm.putImageData(im, 0, 0); const orm = tex(this.m); return { map: tex(this.c, true), normalMap: tex(normalFrom(this.d, strength, true)), roughnessMap: orm, metalnessMap: orm, aoMap: orm, emissiveMap: tex(this.e, true), emissive: 0xffffff, metalness: 1 }; }
}

function grid(s, draw) { const b = S / 4; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) draw(i * b, j * b, b, s.r); }
const LOOKS = {
  brick(s) { s.brick(0, 0, S, S); grid(s, (x, y, b) => { s.box(x + 58, y + 40, 140, 16, '#d9d2c4', 190); s.box(x + 66, y + 56, 124, 158, '#e6e2d8', 96, .6); s.glass(x + 74, y + 64, 108, 70, 40); s.glass(x + 74, y + 140, 108, 68, 30); s.box(x + 54, y + 212, 148, 14, '#cfc8ba', 215); }); s.grain(10); },
  stone(s) { s.box(0, 0, S, S, '#efeae0', 128); for (let y = 0; y < S; y += 32) { s.box(0, y, S, 2, '#bdb6a8', 90); for (let x = (y / 32 % 2) * 32; x < S; x += 64) s.box(x, y, 2, 32, '#c9c2b4', 90); } grid(s, (x, y, b) => { s.box(x + 40, y + 30, 176, 200, '#e2dccf', 170); s.box(x + 54, y + 44, 148, 172, '#4a4a44', 60, .5); for (const o of [0, 74]) { s.glass(x + 60 + o, y + 50, 64, 92, 30); s.glass(x + 60 + o, y + 150, 64, 60, 30); } s.box(x + 34, y + 224, 188, 14, '#f7f3ea', 225); }); s.grain(14); },
  concrete(s) { s.box(0, 0, S, S, '#dcd8d0', 128); grid(s, (x, y, b) => { s.box(x, y + 76, b, 130, '#33393d', 40, .4); for (const o of [0, 1, 2]) s.glass(x + 10 + o * 82, y + 80, 74, 122, 24); s.box(x - 9, y, 18, b, '#e9e5dd', 220); s.box(x, y, b, 6, '#a8a49b', 100); s.box(x, y + 206, b, 8, '#c2bdb3', 200); }); s.grain(16); },
  glass(s) { s.box(0, 0, S, S, '#1b2328', 100, .2, .6); grid(s, (x, y, b, r) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const v = 70 + r() * 34; s.box(x + i * 128 + 4, y + j * 128 + 4, 120, 120, `rgb(${v * .72},${v * .95},${v * 1.12})`, 120 + r() * 10, .05 + r() * .05, .85); if (j) { const q = 130 + r() * 90; s.lamp(x + i * 128 + 4, y + j * 128 + 4, 120, 96, `rgb(${q},${q},${q})`); } } s.box(x, y + 100, b, 28, '#2a3338', 126, .22, .6); }); },
  garage(s) { s.box(0, 0, S, S, '#cfcac0', 150); grid(s, (x, y, b) => { s.box(x, y + 96, b, 160, '#15171a', 10, 1); const g = s.g, q = g.createLinearGradient(0, y + 96, 0, y + 256); q.addColorStop(0, '#0d0e10'); q.addColorStop(1, '#34342f'); g.fillStyle = q; g.fillRect(x, y + 96, b, 160); s.lamp(x, y + 96, b, 160, '#8f8f7c'); s.lamp(x, y + 96, 16, 160, '#000'); s.box(x, y + 96, 16, 160, '#b9b4aa', 170); s.box(x, y, b, 4, '#a6a196', 100); }); s.grain(18); },
  shed(s) { for (let x = 0; x < S; x += 16) { s.box(x, 0, 10, S, '#e8e8e4', 160, .5, .3); s.box(x + 10, 0, 6, S, '#cfd0cc', 90, .5, .3); } grid(s, (x, y) => { if (y === 0) s.glass(x + 30, 40, 196, 60, 60, false); }); s.grain(8); },
  house(s) { for (let y = 0; y < S; y += 18) { s.box(0, y, S, 15, '#f2efe8', 140); s.box(0, y + 15, S, 3, '#b8b4aa', 90); } grid(s, (x, y) => { s.box(x + 74, y + 54, 108, 150, '#fdfcf8', 200, .6); s.glass(x + 84, y + 64, 88, 62, 60); s.glass(x + 84, y + 132, 88, 62, 60); }); s.grain(6); },
  panel(s) { s.box(0, 0, S, S, '#eceae4', 140); grid(s, (x, y, b) => { s.box(x, y, 3, b, '#a9a69f', 80); s.box(x, y, b, 3, '#a9a69f', 80); s.box(x, y + 90, b, 104, '#2c3338', 60, .3); for (const o of [0, 1, 2, 3]) s.glass(x + 3 + o * 64, y + 94, 58, 96, 40); }); s.grain(8); },
  church(s) { s.box(0, 0, S, S, '#e6dcc8', 128); for (let y = 0; y < S; y += 16) { s.box(0, y, S, 1.5, '#b3a88f', 95); for (let x = (y / 16 % 2) * 20; x < S; x += 40) s.box(x, y, 1.5, 16, '#beb39b', 95); } grid(s, (x, y, b, r) => { // one tall pointed window of coloured glass in each bay
    const arch = (g, m) => { const l = x + 88 + m, R = x + 168 - m, c = x + 128; g.beginPath(); g.moveTo(l, y + 206 - m); g.lineTo(l, y + 92); g.quadraticCurveTo(l + 4, y + 56 + m, c, y + 34 + m); g.quadraticCurveTo(R - 4, y + 56 + m, R, y + 92); g.lineTo(R, y + 206 - m); g.closePath(); }; for (const [g, c, m] of [[s.g, '#f3ebd9', -9], [s.gd, 'rgb(190,190,190)', -9], [s.g, '#23252b', 0], [s.gd, 'rgb(40,40,40)', 0], [s.gm, 'rgb(255,40,20)', 0]]) { arch(g, m); g.fillStyle = c; g.fill(); }
    for (const [g, k] of [[s.g, .38], [s.ge, 1]]) { g.save(); arch(g, 3); g.clip(); for (let i = 0; i < 7; i++) for (let j = 0; j < 15; j++) { const c = [[200, 62, 44], [235, 170, 50], [50, 98, 190], [60, 140, 88], [130, 66, 150], [245, 220, 170]][(i * 7 + j * 3 + (i * j) % 5) % 6]; g.fillStyle = `rgb(${c.map(q => q * k)})`; g.fillRect(x + 89 + i * 11.5, y + 36 + j * 11.5, 10, 10); } g.restore(); }
    s.box(x - 11, y, 22, b, '#efe6d3', 200); }); s.grain(12); },
};
export const NAMES = ['brick', 'stone', 'concrete', 'glass', 'garage', 'shed', 'house', 'panel', 'church'];
export const BAY = [3.1, 3.4, 4.2, 4.2, 5.4, 5, 3.6, 4.6, 5.4], FLOOR = [3.7, 3.9, 3.8, 3.9, 3.1, 4.5, 3.0, 3.8, 9.5];
export function sheet(name) { const s = new Sheet(S, S, NAMES.indexOf(name) + 11); LOOKS[name](s); return s; }

// Street level: eight different shop bays in a strip
export function shops() {
  const s = new Sheet(2048, 384, 77), signs = ['COFFEE', 'BOOKS', 'MARKET', 'RECORDS', 'TAPROOM', 'BAKERY', 'HARDWARE', 'GALLERY'], cols = ['#23423a', '#5a2420', '#1f2f49', '#3b3b38', '#6b4a22', '#274a57', '#43304a', '#2e2e2c'];
  for (let i = 0; i < 8; i++) {
    const x = i * 256; s.box(x, 0, 256, 384, '#d8d0c2', 128); s.brick(x, 0, 20, 384); s.brick(x + 236, 0, 20, 384); s.box(x + 14, 20, 228, 62, cols[i], 200, .55);
    s.g.fillStyle = '#f3ead6'; s.g.font = '800 40px Overpass, sans-serif'; s.g.textAlign = 'center'; s.g.textBaseline = 'middle'; s.g.fillText(signs[i], x + 128, 53, 200); { const e = s.ge; e.font = s.g.font; e.textAlign = 'center'; e.textBaseline = 'middle'; e.fillStyle = '#fff'; e.fillText(signs[i], x + 128, 53, 200); }
    s.box(x + 20, 82, 216, 302, cols[i], 100, .5); s.glass(x + 28, 92, 200, 42, 50, false); const door = i % 2 ? 150 : 34;
    const lit = s.g.createLinearGradient(0, 140, 0, 330); lit.addColorStop(0, '#6a5535'); lit.addColorStop(1, '#241d16'); const win = i % 2 ? 28 : 112;
    s.box(x + win, 142, 116, 188, null, 30, .08, .2); s.g.fillStyle = lit; s.g.fillRect(x + win, 142, 116, 188); { const q = s.ge.createLinearGradient(0, 140, 0, 330); q.addColorStop(0, '#fff'); q.addColorStop(1, '#8a8a8a'); s.lamp(x + win, 142, 116, 188, q); } for (let k = 0; k < 6; k++) { s.g.fillStyle = `rgba(${20 + s.r() * 160},${20 + s.r() * 110},${20 + s.r() * 90},.55)`; const w = 10 + s.r() * 24, h = 20 + s.r() * 70; const X = x + win + 4 + s.r() * 84; s.g.fillRect(X, 330 - h, w, h); s.lamp(X, 330 - h, w, h, 'rgba(0,0,0,.6)'); }
    s.box(x + door, 142, 72, 242, cols[i], 80, .5); s.glass(x + door + 9, 152, 54, 176, 40, false); s.box(x + 20, 332, i % 2 ? 128 : 0, 52, '#8f887b', 170); if (!(i % 2)) s.box(x + 108, 332, 128, 52, '#8f887b', 170);
  }
  s.grain(8); return s.out(3);
}
