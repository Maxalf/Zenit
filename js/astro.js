// Zenit — motore astronomico (Sole, Luna, Via Lattea)
// Basato su astronomy-engine (MIT). Tutte le funzioni sono pure: niente DOM.
const A = () => globalThis.Astronomy;

export const KM_PER_AU = 149597870.7;
// Centro galattico (J2000): RA 17h45m40s, Dec -29°00'28"
export const GC = { ra: 17 + 45 / 60 + 40.04 / 3600, dec: -(29 + 0 / 60 + 28.1 / 3600) };

export function observer(lat, lon, elev = 0) {
  return new (A().Observer)(lat, lon, elev);
}

// Fuso orario del luogo (IANA). null = fuso del dispositivo.
let TZ = null;
export function setTimeZone(tz) { TZ = tz || null; }
export function getTimeZone() { return TZ; }

// offset (minuti) del fuso tz all'istante date
export function tzOffsetMin(date, tz) {
  if (!tz) return -date.getTimezoneOffset();
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}
// istante corrispondente all'ora civile (y, m, d, h, min) nel fuso tz
export function zoned(y, m, d, h = 0, min = 0, tz = TZ) {
  if (!tz) return new Date(y, m, d, h, min, 0, 0);
  const guess = Date.UTC(y, m, d, h, min);
  let t = guess - tzOffsetMin(new Date(guess), tz) * 60000;
  t = guess - tzOffsetMin(new Date(t), tz) * 60000; // seconda iterazione per i cambi d'ora
  return new Date(t);
}
// la data (giorno di calendario) è letta dai campi locali dell'oggetto Date
function localMidnight(date) { return zoned(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0); }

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
  const t0 = zoned(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0);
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

// ---------- geodesia ----------
const R_EARTH = 6371008.8;
const rad = (x) => (x * Math.PI) / 180, deg = (x) => (x * 180) / Math.PI;
export function bearing(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
export function distance(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1), p2 = rad(lat2), dp = p2 - p1, dl = rad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(a));
}
export function destination(lat, lon, brg, dist) {
  const d = dist / R_EARTH, b = rad(brg), p1 = rad(lat), l1 = rad(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [deg(p2), ((deg(l2) + 540) % 360) - 180];
}
// Angolo di elevazione apparente del soggetto visto dall'osservatore,
// con curvatura terrestre e rifrazione standard (k = 0,13)
export function elevationAngle(hObs, hTarget, dist) {
  const k = 0.13;
  const drop = (dist * dist * (1 - k)) / (2 * R_EARTH);
  return deg(Math.atan2(hTarget - hObs - drop, dist));
}

// ---------- ricerca allineamenti ----------
// Trova gli istanti in cui il centro di Sole o Luna si trova nella direzione (az, alt apparente)
// del soggetto, entro le tolleranze indicate. Usa SearchAltitude (altezza geometrica):
// l'altezza apparente viene convertita sottraendo la rifrazione.
export function findAlignments({ body = 'Sun', lat, lon, elev = 0, az, alt, from, days = 365, azTol = 1, minIllum = 0, maxIllum = 1 }) {
  const Ast = A();
  const obs = observer(lat, lon, elev);
  const B = Ast.Body[body];
  const refr = Ast.Refraction('normal', alt);
  const geoAlt = alt - refr;
  const out = [];
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let t = zoned(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0);
  const end = new Date(t.getTime() + days * 86400000);
  for (const dir of [+1, -1]) {
    let cur = t;
    while (cur < end) {
      let ev = null;
      try { ev = Ast.SearchAltitude(B, obs, dir, cur, Math.min(3, (end - cur) / 86400000), geoAlt); } catch { ev = null; }
      if (!ev) { cur = new Date(cur.getTime() + 3 * 86400000); continue; }
      const when = ev.date;
      const h = horizontal(B, when, obs);
      const dAz = ((h.az - az + 540) % 360) - 180;
      if (Math.abs(dAz) <= azTol) {
        const illum = body === 'Moon' ? Ast.Illumination(B, when).phase_fraction : 1;
        if (illum >= minIllum && illum <= maxIllum) out.push({ t: when, az: h.az, alt: h.alt, dAz, rising: dir > 0, illum });
      }
      cur = new Date(when.getTime() + 3600000); // riparti un'ora dopo l'evento
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
