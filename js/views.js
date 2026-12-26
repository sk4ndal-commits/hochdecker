// All the places you can watch from. Each camera keeps its own smoothing, so two can run at once.
import { G, canvas, clamp, lerp, smooth } from './core.js';
import { profile } from './save.js';
import { PILOT, heightAt } from './field.js';

export const VIEWS = [
  { id: 'pilot', name: 'From the ground' }, { id: 'chase', name: 'Chase' }, { id: 'high', name: 'High chase' }, { id: 'onboard', name: 'Onboard' },
  { id: 'wing', name: 'Wing camera' }, { id: 'above', name: 'From above' }, { id: 'flyby', name: 'Fly-by' },
];
const V = () => new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), tmp = V(), want = V(), back = V(), side = V();
const mem = [0, 1].map(() => ({ snap: true, look: V(), dir: V(), fov: 50, at: null, id: '' }));
export const freshView = () => mem.forEach(m => { m.snap = true; m.at = null; });

// dragging looks around in the chase views, the wheel changes the distance
const orbit = { yaw: 0, pitch: 0, zoom: 1, held: false, idle: 0 };
export function initViews() {
  let id = null, x = 0, y = 0; const chasing = () => G.state === 'fly' && ['chase', 'high'].includes(profile.view);
  canvas.addEventListener('pointerdown', e => { if (!chasing()) return; id = e.pointerId; x = e.clientX; y = e.clientY; orbit.held = true; canvas.setPointerCapture(id); });
  canvas.addEventListener('pointermove', e => { if (e.pointerId !== id) return; orbit.yaw -= (e.clientX - x) * 0.006; orbit.pitch = clamp(orbit.pitch + (e.clientY - y) * 0.005, -0.5, 1.2); x = e.clientX; y = e.clientY; });
  const up = e => { if (e.pointerId === id) { id = null; orbit.held = false; orbit.idle = 0; } }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { if (chasing()) orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * 0.001), 0.6, 4); }, { passive: true });
}

