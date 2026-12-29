// Builds the aircraft in code: lofted fuselages, wings with real aerofoil sections and moving control surfaces.
import { fluted, glass, glaze, shade, skin } from './finish.js';
import { rot } from './physics.js';
import { SCALE, detailScale, saturn } from './scale.js';
import { PRIVATE, detailPrivate } from './private.js';
import { modelById } from './models.js';
import { hue, canvasTex } from './core.js';
import { MIL_LOOKS, huey } from './military.js';

const RAD = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z);
const solid = (color, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color: hue(color), roughness, metalness, side: THREE.DoubleSide, envMapIntensity: 0.5 });
const rubber = solid(0x1b1c1e, 0.9), metal = solid(0xc2c6ca, 0.28, 0.9), carbon = solid(0x1d1f22, 0.35);
const cast = o => { o.traverse(m => { if (m.isMesh && !m.material.transparent) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

// Skin a list of closed rings. color([x, y, z]) paints it: every texel of a small texture asks for its colour, so edges stay crisp.
function loft(rings, color, TH = 256, TW = 256) {
  const n = rings[0].length, m = rings.length, pos = [], uv = [], idx = [];
  const mid = r => r.reduce((a, q) => a.add(V(...q)), V(0, 0, 0)).multiplyScalar(1 / n), c0 = mid(rings[0]), c1 = mid(rings[m - 1]), axis = c1.clone().sub(c0);
  const turn = rings[m >> 1].reduce((a, q, j, r) => a.add(V(...q).cross(V(...r[(j + 1) % n]))), V(0, 0, 0)).dot(axis) > 0; // which way round the rings run, so every face points outwards
  rings.forEach((r, i) => { for (let j = 0; j <= n; j++) { pos.push(...r[j % n]); uv.push(j / n, i / (m - 1)); } });
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + 1, c = a + n + 1; turn ? idx.push(a, b, c, b, c + 1, c) : idx.push(a, c, b, b, c, c + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal; // smooth across the seam
  for (let i = 0; i < m; i++) { const a = i * (n + 1), b = a + n, v = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  const P = Array.from(g.attributes.position.array), NN = Array.from(N.array);
  for (const [i, s] of [[0, 1], [m - 1, -1]]) { // flat end caps
    const r = rings[i], c = i ? c1.toArray() : c0.toArray(), nn = axis.clone().normalize().multiplyScalar(-s), at = P.length / 3;
    P.push(...c); uv.push(0.25, i ? 1 : 0); for (let j = 0; j <= n; j++) { P.push(...r[j % n]); uv.push(j / n, i ? 1 : 0); }
    for (let j = 0; j < n + 2; j++) NN.push(nn.x, nn.y, nn.z);
    for (let j = 0; j < n; j++) (s > 0) === turn ? idx.push(at, at + 2 + j, at + 1 + j) : idx.push(at, at + 1 + j, at + 2 + j);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  let hasGlass = false;
  const px = new Uint8Array(TW * TH * 4), q = [0, 0, 0];
  for (let y = 0; y < TH; y++) {
    const v = y / (TH - 1) * (m - 1), i = Math.min(m - 2, Math.floor(v)), fv = v - i, A = rings[i], B = rings[i + 1];
    for (let x = 0; x < TW; x++) {
      const u = (x + 0.5) / TW * n, j = Math.floor(u) % n, j2 = (j + 1) % n, fu = u - Math.floor(u);
      for (let k = 0; k < 3; k++) q[k] = (A[j][k] * (1 - fu) + A[j2][k] * fu) * (1 - fv) + (B[j][k] * (1 - fu) + B[j2][k] * fu) * fv;
      const c = color(q), o = (y * TW + x) * 4; px[o] = c >> 16; px[o + 1] = c >> 8 & 255; px[o + 2] = c & 255; px[o + 3] = c > 0xffffff ? 0 : 255;
      if (c > 0xffffff) hasGlass = true;
    }
  }
  const t = new THREE.DataTexture(px, TW, TH, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.38, envMapIntensity: 0.5 });
  if (hasGlass) glaze(mat, px, TW, TH);
  return new THREE.Mesh(g, mat);
}
// Fuselage from sections [z, half width, top, bottom, squareness], smoothly filled in between.
function body(sections, color, sub = 7, seg = 32, detail = 512) {
  const rings = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < sections.length - 1; i++) for (let k = 0; k < sub + (i === sections.length - 2 ? 1 : 0); k++) {
    const t = k / sub, S = [i - 1, i, i + 1, i + 2].map(j => sections[Math.max(0, Math.min(sections.length - 1, j))]);
    const z = S[1][0] + (S[2][0] - S[1][0]) * t, [w, top, bot, e] = [1, 2, 3, 4].map(m => cr(S[0][m], S[1][m], S[2][m], S[3][m], t));
    const cy = (top + bot) / 2, h = (top - bot) / 2, ring = [];
    for (let j = 0; j < seg; j++) { const a = j / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); ring.push([Math.sign(c) * Math.abs(c) ** (2 / e) * w, cy + Math.sign(s) * Math.abs(s) ** (2 / e) * h, z]); }
    rings.push(ring);
  }
  return loft(rings, color, detail, 512);
}
// Registration letters painted on the wing: on top of the right half, under the left half, as on full-size aircraft.
function letters(text, color, x0, x1, f0, f1) {
  const c = document.createElement('canvas'), W = 512, H = 128; c.width = W; c.height = H; const g = c.getContext('2d');
  g.font = '700 150px Barlow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.save(); g.translate(W / 2, H - 8); g.scale(Math.min(1.5, (W - 16) / g.measureText(text).width), 1); g.fillText(text, 0, 0); g.restore();
  const d = g.getImageData(0, 0, W, H).data;
  const at = (x, f, top) => {
    if (top !== x > 0) return false; const a = Math.abs(x); if (a < x0 || a > x1 || f < f0 || f > f1) return false;
    const u = (a - x0) / (x1 - x0), v = (f - f0) / (f1 - f0); return d[((Math.min(H - 1, Math.floor(v * H))) * W + Math.min(W - 1, Math.floor(u * W))) * 4 + 3] > 110;
  };
  at.color = color; return at;
}
// Wing piece between spans x0..x1 and chord fractions a..b, with its hinge line at the origin.
function foil({ sweep = 0, res = 256, x0, x1, a, b, chord, tip = chord, span, hinge = 0.75, thick = 0.12, camber = 0, color, steps = 10, decal = null, ribs = 9, panels = false }) {
  const rings = [], y = (f, s) => s * thick * 5 * (0.2969 * Math.sqrt(f) - 0.126 * f - 0.3516 * f * f + 0.2843 * f ** 3 - 0.1036 * f ** 4) + camber * 4 * f * (1 - f);
  for (let i = 0; i <= steps; i++) {
    const x = x0 + (x1 - x0) * i / steps, u = Math.abs(x) / span, c = chord + (tip - chord) * u, ring = [], K = 12;
    for (let k = 0; k <= K; k++) { const f = a + (b - a) * (1 - Math.cos(k / K * Math.PI / 2)); ring.push([x, y(f, 1) * c, (f - hinge) * c + Math.abs(x) * sweep]); }
    for (let k = K; k >= 0; k--) { const f = a + (b - a) * (1 - Math.cos(k / K * Math.PI / 2)); ring.push([x, y(f, -1) * c - 0.0004, (f - hinge) * c + Math.abs(x) * sweep]); }
    rings.push(ring);
  }
  const mid = f => camber * 4 * f * (1 - f);
  return loft(rings, p => {
    const u = Math.abs(p[0]) / span, c = chord + (tip - chord) * u, pz = p[2] - Math.abs(p[0]) * sweep, f = pz / c + hinge, top = p[1] >= mid(f) * c - 2e-4;
    const mark = decal && decal(p[0], pz / chord + hinge, top); let k = mark ? decal.color ?? mark : color(u, top, f);
    if (panels) {
      // Inspection cover and leading-edge joint on metal wings.
      const d = Math.hypot((u - 0.82) * span, (f - 0.41) * c);
      if (top && Math.abs(d - 0.014) < 0.002) return shade(k, 0.69);
      return Math.abs(f - 0.16) < 0.005 || Math.abs(u - 0.735) < 0.003 ? shade(k, 0.84) : k;
    }
    // covering film shows the ribs and spar underneath as faint lines
    const rib = Math.abs(u * ribs - Math.round(u * ribs)) / ribs * span < 0.0022 || Math.abs(f - 0.3) * c < 0.0016;
    return rib ? shade(k, 0.93) : k;
  }, decal ? 512 : res, res);
}
function rod(a, b, r, mat = metal, r2 = r, segments = 10) {
  const A = V(...a), B = V(...b), d = B.clone().sub(A), m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), segments), mat);
  m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return m;
}
// A small bright lens with a soft halo. Parenting each light to its mounting
// surface keeps the navigation lights on the Tomcat's tips as the wings sweep.
const lens = canvasTex(64, 64, g => {
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [r, a] of [[0, 1], [0.19, 1], [0.25, 0.48], [0.55, 0.12], [1, 0]]) gradient.addColorStop(r, `rgba(255,255,255,${a})`);
  g.fillStyle = gradient; g.fillRect(0, 0, 64, 64);
});
function lamp(parent, x, y, z, color, size) {
  const light = new THREE.Sprite(new THREE.SpriteMaterial({ map: lens, color: hue(color), depthWrite: false, toneMapped: false }));
  light.scale.setScalar(size); light.position.set(x, y, z); parent.add(light);
  return light;
}
function wingLights(wing, parts, w, side) {
  const x = w.span / 2, sweep = w.sweep || 0;
  parts.tips.push(lamp(wing, side * (x + 0.003), 0, x * sweep - 0.45 * w.chord * w.taper, side < 0 ? 0xff2415 : 0x13ff65, 0.098));
  parts.strobes.push(lamp(wing, side * (x + 0.003), 0, x * sweep + 0.12 * w.chord * w.taper, 0xf2fbff, 0.14));
  const inner = x * 0.45, chord = w.chord * (1 + (w.taper - 1) * 0.45);
  parts.landing.push(lamp(wing, side * inner, 0, inner * sweep - chord * 0.75 - 0.003, 0xfff4ce, 0.11));
}
function helicopterLights(parts, tail, pod, span, y, z, beacon, nose) {
  for (const side of [-1, 1]) lamp(tail, side * span, y, z, side < 0 ? 0xff2415 : 0x13ff65, 0.075);
  parts.strobes = [lamp(tail, ...beacon, 0xf2fbff, 0.108)];
  parts.landing = [lamp(pod, ...nose, 0xfff4ce, 0.105)];
}

