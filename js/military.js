// Paint, markings and shapes of the military models. Marking painters take metres from their centre and return a colour, or 0.
import { glass } from './finish.js';

const RAD = Math.PI / 180;
const inStar = (u, v, r) => { const d = Math.hypot(u, v), a = Math.atan2(u, v), k = 72 * RAD, t = Math.abs(((a + k / 2) % k + k) % k - k / 2), x = d * Math.cos(t), y = d * Math.sin(t); return (r - x) * 0.2245 > y * 0.691; };
// US star and bar
export const starBar = (r, [blue, white, red] = [0x1c2f52, 0xe6e7e4, 0xa3271f]) => (u, v) => {
  const au = Math.abs(u), av = Math.abs(v); if (Math.hypot(u, v) < r) return inStar(u, v, r * 0.97) ? white : blue;
  if (au < r * 2 && av < r * 0.25) return av < r * 0.085 ? red : white; return au < r * 2.12 && av < r * 0.37 ? blue : 0;
};
export const ironCross = r => (u, v) => { const a = Math.max(Math.abs(u), Math.abs(v)), b = Math.min(Math.abs(u), Math.abs(v)); return a < r * 0.88 && b < r * 0.1 + a * 0.3 ? 0x121314 : a < r && b < r * 0.2 + a * 0.32 ? 0xe6e7e4 : 0; };
export const swissCross = r => (u, v) => { const a = Math.max(Math.abs(u), Math.abs(v)), b = Math.min(Math.abs(u), Math.abs(v)); return Math.hypot(u, v) > r ? 0 : a < r * 0.68 && b < r * 0.21 ? 0xf0f0ec : 0xb8201c; };
// the same marking on a wing: at spanwise x, chord fraction f; where(x, top) says which halves carry it
const onWing = (mark, x, f, chord, where = () => true) => { const at = (px, pf, top) => where(px, top) && mark((Math.abs(px) - x), (f - pf) * chord); at.any = true; return at; };
const camo = (a, b, x, z) => Math.sin(x * 17 + 1.3 * Math.sin(z * 9)) + Math.sin(z * 13 + 1.7 * Math.sin(x * 11 + 2)) > 0.25 ? a : b;

const SILVER = 0xa0a6aa, OLIVE = 0x454a33, YELLOW = 0xd9a520, mStar = starBar(0.034);
const FIELD = 0x6d7460, BELLY = 0x9aa3a6, sCross = swissCross(0.03), RED = 0xb8201c;
const GREY = 0x6b747b, LIGHT = 0x949ca1, fStar = starBar(0.026, [0x4c555c, 0x949ca1, 0x4c555c]);

