// Flow: menu, flying, crashes, cameras and the frame loop.
import { G, $, scene, camera, renderer, clamp, lerp, smooth, isTouch, hue, low } from './core.js';
import { profile, save } from './save.js';
import { MODELS, modelById } from './models.js';
import { WINDS, Wind } from './wind.js';
import { Craft, STEP } from './physics.js';
import { buffetLevel, landingReport } from './feedback.js';
import { clearEffects, touchdown, splash, updateEffects } from './effects.js';
import { buildCraft, animate } from './build.js';
import { PILOT, heightAt, hitsSolid, pilot, tufts, setLocation, locationId, lakeStart, placePilot, updateField, aimSun, updateBlob } from './field.js';
import { initViews, placeView, freshView, VIEWS } from './views.js';
import { updateMarker } from './marker.js';
import { updateSoaring, resetSoaring } from './soaring.js';
import { initInput, readInput, resetSticks, centreThrottle, toggleFlap, drawTouch, status, startWizard, stopWizard, clearPad } from './input.js';
import { initAudio, updateAudio, applyVolume, sfx } from './audio.js';
import { AutoScale, FrameRate, setGraphics } from './quality.js';
import { SHIP_SPEED } from './deck.js';
import { updateHud, paintMap, banner, clearBanner, hint, clearTrail } from './hud.js';

const V3 = THREE.Vector3, pos = new V3(), quat = new THREE.Quaternion(), prev = { p: [0, 0, 0], q: [0, 0, 0, 1] };
let mesh = null, debris = [], acc = 0, last = 0, crashT = 0, flown = 0, airborne = false, landing = null, warned = 0, menuA = 0.6, tipT = 0;
G.wind = new Wind(profile.wind.speed, profile.wind.from, profile.wind.gust); setLocation(profile.location, G.wind);
G.wind.setThermals(profile.wind.lift, heightAt);

// ---------- model and start position ----------
const detached = [];
function disposeModel(o) {
  scene.remove(o);
  o.traverse(child => {
    if (child.isSprite) { child.material.dispose(); return; } // shared lens and sprite geometry
    child.geometry?.dispose(); child.material?.map?.dispose();
  });
}
function dropMesh() {
  if (mesh) disposeModel(mesh);
  for (const { o } of [...debris, ...detached]) disposeModel(o);
  debris = []; detached.length = 0;
}
function selectModel(id) {
  profile.model = modelById(id).id;
  toRunway();
}
function createCraft(model) {
  return new Craft(model, { ground: heightAt, wind: G.wind, carrier: locationId === 'carrier', waterLevel: locationId === 'valley' ? -1 : undefined });
}
const lake = () => G.model.floats && lakeStart(), home = () => lake() ? 'lake' : 'runway';
function toRunway() {
  dropMesh(); clearEffects();
  G.model = modelById(profile.model); placePilot(lake());
  const c = G.craft = createCraft(G.model);
  mesh = buildCraft(G.model); scene.add(mesh);
  const right = c.carrier || Math.sin(profile.wind.from * Math.PI / 180) >= 0 ? 1 : -1;
  const heading = -right * Math.PI / 2;
  if (c.rocket) c.reset(0, locationId === 'kennedy' ? -16 : 0);
  else if (c.spec.orbiter) {
    c.launch(26, c.spec.cruise, heading);
    const wind = G.wind.at(20);
    c.v[0] += wind[0]; c.v[2] += wind[2];
    c.p[0] = -right * clamp(118 + right * wind[0] * 6, 65, 165);
    c.p[2] = -wind[2] * 6;
    mesh.userData.up = true; mesh.userData.fold = 1;
  } else if (c.heli) c.reset();
  else if (lake()) c.reset(lake().x - right * lake().run, lake().z, heading);
  else c.reset(-right * (c.carrier ? 54 : G.model.start || 22), 0, heading);
  c.beginner = profile.settings.beginner; resetSticks(); clearTrail(); clearBanner(); resetSoaring(c); c.climb = 0;
  Object.assign(prev, { p: c.p.slice(), q: c.q.slice() }); acc = 0; crashT = 0; flown = 0; airborne = false; landing = null; tipT = 0; freshView();
  if (G.state !== 'menu') refresh();
}
// Separate in the carrier aircraft's frame and keep flying the orbiter.
// The saved model stays the 747 so reset always starts with the pair.
function releaseShuttle() {
  const carrier = G.craft;
  if (carrier.onGround || carrier.height < 15 || carrier.air < 13 || carrier.up()[1] < 0.85) {
    banner('Hold release', 'Level out above 15 m at 47 km/h or more'); return;
  }
  mesh.position.set(...carrier.p); mesh.quaternion.set(...carrier.q);
  const shuttle = mesh.userData.shuttle;
  scene.attach(shuttle);
  carrier.beginner = true;
  detached.push({ o: mesh, age: 0, aircraft: carrier });
  mesh = shuttle;
  G.model = modelById(carrier.spec.payload);
  const c = G.craft = createCraft(G.model);
  c.beginner = carrier.beginner;
  c.p = mesh.position.toArray(); c.q = carrier.q.slice(); c.v = carrier.v.slice(); c.v[1] += 1.8;
  c.onGround = false; c.air = carrier.air; c.height = carrier.height; c.climb = c.v[1];
  mesh.userData.fold = 1; mesh.userData.up = true;
  prev.p = c.p.slice(); prev.q = c.q.slice();
  refresh(); banner('Enterprise released', 'Glide to the runway');
}

