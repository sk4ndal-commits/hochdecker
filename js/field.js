// The airfield: grass, runway, hills, trees, clubhouse, windsock, sky and sun.
import { scene, renderer, canvasTex, mulberry32, smooth, clamp, hue, low } from './core.js';

import { sites } from './locations.js';
import { SHIP_SPEED } from './deck.js';
const field = new THREE.Group(), markings = new THREE.Group();
scene.add(field, markings);
let current = null;
export let locationId = 'field';
export const PILOT = { x: 0, y: 0, z: 14, eye: 1.7 };
export const RUNWAY = { half: 60, width: 9 };
const HAZE = 0xc3d1da, rng = mulberry32(7), rand = (a, b) => a + rng() * (b - a);
const SUN = new THREE.Vector3(-0.52, 0.62, 0.5).normalize();

// Flat where you fly, rolling hills further out.
export function heightAt(x, z) {
  if (current) return current.ground(x, z);
  const d = Math.hypot(x, z), t = smooth(210, 1000, d);
  if (!t) return 0;
  return t * (32 + 25 * Math.sin(x * 0.0051 + 1.3) * Math.cos(z * 0.0046) + 15 * Math.sin(x * 0.0105 - z * 0.009) + 5 * Math.sin(z * 0.021 + x * 0.015));
}
export let solids = []; // things to fly into: { x, z, r, h } or boxes { x, z, hx, hz, h }
export function hitsSolid(p) {
  for (const s of solids) {
    const dx = p[0] - s.x, dz = p[2] - s.z;
    if (Math.abs(dx) > (s.hx || 9) + 0.3 || Math.abs(dz) > (s.hz || 9) + 0.3) continue;
    const y = p[1] - (s.y || 0);
    if (y > s.h) continue;
    if (s.hx ? Math.abs(dx) < s.hx + 0.3 && Math.abs(dz) < s.hz + 0.3 : Math.hypot(dx, dz) < (y < s.h * 0.25 ? 0.6 : s.r * (1.15 - 0.6 * y / s.h) + 0.25)) return true;
  }
  return false;
}

// Flat markings are drawn straight after the ground without writing depth, so they never cover wheels or skids.
const FLAT = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false };
let order = -8;
const lam = (color, o) => new THREE.MeshLambertMaterial({ color: hue(color), ...o });
const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color: hue(color), roughness, metalness, envMapIntensity: 0.8 });
const srgb = t => { t.encoding = THREE.sRGBEncoding; return t; };
function box(w, h, d, mat, x, y, z, parent = field) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m;
}

