// Private aircraft: paint and airframes of the Learjet, the Gulfstream and the PC-12.
import { glass } from './finish.js';
import { fanFace, outlet } from './scale.js';

const white = 0xf1f0ea, black = 0x15181c, gold = 0xb98d3e, silver = 0xa9b1b7, navy = 0x14284a, red = 0x8f1622;
const pane = glass(0x141c25);

// Evenly spaced stations keep the paint crisp along a constant cabin section.
const cabin = (from, to, n, ...section) => Array.from({ length: n + 1 }, (_, i) => [from + (to - from) * i / n, ...section]);
// A row of n rounded windows. `power` 2 gives an oval, larger values a rounder rectangle.
const windows = (first, gap, n, y, rz, ry, power) => p => {
  const i = Math.max(0, Math.min(n - 1, Math.round((p[2] - first) / gap)));
  return Math.abs((p[2] - first - i * gap) / rz) ** power + Math.abs((p[1] - y) / ry) ** power < 1;
};
// Outline of the entrance door, on the left side only.
const door = (z, y, rz, ry) => p => p[0] < -0.03 && Math.abs(Math.max(Math.abs(p[2] - z) - rz, Math.abs(p[1] - y) - ry)) < 0.0013;
const windscreen = (from, to, low, slope = 0) => ([x, y, z]) =>
  z > from && z < to && y > low + (z - from) * slope && Math.abs(x) > 0.0025 && Math.abs(Math.abs(x) - 0.052) > 0.0025;

const lear = { rows: windows(-0.235, 0.083, 5, 0.035, 0.0215, 0.0185, 3.4), door: door(-0.325, 0.005, 0.026, 0.06), front: windscreen(-0.498, -0.39, 0.043) };
const gulf = { rows: windows(-0.545, 0.093, 8, 0.03, 0.027, 0.0185, 2), door: door(-0.625, 0.008, 0.024, 0.062), front: windscreen(-0.815, -0.715, 0.034) };
const pilatus = { rows: windows(-0.135, 0.074, 5, 0.046, 0.022, 0.02, 3.4), door: door(-0.21, 0.005, 0.022, 0.066), front: windscreen(-0.318, -0.222, 0.05) };