function separateStage(c, stage) {
  mesh.position.set(...c.p); mesh.quaternion.set(...c.q);
  const o = mesh.userData.stages[stage];
  scene.attach(o);
  detached.push({ o, v: new V3(...c.v).add(new V3(0, -2, 0)), age: 0 });
  banner('Stage ' + (stage + 1) + ' separated', 'Stage ' + (stage + 2) + ' ignition', 1.4);
}
function updateDetached(dt) {
  for (let i = detached.length - 1; i >= 0; i--) {
    const d = detached[i]; d.age += dt;
    const p = d.o.position;
    if (d.aircraft) {
      const c = d.aircraft;
      const n = Math.ceil(dt / STEP);
      for (let j = 0; j < n; j++) c.step({ thr: c.trimmed.thr, ail: 0.55, ele: d.age < 1 ? -0.15 : 0 }, dt / n);
      p.set(...c.p); d.o.quaternion.set(...c.q); animate(d.o, c, dt);
    } else {
      d.v.y -= 9.81 * dt; d.o.rotateZ(dt * 0.9);
      p.addScaledVector(d.v, dt);
    }
    if (d.age > 15 || d.aircraft?.crashed || p.y < heightAt(p.x, p.z)) { disposeModel(d.o); detached.splice(i, 1); }
  }
}

function crash() {
  const c = G.craft; crashT = 3.2; sfx.crash(camera.position.distanceTo(pos)); banner('Crashed', `Back to the ${home()} in a moment`);
  mesh.position.set(...c.p); mesh.quaternion.set(...c.q); mesh.updateMatrixWorld(true);
  mesh.traverse(o => { if (o.isSprite) o.visible = false; });
  for (const o of [...mesh.children]) {
    scene.attach(o); const k = 0.35;
    debris.push({ o, v: new V3(c.v[0] * k + (Math.random() - 0.5) * 3, Math.abs(c.v[1]) * 0.25 + 1 + Math.random() * 2, c.v[2] * k + (Math.random() - 0.5) * 3), w: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14) });
  }
  if (c.waterImpact) { splash(c); return; }
  const mud = new THREE.MeshLambertMaterial({ color: hue(0x5a4a33) }), geo = new THREE.TetrahedronGeometry(0.035);
  if (c.height < 1.5) for (let i = 0; i < 26; i++) { const o = new THREE.Mesh(geo, mud); o.position.set(...c.p); scene.add(o); debris.push({ o, v: new V3((Math.random() - 0.5) * 5 + c.v[0] * 0.2, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 5 + c.v[2] * 0.2), w: new V3(9, 4, 6) }); }
}
const spin = new THREE.Quaternion();
function updateDebris(dt) {
  for (const d of debris) {
    d.v.y -= 9.81 * dt; d.o.position.addScaledVector(d.v, dt);
    const a = d.w.length() * dt; if (a > 1e-4) d.o.quaternion.premultiply(spin.setFromAxisAngle(d.w.clone().normalize(), a));
    const g = heightAt(d.o.position.x, d.o.position.z) + 0.05; if (d.o.position.y < g) { d.o.position.y = g; d.v.y = Math.abs(d.v.y) > 1 ? -d.v.y * 0.3 : 0; d.v.x *= 0.75; d.v.z *= 0.75; d.w.multiplyScalar(0.7); }
  }
}

