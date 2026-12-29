// Flies every model in Node, without graphics: run `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Craft, STEP, rot } from '../js/physics.js';
import { MODELS, modelById } from '../js/models.js';
import { Wind } from '../js/wind.js';
import { deckHeight, SHIP_SPEED } from '../js/deck.js';
import { keyStick, moveKey } from '../js/keys.js';

const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function fly(c, secs, stick = {}) {
  for (let i = 0; i < secs / STEP && !c.crashed; i++) {
    c.wind?.step(STEP);
    c.step({ thr: 0, ail: 0, ele: 0, rud: 0, flap: 0, ...(typeof stick === 'function' ? stick(c) : stick) });
    assert.ok([...c.p, ...c.v, ...c.q, ...c.w].every(Number.isFinite), 'state stays finite');
  }
  return c;
}
const bank = c => Math.asin(-rot(c.q, [1, 0, 0])[1]) * 57.3, pitch = c => Math.asin(c.forward()[1]) * 57.3, speed = c => Math.hypot(...c.v);
const wings = MODELS.filter(m => m.type === 'plane'), planes = wings.filter(m => m.motor), ASSISTED = wings.filter(m => m.assist).map(m => m.id);

for (const m of planes) {
  test(`${m.name}: flies level hands-off at cruise`, () => {
    const c = new Craft(m); assert.ok(c.trimmed.error < 1e-6); assert.ok(c.trimmed.thr > 0.3 && c.trimmed.thr < 0.75);
    c.launch(50); fly(c, 10, { thr: c.trimmed.thr });
    assert.ok(Math.abs(c.p[1] - 50) < 2 && Math.abs(bank(c)) < 5 && Math.abs(speed(c) - m.cruise) < 1);
  });
  test(`${m.name}: glides with the motor off`, () => {
    const c = new Craft(m); c.launch(100); fly(c, 10); const lost = 100 - c.p[1], went = Math.hypot(c.p[0], c.p[2]);
    assert.ok(went / lost > 3 && went / lost < 14, `ratio ${went / lost}`);
  });
  test(`${m.name}: controls work the right way round`, () => {
    const go = s => { const c = new Craft(m); c.launch(80); return fly(c, 0.4, { thr: c.trimmed.thr, ...s }); };
    assert.ok(bank(go({ ail: 0.5 })) > 5); assert.ok(bank(go({ ail: -0.5 })) < -5);
    assert.ok(pitch(go({ ele: 0.5 })) > 8); assert.ok(pitch(go({ ele: -0.5 })) < 0);
    assert.ok(go({ rud: 0.8 }).forward()[0] > 0.05);
  });
  test(`${m.name}: holding full back stick with no power stalls or mushes, then recovers`, () => {
    const c = new Craft(m); c.launch(120); fly(c, 5, { ele: 1 }); fly(c, 8, { thr: 0.6 });
    assert.ok(!c.crashed && speed(c) > m.cruise * 0.6 && c.stall < 0.2);
  });
  test(`${m.name}: sits still, then takes off`, () => {
    const c = new Craft(m); fly(c, 3); assert.ok(c.onGround && speed(c) < 0.05);
    let left = 0; fly(c, m.motor.jet ? 9 : 5, c => { if (!left && c.height > 1) left = Math.hypot(c.p[0], c.p[2]); return { thr: 0.9, ele: c.air > m.cruise * 0.65 && pitch(c) < 12 ? (m.motor.jet ? 0.4 : 0.2) : 0 }; });
    assert.ok(!c.crashed && left > 1 && left < (m.start ? 70 : 45), `off the ground after ${left} m`);
  });
}
for (const m of wings) {
  test(`${m.name}: glides down, flares and rolls to a stop`, () => {
    const c = new Craft(m); c.launch(10); let touch = null;
    fly(c, 45, c => {
      if (touch === null && c.onGround) touch = c.touch;
      const want = c.height > 1.6 ? -7 : 4; // nose slightly down, then level out near the ground
      return { ele: c.onGround ? 0 : Math.max(-1, Math.min(1, (want - pitch(c)) * 0.09 - c.w[0] * 0.25)), ail: -bank(c) * 0.02 };
    });
    assert.ok(!c.crashed && touch !== null && touch < 2.2 && speed(c) < 0.5 && c.up()[1] > 0.9, `crashed ${c.crashed}, touch ${touch}, speed ${speed(c)}`);
  });
}
test('Assisted planes level their wings when the stick is released', () => {
  for (const id of ASSISTED) {
    const c = new Craft(modelById(id)); c.launch(80); fly(c, 0.6, { ail: 0.8, thr: 0.6 }); assert.ok(bank(c) > 8); fly(c, 4, { thr: 0.6 }); assert.ok(Math.abs(bank(c)) < 8, `${id} ${bank(c)}`);
  }
});
for (const id of ASSISTED) test(`${id}: beginner mode never rolls over, loops or stalls, whatever you hold`, () => {
  for (const ail of [-1, 0, 1]) for (const ele of [-1, 0, 1]) for (const thr of [0, 0.6, 1]) {
    const c = new Craft(modelById(id)); c.launch(200); let maxB = 0, maxP = 0, st = 0;
    fly(c, 12, c => { maxB = Math.max(maxB, Math.abs(bank(c))); maxP = Math.max(maxP, Math.abs(pitch(c))); st = Math.max(st, c.stall); return { ail, ele, thr }; });
    assert.ok(maxB < 62 && maxP < 42 && c.up()[1] > 0.3 && st < 0.4, `ail ${ail} ele ${ele} thr ${thr}: bank ${maxB} pitch ${maxP} stall ${st}`);
  }
});
for (const id of ['trainer', 'bush', 'storch']) test(`${id}: beginner turn keeps its height, and hands-off it lands itself`, () => {
  const c = new Craft(modelById(id)); c.launch(50); fly(c, 8, { ail: 0.7, thr: 0.7 }); assert.ok(Math.abs(c.p[1] - 50) < 8, `height ${c.p[1]}`);
  c.launch(12); fly(c, 30); assert.ok(!c.crashed && speed(c) < 0.5, `crashed ${c.crashed} at ${c.touch}`);
});
test('Bush plane: flaps slow it down without a wild pitch change', () => {
  const at = flap => { const c = new Craft(modelById('bush')); c.launch(80); let top = 0; fly(c, 8, c => { top = Math.max(top, Math.abs(pitch(c))); return { flap, thr: 0.4 }; }); return [speed(c), top]; };
  const [v0] = at(0), [v1, top] = at(1); assert.ok(v1 < v0 * 0.88 && top < 25, `${v0} ${v1} ${top}`);
});
test('Crosswind pushes a plane sideways and gusts shake it', () => {
  const c = new Craft(modelById('trainer'), { wind: new Wind(5, 90, 0, rng(1)) }); c.launch(50); fly(c, 6, { thr: c.trimmed.thr }); assert.ok(c.p[0] < -5);
  const g = new Craft(modelById('trainer'), { wind: new Wind(6, 0, 0.8, rng(2)) }); g.launch(50); let shake = 0; fly(g, 10, c => { shake = Math.max(shake, Math.abs(c.w[2])); return { thr: 0.6 }; }); assert.ok(shake > 0.1 && !g.crashed);
});
test('Wind is weaker near the ground', () => { const w = new Wind(6, 0, 0); assert.ok(Math.hypot(...w.at(0.3)) < Math.hypot(...w.at(20)) * 0.6); });
for (const id of ['trainer', 'bush', 'storch', 'mustang']) test(`${id}: pushing the stick in beginner mode brings it down, even at full power`, () => {
  const c = new Craft(modelById(id)); c.launch(60); fly(c, 5, { ele: -1, thr: 1 }); assert.ok(c.p[1] < 45, `height ${c.p[1]}`);
});
test('Hitting the ground hard is a crash', () => { const c = new Craft(modelById('trainer')); c.beginner = false; c.launch(15); fly(c, 6, { ele: -1, thr: 1 }); assert.ok(c.crashed); });