// ---------- light and sky ----------
scene.fog = new THREE.Fog(HAZE, 120, 2100);
scene.add(new THREE.HemisphereLight(hue(0xc4d8ee), hue(0x6f7350), 0.95));
export const sun = new THREE.DirectionalLight(hue(0xffedd0), 2.5);
sun.castShadow = !low; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 1.6;
Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 700 });
sun.shadow.normalBias = 0.006;
scene.add(sun, sun.target);
// The shadow box follows the model along the sun's rays, so its shadow on the grass stays sharp at any height.
export function aimSun(p, h) {
  sun.target.position.copy(p); sun.position.copy(p).addScaledVector(SUN, 20);
  const s = sun.shadow, far = 28 + h / SUN.y; s.camera.near = 10; s.camera.far = far; s.camera.updateProjectionMatrix(); s.bias = -0.006 / (far - 10); // bias in metres
}
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, low: { value: new THREE.Color(HAZE) }, env: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
  fragmentShader: `varying vec3 d; uniform vec3 sun; uniform vec3 low; uniform float env;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ float f = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { f += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return f; }
    void main(){ vec3 v = normalize(d); float y = max(v.y, 0.0), s = max(dot(v, sun), 0.0);
      vec3 c = mix(low, vec3(0.545, 0.680, 0.800), smoothstep(0.0, 0.16, y)); c = mix(c, vec3(0.255, 0.440, 0.660), smoothstep(0.1, 0.85, y));
      c += vec3(0.16, 0.12, 0.06) * pow(s, 5.0);
      vec2 p = v.xz / (y + 0.22) * 1.25; float f = fbm(p + 2.0), l = fbm(p + 2.0 + sun.xz * 0.16);
      float cl = smoothstep(0.50, 0.70, f) * smoothstep(0.02, 0.2, y);
      vec3 cc = mix(vec3(0.70, 0.745, 0.79), vec3(0.965, 0.96, 0.95), clamp(0.62 + (f - l) * 5.0, 0.0, 1.0));
      c = mix(c, cc, cl * 0.82);
      c += vec3(1.0, 0.92, 0.78) * (smoothstep(0.99965, 0.9999, s) + pow(s, 260.0) * 0.3);
      if (env > 0.5) { c = pow(c, vec3(2.2)) * 1.15 + vec3(6.0, 5.2, 4.0) * smoothstep(0.995, 0.999, s); if (v.y < 0.0) c = mix(c, vec3(0.075, 0.095, 0.035), smoothstep(0.0, -0.06, v.y)); }
      gl_FragColor = vec4(c, 1.0); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 48, 32), skyMat); sky.renderOrder = 50; scene.add(sky); // behind everything and drawn last, so hidden clouds cost nothing
{ // the same sky, reflected in paint, glass and metal
  const s = new THREE.Scene(), mat = skyMat.clone(); mat.uniforms.env.value = 1;
  mat.fragmentShader = mat.fragmentShader.replace('gl_FragColor = vec4(c, 1.0); }', 'gl_FragColor = vec4(c, 1.0);\n#include <encodings_fragment>\n}'); // the reflection map has its own encoding
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat));
  const gen = new THREE.PMREMGenerator(renderer); scene.environment = gen.fromScene(s, 0, 0.1, 100).texture;
}

// ---------- ground ----------
// Fine grass structure as a brightness map around 0.5; the ground shader blends it at several sizes so it never tiles.
const grass = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#7c7c7c'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
  for (let i = 0; i < 52000; i++) {
    const x = rng() * w, y = rng() * h, v = Math.floor(rand(60, 205)), a = rng() * 6.28, l = rand(4, 15); g.strokeStyle = `rgb(${v + 6},${v},${v - 16})`; g.globalAlpha = 0.32; g.lineWidth = rand(0.8, 1.9);
    for (const ox of [0, x > w - 16 ? -w : x < 16 ? w : 0]) for (const oy of [0, y > h - 16 ? -h : y < 16 ? h : 0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); if (!ox && !oy) break; }
  }
});
grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.anisotropy = 16;
const MEADOW = 0x555f38, CROPS = [0x55633a, 0x6d7440, 0x978a58, 0x46582f, 0x7b7c4a, 0x6a5a48];
// Fields, tracks and lanes: the ground shader and the map both use these rules, so they match.
const wrap = (a, n) => ((a % n) + n) % n;
const cropAt = (x, z) => { const u = Math.floor((x * 0.92 + z * 0.38) / 130), v = Math.floor((z * 0.92 - x * 0.38) / 84); return wrap(u * 7 + v * 3 + wrap(u * v, 4), 6); };
export const laneA = x => -112 + 6 * Math.sin(x * 0.012), laneB = z => -27 + 5 * Math.sin(z * 0.02);
const woodAt = (x, z) => clamp(smooth(0.1, 0.5, Math.sin(x * 0.0072 + 2) * Math.sin(z * 0.0063 + x * 0.002)) * smooth(420, 620, Math.hypot(x, z)), 0, 0.92);
// display colour of the ground for the map, as [r, g, b]
export function groundColor(x, z) {
  if (current) return current.color(x, z);
  if (Math.abs(x) < RUNWAY.half && Math.abs(z) < RUNWAY.width / 2) return [150, 172, 98];
  if (Math.abs(z - laneA(x)) < 3 || (z > 38 && Math.abs(x - laneB(z)) < 3)) return [172, 160, 132];
  const c = Math.hypot(x, z) > 180 ? CROPS[cropAt(x, z)] : MEADOW, w = woodAt(x, z), k = 1.12 + (heightAt(x + 6, z) - heightAt(x - 6, z)) * 0.05; // light from the left shows the hills
  return [16, 8, 0].map(b => ((c >> b & 255) * (1 - w) + ([50, 63, 41][(16 - b) / 8]) * w) * k);
}
{
  const geo = new THREE.PlaneGeometry(4200, 4200, 280, 280); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const meadow = hue(MEADOW), wood = hue(0x323f29);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z));
    c.copy(meadow).lerp(wood, woodAt(x, z)); col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mat = terrainMaterial('field');
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.renderOrder = -9; field.add(m);
}

// Random values for the ground shader. Reading them is much cheaper than calculating them for every pixel.
const noise = (() => {
  const n = 256, data = new Uint8Array(n * n * 4), r = mulberry32(91);
  for (let i = 0; i < data.length; i++) data[i] = r() * 256;
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();
// All grass sites use the same near and distant texture scales, with local
// vegetation, exposed rock, snow and runway wear layered over them.
function terrainMaterial(kind) {
  const vec = c => `vec3(${hue(c).toArray().map(v => v.toFixed(4))})`, mat = new THREE.MeshLambertMaterial({ map: grass, vertexColors: true });
  mat.defines = { [kind.toUpperCase()]: 1 };
  mat.onBeforeCompile = s => {
    s.uniforms.noise = { value: noise };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vW;\nvoid main() { vW = position;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vW; uniform sampler2D noise;
      float n2(vec2 p){ vec2 i = floor(p), f = p - i; return texture2D(noise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; }
      void main() {`).replace('#include <map_fragment>', `
      vec2 w = vW.xz; float dist = length(vW - cameraPosition), far = smoothstep(12.0, 70.0, dist);
      vec3 near3 = texture2D(map, w * 0.52).rgb, mid3 = texture2D(map, w.yx * 0.093 + 0.3).rgb, big3 = texture2D(map, w * 0.017).rgb;
      vec3 det = mix(near3 * mid3 * 4.0, mid3 * big3 * 4.0, far * 0.75);
      float m1 = n2(w * 0.035) , m2 = n2(w * 0.21 + 9.0), m3 = n2(w * 0.9);
      vec3 tone = mix(vec3(0.84, 0.90, 0.80), vec3(1.18, 1.08, 0.98), m1 * 0.6 + m2 * 0.4);
      vec2 e = vec2(${RUNWAY.half + 1}.0, ${RUNWAY.width / 2 + 0.3}) - abs(w) + (m3 - 0.5) * 0.35;
      float mown = smoothstep(-0.12, 0.12, min(e.x, e.y));
      float stripe = smoothstep(0.44, 0.56, abs(fract(w.y / 3.0 + 0.25) - 0.5) * 2.0);
      vec3 lawn = vec3(0.098, 0.128, 0.044) * mix(0.90, 1.10, stripe) * (0.86 + 0.28 * m2);
      float worn = smoothstep(0.35, 0.8, m2) * smoothstep(2.4, 0.4, abs(w.y)) * smoothstep(38.0, 16.0, abs(w.x)) * 0.35;
      lawn = mix(lawn, vec3(0.165, 0.142, 0.080), worn);
      float path = smoothstep(1.5, 1.0, abs(w.y - 14.6) + (m3 - 0.5) * 0.7) * smoothstep(12.5, 11.0, abs(w.x));
      vec3 land = vColor;
      #ifdef FIELD
      // fields with their own crop, rows and grassy borders
      vec2 fp = vec2((w.x * 0.92 + w.y * 0.38) / 130.0, (w.y * 0.92 - w.x * 0.38) / 84.0), id = floor(fp), fr = fract(fp);
      float crop = mod(id.x * 7.0 + id.y * 3.0 + mod(id.x * id.y, 4.0), 6.0), out1 = smoothstep(178.0, 181.0, length(w) + (m3 - 0.5) * 3.0);
      vec3 cc = crop < 0.5 ? ${vec(CROPS[0])} : crop < 1.5 ? ${vec(CROPS[1])} : crop < 2.5 ? ${vec(CROPS[2])} : crop < 3.5 ? ${vec(CROPS[3])} : crop < 4.5 ? ${vec(CROPS[4])} : ${vec(CROPS[5])};
      float edge = min(min(fr.x, 1.0 - fr.x) * 130.0, min(fr.y, 1.0 - fr.y) * 84.0) + (m3 - 0.5) * 1.4, along = mod(crop, 2.0) < 0.5 ? fr.y * 84.0 : fr.x * 130.0;
      float rows = 1.0 + 0.16 * (smoothstep(0.35, 0.65, abs(fract(along / 6.0) - 0.5) * 2.0) - 0.5) * (1.0 - smoothstep(500.0, 1100.0, dist)); // tractor passes
      cc = mix(${vec(0x37452a)}, cc * rows, smoothstep(1.6, 2.6, edge));
      land = mix(land, cc, out1 * smoothstep(0.55, 0.95, vColor.g / ${hue(MEADOW).g.toFixed(4)}));
      // farm tracks: two worn wheel ruts with grass between
      float la = abs(w.y - (-112.0 + 6.0 * sin(w.x * 0.012))), lb = w.y > 38.0 ? abs(w.x - (-27.0 + 5.0 * sin(w.y * 0.02))) : 99.0, lane = min(la, lb) + (m3 - 0.5) * 0.35;
      float rut = smoothstep(1.75, 1.35, lane) * mix(1.0, smoothstep(0.12, 0.5, lane), 0.55);
      land = mix(land, vec3(0.30, 0.265, 0.195), rut * 0.85);
      land *= 1.0 - 0.16 * smoothstep(0.45, 0.75, n2(w * 0.018 + 4.0)) * (1.0 - out1); // damp patches in the meadow
      #elif defined(VALLEY)
      float gravel = n2(w*.44 + vW.y*.4)*.36 + m1*.64;
      float facets = n2(w*.071+vW.y*.085)*.6 + n2(w*.35)*.25 + m3*.15;
      float ledge = .5+.5*sin(vW.y*.8+w.x*.18+w.y*.13+facets*9.);
      vec3 rock = mix(vec3(.065,.067,.07), vec3(.32,.3,.26), facets*.86+ledge*.14);
      float cliff = 1.-smoothstep(.42,.82,abs(normalize(cross(dFdx(vW),dFdy(vW))).y));
      land = mix(land, rock, smoothstep(18.,115.,vW.y+facets*40.) * (.35+.65*cliff));
      land = mix(land, vec3(.78,.83,.88), smoothstep(183.,218.,vW.y+(facets-.5)*95.-cliff*86.));
      land = mix(land, vec3(.24,.21,.15)*(.56+gravel), 1.-smoothstep(-.92,-.28,vW.y+.15*m3));
      float track = abs(w.y - (36.+3.*sin(w.x*.055))) + .35*(m3-.5);
      land = mix(land,vec3(.21,.17,.118), (1.-smoothstep(1.25,1.75,track))*(1.-smoothstep(135.,175.,abs(w.x)))*(.4+.56*smoothstep(.18,.75,track)));
      land *= .73+.34*n2(w*.014)+.13*m1;
      #elif defined(KENNEDY)
      mown = 0.; path = 0.;
      float verge = 1.-smoothstep(9.,19.,abs(w.y)+m1*2.);
      land = mix(land, vec3(.135,.138,.059), (1.-verge)*smoothstep(.34,.72,n2(w*.016)+m1*.16));
      land *= .78 + .19*m1 + .21*m2 + .12*verge*stripe;
      land = mix(land,vec3(.22,.193,.151), (1.-smoothstep(8.,8.68,abs(w.y)+.4*m3))*(1.-smoothstep(100.,101.,abs(w.x))));
      #endif
      vec3 base = mix(land * tone, lawn, mown);
      base = mix(base, vec3(0.205, 0.180, 0.132), path * 0.8);
      diffuseColor.rgb = base * mix(det, mix(vec3(1.0), det, 0.55), mown);`)
      .replace('#include <color_fragment>', '');
  };
  mat.extensions = { derivatives: true };
  return mat;
}
{
  // painted edge markers and a helicopter spot
  const white = lam(0xdedfd8, { ...FLAT, transparent: true, opacity: 0.82 });
  const layer = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), white); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); m.receiveShadow = true; m.renderOrder = order += 0.01; markings.add(m); };
  for (let x = -RUNWAY.half; x <= RUNWAY.half; x += 20) for (const s of [-1, 1]) layer(1, 0.1, x, s * RUNWAY.width / 2);
  for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) layer(2, 0.22, s * (RUNWAY.half - 2), i * 1.4);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.27, 64), white); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.007; ring.renderOrder = -6; ring.receiveShadow = true; markings.add(ring);
}
const soft = canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.55, 'rgba(0,0,0,.75)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
const shadeMat = new THREE.MeshBasicMaterial({ map: soft, color: 0x0a0d05, transparent: true, opacity: 0.5, ...FLAT });
const contact = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadeMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z); m.renderOrder = -5; field.add(m); };