export const PRIVATE = {
  learjet: {
    jet: true, retract: 'in', thick: 0.1, wheels: [0.03, 0.024, 0.019],
    sections: [[-0.8, 0.003, -0.02, -0.026, 2], [-0.74, 0.024, 0.004, -0.044, 2], [-0.64, 0.045, 0.025, -0.06, 2], [-0.52, 0.063, 0.045, -0.072, 2],
      [-0.46, 0.071, 0.071, -0.076, 2], [-0.4, 0.077, 0.095, -0.079, 2], ...cabin(-0.33, 0.13, 5, 0.08, 0.1, -0.08, 2),
      [0.27, 0.073, 0.099, -0.066, 2], [0.42, 0.053, 0.094, -0.035, 2], [0.58, 0.029, 0.083, 0.008, 2], [0.72, 0.009, 0.068, 0.038, 2]],
    hull: p => {
      const [, y, z] = p, line = -0.026 + Math.max(0, z) ** 2 * 0.24;
      if (lear.front(p) || lear.rows(p)) return pane;
      if (lear.door(p)) return 0xb9b7ae;
      if (z < -0.765) return black;
      return Math.abs(y - line) < 0.008 ? gold : y < line - 0.012 && y > line - 0.017 ? black : white;
    },
    wing: (u, top, f) => f < 0.045 ? silver : white,
    tail: (u, top, f) => f < 0.06 ? silver : white,
    fin: (u, top, f) => f < 0.05 ? silver : Math.abs(u - f * 0.35 - 0.38) < 0.045 ? gold : Math.abs(u - f * 0.35 - 0.31) < 0.012 ? black : white,
    reg: ['N35LJ', 0x2a2d31], regAt: [0.4, 0.8],
    tipTank: white, engine: { x: 0.132, y: 0.052, front: 0.17, back: 0.47, r: 0.049, color: white }, bullet: white,
  },
  g650: {
    jet: true, retract: 'in', thick: 0.1, wheels: [0.036, 0.028, 0.022],
    sections: [[-1.02, 0.003, -0.022, -0.03, 2], [-0.96, 0.03, 0.004, -0.051, 2], [-0.88, 0.05, 0.022, -0.065, 2], [-0.82, 0.061, 0.036, -0.072, 2],
      [-0.765, 0.069, 0.062, -0.077, 2], [-0.71, 0.076, 0.087, -0.081, 2], ...cabin(-0.64, 0.2, 9, 0.083, 0.098, -0.083, 2),
      [0.36, 0.076, 0.097, -0.069, 2], [0.54, 0.055, 0.092, -0.034, 2], [0.72, 0.032, 0.084, 0.007, 2], [0.92, 0.009, 0.07, 0.044, 2]],
    hull: p => {
      const [, y, z] = p, line = -0.02 + Math.max(0, z + 0.05) ** 2 * 0.17 - Math.max(0, -0.7 - z) * 0.05;
      if (gulf.front(p) || gulf.rows(p)) return pane;
      if (gulf.door(p)) return 0x7d868c;
      return Math.abs(y - line) < 0.003 ? white : y < line ? navy : silver;
    },
    wing: (u, top, f) => f < 0.04 ? 0xd3d8db : silver,
    tail: (u, top, f) => f < 0.05 ? 0xd3d8db : silver,
    fin: (u, top, f) => Math.abs(u - f * 0.4 - 0.4) < 0.016 || Math.abs(u - f * 0.4 - 0.46) < 0.007 ? silver : navy,
    reg: ['N650GS', navy], regAt: [0.34, 0.68],
    winglet: [0.115, 0.7, navy], engine: { x: 0.156, y: 0.046, front: 0.3, back: 0.68, r: 0.063, color: navy }, bullet: navy,
  },
  pc12: {
    metal: true, retract: 'in', thick: 0.125, wheels: [0.036, 0.03, 0.022], detail: 1024,
    spinner: 0xc9cdd0, blades: 5, blade: [0x1d1f22, 0xe6e6e0], cone: [0.034, 0.07],
    sections: [[-0.6, 0.034, 0.034, -0.036, 2], [-0.57, 0.046, 0.041, -0.058, 2.1], [-0.47, 0.056, 0.047, -0.077, 2.3], [-0.35, 0.068, 0.054, -0.084, 2.4],
      [-0.3, 0.074, 0.071, -0.086, 2.3], [-0.24, 0.08, 0.1, -0.088, 2.3], ...cabin(-0.17, 0.23, 5, 0.083, 0.109, -0.088, 2.3),
      [0.38, 0.072, 0.105, -0.062, 2.2], [0.55, 0.049, 0.096, -0.02, 2.1], [0.72, 0.029, 0.086, 0.018, 2], [0.9, 0.009, 0.072, 0.048, 2]],
    hull: p => {
      const [, y, z] = p, line = -0.03 + Math.max(0, z) ** 2 * 0.2 + Math.max(0, -0.3 - z) * 0.1;
      if (pilatus.front(p) || pilatus.rows(p)) return pane;
      if (pilatus.door(p)) return 0xb9b7ae;
      return y < line ? red : y > line + 0.005 && y < line + 0.011 ? gold : white;
    },
    wing: (u, top, f) => f < 0.05 ? black : u > 0.93 ? red : white, // rubber de-icing boots
    tail: (u, top, f) => f < 0.07 ? black : u > 0.88 ? red : white,
    fin: (u, top, f) => f < 0.06 ? black : u > f * 0.3 + 0.42 ? red : Math.abs(u - f * 0.3 - 0.39) < 0.011 ? gold : white,
    reg: ['HB-FPC', 0x2a2d31], regAt: [0.36, 0.72],
    winglet: [0.06, 0.6, red], bullet: red, dorsal: white, stacks: true, radar: white,
  },
};