for (const id of ['heli', 'huey']) {
test(`${id}, beginner mode: climbs, holds height, stops and lands by itself`, () => {
  const c = new Craft(modelById(id)); fly(c, 9, { thr: 0.9 }); assert.ok(c.p[1] > 6);
  fly(c, 2, { thr: 0.5 }); const h = c.p[1]; fly(c, 6, { thr: 0.5 }); assert.ok(Math.abs(c.p[1] - h) < 0.3);
  fly(c, 3, { thr: 0.5, ele: -0.8 }); assert.ok(speed(c) > 4); assert.ok(c.p[2] < -5);
  fly(c, 6, { thr: 0.5 }); assert.ok(speed(c) < 1);
  fly(c, 20, { thr: 0 }); assert.ok(c.onGround && !c.crashed);
});
test(`${id}: copes with gusts in beginner mode`, () => {
  const c = new Craft(modelById(id), { wind: new Wind(5, 90, 0.5, rng(3)) }); fly(c, 7, { thr: 0.9 }); fly(c, 15, { thr: 0.5 }); assert.ok(!c.crashed && c.p[1] > 1 && c.up()[1] > 0.8);
});
}
test('Helicopter, manual mode: hovers near mid stick and can loop', () => {
  const c = new Craft(modelById('heli')); c.beginner = false; c.launch(40, 0); fly(c, 4, { thr: 0.5 }); assert.ok(Math.abs(c.p[1] - 40) < 4);
  let low = 1; fly(c, 2.2, c => { low = Math.min(low, c.up()[1]); return { thr: 0.5, ele: 1 }; }); assert.ok(low < -0.9);
});

