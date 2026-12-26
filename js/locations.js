// Alternate flying sites. Each owns its scenery, obstacles and map data.
import { hue, canvasTex, mulberry32, smooth } from './core.js';
import { gridIndex } from './quality.js';
import { WIRES, SHIP_SPEED, deckHeight, onDeck } from './deck.js';

const grey = 0x7d878e, light = 0xd5d9d9, blue = 0x233d52, red = 0xb94a29;
const paint = color => new THREE.MeshLambertMaterial({ color: hue(color) });
function site(ground, color) {
  const root = new THREE.Group(), solids = [], houses = [];
  function add(shape, color, x, y, z) {
    const m = new THREE.Mesh(shape, typeof color === 'number' ? paint(color) : color);
    m.position.set(x, y, z); root.add(m); return m;
  }
  const box = (x, y, z, w, h, d, color) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const block = (x, z, w, d, h) => {
    solids.push({ x, z, hx: w / 2, hz: d / 2, h }); houses.push([x, z, w, d, 0]);
  };
  return { root, ground, color, solids, houses, add, box, block };
}

// Thin architectural details are static. Batch the beams, window frames,
// fencing and railings into a single draw call per location.
function details(s, shadeMat) {
  const pieces = [], transform = new THREE.Object3D();
  const bar = (x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) => {
    transform.position.set(x, y, z); transform.scale.set(w, h, d);
    transform.rotation.set(rx, ry, rz); transform.updateMatrix();
    pieces.push([transform.matrix.clone(), hue(color)]);
  };
  const shade = (x, z, w, d, y = 0.02) => {
    const m = s.add(new THREE.PlaneGeometry(w, d), shadeMat, x, y, z);
    m.rotation.x = -Math.PI / 2; m.renderOrder = -5;
  };
  const finish = () => {
    const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), paint(0xffffff), pieces.length);
    pieces.forEach(([matrix, tint], i) => { batch.setMatrixAt(i, matrix); batch.setColorAt(i, tint); });
    batch.frustumCulled = false; s.root.add(batch); return batch;
  };
  return { bar, shade, finish };
}

// The dynamic shadow camera follows the RC model. Bake the distant buildings'
// footprints along the same sun direction once, without another shadow pass.
function buildingShadows(s, x, z, width, depth) {
  const map = canvasTex(2048, 1024, (g, w, h) => {
    g.translate(w / 2, h / 2); g.scale(w / width, h / depth); g.translate(-x, -z);
    for (const b of s.solids) {
      if (!b.hx) continue;
      const dx = b.h * 0.52 / 0.62, dz = -b.h * 0.5 / 0.62;
      const left = b.x - b.hx, right = b.x + b.hx, near = b.z + b.hz, far = b.z - b.hz;
      g.beginPath(); g.moveTo(left, near); g.lineTo(left, far);
      g.lineTo(left + dx, far + dz); g.lineTo(right + dx, far + dz);
      g.lineTo(right + dx, near + dz); g.lineTo(right, near); g.closePath(); g.fill();
    }
  });
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.31, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const plane = s.add(new THREE.PlaneGeometry(width, depth), mat, x, 0.032, z);
  plane.rotation.x = -Math.PI / 2; plane.renderOrder = -6;
}

