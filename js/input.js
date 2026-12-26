// Sticks from the keyboard, a gamepad or USB transmitter, and touch, all mixed into G.sticks.
import { G, $, clamp, isTouch } from './core.js';
import { profile, save } from './save.js';
import { keyStick, moveKey } from './keys.js';

const keys = new Set(), kb = { ail: keyStick(), ele: keyStick(), rud: keyStick(), thr: 0 };
let actions = {}, thr = 0, armed = true, flap = 0, padBtn = [], wizard = null;
const touch = { ail: 0, ele: 0, rud: 0, thrY: 0, thr: null, used: false };
export const status = { locked: false, pad: null, custom: false };
const springThrottle = () => (G.craft?.heli && G.craft.beginner) || G.craft?.hover; // centred stick means "hold this height"

export function resetSticks() {
  thr = 0; flap = 0; kb.thr = 0; for (const c of ['ail', 'ele', 'rud']) kb[c] = keyStick(); touch.thr = 0; touch.thrY = 0;
  armed = false; // an absolute throttle has to be seen low once before the motor may run
}
export function centreThrottle() { thr = 0.5; touch.thr = 0.5; }
export const toggleFlap = () => { const t = G.model.throws; if (t?.brake) flap = flap ? 0 : 1; else if (t?.flap) flap = flap >= 1 ? 0 : flap + 0.5; return flap; };

const pad = () => { const l = [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected && p.axes.length >= 2); return l.find(p => p.mapping !== 'standard' && p.axes.length >= 4) || l[0] || null; };
export function padMap(p) {
  if (profile.pads[p.id]) return profile.pads[p.id];
  if (p.mapping === 'standard') return profile.settings.mode === 1 ? { rud: [0, 1], ele: [1, 1], ail: [2, 1], thr: [3, -1] } : { rud: [0, 1], thr: [1, -1], ail: [2, 1], ele: [3, 1] };
  return { ail: [0, 1], ele: [1, -1], thr: [2, 1], rud: [3, 1] };
}

export function initInput(a) {
  actions = a;
  const act = { KeyR: 'reset', KeyC: 'camera', KeyF: 'flaps', KeyM: 'motor', KeyB: 'beginner', Escape: 'pause', KeyP: 'pause', KeyV: 'inset', KeyH: 'line' };
  addEventListener('keydown', e => {
    if (e.target.matches?.('input,select') && e.code !== 'Escape') return;
    if (G.state === 'fly' && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code); if (act[e.code]) actions[act[e.code]]?.(); if (/^Digit[1-7]$/.test(e.code)) actions.view?.(+e.code[5] - 1);
  });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  if (isTouch) initTouch();
}

// ---------- touch: two sticks like a transmitter ----------
function initTouch() {
  document.body.classList.add('touch'); touch.used = true;
  for (const side of ['L', 'R']) {
    const el = $('stick' + side), R = () => el.clientWidth * 0.38; let id = null, sx = 0, sy = 0, base = 0;
    const has = () => (side === 'L') === (profile.settings.mode === 2); // is the throttle on this side?
    const put = (x, y, raw) => {
      if (side === 'L') touch.rud = x; else touch.ail = x;
      if (!has()) touch.ele = -y; else if (springThrottle()) touch.thrY = y; else touch.thr = clamp(base + raw / 2, 0, 1); // keeps following past the edge of the pad
    };
    el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); sx = e.clientX; sy = e.clientY; base = touch.thr ?? thr; e.preventDefault(); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) put(clamp((e.clientX - sx) / R(), -1, 1), clamp((sy - e.clientY) / R(), -1, 1), (sy - e.clientY) / R()); });
    const up = e => { if (e.pointerId !== id) return; id = null; if (side === 'L') touch.rud = 0; else touch.ail = 0; if (!has()) touch.ele = 0; touch.thrY = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  }
  for (const b of document.querySelectorAll('#tbtns button')) b.addEventListener('click', () => actions[b.dataset.act]?.());
}
export function drawTouch() {
  if (!touch.used) return; const s = G.sticks, m2 = profile.settings.mode === 2, t = s.thr * 2 - 1;
  const put = (el, x, y) => { el.firstElementChild.style.transform = `translate(${x * 90}%,${-y * 90}%)`; };
  put($('stickL'), s.rud, m2 ? t : -s.ele); put($('stickR'), s.ail, m2 ? -s.ele : t);
}