// ---------- glider, winch and thermals ----------
const glider = modelById('glider');
test('Glider: glides far, and the airbrakes bring it down', () => {
  const sink = flap => { const c = new Craft(glider); c.launch(80); fly(c, 8, { flap }); assert.ok(Math.abs(bank(c)) < 5); return [Math.hypot(c.p[0], c.p[2]) / (80 - c.p[1]), 80 - c.p[1]]; };
  const [ratio, clean] = sink(0), [, braked] = sink(1); assert.ok(ratio > 13 && ratio < 25, `ratio ${ratio}`); assert.ok(braked > clean * 2.2, `${clean} ${braked}`);
});
for (const beginner of [true, false]) for (const w of [0, 5]) test(`Glider: winch launch, beginner ${beginner}, ${w} m/s headwind`, () => {
  const c = new Craft(glider, { wind: new Wind(w, 0, 0.3, rng(4)) }); c.beginner = beginner; fly(c, 1); assert.ok(Math.abs(bank(c)) < 3, 'a helper holds the wing level');
  let top = 0; fly(c, 25, c => { top = Math.max(top, c.p[1]); return { thr: c.tow.state === 'done' ? 0 : 1 }; });
  assert.ok(!c.crashed && c.tow.state === 'done' && top > (beginner ? 55 : 40) && top < 160, `crashed ${c.crashed}, ${c.tow.state}, top ${top}`);
});
test('Glider: circling in a thermal gains height, outside it loses height', () => {
  const go = inside => {
    const wind = new Wind(0, 0, 0, rng(5)); wind.setThermals(0.6); wind.thermals = inside ? [{ x: 17, z: -6, r: 28, s: 1, age: 40, life: 900 }] : [];
    const c = new Craft(glider, { wind }); c.launch(60); return fly(c, 40, { ail: 0.8 }).p[1];
  };
  const a = go(true), b = go(false); assert.ok(a > 75, `in the thermal ${a}`); assert.ok(b < 35, `outside ${b}`);
});
test('Wind rises over a slope', () => { const w = new Wind(6, 0, 0); w.setThermals(0, (x, z) => Math.max(0, z - 200) * 0.3); assert.ok(w.updraft(0, 10, 300) > 1); assert.equal(w.updraft(0, 10, 0), 0); });
test('Jet: engine answers slowly, and flaps do not upset it', () => {
  const j = new Craft(modelById('jet')), t = new Craft(modelById('trainer')); fly(j, 0.4, { thr: 1 }); fly(t, 0.4, { thr: 1 }); assert.ok(j.rpm < 0.6 && t.rpm > 0.9);
  j.launch(80); let top = 0; fly(j, 8, c => { top = Math.max(top, Math.abs(pitch(c))); return { thr: j.trimmed.thr, flap: 1 }; }); assert.ok(top < 25, `pitch ${top}`);
});
// ---------- quadcopter ----------
const quad = modelById('quad');
test('Quadcopter, beginner mode: holds its spot in gusty wind, flies off, stops and lands', () => {
  const c = new Craft(quad, { wind: new Wind(6, 90, 0.6, rng(6)) }); fly(c, 4, { thr: 0.9 }); fly(c, 6, { thr: 0.5 }); const p = c.p.slice(); let off = 0;
  fly(c, 15, c => { off = Math.max(off, Math.hypot(c.p[0] - p[0], c.p[1] - p[1], c.p[2] - p[2])); return { thr: 0.5 }; }); assert.ok(off < 1.5, `drifted ${off}`);
  fly(c, 3, { thr: 0.5, ele: -1 }); assert.ok(speed(c) > 6); fly(c, 5, { thr: 0.5 }); assert.ok(speed(c) < 1); fly(c, 20, { thr: 0 }); assert.ok(c.onGround && !c.crashed);
});
test('Quadcopter, acro mode: hovers, flips and recovers', () => {
  const c = new Craft(quad); c.beginner = false; const hover = 1 / Math.sqrt(quad.rotor.lift); c.launch(40, 0); fly(c, 3, { thr: hover }); assert.ok(Math.abs(c.p[1] - 40) < 2);
  let low = 1; fly(c, 0.75, c => { low = Math.min(low, c.up()[1]); return { thr: 0.6, ail: 1 }; }); assert.ok(low < -0.95); c.beginner = true; fly(c, 3, { thr: 0.5 }); assert.ok(!c.crashed && c.up()[1] > 0.95 && c.p[1] > 20);
});

