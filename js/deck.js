// Ship coordinates keep the pilot, deck and aeroplanes in the same frame.
// The sea and air move astern at the ship's speed.
export const SHIP_SPEED = 2.5;
export const WIRES = [-45, -41, -37, -33];
export const onDeck = (x, z) => Math.abs(x) <= 68 && Math.abs(z) <= 16;
export const deckHeight = (x, z) => onDeck(x, z) ? 0 : -7;

export function deckForces(c, force, dt) {
  const [x, , z] = c.p, vx = c.v[0], mass = c.spec.mass;
  if (c.catapult === 'ready' && c.thr > 0.85 && !c.cut) c.catapult = 'pull';
  if (c.catapult === 'pull') {
    if (vx >= c.spec.cruise || x > -14 || Math.abs(z) > 2 || c.cut) c.catapult = null;
    else force[0] += mass * 12;
  }
  if (!c.onGround && c.p[1] > 1) c.approaching = true;
  if (c.approaching && c.onGround && vx > 2 && Math.abs(z) < 6 &&
      WIRES.some(w => x <= w && x + vx * dt >= w)) {
    c.wire = true;
    c.approaching = false;
  }
  if (c.wire) {
    force[0] -= mass * Math.min(20, vx / dt);
    if (vx < 0.3) c.wire = false;
  }
}
