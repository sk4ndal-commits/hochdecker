// Camera-facing patches of mist, drawn in one batch for either camera.
import { scene, smooth } from './core.js';
import { surfaceAt } from './feedback.js';
import { SHIP_SPEED } from './deck.js';
import { rot } from './physics.js';

const pool = Array.from({ length: 1024 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
let count = 0, lastTouch = -1;
const quad = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
geometry.setIndex(quad.index);
geometry.setAttribute('position', quad.attributes.position);
const centers = new THREE.InstancedBufferAttribute(new Float32Array(pool.length * 3), 3);
const sizes = new THREE.InstancedBufferAttribute(new Float32Array(pool.length * 3), 3);
geometry.setAttribute('origin', centers);
geometry.setAttribute('sizeAlpha', sizes);
const mist = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `attribute vec3 origin;
    attribute vec3 sizeAlpha;
    varying vec2 offset;
    varying float alpha;
    void main() {
      offset = position.xy * 2.;
      alpha = sizeAlpha.y;
      vec4 p = modelViewMatrix * vec4(origin, 1.);
      // Foam lies on the surface, spray faces the camera.
      if (sizeAlpha.z > 0.) p += modelViewMatrix * vec4(position.x, 0., -position.y, 0.) * sizeAlpha.x;
      else p.xy += position.xy * sizeAlpha.x;
      gl_Position = projectionMatrix * p;
    }`,
  fragmentShader: `varying vec2 offset;
    varying float alpha;
    void main() {
      float k = max(0., 1. - dot(offset, offset));
      gl_FragColor = vec4(.95, .97, 1., alpha * k * k);
    }`
}));
mist.visible = mist.frustumCulled = false;
scene.add(mist);

function puff(origin, velocity, life, size, growth, alpha, gravity = 0, age = 0, foam = false) {
  if (count === pool.length) return;
  const a = pool[count++];
  a.p.copy(origin); a.v.copy(velocity);
  a.life = life; a.age = age; a.size = size; a.growth = growth; a.alpha = alpha; a.gravity = gravity; a.foam = foam;
}

export function clearEffects() {
  count = 0; lastTouch = -1; mist.visible = false;
}

const p = new THREE.Vector3(), v = new THREE.Vector3(), rand = Math.random;
// Spray thrown out beside the floats and foam left behind on the water, n of each.
function spray(c, n, strength) {
  const { x, y, step } = c.spec.floats, drift = c.carrier ? -SHIP_SPEED : 0;
  for (let i = 0; i < n; i++) {
    const side = rand() < 0.5 ? -1 : 1, out = rand() < 0.5 ? -1 : 1, r = rot(c.q, [side * x + out * 0.045, y, step - rand() * 0.2]);
    const away = rot(c.q, [out, 0, 0]), t = rand() * 0.016;
    p.set(c.p[0] + r[0] - c.v[0] * t, c.waterLevel + 0.02, c.p[2] + r[2] - c.v[2] * t);
    v.set(drift, 0, 0); puff(p, v, 0.8 + rand() * 0.9, 0.09, 0.4, 0.42, 0, 0, true);
    if (strength < 0.15) continue;
    const speed = strength * (0.4 + rand() * 1.3);
    v.set(drift + c.v[0] * 0.3 + away[0] * speed, strength * (0.5 + rand() * 1.5), c.v[2] * 0.3 + away[2] * speed);
    puff(p, v, 2 * v.y / 9.81 + 0.05, 0.025 + rand() * 0.04, 0.12, 0.75, 9.81);
  }
}
let wakeDue = 0;
function wake(c, dt) {
  const speed = Math.hypot(c.v[0] + (c.carrier ? SHIP_SPEED : 0), c.v[2]);
  if (!c.afloat || speed < 0.8) { wakeDue = 0; return; }
  wakeDue += dt * Math.min(speed, 12) * 13;
  const n = Math.floor(wakeDue); wakeDue -= n;
  spray(c, n, smooth(1.5, 9, speed));
}
export function touchdown(c, site) {
  if (c.spec.type !== 'plane' || c.time - lastTouch < 0.6 || Math.hypot(c.v[0], c.v[2]) < 3) return;
  lastTouch = c.time;
  if (c.afloat) { spray(c, 70, 1 + Math.min(1, c.touch * 0.5)); return; }
  const wind = c.wind.at(0);
  for (const wheel of c.spec.wheels) {
    if (wheel[3]) continue;
    const r = rot(c.q, wheel), x = c.p[0] + r[0], z = c.p[2] + r[2];
    const surface = surfaceAt(site, x, z);
    if (!surface || surface === 'grass') continue;
    for (let i = 0; i < 12; i++) {
      const t = rand() * 0.035;
      p.set(x + t * c.v[0], 0.04, z + t * c.v[2]);
      v.set(wind[0] + rand() - 0.5, 0.2 + rand() * 0.5, wind[2] + rand() - 0.5);
      puff(p, v, 0.55 + rand() * 0.45, 0.13, 0.6, 0.45);
    }
  }
}

