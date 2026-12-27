// Everything drawn over the view: numbers, map, stick display, messages.
import { $, G, clamp } from './core.js';
import { approachEnd } from './feedback.js';
import { profile } from './save.js';
import { PILOT, locationId, groundColor, solids, houses } from './field.js';

const text = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };
let bannerT = 0;
export function banner(title, sub = '', secs = 2.5) {
  const b = $('banner'); b.textContent = title;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
  b.classList.toggle('summary', sub.includes('\n'));
  b.classList.add('on'); bannerT = secs;
}
export function clearBanner() { bannerT = 0; $('banner').classList.remove('on'); }
export const hint = s => text('hint', s);

const map = $('map').getContext('2d'), tx = $('tx').getContext('2d'), tape = $('tape').getContext('2d'), hor = $('horizon').getContext('2d'), trail = [];
export const clearTrail = () => { trail.length = 0; };
let trailT = 0, slow = 0;
export function updateHud(dt, viewYaw) {
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').classList.remove('on');
  const c = G.craft, s = G.sticks;
  if ((trailT -= dt) < 0) { trailT = 0.25; trail.push([c.p[0], c.p[2]]); if (trail.length > 60) trail.shift(); }
  if ((slow -= dt) > 0) return; slow = 1 / 20;
  text('h-speed', String(Math.round(c.air * 3.6))); text('h-height', String(Math.max(0, Math.round(c.height ?? 0))));
  $('h-thr').style.transform = `scaleX(${s.thr})`; text('h-thrn', c.cut ? 'Motor off' : c.heli && c.beginner ? (s.thr > 0.54 ? 'Climb' : s.thr < 0.46 ? 'Sink' : c.running ? 'Hold height' : 'Ready') : `${c.heli && !c.quad ? 'Collective' : 'Throttle'} ${Math.round(s.thr * 100)}%`);
  const w = G.wind.at(10), v = Math.hypot(w[0], w[2]);
  text('h-wspeed', v.toFixed(1)); $('h-arrow').style.transform = `rotate(${Math.atan2(w[0], -w[2]) + viewYaw}rad)`;
  const b = $('h-bat'); b.classList.toggle('low', c.battery < 0.2); b.querySelector('b').textContent = Math.ceil(c.battery * 100);
  text('h-mode', c.beginner && (c.heli || c.spec.assist) ? 'Beginner mode' : ''); text('h-flap', c.rocket ? (c.running ? 'Stage ' + (c.stage + 1) : c.onGround ? 'Ready' : 'Coast') : c.hover ? 'Hover' : c.chute ? 'Drag chute' : c.spec.throws?.brake ? (s.flap ? 'Airbrakes' : '') : s.flap ? (s.flap === 1 ? 'Full flaps' : 'Half flaps') : '');
  const v1 = c.climb || 0, flying = !c.onGround && c.height > 1, dx = PILOT.x - c.p[0], dz = PILOT.z - c.p[2], slowNow = flying && !c.hover && c.slowest && c.air < c.slowest * 1.12, sinking = flying && v1 < -2.5 && c.height / -v1 < 3;
  text('h-climb', (v1 > 0.05 ? '+' : '') + v1.toFixed(1)); text('h-dist', String(Math.round(Math.hypot(dx, dz)))); $('h-home').style.transform = `rotate(${Math.atan2(dx, -dz) + viewYaw}rad)`;
  $('c-speed').classList.toggle('warn', !!slowNow); text('l-speed', slowNow ? 'Too slow' : 'Airspeed'); $('c-climb').classList.toggle('warn', sinking); text('l-climb', sinking ? 'Sinking fast' : 'Climb');
  const minimal = profile.settings.minimal, touch = document.body.classList.contains('touch');
  if (!minimal && !touch) { drawTape(c, v1); drawHorizon(c); }
  if (c.tow || c.spec.orbiter) { const t = Math.floor(G.flown || 0); text('h-time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); }
  if (minimal) return;
  drawMap(c); if (!touch) drawTx(s);
}
// Height scale: the ground, trees and clubhouse drawn to size, the model as a pointer, and where it will be in three seconds.
let top = 30;
function drawTape(c, climb) {
  const g = tape, W = 176, H = 520, y0 = H - 40, h = Math.max(0, c.height || 0), need = h > top * 0.92 ? top * 2 : h < top * 0.36 && top > 30 ? top / 2 : top; top += (need - top) * 0.25; if (Math.abs(need - top) < 0.5) top = need;
  const Y = m => y0 - m / top * (y0 - 26), step = [1, 2, 5, 10, 20, 50, 100, 200].find(s => top / s <= 7);
  g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(16,20,23,.74)'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.fillStyle = '#6f7d45'; g.fillRect(0, y0, W, H - y0);
  const t = Y(8) - y0; g.fillStyle = 'rgba(134,156,92,.85)'; for (const [x, k] of [[128, 1], [154, 0.8]]) { g.beginPath(); g.moveTo(x, y0 + t * k); g.lineTo(x - t * k * -0.28, y0); g.lineTo(x + t * k * -0.28, y0); g.fill(); } // an 8 m tree
  g.font = '500 23px Barlow, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#d5dbde'; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
  for (let m = 0; m <= top * 1.02; m += step) { g.beginPath(); g.moveTo(58, Y(m)); g.lineTo(76, Y(m)); g.stroke(); if (Math.abs(Y(m) - Y(h)) > 22) { g.textAlign = 'right'; g.fillText(String(m), 50, Y(m)); } }
  const to = Y(Math.max(0, h + climb * 3)); g.strokeStyle = climb < 0 ? '#ffb38f' : '#bfe39a'; g.lineWidth = 7; g.beginPath(); g.moveTo(84, Y(h)); g.lineTo(84, to); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(78, Y(h)); g.lineTo(62, Y(h) - 17); g.lineTo(4, Y(h) - 17); g.lineTo(4, Y(h) + 17); g.lineTo(62, Y(h) + 17); g.fill();
  g.fillStyle = '#15191c'; g.textAlign = 'center'; g.font = '600 25px Barlow, sans-serif'; g.fillText(h < 10 ? h.toFixed(1) : String(Math.round(h)), 34, Y(h) + 1); g.restore();
}
// Artificial horizon, as if you sat in the model.
function drawHorizon(c) {
  const g = hor, f = c.forward(), u = c.up(), rx = f[1] * u[2] - f[2] * u[1], ry = f[2] * u[0] - f[0] * u[2], bank = Math.atan2(-ry, u[1]), pitch = Math.asin(clamp(f[1], -1, 1)), k = 150, w = 260;
  g.clearRect(0, 0, w, w); g.save(); g.beginPath(); g.rect(0, 0, w, w); g.clip(); g.translate(130, 130); g.rotate(-bank); g.translate(0, pitch * k);
  g.fillStyle = '#4f7fa8'; g.fillRect(-400, -700, 800, 700); g.fillStyle = '#6d6a3f'; g.fillRect(-400, 0, 800, 700); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(-400, 0); g.lineTo(400, 0); g.stroke();
  g.lineWidth = 2; g.font = '500 20px Barlow, sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  for (let d = -80; d <= 80; d += 20) if (d) { const y = -d * Math.PI / 180 * k; g.beginPath(); g.moveTo(-34, y); g.lineTo(34, y); g.stroke(); g.fillText(String(Math.abs(d)), 42, y); }
  g.restore(); g.strokeStyle = '#ffb347'; g.lineWidth = 6; g.beginPath(); g.moveTo(62, 130); g.lineTo(108, 130); g.lineTo(116, 142); g.moveTo(198, 130); g.lineTo(152, 130); g.lineTo(144, 142); g.stroke(); g.fillStyle = '#ffb347'; g.fillRect(126, 126, 8, 8);
}
// The map is painted once from the same rules as the ground, then moved and zoomed to show you and the model.
// It takes a third of a second in total, so every frame paints a few rows until it is done.
const LAND = 1300, PX = 1040, ROWS = 8; let land = null, mapped, row = 0;
export function paintMap(ms) {
  if (profile.settings.minimal) return;
  if (mapped !== locationId) {
    mapped = locationId; row = 0;
    if (!land) { land = document.createElement('canvas'); land.width = land.height = PX; }
    const g = land.getContext('2d'); g.fillStyle = '#6b7348'; g.fillRect(0, 0, PX, PX);
  }
  for (const until = performance.now() + ms; row < PX && performance.now() < until;) paintRows();
}
function paintRows() {
  const g = land.getContext('2d'), im = g.createImageData(PX, ROWS), s = LAND * 2 / PX;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < PX; i++) { const c = groundColor((i + 0.5) * s - LAND, (row + j + 0.5) * s - LAND), o = (j * PX + i) * 4; im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255; }
  g.putImageData(im, 0, row); if ((row += ROWS) < PX) return;
  const P = v => (v + LAND) / s;
  g.fillStyle = '#34452b'; for (const t of solids) if (t.r) { g.beginPath(); g.arc(P(t.x), P(t.z), Math.max(1.1, t.r / s * 1.2), 0, 7); g.fill(); }
  g.fillStyle = '#e4ddd0'; for (const [x, z, w, d, a] of houses) { g.save(); g.translate(P(x), P(z)); g.rotate(-a); g.fillRect(-w / s / 2 - 0.5, -d / s / 2 - 0.5, w / s + 1, d / s + 1); g.restore(); }
}
let span = 90;
function drawMap(c) {
  const g = map, S = 380, dx = c.p[0] - PILOT.x, dz = c.p[2] - PILOT.z, far = Math.hypot(dx, dz); span += (Math.max(85, far * 0.72 + 25) - span) * 0.1;
  const cx = PILOT.x + dx / 2, cz = PILOT.z - 6 + dz / 2, k = S / 2 / span, X = x => S / 2 + (x - cx) * k, Z = z => S / 2 + (z - cz) * k;
  g.fillStyle = '#6b7348'; g.fillRect(0, 0, S, S); g.drawImage(land, X(-LAND), Z(-LAND), LAND * 2 * k, LAND * 2 * k);
  const end = approachEnd(c, locationId);
  if (end) {
    g.save(); g.setLineDash([12, 9]); g.beginPath();
    g.moveTo(X(end), Z(0)); g.lineTo(X(end + Math.sign(end) * 260), Z(0));
    g.strokeStyle = 'rgba(20,28,35,.48)'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = 'rgba(255,227,156,.9)'; g.lineWidth = 3; g.stroke(); g.restore();
  }
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.beginPath(); trail.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.stroke();
  g.fillStyle = '#15191c'; g.beginPath(); g.arc(X(PILOT.x), Z(PILOT.z), 10, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(X(PILOT.x), Z(PILOT.z), 7, 0, 7); g.fill();
  const bar = [20, 50, 100, 200, 500].find(b => b * k > 55) || 500; g.fillStyle = 'rgba(16,20,23,.74)'; g.fillRect(0, S - 40, bar * k + 90, 40); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(12, S - 24); g.lineTo(12, S - 14); g.lineTo(12 + bar * k, S - 14); g.lineTo(12 + bar * k, S - 24); g.stroke(); g.font = '500 21px Barlow, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`${bar} m`, 20 + bar * k, S - 19);
  const f = c.forward(); g.save(); g.translate(X(c.p[0]), Z(c.p[2])); g.rotate(Math.atan2(f[0], -f[2])); g.fillStyle = '#ffb347'; g.strokeStyle = '#15191c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -20); g.lineTo(14, 15); g.lineTo(0, 7); g.lineTo(-14, 15); g.closePath(); g.stroke(); g.fill(); g.restore();
}
function drawTx(s) {
  const g = tx, m2 = profile.settings.mode === 2, t = s.thr * 2 - 1; g.clearRect(0, 0, 300, 130);
  for (const [x0, x, y] of [[0, s.rud, m2 ? t : -s.ele], [170, s.ail, m2 ? -s.ele : t]]) {
    g.fillStyle = 'rgba(16,20,23,.74)'; g.fillRect(x0, 0, 130, 130);
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 65, 14); g.lineTo(x0 + 65, 116); g.moveTo(x0 + 14, 65); g.lineTo(x0 + 116, 65); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x0 + 65 + clamp(x, -1, 1) * 46, 65 - clamp(y, -1, 1) * 46, 9, 0, 7); g.fill();
  }
}