function runway(s, deck) {
  const length = deck ? 136 : 200, width = deck ? 32 : 16;
  const map = canvasTex(4096, deck ? 1024 : 512, (g, w, h) => {
    const rand = mulberry32(42);
    g.fillStyle = deck ? '#4a535d' : '#858884'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 145000; i++) {
      g.fillStyle = rand() > 0.5 ? '#ffffff12' : '#0000001a'; g.fillRect(rand() * w, rand() * h, 3, 2);
    }
    g.translate(w / 2, h / 2); g.scale(w / length, h / width);
    const line = (x, z, l, d, color = '#f0eee3') => { g.fillStyle = color; g.fillRect(x - l / 2, z - d / 2, l, d); };
    // Expansion joints, uneven slabs and recessed deck tie-downs.
    const pitch = deck ? 4 : 5;
    for (let x = -length / 2; x < length / 2; x += pitch) {
      for (let z = -width / 2; z < width / 2; z += 4) {
        line(x + pitch / 2, z + 2, pitch, 4, rand() > 0.5 ? '#ffffff08' : '#0000000a');
        line(x + pitch / 2, z, pitch, 0.04, '#1b202644');
        if (deck) for (const dx of [1, 3]) for (const dz of [1, 3]) {
          g.beginPath(); g.arc(x + dx, z + dz, 0.09, 0, Math.PI * 2);
          g.fillStyle = '#20262d'; g.fill(); line(x + dx, z + dz, 0.12, 0.025, '#79818a');
        }
      }
      line(x, 0, 0.045, width, '#1b20265c');
    }
    for (let x = -length / 2; x < length / 2; x += 5) line(x + 2.5, 0, 2.5, 0.16);
    for (const sign of [-1, 1]) {
      line(0, sign * 6.5, length, 0.15);
      if (deck) {
        line(0, sign * 7, length, 0.13, '#f4be49');
        line(-36, sign * 0.24, 46, 0.18, '#86929a');
        line(-36, sign * 0.24, 46, 0.095, '#171e25');
        for (const x of WIRES) line(x, sign * 6.05, 0.72, 0.45, '#d6a542');
        for (let x = -64; x <= 64; x += 2) {
          line(x, sign * 7.6, 1, 0.16, '#ebeee9');
          line(x + 1, sign * 7.6, 1, 0.16, '#d04f36');
        }
        for (let x = -66; x <= 66; x += 2) line(x, sign * 15.6, 1, 0.28);
        for (let x = -60; x < 60; x += 12) {
          line(x, sign * 11, 6, 0.12); line(x, sign * 11, 0.12, 4);
        }
      } else {
        for (let i = -5; i <= 5; i++) if (i) line(sign * 94, i, 8, 0.48);
        for (const k of [-1, 1]) line(sign * 72, k * 4, 6, 1.1);
      }
      g.save(); g.rotate(sign * Math.PI / 2); g.fillStyle = '#ecece4'; g.textAlign = 'center';
      g.font = 'bold 4px sans-serif'; g.fillText(deck ? '68' : sign === 1 ? '09' : '27', 0, length / 2 - (deck ? 4 : 12)); g.restore();
    }
    // Rubber laid down in the touchdown zones, worn through the paint.
    for (let i = 0; i < 540; i++) {
      const z = (rand() > 0.5 ? 1 : -1) * (0.32 + rand() * rand() * 2.4);
      const x = (deck ? -1 : i % 2 ? 1 : -1) * (length * 0.36 - rand() * 30 + rand() * 6);
      line(x, z, 1 + rand() * 14, 0.025 + rand() * 0.095, '#0f0f1316');
    }
  });
  map.encoding = THREE.sRGBEncoding;
  const m = s.add(new THREE.PlaneGeometry(length, width), new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 0, 0.002, 0);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.renderOrder = -8;
}