export const MIL_LOOKS = {
  mustang: {
    thick: 0.13, wheels: [0.042, 0.018, 0.022], spinner: RED, blades: 4, blade: [0x17181a, YELLOW], cone: [0.036, 0.075], exhaust: true, retract: 'in', detail: 1024,
    sections: [[-0.42, 0.036, 0.036, -0.036, 2], [-0.38, 0.044, 0.046, -0.05, 2.2], [-0.24, 0.052, 0.062, -0.066, 2.6], [-0.1, 0.056, 0.072, -0.074, 2.6], [-0.03, 0.054, 0.118, -0.076, 2.2], [0.06, 0.052, 0.138, -0.076, 2.1], [0.18, 0.047, 0.098, -0.072, 2.2], [0.4, 0.034, 0.064, -0.048, 2.2], [0.62, 0.021, 0.052, -0.022, 2.1], [0.85, 0.006, 0.042, -0.002, 2]],
    hull: ([x, y, z]) => {
      const m = Math.abs(x) > 0.012 && mStar(z - 0.4, y - 0.012); if (m) return m;
      if (y > 0.068 && z > -0.065 && z < 0.2) return Math.abs(z + 0.018) < 0.004 || Math.abs(y - 0.07) < 0.003 ? 0x868c90 : glass(0x10161a);
      if (z < -0.33) return Math.floor((z + 1) / 0.022 + Math.atan2(y, x) / Math.PI * 6 + 60) % 2 ? RED : YELLOW; // checkered nose
      if (y > 0.05 && z < -0.03) return OLIVE; // no glare in front of the pilot
      if (z > 0.52 && z < 0.62 && y < 0.02) return Math.floor((z - 0.52) / 0.02) % 2 ? 0xe6e7e4 : 0x17181a; return SILVER;
    },
    wing: (u, top) => u > 0.26 && u < 0.45 ? (Math.floor((u - 0.26) / 0.038) % 2 ? 0x17181a : 0xe6e7e4) : u > 0.965 ? RED : SILVER,
    decal: onWing(starBar(0.045), 0.47, 0.42, 0.24, (x, top) => top === x < 0),
    tail: (u, top, f) => u > 0.3 && u < 0.42 ? 0x17181a : SILVER, fin: (u, top, f) => f > 0.55 ? RED : u > 0.86 ? RED : SILVER, scoop: SILVER,
  },
  storch: {
    thick: 0.13, lift: 0.004, wheels: [0.046, 0.02, 0.026], spinner: 0x3a3d3a, blade: [0x3f2a1a, 0x3f2a1a], strut: [-0.09, 0.07], strutColor: FIELD, slat: 0x9aa3a6, longLegs: true, detail: 1024,
    sections: [[-0.4, 0.03, 0.022, -0.036, 2.2], [-0.37, 0.04, 0.034, -0.056, 2.4], [-0.24, 0.048, 0.044, -0.07, 3], [-0.16, 0.054, 0.056, -0.078, 3.2], [-0.08, 0.062, 0.146, -0.08, 3.4], [0.12, 0.058, 0.15, -0.076, 3.4], [0.26, 0.046, 0.092, -0.06, 3], [0.55, 0.028, 0.066, -0.022, 2.6], [0.98, 0.008, 0.06, 0.022, 2.3]],
    hull: ([x, y, z]) => {
      const m = Math.abs(x) > 0.012 && sCross(z - 0.42, y - 0.02); if (m) return m;
      if (y > 0.028 && y < 0.138 && z > -0.15 && z < 0.2 && y > 0.028 + Math.max(0, z - 0.1) * 0.35) return Math.abs((z + 0.2) % 0.085 - 0.04) < 0.0035 || Math.abs(y - 0.075) < 0.0025 ? FIELD : glass(0x141b1f); // the many-paned cabin
      return y < -0.035 + Math.max(0, z) * 0.06 ? BELLY : FIELD;
    },
    wing: (u, top) => top ? (u > 0.9 ? RED : u > 0.87 ? 0xf0f0ec : FIELD) : (u > 0.9 ? RED : BELLY), decal: onWing(swissCross(0.062), 0.66, 0.4, 0.27),
    tail: (u, top) => top ? FIELD : BELLY, fin: (u, top, f) => f > 0.6 ? RED : FIELD,
  },
  f16: {
    jet: true, thick: 0.055, wheels: [0.03, 0.024, 0.02], trunk: GREY, intake: 'belly', nozzle: [0.0, 0.74, 0.052], retract: 'back', strake: true, ventral: true, rails: true, detail: 1024,
    sections: [[-0.76, 0.003, 0.003, -0.005, 2], [-0.7, 0.018, 0.016, -0.022, 2], [-0.6, 0.032, 0.032, -0.038, 2.1], [-0.5, 0.041, 0.052, -0.046, 2.2], [-0.4, 0.046, 0.1, -0.052, 2.1], [-0.29, 0.05, 0.112, -0.056, 2.1], [-0.16, 0.056, 0.076, -0.06, 2.3], [0.05, 0.066, 0.066, -0.066, 2.6], [0.35, 0.064, 0.064, -0.06, 2.5], [0.6, 0.056, 0.058, -0.052, 2.2], [0.72, 0.05, 0.05, -0.05, 2]],
    hull: ([x, y, z]) => {
      const m = Math.abs(x) > 0.02 && fStar(z + 0.52, y + 0.004) ; if (m) return m;
      if (y > 0.046 + Math.max(0, z + 0.3) * 0.16 && z > -0.51 && z < -0.17) return Math.abs(z + 0.27) < 0.004 ? 0x5a5f55 : glass(0x3a3626); // gold tinted bubble
      if (z < -0.63) return 0x51585e; return y < -0.012 ? LIGHT : z > -0.1 && z < 0.45 ? camo(GREY, 0x59626a, x * 0.4, z) : GREY;
    },
    wing: (u, top, f) => f < 0.035 ? LIGHT : top ? GREY : LIGHT, decal: onWing(starBar(0.034, [0x4c555c, 0x949ca1, 0x4c555c]), 0.34, 0.45, 0.3, (x, top) => top && x < 0),
    tail: (u, top) => top ? GREY : LIGHT, fin: u => u > 0.86 ? 0x1c2f52 : u > 0.82 ? 0xd9a520 : GREY,
  },
};

const cross = ironCross(0.026), GREEN = 0x3f4a36, DARK = 0x2f3630, ORANGE = 0xd4541a;
export const huey = {
  cabin: [[-0.4, 0.01, -0.052, -0.07, 2], [-0.375, 0.048, -0.028, -0.092, 2.2], [-0.3, 0.084, 0.018, -0.106, 2.6], [-0.22, 0.1, 0.066, -0.11, 2.9], [-0.12, 0.104, 0.082, -0.11, 3.3], [0.08, 0.104, 0.082, -0.11, 3.3], [0.17, 0.09, 0.076, -0.096, 2.9], [0.25, 0.05, 0.07, -0.046, 2.4], [0.32, 0.034, 0.066, -0.012, 2.2]],
  boom: [[0.22, 0.05, 0.068, -0.036, 2.4], [0.36, 0.031, 0.064, -0.006, 2.2], [0.72, 0.016, 0.06, 0.022, 2.1], [0.78, 0.009, 0.056, 0.032, 2]],
  roof: [[-0.13, 0.022, 0.09, 0.07, 2.2], [-0.07, 0.048, 0.128, 0.07, 2.6], [0.1, 0.05, 0.132, 0.07, 2.6], [0.22, 0.034, 0.112, 0.055, 2.3], [0.3, 0.02, 0.085, 0.05, 2]],
  hull: ([x, y, z]) => {
    const side = Math.abs(x) > 0.06; if (z < -0.2 && y > -0.028 + Math.max(0, z + 0.33) * 0.12 && y < 0.07 && Math.abs(x) > 0.004 && !(side && Math.abs(z + 0.245) < 0.004)) return glass(0x141a1d); // windscreen
    if (z < -0.31 && y < -0.055 && Math.abs(x) > 0.02 && Math.abs(x) < 0.06 && y > -0.085) return glass(0x1b2225); // chin windows
    if (side && y > -0.03 && y < 0.055 && ((z > -0.185 && z < -0.095) || (z > -0.07 && z < 0.0) || (z > 0.012 && z < 0.082))) return glass(0x141a1d);
    if (side && (Math.abs(z + 0.083) < 0.0018 || Math.abs(z - 0.1) < 0.0018) && y < 0.07) return DARK; // door edges
    return GREEN;
  },
  tail: ([x, y, z]) => { const m = cross(z - 0.43, y - 0.029); return m && Math.abs(x) > 0.008 ? m : z > 0.6 && z < 0.655 ? ORANGE : GREEN; },
  green: GREEN, dark: DARK, orange: ORANGE,
};
