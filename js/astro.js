// Zenit — motore astronomico (Sole, Luna, Via Lattea)
// Basato su astronomy-engine (MIT). Tutte le funzioni sono pure: niente DOM.
const A = () => globalThis.Astronomy;

export const KM_PER_AU = 149597870.7;
// Centro galattico (J2000): RA 17h45m40s, Dec -29°00'28"
export const GC = { ra: 17 + 45 / 60 + 40.04 / 3600, dec: -(29 + 0 / 60 + 28.1 / 3600) };

export function observer(lat, lon, elev = 0) {
  return new (A().Observer)(lat, lon, elev);
}

function localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function d(t) { return t ? t.date : null; }

export function horizontal(body, date, obs) {
  const Ast = A();
  const eq = Ast.Equator(body, date, obs, true, true);
  const hor = Ast.Horizon(date, obs, eq.ra, eq.dec, 'normal');
  return { az: hor.azimuth, alt: hor.altitude, ra: eq.ra, dec: eq.dec, dist: eq.dist };
}

export function gcHorizontal(date, obs) {
  // Coordinate J2000 -> equatoriali di data (precessione) per maggiore accuratezza
  const Ast = A();
  const time = Ast.MakeTime(date);
  const sph = new Ast.Spherical(GC.dec, GC.ra * 15, 1);
  const vecJ2000 = Ast.VectorFromSphere(sph, time);
  const rot = Ast.Rotation_EQJ_EQD(time);
  const vecDate = Ast.RotateVector(rot, vecJ2000);
  const eqd = Ast.EquatorFromVector(vecDate);
  const hor = Ast.Horizon(date, obs, eqd.ra, eqd.dec, 'normal');
  return { az: hor.azimuth, alt: hor.altitude };
}

function altEvent(body, obs, dir, start, alt) {
  try { return d(A().SearchAltitude(body, obs, dir, start, 1, alt)); } catch { return null; }
}
function riseSet(body, obs, dir, start) {
  try { return d(A().SearchRiseSet(body, obs, dir, start, 1)); } catch { return null; }
}

// Eventi solari nel giorno locale della data indicata
export function sunDay(date, lat, lon, elev = 0) {
  const Ast = A();
  const obs = observer(lat, lon, elev);
  const t0 = localMidnight(date);
  const S = Ast.Body.Sun;
  const ev = {
    astroDawn: altEvent(S, obs, +1, t0, -18),
    nautDawn: altEvent(S, obs, +1, t0, -12),
    civilDawn: altEvent(S, obs, +1, t0, -6),
    blueMorningEnd: altEvent(S, obs, +1, t0, -4),
    sunrise: riseSet(S, obs, +1, t0),
    goldenMorningEnd: altEvent(S, obs, +1, t0, 6),
    noon: null,
    goldenEveningStart: altEvent(S, obs, -1, t0, 6),
    sunset: riseSet(S, obs, -1, t0),
    blueEveningStart: altEvent(S, obs, -1, t0, -4),
    civilDusk: altEvent(S, obs, -1, t0, -6),
    nautDusk: altEvent(S, obs, -1, t0, -12),
    astroDusk: altEvent(S, obs, -1, t0, -18),
  };
  try { ev.noon = Ast.SearchHourAngle(S, obs, 0, t0).time.date; } catch { /* */ }
  // scarta eventi che cadono nel giorno successivo
  const t1 = new Date(t0.getTime() + 86400000);
  for (const k of Object.keys(ev)) if (ev[k] && ev[k] >= t1) ev[k] = null;

  const out = { events: ev };
  if (ev.sunrise) out.sunriseAz = horizontal(S, ev.sunrise, obs).az;
  if (ev.sunset) out.sunsetAz = horizontal(S, ev.sunset, obs).az;
  if (ev.noon) out.noonAlt = horizontal(S, ev.noon, obs).alt;
  out.dayLength = ev.sunrise && ev.sunset ? (ev.sunset - ev.sunrise) / 1000 : null;
  if (out.dayLength == null) {
    const alt = ev.noon ? horizontal(S, ev.noon, obs).alt : horizontal(S, new Date(t0.getTime() + 43200000), obs).alt;
    out.polar = alt > 0 ? 'day' : 'night';
  }
  return out;
}

const PHASE_KEYS = ['new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent'];
export function phaseKey(angle) {
  return PHASE_KEYS[Math.floor(((angle + 22.5) % 360) / 45)];
}