const brake = solid(0x777b7e, 0.43, 0.78), strut = solid(0x999e9e, 0.42, 0.52);
function wheel(parts, x, y, z, r, w, braked = false) {
  const g = new THREE.Group(), hub = r * (braked ? 0.405 : 0.5);
  const t = new THREE.Mesh(new THREE.TorusGeometry(r - w / 2, w / 2, 12, 26), rubber);
  const h = new THREE.Mesh(new THREE.CylinderGeometry(hub, hub, w * 0.76, 20), metal);
  if (braked) {
    // A recessed disc and a polished axle share the wheel's rotation.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w * 0.69, 28), brake);
    disc.rotation.z = Math.PI / 2;
    g.add(disc, rod([-w * 0.47, 0, 0], [w * 0.47, 0, 0], r * 0.15, strut));
  }
  // Off-centre hub bolt makes rotation visible from either side.
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.095, r * 0.095, w * 0.82, 8), carbon);
  bolt.rotation.z = Math.PI / 2; bolt.position.y = r * 0.31; g.add(bolt);
  parts.wheels.push({ hub: g, radius: r, rate: 0, rest: y + r });
  t.rotation.y = Math.PI / 2; h.rotation.z = Math.PI / 2; g.add(t, h); g.position.set(x, y + r, z); return g;
}
// The hub and axle move together. Shorten only the supporting rod, keeping
// its upper end fixed even on slanted legs and folding undercarriages.
function linkStrut(parts, rod, axle, top) {
  parts.wheels.at(-1).link = { rod, axle: V(...axle), top: V(...top), length: rod.geometry.parameters.height };
}
const legAxis = V(0, 1, 0), legVector = V(0, 0, 0);
function suspension(wheel, c, point) {
  if (!c.onGround && wheel.hub.position.y === wheel.rest) return;
  let travel = 0;
  if (c.onGround && !c.afloat) {
    // The contact solver already lets the spring sink into the terrain.
    // Move the wheel back up by that depth, leaving a little tyre squash.
    const r = rot(c.q, point), ground = c.ground(c.p[0] + r[0], c.p[2] + r[2]);
    travel = Math.max(0, Math.min(0.032, ground - c.p[1] - r[1] - 0.0015));
  }
  const link = wheel.link;
  if (link) {
    travel = Math.min(travel, Math.abs(link.top.y - link.axle.y) * 0.9);
    legVector.subVectors(link.top, link.axle); legVector.y -= travel;
    link.rod.position.copy(link.top).addScaledVector(legVector, -0.5);
    link.rod.scale.y = legVector.length() / link.length;
    link.rod.quaternion.setFromUnitVectors(legAxis, legVector.normalize());
  }
  wheel.hub.position.y = wheel.rest + travel;
}

function propeller(z, d, spinner, { blades = 2, blade = [0x1a1b1d, 0xe9eaea], cone } = {}) {
  const g = new THREE.Group(), spin = new THREE.Group(); g.position.z = z;
  for (let i = 0; i < blades; i++) { const s = i / blades * 2 * Math.PI, b = foil({ x0: 0.012, x1: d / 2, a: 0, b: 1, chord: 0.034, tip: 0.014, span: d / 2, thick: 0.13, hinge: 0.4, res: 32, steps: 6, color: u => u > 0.93 ? blade[1] : blade[0] }); b.rotation.x = -1.1; const a = new THREE.Group(); a.rotation.z = s; a.add(b); spin.add(a); }
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 12), solid(spinner, 0.25)); if (cone) { c.scale.set(cone[0] / 0.026, cone[0] / 0.026, cone[1] / 0.026); c.position.z = 0.02; } else c.scale.z = 1.5; spin.add(c);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(d / 2, 40), new THREE.MeshBasicMaterial({ color: 0x3a3d40, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  g.add(spin, disc); return { g, spin, disc };
}

// A control horn on a moving surface, and the servo rod that drives it.
const servo = solid(0x17191b, 0.6), wire = solid(0x9a9fa3, 0.35, 0.8);
function horn(surface, x, z, side = -1) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.018, 0.012), servo); m.position.set(x, side * 0.012, z + 0.008); surface.add(m); }
const X = new THREE.Vector3(1, 0, 0);
// Control surfaces turn about their hinge, which may be swept back.
const hinged = (sweep, side) => { const g = new THREE.Group(); g.userData.axis = V(1, 0, sweep * side).normalize(); return g; };
const turn = (o, a) => o.quaternion.setFromAxisAngle(o.userData.axis || X, a);