// Low graphics has no real shadows. A soft patch straight below the model still shows its height when landing.
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMat.clone());
blob.visible = false; blob.renderOrder = -4; if (low) scene.add(blob);
const slope = new THREE.Vector3(), tilt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
export function updateBlob(p, width, length, yaw, on) {
  if (!low) return;
  const g = heightAt(p.x, p.z), k = 1 - smooth(5, 90, p.y - g); blob.visible = on && k > 0;
  if (!blob.visible) return;
  // At the edge of the deck or a shore the ground is a step, not a slope.
  const dx = heightAt(p.x + 1, p.z) - heightAt(p.x - 1, p.z), dz = heightAt(p.x, p.z + 1) - heightAt(p.x, p.z - 1);
  slope.set(-dx / 2, 1, -dz / 2); if (Math.abs(dx) > 3 || Math.abs(dz) > 3) slope.copy(UP);
  blob.position.set(p.x, g + 0.015, p.z); blob.scale.set(width, 1, length);
  blob.quaternion.setFromAxisAngle(UP, yaw).premultiply(tilt.setFromUnitVectors(UP, slope.normalize()));
  blob.material.opacity = (0.2 + 0.4 * k) * Math.min(1, k * 5);
}

// ---------- things around the field ----------
const wood = lam(0x6f5a42), dark = std(0x1c1e20, 0.8), alu = std(0xb9bdc0, 0.35, 0.8), glass = std(0x0e1418, 0.08, 0.2);
{
  // safety fence in front of the pilots, open in the middle: posts with netting
  const net = canvasTex(64, 64, (g, w) => { g.strokeStyle = 'rgba(40,46,40,.9)'; g.lineWidth = 2.5; for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16 + 64, 64); g.moveTo(i * 16 + 64, 0); g.lineTo(i * 16, 64); g.stroke(); } }); net.wrapS = net.wrapT = THREE.RepeatWrapping; net.repeat.set(40, 2.6);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.95, 10), wood); p.position.set(s * (3 + i * 2.4), 0.47, PILOT.z - 2.2); field.add(p); }
    const n = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.75), new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })); n.position.set(s * 9, 0.48, PILOT.z - 2.2); field.add(n);
  }
  // clubhouse: timber boards, tiled roof with an overhang, porch
  const hx = 21, hz = 34;
  const boards = srgb(canvasTex(1024, 256, (g, w, h) => { for (let i = 0; i < 44; i++) { const v = rand(-9, 9); g.fillStyle = `rgb(${112 + v},${92 + v},${70 + v})`; g.fillRect(i * w / 44, 0, w / 44, h); g.fillStyle = 'rgba(20,14,8,.55)'; g.fillRect(i * w / 44, 0, 2, h); } for (let i = 0; i < 1400; i++) { g.globalAlpha = 0.08; g.fillStyle = i % 2 ? '#2a1f14' : '#c9b08c'; g.fillRect(rng() * w, rng() * h, 1.5, rand(20, 90)); } }));
  const tiles = srgb(canvasTex(1024, 256, (g, w, h) => { for (let y = 0; y < 14; y++) for (let x = 0; x < 64; x++) { const v = rand(-10, 10); g.fillStyle = `rgb(${92 + v},${62 + v * 0.7},${52 + v * 0.6})`; g.fillRect(x * 16 + (y % 2) * 8, y * 18.3, 15, 17); } g.globalAlpha = 0.5; g.fillStyle = '#1b120e'; for (let y = 0; y < 14; y++) g.fillRect(0, y * 18.3 + 16, w, 2.5); }));
  box(11, 2.7, 5, new THREE.MeshLambertMaterial({ map: boards }), hx, 1.45, hz); box(11.3, 0.22, 5.3, lam(0x8b8880), hx, 0.1, hz);
  const gable = new THREE.Shape(); gable.moveTo(-2.5, 0); gable.lineTo(2.5, 0); gable.lineTo(0, 1.35); const ge = new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: 10.9, bevelEnabled: false }), lam(0x6a563f)); ge.rotation.y = Math.PI / 2; ge.position.set(hx - 5.45, 2.8, hz); field.add(ge);
  for (const s of [-1, 1]) { const r = box(12, 0.1, 3.35, [lam(0x4b342b), lam(0x4b342b), new THREE.MeshLambertMaterial({ map: tiles }), lam(0x4b342b), lam(0x4b342b), lam(0x4b342b)], hx, 3.46, hz + s * 1.42); r.rotation.x = s * 0.495; const gut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12, 8), alu); gut.rotation.z = Math.PI / 2; gut.position.set(hx, 2.66, hz + s * 2.93); field.add(gut); }
  const frame = lam(0xd8d6cd); box(1.06, 2.16, 0.08, frame, hx - 3, 1.28, hz - 2.52); box(0.92, 2.04, 0.1, lam(0x33483b), hx - 3, 1.24, hz - 2.53);
  for (const x of [0.2, 3.2]) { box(1.86, 1.16, 0.08, frame, hx + x, 1.7, hz - 2.52); for (const k of [-0.45, 0.45]) box(0.84, 1, 0.1, glass, hx + x + k, 1.7, hz - 2.53); }
  contact(14, 8.5, hx + 0.8, hz - 0.8); solids.push({ x: hx, z: hz, hx: 5.5, hz: 2.5, h: 4.4 });
  for (const x of [-8, -11.5]) { box(1.8, 0.05, 0.8, wood, x, 0.85, 19); for (const a of [-0.75, 0.75]) for (const b of [-0.3, 0.3]) box(0.06, 0.83, 0.06, wood, x + a, 0.42, 19 + b); contact(2.6, 1.6, x + 0.2, 18.8); }
  // parked cars from extruded side profiles
  const side = pts => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b)); return s; };
  const slab = (pts, w, bev) => { const g = new THREE.ExtrudeGeometry(side(pts), { depth: w - bev * 2, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 6 }); g.translate(0, 0, -(w - bev * 2) / 2); g.rotateY(Math.PI / 2); return g; };
  for (const [x, c, van] of [[-20, 0x2c3b4a, 0], [-24, 0x8d9296, 1], [-31, 0x5e1d1a, 0]]) {
    const z = 36, car = new THREE.Group(), paint = std(c, 0.28, 0.35);
    car.add(new THREE.Mesh(slab([[-2.05, 0.42], [2.05, 0.42], [2.1, 0.72], [1.95, 0.88], [-0.95, 0.98], [-1.95, 0.8], [-2.1, 0.6]], 1.76, 0.09), paint));
    car.add(new THREE.Mesh(slab(van ? [[-0.95, 0.95], [1.95, 0.95], [1.85, 1.62], [-0.2, 1.62]] : [[-0.85, 0.95], [1.75, 0.9], [1.1, 1.38], [-0.05, 1.4]], 1.56, 0.09), glass));
    car.add(new THREE.Mesh(slab(van ? [[-0.12, 1.66], [1.84, 1.66], [1.82, 1.69], [-0.08, 1.69]] : [[0.02, 1.44], [1.08, 1.42], [1.05, 1.45], [0.06, 1.47]], 1.5, 0.05), paint));
    for (const a of [-0.8, 0.8]) for (const b of [-1.28, 1.3]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 24), dark), r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.235, 16), alu); w.rotation.z = r.rotation.z = Math.PI / 2; w.position.set(a, 0.33, b); r.position.copy(w.position); car.add(w, r); }
    car.position.set(x, 0, z); field.add(car); contact(2.9, 5.6, x + 0.2, z - 0.15); solids.push({ x, z, hx: 0.9, hz: 2.1, h: 1.6 });
  }
}
// you, for the chase and onboard views
export const pilot = new THREE.Group();
{
  const skin = lam(0xb98563), shirt = lam(0x39444f), jeans = lam(0x2a3340), limb = (a, b, r1, r2, m) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 14), m); c.position.copy(A).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); pilot.add(c); for (const [p, r] of [[a, r1], [b, r2]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); s.position.set(...p); pilot.add(s); } };
  for (const s of [-1, 1]) { limb([s * 0.1, 0.88, 0], [s * 0.12, 0.48, -0.01], 0.09, 0.065, jeans); limb([s * 0.12, 0.48, -0.01], [s * 0.13, 0.08, 0.02], 0.065, 0.05, jeans); limb([s * 0.13, 0.05, 0.04], [s * 0.15, 0.05, -0.1], 0.05, 0.045, dark); limb([s * 0.2, 1.38, 0], [s * 0.26, 1.12, 0.02], 0.055, 0.045, shirt); limb([s * 0.26, 1.12, 0.02], [s * 0.11, 1.08, -0.24], 0.043, 0.032, skin); }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.52, 20), shirt); torso.scale.z = 0.62; torso.position.y = 1.15; pilot.add(torso); limb([-0.13, 1.4, 0], [0.13, 1.4, 0], 0.075, 0.075, shirt); limb([0, 1.42, 0], [0, 1.52, 0], 0.05, 0.05, skin);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skin); head.scale.set(0.9, 1.15, 1); head.position.y = 1.62; pilot.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 10, 0, 6.3, 0, 1.45), dark); cap.position.y = 1.65; pilot.add(cap); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20), dark); brim.position.set(0, 1.665, -0.1); pilot.add(brim);
  box(0.2, 0.14, 0.05, dark, 0, 1.09, -0.27, pilot).rotation.x = -0.6; pilot.position.set(PILOT.x, 0, PILOT.z); scene.add(pilot); contact(0.8, 0.7, PILOT.x + 0.1, PILOT.z - 0.1);
}

