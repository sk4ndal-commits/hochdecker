// Flight cues read the simulation without changing the forces or controls.
import { onDeck } from './deck.js';

export function surfaceAt(site, x, z) {
  if (site === 'carrier') return onDeck(x, z) ? 'deck' : null;
  if (site === 'kennedy' && Math.abs(x) <= 100 && Math.abs(z) <= 8) return 'concrete';
  return 'grass';
}

// Both grass strips are 120 m long. Coordinates are relative to the runway,
// including over water where height above the sea differs from deck height.
export function approachEnd(c, site) {
  if (c.spec.type !== 'plane' || c.onGround || c.crashed || c.hover || c.climb > 0.75) return 0;
  const [x, y, z] = c.p, half = site === 'carrier' ? 68 : site === 'kennedy' ? 100 : 60;
  const side = Math.sign(x), distance = Math.abs(x) - half;
  if (distance < 0 || distance > 250 || y < 0 || y > 45 || Math.abs(z) > 25 + distance * 0.4) return 0;
  if (-side * c.v[0] < Math.max(2, Math.abs(c.v[2]))) return 0;
  return side * half;
}

// Airflow starts separating well before the full stall warning.
export function buffetLevel(c) {
  if (c.spec.type !== 'plane' || c.onGround || c.hover || c.crashed) return 0;
  const t = Math.max(0, Math.min(1, (c.stall - 0.02) / 0.58));
  return t * t * (3 - 2 * t);
}

export function landingReport(speed, sink) {
  const title = sink < 0.5 ? 'Smooth landing' : sink < 1.4 ? 'Good landing' : 'Firm landing';
  return { title, stats: `Touchdown ${Math.round(speed * 3.6)} km/h · ${sink.toFixed(2)} m/s down` };
}