export function splash(c) {
  const scale = 0.6 + 0.6 * smooth(0, 25, c.impact), drift = c.carrier ? -SHIP_SPEED : 0;
  p.set(...c.waterImpact);
  for (let i = 0; i < 180; i++) {
    const angle = rand() * Math.PI * 2, speed = scale * (0.5 + rand() * 2.4);
    v.set(Math.cos(angle) * speed + drift, scale * (1.3 + rand() * 4.5), Math.sin(angle) * speed);
    if (i < 110) puff(p, v, 2 * v.y / 9.81, 0.04 + rand() * 0.08, 0, 1, 9.81);
    else if (i < 150) puff(p, v.multiplyScalar(0.65), 0.65, 0.24, 0.8, 0.5, 4);
    else { v.y = 0.04; puff(p, v, 1.25, 0.26, 0.9, 0.8, 0, 0, true); }
  }
}

// Sample along the path between frames so wingtip trails stay continuous at speed.
const tipPosition = new THREE.Vector3();
function vapor(mesh, c, dt) {
  const strength = c.onGround || c.hover ? 0 : smooth(10, 16, c.air) * smooth(1.25, 2.4, c.normalLoad);
  if (strength) v.set(...c.wind.at(c.height));
  for (const tip of mesh.userData.tips) {
    tip.getWorldPosition(tipPosition);
    const prev = tip.userData.previous ??= tipPosition.clone();
    if (strength) {
      const n = Math.min(180, Math.ceil(prev.distanceTo(tipPosition) / 0.03));
      for (let i = 0; i < n; i++) {
        const age = dt * i / n;
        p.lerpVectors(tipPosition, prev, i / n).addScaledVector(v, age);
        puff(p, v, 0.24, 0.068, 0.09, strength * 0.21, 0, age);
      }
    }
    prev.copy(tipPosition);
  }
}

export function updateEffects(mesh, c, dt) {
  for (let i = count - 1; i >= 0; i--) {
    const a = pool[i];
    a.age += dt;
    if (a.age >= a.life) { pool[i] = pool[--count]; pool[count] = a; continue; }
    a.p.addScaledVector(a.v, dt); a.p.y -= a.gravity * dt * dt / 2; a.v.y -= a.gravity * dt;
  }
  if (!c.crashed && c.spec.group === 'mil' && c.motor.jet) vapor(mesh, c, dt);
  if (!c.crashed && c.spec.floats) wake(c, dt);
  mist.visible = count > 0;
  if (!count) return;
  for (let i = 0; i < count; i++) {
    const a = pool[i], t = a.age / a.life;
    centers.setXYZ(i, a.p.x, a.p.y, a.p.z);
    sizes.setXYZ(i, a.size + a.growth * t, a.alpha * (1 - t) ** 2, a.foam);
  }
  geometry.instanceCount = count;
  centers.needsUpdate = sizes.needsUpdate = true;
}
