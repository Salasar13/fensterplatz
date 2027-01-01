// World map data: small tiles, modelled in advance and served beside the app. Once loaded, a tile stays on the device.
// A tile is one grey picture, 256 wide: height, distance to the coast, then pairs at half size:
// massif|snow, forest|bare, built|crop. Row 0 is north. Made by tools/bake.py.
import { vec, angle, along, latLon, add, mul, norm, cross, toward } from './logic.js';
import { TILES } from './lib/world/index.js';

export const Z = 64, PX = 256;
export const MAP = 'fensterplatz-karte-1'; // new name = every device loads the map again
const url = id => `lib/world/${id}.webp`;
const RAD = Math.PI / 180;
export const tileX = lon => (lon + 180) / 360 * Z;
export const tileY = lat => (.5 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * RAD)) / (2 * Math.PI)) * Z;
/** Open sea has no tile. */
export const has = (x, y) => y >= 0 && y < Z && (parseInt(TILES[(y * Z + x) >> 2], 16) >> ((y * Z + x) & 3) & 1) === 1;

const flying = new Map(); // one request per tile, however many ask
export function tileBlob(id) {
  if (!flying.has(id)) flying.set(id, (async () => {
    const box = await globalThis.caches?.open(MAP).catch(() => null), hit = await box?.match(url(id));
    if (hit) return hit.blob();
    const r = await fetch(url(id)); if (!r.ok) throw new Error(`Karte ${id}: ${r.status}`);
    await box?.put(url(id), r.clone()).catch(() => {}); // storage full: the picture still shows
    return r.blob();
  })().finally(() => flying.delete(id)));
  return flying.get(id);
}

/** The window of tiles around a place, for a view in direction f. Tiles shrink towards the poles: there it moves back, so that the foreground keeps its detail. */
export function windowAt(p, f, nx, ny) {
  const ahead = Math.max(0, Math.min(.13, ny / 2 * 2 * Math.PI / Z * Math.hypot(p[0], p[1]) - .15)), { lat, lon } = latLon(norm(add(mul(p, Math.cos(ahead)), f, Math.sin(ahead)))), cx = tileX(lon), cy = tileY(lat);
  return { cx, cy, x0: Math.round(cx - nx / 2), y0: Math.max(0, Math.min(Z - ny, Math.round(cy - ny / 2))) };
}
/** Tiles of the first view of a route, nearest first. */
export function firstView(a, b) {
  const { cx, cy, x0, y0 } = windowAt(a, toward(a, b), 8, 8), out = [];
  for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) { const wx = (x + Z) % Z; if (has(wx, y)) out.push([Math.hypot(x + .5 - cx, y + .5 - cy), `${wx}_${y}`]); }
  return out.sort((s, t) => s[0] - t[0]).map(t => t[1]);
}
/** Tiles seen from the aircraft between two places, in flying order. */
export function corridor(a, b) {
  const out = new Set(), total = angle(a, b), side = cross(a, toward(a, b));
  for (let t = 0; t <= total + .02; t += .02) for (const s of [0, -.05, .05, -.10, .10, -.15, .15]) {
    const { lat, lon } = latLon(norm(add(mul(along(a, b, Math.min(t, total)), Math.cos(s)), side, Math.sin(s))));
    const x = Math.floor(tileX(lon)) % Z, y = Math.floor(tileY(lat));
    if (has(x, y)) out.add(`${x}_${y}`);
  }
  return [...out];
}
/** Loads a route. Resolves to the number of tiles that could not be loaded. */
export async function loadRoute(dep, arr) {
  const a = vec(dep.lat, dep.lon), b = vec(arr.lat, arr.lon), todo = [...new Set([...firstView(a, b), ...corridor(a, b)])]; let miss = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { for (let id; (id = todo.shift());) await tileBlob(id).catch(() => miss++); }));
  return miss;
}

let cx;
/** Splits a tile picture into texture data: near = height, coast; cover = massif, snow, forest, bare; use = built, crop. */
export async function planes(blob, n = PX) {
  const im = await createImageBitmap(blob), h = n / 2, near = new Uint8Array(n * n * 2), cover = new Uint8Array(n * n), use = new Uint8Array(n * n / 2), strip = Math.min(h, 256);
  cx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (cx.canvas.width !== n || cx.canvas.height !== strip) { cx.canvas.width = n; cx.canvas.height = strip; }
  for (let top = 0; top < n * 3.5; top += strip) { // in strips: the world map would fill 120 MB in one piece
    cx.drawImage(im, 0, -top); const d = cx.getImageData(0, 0, n, strip).data, part = Math.floor(top / n);
    if (part < 2) for (let i = 0, o = (top - part * n) * n * 2 + part; i < d.length; i += 4, o += 2) near[o] = d[i];
    else { const pair = Math.floor((top - 2 * n) / h), out = pair < 2 ? cover : use, step = pair < 2 ? 4 : 2, ch = pair < 2 ? pair * 2 : 0, y0 = top - 2 * n - pair * h;
      for (let y = 0; y < strip; y++) for (let x = 0; x < h; x++) { const o = ((y0 + y) * h + x) * step + ch, i = (y * n + x) * 4; out[o] = d[i]; out[o + 1] = d[i + h * 4]; } }
  }
  im.close(); return { near, cover, use };
}

// Finished first pictures of flights: on screen at once, while the scene is still being built behind them.
const VIEWS = 'fensterplatz-karte-blick-1', viewUrl = name => `view/${encodeURIComponent(name)}`;
export const loadView = async name => (await (await caches.open(VIEWS)).match(viewUrl(name)))?.blob();
/** Keeps one picture per flight and light. flights: those that still exist. */
export async function saveView(name, data, w, h, flights) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d'), im = cx.createImageData(w, h);
  for (let y = 0; y < h; y++) im.data.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
  cx.putImageData(im, 0, 0); const blob = await new Promise(r => c.toBlob(r, 'image/webp', .85)), box = await caches.open(VIEWS); if (!blob) return;
  const split = n => [n.split('/')[0], n.slice(-1)], [id, light] = split(name);
  for (const k of await box.keys()) { const n = decodeURIComponent(k.url.split('/view/')[1]), [i, l] = split(n); if (!flights.includes(i) || (i === id && l === light)) await box.delete(k); }
  await box.put(viewUrl(name), new Response(blob));
}
