// Turns a key, which is only on or off, into a smooth stick movement: part of the stick answers at once,
// the rest eases in while you hold, and letting go eases back to the middle.
//          quick share, its time, time of the rest, time back to the middle (seconds)
const LEVELS = [0.3, 0.08, 0.5, 0.14]; // the model levels itself, so the stick sets an angle
const FREE = [0.16, 0.06, 0.5, 0.07];  // the stick sets a turning speed: a tap has to stay small
export const keyStick = () => ({ quick: 0, rest: 0 });
export function moveKey(k, target, dt, levels) {
  const [share, a, b, back] = levels ? LEVELS : FREE, to = (v, t, time) => v + (t - v) * (1 - Math.exp(-dt / time));
  const away = target && target * (k.quick + k.rest) >= 0; // pressing the other way first comes back quickly
  k.quick = to(k.quick, target * share, target ? a : back); k.rest = to(k.rest, target * (1 - share), away ? b : target ? Math.min(b, back * 2) : back);
  return k.quick + k.rest;
}