export function moonDay(date, lat, lon, elev = 0) {
  const Ast = A();
  const obs = observer(lat, lon, elev);
  const t0 = localMidnight(date);
  const t1 = new Date(t0.getTime() + 86400000);
  const M = Ast.Body.Moon;
  let rise = riseSet(M, obs, +1, t0); if (rise && rise >= t1) rise = null;
  let set = riseSet(M, obs, -1, t0); if (set && set >= t1) set = null;
  const ref = date;
  const angle = Ast.MoonPhase(ref);
  const illum = Ast.Illumination(M, ref).phase_fraction;
  const distKm = Ast.GeoMoon(ref).Length() * KM_PER_AU;
  // età: tempo dall'ultima luna nuova
  const lastNew = Ast.SearchMoonPhase(0, Ast.MakeTime(ref).AddDays(-30), 30);
  const age = lastNew ? (ref - lastNew.date) / 86400000 : null;
  return {
    rise, set,
    riseAz: rise ? horizontal(M, rise, obs).az : null,
    setAz: set ? horizontal(M, set, obs).az : null,
    angle, illum, distKm, age, phase: phaseKey(angle),
  };
}

// Superluna: luna piena con distanza geocentrica < 360 000 km (definizione comune, ~90% del perigeo)
export const SUPERMOON_KM = 360000;
export function moonCalendar(from, months = 12) {
  const Ast = A();
  const out = [];
  let q = Ast.SearchMoonQuarter(from);
  const end = new Date(from.getTime() + months * 30.6 * 86400000);
  while (q.time.date < end) {
    const dist = Ast.GeoMoon(q.time).Length() * KM_PER_AU;
    out.push({ quarter: q.quarter, date: q.time.date, distKm: dist, supermoon: q.quarter === 2 && dist < SUPERMOON_KM, micromoon: q.quarter === 2 && dist > 405000 });
    q = Ast.NextMoonQuarter(q);
  }
  return out;
}

// Campionamento del cielo: da mezzogiorno locale a mezzogiorno successivo
export function skyTrack(date, lat, lon, elev = 0, stepMin = 5) {
  const Ast = A();
  const obs = observer(lat, lon, elev);
  const t0 = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const n = Math.round(24 * 60 / stepMin);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = new Date(t0.getTime() + i * stepMin * 60000);
    const sun = horizontal(Ast.Body.Sun, t, obs);
    const moon = horizontal(Ast.Body.Moon, t, obs);
    const gc = gcHorizontal(t, obs);
    pts.push({ t, sun, moon, gc });
  }
  return pts;
}

// Finestre di visibilità del nucleo della Via Lattea (notte che inizia nella data indicata)
export function milkyWay(date, lat, lon, elev = 0, opts = {}) {
  const sunMax = opts.sunMax ?? -18; // buio astronomico
  const gcMin = opts.gcMin ?? 0;
  const step = opts.step ?? 2;
  const pts = skyTrack(date, lat, lon, elev, step);
  const windows = [];
  let cur = null;
  for (const p of pts) {
    const ok = p.sun.alt < sunMax && p.gc.alt > gcMin;
    if (ok && !cur) cur = { start: p.t, startAz: p.gc.az, maxAlt: p.gc.alt, maxAt: p.t, maxAz: p.gc.az, moonUpMin: 0 };
    if (ok) {
      if (p.gc.alt > cur.maxAlt) { cur.maxAlt = p.gc.alt; cur.maxAt = p.t; cur.maxAz = p.gc.az; }
      if (p.moon.alt > 0) cur.moonUpMin += step;
      cur.end = p.t; cur.endAz = p.gc.az;
    }
    if (!ok && cur) { windows.push(cur); cur = null; }
  }
  if (cur) windows.push(cur);
  for (const w of windows) w.minutes = (w.end - w.start) / 60000;
  // buio totale (sole sotto -18) indipendentemente dal nucleo
  let dark = 0; for (const p of pts) if (p.sun.alt < -18) dark += step;
  return { windows, darkMinutes: dark };
}

// Prossime date favorevoli per la Via Lattea (luna poco illuminata, finestra lunga)
export function milkyWaySeason(from, lat, lon, days = 365, step = 3) {
  const Ast = A();
  const out = [];
  for (let i = 0; i < days; i += step) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const mw = milkyWay(day, lat, lon, 0, { step: 6 });
    const best = mw.windows.reduce((a, b) => (b.minutes > (a?.minutes || 0) ? b : a), null);
    if (!best || best.minutes < 30) continue;
    const mid = new Date((best.start.getTime() + best.end.getTime()) / 2);
    const illum = Ast.Illumination(Ast.Body.Moon, mid).phase_fraction;
    out.push({ day, minutes: best.minutes, start: best.start, end: best.end, maxAlt: best.maxAlt, illum, moonUpMin: best.moonUpMin });
  }
  return out;
}

export function nowPositions(date, lat, lon, elev = 0) {
  const Ast = A();
  const obs = observer(lat, lon, elev);
  return {
    sun: horizontal(Ast.Body.Sun, date, obs),
    moon: horizontal(Ast.Body.Moon, date, obs),
    gc: gcHorizontal(date, obs),
  };
}
