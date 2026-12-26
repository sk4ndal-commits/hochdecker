// Alternate flying sites. Each owns its scenery, obstacles and map data.
import { hue, canvasTex, mulberry32, smooth } from './core.js';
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
    for (let x = -length / 2; x < length / 2; x += 5) line(x + 2.5, 0, 2.5, 0.16);
    for (const sign of [-1, 1]) {
      line(0, sign * 6.5, length, 0.15);
      if (deck) {
        line(0, sign * 7, length, 0.13, '#f4be49');
        line(-36, sign * 0.24, 46, 0.1, '#181f23');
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
  });
  map.encoding = THREE.sRGBEncoding;
  const m = s.add(new THREE.PlaneGeometry(length, width), new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 0, 0.002, 0);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
}

function water(s, level, ocean) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, speed: { value: ocean ? SHIP_SPEED : 0 } },
    vertexShader: `varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p; uniform float t,speed;
      void main(){
        vec2 q=p.xz+vec2(speed*t,0.);
        q+=vec2(sin(q.y*.17+q.x*.02),sin(q.x*.26+q.y*.37));
        float a=sin(q.x*.74+sin(q.y*1.1)+t)*.5+sin(q.y*2.7-q.x*.6+t)*.3+sin(q.x*3.1+q.y*5.2-t*2.)*.2;
        float d=distance(cameraPosition,p);
        vec3 c=mix(vec3(.055,.29,.39),vec3(.21,.56,.63),.45+.35*a);
        c+=.23*smoothstep(.72,.99,a);
        float wake=abs(abs(p.z)-12.+(p.x+50.)*.18);
        if(speed>0.) c+=vec3(.48)*smoothstep(25.,70.,-p.x)*(1.-smoothstep(0.,6.,wake+a*3.))*(1.-smoothstep(100.,300.,-p.x));
        gl_FragColor=vec4(mix(c,vec3(.765,.82,.855),smoothstep(80.,1600.,d)),1.);
      }`
  });
  const sea = s.add(new THREE.PlaneGeometry(4600, 4600), mat, 0, level, 0);
  sea.rotation.x = -Math.PI / 2;
  s.update = dt => { mat.uniforms.t.value += dt; };
}

function carrier() {
  const s = site(deckHeight, (x, z) => onDeck(x, z) ? [88, 98, 109] : [37, 104, 139]);
  const { box, add } = s;
  water(s, -7, true); runway(s, true);
  box(0, -0.5, 0, 136, 1, 32, grey);
  box(-2, -4, 0, 128, 6, 24, 0x46525d);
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
  return s;
}

function grassMaterial(grass, options = {}) {
  const mat = new THREE.MeshLambertMaterial({ map: grass, ...options });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vUv = position.xz * 0.3;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 detail = texture2D(map, vUv).rgb * texture2D(map, vUv.yx * 0.23).rgb;
      diffuseColor.rgb *= detail * 3.2;
    `);
  };
  return mat;
}

function kennedy({ grass }) {
  const s = site(() => 0, (x, z) => Math.abs(x) < 100 && Math.abs(z) < 8 ? [145, 147, 145] : [100, 120, 73]);
  const { box, add, block } = s;
  const ground = add(new THREE.PlaneGeometry(4200, 4200, 210, 210), grassMaterial(grass, { color: hue(0x65774c) }), 0, -0.01, 0);
  ground.geometry.rotateX(-Math.PI / 2); ground.receiveShadow = true;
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
  box(14, -0.01, -43, 167, 0.025, 6, grey);
  for (const [x, z, h] of [[22, -43, 23], [92, -43, 31]]) {
    box(x, 0.01, z, 28, 0.03, 25, 0x989993);
    box(x, 1, z, 12, 2, 10, grey); block(x, z, 12, 10, 2);
    block(x + 4, z, 4, 4, h);
    for (const dx of [2, 6]) for (const dz of [-2, 2]) box(x + dx, h / 2, z + dz, 0.32, h, 0.32, red);
    for (let y = 2; y <= h; y += 3) {
      box(x + 4, y, z, 4.8, 0.32, 4.8, light);
      box(x + 4, y + 1.5, z + 2, 5, 0.22, 0.23, red).rotation.z = 0.64;
      box(x, y, z, 4, 0.42, 1, red);
    }
    for (const dx of [-11, 11]) {
      add(new THREE.CylinderGeometry(0.09, 0.4, h + 5), light, x + dx, (h + 5) / 2, z - 8);
      block(x + dx, z - 8, 0.6, 0.6, h + 5);
    }
  }
  // Flush RC launch apron near the pilot.
  add(new THREE.CircleGeometry(3, 48), grey, 0, 0.01, -16).rotation.x = -Math.PI / 2;
  return s;
}

function valley({ grass, spruces }) {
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
    const c = hue(0x677a45).lerp(hue(0x374e3a), smooth(0, 72, h)).lerp(hue(0x777979), smooth(70, 165, h))
      .lerp(hue(0xf1f6fc), smooth(186, 233, h + rand() * 28)).multiplyScalar(0.85 + rand() * 0.3);
    colors.push(...c.toArray());
  }
  grid.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); grid.computeVertexNormals();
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

  const surfaceMesh = s.add(grid, grassMaterial(grass, { vertexColors: true }), 0, 0, 0); surfaceMesh.receiveShadow = true;
  water(s, -1, false);
  const strip = new THREE.PlaneGeometry(120, 9, 20, 1); strip.rotateX(-Math.PI / 2);
  s.add(strip, grassMaterial(grass, { color: hue(0x829954), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 0, 0.002, 0).receiveShadow = true;
  const spots = [];
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 1250 - 625, z = rand() * 950 - 475, y = surface(x, z);
    if (y < 0 || y > 115 || Math.abs(z) < 52 || Math.sin(x / 42) + Math.cos(z / 36) < -0.45) continue;
    spots.push([x, z, 0.9 + rand() * 0.9]);
  }
  spruces(s, spots);
  return s;
}

export const sites = { carrier, kennedy, valley };
