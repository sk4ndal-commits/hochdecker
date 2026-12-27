// Keeps the frame rate up: picks the render resolution and thins out distant terrain. No Three.js in here.
const STEPS = [1, 0.85, 0.72, 0.6, 0.5], LEAST = 0.7;
const SLOW = 1 / 50, SMOOTH = 1 / 57, SPAN = 0.6; // mean seconds per frame, and how long to average

// Feed it the time of every frame. It lowers the resolution while frames are slow and tries again later with a higher one.
export class AutoScale {
  // Low graphics may go down to half the resolution on any display.
  constructor(ratio, low = false) {
    this.ratios = (low ? STEPS : STEPS.slice(0, 4)).map(s => s * ratio).filter((r, i) => !i || low || r >= LEAST);
    this.reset();
  }
  get ratio() { return this.ratios[this.level]; }
  get share() { return this.ratio / this.ratios[0]; }
  reset() { this.level = 0; this.full = 0; this.off = false; this.wait = 8; this.trying = false; this.settle(); }
  // Start measuring afresh, skipping the first moments while shaders and textures load.
  settle(skip = 1) { this.skip = skip; this.sum = 0; this.n = 0; this.slow = 0; this.calm = 0; }
  // true when the resolution has changed
  frame(dt) {
    if (this.off || !(dt > 0) || dt > 1) return false; // the tab was hidden
    if (this.skip > 0) { this.skip -= dt; return false; }
    this.sum += dt; this.n++;
    if (this.sum < SPAN) return false;
    const time = this.sum, mean = time / this.n, was = this.level; this.sum = this.n = 0;
    if (mean > SLOW) {
      this.calm = 0;
      if (++this.slow < 2) return false; // a single hitch
      if (!this.level) this.full = mean;
      if (this.level < this.ratios.length - 1) {
        if (this.trying) this.wait = Math.min(this.wait * 2, 120);
        this.level++;
      } else if (mean > this.full * 0.92) { this.level = 0; this.off = true; } // fewer pixels do not help: a capped display or a slow processor
      this.trying = false;
    } else {
      this.slow = 0; this.calm = mean < SMOOTH ? this.calm + time : 0;
      if (this.calm > 2) this.trying = false; // the higher resolution holds
      if (this.level && this.calm >= this.wait) { this.level--; this.trying = true; this.calm = 0; }
    }
    if (this.level === was) return false;
    this.skip = 0.25; this.slow = 0; return true;
  }
}

// Averages the frame rate, so the number on screen stays readable.
export class FrameRate {
  constructor(span = 0.5) { this.span = span; this.time = this.n = 0; }
  // { fps, ms } once per span, otherwise null
  frame(dt) {
    if (!(dt > 0) || dt > 1) { this.time = this.n = 0; return null; } // the tab was hidden
    this.time += dt; this.n++;
    if (this.time < this.span) return null;
    const mean = this.time / this.n; this.time = this.n = 0;
    return { fps: Math.round(1 / mean), ms: Math.round(mean * 1000) };
  }
}

// Low graphics also turns off the second view and smooth edges. Both can be turned on again by hand,
// and high graphics brings back what was set before. true when something has changed
export function setGraphics(settings, low) {
  if (settings.low === low) return false;
  if (low) { settings.high = { inset: settings.inset, antialias: settings.antialias }; settings.inset = settings.antialias = false; }
  else { Object.assign(settings, settings.high); delete settings.high; }
  settings.low = low; return true;
}

// Triangles for a grid of n by n cells (n even): every cell between lo and hi in both directions, pairs of cells merged
// outside it. Where the two meet, the large cells also use the vertex in the middle of the shared edge, so no gaps open.
export function gridIndex(n, lo, hi) {
  const out = [], at = (x, y) => x + y * (n + 1), inside = v => v >= lo && v < hi;
  const quad = (x, y, s) => { const a = at(x, y), b = at(x, y + s), c = at(x + s, y + s), d = at(x + s, y); out.push(a, b, d, b, c, d); };
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
    if (inside(x) && inside(y)) { for (const j of [0, 1]) for (const i of [0, 1]) quad(x + i, y + j, 1); continue; }
    const a = at(x, y), b = at(x, y + 2), c = at(x + 2, y + 2), d = at(x + 2, y);
    const fan = (m, p, q, r, s) => out.push(m, p, q, m, q, r, m, r, s);
    if (x === hi && inside(y)) fan(at(x, y + 1), b, c, d, a);
    else if (y + 2 === lo && inside(x)) fan(at(x + 1, y + 2), c, d, a, b);
    else if (x + 2 === lo && inside(y)) fan(at(x + 2, y + 1), d, a, b, c);
    else if (y === hi && inside(x)) fan(at(x + 1, y), a, b, c, d);
    else quad(x, y, 2);
  }
  return out;
}