// ---------- trees ----------
const vegetation = { terrainMaterial, shadeMat };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
{
  const spots = [];
  const put = (x, z, s) => { if (Math.abs(z) < 48 && Math.abs(x) < 190) return; if (Math.hypot(x, z - 14) < 55 || Math.abs(z - laneA(x)) < 5 || (z > 38 && Math.abs(x - laneB(z)) < 6)) return; spots.push([x, z, s]); };
  for (let i = 0; i < 130; i++) put(rand(-240, 240), rand(-200, -140) + Math.sin(i) * 8, rand(0.8, 1.6));
  for (let i = 0; i < 110; i++) put(rand(-210, 210), rand(78, 150), rand(0.8, 1.6));
  for (let i = 0; i < 90; i++) { const s = i % 2 ? 1 : -1; put(s * rand(198, 270), rand(-140, 120), rand(0.8, 1.6)); }
  for (let c = 0; c < 46; c++) { const a = rng() * 6.283, d = rand(300, 1250), x = Math.cos(a) * d, z = Math.sin(a) * d; for (let i = 0; i < 20; i++) put(x + rand(-50, 50), z + rand(-26, 26), rand(0.9, 1.8)); }
  put(-62, -58, 1.2); put(-70, -63, 0.9); put(84, -72, 1.4);
  // foliage: many small cards with leaves on them, lit as if the crown were one round shape
  const leaves = srgb(canvasTex(256, 256, (g, w) => { g.fillStyle = 'rgba(120,130,96,.012)'; g.fillRect(0, 0, w, w); for (let i = 0; i < 330; i++) { const a = rng() * 6.28, r = Math.sqrt(rng()) * w * 0.42, v = rand(165, 240); g.save(); g.translate(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); g.rotate(rng() * 6.28); g.fillStyle = `rgb(${v * 0.98},${v},${v * 0.9})`; g.beginPath(); g.ellipse(0, 0, rand(5, 10), rand(2.6, 5), 0, 0, 7); g.fill(); g.restore(); } }));
  const needles = srgb(canvasTex(256, 256, (g, w) => { g.fillStyle = 'rgba(100,120,95,.012)'; g.fillRect(0, 0, w, w); g.lineCap = 'round'; for (let b = -4; b <= 4; b++) { const x1 = w / 2 + b * 27, y1 = w * (0.97 - Math.abs(b) * 0.055); for (let k = 0; k < 95; k++) { const t = k / 95, x = w / 2 + (x1 - w / 2) * t, y = 8 + (y1 - 8) * t, v = rand(150, 235); g.strokeStyle = `rgb(${v * 0.95},${v},${v * 0.93})`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-17, 17), y + rand(4, 19)); g.stroke(); } } }));
  const cards = list => {
    const pos = [], nor = [], uv = [], col = [];
    for (const { c, u, v, n, ao } of list) for (const [a, b] of [[-1, 1], [-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1]]) { pos.push(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b, c.z + u.z * a + v.z * b); nor.push(n.x, n.y, n.z); uv.push((a + 1) / 2, (b + 1) / 2); col.push(ao, ao, ao); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  };
  const crown = (() => {
    const l = [], lobes = [[0, 4.9, 0, 2.2], [1.5, 3.7, 0.5, 1.5], [-1.4, 3.4, 0.7, 1.5], [0.1, 3.5, -1.5, 1.5], [0.4, 6.4, 0.2, 1.4], [-0.9, 5.5, -0.7, 1.4], [0.2, 2.7, 0.9, 1.2]];
    for (const [x, y, z, r] of lobes) for (let i = 0; i < 15; i++) { const d = V(rand(-1, 1), rand(-0.75, 1), rand(-1, 1)).normalize(), c = V(x, y, z).addScaledVector(d, r * rand(0.6, 0.95)), t = d.clone().add(V(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6))).normalize(), s = rand(0.65, 1), u = V(0, 1, 0).cross(t).normalize().multiplyScalar(s), v = t.clone().cross(u).normalize().multiplyScalar(s), n = c.clone().sub(V(0, 4.3, 0)).normalize().add(V(0, 0.5, 0)).normalize(); l.push({ c, u, v, n, ao: clamp(0.5 + (c.y - 2.5) * 0.09 + c.clone().sub(V(0, 4.6, 0)).length() * 0.1, 0.4, 1.05) }); }
    return cards(l);
  })();
  const spruce = (() => {
    const l = [], K = 17;
    for (let k = 0; k < K; k++) {
      const m = Math.max(4, 8 - Math.floor(k / 3));
      for (let i = 0; i < m; i++) {
        const y = 1.1 + (k + rand(-0.4, 0.4)) * 0.48, r = (2.1 * (1 - k / (K + 0.6)) + 0.14) * rand(0.82, 1.14), a = (i + (k % 2) * 0.5) / m * 6.283 + rand(-0.25, 0.25), o = V(Math.cos(a), 0, Math.sin(a));
        const dn = o.clone().multiplyScalar(0.8).add(V(0, rand(-0.75, -0.45), 0)).normalize(), c = V(0, y + 0.4, 0).addScaledVector(dn, r * 0.55), u = V(-Math.sin(a), 0.12, Math.cos(a)).multiplyScalar(r * 0.6 + 0.08), v = dn.clone().multiplyScalar(-r * 0.62 - 0.12);
        l.push({ c, u, v, n: o.clone().multiplyScalar(0.7).add(V(0, 0.8, 0)).normalize(), ao: 0.62 + k * 0.025 + rand(-0.06, 0.06) });
      }
    }
    return cards(l);
  })();
  const foliage = map => { const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.32, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace(/gl_FrontFacing/g, 'true'); }; return m; };
  const kinds = [{ geo: crown, mat: foliage(leaves), h: 7.4, r: 2.6, hue: [0x747d4c, 0x7f8553, 0x667247, 0x8a8a58] }, { geo: spruce, mat: foliage(needles), h: 9.2, r: 1.9, hue: [0x58664f, 0x616d56, 0x4f5d49] }];
  const trunk = new THREE.CylinderGeometry(0.11, 0.24, 4.2, 8); trunk.translate(0, 2.1, 0);
  vegetation.broadleaf = (site, spots) => plantTrees(site.root, site.ground, site.solids, spots, [kinds[0]], trunk);
  vegetation.spruces = (site, spots) => plantTrees(site.root, site.ground, site.solids, spots, [kinds[1]], trunk);
  plantTrees(field, heightAt, solids, spots, kinds, trunk);
}

