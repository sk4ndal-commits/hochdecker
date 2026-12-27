// Shared renderer, scene, camera, game state and small helpers.
import { profile } from './save.js';
export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const isTouch = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const low = profile.settings.low; // low graphics, fixed until the page reloads
export const canvas = $('c');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: profile.settings.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
// Light is calculated in linear space and tone mapped like a photo; hex colours go through hue() to match.
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
export const hue = hex => new THREE.Color(hex).convertSRGBToLinear();
renderer.shadowMap.enabled = !low;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 4000);

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// One object the modules share.
export const G = { state: 'menu', craft: null, wind: null, model: null, sticks: { thr: 0, ail: 0, ele: 0, rud: 0, flap: 0 }, view: 'pilot' };
