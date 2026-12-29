// Scale airframes. Sections run from nose to tail, with dimensions in metres.
import { fluted, glass } from './finish.js';
import { starBar } from './military.js';
import { canvasTex } from './core.js';

const white = 0xe7e6df, black = 0x191c21, grey = 0x98a1a5, dark = 0x515e68, navy = 0x174078;
const star = starBar(0.031);
const fighter = {
  jet: true, retract: 'back', thick: 0.095, wheels: [0.036, 0.028, 0.022],
  hull: ([x, y, z]) => {
    if (y > 0.066 && z < -0.21) return Math.abs(z + 0.43) < 0.005 ? grey : glass(0x142331);
    if (z < -0.63) return dark;
    return star(z - 0.23, y) || (y < 0 ? 0xbec5c8 : grey);
  },
  wing: (u, top, f) => f < 0.05 ? dark : top ? grey : 0xbec5c8,
  tail: () => grey, fin: u => u > 0.9 ? black : grey,
};

export const SCALE = {
  tomcat: {
    ...fighter, twin: 0.148,
    sections: [[-0.94, 0.002, 0, -0.005, 2], [-0.74, 0.049, 0.048, -0.043, 2], [-0.55, 0.059, 0.116, -0.061, 2],
      [-0.4, 0.065, 0.132, -0.065, 2], [-0.2, 0.092, 0.075, -0.049, 3], [0.06, 0.19, 0.058, -0.034, 3],
      [0.48, 0.15, 0.023, -0.018, 3], [0.71, 0.028, 0.009, -0.006, 2]],
    fin: (u, top, f) => u > 0.9 || Math.abs(u - f * 0.6 - 0.17) < 0.07 ? 0xe4b637 : black,
    reg: ['NAVY', dark], regAt: [0.38, 0.67],
  },
  a10: {
    ...fighter, twin: 0.32, thick: 0.13,
    sections: [[-0.71, 0.014, 0.002, -0.03, 2], [-0.64, 0.055, 0.04, -0.062, 2], [-0.49, 0.062, 0.097, -0.072, 2.4],
      [-0.39, 0.065, 0.14, -0.079, 2.4], [-0.23, 0.067, 0.075, -0.08, 2.6], [0.15, 0.074, 0.083, -0.063, 2.8],
      [0.48, 0.052, 0.068, -0.015, 2.4], [0.8, 0.017, 0.056, 0.024, 2]],
    reg: ['USAF', dark], regAt: [0.52, 0.79],
    fin: u => u > 0.88 ? 0xb12c22 : grey,
  },
  harrier: {
    ...fighter,
    sections: [[-0.74, 0.009, -0.012, -0.033, 2], [-0.57, 0.051, 0.054, -0.051, 2], [-0.46, 0.057, 0.132, -0.065, 2],
      [-0.34, 0.065, 0.151, -0.067, 2], [-0.23, 0.085, 0.081, -0.078, 2.3], [0.02, 0.098, 0.09, -0.082, 2.4],
      [0.28, 0.053, 0.078, -0.064, 2], [0.7, 0.018, 0.04, -0.002, 2]],
    reg: ['MARINES', dark], regAt: [0.3, 0.76],
  },
  enterprise: {
    ...fighter, thick: 0.065, wheels: [0.035, 0.028, 0.02],
    sections: [[-0.8, 0.01, -0.014, -0.04, 2], [-0.73, 0.063, 0.022, -0.067, 2], [-0.63, 0.085, 0.06, -0.08, 2.2],
      [-0.51, 0.096, 0.13, -0.084, 2.5], [-0.36, 0.102, 0.124, -0.084, 2.8], [-0.24, 0.102, 0.098, -0.084, 2.6],
      [0.38, 0.103, 0.098, -0.084, 2.6], [0.56, 0.097, 0.09, -0.079, 2.4]],
    hull: ([x, y, z]) => {
      if (y < -0.05 || z < -0.715 || z > 0.549) return black;
      if (z < -0.446 && y > 0.071 && y < 0.11 && Math.abs(x) > 0.005 && Math.abs(Math.abs(x) - 0.053) > 0.003) return glass(0x141c25);
      if (z > -0.27 && (Math.abs(y - 0.038) < 0.002 || Math.abs(x) < 0.002)) return dark;
      return white;
    },
    wing: (u, top, f) => !top || f < 0.075 || f > 0.95 || u > 0.98 ? black : white,
    reg: ['NASA', black], regAt: [0.37, 0.74], fin: (u, top, f) => f < 0.085 || u > 0.975 ? black : white,
  },
  sca: {
    ...fighter, thick: 0.12, wheels: [0.04, 0.032, 0.026],
    sections: [[-1.32, 0.007, 0.01, -0.015, 2], [-1.25, 0.07, 0.069, -0.068, 2], [-1.1, 0.103, 0.155, -0.101, 2],
      [-0.86, 0.108, 0.157, -0.11, 2], [-0.62, 0.109, 0.111, -0.11, 2], [0.53, 0.109, 0.11, -0.11, 2],
      [0.87, 0.089, 0.102, -0.036, 2], [1.29, 0.012, 0.086, 0.065, 2]],
    hull: ([x, y, z]) => {
      if (z < -1.11 && y > 0.084 && y < 0.115 && Math.abs(x) > 0.004 && Math.abs(Math.abs(x) - 0.061) > 0.003) return glass(black);
      if (y < -0.052) return grey;
      if (y > -0.029 && y < 0.033) return navy;
      if (y > 0.042 && y < 0.051) return 0xb62624;
      if (z > -1.075 && z < 0.6 && Math.abs(x) > 0.05 && Math.abs(y - 0.069) < 0.008 && Math.abs((z + 1.075) % 0.033 - 0.0165) < 0.009) return glass(dark);
      return white;
    },
    fin: u => u > 0.91 ? navy : white, reg: ['NASA', navy],
  },
};