function plantTrees(root, ground, solids, spots, kinds, trunk) {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = V(0, 1, 0);
  const trunks = new THREE.InstancedMesh(trunk, lam(0x54463a), spots.length), shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shadeMat, spots.length);
  const sets = kinds.length === 1 ? [spots] : kinds.map((k, n) => spots.filter((_, i) => (Math.floor(i / 5) * 7 % 10 < 6 ? 0 : 1) === n)); let at = 0;
  kinds.forEach((k, n) => {
    const im = new THREE.InstancedMesh(k.geo, k.mat, sets[n].length); let i = 0;
    sets[n].forEach(([x, z, s], tree) => {
      const turn = rng() * 6.28, tall = rand(0.88, 1.18), tint = k.hue[Math.floor(rng() * k.hue.length)], bright = rand(0.8, 1.15);
      if (low && tree % 2) return; // half the trees, after using up the random values, so everything else stays in place
      const y = ground(x, z); M.compose(V(x, y - 0.1, z), Q.setFromAxisAngle(up, turn), V(s, s * tall, s));
      im.setMatrixAt(i, M); im.setColorAt(i++, hue(tint).multiplyScalar(bright)); trunks.setMatrixAt(at, M);
      M.compose(V(x + 2 * s, y + 0.03, z - 2 * s), Q.setFromAxisAngle(up, 0.78), y > 0.3 ? V(0, 0, 0) : V(3.4 * s, 1, 4.4 * s)); shade.setMatrixAt(at++, M);
      solids.push({ x, z, y, r: k.r * s, h: k.h * s });
    });
    im.count = i; im.frustumCulled = false; root.add(im);
  });
  trunks.count = shade.count = at; trunks.frustumCulled = shade.frustumCulled = false; shade.renderOrder = -5; root.add(trunks, shade);
}
// longer grass beside the runway gives a sense of height when landing
export const tufts = new THREE.Group();
{
  const g = new THREE.BufferGeometry(), v = [], c = [];
  for (let i = 0; i < 8; i++) { const a = i * 0.8 + 0.3, r = 0.06 * (0.4 + (i * 0.37) % 1), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.05 + ((i * 0.61) % 1) * 0.06, p = [-Math.sin(a) * 0.0045, Math.cos(a) * 0.0045]; v.push(x - p[0], 0, z - p[1], x + p[0], 0, z + p[1], x * 1.8, h, z * 1.8); c.push(0.55, 0.55, 0.5, 0.55, 0.55, 0.5, 1.25, 1.2, 1.05); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }); mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace(/gl_FrontFacing/g, 'true'); };
  const n = 30000, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = [MEADOW, 0x5f693d, 0x4d5933, 0x77764a].map(hue);
  const patches = Array.from({ length: 24 }, () => []); // 8 by 3, each skipped while out of view
  for (let i = 0; i < n; i++) {
    let x, z; do { x = (rng() + rng() - 1) * 62; z = rand(-22, 24); } while ((Math.abs(z) < RUNWAY.width / 2 + 0.35 && Math.abs(x) < RUNWAY.half + 1) || (Math.abs(x) < 12 && Math.abs(z - 14.6) < 1.6));
    const s = rand(0.6, 1.5); M.compose(new THREE.Vector3(x, 0, z), Q.setFromAxisAngle(up, rng() * 6), new THREE.Vector3(s, s, s)); patches[Math.floor((x + 62) / 15.5) + 8 * Math.floor((z + 22) / 15.4)].push([M.clone(), tint[i % 11 === 0 ? 3 : i % 3]]);
  }
  patches.forEach((list, k) => {
    const geo = new THREE.BufferGeometry(); for (const name in g.attributes) geo.setAttribute(name, g.attributes[name]);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-62 + 15.5 * (k % 8 + 0.5), 0, -22 + 15.4 * (Math.floor(k / 8) + 0.5)), 11.3);
    const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); tufts.add(im);
  });
  if (!low) markings.add(tufts);
}