function halfWing(root, parts, spec, w, look, s, second) {
  const half = w.span / 2, sweep = w.sweep || 0, slot = spec.throws.flap || spec.throws.brake, tag = second ? '2' : '', th = look.thick;
  const g = new THREE.Group(); g.position.set(0, w.y + (look.lift || 0), w.z + w.chord * 0.5 - sweep * half * 0.42); g.rotation.z = s * w.dihedral * RAD;
  const o = { chord: w.chord, tip: w.chord * w.taper, span: half, thick: th, camber: w.camber ? 0.025 : 0, color: look.wing, sweep };
  g.add(foil({ ...o, x0: 0, x1: s * half, a: 0, b: 0.745, steps: 24, panels: look.jet || look.metal || spec.id === 'mustang', decal: !second && look.decal || look.reg && !second && letters(look.reg[0], look.reg[1], half * (look.regAt || [0.2, 0.68])[0], half * (look.regAt || [0.2, 0.68])[1], 0.2, 0.62) }));
  const cut = slot ? 0.5 : 0.12, tipCut = 0.95, still = (a, b, n) => g.add(foil({ ...o, x0: s * half * a, x1: s * half * b, a: 0.745, b: 1, steps: n, res: 128 }));
  if (spec.throws.flap && !second) { const f = hinged(sweep, s); f.add(foil({ ...o, x0: s * half * 0.08, x1: s * half * (cut - 0.01), a: 0.75, b: 1, res: 128 })); g.add(f); parts[s < 0 ? 'flapL' : 'flapR'] = f; horn(f, s * half * 0.28, half * 0.28 * sweep); still(0, 0.075, 2); }
  else still(0, cut - 0.01, 6);
  still(tipCut + 0.005, 1, 2);
  if (spec.throws.brake) { // airbrake blades that rise out of the wing
    const b = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(half * 0.2, 0.034, 0.003), metal); m.position.y = -0.017; b.add(m); b.position.set(s * half * 0.36, 0.012, -w.chord * 0.3); g.add(b); parts['brake' + (s < 0 ? 'L' : 'R')] = b;
  }
  const a = hinged(sweep, s); a.add(foil({ ...o, x0: s * half * cut, x1: s * half * tipCut, a: 0.75, b: 1, steps: 14 })); g.add(a); parts[(s < 0 ? 'ailL' : 'ailR') + tag] = a;
  const hx = s * half * (cut + tipCut) / 2, c = w.chord * (1 + (w.taper - 1) * (cut + tipCut) / 2), under = -c * th * 0.42, hz = Math.abs(hx) * sweep;
  if (!second || !spec.wing2) { horn(a, hx, hz); g.add(rod([hx, under - 0.006, hz - c * 0.34], [hx, -0.018, hz + 0.006], 0.0011, wire)); const sv = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.005, 0.026), servo); sv.position.set(hx, under - 0.001, hz - c * 0.36); g.add(sv); }
  root.add(g); return g;
}

