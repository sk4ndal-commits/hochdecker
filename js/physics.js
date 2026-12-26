// Flight physics for planes and the helicopter. Plain numbers and arrays, no Three.js, so Node can test it.
// Every wing panel, the tailplane and the fin work out their own airflow, so stalls, spins, damping,
// dihedral and adverse yaw come out of the geometry instead of being scripted.
import { deckForces, onDeck, SHIP_SPEED } from './deck.js';
import { floatPoints, floatHeight, waterForce } from './floats.js';
const RAD = Math.PI / 180, RHO = 1.225, GRAV = 9.81;
export const STEP = 1 / 240;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// rotate v by quaternion q (body to world), or back again with inv
export function rot(q, v, inv = false) {
  const s = inv ? -1 : 1, x = q[0] * s, y = q[1] * s, z = q[2] * s, w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Lift and drag coefficients at any angle, blending from a clean wing into a stalled flat plate.
export function coeffs(alpha, shift, s, induced = 1) {
  const a = alpha + s.inc, slope = 2 * Math.PI * s.ar / (s.ar + 2);
  const st = s.stall - 0.25 * Math.abs(shift), eff = a + s.zero * 0.4, sep = smooth(st, st + 7 * RAD, Math.abs(eff));
  const cl1 = slope * (a + s.zero + shift), cl2 = 1.9 * Math.sin(a) * Math.cos(a) + shift * 0.7;
  const cd1 = s.cd0 + cl1 * cl1 / (Math.PI * 0.8 * s.ar) * induced + Math.abs(shift) * 0.05, cd2 = 0.05 + 1.8 * Math.sin(a) ** 2;
  return [cl1 * (1 - sep) + cl2 * sep, cd1 * (1 - sep) + cd2 * sep, sep];
}

export class Craft {
  // ground(x, z) gives the terrain height
  constructor(spec, { ground = () => 0, wind = null, carrier = false, waterLevel = carrier ? -7 : null } = {}) {
    this.spec = spec; this.ground = ground; this.wind = wind;
    this.carrier = carrier; this.waterLevel = waterLevel;
    this.rocket = spec.type === 'rocket';
    this.heli = !!spec.rotor; // hovers: helicopter or quadcopter
    this.quad = spec.type === 'quad'; this.motor = spec.motor || { thrust: 0, pitchSpeed: 20, prop: 0.2, down: 0, torque: 0 };
    this.beginner = true;
    if (this.rocket) { this.reset(); return; }
    this.panels = []; this.points = [];
    if (!this.heli) this.#makePanels();
    this.#makePoints();
    this.reset();
    if (!this.heli) {
      this.trimmed = this.#trim(spec.cruise); // and the slowest speed the wing can still carry it
      let best = 0; for (let a = 0; a < 0.5; a += 0.01) { let k = 0; for (const p of this.panels) if (p.part === 'wing') k += coeffs(a, 0, p)[0] * p.area; best = Math.max(best, k); }
      this.slowest = Math.sqrt(2 * spec.mass * GRAV / (RHO * best));
    }
    this.reset();
  }

  #makePanels() {
    const { tail: t, fin: f } = this.spec, N = 3;
    for (const w of [this.spec.wing, this.spec.wing2]) if (w) {
      const G = w.dihedral * RAD, half = w.span / 2, ar = w.ar || w.span * w.span / (w.span * w.chord * (1 + w.taper) / 2); this.ar ??= ar;
      for (const side of [-1, 1]) for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N, c = w.chord * (1 - (1 - w.taper) * u), x = side * half * u, area = half / N * c;
        this.panels.push({ part: 'wing', side, r: [x, w.y + half * u * Math.sin(G), w.z], n: [-side * Math.sin(G), Math.cos(G), 0],
          area, ar, inc: 0, zero: w.camber * RAD, stall: (w.stall + (i === 2 ? 1 : 0)) * RAD, cd0: w.cd0, wash: i === 0 ? 0.3 : 0,
          ail: i === 0 ? 0 : i === 1 ? 0.5 : 1, flap: i === 2 ? 0 : 1 });
      }
    }
    this.panels.push({ part: 'tail', side: 0, r: [0, t.y, t.z], n: [0, 1, 0], area: t.area, ar: t.ar, inc: 0, zero: 0, stall: 15 * RAD, cd0: 0.012, wash: t.wash });
    this.panels.push({ part: 'fin', side: 0, r: [0, f.y, f.z], n: [1, 0, 0], area: f.area, ar: f.ar, inc: 0, zero: 0, stall: 18 * RAD, cd0: 0.012, wash: f.wash });
  }

  #makePoints() {
    const s = this.spec, k = s.mass * GRAV / s.wheels.length / 0.012, c = 0.9 * Math.sqrt(k * s.mass / s.wheels.length);
    for (const w of s.wheels) this.points.push({ r: w.slice(0, 3), wheel: !this.heli, steer: w[3], k, c, hit: this.heli ? 3 : 3.6 });
    if (s.floats) this.points.push(...floatPoints(s));
    const hard = (r, hit = 2.4) => this.points.push({ r, k: k * 1.5, c, hit, hard: true });
    hard(s.nose, 1.8); hard(s.end); hard([0, s.belly, 0], 3);
    if (this.quad) {
      const a = s.rotor.arm; for (const x of [-a, a]) for (const z of [-a, a]) hard([x, s.rotor.y + 0.02, z], 3.2);
    } else if (this.heli) {
      const { r, y } = s.rotor;
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { hard([x * r, y, z * r], 0.2); }
    } else {
      for (const w of [s.wing, s.wing2]) if (w) { const y = w.y + w.span / 2 * Math.sin(w.dihedral * RAD); hard([-w.span / 2, y, 0]); hard([w.span / 2, y, 0]); }
    }
  }

  // Put it on the ground at x, z facing `heading` (radians, 0 looks along -z, positive turns left).
  reset(x = 0, z = 0, heading = 0) {
    this.normalLoad = 0; this.waterImpact = null;
    this.hover = false; this.vector = 0; this.sweep = 0; this.chute = false;
    this.catapult = this.carrier && this.spec.motor && x < -50 ? 'ready' : null;
    this.approaching = this.wire = false;
    this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.ctl = { ail: 0, ele: 0, rud: 0, flap: 0 };
    this.thr = 0; this.rpm = 0; this.lift = 0; this.battery = 1; this.cut = false; this.running = false;
    this.crashed = false; this.onGround = true; this.afloat = false; this.stall = 0; this.thrust = 0; this.time = 0;
    this.vi = 0; this.omega = 0; this.coll = 0; this.hold = 0; this.air = 0; this.slip = 0; this.spot = null; this.push = [0, 0];
    if (this.rocket) {
      this.q = [0, 0, 0, 1]; this.stage = 0; this.burn = 0;
      this.p = [x, this.ground(x, z) + this.spec.length / 2, z];
      this.height = this.p[1] - this.ground(x, z);
      return;
    }
    for (const pt of this.points) pt.on = false;
    const w = this.spec.wheels, a = w[0], b = w[w.length - 1];
    const pitch = Math.atan2(b[1] - a[1], Math.abs(b[2] - a[2])) * Math.sign(b[2] - a[2]);
    this.q = mul([0, Math.sin(heading / 2), 0, Math.cos(heading / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)]);
    const low = Math.min(...w.map(r => rot(this.q, r)[1]));
    this.p = [x, this.ground(x, z) - low - 0.011, z];
    this.height = -low - 0.011;
    if (this.spec.floats && this.ground(x, z) === this.waterLevel) { // moored: floats in the water, wheels up
      this.q = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)]; this.afloat = true;
      this.height = floatHeight(this.spec); this.p[1] = this.waterLevel + this.height;
    }
    const L = this.carrier && this.spec.winch ? 114 : this.spec.winch?.length; // the winch stands down the runway, straight ahead
    this.tow = L ? { state: 'ready', p: [x - Math.sin(heading) * L, this.ground(x, z) + 0.2, z - Math.cos(heading) * L], pull: 0 } : null;
  }

  // Air-start in level flight, used by tests.
  launch(h, speed = this.spec.cruise, heading = 0) {
    this.reset(0, 0, heading);
    const a = this.trimmed ? this.trimmed.alpha : 0;
    this.q = mul([0, Math.sin(heading / 2), 0, Math.cos(heading / 2)], [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]);
    this.p = [0, h, 0]; this.height = h; this.v = [-Math.sin(heading) * speed, 0, -Math.cos(heading) * speed]; if (this.tow) this.tow.state = 'done';
    this.rpm = this.trimmed ? this.trimmed.rpm : 0; this.onGround = false;
    if (this.quad) { this.omega = this.spec.rotor.omega; this.running = true; this.coll = 1; }
    else if (this.heli) { this.omega = this.spec.rotor.omega; this.running = true; this.vi = Math.sqrt(this.spec.mass * GRAV / (2 * RHO * Math.PI * this.spec.rotor.r ** 2)); this.coll = this.spec.rotor.pitch[1]; }
  }

  // Forces and torques on a plane in body axes, without gravity or the ground.
  #planeAero(va, w, h, gustRoll = 0) {
    const s = this.spec, F = [0, 0, 0], M = [0, 0, 0], m = this.motor, th = s.throws, c = this.ctl;
    const add = (r, f) => { const t = cross(r, f); for (let i = 0; i < 3; i++) { F[i] += f[i]; M[i] += t[i]; } };
    // propeller: pulls less the faster it flies, and blows air over the tail
    const u0 = -va[2], T = m.thrust * this.rpm * (this.rpm - u0 / m.pitchSpeed), disc = Math.PI * m.prop * m.prop / 4;
    const slip = T > 0 && !m.jet ? Math.sqrt(Math.max(u0, 0) ** 2 + 2 * T / (RHO * disc)) - Math.max(u0, 0) : 0;
    const d = m.down * RAD; this.thrust = T;
    if (s.vectoring) F[2] -= T * Math.cos(this.vector * Math.PI / 2);
    else add(s.nose, [0, -T * Math.sin(d), -T * Math.cos(d)]);
    M[2] += T * m.prop * (m.torque ?? 0.07);
    if (m.yaw) M[1] += T * m.yaw * (1 - smooth(4, 11, u0)); // swirling propeller air pushes the tail while it is slow
    const g = 16 * Math.max(h + s.wing.y, 0.02) / s.wing.span, induced = g * g / (1 + g * g);
    let clSum = 0, sepSum = 0, nWing = 0;
    for (const p of this.panels) {
      const wr = cross([w[0], w[1], w[2] + (p.part === 'wing' ? gustRoll : 0)], p.r);
      let u = -(va[2] + wr[2]) + slip * p.wash; const vn = (va[0] + wr[0]) * p.n[0] + (va[1] + wr[1]) * p.n[1] + (va[2] + wr[2]) * p.n[2];
      const V2 = u * u + vn * vn; if (V2 < 1e-4) continue;
      const V = Math.sqrt(V2);
      let a = Math.atan2(-vn, u), shift = 0, extra = 0;
      if (p.part === 'wing') { shift = -p.side * (c.ail * th.ail * RAD * 0.5 + (this.ailTrim || 0)) * p.ail + c.flap * p.flap * th.flap * RAD * 0.42; extra = c.flap * p.flap * (th.brake ? 0.11 : 0.06); if (th.brake) shift -= c.flap * p.flap * 0.09; }
      else if (p.part === 'tail') { shift = (-c.ele * th.ele + c.flap * (th.mix || 0)) * RAD * 0.6; a -= clSum / (nWing || 1) * 1.6 / (Math.PI * this.ar) * induced; }
      else shift = -c.rud * th.rud * RAD * 0.6;
      const [cl, cd0, sep] = coeffs(a, shift, p, p.part === 'wing' ? induced : 1), cd = cd0 + extra, q = 0.5 * RHO * p.area * V * (p.part === 'wing' ? 1 - this.sweep * 0.22 : 1);
      if (p.part === 'wing') { clSum += cl; sepSum += sep; nWing++; }
      const fwd = q * (-vn * cl - u * cd), up = q * (u * cl - vn * cd);
      add(p.r, [p.n[0] * up, p.n[1] * up, -fwd]);
    }
    this.stall = this.air < 1.5 ? 0 : sepSum / (nWing || 1);
    for (let i = 0; i < 3; i++) F[i] -= 0.5 * RHO * s.drag[i] * va[i] * Math.abs(va[i]);
    return [F, M];
  }

  // Find the angle, tail setting and throttle that fly level hands-off at `V`, as you would when trimming a real model.
  #trim(V) {
    const tail = this.panels.find(p => p.part === 'tail'), x = [0.03, -0.02, 0.6];
    const glide = !this.spec.motor; if (glide) x[2] = 0.06; // no motor: the third unknown is the glide angle instead of the throttle
    const f = ([a, inc, k]) => {
      tail.inc = inc; this.rpm = glide ? 0 : k; const g = glide ? k : 0, p = a - g;
      const q = [Math.sin(p / 2), 0, 0, Math.cos(p / 2)], [F, M] = this.#planeAero(rot(q, [0, -V * Math.sin(g), -V * Math.cos(g)], true), [0, 0, 0], 100), W = rot(q, F);
      return [W[1] - this.spec.mass * GRAV, W[2], M[0] * 10];
    };
    for (let k = 0; k < 25; k++) {
      const r = f(x), J = [0, 1, 2].map(j => { const y = x.slice(); y[j] += 1e-5; const e = f(y); return e.map((v, i) => (v - r[i]) / 1e-5); });
      const det = (a, b, c) => { const n = cross(b, c); return a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; }, D = det(...J), b = r.map(v => -v);
      const dx = [det(b, J[1], J[2]) / D, det(J[0], b, J[2]) / D, det(J[0], J[1], b) / D];
      for (let i = 0; i < 3; i++) x[i] += clamp(dx[i], -0.1, 0.1);
    }
    f(x);
    const error = Math.hypot(...f(x));
    // a touch of aileron cancels the motor's torque at cruise
    const roll = t => { this.ailTrim = t; return this.#planeAero(rot([Math.sin(x[0] / 2), 0, 0, Math.cos(x[0] / 2)], [0, 0, -V], true), [0, 0, 0], 100)[1][2]; };
    const r0 = roll(0), r1 = roll(0.01); this.ailTrim = -r0 / (r1 - r0) * 0.01;
    return glide ? { alpha: x[0], pitch: x[0] - x[2], glide: x[2], tail: x[1], rpm: 0, thr: 0, error } : { alpha: x[0], pitch: x[0], tail: x[1], rpm: x[2], thr: x[2] ** (1 / 0.7), error };
  }

  // Beginner mode when hovering: the stick sets a tilt. Centred, it brakes; the quadcopter then also holds its spot.
  #levelRates(inp, lim, dt) {
    const fy = -rot(this.q, [0, 0, 1])[1], ry = rot(this.q, [1, 0, 0])[1], f = rot(this.q, [0, 0, -1]), l = Math.hypot(f[0], f[2]) || 1, fx = f[0] / l, fz = f[2] / l;
    const ahead = (x, z) => x * fx + z * fz, right = (x, z) => z * fx - x * fz;
    let vf = ahead(this.v[0], this.v[2]) * 0.07, vr = right(this.v[0], this.v[2]) * 0.07, most = 0.3;
    if (this.quad) {
      const free = Math.max(Math.abs(inp.ele), Math.abs(inp.ail)) < 0.05 && !this.onGround;
      if (!free || (!this.spot && Math.hypot(this.v[0], this.v[2]) > 1.5)) { this.spot = null; if (this.onGround) this.push = [0, 0]; }
      else {
        this.spot ??= [this.p[0], this.p[2]]; const ex = this.p[0] - this.spot[0], ez = this.p[2] - this.spot[1];
        this.push = this.push.map((p, i) => clamp(p + [ex, ez][i] * 0.05 * dt, -0.35, 0.35));
        vf = ahead(this.v[0] * 0.17 + ex * 0.12 + this.push[0], this.v[2] * 0.17 + ez * 0.12 + this.push[1]); vr = right(this.v[0] * 0.17 + ex * 0.12 + this.push[0], this.v[2] * 0.17 + ez * 0.12 + this.push[1]); most = 0.5;
      }
      if (free && !this.spot) { vf *= 2; vr *= 2; }
    }
    const brake = (v, stick) => this.onGround ? 0 : clamp(v, -most, most) * (1 - smooth(0.05, 0.3, Math.abs(stick)));
    return [clamp((inp.ele * lim + brake(vf, inp.ele) - Math.asin(clamp(fy, -1, 1))) * 5, -3, 3), clamp((inp.ail * lim - brake(vr, inp.ail) - Math.asin(clamp(-ry, -1, 1))) * 5, -3, 3)];
  }

  // Quadcopter: thrust along its own up axis and a fast rate controller, which is what a real flight controller does.
  #quadAero(va, w, h, inp, dt) {
    const s = this.spec, R = s.rotor, F = [0, 0, 0], M = [0, 0, 0], W = s.mass * GRAV, level = this.beginner;
    if (!this.running && inp.thr > (level ? 0.55 : 0.04) && !this.cut) this.running = true;
    if (this.cut || this.battery <= 0) this.running = false;
    this.omega += ((this.running ? R.omega : 0) - this.omega) * Math.min(1, dt / 0.25); const full = this.omega / R.omega;
    let want = this.running ? Math.max(0.04, inp.thr * inp.thr * R.lift) : 0; // in multiples of its weight
    if (level && this.running) {
      const x = inp.thr * 2 - 1, y = Math.abs(x) < 0.08 ? 0 : x, vt = y > 0 ? y * 5 : Math.max(y * 3.5, -0.35 - h * 0.7), e = vt - this.v[1];
      if (full > 0.9 && !(this.onGround && vt <= 0)) this.hold = clamp(this.hold + e * 0.5 * dt, -0.4, 0.4); else this.hold = 0;
      want = this.onGround && vt <= 0 ? 0.15 : clamp((1 + this.hold + e * 0.6) / Math.max(this.up()[1], 0.6), 0.1, R.lift * 0.8);
    }
    this.coll += (want - this.coll) * Math.min(1, dt / 0.045);
    const ground = 1 + 0.12 * Math.exp(-h / 0.25), T = this.coll * W * full * full * ground * clamp(1 - va[1] * 0.018, 0.5, 1.3); this.thrust = T; F[1] += T; this.power = this.coll ** 1.5 / R.lift ** 1.5 * 1.7;
    const rt = R.rate.map(r => r * RAD); let tp = inp.ele * rt[0], tr = inp.ail * rt[2]; if (level) { [tp, tr] = this.#levelRates(inp, 30 * RAD, dt); tp *= 1.5; tr *= 1.5; }
    const g = this.onGround ? 0.2 : 1, a = full * full;
    M[0] += s.inertia[0] * clamp((tp - w[0]) * 24, -170, 170) * a * g; M[2] += s.inertia[2] * clamp((-tr - w[2]) * 24, -170, 170) * a * g; M[1] += s.inertia[1] * clamp((-inp.rud * rt[1] * (level ? 0.5 : 1) - w[1]) * 12, -60, 60) * a;
    for (let i = 0; i < 3; i++) { F[i] -= 0.5 * RHO * s.drag[i] * va[i] * Math.abs(va[i]) + (i === 1 ? 0 : 0.06 * a * va[i]); M[i] -= w[i] * s.inertia[i] * 0.4; }
    return [F, M];
  }

  // Winch launch: the cable pulls towards the winch, keeps a steady airspeed and drops off when the glider is nearly above it.
  #winch(W, M, h) {
    const t = this.tow, d = t.p.map((x, i) => x - this.p[i]), L = Math.hypot(...d); t.pull = 0;
    if (t.state === 'ready' && this.thr > 0.25 && !this.cut) t.state = 'pull';
    if (t.state !== 'pull') return;
    if (d[1] / L < -0.93 || L < 18 || this.cut || this.thr < 0.1 || rot(this.q, d, true)[2] > 0) { t.state = 'done'; return; }
    const want = 11.5 + 3.5 * this.thr, T = this.spec.mass * GRAV * clamp(1 + (want - this.air) * 0.45, 0, 2.1); t.pull = T;
    const F = d.map(x => x / L * T); for (let i = 0; i < 3; i++) W[i] += F[i];
    const m = cross(this.spec.winch.hook, rot(this.q, F, true)); for (let i = 0; i < 3; i++) M[i] += m[i];
  }

  // Helicopter: main rotor thrust from blade pitch and inflow, with a flybarless controller steering it.
  #heliAero(va, w, h, inp, dt) {
    const s = this.spec, R = s.rotor, F = [0, 0, 0], M = [0, 0, 0], area = Math.PI * R.r * R.r;
    if (!this.running && inp.thr > 0.55 && !this.cut) this.running = true;
    if (this.cut || this.battery <= 0) this.running = false;
    const full = this.omega / R.omega, vy = this.v[1], [p0, p1, p2] = R.pitch;
    // collective
    let want = inp.thr < 0.5 ? p0 + (p1 - p0) * inp.thr * 2 : p1 + (p2 - p1) * (inp.thr * 2 - 1);
    if (this.beginner && this.running) {
      const x = inp.thr * 2 - 1, y = Math.abs(x) < 0.08 ? 0 : x;
      const vt = y > 0 ? y * 4 : Math.max(y * 3, -0.35 - h * 0.7);
      if (full > 0.92 && !(this.onGround && vt <= 0)) this.hold = clamp(this.hold + (vt - vy) * 1.4 * dt, -3, 3); else this.hold *= 1 - 3 * dt;
      want = this.onGround && vt <= 0 ? -1 : clamp(p1 + this.hold + (vt - vy) * 1.3, p0, p2);
    }
    this.coll += (want - this.coll) * Math.min(1, dt / 0.05);
    const tip = Math.max(this.omega * R.r, 1), vc = va[1], vh2 = va[0] ** 2 + va[2] ** 2, mu2 = vh2 / (tip * tip);
    const ge = 1 - Math.min(0.35, (R.r / (4 * Math.max(h + R.y, 0.2))) ** 2 * 2.2);
    const T = 0.5 * RHO * 5.7 * R.solidity * area * tip * tip * (this.coll * RAD / 3 * (1 + 1.5 * Math.min(mu2, 0.2)) - (this.vi * ge + vc) / tip / 2);
    this.vi += (T / (2 * RHO * area * Math.sqrt(vh2 + (this.vi + vc) ** 2 + 1)) - this.vi) * Math.min(1, dt / 0.04);
    this.thrust = T; F[1] += T;
    // rotor speed: governor, soft start, and the air can drive it when the motor is off
    const om = Math.max(this.omega, 5), prof = RHO * area * tip ** 3 * R.solidity * 0.015 / 8, power = T * (this.vi * ge + vc) + prof;
    let motor = 0;
    if (this.running) {
      const ramp = Math.min(R.omega, this.omega + 90 * 0.2);
      motor = clamp((ramp - this.omega) * 0.35 + power / om, 0, Math.min(R.power / om, this.omega < R.omega * 0.9 ? R.inertia * 70 + power / om : 1e9));
    }
    this.omega = clamp(this.omega + (motor - power / om - 0.004) / R.inertia * dt, 0, R.omega * 1.15);
    this.power = motor * om / R.power;
    // attitude
    const auth = clamp(full * full, 0, 1), rt = R.rate.map(r => r * RAD), level = this.beginner, lim = 28 * RAD;
    let tp = inp.ele * rt[0], tr = inp.ail * rt[2];
    if (level) [tp, tr] = this.#levelRates(inp, lim, dt);
    const grip = this.onGround ? 0.25 : 1;
    M[0] += s.inertia[0] * clamp((tp - w[0]) * 16, -90, 90) * auth * grip;
    M[2] += s.inertia[2] * clamp((-tr - w[2]) * 16, -120, 120) * auth * grip;
    M[1] += s.inertia[1] * clamp((-inp.rud * rt[1] * (level ? 0.6 : 1) - w[1]) * 14, -70, 70) * auth;
    // body drag, and a small fin that keeps the tail behind it
    for (let i = 0; i < 3; i++) F[i] -= 0.5 * RHO * s.drag[i] * va[i] * Math.abs(va[i]);
    M[1] -= 0.5 * RHO * 0.004 * 0.6 * va[0] * Math.hypot(...va);
    for (let i = 0; i < 3; i++) M[i] -= w[i] * s.inertia[i] * 0.4;
    return [F, M];
  }

  // Beginner mode for planes: the stick sets an angle, not a turning speed. Full stick is a 45 degree bank, and
  // letting go flies level. Pitch follows the throttle a little and drops the nose before the wing can stall.
  #stabilise(cmd, h) {
    const bank = Math.atan2(-rot(this.q, [1, 0, 0])[1], this.up()[1]), pitch = Math.asin(clamp(this.forward()[1], -1, 1)), t = this.trimmed, V = this.spec.cruise, thr = this.spec.motor ? this.thr : 0, [most, least] = this.spec.pitchRange || [24, 34];
    const low = (1 - smooth(0.5, 2, h)) * (1 - smooth(0.05, 0.4, Math.abs(cmd.ele))) * (1 - smooth(0.2, 0.5, thr)); // landing: level out by itself
    let want = t.pitch + (this.spec.motor ? clamp((thr - t.thr) * 14, -6, 7) * RAD : 0) + cmd.ele * (cmd.ele > 0 ? most : least) * RAD;
    want -= clamp((V * 0.78 - this.air) / V * 2.2, 0, 0.4) * smooth(1, 4, h);
    want += (4 * RAD - want) * low;
    if (this.tow?.state === 'pull') want = lerp(4, 36, smooth(1, 9, h) * smooth(8.5, 11.5, this.air)) * RAD + cmd.ele * 8 * RAD; // climb on the cable
    if (this.spec.coordinate) cmd.rud += clamp(this.slip * 1.6, -0.6, 0.6); // rudder keeps the turn clean
    const turn = clamp(1 / Math.max(Math.cos(bank), 0.5) - 1, 0, 1) * 0.9;
    cmd.ail = clamp((cmd.ail * (1 - 0.25 * Math.max(0, cmd.ele)) * 45 * RAD - bank) * 1.5 + this.w[2] * 0.25, -0.9, 0.9);
    cmd.ele = clamp((want - pitch) * 2.6 - this.w[0] * 0.3 + turn, -0.9, 0.9);
  }

  // Blend reaction control and vectored lift into wing-borne flight as the nozzles turn.
  #vectorThrust(F, M, dt, h) {
    const s = this.spec, k = Math.sin(this.vector * Math.PI / 2);
    const [pitch, roll] = this.#levelRates(this.ctl, 20 * RAD, dt);
    const rates = [pitch, -this.ctl.rud * 1.8, -roll];
    for (let i = 0; i < 3; i++) M[i] = lerp(M[i], (rates[i] - this.w[i]) * s.inertia[i] * 14, k * Math.min(1, this.rpm * 2));
    const climb = Math.max(-0.4 - h * 0.65, (this.thr - 0.5) * 9);
    const target = s.mass * (GRAV + 3 * (climb - this.v[1])) / Math.max(0.6, this.up()[1]);
    const available = s.motor.thrust * this.rpm ** 2;
    F[1] += k * clamp(target - F[1], 0, available);
  }

  #rocketStep(dt, wind) {
    const { stages } = this.spec;
    if (this.onGround && (this.thr < 0.8 || this.cut)) return;
    this.onGround = false;
    if (this.cut) this.stage = stages.length;
    let motor = stages[this.stage];
    if (motor && (this.burn += dt) >= motor.duration) {
      this.burn -= motor.duration;
      motor = stages[++this.stage];
    }
    this.running = !!motor; this.rpm = motor ? 1 : 0;
    this.thrust = motor?.thrust || 0;
    this.battery = motor ? (stages.length - this.stage - this.burn / motor.duration) / stages.length : 0;
    // The flight controller limits tilt, with a neutral stick commanding vertical thrust.
    const tilt = motor ? 0.32 : 0;
    this.w[0] += (this.ctl.ele * tilt - this.w[0]) * dt * 3;
    this.w[2] += ((this.ctl.ail + this.ctl.rud) * -tilt - this.w[2]) * dt * 3;
    const a = Math.hypot(...this.w), k = a ? Math.sin(a / 2) / a : 0;
    this.q = [...this.w.map(v => v * k), Math.cos(a / 2)];
    const axis = this.up(), mass = (motor || stages.at(-1)).mass;
    for (let i = 0; i < 3; i++) {
      const v = this.v[i] - wind[i];
      this.v[i] += ((axis[i] * this.thrust - 0.012 * v * Math.abs(v)) / mass - (i === 1 ? GRAV : 0)) * dt;
      this.p[i] += this.v[i] * dt;
    }
    if (this.v[1] < 0 && this.height + (motor || stages.at(-1)).base <= 0) {
      const [x, , z] = this.p;
      if (this.ground(x, z) === this.waterLevel) this.waterImpact = [x, this.waterLevel, z];
      this.crash();
    }
  }

  // Advance one fixed step. inp: thr 0..1, ail / ele / rud -1..1 (right, stick back, right), flap 0..1
  step(inp, dt = STEP) {
    if (this.crashed) return;
    const s = this.spec, h = this.p[1] - this.ground(this.p[0], this.p[2]);
    this.time += dt; this.height = h;
    const lag = Math.min(1, dt / 0.04); // servo speed
    const cmd = { ail: inp.ail || 0, ele: inp.ele || 0, rud: inp.rud || 0 };
    if (!this.hover && s.assist && this.beginner && (!this.onGround || this.tow?.state === 'pull')) this.#stabilise(cmd, h);
    for (const k of ['ail', 'ele', 'rud']) this.ctl[k] += (clamp(cmd[k], -1, 1) - this.ctl[k]) * lag;
    this.ctl.flap += clamp((inp.flap || 0) - this.ctl.flap, -dt * 0.8, dt * 0.8);
    this.thr = clamp(inp.thr || 0, 0, 1);
    const wind = this.wind ? this.wind.at(h) : [0, 0, 0]; let twist = 0;
    if (this.wind?.updraft) {
      const b = s.wing ? s.wing.span * 0.3 : 0, e = b ? rot(this.q, [b, 0, 0]) : null; // air rising more under one wing lifts that wing
      if (b) { const R = this.wind.updraft(this.p[0] + e[0], h, this.p[2] + e[2]), L = this.wind.updraft(this.p[0] - e[0], h, this.p[2] - e[2]); this.lift = (R + L) / 2; twist = (L - R) / (2 * b); }
      else this.lift = this.wind.updraft(this.p[0], h, this.p[2]);
      wind[1] += this.lift;
    }
    const va = rot(this.q, this.v.map((v, i) => v - wind[i]), true);
    this.air = Math.hypot(...va); this.slip = va[0] / Math.max(this.air, 3);
    if (this.rocket) return this.#rocketStep(dt, wind);
    if (s.variableSweep) this.sweep += clamp(smooth(22, 35, this.air) - this.sweep, -dt, dt);
    if (s.vectoring) {
      if (this.hover && this.onGround && Math.hypot(...this.v) < 0.5) this.vector = 1;
      else this.vector += clamp(Number(this.hover) - this.vector, -dt / 3, dt / 2);
    }
    let F, M, load;
    if (this.heli) {
      [F, M] = (this.quad ? this.#quadAero : this.#heliAero).call(this, va, this.w, h, { thr: this.thr, ail: this.ctl.ail, ele: this.ctl.ele, rud: this.ctl.rud }, dt);
      load = this.power * 2.2 + (this.running ? 0.25 : 0);
    } else {
      const top = this.battery < 0.05 ? this.battery / 0.05 : 1, target = this.cut || !s.motor ? 0 : lerp(this.thr ** 0.7, 1, this.vector) * top;
      this.rpm += (target - this.rpm) * Math.min(1, dt / (this.motor.lag || 0.14));
      [F, M] = this.#planeAero(va, this.w, h, this.wind ? this.wind.roll + twist : 0);
      this.normalLoad = F[1] / (s.mass * GRAV); // body-axis load in g before vectored lift or ground reaction
      if (this.vector) this.#vectorThrust(F, M, dt, h);
      load = s.motor ? this.rpm ** 2.5 * 1.8 : 0;
    }
    this.battery = Math.max(0, this.battery - load * dt / ((s.minutes || 9) * 60));

    const W = rot(this.q, F); W[1] -= s.mass * GRAV;
    if (this.tow) {
      this.#winch(W, M, h); // a helper holds the wing level until it has speed
      if (this.tow.state !== 'done' && this.onGround) M[2] -= (rot(this.q, [1, 0, 0])[1] * 14 + this.w[2] * 2.5) * (1 - smooth(5, 8, this.air));
    }
    const wasFlying = !this.onGround;
    this.#contacts(W, M, dt);
    if (this.carrier && !this.heli) deckForces(this, W, dt);
    if (s.orbiter && this.onGround && wasFlying && this.air > 4) this.chute = true;
    if (this.chute) {
      const speed = Math.hypot(this.v[0], this.v[2]);
      for (const i of [0, 2]) W[i] -= this.v[i] * (0.09 * speed + 1);
    }
    if (this.crashed) return;
    for (let i = 0; i < 3; i++) { this.v[i] += W[i] / s.mass * dt; this.p[i] += this.v[i] * dt; }
    const I = s.inertia, gy = cross(this.w, this.w.map((x, i) => x * I[i]));
    for (let i = 0; i < 3; i++) this.w[i] = clamp(this.w[i] + (M[i] - gy[i]) / I[i] * dt, -25, 25);
    const dq = mul(this.q, [this.w[0], this.w[1], this.w[2], 0]);
    for (let i = 0; i < 4; i++) this.q[i] += dq[i] * dt / 2;
    const n = Math.hypot(...this.q); this.q = this.q.map(x => x / n);
  }

  #contacts(W, M, dt) {
    const s = this.spec; this.onGround = this.afloat = false;
    for (const pt of this.points) {
      const r = rot(this.q, pt.r), x = this.p[0] + r[0], z = this.p[2] + r[2], ground = this.ground(x, z), depth = ground - (this.p[1] + r[1]);
      if (depth <= 0) { pt.on = false; continue; }
      const wet = ground === this.waterLevel;
      if (wet && s.floats && pt.wheel) { pt.on = false; continue; } // folded up into the floats
      // Only floats can land on water: a floatplane may dip a wing tip while drifting, but not at speed.
      // The vertical sides of the ship's hull cannot support a landing either.
      if (wet && !pt.float && !(s.floats && Math.hypot(...this.v) < 3.5)) { this.waterImpact = [x, ground, z]; this.crash(); return; }
      if (this.carrier && onDeck(x, z) && depth > 0.3) { this.crash(); return; }
      const vr = rot(this.q, cross(this.w, pt.r)), v = [this.v[0] + vr[0], this.v[1] + vr[1], this.v[2] + vr[2]], speed = Math.hypot(v[0], v[2]);
      if (!pt.on) {
        this.touch = Math.max(0, -v[1]);
        if (-v[1] > pt.hit || (pt.hard && speed > 9) || (this.heli && pt.hard && pt.hit < 1 && this.omega > 60)) { if (wet) this.waterImpact = [x, ground, z]; this.crash(); return; }
      }
      pt.on = true; if (!pt.hard) this.onGround = true;
      let N = clamp(pt.k * depth - pt.c * v[1], 0, s.mass * GRAV * 25);
      let fx, fz;
      if (wet) {
        const f = rot(this.q, [0, 0, -1]), l = Math.hypot(f[0], f[2]) || 1;
        this.afloat = true; if (this.carrier) v[0] += SHIP_SPEED; // the sea moves astern in the ship's frame
        [fx, N, fz] = waterForce(pt, depth, v, [f[0] / l, 0, f[2] / l], this.ctl.rud, s.mass);
      } else if (pt.wheel) {
        // rolls freely along its own direction, grips sideways
        let f = rot(this.q, [0, 0, -1]); const a = pt.steer ? pt.steer * -this.ctl.rud * 0.38 : 0, l = Math.hypot(f[0], f[2]) || 1;
        f = [f[0] / l, 0, f[2] / l]; f = [f[0] * Math.cos(a) + f[2] * Math.sin(a), 0, f[2] * Math.cos(a) - f[0] * Math.sin(a)];
        const along = v[0] * f[0] + v[2] * f[2], side = v[0] * -f[2] + v[2] * f[0];
        const Fa = -0.045 * N * clamp(along / 0.05, -1, 1), Fs = -0.75 * N * clamp(side / 0.35, -1, 1);
        fx = f[0] * Fa - f[2] * Fs; fz = f[2] * Fa + f[0] * Fs;
      } else {
        const k = -0.5 * N / Math.max(speed, 0.15); fx = v[0] * k; fz = v[2] * k;
      }
      W[0] += fx; W[1] += N; W[2] += fz;
      const t = cross(pt.r, rot(this.q, [fx, N, fz], true));
      for (let i = 0; i < 3; i++) M[i] += t[i];
    }
  }

  crash() { this.crashed = true; this.rpm = 0; this.impact = Math.hypot(...this.v); }
  up() { return rot(this.q, [0, 1, 0]); }
  forward() { return rot(this.q, [0, 0, -1]); }
}
