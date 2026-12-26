// Wind: a steady part that is weaker near the ground, plus gusts and turbulence. No Three.js in here.
export const WINDS = [
  { id: 'calm', name: 'Calm', speed: 0, gust: 0 },
  { id: 'breeze', name: 'Breeze', speed: 2.5, gust: 0.25 },
  { id: 'fresh', name: 'Fresh', speed: 5, gust: 0.35 },
  { id: 'gusty', name: 'Gusty', speed: 6.5, gust: 0.8 },
];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const normal = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.2832 * rng());

export class Wind {
  // from: the direction it blows from, in degrees. 0 is behind the runway as the pilot sees it, 90 is from the right.
  constructor(speed = 0, from = 90, gust = 0, rng = Math.random) {
    this.rng = rng; this.slow = 0; this.g = [0, 0, 0]; this.roll = 0; this.thermals = []; this.lift = 0; this.ground = null; this.set(speed, from, gust);
  }
  set(speed, from, gust) {
    this.speed = speed; this.from = from; this.gust = gust;
    const a = from * Math.PI / 180;
    this.dir = [-Math.sin(a), 0, Math.cos(a)];
  }
  // Rising air: a handful of thermals in front of the pilot. strength 0..1, ground(x, z) lets wind rise over hills.
  setThermals(strength, ground = this.ground) {
    this.lift = strength; this.ground = ground;
    if (!strength) this.thermals = []; else while (this.thermals.length < 4) this.thermals.push(this.#bubble(this.thermals.length));
  }
  #bubble(i, fresh = false) {
    const r = this.rng; // the first one is always easy to reach
    return { x: (r() - 0.5) * (i ? 420 : 150), z: i ? -50 - r() * 230 : -60 - r() * 70, r: 24 + r() * 12, s: 0.75 + r() * 0.5, age: fresh ? 0 : 25 + r() * 60, life: 170 + r() * 120 };
  }
  // vertical air speed at a point: strong in the middle of a thermal, gently sinking around it
  updraft(x, h, z) {
    let up = 0; const k = smooth(4, 40, h) * (1 - smooth(190, 270, h));
    if (k > 0) for (const t of this.thermals) {
      const d2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r); if (d2 > 30) continue;
      up += 4.4 * this.lift * t.s * smooth(0, 20, t.age) * (1 - smooth(t.life - 25, t.life, t.age)) * k * (1.22 * Math.exp(-d2) - 0.22 * Math.exp(-d2 / 5));
    }
    if (this.ground && this.speed && x * x + z * z > 40000) { // wind has to climb over the hills
      const g = this.ground, sx = (g(x + 8, z) - g(x - 8, z)) / 16, sz = (g(x, z + 8) - g(x, z - 8)) / 16;
      up += (this.dir[0] * sx + this.dir[2] * sz) * this.speed * Math.exp(-h / 55);
    }
    return up;
  }
  step(dt) {
    this.thermals.forEach((t, i) => { t.age += dt; t.x += this.dir[0] * this.speed * 0.25 * dt; t.z += this.dir[2] * this.speed * 0.25 * dt; if (t.age > t.life) this.thermals[i] = this.#bubble(i, true); });
    const s = this.speed * this.gust, n = (x, tau, sig) => x + (-x / tau) * dt + sig * Math.sqrt(2 * dt / tau) * normal(this.rng);
    this.slow = n(this.slow, 2.5, s * 0.5);                 // long gusts along the wind
    this.g[0] = n(this.g[0], 0.6, s * 0.22);                // short bumps in every direction
    this.g[1] = n(this.g[1], 0.5, s * 0.16);
    this.g[2] = n(this.g[2], 0.6, s * 0.22);
    this.roll = n(this.roll, 0.35, s * 0.12);               // uneven air across the wing, rad/s
  }
  // wind velocity at height h above the ground
  at(h) {
    const k = Math.pow(Math.min(Math.max(h, 0.15), 60) / 10, 0.18), m = Math.max(0, this.speed + this.slow) * k, up = Math.min(1, h / 6);
    return [this.dir[0] * m + this.g[0] * k - (this.deckSpeed || 0), this.g[1] * up, this.dir[2] * m + this.g[2] * k];
  }
}
