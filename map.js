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
  const todo = corridor(vec(dep.lat, dep.lon), vec(arr.lat, arr.lon)); let miss = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { for (let id; (id = todo.shift());) await tileBlob(id).catch(() => miss++); }));
  return miss;
}

let cx;
/** Splits a tile picture into texture data: near = height, coast; cover = massif, snow, forest, bare; use = built, crop. */
export async function planes(blob, n = PX) {
  const im = await createImageBitmap(blob), h = n / 2, near = new Uint8Array(n * n * 2), cover = new Uint8Array(n * n), use = new Uint8Array(n * n / 2);
  cx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  cx.canvas.width = n; cx.canvas.height = n * 3.5; cx.drawImage(im, 0, 0); im.close();
  const d = cx.getImageData(0, 0, n, n * 3.5).data, at = (x, y) => d[(y * n + x) * 4];
  for (let i = 0, N = n * n; i < N; i++) { near[i * 2] = d[i * 4]; near[i * 2 + 1] = d[(i + N) * 4]; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < h; x++, i++) {
    const o = y + 2 * n;
    cover[i * 4] = at(x, o); cover[i * 4 + 1] = at(x + h, o); cover[i * 4 + 2] = at(x, o + h); cover[i * 4 + 3] = at(x + h, o + h);
    use[i * 2] = at(x, o + n); use[i * 2 + 1] = at(x + h, o + n);
  }
  return { near, cover, use };
}