export function placeView(cam, id, pos, quat, dt, n) {
  const m = mem[n], c = G.craft, spec = G.model, size = c.quad ? 0.62 : c.heli ? spec.rotor.r * 2.27 : spec.length || Math.min(spec.wing.span, 2.1), h = c.height || 0; if (m.id !== id) { m.id = id; m.snap = true; m.at = null; }
  let f = 55; cam.up.set(0, 1, 0);
  const watch = tight => { const d = cam.position.distanceTo(pos); return clamp(2 * Math.atan(size * 4.2 / d) * 57.3, tight, 52); };
  if (id === 'pilot') {
    cam.position.set(PILOT.x, PILOT.y + PILOT.eye, PILOT.z); if (m.snap) m.look.copy(pos); else m.look.lerp(pos, 1 - Math.exp(-dt * 14));
    tmp.copy(m.look); tmp.y += 0.05 * Math.min(cam.position.distanceTo(pos), 20); cam.lookAt(tmp); f = profile.settings.zoom ? watch(13) : 50;
  } else if (id === 'chase' || id === 'high') {
    const high = id === 'high', fw = tmp.set(...c.forward()); want.set(c.v[0], c.v[1] * 0.6, c.v[2]); const sp = want.length(); fw.y *= 0.5;
    if (c.heli && (c.beginner || !c.quad)) { fw.y = 0; want.copy(fw).normalize(); } else want.lerp(fw, sp > 3 ? 0.35 / (1 + sp) : 1).normalize();
    if (c.rocket || c.hover) want.copy(fw).setY(0).normalize();
    if (high) { want.y = 0; want.normalize(); }
    if (m.snap || m.dir.lengthSq() < 0.1) m.dir.copy(want); else m.dir.lerp(want, 1 - Math.exp(-dt * (high ? 2 : 3.2))).normalize();
    if (n === 0 && !orbit.held && (orbit.idle += dt) > 2) { const k = Math.exp(-dt * 2); orbit.yaw = Math.atan2(Math.sin(orbit.yaw), Math.cos(orbit.yaw)) * k; orbit.pitch *= k; }
    const yaw = n ? 0 : orbit.yaw, zoom = n ? 1 : orbit.zoom, up = high ? 0.62 : 0.25 + 0.16 * smooth(12, 60, h); // the higher you are, the more it looks down on the ground
    back.copy(m.dir).negate().applyAxisAngle(Y, yaw); side.crossVectors(Y, back).normalize(); back.applyAxisAngle(side, -clamp(up + (n ? 0 : orbit.pitch), -0.6, 1.4));
    // Ease back during the flare so the deployed drag chute stays in view.
    const extra = spec.orbiter && !high ? 2.4 * (1 - smooth(0, 5, h)) : 0;
    cam.position.copy(pos).addScaledVector(back, (size * (high ? 4.2 : 1.85) + extra) * zoom); cam.position.y = Math.max(cam.position.y, heightAt(cam.position.x, cam.position.z) + 0.3);
    const ahead = Math.abs(yaw) > 0.05 || (!n && Math.abs(orbit.pitch) > 0.05) ? 0 : high ? 0.6 : 1.2; m.ahead = m.snap ? ahead : lerp(m.ahead ?? ahead, ahead, 1 - Math.exp(-dt * 4)); cam.lookAt(tmp.copy(pos).addScaledVector(m.dir, m.ahead)); f = 60;
  } else if (id === 'onboard') {
    cam.position.set(...spec.eye).applyQuaternion(quat).add(pos); cam.quaternion.copy(quat); cam.rotateX(spec.tilt || -0.09); f = 78;
  } else if (id === 'wing') {
    // clamped to the wing, or to the tail boom when there is no wing: you see the model and the ground move together
    const w = spec.wing, at = w ? [-w.span * 0.47, w.y + Math.sin(w.dihedral / 57.3) * w.span * 0.47 + 0.13, w.z + 0.36] : c.quad ? [0.05, 0.17, 0.4] : [0.1, 0.2, 0.85], to = w ? [w.span * 0.12, -0.12, -0.75] : [0, -0.08, -1];
    cam.up.set(0, 1, 0).applyQuaternion(quat); cam.position.set(...at).applyQuaternion(quat).add(pos); cam.lookAt(tmp.set(...to).applyQuaternion(quat).add(pos)); f = 74;
  } else if (id === 'above') {
    cam.up.set(0, 0, -1); cam.position.set(pos.x, pos.y + size * 8 + Math.min(h, 60) * 0.12, pos.z); cam.lookAt(pos); f = 50;
  } else {
    // stands beside the flight path, lets the model pass, then moves ahead again
    const sp = Math.hypot(c.v[0], c.v[2]), gone = m.at && m.at.distanceTo(pos) > Math.max(16, sp * 2.6) && tmp.set(...c.v).dot(want.copy(pos).sub(m.at)) > 0;
    if (!m.at || gone || m.at.distanceTo(pos) > 140) {
      tmp.set(c.v[0], 0, c.v[2]); if (sp < 1) tmp.set(...c.forward()).setY(0); tmp.normalize(); side.crossVectors(tmp, Y); m.side = -(m.side || 1);
      m.at = V().copy(pos).addScaledVector(tmp, Math.max(7, sp * 2)).addScaledVector(side, m.side * (size * 2 + 2)); m.at.y = Math.max(heightAt(m.at.x, m.at.z) + 1.2, pos.y + c.v[1] * 1.5 - size); m.snap = true;
    }
    cam.position.copy(m.at); if (m.snap) m.look.copy(pos); else m.look.lerp(pos, 1 - Math.exp(-dt * 18)); cam.lookAt(m.look); f = watch(16);
  }
  if (cam.aspect < 1) f = Math.min(80, f * 1.25);
  m.fov = m.snap ? f : lerp(m.fov, f, 1 - Math.exp(-dt * 4)); if (Math.abs(cam.fov - m.fov) > 0.01 || n) { cam.fov = m.fov; cam.updateProjectionMatrix(); }
  m.snap = false;
}