function water(s, level, ocean) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, speed: { value: ocean ? SHIP_SPEED : 0 } },
    vertexShader: `varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;p.xz=clamp(p.xz+cameraPosition.xz,-2300.,2300.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p; uniform float t,speed;
      float hash(vec2 p){
        vec3 a=fract(vec3(p.xyx)*.1031);
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 q=p.xz+vec2(speed*t,0.);
        float d=distance(cameraPosition,p), sea=step(.1,speed);
        vec3 v=normalize(cameraPosition-p);
        mat2 rot=mat2(.8,.6,-.6,.8);
        float swell=noise(q*.086+t*.12);
        vec2 ripple=vec2(noise(q*vec2(.21,.56)+swell-t*.37), noise(rot*q*vec2(.54,.18)+swell+t*.29));
        ripple+=.43*vec2(noise(q*.93+t*.58),noise(rot*q*1.35-t*.51));
        float strength=mix(.19,.41,sea)*(1.-.91*smoothstep(80.,660.,d));
        vec3 n=normalize(vec3((ripple.x-.715)*strength,1.,(ripple.y-.715)*strength));
        float fresnel=pow(1.-clamp(dot(n,v),0.,1.),3.);
        vec3 reflected=reflect(-v,n);
        vec3 sky=mix(vec3(.67,.77,.84),vec3(.29,.49,.69),smoothstep(0.,.65,reflected.y));
        vec3 deep=mix(vec3(.066,.285,.28),vec3(.045,.174,.26),sea);
        vec3 c=mix(deep,vec3(.13,.46,.49),.5*swell+.2*ripple.x);
        c=mix(c,sky,.08+.65*fresnel);
        float sun=max(0.,dot(reflected,normalize(vec3(-.52,.62,.5))));
        c+=vec3(1.,.89,.72)*(.25*pow(sun,36.)+.8*pow(sun,280.));
        if(sea>.5){
          float aft=max(0.,-p.x-48.);
          float edge=abs(p.z)-12.-aft*.16;
          float foam=1.-smoothstep(0.,2.+.13*aft,abs(edge+2.*swell));
          foam+=.65*(1.-smoothstep(0.,12.,abs(p.z)))*smoothstep(58.,74.,-p.x);
          foam*=1.-smoothstep(49.,67.,p.x);
          foam*=1.-smoothstep(78.,300.,-p.x);
          c=mix(c,vec3(.82,.92,.92),clamp(foam*(ripple.x*.68+swell*.27),0.,1.));
        }
        gl_FragColor=vec4(mix(c,vec3(.765,.82,.855),smoothstep(90.,1550.,d)),1.);
      }`
  });
  // The mesh follows the camera, with small cells close by. Two huge triangles are too coarse
  // for the depth buffer: they would hide floats that ride a few centimetres above the water.
  const plane = new THREE.PlaneGeometry(2, 2, 32, 32), at = plane.attributes.position;
  for (let i = 0; i < at.count; i++) at.setXY(i, at.getX(i) ** 3 * 4600, at.getY(i) ** 3 * 4600);
  const sea = s.add(plane, mat, 0, level, 0);
  sea.rotation.x = -Math.PI / 2; sea.frustumCulled = false;
  s.update = dt => { mat.uniforms.t.value += dt; };
}