// ---------- things of a known size, to judge height by: hay bales, farmhouses, barns ----------
export let houses = [];
{
  const straw = lam(0xa58f58), end = lam(0x8a7545), g = new THREE.CylinderGeometry(0.62, 0.62, 1.2, 22);
  for (let i = 0; i < 22; i++) {
    const x = rand(-150, 150), z = -rand(56, 98), m = new THREE.Mesh(g, [straw, end, end]); m.rotation.set(Math.PI / 2, 0, rand(-0.5, 0.5) + 1.2); m.rotation.order = 'YXZ'; m.position.set(x, 0.62, z); field.add(m); contact(2.4, 2.2, x + 0.4, z - 0.4); solids.push({ x, z, hx: 0.7, hz: 0.7, h: 1.25 });
  }
  const walls = [0xcfc8b8, 0xb9b3a6, 0xd8d2c2, 0x9c7f68].map(c => lam(c)), roofs = [0x7a4436, 0x5e4a42, 0x8a5140].map(c => lam(c)), pane = lam(0x2b3338);
  const house = (x, z, w, d, h, a, barn) => {
    const o = new THREE.Group(), wall = barn ? lam(0x6d5a48) : walls[houses.length % 4], rise = d * 0.36, sh = new THREE.Shape(); box(w, h, d, wall, 0, h / 2, 0, o);
    sh.moveTo(-d / 2 - 0.4, 0); sh.lineTo(d / 2 + 0.4, 0); sh.lineTo(0, rise + 0.3); const rf = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w + 0.6, bevelEnabled: false }), roofs[houses.length % 3]); rf.rotation.y = Math.PI / 2; rf.position.set(-w / 2 - 0.3, h, 0); o.add(rf);
    if (barn) box(3.2, 3, 0.1, pane, 0, 1.5, d / 2 + 0.03, o); else { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(1, 1.2, 0.06, pane, (i - 1) * w * 0.3, h * 0.55, s * (d / 2 + 0.02), o); box(0.6, 1.4, 0.6, roofs[1], w * 0.2, h + rise * 0.8, 0, o); }
    o.position.set(x, heightAt(x, z) - 0.2, z); o.rotation.y = a; field.add(o); houses.push([x, z, w, d, a]); solids.push({ x, z, y: heightAt(x, z), hx: (w + d) / 4 + 1, hz: (w + d) / 4 + 1, h: h + rise * 0.7 });
  };
  for (let i = 0; i < 13; i++) { const x = -330 + (i % 5) * 30 + rand(-7, 7), z = -300 + Math.floor(i / 5) * 32 + rand(-6, 6); house(x, z, rand(9, 13), rand(7, 9), rand(3.2, 5.4), rand(-0.3, 0.3) + (i % 2) * 1.57); }
  house(236, -236, 12, 8.5, 4.6, 0.3); house(262, -222, 24, 11, 5, 1.8, true); house(246, -204, 16, 9, 4, 0.3, true); house(-60, 232, 11, 8, 4.4, 0.2); house(-36, 246, 18, 10, 4.5, 1.7, true);
}

