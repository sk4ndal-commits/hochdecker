// Floats on water: buoyancy, planing, water drag and the rudders at the sterns.
// Plain numbers, no Three.js, so Node can test it.
const GRAV = 9.81, DRAFT = 0.04;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// vertical damping at each contact point
const damping = mass => 0.9 * mass * Math.sqrt(GRAV / DRAFT) / 6;

// Each float touches the water at the bow, at the step under the centre of gravity and at the raised stern.
export function floatPoints({ floats: f, mass }) {
  const points = [];
  for (const x of [-f.x, f.x]) {
    points.push({ r: [x, f.y + 0.012, f.bow], plane: 5, keel: 0.3 });
    points.push({ r: [x, f.y, f.step], plane: 5, keel: 1 });
    points.push({ r: [x, f.y + 0.02, f.stern], plane: 0, keel: 1.4, rudder: true });
  }
  return points.map(p => ({ ...p, float: true, k: mass * GRAV / 6 / DRAFT, c: damping(mass), hit: 3.2 }));
}
// Height of the centre of gravity above still water.
export const floatHeight = spec => -spec.floats.y - DRAFT - 0.008;

// World force on one point `depth` metres under the surface, moving at v through the water. ahead: level unit
// vector along the float, rudder: -1..1. Slowly it ploughs; with speed the planing lift raises the hull and the drag falls.
export function waterForce(pt, depth, v, ahead, rudder, mass) {
  const a = pt.rudder ? rudder * 0.4 : 0, fx = ahead[0] * Math.cos(a) + ahead[2] * Math.sin(a), fz = ahead[2] * Math.cos(a) - ahead[0] * Math.sin(a);
  const along = v[0] * fx + v[2] * fz, side = v[2] * fx - v[0] * fz, wet = Math.min(depth / DRAFT, 2);
  const up = clamp(depth * (mass * GRAV / 6 / DRAFT + (pt.plane || 0) * Math.max(0, along) ** 2) - damping(mass) * v[1], 0, mass * GRAV * 25);
  const drag = -wet * along * (0.12 + 0.075 * Math.abs(along)), slip = -wet * (pt.keel || 0.5) * side * (1.2 + 3 * Math.abs(side));
  return [fx * drag - fz * slip, up, fz * drag + fx * slip];
}
