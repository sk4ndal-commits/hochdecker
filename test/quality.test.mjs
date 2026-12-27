import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoScale, FrameRate, gridIndex, setGraphics } from '../js/quality.js';

// Runs the scaler for some seconds on a machine whose frame time depends on the resolution.
function run(scaler, seconds, cost) {
  const seen = [scaler.ratio];
  for (let t = 0; t < seconds;) { const dt = cost(scaler.ratio); t += dt; if (scaler.frame(dt)) seen.push(scaler.ratio); }
  return seen;
}

test('Resolution stays full while frames are fast', () => {
  assert.deepEqual(run(new AutoScale(2), 30, () => 1 / 60), [2]);
});

test('Resolution drops only as far as needed', () => {
  const s = new AutoScale(2);
  run(s, 7, r => Math.max(1 / 60, 0.0075 * r * r));
  assert.ok(Math.abs(s.ratio - 1.44) < 1e-9);
});

test('Resolution never falls below a readable size', () => {
  const s = new AutoScale(1);
  run(s, 6, r => 0.03 + 0.05 * r * r);
  assert.ok(s.ratio >= 0.7 && s.ratio < 1);
});

test('A capped display keeps the full resolution', () => {
  const s = new AutoScale(2);
  run(s, 30, () => 1 / 30);
  assert.equal(s.ratio, 2);
});

test('Resolution recovers once the load is gone', () => {
  const s = new AutoScale(2);
  run(s, 6, r => 0.012 * r * r);
  assert.ok(s.ratio < 2);
  run(s, 90, () => 1 / 60);
  assert.equal(s.ratio, 2);
});

test('Failed attempts to go higher become rarer', () => {
  const s = new AutoScale(2), changes = run(s, 200, r => Math.max(1 / 60, 0.0075 * r * r)).length;
  assert.ok(changes < 14, `${changes} changes`);
});

test('One long hitch does not lower the resolution', () => {
  const s = new AutoScale(2); let i = 0;
  assert.deepEqual(run(s, 20, () => ++i % 200 ? 1 / 60 : 0.1), [2]);
});

test('Bursts of fast frames between long stalls count as slow', () => {
  const s = new AutoScale(2); let i = 0;
  run(s, 6, () => ++i % 20 ? 1 / 55 : 0.4);
  assert.ok(s.ratio < 2);
});

test('Thinned terrain has no gaps, overlaps or flipped triangles', () => {
  const n = 20, lo = 6, hi = 14, index = gridIndex(n, lo, hi), edges = new Set();
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const t = index.slice(i, i + 3), [a, b, c] = t.map(v => [v % (n + 1), Math.floor(v / (n + 1))]);
    const s = (c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1]);
    assert.ok(s > 0); area += s / 2;
    for (let k = 0; k < 3; k++) { const e = `${t[k]}-${t[(k + 1) % 3]}`; assert.ok(!edges.has(e)); edges.add(e); }
  }
  assert.equal(area, n * n);
  for (const e of edges) {
    const [a, b] = e.split('-').map(Number), x = [a % (n + 1), b % (n + 1)], y = [a, b].map(v => Math.floor(v / (n + 1)));
    const border = [0, n].some(v => (x[0] === v && x[1] === v) || (y[0] === v && y[1] === v));
    assert.equal(edges.has(`${b}-${a}`), !border, `edge ${e}`);
  }
  assert.ok(index.length / 3 < 2 * n * n * 0.6);
});

test('Low graphics may halve the resolution', () => {
  const slow = r => 0.03 + 0.05 * r * r, high = new AutoScale(1), low = new AutoScale(1, true);
  run(high, 12, slow); run(low, 12, slow);
  assert.equal(high.ratio, 0.72);
  assert.equal(low.ratio, 0.5);
  assert.equal(low.share, 0.5);
});

test('High graphics keeps its lowest resolution on sharp displays', () => {
  assert.deepEqual(new AutoScale(2).ratios, [2, 1.7, 1.44, 1.2]);
});

test('Frame rate is averaged and skips a hidden tab', () => {
  const rate = new FrameRate(), seen = [];
  for (let i = 0; i < 70; i++) { const r = rate.frame(1 / 60); if (r) seen.push(r); }
  assert.deepEqual(seen, [{ fps: 60, ms: 17 }, { fps: 60, ms: 17 }]);
  assert.equal(rate.frame(5), null);
  assert.equal(rate.n, 0);
});

test('Low graphics and back restores the earlier settings', () => {
  const s = { low: false, inset: true, antialias: false, vol: 70 };
  assert.equal(setGraphics(s, false), false);
  assert.equal(setGraphics(s, true), true);
  assert.deepEqual([s.low, s.inset, s.antialias], [true, false, false]);
  assert.equal(setGraphics(s, false), true);
  assert.deepEqual(s, { low: false, inset: true, antialias: false, vol: 70 });
});
