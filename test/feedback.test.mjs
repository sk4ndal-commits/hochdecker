import test from 'node:test';
import assert from 'node:assert/strict';
import { approachEnd, buffetLevel, landingReport, surfaceAt } from '../js/feedback.js';
import { Craft } from '../js/physics.js';
import { modelById } from '../js/models.js';

test('Guide extends the correct end of each runway on either approach', () => {
  const c = new Craft(modelById('trainer'));
  for (const [site, half] of [['field', 60], ['valley', 60], ['carrier', 68], ['kennedy', 100]]) {
    for (const side of [-1, 1]) {
      c.launch(18, 12, side * Math.PI / 2);
      c.p[0] = side * (half + 90);
      assert.equal(approachEnd(c, site), side * half);
      c.v[0] *= -1;
      assert.equal(approachEnd(c, site), 0);
    }
  }
});

test('Guide stays off during departure, hover, overflight and rollout', () => {
  const c = new Craft(modelById('harrier'));
  c.launch(20, 15, -Math.PI / 2); c.p[0] = -150;
  assert.equal(approachEnd(c, 'field'), -60);
  for (const change of [{ climb: 2 }, { hover: true }, { p: [-150, 100, 0] }, { p: [-20, 12, 0] },
    { v: [3, 0, 15] }, { onGround: true }, { crashed: true }]) {
    assert.equal(approachEnd({ ...c, ...change }, 'field'), 0);
  }
});

test('Buffet rises with wing flow separation and stops in hover or on the ground', () => {
  const c = new Craft(modelById('harrier'));
  c.launch(40); c.stall = 0;
  assert.equal(buffetLevel(c), 0);
  c.stall = 0.3;
  assert.ok(buffetLevel(c) > 0 && buffetLevel(c) < 1);
  c.stall = 1;
  assert.equal(buffetLevel(c), 1);
  c.hover = true; assert.equal(buffetLevel(c), 0);
  c.hover = false; c.onGround = true; assert.equal(buffetLevel(c), 0);
});

test('Wheel sounds and smoke use the surface under the model', () => {
  assert.equal(surfaceAt('field', 0, 0), 'grass');
  assert.equal(surfaceAt('valley', 0, 0), 'grass');
  assert.equal(surfaceAt('kennedy', 98, 7), 'concrete');
  assert.equal(surfaceAt('kennedy', 0, 9), 'grass');
  assert.equal(surfaceAt('kennedy', 101, 0), 'grass');
  assert.equal(surfaceAt('carrier', 67, 15), 'deck');
  assert.equal(surfaceAt('carrier', 69, 0), null);
});

test('Landing report uses km/h for ground speed and m/s for downward speed', () => {
  assert.deepEqual(landingReport(12.5, 0.36), { title: 'Smooth landing', stats: 'Touchdown 45 km/h · 0.36 m/s down' });
  assert.equal(landingReport(10, 0.5).title, 'Good landing');
  assert.equal(landingReport(10, 1.4).title, 'Firm landing');
});