function label(root, text, x, y, z, width) {
  const map = canvasTex(512, 96, g => {
    g.font = 'bold 76px sans-serif'; g.fillStyle = '#181e24'; g.textAlign = 'center'; g.fillText(text, 256, 76, 505);
  });
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true });
  for (const sign of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.19), mat);
    m.rotation.y = sign * Math.PI / 2; m.position.set(sign * x, y, z); root.add(m);
  }
}

// A shaded fan and intake ring in one texture, shared by a model's engines.
export function fanFace() {
  const map = canvasTex(256, 256, g => {
    g.translate(128, 128);
    g.fillStyle = '#151a21'; g.fillRect(-128, -128, 256, 256);
    for (let i = 0; i < 24; i++) {
      g.rotate(Math.PI / 12);
      g.beginPath(); g.moveTo(20, 0); g.quadraticCurveTo(72, 0, 114, 18);
      g.lineTo(112, 33); g.quadraticCurveTo(70, 5, 20, 4);
      g.fillStyle = '#444b51'; g.fill();
      g.strokeStyle = '#687077'; g.stroke();
    }
    g.lineWidth = 9; g.strokeStyle = '#a4a8aa'; g.beginPath(); g.arc(0, 0, 123, 0, Math.PI * 2); g.stroke();
  });
  map.encoding = THREE.sRGBEncoding;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.39, metalness: 0.46 });
}

// Recess the hot face inside a thin metal lip, including on rotating outlets.
export function outlet(parent, x, y, z, r, metal, hot) {
  const lip = fluted(r, r * 0.94, r * 0.24 + 0.003, metal);
  lip.rotation.x = Math.PI / 2; lip.position.set(x, y, z + r * 0.12 - 0.0015);
  const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.91, 32), hot);
  face.position.set(x, y, z + 0.001); parent.add(lip, face);
}