// Everything that is bolted to the plain airframe: engines, tip tanks, winglets and fairings.
export function detailPrivate(root, parts, spec, look, { body, foil, rod, solid, metal }) {
  const w = spec.wing, half = w.span / 2, tipChord = w.chord * w.taper, lean = w.dihedral * Math.PI / 180;
  const tipY = w.y + Math.sin(lean) * half, hinge = w.z + w.chord * 0.5 + w.sweep * half * 0.58; // three quarters back along the tip
  const at = (mesh, x, y, z) => { mesh.position.set(x, y, z); root.add(mesh); return mesh; };
  const pod = (sections, color) => body(sections.map(([z, r]) => [z, r, r, -r, 2]), color, 5, 24, 128);

  for (const s of [-1, 1]) {
    const lights = [parts.tips, parts.strobes].map(list => list[s < 0 ? 0 : 1]);
    if (look.tipTank) {
      const z = hinge - tipChord * 0.3;
      at(pod([[-0.235, 0.002], [-0.2, 0.014], [-0.13, 0.026], [-0.03, 0.031], [0.08, 0.029], [0.17, 0.017], [0.225, 0.003]],
        p => Math.abs(p[2] + 0.12) < 0.006 ? gold : look.tipTank), s * half, tipY, z);
      for (const light of lights) light.position.x += s * 0.032;
    }
    if (look.winglet) {
      const [height, sweep, color] = look.winglet, bend = height * 0.28;
      // Two pieces: a short curve out of the wing and the upright blade.
      const lower = foil({ x0: 0, x1: s * bend, a: 0, b: 1, chord: tipChord, tip: tipChord * 0.9, span: bend, sweep, thick: 0.09, res: 32, steps: 3, color: () => color });
      const upper = foil({ x0: 0, x1: s * height, a: 0, b: 1, chord: tipChord * 0.9, tip: tipChord * 0.45, span: height, sweep, thick: 0.08, res: 64, steps: 5, color: () => color });
      const a = lean + 0.6, b = lean + 1.3;
      lower.rotation.z = s * a; at(lower, s * half * Math.cos(lean), tipY, hinge);
      upper.rotation.z = s * b; at(upper, s * (half * Math.cos(lean) + bend * Math.cos(a)), tipY + bend * Math.sin(a), hinge + bend * sweep);
    }
    if (look.engine) {
      const { x, y, front, back, r, color } = look.engine, long = back - front, paint = solid(color, 0.32);
      at(pod([[front, r * 0.93], [front + long * 0.1, r * 1.02], [front + long * 0.4, r * 1.05], [front + long * 0.75, r * 0.95], [back, r * 0.74]],
        p => p[2] > back - long * 0.16 ? 0x8b9196 : color), s * x, y, 0);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.87, r * 0.115, 12, 36), metal);
      at(lip, s * x, y, front + 0.001);
      parts.fan ??= fanFace();
      const fan = new THREE.Mesh(new THREE.CircleGeometry(r * 0.84, 32), parts.fan); fan.rotation.y = Math.PI;
      at(fan, s * x, y, front - 0.0012);
      root.add(rod([s * x, y, front - 0.012], [s * x, y, front - 0.001], 0.001, metal, r * 0.22, 24));
      outlet(root, s * x, y, back + 0.002, r * 0.72, metal, parts.hot);
      // The pylon is a stub wing between the fuselage and the engine.
      const reach = x - r * 0.8, pylon = foil({ x0: 0, x1: s * reach, a: 0, b: 1, chord: long * 0.62, span: reach, thick: 0.13, hinge: 0.5, res: 32, steps: 2, color: () => color });
      at(pylon, 0, y, front + long * 0.55); pylon.material = paint;
    }
    if (look.stacks) { // exhausts of the turboprop, one on either side of the nose
      root.add(rod([s * 0.036, -0.022, -0.5], [s * 0.066, -0.03, -0.475], 0.013, metal, 0.014, 20), rod([s * 0.066, -0.03, -0.475], [s * 0.076, -0.032, -0.445], 0.014, metal, 0.0125, 20));
      at(new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), metal), s * 0.066, -0.03, -0.475);
    }
  }
  // Fairing where the tailplane sits on top of the fin.
  const { y, z } = spec.tail;
  at(pod([[-0.115, 0.002], [-0.08, 0.01], [0, 0.0135], [0.07, 0.01], [0.12, 0.002]], () => look.bullet), 0, y, z + 0.01);
  if (look.dorsal) {
    const fillet = foil({ x0: 0, x1: 0.075, a: 0, b: 1, chord: 0.36, tip: 0.05, span: 0.075, sweep: 0, thick: 0.045, hinge: 1, res: 32, steps: 4, color: () => look.dorsal });
    fillet.rotation.z = Math.PI / 2; at(fillet, 0, 0.082, 0.66);
  }
  if (look.radar) at(pod([[-0.09, 0.004], [-0.075, 0.016], [-0.04, 0.022], [0.02, 0.018], [0.07, 0.004]], p => p[2] < -0.045 ? black : look.radar), half * 0.86, w.y + Math.sin(lean) * half * 0.86, w.z - 0.035);
}