function plane(spec, look) {
  const root = new THREE.Group(), parts = { wheels: [], tips: [], strobes: [], landing: [] }, w = spec.wing, half = w.span / 2;
  const hull = new THREE.Group(); hull.add(body(look.sections, skin(spec.id, look.hull), 7, 32, look.detail || (look.jet ? 1024 : 512))); root.add(hull);
  for (const s of [-1, 1]) {
    const wing = halfWing(root, parts, spec, w, look, s, false);
    wingLights(wing, parts, w, s);
    if (spec.variableSweep) {
      const pivot = new THREE.Group(); pivot.position.set(s * 0.15, w.y, 0);
      wing.position.sub(pivot.position); pivot.add(wing); root.add(pivot);
      parts[s > 0 ? 'rightWing' : 'leftWing'] = pivot;
    }
    if (spec.wing2) halfWing(root, parts, spec, spec.wing2, look, s, true);
    if (look.strut) { const x = s * half * 0.5, y = w.y + Math.sin(w.dihedral * RAD) * half * 0.5; for (const z of look.strut) root.add(rod([s * 0.05, spec.belly + 0.03, -0.02], [x, y, z], 0.006, solid(look.strutColor))); }
    if (spec.wing2) { // struts and rigging between the wings
      const t = spec.wing2, x = s * half * 0.74, y0 = w.y + 0.006 + Math.abs(x) * Math.sin(w.dihedral * RAD), y1 = t.y - 0.002, c = solid(look.strutColor, 0.4);
      for (const z of [-0.045, 0.06]) { root.add(rod([x, y0, w.z + z], [x, y1, t.z + z], 0.0045, c), rod([s * 0.045, 0.055, z - 0.03], [s * 0.075, y1, t.z + z], 0.004, c)); }
      root.add(rod([s * 0.06, -0.03, 0], [x, y1, t.z], 0.0009, wire), rod([s * 0.075, y1, t.z], [x, y0, w.z], 0.0009, wire));
    }
  }
  // tail
  const tail = new THREE.Group(), t = spec.tail, f = spec.fin, tc = Math.sqrt(t.area / t.ar), ts = t.area / tc / 2, fh = Math.sqrt(f.area * f.ar) * 1.05, fc = f.area / fh, base = f.base ?? t.y;
  parts.elevs = [];
  if (spec.variableSweep) {
    // Tomcat stabilators turn as whole panels on outboard pivots. The engine
    // fairings reach x = ±0.202 m, including the flared nozzle rims.
    for (const side of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(side * 0.208, -0.02, t.z);
      e.add(foil({ x0: 0, x1: side * 0.24, span: 0.24, chord: 0.245, tip: 0.107,
        sweep: 0.41, thick: 0.068, hinge: 0.48, a: 0, b: 1, color: look.tail }));
      tail.add(e, rod([side * 0.19, -0.02, t.z], e.position.toArray(), 0.009, metal));
      parts.elevs.push(e);
    }
  } else if (!spec.orbiter) { // the shuttle uses elevons
    const st = { chord: tc * 1.15, tip: tc * 0.85, span: ts, thick: 0.07, hinge: 0.6, color: look.tail, sweep: t.sweep || 0, res: 128 };
    const stab = new THREE.Group(); stab.position.set(0, t.y, t.z + tc * 0.35 - (t.sweep || 0) * ts * 0.4);
    for (const s of [-1, 1]) {
      stab.add(foil({ ...st, x0: 0, x1: s * ts, a: 0, b: 0.595 }));
      const e = hinged(t.sweep || 0, s);
      e.add(foil({ ...st, x0: s * 0.02, x1: s * ts, a: 0.6, b: 1 }));
      stab.add(e); parts.elevs.push(e);
      if (s > 0) horn(e, 0.03, 0.03 * (t.sweep || 0));
    }
    tail.add(stab);
  }
  const fs = f.sweep || 0, fin = new THREE.Group(), fo = { chord: fc * 1.3, tip: fc * 0.75, span: fh, thick: 0.07, hinge: 0.55, color: look.fin, sweep: fs, res: 128 }; fin.position.set(0, base, f.z + fc * 0.35 - fs * fh * 0.4); fin.rotation.z = Math.PI / 2;
  fin.add(foil({ ...fo, x0: 0, x1: fh, a: 0, b: 0.545 })); parts.rud = hinged(fs, 1); parts.rud.add(foil({ ...fo, x0: 0.005, x1: fh, a: 0.55, b: 1 })); horn(parts.rud, 0.03, 0.03 * fs, 1); fin.add(parts.rud); tail.add(fin);
  if (look.twin) {
    fin.position.x = look.twin;
    if (spec.variableSweep) fin.position.z -= 0.125; // attach both fins ahead of the nozzles
    const left = fin.clone(); left.position.x = -look.twin; tail.add(left); parts.rudL = left.children[1];
    if (spec.variableSweep) { fin.rotation.z -= 0.16; left.rotation.z += 0.16; }
  }
  if (f.base === undefined && !look.jet) { const z = t.z + tc * 0.35; tail.add(rod([0.022, t.y - 0.004, z - 0.24], [0.03, t.y - 0.02, z + 0.008], 0.0012, wire), rod([-0.022, t.y + 0.01, z - 0.24], [-0.013, t.y + 0.03, f.z + fc * 0.35 + 0.008], 0.0012, wire)); }
  root.add(tail);
  // undercarriage
  const gear = new THREE.Group(), [r1, r2, rw] = look.wheels;
  parts.legs = [];
  if (look.floats) pontoons(root, parts, spec, look);
  spec.wheels.forEach(([x, y, z, steer]) => {
    if (look.floats) { gear.add(wheel(parts, x, y, z, steer ? r2 : r1, rw, !steer)); return; }
    if (look.retract && z < 0.5) { // folds away in flight: main legs inwards into the wing, or backwards into the fuselage
      const r = steer ? r2 : r1, top = steer ? spec.belly + 0.045 : look.retract === 'in' ? w.y : Math.max(w.y, -0.02) - 0.02, leg = new THREE.Group(); leg.position.set(x, top, z);
      const axle = [steer ? 0 : -Math.sign(x) * rw * 0.75, y - top + r, 0];
      const sleeve = axle.map(a => a * 0.65);
      const hub = wheel(parts, 0, y - top, 0, r, rw, !steer);
      hub.add(rod([-rw * 0.8, 0, 0], [rw * 0.8, 0, 0], 0.004, metal));
      const piston = rod(axle, sleeve, 0.005, metal);
      leg.add(hub, piston, rod(sleeve, [0, 0, 0], 0.009, strut));
      linkStrut(parts, piston, axle, sleeve);
      leg.userData = { axis: steer || look.retract === 'back' ? 'x' : 'z', to: steer || look.retract === 'back' ? -1.62 : -Math.sign(x) * 1.55, hide: look.retract === 'back' || !!steer, z, aft: !steer && !look.jet && z < 0 ? 0.1 : 0 }; parts.legs.push(leg); gear.add(leg); return;
    }
    if (look.sunk) { gear.add(steer ? rod([0, y + 0.012, z - 0.05], [0, y + 0.004, z + 0.02], 0.004, carbon) : wheel(parts, x, y, z, r1, rw)); return; }
    const small = steer !== 0, q = small ? r2 : r1;
    const hub = wheel(parts, x, y, z, q, rw * (small ? 0.6 : 1));
    const axle = [x * 0.9, y + q, z], top = [x * 0.25, small && z > 0 ? t.y : spec.belly + 0.02, z + (small && z > 0 ? -0.05 : 0)];
    const support = rod(axle, top, look.longLegs ? 0.007 : 0.005);
    gear.add(hub, support); linkStrut(parts, support, axle, top);
    if (!small) hub.add(rod([0, 0, 0], [-x * 0.12, 0, 0], 0.005));
    else if (z < 0) hub.add(rod([0.018, 0, 0], [-0.018, 0, 0], 0.004));
  });
  root.add(gear);
  if (spec.motor && !look.jet) {
    const z0 = look.sections[0][0], p = propeller(z0 - 0.022, spec.motor.prop, look.spinner, look); root.add(p.g); Object.assign(parts, { spin: p.spin, disc: p.disc });
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.024, 20), metal); can.rotation.x = Math.PI / 2; can.position.z = z0 - 0.004; hull.add(can);
    if (look.radial) for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, c = rod([Math.cos(a) * 0.022, Math.sin(a) * 0.022, z0 + 0.016], [Math.cos(a) * 0.056, Math.sin(a) * 0.056, z0 + 0.016], 0.0105, metal); hull.add(c); for (const k of [0.034, 0.042, 0.05]) hull.add(rod([Math.cos(a) * k, Math.sin(a) * k, z0 + 0.016], [Math.cos(a) * (k + 0.002), Math.sin(a) * (k + 0.002), z0 + 0.016], 0.013, carbon)); }
    else for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 10), solid(0x08090a, 0.95)); e.scale.set(1.15, 0.75, 0.5); e.position.set(s * look.sections[1][1] * 0.55, 0.012, look.sections[1][0] - 0.004); hull.add(e); }
  }
  hull.add(rod([0.012, look.jet ? 0.03 : 0.0, 0.3], [0.012, look.jet ? 0.1 : 0.075, 0.36], 0.0008, carbon)); // receiver aerial
  if (look.pilot) { // open cockpit
    const [y, z] = look.pilot, head = new THREE.Mesh(new THREE.SphereGeometry(0.024, 18, 14), solid(0x5a3b22, 0.7)); head.position.set(0, y + 0.026, z); const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.011, 0.01), solid(0x14181b, 0.15)); goggles.position.set(0, y + 0.029, z - 0.021);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.005, 10, 28), solid(0x2a1c12, 0.7)); rim.rotation.x = Math.PI / 2; rim.scale.y = 1.35; rim.position.set(0, y, z); const hole = new THREE.Mesh(new THREE.CircleGeometry(0.036, 28), solid(0x0b0b0b, 1)); hole.rotation.x = -Math.PI / 2; hole.scale.y = 1.35; hole.position.set(0, y - 0.001, z);
    const screen = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.032, 18, 1, true, Math.PI * 0.62, Math.PI * 0.76), new THREE.MeshStandardMaterial({ color: 0xaebfc8, transparent: true, opacity: 0.35, roughness: 0.09, side: THREE.DoubleSide })); screen.position.set(0, y + 0.014, z - 0.012); hull.add(head, goggles, rim, hole, screen);
  }
  if (look.exhaust) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) hull.add(rod([s * 0.046, 0.03, -0.31 + i * 0.024], [s * 0.06, 0.024, -0.3 + i * 0.024], 0.0058, solid(0x3b2f28, 0.5, 0.7)));
  if (look.scoop) { hull.add(body([[-0.02, 0.03, -0.062, -0.1, 2.6], [0.03, 0.036, -0.058, -0.114, 2.6], [0.16, 0.034, -0.056, -0.11, 2.6], [0.32, 0.016, -0.045, -0.062, 2.3]], p => p[2] < -0.016 ? 0x07080a : look.scoop)); }
  if (look.slat) for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(0, w.y + 0.012, w.z - w.chord * 0.27); g.rotation.set(0.24, 0, s * w.dihedral * RAD); g.add(foil({ x0: s * 0.09, x1: s * half * 0.97, a: 0, b: 1, chord: 0.04, span: half, thick: 0.13, camber: 0.09, hinge: 0.5, res: 64, color: () => look.slat })); for (const k of [0.2, 0.4, 0.6, 0.8]) g.add(rod([s * half * k, 0, 0.0], [s * half * k, -0.006, 0.05], 0.0022, solid(look.slat))); root.add(g); }
  if (look.strake) for (const s of [-1, 1]) { const g = foil({ x0: 0, x1: s * 0.13, a: 0, b: 1, chord: 0.46, tip: 0.03, span: 0.13, thick: 0.035, hinge: 1, res: 64, color: (u, top) => top ? 0x6b747b : 0x949ca1 }); g.position.set(0, w.y + 0.001, w.z - 0.12); root.add(g); }
  if (look.ventral) for (const s of [-1, 1]) { const g = foil({ x0: 0, x1: 0.075, a: 0, b: 1, chord: 0.12, tip: 0.075, span: 0.075, sweep: 0.3, thick: 0.05, hinge: 0.5, res: 32, color: () => 0x949ca1 }); g.position.set(s * 0.035, -0.045, 0.47); g.rotation.z = s > 0 ? -1.15 : -1.99; root.add(g); }
  if (look.rails) for (const s of [-1, 1]) root.add(rod([s * half, w.y, w.z + 0.19], [s * half, w.y, w.z + 0.4], 0.0055, solid(0x949ca1)));
  if (look.intake) { hull.add(body([[-0.33, 0.044, -0.05, -0.098, 2.8], [-0.2, 0.048, -0.045, -0.104, 2.8], [0.1, 0.05, -0.04, -0.094, 2.6], [0.42, 0.03, -0.035, -0.06, 2.3]], p => p[2] < -0.326 ? 0x07080a : 0x7d868c)); const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), solid(0x050607, 1)); m.scale.set(0.038, 0.019, 1); m.position.set(0, -0.074, -0.3315); hull.add(m); }
  // All exhaust faces on one aircraft share the same engine-speed colour.
  if (look.jet && spec.motor) {
    const map = canvasTex(128, 128, g => {
      const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [at, color] of [[0, '#888'], [0.38, '#bbb'], [0.75, '#fff'], [0.91, '#eee'], [1, '#666']]) glow.addColorStop(at, color);
      g.fillStyle = glow; g.fillRect(0, 0, 128, 128);
    });
    parts.hot = new THREE.MeshBasicMaterial({ color: 0x120a06, map });
  }
  if (PRIVATE[spec.id]) detailPrivate(root, parts, spec, look, { body, foil, rod, solid, metal });
  else if (SCALE[spec.id]) {
    detailScale(root, parts, spec, { body, rod, solid, metal, carbon });
    if (spec.payload) {
      const shuttle = buildCraft(modelById(spec.payload));
      for (const light of [...shuttle.userData.strobes, ...shuttle.userData.landing]) light.visible = false;
      shuttle.position.set(0, 0.277, -0.053);
      for (const leg of shuttle.userData.legs) leg.visible = false;
      root.add(shuttle); parts.shuttle = shuttle;
    }
  } else if (look.jet) { // air intakes beside the fuselage and the hot nozzle
    const [ny, nz, nr] = look.nozzle || [0.012, 0.69, 0.04];
    if (!look.intake) for (const s of [-1, 1]) { const i = body([[-0.2, 0.03, 0.036, -0.04, 3.4], [-0.1, 0.032, 0.038, -0.042, 3.2], [0.12, 0.026, 0.03, -0.036, 2.8], [0.36, 0.006, 0.012, -0.014, 2.4]], p => p[2] < -0.197 ? 0x07080a : look.trunk); i.position.set(s * 0.056, 0, -0.01); i.rotation.y = -s * 0.05; hull.add(i); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.062), solid(0x050607, 1)); m.position.set(s * 0.066, -0.002, -0.2125); hull.add(m); }
    const n = fluted(nr, nr * 0.85, 0.07, solid(0x77716b, 0.37, 0.8)); n.rotation.x = -Math.PI / 2; n.position.set(0, ny, nz); hull.add(n);
    const hot = new THREE.Mesh(new THREE.CircleGeometry(nr * 0.9, 28), parts.hot); hot.position.set(0, ny, nz - 0.01); hull.add(hot);
  }
  root.userData = parts; return cast(root);
}