// Nacelles, pods, vectoring nozzles, markings and the shuttle attachment points.
export function detailScale(root, parts, spec, { body, rod, solid, metal, carbon }) {
  const skin = solid(grey), tile = solid(black);
  let fan;
  const exhaust = (parent, x, y, z, r) => outlet(parent, x, y, z, r, metal, parts.hot);
  const nacelle = (x, y, front, back, r, color = skin, powered = true) => {
    const mid = front + (back - front) * 0.69;
    root.add(rod([x, y, front], [x, y, mid], r, color, r * 1.05, 32),
      rod([x, y, mid], [x, y, back], r * 1.05, metal, r * 0.78, 32),
      rod([x, y, back], [x, y, back + 0.002], r * 0.77, tile, r * 0.77, 32));
    if (spec.payload || spec.vectoring || (spec.id === 'a10' && powered)) {
      fan ??= fanFace();
      const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 32), fan);
      face.rotation.y = Math.PI; face.position.set(x, y, front - 0.001);
      root.add(face, rod([x, y, front - 0.015], [x, y, front - 0.001], 0.001, metal, r * 0.2, 24));
    }
    if (powered) exhaust(root, x, y, back + 0.002, r * 0.78);
  };
  for (const s of [-1, 1]) {
    if (spec.id === 'tomcat') {
      const intake = body([[-0.26, 0.064, 0.028, -0.066, 6], [-0.08, 0.075, 0.048, -0.08, 4],
        [0.23, 0.071, 0.045, -0.08, 3], [0.59, 0.062, 0.038, -0.075, 2]], p => p[2] < -0.257 ? black : grey);
      intake.position.x = s * 0.14; root.add(intake);
      nacelle(s * 0.14, -0.018, 0.58, 0.76, 0.058, carbon);
    }
    if (spec.id === 'a10') {
      nacelle(s * 0.15, 0.108, 0.16, 0.49, 0.084);
      root.add(rod([0, 0.02, 0.33], [s * 0.15, 0.108, 0.33], 0.041, skin));
      nacelle(s * 0.26, -0.058, -0.117, 0.14, 0.042, skin, false);
    }
    if (spec.vectoring) {
      nacelle(s * 0.073, 0.01, -0.305, -0.12, 0.057, skin, false);
      parts.nozzles ??= [];
      for (const z of [-0.095, 0.132]) {
        const joint = new THREE.Group(); joint.position.set(s * (z < 0 ? 0.129 : 0.096), -0.033, z);
        root.add(rod([s * 0.062, -0.033, z], joint.position.toArray(), 0.036, skin));
        joint.add(rod([0, 0, 0], [0, 0, 0.075], 0.036, metal, 0.029, 32));
        exhaust(joint, 0, 0, 0.075, 0.029);
        root.add(joint); parts.nozzles.push(joint);
      }
    }
    if (spec.payload) {
      for (const [x, y, z] of [[0.38, -0.108, -0.2], [0.78, -0.067, 0]]) {
        nacelle(s * x, y, z, z + 0.23, 0.059, solid(white));
        root.add(rod([s * x, y, z + 0.12], [s * x, y + 0.11, z + 0.22], 0.019, skin));
      }
      for (const z of [-0.35, 0.25]) root.add(rod([s * 0.061, 0.083, z], [s * 0.048, 0.2, z], 0.009, metal));
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.23, 0.16), solid(white));
      fin.position.set(s * 0.39, 0.07, 1.18); root.add(fin);
    }
    if (spec.orbiter) {
      root.add(rod([s * 0.074, 0.049, 0.25], [s * 0.089, 0.07, 0.55], 0.021, solid(white), 0.047));
      root.add(rod([s * 0.055, -0.035, 0.55], [s * 0.055, -0.035, 0.66], 0.024, carbon, 0.045));
    }
  }
  if (spec.payload) label(root, 'NASA', 0.012, 0.285, 1.02, 0.19);
  if (spec.orbiter) {
    label(root, 'Enterprise', 0.104, 0.004, -0.085, 0.21);
    label(root, 'United States', 0.104, 0.005, 0.185, 0.23);
    root.add(rod([0, 0.032, 0.55], [0, 0.032, 0.66], 0.024, carbon, 0.045));
    const chute = new THREE.Group(); chute.position.set(0, 0.055, 0.64); chute.rotation.x = -0.105;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const panel = new THREE.Mesh(new THREE.SphereGeometry(0.29, 5, 12, a, Math.PI / 6, 0.18, 1.35), solid(i % 2 ? white : 0xe45b25));
      panel.rotation.x = Math.PI / 2; panel.position.z = 1.13;
      chute.add(panel, rod([0, 0, 0], [0.28 * Math.cos(a), 0.28 * Math.sin(a), 1.19], 0.0014, carbon));
    }
    chute.visible = false; root.add(chute); parts.chute = chute;
  }
}