houses.push([21, 34, 11, 5, 0]);
const original = { solids, houses };
const loaded = new Map();
export function setLocation(id, wind) {
  if (!Object.hasOwn(sites, id)) id = 'field';
  if (current) current.root.visible = false;
  locationId = id;
  field.visible = id === 'field';
  markings.visible = field.visible || id === 'valley';
  if (!field.visible && !loaded.has(id)) {
    const site = sites[id](vegetation);
    site.solids.push({ x: -13, z: -13, hx: 0.1, hz: 0.1, h: 5.1 });
    scene.add(site.root); loaded.set(id, site);
  }
  current = loaded.get(id);
  if (current) current.root.visible = true;
  ({ solids, houses } = current || original);
  wind.deckSpeed = id === 'carrier' ? SHIP_SPEED : 0;
}

// Where floatplanes start at this location, if it has a lake.
export const lakeStart = () => current?.lake;
// You stand beside the runway, or on the shore while flying from the lake.
export function placePilot(lake) {
  const [x, z] = lake ? lake.pilot : [0, 14];
  Object.assign(PILOT, { x, z, y: lake ? heightAt(x, z) : 0 });
  pilot.position.set(x, PILOT.y, z);
}

// ---------- windsock ----------
const sock = new THREE.Group(), rings = [];
{
  const x = -13, z = -13, pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 5, 12), alu); pole.position.set(x, 2.5, z); scene.add(pole); solids.push({ x, z, hx: 0.1, hz: 0.1, h: 5.1 });
  sock.position.set(x, 4.9, z); scene.add(sock);
  let parent = sock;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group(); seg.position.z = i ? 0.42 : 0.08;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.235 - i * 0.03, 0.265 - i * 0.03, 0.43, 24, 1, true), lam(i % 2 ? 0xdcdcd6 : 0xc4481c, { side: THREE.DoubleSide }));
    m.rotation.x = Math.PI / 2; m.position.z = 0.21; seg.add(m); parent.add(seg); rings.push(seg); parent = seg;
  }
}
let sockA = 0, sockT = 0;
export function updateField(dt, wind) {
  current?.update?.(dt);
  sockT += dt;
  const w = wind.at(5), v = Math.hypot(w[0], w[2]), a = Math.atan2(w[0], w[2]);
  let d = a - sockA; d = Math.atan2(Math.sin(d), Math.cos(d)); if (v > 0.2) sockA += d * Math.min(1, dt * 2.5);
  sock.rotation.y = sockA;
  const droop = 1.45 * (1 - smooth(0, 7, v));
  rings.forEach((r, i) => { r.rotation.x += ((i ? droop * 0.1 : droop * 0.72) + Math.sin(sockT * (3 + v) - i) * 0.035 * Math.min(1, v / 3) - r.rotation.x) * Math.min(1, dt * 5); });
}