// ---------- flying ----------
function fly(dt) {
  readInput(dt); const c = G.craft; updateDetached(dt);
  if (c.crashed) { updateDebris(dt); if ((crashT -= dt) <= 0) toRunway(); return; }
  acc = Math.min(acc + dt, 0.1);
  while (acc >= STEP) {
    prev.p = c.p.slice(); prev.q = c.q.slice(); const was = c.onGround, stage = c.stage;
    const vx = c.v[0], vz = c.v[2];
    G.wind.step(STEP); c.step(G.sticks); acc -= STEP;
    if (c.rocket && stage !== c.stage && c.running) separateStage(c, stage);
    if (!c.crashed && c.height < 60 && hitsSolid(c.p)) c.crash();
    if (c.crashed) { crash(); return; }
    if (!was && c.onGround && airborne) {
      // Keep the first contact through any small bounces during rollout.
      landing ??= landingReport(Math.hypot(vx, vz), c.touch);
      if (c.touch > 0.25) (c.afloat ? sfx.water : sfx.touch)(c.touch);
      touchdown(c, locationId);
    }
  }
  c.climb = lerp(c.climb || 0, c.v[1], 1 - Math.exp(-dt * 2.5)); G.flown = flown;
  if (!c.onGround) {
    flown += dt;
    if (c.height > 1.5) { airborne = true; landing = null; }
  }
  // a floatplane never stops completely: it drifts with the wind, or with the sea past the ship
  const slow = Math.hypot(c.v[0] + (c.afloat && c.carrier ? SHIP_SPEED : 0), c.v[1], c.v[2]) < (c.afloat ? 1 : 0.4);
  if (landing && c.onGround && slow && c.up()[1] > 0.7) {
    airborne = false; const t = Math.round(flown); flown = 0;
    let extra = ''; if (c.tow) { const old = profile.best[G.model.id] || 0; if (t > old) { profile.best[G.model.id] = t; save(); extra = old ? ', your longest flight' : ''; } else extra = `, your best is ${Math.floor(old / 60)}:${String(old % 60).padStart(2, '0')}`; }
    banner(landing.title, `${landing.stats}\n${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} in the air${extra}`, 5);
    landing = null;
  }
  tipT = slow && c.height < 0.6 && c.up()[1] < 0.5 ? tipT + dt : 0;
  const dist = Math.hypot(c.p[0] - PILOT.x, c.p[2] - PILOT.z);
  if (dist > 1000) { toRunway(); banner('Signal lost', 'It flew out of range', 3); }
  if (!c.rocket && c.battery < 0.2 && warned !== 1 && c.battery > 0) { warned = 1; sfx.beep(); banner(c.motor.jet ? 'Fuel low' : 'Battery low', 'Time to land'); } else if (c.battery > 0.5) warned = 0;
  hint(!c.rocket && !c.hover && c.height > 3 && c.climb < -2.5 && c.height / -c.climb < 2.6 && !c.heli ? 'Ground close. Pull up.' : advice(c, dist));
}
function advice(c, dist) {
  const key = !isTouch && !status.pad;
  if (status.locked && !c.spec.orbiter) return 'Pull the throttle all the way down to unlock the motor';
  if (c.rocket) return c.onGround ? (c.cut ? 'Motor off' : key ? 'Hold W to launch' : 'Raise throttle to launch') :
    c.running ? 'Stage ' + (c.stage + 1) + ' burning' : 'Burnout. Reset for another launch.';
  if (c.spec.orbiter) return c.chute ? 'Drag chute deployed' : 'Unpowered glide. Flare just above the runway.';
  if (c.hover && !c.cut && c.battery > 0) return key ? 'W / S to climb or descend. F for forward flight.' : 'Centre throttle to hover';
  if (c.spec.payload && c.height >= 15 && !c.cut && c.battery > 0) return key ? 'Level out and press F to release Enterprise' : 'Level out to release Enterprise';
  if (c.catapult === 'ready' && !c.cut) return 'Full throttle for catapult launch';
  if (c.wire) return 'Wire caught';
  if (tipT > 1) return `Tipped over. ${key ? 'Press R' : 'Reset'} to set it back on the ${home()}.`;
  if (c.battery <= 0) return c.heli ? 'Battery empty' : `${c.motor.jet ? 'Fuel' : 'Battery'} empty. Glide it down.`;
  if (c.cut && !c.tow) return key ? 'Motor off. Press M to switch it back on.' : 'Motor off';
  if (c.tow) {
    if (c.tow.state === 'ready') return key ? 'Hold W for the winch launch' : 'Push the throttle up for the winch launch';
    if (c.tow.state === 'pull') return c.height > 3 ? (key ? 'Climbing on the cable. M lets go early.' : 'Climbing on the cable') : '';
    if (c.lift > 0.7 && c.height > 12) return 'Rising air. Circle here.';
    if (c.onGround && Math.hypot(...c.v) < 0.4) return key ? 'Press R for another launch' : 'Reset for another launch';
  }
  if (dist > (G.model.far || 420)) return 'Far away. Turn back towards the field.';
  if (airborne) return !c.heli && c.stall > 0.5 && c.height > 1 ? 'Stall. Let the nose drop and add throttle.' : '';
  if (c.heli) return c.running && c.omega < c.spec.rotor.omega * 0.9 ? (c.quad ? '' : 'Rotor speeding up') : c.running ? '' : c.quad ? (key ? 'Hold W to take off' : 'Push the throttle up to take off') : key ? 'Hold W to start the rotor and climb' : 'Push the throttle up to start the rotor and climb';
  if (c.onGround && c.air < 5) return key ? 'Hold W for power, steer with A and D' : 'Add throttle and steer with the rudder';
  if (c.tow) return '';
  return c.onGround && c.air > G.model.cruise * 0.6 ? (key ? `Pull up gently with ${profile.settings.upIsUp ? '↑' : '↓'}` : 'Pull back gently') : '';
}

