// Synthesised sound: motor or rotor, air over the airframe, wind and birds. Pitch shifts as the model flies past.
import { surfaceAt } from './feedback.js';
import { profile } from './save.js';
let rumble, rumbleF, rumbleG;
let ac = null, master, noiseBuf, motor, buzz, motorF, motorG, air, airF, airG, breeze, breezeG, chop, chopG, chopLfo, birdT = 3, varioT = 0;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.connect(ac.destination); applyVolume();
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q = 0.7) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(); return [s, fl, g]; };
    motorF = ac.createBiquadFilter(); motorF.type = 'lowpass'; motorG = ac.createGain(); motorG.gain.value = 0; motorF.connect(motorG); motorG.connect(master);
    motor = ac.createOscillator(); motor.type = 'sawtooth'; buzz = ac.createOscillator(); buzz.type = 'triangle';
    const bg = ac.createGain(); bg.gain.value = 0.5; motor.connect(motorF); buzz.connect(bg); bg.connect(motorF); motor.start(); buzz.start();
    [air, airF, airG] = loop('bandpass', 700); [breeze, , breezeG] = loop('lowpass', 380);
    [rumble, rumbleF, rumbleG] = loop('lowpass', 180);
    let cf; [chop, cf, chopG] = loop('lowpass', 520);
    // the rotor's beat: noise gated once per blade
    const am = ac.createGain(); am.gain.value = 0.5; cf.disconnect(); cf.connect(am); am.connect(chopG);
    chopLfo = ac.createOscillator(); chopLfo.type = 'sine'; const depth = ac.createGain(); depth.gain.value = 0.5; chopLfo.connect(depth); depth.connect(am.gain); chopLfo.start();
  } catch (e) { ac = null; }
}
export function applyVolume() { if (ac) master.gain.value = profile.settings.vol / 100 * 0.8; }

function tone(f, f2, type, dur, vol, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function burst(dur, vol, f, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; fl.type = 'lowpass';
  fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(80, f * 0.15), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
export const sfx = {
  crash: d => { const k = 1 / (1 + d / 25); burst(0.5, 0.9 * k, 2400); burst(0.25, 0.7 * k, 5000, 0.05); tone(170, 50, 'square', 0.2, 0.25 * k); },
  touch: v => burst(0.13, Math.min(0.3, 0.08 + v * 0.1), 500),
  beep: () => { tone(1250, 1250, 'sine', 0.12, 0.12); tone(1250, 1250, 'sine', 0.12, 0.12, 0.2); },
  gear: (up, distance) => {
    const k = 1 / (1 + distance / 22);
    burst(0.09, 0.28 * k, 1600);
    tone(up ? 320 : 540, up ? 630 : 280, 'triangle', 1.05, 0.065 * k);
  },
  lock: distance => {
    const k = 1 / (1 + distance / 22);
    burst(0.14, 0.44 * k, 950);
    tone(135, 62, 'sine', 0.13, 0.14 * k);
  },
  click: () => tone(620, 520, 'triangle', 0.06, 0.12),
};
const set = (p, v, t = 0.05) => p.setTargetAtTime(v, ac.currentTime, t);
// c: the craft, dist: metres from the camera, away: how fast it moves away, wind: m/s
export function updateAudio(dt, c, dist, away, wind, on, site, buffet) {
  if (!ac) return;
  const near = on ? 1 / (1 + dist / 14) : 0, dop = 343 / (343 + Math.max(-150, Math.min(150, away)));
  const r = c.heli ? c.omega / c.spec.rotor.omega : c.rpm, load = Math.min(1, Math.abs(c.thrust) / (c.spec.mass * 10)), jet = c.motor.jet, chopper = c.heli && !c.quad;
  // jet: a high whine over a broad roar; quadcopter: four small motors that scream with the throttle
  const f = (jet ? 380 + 1500 * r : c.quad ? 170 + 210 * Math.sqrt(Math.max(0, c.coll)) * r : c.heli ? 60 + 330 * r : (c.motor.deep ? 32 + 150 * r : 45 + 270 * r)) * dop;
  set(motor.frequency, f); set(buzz.frequency, f * (jet ? 1.5 : c.quad ? 1.03 : c.heli ? 3.02 : 2.01)); set(motorF.frequency, jet ? 2600 : 300 + 1900 * r * (0.5 + near * 0.5));
  set(motorG.gain, r > 0.02 ? near * r * (jet ? 0.025 : c.quad ? 0.13 : c.heli ? 0.07 : 0.2 + 0.12 * load) : 0);
  if (c.tow && !c.onGround && on && (varioT -= dt) < 0) { // vario: rising beeps while climbing, a low tone when sinking fast
    const v = c.climb || 0; if (v > 0.15) { const p = 520 + Math.min(v, 4) * 190; tone(p, p * 1.02, 'sine', 0.09, 0.07); varioT = 0.55 - Math.min(v, 4) * 0.1; } else if (v < -1.6) { tone(230, 215, 'sine', 0.3, 0.04); varioT = 0.6; } else varioT = 0.1;
  }
  updateRumble(c, site, near, buffet);
  set(airG.gain, near * Math.min(0.35, c.air * c.air * 0.0007)); set(airF.frequency, (400 + c.air * 45) * dop); set(air.playbackRate, dop);
  set(chopG.gain, chopper ? near * r * r * (0.5 + 0.5 * load) : jet ? near * (0.25 + 1.1 * r * r) : 0); set(chopLfo.frequency, jet ? 0.01 : c.spec.rotor?.beat ? 2 + c.spec.rotor.beat * r * dop : 6 + 26 * r * dop);
  set(breezeG.gain, on ? Math.min(0.14, 0.012 + wind * 0.012) : 0.012, 0.3); set(breeze.playbackRate, 0.7 + wind * 0.05, 0.5);
  if ((birdT -= dt) < 0) { birdT = 3 + Math.random() * 9; const b = 2600 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) tone(b * (1 + Math.random() * 0.2), b * (0.8 + Math.random() * 0.4), 'sine', 0.09, 0.018, i * 0.13); }
}

// Wheel noise and aerodynamic buffet never overlap, so they share a noise loop.
const rolling = {
  grass:    { hz: 490, gain: 0.21, resonance: 0.4 },
  concrete: { hz: 230, gain: 0.18, resonance: 1.5 },
  deck:     { hz: 340, gain: 0.22, resonance: 4 },
};
function updateRumble(c, site, near, buffet) {
  const surface = c.onGround && c.spec.type === 'plane' && surfaceAt(site, c.p[0], c.p[2]);
  const roll = rolling[surface];
  if (!near || (!roll && !buffet)) { set(rumbleG.gain, 0, 0.035); return; }
  if (roll) {
    const speed = Math.hypot(c.v[0], c.v[2]), k = Math.min(1, speed / 14);
    set(rumble.playbackRate, 0.55 + k);
    set(rumbleF.frequency, roll.hz * (0.65 + k * 0.6));
    set(rumbleF.Q, roll.resonance);
    set(rumbleG.gain, near * roll.gain * Math.sqrt(Math.max(0, k - 0.02)));
  } else {
    set(rumble.playbackRate, 0.7);
    set(rumbleF.frequency, 145);
    set(rumbleF.Q, 2);
    set(rumbleG.gain, near * buffet * (0.45 + 0.12 * Math.sin(c.time * 39)), 0.02);
  }
}
