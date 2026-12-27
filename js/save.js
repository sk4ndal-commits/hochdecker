// Settings kept in this browser.
const KEY = 'planes-profile';
const defaults = {
  model: 'trainer', location: 'field', view: 'pilot',
  wind: { speed: 2.5, from: 60, gust: 0.25, lift: 0.6 },
  settings: { beginner: true, mode: 2, zoom: true, line: true, inset: !matchMedia('(pointer: coarse)').matches, antialias: true, low: false, minimal: false, fps: false, upIsUp: false, expo: 0.3, vol: 70 },
  pads: {}, best: {},
};
function load() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  return { ...defaults, ...p, wind: { ...defaults.wind, ...p.wind }, settings: { ...defaults.settings, ...p.settings }, pads: { ...p.pads }, best: { ...p.best } };
}
export const profile = load();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) {} }