function carrier({ shadeMat }) {
  const s = site(deckHeight, (x, z) => onDeck(x, z) ? [88, 98, 109] : [37, 104, 139]);
  const { box, add } = s;
  water(s, -7, true); runway(s, true);
  box(0, -0.5, 0, 136, 1, 32, grey);
  // Raised stern, tapered bow and a dark waterline under the deck overhang.
  const hull = new THREE.Shape();
  hull.moveTo(-66, -9); hull.lineTo(-56, -13); hull.lineTo(41, -13);
  hull.quadraticCurveTo(58, -12, 68, 0); hull.quadraticCurveTo(58, 12, 41, 13);
  hull.lineTo(-56, 13); hull.lineTo(-66, 9); hull.closePath();
  const hullLayer = (y, depth, color) => {
    const m = add(new THREE.ExtrudeGeometry(hull, { depth, bevelEnabled: false }), color, 0, y, 0);
    m.rotation.x = -Math.PI / 2;
  };
  hullLayer(-7.2, 1.1, 0x212b32); hullLayer(-6.1, 5.2, 0x46525d);
  for (const x of WIRES) box(x, 0.026, 0, 0.075, 0.05, 12, 0x181b1e);
  // Island, bridge glazing, radar domes and mast.
  s.block(12, -12, 16, 5, 12);
  box(12, 3.5, -12, 16, 7, 5, grey);
  for (const y of [6, 8]) {
    box(12, y, -12, 17, 0.4, 6, light);
    box(12, y + 0.65, -12, 16, 0.9, 5.5, blue);
    box(12, y + 1.3, -12, 17, 0.4, 6, grey);
  }
  for (const x of [6, 18]) add(new THREE.SphereGeometry(1.3, 16, 12), light, x, 10.3, -12);
  box(12, 12, -12, 0.45, 9, 0.45, grey);
  for (const y of [12, 14, 16]) box(12, y, -12, 6, 0.24, 0.4, grey);
  const { bar, shade, finish } = details(s, shadeMat);
  shade(13, -12, 29, 11);
  for (const side of [-1, 1]) {
    // Recessed hangar doors and platforms with striped edge guards.
    for (const x of [-43, -18, 30]) {
      bar(x, -2.58, side * 13, 11, 3.2, 0.12, 0x252f35);
      bar(x, -4.18, side * 14.9, 12, 0.35, 4.4, grey);
      for (let k = -5; k <= 5; k++) {
        bar(x + k, -4.18, side * 17.12, 0.99, 0.24, 0.14, k % 2 ? 0x22292c : 0xe7ae40);
        bar(x + k, -2.62, side * 13.11, 0.06, 3.1, 0.13, grey);
      }
    }
    for (let i = 0; i < 9; i++) bar(-66.04, -2.86, side * (i + 0.45), 0.12, 1.04, 0.73, blue);
    bar(-66.12, -3.58, side * 4.5, 0.45, 0.15, 9, grey);
  }
  // Bridge windows, catwalks and lattice mast.
  for (const y of [6, 8]) {
    for (const sign of [-1, 1]) {
      for (let x = 4; x <= 20; x++) bar(x, y + 0.65, -12 + sign * 2.77, 0.09, 1, 0.09, grey);
      for (let z = -14.5; z <= -9; z++) bar(12 + sign * 8.02, y + 0.65, z, 0.08, 1, 0.1, grey);
      for (const dy of [0.35, 0.61]) bar(12, y + dy, -12 + sign * 3, 17, 0.036, 0.036, light);
      for (let x = 4; x <= 20; x++) bar(x, y + 0.4, -12 + sign * 3, 0.04, 0.53, 0.04, grey);
    }
  }
  for (const sign of [-1, 1]) {
    bar(12 + sign * 0.9, 12.6, -12, 0.13, 6.4, 0.13, grey, 0, 0, sign * 0.13);
    for (let i = 0; i < 5; i++) {
      bar(12, 10 + i * 1.24, -12, 2.5, 0.07, 0.09, grey, 0, 0, sign * 0.54);
    }
    for (let x = -65; x <= 65; x += 2) {
      bar(x, -0.75, sign * 16.4, 1.98, 0.12, 1, grey);
      bar(x, -0.31, sign * 16.8, 0.055, 0.9, 0.055, grey);
      bar(x, 0.07, sign * 15.92, 0.25, 0.12, 0.13, x % 4 === 1 ? 0xf3b24d : light);
      if ((x + 65) % 6 === 0 && Math.abs(x) < 52) bar(x, -2, sign * 14.4, 0.36, 0.4, 4.1, grey, -sign * 0.59);
    }
    for (const h of [-0.08, -0.43]) bar(0, h, sign * 16.8, 132, 0.05, 0.05, grey);
  }
  for (let i = 0; i < 6; i++) bar(6 + i * 2, 4.3, -9.49, 1.4, 0.7, 0.06, blue);
  for (let i = 0; i < 7; i++) bar(9 + i, 15.7 + i % 3 * 0.45, -12, 0.07, 3 + i % 3 * 0.8, 0.07, grey);
  // Open-frame radar antenna above the fixed aerials. Use the same clock as
  // the wake so both stop while paused.
  add(new THREE.CylinderGeometry(0.17, 0.34, 3.8, 12), grey, 12, 18, -12);
  const antenna = details(s, shadeMat);
  for (const y of [-0.74, 0, 0.74]) antenna.bar(0, y, 0, 6.6, 0.13, 0.18, blue);
  for (let i = -5; i <= 5; i++) antenna.bar(i * 0.64, 0, 0, 0.12, 1.55, 0.14, grey);
  antenna.bar(0, 0, 0, 0.64, 1.6, 0.28, light);
  const radar = antenna.finish();
  radar.position.set(12, 20, -12);
  const waves = s.update;
  s.update = dt => { waves(dt); radar.rotation.y += dt * Math.PI / 3; };
  const number = canvasTex(256, 128, g => {
    g.fillStyle = '#f1f0e5'; g.font = 'bold 120px sans-serif'; g.fillText('68', 60, 106);
  });
  const sign = new THREE.MeshBasicMaterial({ map: number, transparent: true });
  add(new THREE.PlaneGeometry(5.5, 2.75), sign, 3.98, 3.4, -12).rotation.y = -Math.PI / 2;
  add(new THREE.PlaneGeometry(5.5, 2.75), sign, 12, 2, -9.47);
  finish();
  return s;
}