// ---------- cameras ----------
const second = new THREE.PerspectiveCamera(50, 1.6, 0.05, 4000), look = new V3(), want = new V3(), tmp = new V3();
function updateCamera(dt) {
  if (G.state !== 'menu') { placeView(camera, profile.view, pos, quat, dt, 0); return; }
  // the chosen model turns slowly in front of the camera, to the right of the menu
  const c = G.craft, m = G.model, wide = innerWidth > 760;
  const size = c.quad ? 0.62 : c.heli ? m.rotor.r * 2.27 : c.rocket ? m.length :
    Math.max(Math.min(m.wing.span, 2.1), m.previewLength || 0);
  const r = wide ? size * 2.5 : size * 3.2;
  menuA += dt * 0.16; camera.up.set(0, 1, 0); camera.position.set(Math.cos(menuA) * r, (c.quad ? 0.3 : 0.42) + size * 0.12, Math.sin(menuA) * r).add(pos);
  look.copy(pos); if (wide) look.addScaledVector(want.set(-Math.sin(menuA), 0, Math.cos(menuA)), size * 0.36); else look.y -= size * 0.55; camera.lookAt(look);
  if (camera.fov !== 32) { camera.fov = 32; camera.updateProjectionMatrix(); } freshView();
}
const fromPilot = view => G.state !== 'menu' && view === 'pilot';
// The second camera has its own image, refreshed every other frame and copied into its box in the corner.
const insetImage = new (profile.settings.antialias ? THREE.WebGLMultisampleRenderTarget : THREE.WebGLRenderTarget)(1, 1, { encoding: THREE.sRGBEncoding });
const insetScene = new THREE.Scene(), insetQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { map: { value: insetImage.texture } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'varying vec2 at; uniform sampler2D map; void main(){ gl_FragColor = vec4(texture2D(map, at).rgb, 1.0); }',
}));
insetQuad.frustumCulled = false; insetScene.add(insetQuad);
let insetView = '', insetDt = 0, insetSkip = false;
// true when it rendered, which also brings the shadow up to date
function refreshInset(dt, b) {
  const view = profile.view === 'pilot' ? 'chase' : 'pilot', k = renderer.getPixelRatio(), w = Math.round(b.width * k), h = Math.round(b.height * k);
  insetDt += dt; insetSkip = !insetSkip;
  if (insetSkip && view === insetView && w === insetImage.width && h === insetImage.height) return false;
  insetImage.setSize(w, h); insetView = view; second.aspect = b.width / b.height;
  placeView(second, view, pos, quat, insetDt, 1); insetDt = 0;
  pilot.visible = !fromPilot(view); updateMarker(G.craft, pos, second, profile.settings.line && !G.craft.crashed);
  tufts.visible = false; renderer.setRenderTarget(insetImage); renderer.render(scene, second); renderer.setRenderTarget(null); tufts.visible = true;
  return true;
}
function draw(dt) {
  const box = G.state === 'fly' && profile.settings.inset ? $('inset').getBoundingClientRect() : null, inset = box?.width > 0;
  renderer.shadowMap.autoUpdate = !(inset && refreshInset(dt, box));
  pilot.visible = !fromPilot(profile.view); updateMarker(G.craft, pos, camera, G.state === 'fly' && profile.settings.line && !G.craft.crashed && !['onboard', 'wing'].includes(profile.view));
  renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true;
  if (!inset) return;
  renderer.autoClear = false; renderer.setViewport(box.left, innerHeight - box.bottom, box.width, box.height); renderer.render(insetScene, second);
  renderer.autoClear = true; renderer.setViewport(0, 0, innerWidth, innerHeight);
}
function setView(id) { profile.view = id; freshView(); save(); banner(VIEWS.find(v => v.id === id).name, '', 1); refresh(); }