// ---------- assigning a transmitter's axes ----------
const ASK = [['thr', 1, 'Push the throttle all the way up'], ['rud', 1, 'Push the rudder stick all the way right'], ['ele', 1, 'Pull the elevator stick all the way back, towards you'], ['ail', 1, 'Push the aileron stick all the way right']];
export function startWizard(say) { const p = pad(); if (!p) { say('No controller found. Plug it in and move a stick first.'); return; } wizard = { say, i: 0, map: {}, rest: null, wait: 0.7, id: p.id, hold: 0 }; say('Put the throttle at the bottom, let go of the other sticks'); }
export function stopWizard() { wizard = null; }
function runWizard(p, dt) {
  const w = wizard; if (p.id !== w.id) return;
  if ((w.wait -= dt) > 0) return;
  if (!w.rest) { if (w.i === 0 && !w.ready) { w.ready = true; w.wait = 1.8; return; } w.rest = [...p.axes]; w.say(`${w.i + 1} of 4: ${ASK[w.i][2]}`); return; }
  let best = -1, d = 0; p.axes.forEach((v, i) => { const x = v - w.rest[i]; if (Math.abs(x) > Math.abs(d) && !Object.values(w.map).some(m => m[0] === i)) { d = x; best = i; } });
  if (Math.abs(d) < 0.55) { w.hold = 0; return; }
  if ((w.hold += dt) < 0.25) return;
  w.map[ASK[w.i][0]] = [best, Math.sign(d)]; w.i++; w.rest = null; w.hold = 0; w.wait = 1.1;
  if (w.i === 4) { profile.pads[w.id] = w.map; save(); w.say('Done. Your sticks are set up.'); wizard = null; } else w.say('Good. Let go of the stick');
}
export function clearPad() { const p = pad(); if (p) { delete profile.pads[p.id]; save(); } }

const approach = (v, t, up, back, dt) => v + clamp(t - v, -(Math.abs(t) > Math.abs(v) && t * v >= 0 ? up : back) * dt, (Math.abs(t) > Math.abs(v) && t * v >= 0 ? up : back) * dt);
export function readInput(dt) {
  const p = pad(); status.pad = p ? p.id : null; status.custom = !!(p && profile.pads[p.id]);
  if (wizard && p) { runWizard(p, dt); }
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  const levels = !!G.craft?.beginner && !!(G.craft.heli || G.model.assist), key = {
    ail: moveKey(kb.ail, k('ArrowRight') - k('ArrowLeft'), dt, levels),
    ele: moveKey(kb.ele, (k('ArrowDown') - k('ArrowUp')) * (profile.settings.upIsUp ? -1 : 1), dt, levels),
    rud: moveKey(kb.rud, k('KeyD') - k('KeyA'), dt, levels),
  };
  const push = k('KeyW') - k('KeyS'); kb.thr = approach(kb.thr, push, 4, 8, dt);
  const ax = { ail: 0, ele: 0, rud: 0 }; let absolute = null, rate = 0, centred = 0;
  if (p && !wizard) {
    const m = padMap(p), dz = p.mapping === 'standard' ? 0.08 : 0.015, get = c => { const v = (p.axes[m[c][0]] || 0) * m[c][1]; return Math.abs(v) < dz ? 0 : clamp((v - Math.sign(v) * dz) / (1 - dz), -1, 1); };
    const e = profile.settings.expo; for (const c of ['ail', 'ele', 'rud']) { const v = get(c); ax[c] = v * (1 - e) + v ** 3 * e; }
    const t = get('thr'); centred = t; if (p.mapping === 'standard') rate = t; else absolute = clamp((t + 1) / 2, 0, 1);
    const B = p.mapping === 'standard' ? { 0: 'camera', 1: 'motor', 2: 'beginner', 3: 'flaps', 8: 'reset', 9: 'pause' } : {};
    p.buttons.forEach((b, i) => { if (b.pressed && !padBtn[i] && B[i]) actions[B[i]]?.(); padBtn[i] = b.pressed; });
  }
  const s = G.sticks; for (const c of ['ail', 'ele', 'rud']) s[c] = clamp(key[c] + ax[c] + touch[c], -1, 1);
  status.locked = false;
  if (springThrottle()) {
    // nobody has touched a non-centring transmitter's throttle yet: treat it as centred
    if (absolute !== null && !armed) { if (absolute < 0.4) armed = true; else { status.locked = true; centred = 0; } }
    s.thr = clamp(0.5 + (kb.thr + centred + touch.thrY) / 2, 0, 1);
  }
  else {
    if (absolute !== null && !push) { if (!armed && absolute < 0.08) armed = true; if (armed) thr = absolute; else status.locked = true; }
    else { if (touch.used && touch.thr !== null && !push) thr = touch.thr; thr = clamp(thr + (push + rate) * 0.75 * dt, 0, 1); if (touch.used) touch.thr = thr; }
    s.thr = thr;
  }
  s.flap = flap;
}
