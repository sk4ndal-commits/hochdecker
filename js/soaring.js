// What you see of rising air and the winch launch: birds circling in thermals, the winch, its cable and parachute.
import { scene, hue, smooth } from './core.js';
import { heightAt, solids } from './field.js';

// ---------- birds ----------
const plumage = new THREE.MeshLambertMaterial({ color: hue(0x2b2622), side: THREE.DoubleSide });
function wing(s) {
  const g = new THREE.BufferGeometry(), p = [[0, 0, -0.1], [0.34, 0.03, -0.15], [0.7, 0.05, 0.02], [0.33, 0.02, 0.11], [0, 0, 0.13]].map(([x, y, z]) => [x * s, y, z]), v = [];
  for (const [a, b, c] of [[0, 1, 4], [1, 3, 4], [1, 2, 3]]) v.push(...p[a], ...p[b], ...p[c]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return new THREE.Mesh(g, plumage);
}
const flocks = [];
for (let t = 0; t < 4; t++) flocks.push(Array.from({ length: 3 }, (_, i) => {
  const g = new THREE.Group(), l = wing(-1), r = wing(1), b = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), plumage), tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 3), plumage);
  b.scale.set(0.8, 0.7, 3); tail.rotation.x = -Math.PI / 2; tail.scale.z = 0.15; tail.position.z = 0.24; g.add(l, r, b, tail); g.scale.setScalar(1.25); scene.add(g);
  return { g, l, r, a: i * 2.1 + t, h: 34 + i * 13 + t * 4, k: 0.4 + i * 0.13, flap: Math.random() * 9 };
}));

// ---------- winch ----------
const paint = c => new THREE.MeshStandardMaterial({ color: hue(c), roughness: 0.5, envMapIntensity: 0.5 }), winch = new THREE.Group();
{
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); winch.add(o); return o; };
  add(new THREE.BoxGeometry(0.7, 0.1, 0.9), paint(0x3b4247), 0, 0.16, 0); add(new THREE.BoxGeometry(0.4, 0.34, 0.3), paint(0xc4481c), 0, 0.38, 0.26);
  for (const x of [-0.24, 0.24]) { const d = add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 28), paint(0x9da3a7), x * 0.75, 0.42, -0.18); d.rotation.z = Math.PI / 2; const w = add(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 20), paint(0x17181a), x * 1.7, 0.14, 0.2); w.rotation.z = Math.PI / 2; }
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 20), paint(0x55524a), 0, 0.42, -0.18).rotation.z = Math.PI / 2; winch.visible = false; scene.add(winch);
}
const N = 24, line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)), new THREE.LineBasicMaterial({ color: 0x33383a, transparent: true, opacity: 0.75 }));
line.frustumCulled = false; line.visible = false; scene.add(line);
const chute = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 8, 0, 6.3, 0, 1.3), new THREE.MeshLambertMaterial({ color: hue(0xc4481c), side: THREE.DoubleSide })); chute.visible = false; scene.add(chute);
let block = null, obstacles = null, drop = null;
const end = new THREE.Vector3(), a = new THREE.Vector3();

export function resetSoaring(c) {
  if (block) { obstacles.splice(obstacles.indexOf(block), 1); block = null; }
  drop = null; chute.visible = false; winch.visible = !!c.tow; line.visible = !!c.tow;
  if (c.tow) { const p = c.tow.p; winch.position.set(p[0], heightAt(p[0], p[2]), p[2]); winch.rotation.y = Math.atan2(p[0] - c.p[0], p[2] - c.p[2]); obstacles = solids; block = { x: p[0], z: p[2], hx: 0.4, hz: 0.45, h: 0.7 }; solids.push(block); }
}
export function updateSoaring(dt, wind, c, pos, quat) {
  flocks.forEach((f, i) => {
    const t = wind.thermals[i], show = t && wind.lift > 0 ? smooth(4, 18, t.age) * (1 - smooth(t.life - 18, t.life, t.age)) : 0;
    for (const b of f) {
      b.g.visible = show > 0.02; if (!b.g.visible) continue;
      const r = t.r * b.k + 3; b.a += dt * 7.5 / r; b.flap += dt; b.g.scale.setScalar(1.25 * show);
      b.g.position.set(t.x + Math.cos(b.a) * r, heightAt(t.x, t.z) + b.h + Math.sin(b.a * 0.7) * 3, t.z + Math.sin(b.a) * r);
      b.g.rotation.set(0, -b.a + Math.PI, 0); b.g.rotateZ(-0.35); // banked into the circle
      const beat = b.flap % 9 < 1.4 ? Math.sin(b.flap * 15) * 0.4 : 0.1; b.l.rotation.z = -beat; b.r.rotation.z = beat;
    }
  });
  if (!c.tow || !line.visible) return;
  const w = c.tow.p, P = line.geometry.attributes.position;
  if (c.tow.state === 'done') { // the cable falls away under its little parachute while the winch reels it in
    if (!drop) { drop = { p: end.clone() }; chute.visible = true; }
    drop.p.y -= 3.2 * dt; drop.p.x += (w[0] - drop.p.x) * dt * 0.35; drop.p.z += (w[2] - drop.p.z) * dt * 0.35; end.copy(drop.p); chute.position.copy(end); chute.position.y += 0.4;
    if (end.y < heightAt(end.x, end.z) + 0.1) { line.visible = chute.visible = false; return; }
  } else end.set(...c.spec.winch.hook).applyQuaternion(quat).add(pos);
  const sag = c.tow.state === 'pull' ? 0.6 : 0.05;
  for (let i = 0; i < N; i++) { const k = i / (N - 1); a.set(w[0], w[1] + 0.3, w[2]).lerp(end, k); a.y = Math.max(a.y - Math.sin(k * Math.PI) * sag, 0.02); P.setXYZ(i, a.x, a.y, a.z); } P.needsUpdate = true;
}
