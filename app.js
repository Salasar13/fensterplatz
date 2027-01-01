import * as L from './logic.js';
import { loadRoute, loadView, saveView, MAP } from './map.js';

const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet'), toastEl = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 900px)');
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = () => { try { localStorage.setItem('fp.flights', JSON.stringify(flights)); localStorage.setItem('fp.keys', JSON.stringify(keys)); } catch { toast('Speicher voll: Änderung nicht gesichert'); } };
let flights = load('fp.flights', []), keys = load('fp.keys', {}), tab = 'next', scene = null, installer = null, google = null, lapse = null;

const I = {
  back: '<path d="M15 5l-7 7 7 7"/>', share: '<path d="M12 15V4m-4 4 4-4 4 4M6 11H5v9h14v-9h-1"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<path d="M4 7h10m4 0h2M4 17h2m4 0h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  seat: '<path d="M7 4l1.5 10H16l2 6M8.5 14 8 20M9 9h5"/>', bag: '<rect x="6" y="8" width="12" height="12" rx="2"/><path d="M9 8V4h6v4M10 12v4m4-4v4"/>',
  gate: '<path d="M4 20h16M7 20V4h10v16M13.5 12v.01"/>', radar: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 12l5.5-5.5"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16-5-5-5-11 0-16z"/>', go: '<path d="M9 5l7 7-7 7"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5m0-8v.01"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8m-4 4 3 3"/>',
  play: '<path d="M8 5l11 7-11 7z"/>', off: '<path d="M4 4l16 16M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.300M19 12a10 10 0 0 0-6-3M12 19v.01"/>', sync: '<path d="M19 12a7 7 0 1 1-2-5l2 2m0-5v5h-5"/>',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12c0-.9-.9-1.5-2-1.5h-5L9.5 2H7.600l2.600 8.5H5.5L3.800 8.300H2.300L3.400 12l-1.100 3.700h1.5l1.700-2.200h4.700L7.600 22h1.900l5.5-8.5h5c1.100 0 2-.6 2-1.5z"/></svg>';

const today = (off = 0) => { const d = new Date(Date.now() + off * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const day = s => s === today() ? 'Heute' : s === today(1) ? 'Morgen' : s === today(-1) ? 'Gestern' : new Date(s + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const km = n => Math.round(n).toLocaleString('de-DE');

// ---------- example flights: always labelled, never mixed with airline data ----------
function demoFlights() {
  const now = Math.floor(Date.now() / 6e4) * 6e4, m = 6e4;
  const AP = {
    DXB: ['Dubai', 'Dubai International', 25.2528, 55.3644, 'Asia/Dubai'], LHR: ['London', 'London Heathrow', 51.4706, -0.4619, 'Europe/London'],
    JFK: ['New York', 'New York John F. Kennedy', 40.6398, -73.7789, 'America/New_York'],
    MUC: ['München', 'München', 48.3538, 11.7861, 'Europe/Berlin'], LIS: ['Lissabon', 'Lissabon Humberto Delgado', 38.7813, -9.1359, 'Europe/Lisbon'],
    HAM: ['Hamburg', 'Hamburg', 53.6304, 9.9882, 'Europe/Berlin'],
  };
  const t = (ms, tz) => ms ? { ms, loc: new Date(ms).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T').slice(0, 16) } : null;
  const end = (c, sched, rev, x) => { const [city, name, lat, lon, tz] = AP[c]; return { iata: c, city, name, lat, lon, tz, sched: t(sched, tz), rev: t(rev, tz), terminal: '', gate: '', desk: '', belt: '', ...x }; };
  const mk = (n, number, airline, model, status, dep, arr, seat, log) => ({ id: 'demo' + n, demo: true, number, seat, date: dep.sched.loc.slice(0, 10), fetched: now, log: log.map(([ago, text]) => ({ ts: now - ago * m, text })), data: { airline, model, status, callsign: '', reg: '', dep, arr, pos: null } });
  return [
    mk(1, 'EK1', 'Emirates', 'Airbus A380-800', 'EnRoute', end('DXB', now - 306 * m, now - 301 * m, { terminal: '3', gate: 'B12', desk: '' }), end('LHR', now + 136 * m, now + 134 * m, { terminal: '3', belt: '7' }), '24A',
      [[12, 'Gepäckband 7'], [94, 'Ankunft jetzt 2 Minuten früher'], [301, 'Gestartet'], [350, 'Boarding'], [480, 'Abflug-Gate B12']]),
    mk(2, 'BA117', 'British Airways', 'Boeing 777-300ER', 'Delayed', end('LHR', now + 1530 * m, now + 1565 * m, { terminal: '5' }), end('JFK', now + 2025 * m, now + 2060 * m, { terminal: '8' }), '',
      [[25, 'Verspätet'], [26, 'Abflug 35 Minuten später'], [900, 'Abflug-Terminal 5']]),
    mk(3, 'LH1792', 'Lufthansa', 'Airbus A320neo', 'Canceled', end('MUC', now + 5700 * m, 0, { terminal: '2' }), end('LIS', now + 5895 * m, 0), '11F', [[180, 'Annulliert'], [2900, 'Geplant']]),
    mk(4, 'LH2069', 'Lufthansa', 'Airbus A321', 'Arrived', end('HAM', now - 4400 * m, now - 4398 * m, { terminal: '2', gate: 'A34' }), end('MUC', now - 4320 * m, now - 4325 * m, { terminal: '2', belt: '12' }), '3C', [[4325, 'Gelandet'], [4398, 'Gestartet']]),
  ];
}

// ---------- airline data: status, airports and position in one AeroDataBox call ----------
async function fetchFlight(number, date) {
  if (!keys.rapid) throw 'nokey';
  if (!navigator.onLine) throw 'offline';
  let r;
  try {
    r = await fetch(`https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(number)}/${encodeURIComponent(date)}?withAircraftImage=false&withLocation=true`,
      { headers: { 'X-RapidAPI-Key': keys.rapid, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' }, signal: AbortSignal.timeout(2e4) });
  } catch { throw navigator.onLine ? 'net' : 'offline'; }
  if (r.status === 401 || r.status === 403) throw 'badkey';
  if (r.status === 429) throw 'limit';
  if (r.status === 204 || r.status === 404) throw 'none';
  if (!r.ok) throw r.status === 400 ? 'none' : 'net';
  const list = await r.json().catch(() => { throw 'net'; });
  const all = (Array.isArray(list) ? list : []).map(L.normalize), same = all.filter(d => d.dep.sched?.loc.startsWith(date));
  if (!all.length) throw 'none';
  return same.length ? same : all;
}
const ERR = {
  nokey: ['key', 'Noch keine Live-Daten', 'Hinterlege einen AeroDataBox-Schlüssel, dann kommen Status, Gate und Position direkt hierher.', 'settings', 'Einrichten'],
  badkey: ['key', 'Schlüssel wurde abgelehnt', 'AeroDataBox akzeptiert den Schlüssel nicht. Prüfe ihn und das Abo bei RapidAPI.', 'settings', 'Prüfen'],
  limit: ['info', 'Kontingent aufgebraucht', 'Der Datentarif erlaubt gerade keine weiteren Abfragen. In einer Stunde versucht die App es erneut.', 'settings', 'Tarif'],
  none: ['info', 'Flug nicht gefunden', 'Für dieses Datum meldet AeroDataBox keinen Flug mit dieser Nummer.', 'refresh', 'Erneut'],
  offline: ['off', 'Du bist offline', 'Zeiten und Position laufen nach dem letzten bekannten Stand weiter.', 'refresh', 'Erneut'],
  net: ['off', 'Datendienst antwortet nicht', 'Du siehst den letzten bekannten Stand.', 'refresh', 'Erneut'],
};
const pending = new Set();
async function refresh(f, manual) {
  if (f.demo) { if (manual) toast('Beispielflug: Die Zeiten laufen nur in der App'); return; }
  if (pending.has(f.id)) return;
  pending.add(f.id); f.tried = Date.now(); render();
  try {
    const list = await fetchFlight(f.number, f.date), d = list.find(x => x.dep.iata === f.from) || list[0];
    const news = L.changes(f.data, d).map(text => ({ ts: Date.now(), text }));
    f.log = [...news.reverse(), ...(f.log || [])].slice(0, 40); f.data = d; f.fetched = Date.now(); f.err = '';
    loadMap(f, !manual); if (manual) toast(news.length ? news[0].text : 'Alles auf dem neuesten Stand');
  } catch (e) { if (typeof e !== 'string') console.error(e); f.err = typeof e === 'string' ? e : 'net'; if (manual) toast(ERR[f.err][1]); }
  pending.delete(f.id); save(); render();
}
function refreshIfDue(f) {
  if (!f || f.demo || !keys.rapid || document.hidden || !navigator.onLine) return;
  const now = Date.now(), age = f.err === 'limit' ? 36e5 : Math.max(5 * 6e4, L.maxAge(f, now));
  if (now - Math.max(f.fetched || 0, f.tried || 0) > age) refresh(f);
}

// ---------- shared pieces ----------
const depMs = f => L.best(f.data?.dep)?.ms ?? Date.parse(f.date + 'T12:00');
const isPast = f => f.data ? L.phase(f, Date.now()) === 'landed' || depMs(f) < Date.now() - 2 * 864e5 : f.date < today();
const upcoming = () => flights.filter(f => !isPast(f)).sort((a, b) => depMs(a) - depMs(b));
const nextFlight = () => upcoming().find(f => f.data && L.phase(f, Date.now()) !== 'cancelled');
function status(f) {
  const now = Date.now(), ph = L.phase(f, now), late = L.delay(f, now), s = f.data?.status;
  if (ph === 'unknown') return ['', 'Keine Live-Daten'];
  if (ph === 'cancelled') return ['bad', L.STATUS[s] || 'Annulliert'];
  if (s === 'Diverted') return ['late', 'Umgeleitet'];
  if (ph === 'landed') return ['ok', 'Gelandet'];
  if (late >= 15) return ['late', `${late} min später`];
  if (ph === 'pre' && ['CheckIn', 'Boarding', 'GateClosed', 'Delayed'].includes(s)) return [s === 'CheckIn' || s === 'Boarding' ? 'ok' : 'late', L.STATUS[s]];
  return late === null ? ['', ph === 'air' ? 'Unterwegs' : 'Planmäßig'] : ['ok', 'Pünktlich'];
}
function headline(f, home) {
  const now = Date.now(), ph = L.phase(f, now), d = f.data, n = L.prettyNumber(f.number);
  if (ph === 'unknown') return [day(f.date), [[n, '']]];
  if (ph === 'cancelled') return [`${n} nach ${d.arr.city}`, [['Annulliert', '']]];
  if (ph === 'landed') return [`Gelandet in ${d.arr.city}`, [[L.hhmm(L.best(d.arr)), '']]];
  const t = L.best(ph === 'air' ? d.arr : d.dep);
  const label = ph === 'air' ? `${d.arr.city} in` : home ? `${n} nach ${d.arr.city} in` : `Abflug nach ${d.arr.city} in`;
  if (!t) return [label.replace(/ in$/, ''), [['Zeit offen', '']]];
  if (t.ms <= now) return [ph === 'air' ? `Landung in ${d.arr.city}` : `Abflug nach ${d.arr.city}`, [['Jeden Moment', '']]];
  return [label, L.parts(t.ms - now)];
}
const countHtml = parts => parts.map(([v, u]) => `<span class="${u ? '' : /^\d\d:\d\d$/.test(v) ? '' : 'word'}">${[...String(v)].map(c => `<span class="roll">${esc(c) === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</span>${u ? `<small>${u}</small>` : ''}`).join('');
const heroHtml = (f, home) => { const [label, p] = headline(f, home); return `<p data-live="label">${esc(label)}</p><div class="count" data-live="count" data-v="${esc(JSON.stringify(p))}">${countHtml(p)}</div>`; };
const empty = ({ shade = '40%', pic, title, text, actions = '', tap }) => `<div class="empty">${tap ? `<button class="window" data-act="${tap}" style="--shade:${shade}" aria-label="${esc(title)}"><span></span></button>` : `<div class="window" style="--shade:${shade}"><span>${pic ? icon(pic) : ''}</span></div>`}<h2>${esc(title)}</h2><p>${esc(text)}</p>${actions}</div>`;
const notice = err => { const [ic, title, text, act, label] = ERR[err]; return `<div class="notice glass-2" role="status">${icon(ic)}<span>${esc(title)}<small>${esc(text)}</small></span><button class="quiet" data-act="${act}">${label}</button></div>`; };
const val = (label, v, open = 'Noch offen') => `<div><span class="sub">${label}</span><b class="${v ? '' : 'open'}">${esc(v || open)}</b></div>`;
const timeLine = (s, short) => { const moved = !short && s.rev && s.sched && L.hhmm(s.rev) !== L.hhmm(s.sched); return `<span class="sub">${esc(s.city)} ${L.hhmm(L.best(s))}</span>${moved ? ` <s class="sub">${L.hhmm(s.sched)}</s>` : ''}`; };

// ---------- home ----------
function flightCard(f) {
  const [cls, label] = status(f), d = f.data, air = d && L.phase(f, Date.now()) === 'air', past = d && L.phase(f, Date.now()) === 'landed', when = `${day(d?.dep.sched?.loc.slice(0, 10) || f.date)}, ${L.prettyNumber(f.number)}`;
  return `<button class="flight card glass-2" data-open="${esc(f.id)}"><span class="line"><span class="code ${!d && pending.has(f.id) ? 'skel' : ''}">${esc(d ? `${d.dep.iata} – ${d.arr.iata}` : L.prettyNumber(f.number))}</span><span class="tag ${cls}"><span class="dot"></span>${esc(label)}</span></span>
  ${air ? `<span class="track" style="--f:${L.position(f, Date.now())?.frac ?? 0}">${PLANE}</span>` : ''}
  <span class="line"><span class="sub">${esc(when)}${f.demo ? '<span class="demo">Beispiel</span>' : ''}</span><span class="sub">${d ? (air || past ? `an ${L.hhmm(L.best(d.arr))}` : `ab ${L.hhmm(L.best(d.dep))}`) : pending.has(f.id) ? '' : esc(ERR[f.err || 'nokey'][1])}</span></span></button>`;
}
function home() {
  const now = nextFlight(), list = tab === 'next' ? upcoming() : flights.filter(isPast).sort((a, b) => depMs(b) - depMs(a));
  const bar = `<header class="bar"><h1>Meine Flüge</h1><button class="round glass-1" data-act="settings" aria-label="Einstellungen">${icon('gear')}</button><button class="round glass-1" data-act="add" aria-label="Flug hinzufügen">${icon('plus')}</button></header>`;
  if (!flights.length) return bar + `<div class="sky home"></div>${sceneNotice()}<section class="card glass-2">${empty({ shade: '46%', tap: 'shade', title: 'Noch kein Flug gebucht?', text: 'Trag die Flugnummer von deiner Buchung ein. Ab dann siehst du hier Status, Gate und Position.', actions: '<button class="cta" data-act="add">Flug hinzufügen</button><button class="quiet" data-act="demo">Mit Beispielflügen ansehen</button>' })}</section>`;
  return bar + `${now ? `<button class="hero" data-open="${esc(now.id)}">${heroHtml(now, true)}</button>` : ''}<div class="sky home"></div>${sceneNotice()}
  <div class="tabs ${tab === 'past' ? 'past' : ''}" role="tablist"><button role="tab" aria-selected="${tab === 'next'}" data-tab="next">Anstehend</button><button role="tab" aria-selected="${tab === 'past'}" data-tab="past">Vergangen</button></div>
  ${list.map(flightCard).join('') || `<section class="card glass-2">${tab === 'next'
    ? empty({ shade: '46%', title: 'Nichts in Aussicht', text: 'Alle eingetragenen Flüge sind gelandet. Trag den nächsten ein, sobald er gebucht ist.', actions: '<button class="cta" data-act="add">Flug hinzufügen</button>' })
    : empty({ shade: '88%', title: 'Noch nichts gelandet', text: 'Nach der Landung wandern deine Flüge von selbst hierher.' })}</section>`}`;
}

// ---------- detail ----------
function stats(f, pos) {
  const ph = L.phase(f, Date.now()), d = f.data;
  if (ph === 'air') return pos?.live
    ? val('Tempo', pos.kmh && `${km(pos.kmh)} km/h`, '–') + val('Höhe', pos.alt != null && `${km(pos.alt)} m`, '–') + val('Außen, ca.', pos.alt != null && `${L.isaTemp(pos.alt)} °C`.replace('-', '−'), '–')
    : val('Tempo', '', '–') + val('Höhe', '', '–') + val('Verbleibend', pos && `${km(pos.leftKm)} km`, '–');
  if (ph === 'landed') return val('Terminal', d.arr.terminal, '–') + val('Gate', d.arr.gate, '–') + val('Strecke', pos && `${km(pos.totalKm)} km`, '–');
  const a = L.best(d.dep), b = L.best(d.arr), min = a && b ? Math.round((b.ms - a.ms) / 6e4) : 0;
  return val('Flugzeit', min > 0 && `${Math.floor(min / 60)} h ${min % 60} m`, '–') + val('Strecke', pos && `${km(pos.totalKm)} km`, '–') + val('Datum', a && new Date(a.loc.slice(0, 10) + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }), '–');
}
const fr24 = f => f.data?.callsign && L.phase(f, Date.now()) === 'air' ? `https://www.flightradar24.com/${encodeURIComponent(f.data.callsign)}` : `https://www.flightradar24.com/data/flights/${encodeURIComponent(f.number.toLowerCase())}`;
function earthUrl(f) {
  const pos = L.position(f, Date.now()); if (!pos) return 'https://earth.google.com/web/';
  const { lat, lon } = L.latLon(pos.p);
  return `https://earth.google.com/web/@${lat.toFixed(5)},${lon.toFixed(5)},${Math.round(pos.alt || 0)}a,24000d,35y,${pos.hdg.toFixed(1)}h,70t,0r`;
}
const link = (href, ic, title, text, attr = '') => `<a class="row" target="_blank" rel="noopener" href="${esc(href)}" ${attr}>${icon(ic)}<span>${esc(title)}<small>${esc(text)}</small></span>${icon('go')}</a>`;
const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 1440 ? `vor ${Math.round(m / 60)} h` : new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }); };

function detail(f) {
  const [cls, label] = status(f), d = f.data, ph = L.phase(f, Date.now()), pos = L.position(f, Date.now()), busy = pending.has(f.id);
  const bar = `<header class="bar"><button class="round glass-1" data-act="back" aria-label="Zurück zu meinen Flügen">${icon('back')}</button><button class="pill glass-1 ${cls} ${ph === 'air' ? 'live' : ''} ${busy ? 'spin' : ''}" data-act="refresh" aria-label="${esc(label)}, jetzt aktualisieren">${busy ? icon('sync') : '<span class="dot"></span>'}${esc(label)}</button><button class="round glass-1" data-act="share" aria-label="Flug teilen">${icon('share')}</button></header>`;
  const seat = `<button class="tile glass-2" data-act="seat"><span class="sub">Sitz</span><span class="val ${f.seat ? '' : 'open'}">${esc(f.seat || 'Eintragen')}</span></button>`;
  const del = '<button class="quiet danger" data-act="delete">Flug entfernen</button>';
  const err = f.demo ? '' : f.err || (!keys.rapid ? 'nokey' : '');
  if (!d) return bar + `<div class="hero">${heroHtml(f)}</div><section class="card glass-2">${busy
    ? '<div class="ends"><span class="code skel">AAA</span><span class="code skel">AAA</span></div><div class="track"></div><p class="skel">Status wird geladen</p>'
    : empty({ shade: '88%', title: ERR[err || 'none'][1], text: ERR[err || 'none'][2], actions: `<button class="cta" data-act="${ERR[err || 'none'][3]}">${ERR[err || 'none'][4]}</button>` })}</section>
    ${seat}<section class="card glass-2"><h2>Anderswo verfolgen</h2><div class="rows">${link(fr24(f), 'radar', 'Flightradar24', 'Karte und Verlauf zu dieser Flugnummer')}</div></section>${del}`;
  const a = d.dep, end = ph === 'air' || ph === 'landed', open = ph === 'pre' ? 'Noch offen' : '–';
  return bar + `<div class="hero">${heroHtml(f)}</div><div class="sky" data-drag></div>${sceneNotice()}
  ${err ? notice(err) : ''}
  <section class="card glass-2" aria-label="Strecke"><div class="ends"><div><span class="code">${esc(d.dep.iata)}</span></div><div><span class="code">${esc(d.arr.iata)}</span></div></div>
    <div class="track" data-live="track" style="--f:0">${PLANE}</div>
    <div class="ends"><div>${timeLine(d.dep)}</div><div>${timeLine(d.arr)}</div></div></section>
  <div class="two">${seat}<div class="tile glass-2"><span class="sub">${end ? 'Gepäckband' : 'Gate'}</span><span class="val ${(end ? d.arr.belt : a.gate) ? '' : 'open'}">${esc((end ? d.arr.belt : a.gate) || 'Offen')}</span></div></div>
  <section class="card glass-2" aria-label="Flugdaten">
    <div class="stats bare" data-live="stats">${stats(f, pos)}</div>
    ${L.routeAt(f, 0) ? `<div class="row light"><span><span class="sub">Licht draußen</span><b data-live="light"></b></span><button class="pill glass-1" data-act="play" aria-label="Strecke im Zeitraffer abfliegen">${icon('play')}Zeitraffer</button></div>` : ''}
    ${ph === 'air' && !pos?.live ? `<div class="note">${icon('radar')}<span>${pos ? 'Gerade kein Radarsignal, zum Beispiel über dem Meer. Die Position ist nach Flugplan geschätzt.' : 'Für diese Strecke liegt keine Position vor.'}</span></div>` : ''}
    ${ph === 'cancelled' ? `<div class="note">${icon('info')}<span>${esc(d.airline || 'Die Airline')} führt diesen Flug nicht durch. Frag dort nach Umbuchung oder Erstattung.</span></div>` : ''}</section>
  <section class="card glass-2"><h2>${esc(a.name || a.iata)}</h2><span class="sub">Startflughafen<span data-live="clock">${clock(a)}</span></span>
    <div class="stats">${val('Terminal', a.terminal, open)}${val('Gate', a.gate, open)}${val('Check-in', a.desk, open)}</div>
    <div class="rows">${a.iata ? link(`https://www.flightradar24.com/data/airports/${encodeURIComponent(a.iata.toLowerCase())}/departures`, 'gate', 'Abflugtafel', `Alle Abflüge ab ${a.iata} bei Flightradar24`) : ''}</div></section>
  <section class="card glass-2"><h2>Updates von ${esc(d.airline || 'der Airline')}</h2><span class="sub">${f.demo ? 'Beispieldaten' : `Stand ${ago(f.fetched)}, Quelle AeroDataBox`}</span>
    ${f.log?.length ? `<ol class="log">${f.log.map(x => `<li>${esc(x.text)}<br><span class="sub">${ago(x.ts)}</span></li>`).join('')}</ol>` : `<div class="note">${icon('info')}<span>Bisher keine Meldung. Gate, Band und neue Zeiten erscheinen hier, sobald sie sich ändern.</span></div>`}</section>
  <section class="card glass-2"><h2>Live auf der Karte</h2>${d.model || d.reg ? `<span class="sub">${esc([d.model, d.reg].filter(Boolean).join(', '))}</span>` : ''}
    <div class="rows">${link(fr24(f), 'radar', 'Flightradar24', ph === 'air' ? 'Diesen Flug auf dem Radar ansehen' : 'Verlauf dieser Flugnummer')}
    ${pos ? link(earthUrl(f), 'globe', 'Google Earth', 'Zur Position fliegen. Am Computer: Tools, Flugsimulator', 'data-earth') : ''}</div></section>${del}`;
}
const clock = a => { try { return a.tz ? `, dort ist es ${new Date().toLocaleTimeString('de-DE', { timeZone: a.tz, hour: '2-digit', minute: '2-digit' })}` : ''; } catch { return ''; } };

// ---------- render and tick ----------
const current = () => flights.find(f => f.id === decodeURIComponent(location.hash.slice(3)));
let shown = null, shownPhase = '';
function render(enter) {
  const f = current(), y = scrollY, had = document.activeElement?.closest?.('#app [data-act], #app [data-tab]');
  const again = had && (had.dataset.act ? `[data-act="${had.dataset.act}"]` : `[data-tab="${had.dataset.tab}"]`);
  app.innerHTML = f ? detail(f) : home();
  app.classList.toggle('enter', enter === true);
  if (enter === true) { scrollTo(0, 0); setTimeout(() => app.classList.remove('enter'), 1200); }
  else { scrollTo(0, y); if (again) app.querySelector(again)?.focus({ preventScroll: true }); }
  document.title = f ? `${L.prettyNumber(f.number)} – Fensterplatz` : 'Fensterplatz';
  shown = f || nextFlight(); shownPhase = shown ? L.phase(shown, Date.now()) : '';
  if (f) requestAnimationFrame(() => requestAnimationFrame(live)); else live();
  aim();
}
function live() {
  if (!shown || lapse) return;
  const now = Date.now(), pos = L.position(shown, now), at = n => app.querySelector(`[data-live="${n}"]`);
  if (L.phase(shown, now) !== shownPhase) return render();
  const count = at('count'), [label, p] = headline(shown, !current()), v = JSON.stringify(p);
  if (count && count.dataset.v !== v) {
    const old = [...count.querySelectorAll('.roll')].map(x => x.textContent);
    count.dataset.v = v; count.innerHTML = countHtml(p); at('label').textContent = label;
    const cur = [...count.querySelectorAll('.roll')]; cur.forEach((x, i) => { if (cur.length !== old.length || x.textContent !== old[i]) x.classList.add('in'); });
  }
  at('track')?.style.setProperty('--f', (L.phase(shown, now) === 'cancelled' ? 0 : pos?.frac ?? 0).toFixed(4));
  const s = at('stats'), html = s && stats(shown, pos); if (s && s.dataset.v !== html) { s.innerHTML = html; s.dataset.v = html; }
  const li = at('light'); if (li && pos) li.textContent = L.daylight(pos.p, now, L.position(shown, now + 3e5).p).name;
  const c = at('clock'); if (c) c.textContent = clock(shown.data.dep);
}
setInterval(() => { live(); aim(); refreshIfDue(shown); }, 1e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); refreshIfDue(shown); } });
for (const ev of ['online', 'offline']) addEventListener(ev, () => { if (ev === 'online') { refreshIfDue(shown); loadMaps(); } toast(ev === 'online' ? 'Wieder online' : 'Offline: Zeiten laufen nach letztem Stand weiter'); });

// ---------- scene ----------
function aim() {
  if (lapse) return;
  const f = current(), g = f || nextFlight(), pos = g && L.position(g, Date.now()), air = f && pos && L.phase(f, Date.now()) === 'air';
  $('#google').classList.toggle('on', !!(google && air)); scene?.bare(!!(google && air));
  $('#pin').textContent = pos ? g.data.arr.iata : '';
  const view = pos ? `${g.id}/${innerWidth}/${air ? 'c' + Math.round(pos.frac * 60) : 'g'}` : '', dark = L.dot(pos ? pos.p : L.vec(47, 9), L.sunVec(Date.now())) < -.015;
  if (!$('#scene').classList.contains('on')) showView(view && `${view}-${+dark}`);
  scene?.look(pos ? { view, p: pos.p, from: L.vec(g.data.dep.lat, g.data.dep.lon), to: L.vec(g.data.arr.lat, g.data.arr.lon), mode: air ? 'cruise' : 'ground', wide: wide.matches } : { p: L.vec(47, 9), to: L.vec(58, 14), mode: 'ground', wide: wide.matches });
  if (!scene) setTheme(dark);
  if (air && keys.google) startGoogle();
}

// The stored picture of this view stands in until the scene is ready, and whenever the scene fails.
let viewName = null;
async function showView(name) {
  if (name === viewName) return; viewName = name; const img = $('#view'), blob = name && await loadView(name).catch(() => null);
  if (viewName !== name) return; if (img.src) URL.revokeObjectURL(img.src); img.classList.toggle('on', !!blob); if (blob) img.src = URL.createObjectURL(blob); else img.removeAttribute('src');
}

// Time lapse along the real route: the ground, the aircraft and the sun all follow the same share of the flight.
function play(f, end, secs) {
  if (!scene || !L.routeAt(f, 0)) return;
  const run = lapse = { f }, t0 = performance.now(), hold = end < 1 ? 0 : 1.2;
  $('#google').classList.remove('on'); scene.bare(false); $('#pin').textContent = f.data.arr.iata;
  const step = t => {
    if (lapse !== run) return;
    const sec = Math.max(0, t - t0) / 1000, x = Math.min(1, sec / secs), track = app.querySelector('[data-live="track"]'), light = app.querySelector('[data-live="light"]');
    if (sec > secs + hold || current() !== f) { lapse = null; track?.classList.remove('lapse'); aim(); live(); return; }
    const frac = end * (x < .5 ? 2 * x * x : 1 - 2 * (1 - x) ** 2), at = L.routeAt(f, Math.min(.985, frac)), soon = L.routeAt(f, Math.min(1, frac + .01));
    scene.look({ p: at.p, from: L.vec(f.data.dep.lat, f.data.dep.lon), to: at.to, ms: at.ms, mode: 'cruise', wide: wide.matches });
    track?.classList.add('lapse'); track?.style.setProperty('--f', frac.toFixed(4));
    if (light) light.textContent = L.daylight(at.p, at.ms, soon.p).name;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
const intro = () => { const f = current(), pos = f && L.position(f, Date.now()); if (pos && !calm.matches && L.phase(f, Date.now()) === 'air') play(f, pos.frac, 3 + 4 * pos.frac); };
function drawRoute(r) {
  const pin = $('#pin'), on = r && !(google && $('#google').classList.contains('on')); pin.style.opacity = on ? Math.max(0, 1 - scrollY / 160) : 0; if (!on) return;
  const [x, y] = r.to, left = x > innerWidth - 72; pin.classList.toggle('left', left); pin.style.transform = `translate(${left ? x + 8 : x - 8}px, ${y}px) translate(${left ? '-100%' : 0}, -50%)`;
}
// The scene must never leave an empty page behind: when it breaks down, it starts again with less detail, and says so if nothing helps.
const setTheme = dark => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; $('meta[name=theme-color]').content = dark ? '#0c0e13' : '#e0e5e1'; };
const GPU = { v: 3, level: 0, open: false, ...(load('fp.gpu', {}).v === 3 ? load('fp.gpu', {}) : {}) }, saveGpu = x => { Object.assign(GPU, x); try { localStorage.setItem('fp.gpu', JSON.stringify(GPU)); } catch { /* only costs a retry */ } };
if (GPU.open) saveGpu({ level: Math.min(2, GPU.level + 1) }); // the last start ended in a crash
let sceneErr = '', tries = 0, calmDown;
async function startScene() {
  const old = $('#scene'), canvas = document.createElement('canvas'); canvas.id = 'scene'; canvas.setAttribute('aria-hidden', 'true'); old.replaceWith(canvas);
  saveGpu({ open: !document.hidden }); clearTimeout(calmDown); calmDown = setTimeout(() => { saveGpu({ open: false }); tries = 0; }, 1e4);
  try {
    const m = await import('./scene.js');
    scene = m.createScene(canvas, { onLight: setTheme, onFail: sceneFailed, covered: () => $('#view').classList.contains('on'), onView: (name, data, w, h) => saveView(name, data, w, h, flights.map(f => f.id)).catch(e => console.error(e)), level: GPU.level });
    scene.onRoute(drawRoute); if (sceneErr) { sceneErr = ''; render(); } else aim();
  } catch (e) { console.error(e); sceneFailed(String(e?.message || e).slice(0, 200)); }
}
function sceneFailed(why) {
  scene = null; lapse = null; clearTimeout(calmDown); $('#pin').style.opacity = 0;
  if (document.hidden) { saveGpu({ open: false }); document.addEventListener('visibilitychange', () => startScene(), { once: true }); return; } // Android takes the graphics memory back from apps in the background
  saveGpu({ open: false, level: Math.min(2, GPU.level + 1) });
  if (tries++ < 3) { setTimeout(startScene, [300, 1500, 5000][tries - 1]); aim(); } else { sceneErr = why; render(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGpu({ open: false }); });
addEventListener('pagehide', () => saveGpu({ open: false }));
const sceneNotice = () => sceneErr ? `<div class="notice glass-2" role="status">${icon('info')}<span>3D-Ansicht gestoppt<small>${esc(sceneErr)}</small></span><button class="quiet" data-act="scene">Erneut</button></div>` : '';
startScene().then(intro);

// ---------- map of a route ----------
// Loaded as soon as a flight has airports, then kept on the device: the flight also works offline on board.
const mapping = new Set();
async function loadMap(f, tell) {
  const d = f?.data; if (!d || mapping.has(f.id) || ![d.dep.lat, d.dep.lon, d.arr.lat, d.arr.lon].every(Number.isFinite)) return;
  const key = `${MAP} ${d.dep.iata} ${d.arr.iata}`; if (f.map === key) return;
  mapping.add(f.id);
  const miss = await loadRoute(d.dep, d.arr).catch(e => { console.error(e); return 1; }); mapping.delete(f.id);
  if (miss) { if (tell) toast('Karte noch unvollständig, der Rest lädt später'); return; }
  f.map = key; save(); if (tell) toast(`Karte ${d.dep.iata} – ${d.arr.iata} geladen, auch offline da`);
}
const loadMaps = async () => { for (const f of upcoming()) await loadMap(f); };

// Google's photorealistic 3D map, the embeddable sibling of Google Earth, flown along the same route.
let googleTried = false;
async function startGoogle() {
  if (googleTried) return; googleTried = true;
  const fail = () => { google = null; $('#google').replaceChildren(); aim(); toast('Google-3D-Karte nicht verfügbar: Schlüssel prüfen'); };
  window.gm_authFailure = fail;
  try {
    await new Promise((ok, no) => { window.fpGoogle = ok; const s = document.createElement('script'); s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(keys.google)}&v=weekly&loading=async&callback=fpGoogle`; s.onerror = no; document.head.append(s); });
    const { Map3DElement } = await window.google.maps.importLibrary('maps3d');
    const map = new Map3DElement({ mode: 'SATELLITE', defaultUIHidden: true });
    map.addEventListener('gmp-error', fail);
    const fly = () => {
      if (!google) return; requestAnimationFrame(fly);
      const f = current(), pos = f && !document.hidden && L.phase(f, Date.now()) === 'air' && L.position(f, Date.now()); if (!pos) return;
      const { lat, lon } = L.latLon(pos.p);
      Object.assign(map, { cameraPosition: { lat, lng: lon, altitude: (pos.alt || 11000) + 1500 }, heading: pos.hdg, tilt: 72 });
    };
    google = map; $('#google').replaceChildren(map); map.style.cssText = 'display:block;width:100%;height:100%'; aim(); fly();
  } catch (e) { console.error(e); fail(); }
}

// ---------- sheets ----------
function openSheet(html) { sheet.className = 'glass-3'; sheet.style.translate = ''; sheet.innerHTML = '<div class="grab" data-grab></div>' + html; if (!sheet.open) sheet.showModal(); }
const sheets = {
  add: () => openSheet(`<h2 id="sheet-title">Flug hinzufügen</h2><form data-form="add"><label>Flugnummer<input name="number" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="LH 400" maxlength="9"></label>
    <div class="two"><label>Abflugdatum<input name="date" type="date" required value="${today()}"></label><label>Sitz, falls bekannt<input name="seat" autocomplete="off" autocapitalize="characters" placeholder="24A" maxlength="4"></label></div>
    <p class="err" role="alert"></p><div class="actions"><button class="cta">Flug hinzufügen</button>${keys.rapid ? '' : '<button type="button" class="quiet" data-act="settings">Live-Daten einrichten</button>'}</div></form>`),
  seat: () => openSheet(`<h2 id="sheet-title">Dein Sitz</h2><form data-form="seat"><label>Sitzplatz<input name="seat" autocomplete="off" autocapitalize="characters" placeholder="24A" maxlength="4" value="${esc(current()?.seat)}"></label><button class="cta">Sitz speichern</button></form>`),
  settings: () => openSheet(`<h2 id="sheet-title">Einstellungen</h2><form data-form="settings">
    <h3>Live-Daten</h3><p>Status, Gate und Position kommen von <a href="https://rapidapi.com/aedbx-aedbx/api/aerodatabox" target="_blank" rel="noopener">AeroDataBox bei RapidAPI</a>. Dort meldest du dich an und kopierst deinen Schlüssel.</p>
    <label>RapidAPI-Schlüssel<input name="rapid" type="password" autocomplete="off" value="${esc(keys.rapid)}"></label>
    <h3>Google-3D-Karte</h3><p>Zeigt unterwegs die echte Landschaft von Google unter dem Flugzeug. Braucht einen <a href="https://console.cloud.google.com/google/maps-apis" target="_blank" rel="noopener">Maps-Schlüssel</a>, den du auf diese Webadresse beschränken solltest. Google kann Kosten berechnen.</p>
    <label>Google-Maps-Schlüssel, optional<input name="google" type="password" autocomplete="off" value="${esc(keys.google)}"></label>
    <p>Beide Schlüssel bleiben auf diesem Gerät und gehen nur an den jeweiligen Dienst.</p>
    <h3>Kartendaten</h3><p>Landbedeckung: © <a href="https://esa-worldcover.org" target="_blank" rel="noopener">ESA WorldCover</a> 2021, enthält veränderte Copernicus-Sentinel-Daten, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, vereinfacht. Höhen: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen).</p>
    <div class="actions"><button class="cta">Einstellungen speichern</button>
    <button type="button" class="quiet" data-act="demo">${flights.some(f => f.demo) ? 'Beispielflüge entfernen' : 'Beispielflüge laden'}</button>
    ${matchMedia('(display-mode: standalone)').matches ? '' : '<button type="button" class="quiet" data-act="install">App installieren</button>'}</div></form>`),
  legs: (list, base) => {
    openSheet(`<h2 id="sheet-title">Welche Strecke?</h2><p>${esc(L.prettyNumber(base.number))} fliegt an diesem Tag mehrere Strecken.</p><div class="actions">${list.map((d, i) => `<button class="row" data-leg="${i}">${icon('radar')}<span>${esc(d.dep.city)} nach ${esc(d.arr.city)}<small>${L.hhmm(L.best(d.dep))} bis ${L.hhmm(L.best(d.arr))}</small></span></button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-leg]').forEach(b => { b.onclick = () => addFlight(base, list[b.dataset.leg]); });
  },
};
function addFlight(base, d) {
  const f = { id: crypto.randomUUID(), ...base, from: d?.dep.iata, data: d || null, fetched: d ? Date.now() : 0, log: d ? L.changes(null, d).map(text => ({ ts: Date.now(), text })) : [] };
  flights.push(f); save(); sheet.close(); navigator.vibrate?.(12); location.hash = '#f-' + f.id; navigator.storage?.persist?.(); loadMap(f, true);
}
const forms = {
  async add(form, data) {
    const err = form.querySelector('.err'), btn = form.querySelector('.cta'), number = L.cleanNumber(data.number), base = { number, date: data.date, seat: data.seat.trim().toUpperCase() };
    err.textContent = '';
    if (!L.validNumber(number)) { err.textContent = 'Eine Flugnummer besteht aus Airline-Kürzel und Ziffern, zum Beispiel LH 400.'; return; }
    if (flights.some(f => !f.demo && f.number === number && f.date === data.date && !f.from)) { err.textContent = 'Dieser Flug steht schon in deiner Liste.'; return; }
    if (!keys.rapid) return addFlight(base);
    btn.disabled = true; btn.innerHTML = `<span class="spin" style="display:flex">${icon('sync')}</span>Suche ${esc(L.prettyNumber(number))}`;
    try {
      const list = (await fetchFlight(number, data.date)).filter(d => !flights.some(f => !f.demo && f.number === number && f.date === data.date && f.from === d.dep.iata));
      if (!form.isConnected || !sheet.open) return;
      if (!list.length) err.textContent = 'Dieser Flug steht schon in deiner Liste.';
      else if (list.length > 1) sheets.legs(list, base); else addFlight(base, list[0]);
    } catch (e) {
      if (typeof e !== 'string') console.error(e);
      const k = typeof e === 'string' ? e : 'net';
      if (!form.isConnected || !sheet.open) return;
      if (k === 'offline' || k === 'net' || k === 'limit') { addFlight(base); toast('Gespeichert. Live-Daten folgen, sobald der Dienst antwortet'); return; }
      err.textContent = ERR[k][2];
    }
    btn.disabled = false; btn.textContent = 'Flug hinzufügen';
  },
  seat(form, data) { const f = current(); if (f) f.seat = data.seat.trim().toUpperCase(); save(); sheet.close(); render(); },
  settings(form, data) {
    const old = keys; keys = { rapid: data.rapid.trim(), google: data.google.trim() };
    if (old.rapid !== keys.rapid) for (const f of flights) { f.tried = 0; if (!f.demo) f.err = ''; }
    save(); sheet.close(); render(); toast('Einstellungen gespeichert');
    if (old.google !== keys.google && googleTried) { location.reload(); return; } // Google's script can load only once per page
    if (keys.rapid && old.rapid !== keys.rapid) refreshIfDue(shown);
  },
};
sheet.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target, Object.fromEntries(new FormData(e.target))); });
let grab = null;
sheet.addEventListener('pointerdown', e => { if (e.target.dataset.grab !== undefined) { grab = { y: e.clientY, d: 0 }; e.target.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; } });
sheet.addEventListener('pointermove', e => { if (grab) { grab.d = Math.max(0, e.clientY - grab.y); sheet.style.translate = `0 ${grab.d}px`; } });
for (const ev of ['pointerup', 'pointercancel']) sheet.addEventListener(ev, () => { if (!grab) return; const far = grab.d > 96; grab = null; sheet.style.transition = ''; sheet.style.translate = ''; if (far) sheet.close(); });

let toastTimer;
function toast(text, label, fn) {
  toastEl.textContent = text;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { toastEl.classList.remove('on'); fn(); }; toastEl.append(b); }
  toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), label ? 6000 : 3000);
}

