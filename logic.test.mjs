// node --test logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const H = 36e5, T = Date.UTC(2026, 11, 27, 12);
const iso = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
const raw = (over = {}) => ({
  status: 'EnRoute', number: 'EK 1',
  departure: { airport: { iata: 'DXB', location: { lat: 25.25, lon: 55.36 } }, scheduledTime: { utc: iso(T - 5 * H), local: '2026-12-27 11:00+04:00' } },
  arrival: { airport: { iata: 'LHR', location: { lat: 51.47, lon: -0.45 } }, scheduledTime: { utc: iso(T + 2 * H), local: '2026-12-27 14:00+00:00' }, revisedTime: { utc: iso(T + 2.5 * H), local: '2026-12-27 14:30+00:00' } }, ...over,
});
const flight = (over, fetched = T) => ({ data: L.normalize(raw(over)), fetched });

test('normalize reads times and survives missing fields', () => {
  const d = L.normalize(raw());
  assert.equal(L.hhmm(d.dep.sched), '11:00');
  assert.equal(d.arr.rev.ms, T + 2.5 * H);
  assert.equal(L.position({ data: L.normalize({}), fetched: T }, T), null);
});
test('phase: airline status, cancelled, and the clock when data is older than departure', () => {
  assert.equal(L.phase(flight(), T), 'air');
  assert.equal(L.phase(flight({ status: 'Canceled' }), T), 'cancelled');
  assert.equal(L.phase(flight({ status: 'Expected' }), T), 'pre');
  assert.equal(L.phase(flight({ status: 'Expected' }, T - 6 * H), T), 'air');
  assert.equal(L.phase(flight({ status: 'Expected' }, T - 6 * H), T + 3 * H), 'landed');
  assert.equal(L.phase({ data: null }, T), 'unknown');
});
test('position: fresh report is live and moves on, stale report falls back to the schedule', () => {
  const location = { lat: 45, lon: 20, altitude: { meter: 11000 }, groundSpeed: { kmPerHour: 900 }, reportedAtUtc: iso(T) };
  const f = flight({ location }), a = L.position(f, T), b = L.position(f, T + 10 * 6e4);
  assert.ok(a.live && Math.abs(a.leftKm - b.leftKm - 150) < 2);
  assert.equal(L.position(f, T + 30 * 6e4).live, false);
  assert.ok(Math.abs(a.totalKm - 5490) < 40);
});
test('delay needs an update from the airline', () => {
  assert.equal(L.delay(flight(), T), 30);
  assert.equal(L.delay(flight({ status: 'Expected' }), T), null);
});
test('changes lists only what differs', () => {
  const old = L.normalize(raw()), next = L.normalize(raw());
  assert.deepEqual(L.changes(old, next), []);
  next.arr.belt = '7';
  assert.deepEqual(L.changes(old, next), ['Gepäckband 7']);
});
test('sun: December solstice noon stands over 23.4° S near Greenwich', () => {
  const s = L.latLon(L.sunVec(Date.UTC(2026, 11, 21, 12)));
  assert.ok(Math.abs(s.lat + 23.4) < 0.1 && Math.abs(s.lon) < 1.5, JSON.stringify(s));
});
test('London to New York crosses the Atlantic', () => {
  const f = flight({ departure: { airport: { location: { lat: 51.47, lon: -0.46 } }, scheduledTime: { utc: iso(T) } }, arrival: { airport: { location: { lat: 40.64, lon: -73.78 } }, scheduledTime: { utc: iso(T + 8 * H) } } });
  const mid = L.routeAt(f, 0.5), at = L.latLon(mid.p);
  assert.ok(at.lat > 50 && at.lat < 54 && at.lon < -35 && at.lon > -45, JSON.stringify(at));
  assert.equal(mid.ms, T + 4 * H);
  assert.equal(L.routeAt({ data: null }, 0.5), null);
});
test('daylight follows the place, not the clock of the phone', () => {
  const at = (lat, lon, h) => L.daylight(L.vec(lat, lon), Date.UTC(2026, 2, 20, h)).name; // equinox
  assert.equal(at(0, 0, 12), 'Tag');
  assert.equal(at(0, 180, 12), 'Nacht');
  assert.equal(at(0, -90, 12), 'Sonnenaufgang');
  assert.equal(at(0, 90, 12), 'Sonnenuntergang');
});
test('flight numbers and countdown', () => {
  for (const ok of ['LH400', 'EK1', 'U21234', '4U9012', 'DLH400', 'EZY12AB'.slice(0, 6)]) assert.ok(L.validNumber(ok), ok);
  for (const bad of ['', '400', 'LH', 'LH12345', '../x1']) assert.ok(!L.validNumber(bad), bad);
  assert.equal(L.prettyNumber('U21234'), 'U2 1234');
  assert.deepEqual(L.parts(134 * 6e4), [['2:14', 'h']]);
  assert.deepEqual(L.parts(-5), [[0, 'min']]);
});

test('Karte: Streifen entlang der Strecke, nur vorhandene Kacheln, auch über die Datumsgrenze', async () => {
  const { corridor, firstView, has, tileX, tileY } = await import('./map.js'), { existsSync } = await import('node:fs');
  const muc = L.vec(48.35, 11.79), first = firstView(muc, L.vec(59.65, 17.92)); // the first view includes the airport and looks ahead
  assert.ok(first.includes(`${Math.floor(tileX(11.79))}_${Math.floor(tileY(48.35))}`)); assert.ok(first.length > 40 && first.length <= 64 && new Set(first).size === first.length);
  const ids = corridor(L.vec(35.55, 139.78), L.vec(37.62, -122.38)), xs = ids.map(i => +i.split('_')[0]);
  assert.ok(ids.every(i => existsSync(new URL(`./lib/world/${i}.webp`, import.meta.url))));
  assert.ok(Math.min(...xs) < 14 && Math.max(...xs) > 55 && !has(0, 64) && !has(0, -1));
  const long = corridor(L.vec(50.03, 8.57), L.vec(-33.95, 151.18));
  assert.ok(long.length > 60 && long.length < 260 && new Set(long).size === long.length);
  assert.ok(has(Math.floor(tileX(8.57)), Math.floor(tileY(50.03))));
});