// Amphibious floats: a deep forebody up to the step, a shallower afterbody with a water rudder, and the struts that carry them.
function pontoons(root, parts, spec, look) {
  const { x: fx, y: keel, step } = spec.floats, frame = solid(look.strutColor, 0.4), deck = keel + 0.084;
  const paint = p => p[1] > deck - 0.007 ? 0x5c6467 : p[1] < keel + 0.044 ? look.floats : Math.abs(p[1] - keel - 0.049) < 0.005 ? look.line : 0xd3d8d8;
  parts.waterRudders = [];
  for (const s of [-1, 1]) {
    const f = new THREE.Group(); f.position.x = s * fx;
    f.add(body([[-0.52, 0.008, deck - 0.016, deck - 0.034, 2], [-0.48, 0.027, deck - 0.004, keel + 0.028, 2.2], [-0.36, 0.041, deck, keel + 0.005, 2.6], [-0.15, 0.044, deck, keel, 2.8], [step, 0.044, deck, keel, 2.8]], paint, 5, 24, 256),
      body([[step - 0.002, 0.043, deck - 0.0005, keel + 0.016, 2.8], [0.25, 0.037, deck - 0.002, keel + 0.024, 2.6], [0.44, 0.022, deck - 0.006, keel + 0.038, 2.4], [0.52, 0.009, deck - 0.01, keel + 0.05, 2.2]], paint, 5, 24, 256));
    const blade = new THREE.Group(), plate = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.062, 0.034), metal);
    plate.position.set(0, -0.026, 0.02); blade.add(plate, rod([0, 0.012, 0], [0, -0.05, 0], 0.003, carbon));
    blade.position.set(0, deck - 0.018, 0.522); f.add(blade); parts.waterRudders.push(blade);
    for (const z of [-0.32, 0.3]) f.add(rod([0, deck, z], [0, deck + 0.012, z], 0.004, metal)); // mooring cleats
    root.add(f);
    const lower = z => [s * (fx - 0.012), deck, z], upper = z => [s * 0.05, spec.belly + 0.012, z];
    root.add(rod(upper(-0.19), lower(-0.24), 0.006, frame), rod(upper(0.12), lower(0.15), 0.006, frame), rod(upper(0.1), lower(-0.2), 0.0035, frame));
  }
  for (const z of [-0.24, 0.15]) root.add(rod([-fx, deck - 0.004, z], [fx, deck - 0.004, z], 0.0055, frame));
}

function quadcopter(spec) {
  const root = new THREE.Group(), R = spec.rotor, A = R.arm, parts = { props: [] }, frame = new THREE.Group(), pack = new THREE.Group();
  const plate = (w, h, d, y, m = carbon) => { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); p.position.y = y; frame.add(p); return p; };
  plate(0.062, 0.004, 0.19, 0); plate(0.058, 0.003, 0.17, 0.034); for (const x of [-0.024, 0.024]) for (const z of [-0.07, -0.02, 0.03, 0.075]) frame.add(rod([x, 0, z], [x, 0.034, z], 0.0028, solid(0xa81f1a, 0.35, 0.6)));
  for (let i = 0; i < 3; i++) plate(0.036, 0.0016, 0.036, 0.009 + i * 0.008, solid(0x16321f, 0.5)); // the electronics between the plates
  const batt = plate(0.04, 0.034, 0.105, 0.054, solid(0x23272b, 0.6)); batt.position.z = 0.012; const label = plate(0.0405, 0.018, 0.06, 0.054, solid(0xe9ab17, 0.5)); label.position.z = 0.012; for (const z of [-0.022, 0.046]) plate(0.044, 0.038, 0.012, 0.054, solid(0x111213, 0.95)).position.z = z;
  const cam = new THREE.Group(); cam.position.set(0, 0.018, -0.093); cam.rotation.x = spec.tilt;
  const cb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.018), servo), lens = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.014, 20), solid(0x0b1c2a, 0.08)); lens.rotation.x = Math.PI / 2; lens.position.z = -0.014;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0009, 6, 24), strut);
  bezel.position.z = -0.021; cam.add(cb, lens, bezel); frame.add(cam);
  for (const s of [-1, 1]) frame.add(rod([s * 0.018, 0.034, 0.085], [s * 0.045, 0.095, 0.125], 0.0016, carbon));
  root.add(frame);
  parts.strobes = [lamp(frame, 0, 0.035, 0.085, 0xf2fbff, 0.07)];
  parts.landing = [lamp(frame, 0, -0.003, -0.095, 0xfff4ce, 0.055)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const arm = new THREE.Group(); arm.add(rod([x * 0.02, 0, z * 0.03], [x * A, 0, z * A], 0.0085, carbon, 0.0065)); const m = fluted(0.0155, 0.0155, 0.02, metal, false); m.position.set(x * A, 0.016, z * A); const foot = rod([x * A * 0.73, 0, z * A * 0.73], [x * 0.12, -0.066, z * 0.12], 0.004, carbon); arm.add(m, foot);
    if (z < 0) lamp(arm, x * A * 0.8, -0.01, z * A * 0.8, x < 0 ? 0xff2415 : 0x13ff65, 0.055);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.004, 0.008), new THREE.MeshBasicMaterial({ color: z < 0 ? 0xf4f6f4 : 0xe0241a })); led.position.set(x * A * 0.8, -0.008, z * A * 0.8); led.rotation.y = -x * z * 0.78; arm.add(led);
    const p = new THREE.Group(); p.position.set(x * A, R.y - 0.004, z * A); for (let i = 0; i < 3; i++) { const b = foil({ x0: 0.008, x1: R.r, a: 0, b: 1, chord: 0.026, tip: 0.014, span: R.r, thick: 0.1, hinge: 0.4, res: 16, steps: 5, color: () => z < 0 ? 0xc4481c : 0x2b2e31 }); b.rotation.x = 0.17; const g = new THREE.Group(); g.rotation.y = i * 2.094; g.add(b); p.add(g); } arm.add(p);
    const d = new THREE.Mesh(new THREE.CircleGeometry(R.r, 36), new THREE.MeshBasicMaterial({ color: 0x33373a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); d.rotation.x = -Math.PI / 2; d.position.copy(p.position); arm.add(d); parts.props.push({ p, d, s: x * z }); root.add(arm);
  }
  root.userData = parts; return cast(root);
}

