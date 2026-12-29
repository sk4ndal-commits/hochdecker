// The extra bit identifies window pixels in a hull painter's RGB result.
// Store the mask in the opaque skin's unused alpha channel.
export const glass = rgb => rgb | 0x1000000;

export function glaze(material, pixels, width, height) {
  // A thin gasket inside each pane. Wrap around the hull's texture seam.
  const row = width * 4;
  for (let y = 1; y < height - 1; y++) for (let x = 0; x < width; x++) {
    const i = y * row + x * 4 + 3;
    if (pixels[i]) continue;
    if (pixels[i - row] || pixels[i + row] || pixels[i + (x ? -4 : row - 4)] || pixels[i + (x === width - 1 ? 4 - row : 4)]) {
      pixels[i - 3] = 8; pixels[i - 2] = 12; pixels[i - 1] = 15;
    }
  }
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(0.12, roughnessFactor, diffuseColor.a);
      diffuseColor.a = 1.0;
    `);
  };
}

// Stations along the fuselage in metres. Keep joints clear of the insignia.
// Hatch centres are [z, y], the smaller red triangle sits below the canopy.
const panels = {
  trainer:    { seams: [-0.205, 0.19] },
  bush:       { seams: [-0.22, 0.28] },
  beaver:     { seams: [-0.268, 0.29, 0.62] },
  glider:     { seams: [-0.09, 0.26] },
  bipe:       { seams: [-0.18, 0.25] },
  aero:       { seams: [-0.16, 0.26] },
  jet:        { seams: [-0.54, -0.105, 0.43, 0.61], hatch: [-0.35, 0.012] },
  mustang:    { seams: [-0.327, -0.13, 0.235, 0.51], hatch: [-0.21, 0] },
  storch:     { seams: [-0.221, 0.245, 0.53] },
  f16:        { seams: [-0.63, -0.14, 0.36, 0.63], hatch: [-0.24, 0.033], warning: -0.39 },
  tomcat:     { seams: [-0.63, -0.185, 0.09, 0.48], hatch: [-0.335, 0.021], warning: -0.485 },
  a10:        { seams: [-0.57, -0.18, 0.11, 0.48], hatch: [-0.295, 0.012], warning: -0.415 },
  harrier:    { seams: [-0.58, -0.182, 0.08, 0.4], hatch: [-0.505, 0.012], warning: -0.39 },
  enterprise: { seams: [-0.636, -0.331, 0.389, 0.515], hatch: [-0.258, 0.001] },
  sca:        { seams: [-1.052, -0.655, -0.215, 0.235, 0.61, 0.88] },
  learjet:    { seams: [-0.62, 0.17, 0.42] },
  g650:       { seams: [-0.86, 0.26, 0.6] },
  pc12:       { seams: [-0.39, 0.33, 0.6] },
  heli:       { seams: [-0.115, 0.082] },
  huey:       { seams: [-0.195, 0.118, 0.23], hatch: [0.17, -0.013] },
};

export function shade(c, k) {
  return ((c >> 16) * k << 16) | ((c >> 8 & 255) * k << 8) | (c & 255) * k;
}

export function skin(id, paint) {
  if (!panels[id]) return paint;
  const { seams, hatch, warning } = panels[id];
  return p => {
    const c = paint(p);
    if (c > 0xffffff) return c;
    const x = Math.abs(p[0]), y = p[1], z = p[2];
    if (warning && Math.abs(z - warning) < 0.018 && x > 0.02) {
      const h = y - 0.017, d = h * 0.58 - Math.abs(z - warning);
      if (h > 0 && h < 0.023 && d > 0) return d < 0.0035 || h > 0.019 ? 0xb33827 : 0xe2d7b6;
    }
    if (hatch && x > 0.025) {
      const u = Math.abs(z - hatch[0]), v = Math.abs(y - hatch[1]);
      const edge = Math.abs(Math.max(u - 0.029, v - 0.014));
      if (edge < 0.0025) return shade(c, 0.77 + edge * 92);
      if (u < 0.004 && v < 0.0018) return shade(c, 0.72);
    }
    if (id === 'enterprise' && z > -0.27 && z < 0.382 && y > 0.038 && Math.abs((z + 0.27) % 0.109 - 0.054) < 0.0018) return shade(c, 0.89);
    for (const station of seams) if (Math.abs(z - station) < 0.0018) return shade(c, 0.83);
    return c;
  };
}

// Alternating facets suggest the overlapping metal petals around a nozzle.
// The same treatment picks out the ribs of the quad's motor cans.
export function fluted(top, bottom, length, material, open = true) {
  const segments = 48, row = segments + 1, pattern = [0.33, 1, 0.84];
  const geo = new THREE.CylinderGeometry(top, bottom, length, segments, 1, open);
  const color = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
  for (let i = 0; i < color.count; i++) {
    const k = i < 2 * row ? pattern[(i % row) % pattern.length] : 0.86;
    color.setXYZ(i, k, k, k);
  }
  geo.setAttribute('color', color);
  const metal = material.clone();
  metal.vertexColors = true;
  return new THREE.Mesh(geo, metal);
}