// Hold a turn key on one model and follow the roll.
function press(id, hold, beginner = true) {
  const m = modelById(id), c = new Craft(m), k = keyStick(), rates = [], angle = []; let sum = 0; c.beginner = beginner; c.launch(60); const thr = c.heli ? 0.5 : c.trimmed.thr;
  fly(c, 0.5, { thr });
  for (let i = 0; i < 2 / STEP; i++) { const ail = moveKey(k, i * STEP < hold ? 1 : 0, STEP, beginner && !!(c.heli || m.assist)); c.step({ thr, ail, ele: 0, rud: 0, flap: 0 }); const r = -c.w[2] * 57.3; sum += r * STEP; rates.push(r); angle.push(sum); }
  return { at: t => angle[Math.round(t / STEP) - 1], jump: Math.max(...rates.map((r, i) => Math.abs(r - (rates[i - Math.round(0.1 / STEP)] ?? 0)))), most: Math.max(...angle) };
}
for (const id of ['trainer', 'bush', 'bipe', 'heli', 'quad', 'mustang', 'storch', 'f16', 'huey']) test(`${id}: a turn key answers at once and builds up smoothly`, () => {
  const r = press(id, 1.2); assert.ok(r.at(0.1) > 0.4, `after 0.1 s: ${r.at(0.1)}`); assert.ok(r.at(0.2) > 2, `after 0.2 s: ${r.at(0.2)}`); assert.ok(r.jump < (id === 'quad' ? 65 : 55), `jump ${r.jump}`); assert.ok(r.at(1.2) > 22);
});
for (const id of ['aero', 'jet']) test(`${id}: a short tap stays a small correction`, () => { const r = press(id, 0.1); assert.ok(r.most > 2 && r.most < 13, `${r.most}`); });
test('Key movement is the same at 30 and 144 frames a second', () => {
  const run = fps => { const k = keyStick(); let v; for (let i = 0; i < fps / 2; i++) v = moveKey(k, 1, 1 / fps, true); return v; }; assert.ok(Math.abs(run(30) - run(144)) < 1e-9);
});

test('Huey, manual mode: hovers near mid stick and answers more slowly than the small helicopter', () => {
  const c = new Craft(modelById('huey')); c.beginner = false; c.launch(40, 0); fly(c, 4, { thr: 0.5 }); assert.ok(Math.abs(c.p[1] - 40) < 4, `height ${c.p[1]}`);
  const tilt = id => { const h = new Craft(modelById(id)); h.beginner = false; h.launch(40, 0); fly(h, 0.6, { thr: 0.5, ail: 1 }); return Math.acos(h.up()[1]); }; assert.ok(tilt('huey') < tilt('heli') * 0.7);
});
test('Storch: flies slower than any other plane and lands in a few metres', () => {
  const s = new Craft(modelById('storch')); for (const m of planes) if (m.id !== 'storch') assert.ok(s.slowest < new Craft(m).slowest, m.id);
  const c = new Craft(modelById('storch'), { wind: new Wind(3, 0, 0, rng(7)) }); let left = 0; fly(c, 5, c => { if (!left && c.height > 0.8) left = Math.hypot(c.p[0], c.p[2]); return { thr: 1, flap: 0.5, ele: 0.25 }; }); assert.ok(!c.crashed && left > 0 && left < 9, `off after ${left} m`);
});
test('Mustang: pulls left on take-off, and a little right rudder holds it straight', () => {
  const run = rud => { const c = new Craft(modelById('mustang')); fly(c, 1.6, { thr: 1, rud }); return Math.atan2(-c.forward()[0], -c.forward()[2]) * 57.3; };
  const free = run(0), held = run(0.06); assert.ok(free > 3 && free < 40, `free ${free}`); assert.ok(Math.abs(held) < free, `held ${held}`);
});

