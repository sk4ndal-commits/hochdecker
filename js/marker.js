// The height line: from the model straight down to a ring on the ground, with a bead every 10 metres.
import { scene, smooth } from './core.js';
import { heightAt } from './field.js';

const mat = o => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, toneMapped: false, ...o });
const line = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), mat()), ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 56), mat({ depthTest: false, side: THREE.DoubleSide })), dot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), mat({ depthTest: false, side: THREE.DoubleSide }));
const MAX = 40, beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mat(), MAX), M = new THREE.Matrix4();
ring.rotation.x = dot.rotation.x = -Math.PI / 2; beads.frustumCulled = line.frustumCulled = false; for (const o of [line, ring, dot, beads]) { o.renderOrder = 5; o.visible = false; scene.add(o); }

export function updateMarker(c, pos, cam, on) {
  const g = heightAt(pos.x, pos.z), h = pos.y - g, k = on ? smooth(4, 12, h) : 0; for (const o of [line, ring, dot, beads]) o.visible = k > 0.01; if (k <= 0.01) return;
  // thickness follows the distance to the camera, top and bottom separately, so it stays a fine line at any range
  const px = d => d * Math.tan(cam.fov / 114.6) * 0.0022, near = cam.position.distanceTo(pos), len = Math.max(0.1, h - 0.5), foot = Math.hypot(cam.position.x - pos.x, cam.position.y - g, cam.position.z - pos.z);
  line.position.set(pos.x, g + len / 2, pos.z); line.scale.y = len; const a = line.geometry.attributes.position, b = line.geometry.attributes.normal; for (let i = 0; i < a.count; i++) { const w = px(a.getY(i) > 0 ? near : foot) * 0.6; a.setX(i, b.getX(i) * w); a.setZ(i, b.getZ(i) * w); } a.needsUpdate = true; line.material.opacity = 0.5 * k;
  const r = Math.max(0.9, px(foot) * 16); for (const o of [ring, dot]) { o.position.set(pos.x, g + 0.05, pos.z); o.scale.setScalar(r); o.material.opacity = 0.85 * k; }
  let n = 0; for (let m = 10; m < h - 1 && n < MAX; m += 10) { const s = px(Math.hypot(cam.position.x - pos.x, cam.position.y - g - m, cam.position.z - pos.z)) * (m % 50 ? 2 : 3.6); beads.setMatrixAt(n++, M.makeScale(s, s, s).setPosition(pos.x, g + m, pos.z)); }
  beads.count = n; beads.instanceMatrix.needsUpdate = true; beads.material.opacity = 0.9 * k;
}