// ---------- menu ----------
const FROM = ['ahead', 'ahead right', 'the right', 'behind right', 'behind', 'behind left', 'the left', 'ahead left'];
function setWind() { const w = profile.wind; G.wind.set(w.speed, w.from, w.gust); G.wind.setThermals(w.lift, heightAt); save(); refresh(); }
function refresh() {
  stale = true;
  const w = profile.wind, s = profile.settings, m = G.model;
  $('location').value = locationId;
  for (const b of document.querySelectorAll('#models button')) { b.classList.toggle('on', b.dataset.id === m.id); b.setAttribute('aria-pressed', b.dataset.id === m.id); } $('mdesc').textContent = m.desc;
  for (const b of $('winds').children) { const p = WINDS.find(x => x.id === b.dataset.id); b.classList.toggle('on', p.speed === w.speed && (p.gust === w.gust || !p.speed)); }
  $('w-speed').value = w.speed; $('w-gust').value = w.gust; $('w-from').value = w.from; $('w-lift').value = w.lift; $('o-lift').textContent = `${Math.round(w.lift * 100)}%`; for (const [id, on] of [['c-time', m.winch || m.orbiter], ['c-thr', !m.winch && !m.orbiter], ['c-bat', !m.winch && !m.orbiter]]) $(id).hidden = !on;
  $('o-speed').textContent = `${w.speed} m/s`; $('o-gust').textContent = `${Math.round(w.gust * 100)}%`; $('o-from').textContent = `${FROM[Math.round(w.from / 45) % 8]}`;
  $('s-beginner').checked = s.beginner; $('s-zoom').checked = s.zoom; $('s-line').checked = s.line; $('s-inset').checked = s.inset; $('s-smooth').checked = s.antialias; $('s-minimal').checked = s.minimal; $('s-fps').checked = s.fps; $('hud').classList.toggle('minimal', s.minimal); $('fps').hidden = !s.fps; for (const b of $('graphics').children) b.classList.toggle('on', (b.dataset.low === '1') === s.low); $('inset').classList.toggle('on', s.inset); $('insetname').textContent = profile.view === 'pilot' ? 'Chase' : 'From the ground'; $('s-up').checked = s.upIsUp; $('k-up').textContent = s.upIsUp ? '↑' : '↓'; $('k-down').textContent = s.upIsUp ? '↓' : '↑'; $('s-expo').value = s.expo; $('s-vol').value = s.vol; $('o-expo').textContent = `${Math.round(s.expo * 100)}%`; $('o-vol').textContent = `${s.vol}%`;
  for (const b of $('modes').children) b.classList.toggle('on', +b.dataset.mode === s.mode);
  drawDial(); $('go').textContent = G.paused ? 'Keep flying' : 'Fly'; $('restart').hidden = !G.paused; $('restart').textContent = `Restart from ${home()}`; $('title').textContent = G.paused ? 'Paused' : 'Hochdecker'; $('l-bat').textContent = m.motor?.jet || G.craft.rocket ? 'Fuel' : 'Battery'; $('t-flaps').hidden = !(m.payload || m.vectoring || m.throws?.flap || m.throws?.brake); $('t-flaps').textContent = m.payload ? 'Release' : m.vectoring ? (G.craft.hover ? 'Forward' : 'Hover') : m.throws?.brake ? 'Brakes' : 'Flaps';
}
// The wind seen from above, pilot at the bottom of the runway: drag the handle to where the wind comes from, further out is stronger.
function drawDial() {
  const g = $('dial').getContext('2d'), w = profile.wind, a = w.from * Math.PI / 180, R = 102; g.clearRect(0, 0, 248, 248); g.save(); g.translate(124, 124);
  g.fillStyle = '#e4e7e8'; g.beginPath(); g.arc(0, 0, 122, 0, 7); g.fill(); g.fillStyle = '#c9cfd2'; g.fillRect(-84, -8, 168, 16);
  g.strokeStyle = '#8c969b'; g.lineWidth = 2; for (let i = 0; i < 24; i++) { g.save(); g.rotate(i * Math.PI / 12); g.beginPath(); g.moveTo(0, -122); g.lineTo(0, i % 6 ? -115 : -108); g.stroke(); g.restore(); }
  g.fillStyle = '#59636a'; g.beginPath(); g.arc(0, 30, 6, 0, 7); g.fill();
  const r = Math.max(w.speed / 12 * R, 0); g.rotate(a); g.strokeStyle = g.fillStyle = '#0f4c81'; g.lineWidth = 5; if (r > 16) { g.beginPath(); g.moveTo(0, -r); g.lineTo(0, -12); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(-9, -17); g.lineTo(9, -17); g.fill(); }
  g.beginPath(); g.arc(0, -r, 11, 0, 7); g.fill(); g.restore();
}
function showGroup(g) { for (const b of $('groups').children) { b.classList.toggle('on', b.dataset.group === g); b.setAttribute('aria-pressed', b.dataset.group === g); } for (const b of $('models').children) b.hidden = b.dataset.group !== g; }
function showTab(t) { for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === t); for (const x of ['fly', 'opts', 'keys']) $('tab-' + x).hidden = x !== t; }
function start(fresh) {
  initAudio(); scaler.settle(); if (fresh) toRunway(); stopWizard(); $('padsay').textContent = ''; G.state = 'fly'; G.paused = false; document.activeElement?.blur();
  $('menu').classList.remove('on'); $('hud').classList.add('on'); $('touch').classList.add('on');
}
function pause() {
  if (G.state === 'pause') return start(false); if (G.state !== 'fly') return;
  G.state = 'pause'; G.paused = true; $('menu').classList.add('on'); $('hud').classList.remove('on'); $('touch').classList.remove('on'); showTab('fly'); refresh();
}
function setBeginner(on) { profile.settings.beginner = on; G.craft.beginner = on; if (G.craft.heli && G.state !== 'menu') centreThrottle(); save(); refresh(); }
function initMenu() {
  $('location').onchange = e => {
    G.state = 'menu'; G.paused = false;
    scaler.reset(); renderer.setPixelRatio(scaler.ratio);
    setLocation(e.target.value, G.wind); profile.location = locationId;
    toRunway(); save(); refresh();
  };
  for (const b of $('groups').children) b.onclick = () => showGroup(b.dataset.group);
  for (const m of MODELS) { const b = document.createElement('button'); b.dataset.id = m.id; b.dataset.group = m.group || 'sport'; const n = document.createElement('b'), s = document.createElement('small'); n.textContent = m.name; s.textContent = `${m.kind}, ${m.level.toLowerCase()}`; const l = document.createElement('div'), size = document.createElement('span'), kg = document.createElement('span'); l.append(n, s); size.textContent = `${(m.type === 'quad' ? m.rotor.arm * 2.83 : m.rotor ? m.rotor.r * 2 : m.length || m.wing.span).toFixed(2)} m`; kg.textContent = `${m.mass.toFixed(1)} kg`; b.append(l, size, kg); b.onclick = () => { G.state = 'menu'; G.paused = false; selectModel(m.id); save(); refresh(); }; $('models').append(b); }
  for (const w of WINDS) { const b = document.createElement('button'); b.dataset.id = w.id; b.textContent = w.name; b.onclick = () => { profile.wind.speed = w.speed; profile.wind.gust = w.gust; setWind(); }; $('winds').append(b); }
  for (const k of ['speed', 'gust', 'from', 'lift']) $('w-' + k).oninput = e => { profile.wind[k] = +e.target.value; setWind(); };
  const turnDial = e => {
    const r = $('dial').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    profile.wind.speed = Math.round(clamp(Math.hypot(x, y) / 0.82, 0, 1) * 24) / 2; profile.wind.from = (Math.round(Math.atan2(x, -y) / Math.PI * 12) * 15 + 360) % 360; setWind();
  };
  $('dial').onpointerdown = e => { $('dial').setPointerCapture(e.pointerId); turnDial(e); }; $('dial').onpointermove = e => { if (e.buttons) turnDial(e); };
  $('dial').onpointerup = () => { if (G.state === 'menu') toRunway(); };
  $('w-from').onchange = () => { if (G.state === 'menu') toRunway(); };
  $('s-beginner').onchange = e => setBeginner(e.target.checked); $('s-up').onchange = e => { profile.settings.upIsUp = e.target.checked; save(); refresh(); }; for (const k of ['line', 'inset', 'minimal', 'fps']) $('s-' + k).onchange = e => { profile.settings[k] = e.target.checked; save(); refresh(); }; $('s-smooth').onchange = e => { profile.settings.antialias = e.target.checked; save(); window.location.reload(); }; $('s-zoom').onchange = e => { profile.settings.zoom = e.target.checked; save(); };
  $('s-expo').oninput = e => { profile.settings.expo = +e.target.value; save(); refresh(); }; $('s-vol').oninput = e => { profile.settings.vol = +e.target.value; applyVolume(); save(); refresh(); };
  for (const b of $('graphics').children) b.onclick = () => { if (setGraphics(profile.settings, b.dataset.low === '1')) { save(); window.location.reload(); } };
  for (const b of $('modes').children) b.onclick = () => { profile.settings.mode = +b.dataset.mode; save(); refresh(); };
  for (const b of $('tabs').children) b.onclick = () => showTab(b.dataset.tab);
  $('padset').onclick = () => startWizard(s => { $('padsay').textContent = s; }); $('padclear').onclick = () => { clearPad(); $('padsay').textContent = ''; };
  $('go').onclick = () => start(!G.paused); $('restart').onclick = () => start(true);
}
const flying = f => () => { if (G.state === 'fly') f(); };
initInput({
  pause, reset: flying(toRunway),
  camera: flying(() => setView(VIEWS[(VIEWS.findIndex(v => v.id === profile.view) + 1) % VIEWS.length].id)),
  view: i => { if (G.state === 'fly') setView(VIEWS[i].id); },
  inset: flying(() => { profile.settings.inset = !profile.settings.inset; save(); refresh(); }),
  line: flying(() => { profile.settings.line = !profile.settings.line; save(); refresh(); banner(profile.settings.line ? 'Height line on' : 'Height line off', '', 1); }),
  flaps: flying(() => {
    const c = G.craft;
    if (c.crashed) return;
    if (c.spec.payload) return releaseShuttle();
    if (c.spec.vectoring) {
      c.hover = !c.hover; c.catapult = null;
      if (!c.hover) centreThrottle();
      refresh(); banner(c.hover ? 'Hover' : 'Forward flight', '', 1.2); return;
    }
    if (G.model.throws?.flap || G.model.throws?.brake) { toggleFlap(); sfx.click(); } }),
  motor: flying(() => { if (G.model.orbiter) return; G.craft.cut = !G.craft.cut; sfx.click(); }),
  beginner: flying(() => { setBeginner(!profile.settings.beginner); banner(profile.settings.beginner ? 'Beginner mode on' : 'Beginner mode off', '', 1.4); }),
});
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'fly') pause(); });