const LOOKS = {
  trainer: {
    reg: ['D-EHTR', 0x1d2f45], thick: 0.13, lift: 0.004, wheels: [0.036, 0.032, 0.024], spinner: 0xb3261e,
    sections: [[-0.37, 0.03, 0.03, -0.03, 2], [-0.35, 0.044, 0.042, -0.046, 2.3], [-0.24, 0.052, 0.052, -0.058, 3.2], [-0.15, 0.055, 0.058, -0.06, 3.6], [-0.07, 0.055, 0.106, -0.06, 4], [0.14, 0.053, 0.104, -0.06, 4], [0.24, 0.046, 0.062, -0.052, 3.4], [0.5, 0.028, 0.045, -0.022, 3], [0.87, 0.009, 0.03, 0.004, 2.6]],
    hull: p => p[1] > 0.022 && p[1] < 0.092 && p[2] > -0.135 && p[2] < 0.13 && !(Math.abs(p[2] - 0.0) < 0.008) ? glass(0x14191d) : p[1] < -0.012 - p[2] * 0.02 ? 0xb3261e : 0xeeeeea,
    wing: (u, top, f) => top ? (u > 0.86 ? 0xb3261e : u > 0.835 ? 0x1d2f45 : 0xeeeeea) : (u > 0.76 ? 0x1d2f45 : 0xeeeeea),
    tail: (u, top) => top ? (u > 0.6 ? 0xb3261e : 0xeeeeea) : 0x1d2f45, fin: u => u > 0.55 ? 0xb3261e : u > 0.45 ? 0x1d2f45 : 0xeeeeea,
  },
  bush: {
    reg: ['D-MBSH', 0x17181a], thick: 0.14, lift: 0.004, wheels: [0.066, 0.02, 0.055], spinner: 0x222222, strut: [-0.09, 0.07], strutColor: 0xe9ab17,
    sections: [[-0.37, 0.036, 0.034, -0.036, 2], [-0.34, 0.058, 0.05, -0.062, 2.3], [-0.22, 0.066, 0.06, -0.078, 3], [-0.15, 0.067, 0.066, -0.08, 3.5], [-0.07, 0.066, 0.124, -0.08, 4], [0.16, 0.062, 0.124, -0.076, 4], [0.32, 0.05, 0.076, -0.056, 3.2], [0.6, 0.03, 0.054, -0.02, 2.8], [0.96, 0.009, 0.036, 0.008, 2.5]],
    hull: p => p[1] > 0.03 && p[1] < 0.112 && p[2] > -0.14 && p[2] < 0.24 && Math.abs(p[2] - 0.02) > 0.008 && p[1] > 0.03 + Math.max(0, p[2] - 0.12) * 0.3 ? glass(0x14191d) : Math.abs(p[1] - (0.004 + Math.max(0, p[2]) * 0.03)) < 0.0085 && p[2] > -0.3 ? 0x17181a : 0xe9ab17,
    wing: (u, top, f) => top ? (Math.abs(f - 0.16) < 0.035 && u > 0.1 ? 0x17181a : 0xe9ab17) : 0xe9ab17,
    tail: () => 0xe9ab17, fin: u => 0xe9ab17,
  },
  beaver: {
    reg: ['C-FBVR', 0x1c2b27], thick: 0.14, lift: 0.004, wheels: [0.03, 0.022, 0.02], spinner: 0xb9bdc0, strut: [-0.07], strutColor: 0xd3d8d8, floats: 0x1e5647, line: 0xe08a2c,
    sections: [[-0.39, 0.05, 0.05, -0.052, 2], [-0.37, 0.068, 0.068, -0.071, 2], [-0.27, 0.071, 0.073, -0.078, 2.2], [-0.19, 0.067, 0.072, -0.082, 3], [-0.13, 0.067, 0.084, -0.083, 3.6], [-0.06, 0.067, 0.134, -0.083, 4], [0.16, 0.065, 0.134, -0.08, 4], [0.32, 0.052, 0.09, -0.06, 3.3], [0.62, 0.031, 0.068, -0.02, 2.8], [0.98, 0.009, 0.056, 0.012, 2.5]],
    hull: p => {
      const [, y, z] = p, line = 0.012 + Math.max(0, z) * 0.04;
      if (z < -0.386) return 0x0b0c0d; // cowling opening
      if (y > 0.042 && y < 0.118 && z > -0.135 && z < 0.235 && [-0.055, 0.055, 0.15].every(d => Math.abs(z - d) > 0.007) && y > 0.042 + Math.max(0, z - 0.16) * 0.4) return glass(0x14191d);
      return Math.abs(y - line) < 0.006 ? 0xe08a2c : y < line ? 0x1e5647 : 0xefe9da;
    },
    wing: (u, top) => u > 0.9 ? 0x1e5647 : u > 0.882 ? 0xe08a2c : 0xefe9da,
    tail: u => u > 0.8 ? 0x1e5647 : 0xefe9da, fin: u => u > 0.62 ? 0x1e5647 : u > 0.55 ? 0xe08a2c : 0xefe9da,
  },
  aero: {
    thick: 0.13, wheels: [0.036, 0.016, 0.022], spinner: 0xe9eaea,
    sections: [[-0.36, 0.036, 0.034, -0.036, 2], [-0.33, 0.06, 0.05, -0.062, 2.2], [-0.2, 0.066, 0.06, -0.07, 2.5], [-0.1, 0.064, 0.072, -0.07, 2.5], [-0.02, 0.06, 0.128, -0.068, 2.1], [0.1, 0.056, 0.138, -0.064, 2.1], [0.24, 0.048, 0.098, -0.056, 2.2], [0.5, 0.032, 0.064, -0.028, 2.4], [0.8, 0.01, 0.045, -0.002, 2.4]],
    hull: p => p[1] > 0.062 && p[2] > -0.09 && p[2] < 0.21 ? glass(0x101417) : p[1] > 0.012 - (p[2] + 0.1) * 0.05 ? 0x17386e : p[1] > -0.004 - (p[2] + 0.1) * 0.05 ? 0xe0e2e2 : 0xe9eaea,
    wing: (u, top, f) => top ? ((f + u * 1.6) % 0.62 < 0.2 && u > 0.3 ? 0xe0e2e2 : u > 0.24 ? 0x17386e : 0xe9eaea) : (Math.floor(u * 5) % 2 ? 0xb3261e : 0xe9eaea),
    tail: (u, top, f) => top ? (u > 0.5 ? 0xe0e2e2 : 0x17386e) : 0xb3261e, fin: (u) => u > 0.62 ? 0xe0e2e2 : 0x17386e,
  },
};

Object.assign(LOOKS, {
  glider: {
    reg: ['D-4127', 0x24415f], regAt: [0.16, 0.44], thick: 0.12, wheels: [0.03, 0.02, 0.018], sunk: true, spinner: 0,
    sections: [[-0.47, 0.006, 0.0, -0.012, 2], [-0.44, 0.026, 0.018, -0.032, 2], [-0.34, 0.044, 0.042, -0.05, 2.1], [-0.2, 0.05, 0.062, -0.056, 2.2], [-0.05, 0.046, 0.06, -0.052, 2.3], [0.12, 0.03, 0.046, -0.026, 2.2], [0.35, 0.017, 0.026, -0.01, 2], [1.02, 0.01, 0.015, -0.008, 2]],
    hull: p => p[1] > 0.012 + Math.max(0, p[2] + 0.2) * 0.25 && p[2] > -0.42 && p[2] < -0.1 ? (Math.abs(p[2] + 0.24) < 0.003 ? 0xeeeeea : glass(0x121a20)) : p[2] < -0.445 ? 0xb3261e : 0xf0f0ec,
    wing: (u, top) => u > 0.93 ? 0xb3261e : 0xf0f0ec, tail: u => u > 0.82 ? 0xb3261e : 0xf0f0ec, fin: u => u > 0.45 && u < 0.7 ? 0x24415f : 0xf0f0ec,
  },
  bipe: {
    thick: 0.11, wheels: [0.042, 0.014, 0.022], spinner: 0xb9bdc0, strutColor: 0xe3dcc8, radial: true, pilot: [0.085, 0.13],
    sections: [[-0.325, 0.03, 0.03, -0.03, 2], [-0.29, 0.06, 0.058, -0.062, 2], [-0.2, 0.062, 0.062, -0.072, 2.3], [-0.08, 0.06, 0.072, -0.076, 2.6], [0.06, 0.056, 0.084, -0.07, 2.6], [0.2, 0.046, 0.088, -0.058, 2.4], [0.4, 0.03, 0.058, -0.03, 2.3], [0.74, 0.008, 0.032, 0.004, 2.2]],
    hull: p => p[2] < -0.185 ? (p[2] > -0.192 ? 0xe3dcc8 : 0x6f1916) : Math.abs(p[1] - 0.018 - p[2] * 0.02) < 0.008 ? 0xe3dcc8 : 0x6f1916,
    wing: (u, top, f) => { const k = 0.1 + 0.07 * Math.abs(Math.sin(u * 9 * Math.PI)); return top ? (f < k || u > 0.93 ? 0x6f1916 : 0xe3dcc8) : (Math.floor(u * 7) % 2 ? 0x6f1916 : 0xe3dcc8); },
    tail: (u, top, f) => f < 0.14 ? 0x6f1916 : 0xe3dcc8, fin: (u, top, f) => f > 0.55 ? (Math.floor(u * 4) % 2 ? 0xe3dcc8 : 0x6f1916) : 0x6f1916,
  },
  jet: {
    jet: true, retract: 'in', thick: 0.09, wheels: [0.032, 0.026, 0.02], spinner: 0, trunk: 0xb4babe,
    sections: [[-0.69, 0.004, 0.006, -0.004, 2], [-0.62, 0.024, 0.024, -0.026, 2], [-0.5, 0.042, 0.046, -0.046, 2.1], [-0.4, 0.05, 0.092, -0.056, 2.1], [-0.27, 0.054, 0.112, -0.062, 2.1], [-0.12, 0.058, 0.08, -0.064, 2.3], [0.1, 0.06, 0.068, -0.062, 2.4], [0.4, 0.052, 0.062, -0.042, 2.2], [0.66, 0.042, 0.054, -0.03, 2]],
    hull: p => p[1] > 0.05 + (p[2] > -0.27 ? 0 : (p[2] + 0.27) * 0.1) && p[2] > -0.47 && p[2] < -0.13 ? glass(0x11171b) : p[2] < -0.6 ? 0x2a3036 : p[1] < -0.02 ? 0x8d959a : Math.abs(p[2] + 0.54) < 0.012 ? 0xc4481c : 0xb4babe,
    wing: (u, top, f) => u > 0.9 ? 0xc4481c : top ? (f < 0.05 ? 0x8d959a : 0xb4babe) : (u > 0.55 && u < 0.72 ? 0x1b1e21 : 0x8d959a),
    tail: u => u > 0.84 ? 0xc4481c : 0xb4babe, fin: u => u > 0.72 && u < 0.88 ? 0xc4481c : 0xb4babe,
  },
});