function kennedy({ terrainMaterial, broadleaf, shadeMat }) {
  const s = site(() => 0, (x, z) => Math.abs(x) < 100 && Math.abs(z) < 8 ? [145, 147, 145] : [100, 120, 73]);
  const { box, add, block } = s;
  const { bar, shade, finish } = details(s, shadeMat);
  const land = new THREE.PlaneGeometry(4200, 4200, 210, 210).rotateX(-Math.PI / 2);
  const colors = [], turf = hue(0x59673c);
  for (let i = 0; i < land.attributes.position.count; i++) colors.push(turf.r, turf.g, turf.b);
  land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const ground = add(land, terrainMaterial('kennedy'), 0, -0.01, 0);
  ground.receiveShadow = true; ground.renderOrder = -9;
  runway(s, false);
  for (let x = -100; x <= 100; x += 10) for (const z of [-8, 8]) box(x, 0.07, z, 0.18, 0.14, 0.18, 0xffde84);
  // High bay with folding doors, low annex and painted flag.
  block(-65, -86, 45, 32, 38);
  box(-65, 19, -86, 45, 38, 32, light);
  box(-65, 37, -86, 45.4, 0.8, 32.4, grey);
  for (const x of [-81, -49]) {
    box(x, 16, -69.9, 7, 32, 0.4, grey);
    for (let y = 2; y < 32; y += 2) box(x, y, -69.6, 7, 0.08, 0.2, blue);
  }
  for (let i = 0; i < 13; i++) box(-65, 31 - i * 0.55, -69.9, 13, 0.55, 0.3, i % 2 ? light : red);
  box(-68.8, 29.35, -69.7, 5.4, 3.85, 0.3, blue);
  const sign = canvasTex(512, 128, g => {
    g.fillStyle = '#bc3522'; g.font = 'italic bold 128px sans-serif'; g.fillText('NASA', 32, 110);
  });
  add(new THREE.PlaneGeometry(15, 4), new THREE.MeshBasicMaterial({ map: sign, transparent: true }), -65, 18, -69.75);
  box(-65, 4, -59, 24, 8, 22, grey); block(-65, -59, 24, 22, 8);
  // Overhead crane rails, ribbed cladding, annex glazing and roof plant.
  shade(-62, -77, 78, 88);
  for (const x of [-87.53, -42.47]) {
    for (let z = -101; z <= -71; z++) bar(x, 19, z, 0.14, 37, 0.12, 0x9ca5a9);
    for (const y of [5, 16, 29]) bar(x, y, -86, 0.24, 0.4, 31, grey);
    for (const z of [-97, -76]) bar(x, 17, z, 0.42, 34, 3.2, 0x859097);
  }
  for (let x = -87; x <= -43; x += 2) {
    bar(x, 35, -69.94, 0.15, 3, 0.15, grey);
    bar(x, 37.5, -86, 0.17, 1.4, 32, grey);
    if (x >= -76 && x <= -54) {
      for (const y of [2, 5.5]) bar(x, y, -47.95, 1.74, 1.4, 0.15, blue);
      bar(x, 8.6, -57, 1.3, 1.2, 3, light);
    }
  }
  for (const x of [-84.8, -77.2, -52.8, -45.2]) bar(x, 16, -69.7, 0.4, 32, 0.8, 0x76828b);
  for (let row = 0; row < 9; row++) for (let col = 0; col < (row % 2 ? 5 : 6); col++)
    bar(-71 + col * 0.87 + (row % 2) * 0.435, 30.98 - row * 0.4, -69.51, 0.17, 0.17, 0.1, light);
  bar(-65, 8, -59, 24.7, 0.28, 22.7, light);
  // Service roads, tanks and pipe racks alongside the crawlerway.
  for (const dz of [-2.7, 2.7]) bar(14, 0.009, -43 + dz, 167, 0.009, 0.12, light);
  for (let x = -62; x < 97; x += 6) bar(x, 0.008, -43, 3, 0.012, 0.08, 0xe7be60);
  for (const x of [-29, 55]) {
    for (const dx of [-5, 5]) {
      add(new THREE.SphereGeometry(3.2, 32, 18), light, x + dx, 4.1, -60);
      add(new THREE.CylinderGeometry(2.2, 2.6, 2.4, 24), grey, x + dx, 1.2, -60);
      add(new THREE.CylinderGeometry(3.22, 3.22, 0.13, 36), grey, x + dx, 4.1, -60);
      block(x + dx, -60, 6, 6, 7.3);
      shade(x + dx + 1, -61, 13, 12);
    }
    for (const z of [-56, -55]) bar(x, 1.1, z, 17, 0.35, 0.35, light);
    for (let dx = -8; dx <= 8; dx += 4) bar(x + dx, 0.53, -55.5, 0.28, 1.05, 2, grey);
  }
  box(14, -0.01, -43, 167, 0.025, 6, grey);
  for (const [x, z, h] of [[22, -43, 23], [92, -43, 31]]) {
    box(x, 0.01, z, 28, 0.03, 25, 0x989993);
    box(x, 1, z, 12, 2, 10, grey); block(x, z, 12, 10, 2);
    block(x + 4, z, 4, 4, h);
    shade(x + 1, z - 1, 23, 21, 0.04);
    // Lattice bracing on all four faces with a lift shaft and staggered access platforms.
    bar(x + 4, h / 2, z - 0.5, 2, h, 1.8, 0x81341e);
    for (const dx of [2, 6]) for (const dz of [-2, 2]) bar(x + dx, h / 2, z + dz, 0.28, h, 0.28, red);
    for (let y = 2; y <= h; y += 3) {
      bar(x + 4, y, z, 4.8, 0.21, 4.8, light);
      if (y + 3 <= h) for (const sign of [-1, 1]) for (const k of [-1, 1]) {
        bar(x + 4, y + 1.5, z + sign * 2, 5, 0.14, 0.16, red, 0, 0, k * 0.64);
        bar(x + 4 + sign * 2, y + 1.5, z, 0.14, 0.16, 5, red, k * 0.64);
      }
      if (y % 2 || y === h) {
        bar(x - 0.3, y, z, 4.6, 0.42, 1.4, red);
        bar(x - 0.3, y + 0.72, z + 0.63, 4.6, 0.07, 0.07, 0xf3b24d);
        for (let j = -2; j < 3; j++) bar(x + j, y + 0.45, z + 0.63, 0.07, 0.52, 0.07, grey);
      }
    }
    bar(x + 4, h + 0.3, z, 5.1, 0.6, 5, red);
    bar(x + 4, h + 2.1, z, 0.27, 3.6, 0.27, grey);
    bar(x + 3, h + 1.7, z, 8, 0.25, 0.36, light);
    for (const side of [-1, 1]) {
      for (let k = -5; k <= 5; k++) bar(x + k, 1, z + side * 5, 0.53, 1.18, 0.1, blue);
      bar(x + side * 6.05, 1.7, z, 0.18, 0.46, 10.1, 0xe6a638);
    }
    for (const dx of [-11, 11]) {
      add(new THREE.CylinderGeometry(0.09, 0.4, h + 5), light, x + dx, (h + 5) / 2, z - 8);
      block(x + dx, z - 8, 0.6, 0.6, h + 5);
    }
  }
  // Scrub woodland along the perimeter. Leave the runway approaches clear.
  const spots = [], rand = mulberry32(39);
  for (let i = 0; i < 165; i++) {
    const angle = rand() * Math.PI * 2, distance = 172 + rand() * 230;
    const cx = distance * Math.cos(angle), cz = distance * Math.sin(angle);
    for (let j = 0; j < 9; j++) {
      const x = cx + rand() * 48 - 24, z = cz + rand() * 30 - 15;
      if (Math.abs(z) > 40 || Math.abs(x) > 295) spots.push([x, z, 0.68 + rand() * 1.02]);
    }
  }
  buildingShadows(s, 22, -86, 240, 120);
  broadleaf(s, spots); finish();
  // Flush RC launch apron near the pilot.
  const apron = canvasTex(512, 512, g => {
    g.fillStyle = '#636969'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#e5b34a'; g.lineWidth = 9; g.setLineDash([35, 12]);
    g.beginPath(); g.arc(256, 256, 228, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#e7e7e0'; g.font = 'bold 60px Barlow, sans-serif'; g.textAlign = 'center'; g.fillText('39A', 256, 420);
    const soot = g.createRadialGradient(256, 256, 12, 256, 256, 136);
    soot.addColorStop(0, '#1a1d21'); soot.addColorStop(1, '#1a1d2100'); g.fillStyle = soot; g.fillRect(0, 0, 512, 512);
  });
  apron.encoding = THREE.sRGBEncoding;
  const pad = add(new THREE.CircleGeometry(3, 48), new THREE.MeshLambertMaterial({ map: apron }), 0, 0.01, -16);
  pad.rotation.x = -Math.PI / 2; pad.receiveShadow = true;
  return s;
}

function valley({ terrainMaterial, spruces, shadeMat }) {
  // Sample the same two triangles per cell for collisions and for drawing.
  const n = 420, step = 10, grid = new THREE.PlaneGeometry(n * step, n * step, n, n);
  grid.rotateX(-Math.PI / 2);
  const p = grid.attributes.position, colors = [], rand = mulberry32(611);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x * 0.61, z);
    const ridges = Math.abs(Math.sin(x * 0.008 + Math.cos(z * 0.012)) + Math.sin(z * 0.015)) * 100;
    const lake = Math.min(Math.hypot((x - 110) / 125, (z + 136) / 58), Math.hypot((x + 158) / 85, (z - 119) / 48));
    const h = smooth(188, 630, d) * (120 + ridges + 56 * Math.sin(x * 0.026 + z * 0.019) + rand() * 32)
      - (1 - smooth(0.65, 1.12, lake + 0.07 * Math.sin(x / 17))) * 12;
    p.setY(i, h);
    const c = hue(0x546338).lerp(hue(0x374e3a), smooth(0, 72, h)).lerp(hue(0x777979), smooth(70, 165, h))
      .lerp(hue(0x8c9197), smooth(186, 233, h + rand() * 28)).multiplyScalar(0.85 + rand() * 0.3);
    colors.push(...c.toArray());
  }
  grid.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); grid.computeVertexNormals();
  // The model flies within 1000 m of the pilot, so larger triangles further out never disagree with collisions.
  grid.setIndex(gridIndex(n, n / 2 - 106, n / 2 + 106));
  function surface(x, z) {
    const u = x / step + n / 2, v = z / step + n / 2, a = Math.floor(u), b = Math.floor(v);
    if (a < 0 || a >= n || b < 0 || b >= n) return 0;
    const i = a + b * (n + 1), f = u - a, g = v - b, r = p.getY(i + 1), l = p.getY(i + n + 1);
    return f + g < 1 ? p.getY(i) * (1 - f - g) + f * r + g * l :
      p.getY(i + n + 2) * (f + g - 1) + (1 - f) * l + (1 - g) * r;
  }
  const s = site((x, z) => Math.max(-1, surface(x, z)), (x, z) => {
    const h = surface(x, z);
    if (h < -1) return [48, 137, 158];
    if (Math.abs(x) < 60 && Math.abs(z) < 4.5) return [149, 173, 95];
    return h > 200 ? [225, 233, 239] : h > 110 ? [118, 122, 120] : [98, 121, 72];
  });

  s.lake = { x: 110, z: -100, run: 72, pilot: [104, -70] }; // take-off lane for floatplanes, close to the near shore
  const surfaceMesh = s.add(grid, terrainMaterial('valley'), 0, 0, 0); surfaceMesh.receiveShadow = true; surfaceMesh.renderOrder = -9;
  water(s, -1, false);
  // Low timber chalets by the access track and on the far bank.
  const { bar, shade, finish } = details(s, shadeMat);
  const wood = 0x654231, eaves = 0x392c28;
  for (const [x, z, roof] of [[-71, 46, 0x663b31], [-53, 47, 0x594440], [65, 49, 0x7d4634],
    [-76, -73, 0x7d4634], [-94, -82, 0x493b32], [115, -51, 0x734234]]) {
    s.block(x, z, 10, 7, 6.3);
    shade(x + 1.5, z - 1.6, 22, 16);
    bar(x, 1.26, z, 10, 2.52, 7, 0xd8cabb);
    bar(x, 3.51, z, 10, 2, 7, wood);
    bar(x + 3, 5.2, z + 1, 0.68, 3.4, 0.62, 0x847870);
    for (const side of [-1, 1]) {
      bar(x, 5.21, z + side * 2.08, 11.6, 0.26, 4.84, roof, side * 0.43);
      bar(x, 4.26, z + side * 4.25, 11.6, 0.21, 0.16, eaves);
      bar(x, 2.57, z + side * 3.82, 10.4, 0.18, 0.87, eaves);
      for (let i = -4; i <= 4; i += 2) {
        for (const y of [1.32, 3.53]) {
          bar(x + i, y, z + side * 3.52, 1.1, 1.28, 0.08, 0xe1d6be);
          bar(x + i, y, z + side * 3.6, 0.9, 1.08, 0.12, 0x253139);
        }
      }
      for (let j = 0; j < 8; j++) bar(x + side * 5.02, 4.55 + j * 0.2, z, 0.18, 0.21, 7 - j * 0.89, wood);
      for (let j = 0; j < 32; j++) bar(x - 4.8 + j * 0.31, 2.94, z + side * 4.17, 0.18, 0.7, 0.15, wood);
    }
  }
  for (const x of [-120, -30, 82]) {
    for (let i = 0; i <= 12; i++) bar(x + i * 2.5, 0.55, 30, 0.13, 1.1, 0.13, wood);
    for (const y of [0.48, 0.88]) bar(x + 15, y, 30, 30, 0.13, 0.09, 0x957457);
  }
  finish();
  const spots = [];
  for (let i = 0; i < 1750; i++) {
    const x = rand() * 1250 - 625, z = rand() * 950 - 475, y = surface(x, z);
    if (y < 0 || y > 115 || Math.abs(z) < 52 || Math.sin(x / 42) + Math.cos(z / 36) < -0.45) continue;
    for (let j = 0; j < 3; j++) {
      const a = x + rand() * 23 - 11.5, b = z + rand() * 16 - 8;
      if (surface(a, b) < 0 || Math.abs(b) < 53 || s.houses.some(([u, v]) => Math.hypot(u - a, v - b) < 11)) continue;
      const size = 0.78 + rand() * 0.94;
      if (Math.abs(a - s.lake.pilot[0]) > 45 || b > s.lake.pilot[1] + 12 || b < s.lake.z) spots.push([a, b, size]); // open view of the lane
    }
  }
  buildingShadows(s, 12, -20, 244, 154);
  // Boulders follow the lake contour, just above the waterline.
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), paint(0xffffff), 390);
  const rock = new THREE.Object3D();
  let count = 0;
  for (let i = 0; i < 26000 && count < 390; i++) {
    const x = rand() * 510 - 255, z = rand() * 395 - 204, y = surface(x, z);
    if (y < -1.32 || y > -0.06) continue;
    const r = 0.25 + rand() * 0.94;
    rock.position.set(x, y, z); rock.rotation.set(rand(), rand(), rand()); rock.scale.set(r, r * 0.59, r * 0.72);
    rock.updateMatrix(); rocks.setMatrixAt(count, rock.matrix);
    rocks.setColorAt(count++, hue(0x777368).multiplyScalar(rand() + 0.47));
  }
  rocks.count = count; rocks.frustumCulled = false; s.root.add(rocks);
  spruces(s, spots);
  return s;
}

export const sites = { carrier, kennedy, valley };
