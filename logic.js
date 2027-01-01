// Pure flight logic: no DOM, no network, so node can test it.
const RAD = Math.PI / 180, R_KM = 6371, MIN = 6e4;

export const vec = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
export const latLon = v => ({ lat: Math.asin(v[2]) / RAD, lon: Math.atan2(v[1], v[0]) / RAD });
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const norm = a => mul(a, 1 / (Math.hypot(...a) || 1));
export const angle = (a, b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

/** Unit tangent at a that points along the great circle to b. */
export const toward = (a, b) => norm(add(b, a, -dot(a, b)));
export const along = (a, b, rad) => norm(add(mul(a, Math.cos(rad)), toward(a, b), Math.sin(rad)));

export function bearing(a, b) {
  const t = toward(a, b), east = norm(cross([0, 0, 1], a)), north = cross(a, east);
  return (Math.atan2(dot(t, east), dot(t, north)) / RAD + 360) % 360;
}

/** Direction of the sun as an earth-fixed unit vector (low-precision almanac formula, about 0.01°). */
export function sunVec(ms) {
  const n = ms / 864e5 - 10957.5, g = (357.528 + 0.9856003 * n) * RAD, L = 280.46 + 0.9856474 * n;
  const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD, dec = Math.asin(Math.sin(e) * Math.sin(l)) / RAD;
  return vec(dec, ra - (280.46062 + 360.98564737 * n));
}

/** Light at unit vector p: height of the sun in degrees and its name. later = the same flight a few minutes on. */
export function daylight(p, ms, later = p) {
  const el = (q, t) => Math.asin(dot(q, sunVec(t))) / RAD, now = el(p, ms), rising = el(later, ms + 5 * MIN) > now;
  const name = now > 6 ? 'Tag' : now < -12 ? 'Nacht' : Math.abs(now) <= 6 ? (rising ? 'Sonnenaufgang' : 'Sonnenuntergang') : rising ? 'Morgendämmerung' : 'Abenddämmerung';
  return { el: now, name };
}

/** Standard-atmosphere temperature: position feeds carry no measured value. */
export const isaTemp = m => Math.round(Math.max(15 - 0.0065 * m, -56.5));

export const cleanNumber = s => s.toUpperCase().replace(/[\s-]/g, '');
export const validNumber = s => /^([A-Z]{3}|[A-Z][A-Z\d]|\d[A-Z])\d{1,4}[A-Z]?$/.test(s);
export const prettyNumber = s => s.replace(/^([A-Z]{3}|[A-Z][A-Z\d]|\d[A-Z])(\d+[A-Z]?)$/, '$1 $2');

// ---- AeroDataBox → our shape ----
const time = t => {
  const ms = t?.utc ? Date.parse(t.utc.replace(' ', 'T')) : NaN;
  return Number.isNaN(ms) ? null : { ms, loc: (t.local || t.utc).replace(' ', 'T').slice(0, 16) };
};
const stop = m => ({
  iata: m?.airport?.iata || m?.airport?.icao || '', name: m?.airport?.name || '',
  city: m?.airport?.municipalityName || m?.airport?.shortName || m?.airport?.name || '',
  lat: m?.airport?.location?.lat, lon: m?.airport?.location?.lon, tz: m?.airport?.timeZone,
  sched: time(m?.scheduledTime), rev: time(m?.runwayTime) || time(m?.revisedTime) || time(m?.predictedTime),
  terminal: m?.terminal || '', gate: m?.gate || '', desk: m?.checkInDesk || '', belt: m?.baggageBelt || '',
});
export function normalize(x) {
  const l = x.location, ts = l?.reportedAtUtc ? Date.parse(l.reportedAtUtc.replace(' ', 'T')) : NaN;
  return {
    airline: x.airline?.name || '', callsign: x.callSign || '', status: x.status || 'Unknown',
    model: x.aircraft?.model || '', reg: x.aircraft?.reg || '', dep: stop(x.departure), arr: stop(x.arrival),
    pos: Number.isFinite(l?.lat) && Number.isFinite(l?.lon) && !Number.isNaN(ts)
      ? { lat: l.lat, lon: l.lon, ts, alt: (l.altitude ?? l.pressureAltitude)?.meter, kmh: l.groundSpeed?.kmPerHour } : null,
  };
}
export const best = s => s?.rev || s?.sched || null;

/** pre | air | landed | cancelled | unknown. */
export function phase(f, now) {
  const d = f.data;
  if (!d) return 'unknown';
  if (/^Cancell?ed/.test(d.status)) return 'cancelled';
  if (d.status === 'Arrived') return 'landed';
  const dep = best(d.dep)?.ms, arr = best(d.arr)?.ms;
  if (arr && now > arr + 180 * MIN) return 'landed';
  // Data older than departure cannot know the plane left (you are offline on board): go by the clock.
  if (f.demo || (dep && f.fetched < dep)) return dep && now < dep ? 'pre' : arr && now >= arr ? 'landed' : 'air';
  return /^(EnRoute|Departed|Approaching|Diverted)$/.test(d.status) ? 'air' : 'pre';
}

/** Minutes late, or null while the airline has published no update. */
export function delay(f, now) {
  const s = phase(f, now) === 'pre' ? f.data.dep : f.data?.arr;
  return s?.rev && s.sched ? Math.round((s.rev.ms - s.sched.ms) / MIN) : null;
}

const hasCoords = s => Number.isFinite(s?.lat) && Number.isFinite(s?.lon);
/** Where the plane is now. live=true only when a position report backs it. */
export function position(f, now) {
  const d = f.data;
  if (!d || !hasCoords(d.dep) || !hasCoords(d.arr)) return null;
  const a = vec(d.dep.lat, d.dep.lon), b = vec(d.arr.lat, d.arr.lon), total = angle(a, b), ph = phase(f, now);
  if (!(total > 1e-4)) return null;
  const at = (p, live, extra) => {
    const left = angle(p, b), done = angle(a, p);
    return { p, live, frac: Math.min(1, done / (done + left || 1)), leftKm: left * R_KM, totalKm: total * R_KM, hdg: left > 1e-4 ? bearing(p, b) : 0, ...extra };
  };
  if (ph === 'landed') return at(b, false);
  if (ph !== 'air') return at(a, false);
  const t0 = best(d.dep)?.ms, t1 = best(d.arr)?.ms;
  const byClock = t0 && t1 > t0 ? Math.min(0.995, Math.max(0.005, (now - t0) / (t1 - t0))) : 0.5;
  if (f.demo) return at(along(a, b, total * byClock), true, { kmh: 906, alt: 11900 });
  // shortcut: reports are extrapolated for 20 min at most, then the schedule takes over.
  if (d.pos && now - d.pos.ts < 20 * MIN) {
    const p = vec(d.pos.lat, d.pos.lon), go = (d.pos.kmh || 0) * Math.max(0, now - d.pos.ts) / 36e5 / R_KM;
    return at(along(p, b, Math.min(go, angle(p, b) * 0.99)), true, { kmh: d.pos.kmh, alt: d.pos.alt });
  }
  return at(along(a, b, total * byClock), false);
}

/** Place and time at a share (0 to 1) of the route, for the time lapse. */
export function routeAt(f, frac) {
  const d = f.data;
  if (!hasCoords(d?.dep) || !hasCoords(d?.arr)) return null;
  const a = vec(d.dep.lat, d.dep.lon), b = vec(d.arr.lat, d.arr.lon), t0 = best(d.dep)?.ms, t1 = best(d.arr)?.ms;
  return t1 > t0 ? { p: along(a, b, angle(a, b) * frac), to: b, ms: t0 + (t1 - t0) * frac } : null;
}

export const STATUS = {
  Expected: 'Geplant', CheckIn: 'Check-in geöffnet', Boarding: 'Boarding', GateClosed: 'Gate geschlossen',
  Departed: 'Gestartet', EnRoute: 'Unterwegs', Delayed: 'Verspätet', Approaching: 'Im Landeanflug',
  Arrived: 'Gelandet', Diverted: 'Umgeleitet', Canceled: 'Annulliert', CanceledUncertain: 'Vermutlich annulliert',
};
export const hhmm = t => t ? t.loc.slice(11) : '–';

/** What changed between two airline updates, as sentences for the timeline. */
export function changes(old, d) {
  const out = [], diff = (get, say) => { const v = get(d); if (v && v !== (old ? get(old) : '')) out.push(say(v)); };
  diff(x => STATUS[x.status], v => v);
  if (!old) return out;
  diff(x => x.dep.gate, v => `Abflug-Gate ${v}`);
  diff(x => x.dep.terminal, v => `Abflug-Terminal ${v}`);
  diff(x => x.arr.gate, v => `Ankunfts-Gate ${v}`);
  diff(x => x.arr.belt, v => `Gepäckband ${v}`);
  diff(x => x.dep.rev && hhmm(x.dep.rev), v => `Abflug jetzt ${v}`);
  diff(x => x.arr.rev && hhmm(x.arr.rev), v => `Ankunft jetzt ${v}`);
  return out;
}

/** Countdown as [value, unit] parts. */
export function parts(ms) {
  const m = Math.max(0, Math.ceil(ms / MIN));
  if (m >= 1440) return [[Math.floor(m / 1440), 'T'], [Math.floor(m % 1440 / 60), 'h']];
  return m >= 60 ? [[`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, 'h']] : [[m, 'min']];
}
/** How old data may be before it is fetched again. */
export function maxAge(f, now) {
  if (!f.data) return 0;
  const ph = phase(f, now), dep = best(f.data.dep)?.ms ?? 0;
  if (ph === 'landed' || ph === 'cancelled') return f.fetched > (best(f.data.arr)?.ms ?? 0) + 60 * MIN ? Infinity : 15 * MIN;
  return ph === 'air' || dep - now < 180 * MIN ? 5 * MIN : dep - now < 1440 * MIN ? 30 * MIN : 360 * MIN;
}