// ---------- frame loop ----------
const scaler = new AutoScale(renderer.getPixelRatio(), low), rate = new FrameRate();
let stale = true; // while paused the picture stays, unless something changes it
function resize() { stale = true; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
// how much ground the model covers, for its patch of shade
const footprint = (c, m) => { const d = c.quad ? 0.7 : c.heli ? m.rotor.r * 1.5 : 0; return d ? [d, d] : c.rocket ? [0.6, 0.6] : [m.wing.span, m.length || m.wing.span * 0.75]; };
const shake = new THREE.Euler(), qa = new THREE.Quaternion(), dir = new V3();
function frame(now) {
  requestAnimationFrame(frame);
  if (G.state === 'fly' && scaler.frame((now - last) / 1000)) renderer.setPixelRatio(scaler.ratio);
  const speed = rate.frame((now - last) / 1000);
  if (speed && profile.settings.fps) $('fps').textContent = `${speed.fps} fps · ${speed.ms} ms · ${Math.round(scaler.share * 100)}%`;
  paintMap(3);
  const dt = Math.min((now - last) / 1000 || 0, 0.1); last = now; const c = G.craft;
  if (G.state === 'fly') fly(dt); else { readInput(dt); if (G.state === 'menu') for (let t = 0; t < dt; t += 0.02) G.wind.step(0.02); }
  const k = G.state === 'menu' ? 1 : clamp(acc / STEP, 0, 1), cc = G.craft;
  pos.set(...prev.p).lerp(tmp.set(...cc.p), k); quat.set(...prev.q).slerp(qa.set(...cc.q), k);
  // Apply buffet only to the rendered airframe and its mounted cameras.
  const buffet = buffetLevel(cc);
  if (buffet) {
    const t = cc.time;
    shake.set(buffet * 0.004 * Math.sin(53 * t), 0, buffet * (0.008 * Math.sin(67 * t) + 0.004 * Math.sin(39 * t)));
    quat.multiply(qa.setFromEuler(shake));
  }
  const wasUp = !!mesh.userData.up, fold = mesh.userData.fold || 0;
  if (!cc.crashed) {
    mesh.position.copy(pos); mesh.quaternion.copy(quat);
    if (G.state !== 'pause') animate(mesh, cc, dt);
  }
  dir.set(0, 0, -1).applyQuaternion(quat); const [wide, long] = footprint(cc, G.model); updateBlob(pos, wide, long, Math.atan2(-dir.x, -dir.z), !cc.crashed);
  updateCamera(dt); aimSun(pos, Math.max(0, pos.y - heightAt(pos.x, pos.z))); if (G.state !== 'pause') { updateField(dt, G.wind); updateSoaring(dt, G.wind, cc, pos, quat); }
  camera.getWorldDirection(dir);
  if (G.state === 'fly') {
    const gear = mesh.userData;
    if (wasUp !== !!gear.up) sfx.gear(gear.up, camera.position.distanceTo(pos));
    if (fold !== gear.fold && (gear.fold === 0 || gear.fold === 1)) sfx.lock(camera.position.distanceTo(pos));
    updateEffects(mesh, cc, dt);
    updateHud(dt, profile.view === 'above' ? 0 : -Math.atan2(dir.x, -dir.z)); drawTouch();
  } else if (!$('tab-opts').hidden) { const n = status.pad ? `Connected: ${status.pad.replace(/\s*\(.*$/, '')}` : 'Nothing connected yet. Plug it in and move a stick.'; if ($('padname').textContent !== n) $('padname').textContent = n; $('padclear').hidden = !status.custom; }
  const d = camera.position.distanceTo(pos), away = tmp.copy(pos).sub(camera.position).normalize().dot(dir.set(...cc.v));
  updateAudio(dt, cc, d, ['pilot', 'flyby'].includes(profile.view) ? away : 0, G.state === 'fly' && !cc.crashed, locationId, buffet);
  if (G.state !== 'pause' || stale) draw(dt);
  stale = G.state !== 'pause';
}
await document.fonts.load('600 20px Barlow').catch(() => {}); // the wing lettering uses it
if (!VIEWS.some(v => v.id === profile.view)) profile.view = 'pilot';
initViews(); initMenu(); showGroup(modelById(profile.model).group || 'sport'); selectModel(profile.model); refresh(); resize(); $('loading').hidden = true; window.SIM = G; requestAnimationFrame(frame);