export function saturn(spec, solid) {
  const root = new THREE.Group(), stages = [];
  const enamel = solid(white, 0.36), ink = solid(black), alloy = solid(0x75797c, 0.4, 0.7);
  for (const [i, stage] of spec.stages.entries()) {
    const group = new THREE.Group(), y = stage.base, top = spec.stages[i + 1]?.base ?? 0.8;
    const r = i === 2 ? 0.073 : 0.11;
    const tube = (a, b, low, high, material, angle = 0, arc = Math.PI * 2) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(high, low, b - a, 48, 1, false, angle, arc), material);
      m.position.y = (a + b) / 2; group.add(m); return m;
    };
    const h = top - (i === 1 ? 0.12 : 0);
    // Keep tank joints, interstage ribs and service covers on their own stage.
    const shell = enamel.clone();
    shell.map = canvasTex(512, 512, g => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#d1d1d1';
      for (let x = 0; x < 512; x += 4) g.fillRect(x, 28, 1, 34);
      for (const at of [62, 184, 398]) g.fillRect(0, at, 512, 2);
      for (let x = 54; x < 512; x += 128) {
        g.strokeStyle = '#96999b'; g.lineWidth = 2; g.strokeRect(x, 83, 18, 19);
        g.fillStyle = '#8b9094'; g.fillRect(x + 5, 87, 8, 2);
      }
    });
    tube(y + 0.075, h, r, r, shell);
    if (i === 1) tube(h, top, r, 0.073, enamel);
    if (i < 2) {
      const collar = i ? 0.073 : r;
      tube(top, top + 0.075, collar, collar, enamel);
    }
    tube(h - 0.045, h, r + 0.001, r + 0.001, ink);
    tube(y + 0.075, y + 0.105, r + 0.001, r + 0.001, alloy);
    const bell = radius => {
      const m = fluted(radius * 0.5, radius, 0.08, alloy);
      m.position.y = y + 0.04; group.add(m); return m;
    };
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      tube(y + 0.105, y + (i ? 0.2 : 0.35), r + 0.001, r + 0.001, ink, a, Math.PI / 4);
      if (i < 2) {
        const nozzle = bell(0.037);
        nozzle.position.x = 0.069 * Math.sin(a); nozzle.position.z = 0.069 * Math.cos(a);
      }
    }
    bell(0.034);
    if (i === 0) {
      const map = canvasTex(128, 512, g => {
        g.fillStyle = '#bf3424'; g.font = 'bold 116px sans-serif'; g.textAlign = 'center';
        ['U', 'S', 'A'].forEach((letter, j) => g.fillText(letter, 64, 130 + j * 148));
      });
      for (let j = 0; j < 4; j++) {
        const a = j * Math.PI / 2, m = new THREE.Mesh(new THREE.PlaneGeometry(0.081, 0.34), new THREE.MeshBasicMaterial({ map, transparent: true }));
        m.position.set(Math.sin(a) * 0.111, -0.56, Math.cos(a) * 0.111); m.rotation.y = a; group.add(m);
      }
    }
    if (i === 2) {
      tube(0.8, 0.9, r, 0.043, enamel); tube(0.9, 0.975, 0.043, 0.043, alloy);
      tube(0.975, 1.055, 0.043, 0.012, enamel); tube(1.055, 1.2, 0.009, 0.004, enamel);
    }
    stages.push(group); root.add(group);
  }
  const fire = new THREE.Group();
  for (const [radius, length, color] of [[0.106, 1.3, 0xff6a13], [0.087, 0.86, 0xffd134], [0.072, 0.5, 0xffffe8]]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(radius, length, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.rotation.x = Math.PI; flame.position.y = -length / 2; fire.add(flame);
  }
  fire.visible = false; root.add(fire); root.userData = { stages, fire };
  return root;
}