test('Private aircraft: the Learjet is the quickest, the Gulfstream the calmest and the PC-12 lands shortest', () => {
  const roll = id => { const c = new Craft(modelById(id)); c.beginner = false; c.launch(80); fly(c, 0.5, { thr: c.trimmed.thr, ail: 1 }); return bank(c); };
  const land = id => { const c = new Craft(modelById(id)); c.launch(8, c.spec.cruise * 0.75); let at = null; fly(c, 25, c => { if (c.onGround) at ??= c.p[2]; return { flap: 1 }; }); assert.ok(!c.crashed && at !== null && speed(c) < 0.5, id); return at - c.p[2]; };
  assert.ok(roll('learjet') > roll('g650') * 1.5 && roll('pc12') > roll('g650'));
  assert.ok(land('pc12') < 45 && land('pc12') < land('g650') * 0.65 && land('pc12') < land('learjet') * 0.65);
});
test('Private aircraft take off from the carrier', () => {
  for (const id of ['learjet', 'g650', 'pc12']) {
    const wind = new Wind(); wind.deckSpeed = SHIP_SPEED; const c = new Craft(modelById(id), { ground: deckHeight, wind, carrier: true });
    c.reset(-54, 0, -Math.PI / 2); fly(c, 5, { thr: 1, ele: 0.3 }); assert.ok(!c.crashed && c.height > 3, `${id} ${c.height}`);
  }
});

test('Tomcat sweeps at speed and spreads the wings when slowing down', () => {
  const c = new Craft(modelById('tomcat'));
  c.launch(120, 39); fly(c, 1.5, { thr: 1 });
  assert.ok(c.sweep > 0.8);
  fly(c, 8); assert.ok(c.sweep < 0.05 && !c.crashed);
});

test('Harrier climbs vertically, holds height, then transitions to forward flight', () => {
  const c = new Craft(modelById('harrier')); c.hover = true;
  fly(c, 5, { thr: 1 }); fly(c, 2, { thr: 0.5 });
  const h = c.height;
  assert.ok(h > 10 && Math.hypot(c.p[0], c.p[2]) < 0.5);
  fly(c, 3, { thr: 0.5 }); assert.ok(Math.abs(c.height - h) < 0.1);
  c.hover = false; fly(c, 5, { thr: 1 });
  assert.ok(c.vector === 0 && !c.crashed && c.p[2] < -50 && c.air > c.spec.cruise);
});

test('Enterprise deploys the chute only on touchdown and stops on the runway', () => {
  const c = new Craft(modelById('enterprise'));
  c.launch(26, 18, -Math.PI / 2); c.p[0] = -118;
  fly(c, 5, { thr: 1 }); assert.ok(!c.chute && c.thrust === 0);
  fly(c, 10); assert.ok(c.chute && !c.crashed && Math.abs(c.p[0]) < 60 && speed(c) < 0.5);
  c.reset(); assert.ok(!c.chute);
});

test('Saturn V waits on the pad, stages twice, then coasts after burnout', () => {
  const c = new Craft(modelById('saturn')); fly(c, 4);
  assert.ok(c.onGround && c.height === c.spec.length / 2);
  fly(c, 2, { thr: 1 }); assert.ok(c.stage === 0 && c.v[1] > 10);
  fly(c, 2); assert.ok(c.stage === 1 && c.running && c.p[1] > 50);
  fly(c, 3); assert.ok(c.stage === 2 && c.running && c.thrust > 0);
  fly(c, 3); assert.ok(!c.running && c.thrust === 0 && c.v[1] > 0 && c.battery === 0);
  c.reset(); assert.ok(c.stage === 0 && c.onGround && c.battery === 1);
});

test('Carrier has relative wind, a catapult and a finite deck over water', () => {
  const wind = new Wind(); wind.deckSpeed = SHIP_SPEED;
  const c = new Craft(modelById('tomcat'), { ground: deckHeight, wind, carrier: true });
  c.reset(-54, 0, -Math.PI / 2); fly(c, 0.1);
  assert.ok(c.catapult === 'ready' && Math.abs(c.air - SHIP_SPEED) < 0.1);
  fly(c, 1, { thr: 1 }); assert.ok(c.catapult === 'pull' && c.v[0] > 12);
  fly(c, 3, { thr: 1, ele: 0.3 }); assert.ok(!c.crashed && c.height > 3 && !c.catapult);
  c.reset(70, 0); fly(c, 0.2); assert.ok(c.crashed);
});