// ---------- actions ----------
const acts = {
  ...sheets,
  play() { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); play(current(), 1, 16); },
  scene() { tries = 0; startScene(); },
  back() { location.hash = '#home'; },
  refresh() { const f = current(); if (f) refresh(f, true); },
  shade(b) { const open = b.style.getPropertyValue('--shade') !== '0%'; b.style.setProperty('--shade', open ? '0%' : '88%'); navigator.vibrate?.(8); },
  demo() { const had = flights.some(f => f.demo); flights = flights.filter(f => !f.demo); if (!had) flights.push(...demoFlights()); loadMaps(); tab = 'next'; save(); if (sheet.open) sheet.close(); if (location.hash.startsWith('#f-')) location.hash = '#home'; else render(true); },
  delete() { const f = current(), i = flights.indexOf(f); if (i < 0) return; flights.splice(i, 1); save(); location.hash = '#home'; toast(`${L.prettyNumber(f.number)} entfernt`, 'Rückgängig', () => { flights.splice(i, 0, f); save(); render(true); }); },
  async share() {
    const f = current(), [label, p] = headline(f), text = `${L.prettyNumber(f.number)}: ${label} ${p.map(x => x.join(' ')).join(' ').trim()} (${status(f)[1]})${f.demo ? ' [Beispiel]' : ''}`;
    try { if (navigator.share) await navigator.share({ title: 'Mein Flug', text, url: fr24(f) }); else { await navigator.clipboard.writeText(`${text} ${fr24(f)}`); toast('In die Zwischenablage kopiert'); } }
    catch (e) { if (e.name !== 'AbortError') toast('Teilen ist hier nicht möglich'); }
  },
  async install() {
    if (installer) { installer.prompt(); await installer.userChoice; installer = null; return; }
    sheet.close(); toast(/iP(hone|ad)/.test(navigator.userAgent) ? 'Teilen antippen, dann „Zum Home-Bildschirm“' : 'Im Browser-Menü „App installieren“ wählen');
  },
};
document.addEventListener('click', e => {
  if (e.target === sheet) return sheet.close();
  const el = e.target.closest('[data-act],[data-open],[data-tab],[data-earth]'); if (!el) return;
  if (el.dataset.act) acts[el.dataset.act](el);
  else if (el.dataset.open) { navigator.vibrate?.(8); location.hash = '#f-' + encodeURIComponent(el.dataset.open); }
  else if (el.dataset.tab) { tab = el.dataset.tab; app.querySelector('.tabs').classList.toggle('past', tab === 'past'); setTimeout(render, calm.matches ? 0 : 220); }
  else el.href = earthUrl(current()); // the aircraft has moved since the page was drawn
});
// Drag the sky to look around; the view swings back when released.
let sx = null;
app.addEventListener('pointerdown', e => { if (e.target.dataset.drag !== undefined) sx = e.clientX; });
addEventListener('pointermove', e => { if (sx !== null) { scene?.drag(e.clientX - sx); sx = e.clientX; } });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (sx !== null) { sx = null; scene?.drag(null); } });
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); lapse = null; render(true); intro(); refreshIfDue(shown); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
wide.addEventListener('change', aim);

render(true); refreshIfDue(shown); setTimeout(loadMaps, 1500); // what is on screen loads first
navigator.serviceWorker?.register('sw.js').catch(e => console.warn('Offline-Modus nicht verfügbar', e));