Object.assign(LOOKS, MIL_LOOKS, SCALE, PRIVATE);

const blur = () => new THREE.MeshBasicMaterial({ color: 0x33373a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
function transport(spec) { // UH-1: wide cabin, doors, thin boom, two broad blades and a stabiliser bar
  const root = new THREE.Group(), R = spec.rotor, parts = {}, green = solid(huey.green, 0.6), dark = solid(huey.dark, 0.6), pod = new THREE.Group(), tail = new THREE.Group();
  pod.add(body(huey.cabin, skin(spec.id, huey.hull), 9, 40, 1024), body(huey.roof, ([x, y, z]) => z < -0.1 ? 0x101312 : Math.abs(z - 0.03) < 0.03 && y < 0.115 && y > 0.09 ? 0x1b1f1c : huey.green));
  pod.add(rod([0, 0.12, 0], [0, R.y + 0.015, 0], 0.009), rod([0, 0.108, 0.24], [0, 0.113, 0.345], 0.021, solid(0x4c443c, 0.5, 0.7), 0.024)); for (const s of [-1, 1]) pod.add(rod([s * 0.06, 0.087, -0.17], [s * 0.06, 0.112, -0.19], 0.0012, wire)); root.add(pod);
  tail.add(body(huey.boom, huey.tail, 9, 32, 1024));
  const fin = foil({ x0: 0, x1: 0.17, a: 0, b: 1, chord: 0.12, tip: 0.075, span: 0.17, sweep: 0.55, thick: 0.09, hinge: 0.5, color: u => u > 0.8 ? huey.orange : huey.green }); fin.rotation.z = Math.PI / 2; fin.position.set(0, 0.045, 0.73); tail.add(fin);
  const stab = foil({ x0: -0.17, x1: 0.17, a: 0, b: 1, chord: 0.07, span: 0.17, thick: 0.08, hinge: 0.4, color: u => u > 0.75 ? huey.orange : huey.green }); stab.position.set(0, 0.03, 0.54); tail.add(stab, rod([0, 0.03, 0.76], [0, -0.03, 0.83], 0.002, metal));
  const tr = new THREE.Group(); tr.position.set(-0.03, 0.2, 0.815); tail.add(rod([0, 0.2, 0.815], [-0.03, 0.2, 0.815], 0.006)); for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.105, 0.021), dark), e = new THREE.Mesh(new THREE.BoxGeometry(0.0046, 0.014, 0.0215), solid(0xd9a520)); b.position.y = 0.055; e.position.y = 0.1; const g = new THREE.Group(); g.rotation.x = s; g.add(b, e); tr.add(g); } tail.add(tr);
  const td = new THREE.Mesh(new THREE.CircleGeometry(0.107, 30), blur()); td.rotation.y = Math.PI / 2; td.position.copy(tr.position); tail.add(td); root.add(tail);
  const skid = new THREE.Group(); for (const s of [-1, 1]) { skid.add(rod([s * 0.13, -0.183, -0.22], [s * 0.13, -0.183, 0.19], 0.007, dark), rod([s * 0.13, -0.183, -0.22], [s * 0.13, -0.158, -0.262], 0.007, dark)); for (const z of [-0.12, 0.11]) skid.add(rod([s * 0.13, -0.183, z], [s * 0.05, -0.1, z], 0.007, dark)); } root.add(skid);
  const head = new THREE.Group(); head.position.y = R.y + 0.01; const hub = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.03), metal); head.add(hub);
  for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(R.r - 0.06, 0.006, 0.052), solid(0x25282a, 0.6)), tip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.0066, 0.0525), solid(0xd9a520)); b.position.x = R.r / 2 + 0.03; tip.position.x = R.r - 0.02; const g = new THREE.Group(); g.rotation.y = s; g.add(b, tip); head.add(g); }
  head.add(rod([0, 0.022, -0.13], [0, 0.022, 0.13], 0.0028, metal), rod([0, 0, 0], [0, 0.026, 0], 0.008, metal)); for (const s of [-1, 1]) head.add(rod([0, 0.022, s * 0.115], [0, 0.022, s * 0.14], 0.006, dark)); root.add(head);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R.r, 56), blur()); disc.rotation.x = -Math.PI / 2; disc.position.y = R.y + 0.012; root.add(disc);
  helicopterLights(parts, tail, pod, 0.17, 0.03, 0.54, [0, 0.216, 0.82], [0, -0.111, -0.24]);
  root.userData = Object.assign(parts, { head, disc, tr, td }); return cast(root);
}