test('Arresting wires catch a returning aircraft inside the landing lane', () => {
  for (const z of [0, 9]) {
    const c = new Craft(modelById('tomcat'), { ground: deckHeight, carrier: true });
    c.reset(-49, z, -Math.PI / 2); c.v[0] = 16; c.approaching = true;
    fly(c, 2);
    assert.ok(!c.crashed && (z === 0 ? speed(c) < 0.5 : speed(c) > 8));
  }
});

test('Normal load distinguishes level flight from a hard pull-up', () => {
  const c = new Craft(modelById('tomcat'));
  c.launch(50);
  fly(c, 0.4, { thr: c.trimmed.thr });
  assert.ok(Math.abs(c.normalLoad - 1) < 0.05);
  fly(c, 0.2, { thr: c.trimmed.thr, ele: 1 });
  assert.ok(c.normalLoad > 2);
  c.reset(); assert.equal(c.normalLoad, 0);
});

test('Water impacts record the contact point and clear on reset', () => {
  for (const level of [-1, -7]) {
    const c = new Craft(modelById('trainer'), { ground: () => level, waterLevel: level });
    c.reset(80, 5); c.step({});
    assert.ok(c.crashed);
    const [x, y, z] = c.waterImpact;
    assert.ok(Math.abs(x - 80) < 1 && y === level && Math.abs(z - 5) < 1);
    c.reset(); assert.equal(c.waterImpact, null);
  }
  const c = new Craft(modelById('tomcat'), { ground: deckHeight, carrier: true });
  c.launch(-2, 15); c.step({});
  assert.ok(c.crashed); assert.equal(c.waterImpact, null);
});

// ---------- floatplane ----------
const lake = (wind = null) => new Craft(modelById('beaver'), { ground: () => -1, waterLevel: -1, wind });
test('Beaver floats level and stays put in calm air', () => {
  const c = lake(), start = c.p[1]; assert.ok(c.afloat);
  fly(c, 5); assert.ok(!c.crashed && c.afloat && speed(c) < 0.02 && Math.abs(c.p[1] - start) < 0.01 && Math.abs(pitch(c)) < 1 && Math.abs(bank(c)) < 1);
});
test('Beaver rises onto the step and takes off from water, with beginner mode on or off', () => {
  for (const beginner of [true, false]) {
    const c = lake(); c.beginner = beginner; let left = 0, step = 0;
    fly(c, 6, c => { if (c.afloat) step = Math.max(step, c.height); if (!left && c.height > 1) left = Math.hypot(c.p[0], c.p[2]); return { thr: 1, ele: c.air > 7 && pitch(c) < 12 ? 0.3 : 0 }; });
    assert.ok(!c.crashed && step > 0.22 && left > 8 && left < 45, `off the water after ${left} m`);
  }
});
test('Beaver lands itself on water and stops', () => {
  const c = lake(); c.launch(12); fly(c, 30); assert.ok(!c.crashed && c.afloat && speed(c) < 0.2 && c.up()[1] > 0.98);
});
test('Beaver: the water rudders steer the same way as the wheels', () => {
  for (const rud of [-1, 1]) { const c = lake(); fly(c, 1.5, { thr: 0.3, rud }); assert.ok(!c.crashed && c.forward()[0] * rud > 0.2, `${c.forward()[0]}`); }
});
test('Beaver rides out strong wind, but a dive into the water is a crash with a splash', () => {
  const c = lake(new Wind(12, 90, 0.3, rng(8))); fly(c, 30); assert.ok(!c.crashed && c.up()[1] > 0.8);
  const d = lake(); d.beginner = false; d.launch(15); fly(d, 6, { ele: -1, thr: 1 }); assert.ok(d.crashed && d.waterImpact);
});
test('Beaver runs from the lake up the beach on its wheels', () => {
  const c = new Craft(modelById('beaver'), { ground: (x, z) => Math.max(-1, -1.6 + Math.max(0, -z - 5) * 0.08), waterLevel: -1 }); assert.ok(c.afloat);
  fly(c, 5, { thr: 0.5 }); assert.ok(!c.crashed && c.onGround && !c.afloat && c.p[1] > -0.7, `at ${c.p}`);
});
test('Beaver drifts astern with the sea beside the ship', () => {
  const c = new Craft(modelById('beaver'), { ground: deckHeight, carrier: true }); c.launch(-5, 10); c.p[2] = -60;
  fly(c, 25); assert.ok(!c.crashed && c.afloat && Math.abs(c.v[0] + SHIP_SPEED) < 0.4, `${c.v}`);
});