function helicopter(spec) {
  const root = new THREE.Group(), R = spec.rotor, parts = {}, pod = new THREE.Group();
  pod.add(body([[-0.3, 0.012, -0.012, -0.03, 2], [-0.27, 0.045, 0.026, -0.062, 2], [-0.19, 0.072, 0.082, -0.086, 2.2], [-0.08, 0.078, 0.122, -0.09, 2.3], [0.04, 0.066, 0.122, -0.08, 2.4], [0.14, 0.036, 0.075, -0.035, 2.3], [0.2, 0.018, 0.036, 0.002, 2]],
    skin(spec.id, p => p[1] > 0.012 - (p[2] + 0.1) * 0.25 && p[2] < -0.07 ? glass(0x101417) : p[1] > 0.03 + p[2] * 0.2 ? 0xa81f1a : p[1] > 0.008 + p[2] * 0.2 ? 0xe9eaea : 0x17191c)));
  pod.add(rod([0, 0.09, 0], [0, R.y + 0.02, 0], 0.007)); root.add(pod);
  const tail = new THREE.Group(); tail.add(rod([0, 0.02, 0.12], [0, 0.02, 0.62], 0.014, carbon, 0.011));
  const fin = foil({ x0: -0.09, x1: 0.13, a: 0, b: 1, chord: 0.1, tip: 0.06, span: 0.13, thick: 0.06, hinge: 0.4, color: () => 0xa81f1a }); fin.rotation.z = Math.PI / 2; fin.position.set(0.012, 0.02, 0.62); tail.add(fin);
  const stab = foil({ x0: -0.12, x1: 0.12, a: 0, b: 1, chord: 0.055, span: 0.12, thick: 0.06, hinge: 0.4, color: () => 0xe9eaea }); stab.position.set(0, 0.02, 0.45); tail.add(stab);
  const tr = new THREE.Group(); tr.position.set(-0.035, 0.02, 0.6); for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.105, 0.02), solid(0xe9eaea)); b.position.y = 0.055; const g = new THREE.Group(); g.rotation.x = s; g.add(b); tr.add(g); } tail.add(tr);
  const blur = o => new THREE.MeshBasicMaterial({ color: 0x33373a, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false });
  const td = new THREE.Mesh(new THREE.CircleGeometry(0.107, 30), blur(0)); td.rotation.y = Math.PI / 2; td.position.copy(tr.position); tail.add(td); root.add(tail);
  const skid = new THREE.Group();
  for (const s of [-1, 1]) { skid.add(rod([s * 0.11, -0.158, -0.2], [s * 0.11, -0.158, 0.18], 0.006, carbon), rod([s * 0.11, -0.158, -0.2], [s * 0.11, -0.138, -0.235], 0.006, carbon)); for (const z of [-0.09, 0.09]) skid.add(rod([s * 0.11, -0.158, z], [s * 0.035, -0.07, z * 0.8], 0.006, carbon)); } root.add(skid);
  const head = new THREE.Group(); head.position.y = R.y + 0.01; const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.03, 14), metal); head.add(hub, rod([-0.075, 0, 0], [0.075, 0, 0], 0.009, metal));
  for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(R.r - 0.05, 0.005, 0.042), carbon); b.position.x = R.r / 2 + 0.025; const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.0056, 0.043), solid(0xe0e2e2)); tip.position.x = R.r - 0.03; const g = new THREE.Group(); g.rotation.y = s; g.add(b, tip); head.add(g); }
  root.add(head);
  const swash = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 22), metal); swash.position.y = R.y - 0.045; root.add(swash);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; root.add(rod([Math.cos(a) * 0.02, R.y - 0.045, Math.sin(a) * 0.02], [Math.cos(a) * 0.026, 0.09, Math.sin(a) * 0.026], 0.0016, wire)); }
  for (const s of [-1, 1]) head.add(rod([0.02 * s, -0.052, 0.012 * s], [0.045 * s, 0, 0.022 * s], 0.0015, wire));
  tail.add(rod([0.016, 0.024, 0.16], [0.016, 0.024, 0.58], 0.0014, wire)); const ts = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.026), servo); ts.position.set(0.018, 0.02, 0.17); tail.add(ts);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R.r, 56), blur(0)); disc.rotation.x = -Math.PI / 2; disc.position.y = R.y + 0.012; root.add(disc);
  helicopterLights(parts, tail, pod, 0.12, 0.02, 0.45, [0.012, 0.151, 0.62], [0, -0.082, -0.22]);
  root.userData = Object.assign(parts, { head, disc, tr, td }); return cast(root);
}

export function buildCraft(spec) {
  if (spec.type === 'rocket') return cast(saturn(spec, solid));
  if (spec.type === 'plane') return plane(spec, LOOKS[spec.id]);
  return spec.type === 'quad' ? quadcopter(spec) : spec.id === 'huey' ? transport(spec) : helicopter(spec);
}

// Move the control surfaces, propeller and rotors to match the physics.
export function animate(root, c, dt) {
  const p = root.userData, t = c.spec.throws;
  if (c.rocket) {
    p.fire.visible = c.running;
    if (c.running) {
      p.fire.position.y = c.spec.stages[c.stage].base;
      const r = c.stage === 2 ? 0.4 : 1;
      p.fire.scale.set(r, r * (0.87 + Math.random() * 0.26), r);
    }
    return;
  }
  p.flash = ((p.flash || 0) + dt) % 1.45;
  for (const light of p.strobes) light.visible = p.flash < 0.075 || (p.flash > 0.2 && p.flash < 0.275);
  for (const light of p.landing) light.visible = c.height < 6 && !p.up;
  if (p.rightWing) { p.rightWing.rotation.y = -c.sweep * 0.8; p.leftWing.rotation.y = c.sweep * 0.8; }
  if (p.nozzles) for (const nozzle of p.nozzles) nozzle.rotation.x = c.vector * Math.PI / 2;
  if (p.chute) {
    p.chute.visible = c.chute;
    if (c.chute) {
      p.open = Math.min(1, (p.open || 0) + dt * 3);
      p.chute.scale.setScalar(Math.min(p.open, Math.max(0.2, Math.hypot(...c.v) / 5)));
    }
  }
  if (c.quad) { const k = c.omega / c.spec.rotor.omega; for (const q of p.props) { q.p.rotation.y += q.s * Math.min(k * 90, 23) * dt; q.d.material.opacity = 0.22 * k; } return; }
  if (c.heli) {
    const k = c.omega / c.spec.rotor.omega, slow = Math.min(c.omega, c.spec.rotor.beat ? 24 : 34); p.head.rotation.y += slow * dt; p.tr.rotation.x += slow * 1.7 * dt;
    p.disc.material.opacity = 0.2 * k; p.td.material.opacity = 0.25 * k;
    p.disc.rotation.set(-Math.PI / 2 + c.ctl.ele * 0.06, -c.ctl.ail * 0.06, 0); return;
  }
  const forward = c.forward(), speed = c.v[0] * forward[0] + c.v[2] * forward[2];
  if (p.waterRudders) { // over water the wheels fold up into the floats
    const wet = c.ground(c.p[0], c.p[2]) === c.waterLevel;
    p.fold = Math.max(0, Math.min(1, p.fold === undefined ? Number(wet) : p.fold + (wet ? dt : -dt) / 0.6));
    for (const blade of p.waterRudders) blade.rotation.y = c.ctl.rud * 0.4;
  }
  for (const [i, wheel] of p.wheels.entries()) {
    suspension(wheel, c, c.spec.wheels[i]);
    if (p.waterRudders) wheel.hub.position.y += (wheel.rest + 0.052 - wheel.hub.position.y) * p.fold;
    wheel.rate = c.onGround && !c.afloat ? -speed / wheel.radius : wheel.rate * Math.exp(-dt * 2.5);
    wheel.hub.rotation.x = (wheel.hub.rotation.x + wheel.rate * dt) % (2 * Math.PI);
  }
  if (p.legs.length) { // wheels fold by themselves once it is clear of the ground
    if (c.height > 6 && !c.crashed) p.up = true; else if (c.height < 4.5) p.up = false;
    p.fold = Math.max(0, Math.min(1, c.onGround ? 0 : (p.fold || 0) + (p.up ? dt : -dt) / 1.1)); const k = p.fold * p.fold * (3 - 2 * p.fold);
    for (const l of p.legs) { l.rotation[l.userData.axis] = l.userData.to * k; l.position.z = l.userData.z + l.userData.aft * k; l.visible = !(l.userData.hide && p.fold === 1); }
  }
  const ail = c.ctl.ail * t.ail * RAD * 1.6, fl = c.ctl.flap * t.flap * RAD;
  for (const k of ['', '2']) if (p['ailR' + k]) { turn(p['ailR' + k], -ail); turn(p['ailL' + k], ail); }
  for (const e of p.elevs) turn(e, -c.ctl.ele * t.ele * RAD * 1.6); turn(p.rud, c.ctl.rud * t.rud * RAD);
  if (p.rudL) p.rudL.quaternion.copy(p.rud.quaternion);
  if (c.spec.orbiter) {
    const pitch = -c.ctl.ele * t.ele * RAD;
    turn(p.ailL, pitch + ail); turn(p.ailR, pitch - ail);
  }
  if (p.flapL) { turn(p.flapL, fl); turn(p.flapR, fl); }
  if (p.brakeL) p.brakeL.children[0].position.y = p.brakeR.children[0].position.y = -0.02 + c.ctl.flap * 0.032;
  if (p.hot) p.hot.color.setRGB(0.05 + c.rpm * 0.55, 0.03 + c.rpm * 0.12, 0.02);
  if (!p.spin) return;
  p.spin.rotation.z -= Math.min(c.rpm * 60, 26) * dt; p.disc.material.opacity = Math.min(0.24, c.rpm * 0.45);
}
