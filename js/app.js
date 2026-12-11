// Zenit — interfaccia
import * as AS from './astro.js';
import * as C from './calc.js';
import { t, setLang, getLang, detectLang } from './i18n.js';
import { viewMap, leaveMap, fetchPlaceInfo } from './planner.js';

// ---------- stato ----------
const DEF = { lat: 43.1242, lon: 5.928, elev: 0, place: 'Toulon', lang: null, units: 'metric', sensor: 'ff', cw: 36, ch: 24, tab: 'today', tz: null, magDecl: 0, oH: 1.6, tH: 0, tLat: null, tLon: null, alBody: 'Sun', alDays: 365, alTol: 1, alIll: 0, tapMode: 'obs' };
let S = { ...DEF };
try { Object.assign(S, JSON.parse(localStorage.getItem('zenit') || '{}')); } catch { /* storage non disponibile */ }
const save = () => { try { localStorage.setItem('zenit', JSON.stringify(S)); } catch { /* */ } };
setLang(S.lang || detectLang());
AS.setTimeZone(S.tz);
let curDate = new Date();
let tick = null;

const $ = (s, r = document) => r.querySelector(s);
let view = $('#view');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); }

const loc = () => (getLang() === 'it' ? 'it-IT' : 'en-GB');
const tzo = () => (AS.getTimeZone() ? { timeZone: AS.getTimeZone() } : {});
const fT = (d) => (d ? d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', ...tzo() }) : '—');
const fD = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => d.toLocaleDateString(loc(), { ...o, ...tzo() });
const fDT = (d) => `${fD(d, { weekday: 'short', day: 'numeric', month: 'short' })} ${fT(d)}`;
const fDeg = (x) => (x == null ? '—' : `${x.toFixed(1)}°`);
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const DIRS_IT = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const card = (az) => (az == null ? '' : (getLang() === 'it' ? DIRS_IT : DIRS)[Math.round(az / 22.5) % 16]);
const fAz = (az) => (az == null ? '—' : `${az.toFixed(1)}° ${card(az)}`);
const fDur = (sec) => { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return `${h}${t('h')} ${String(m).padStart(2, '0')}${t('min')}`; };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sensor = () => { const s = C.SENSORS.find((x) => x.id === S.sensor) || C.SENSORS[0]; return s.id === 'custom' ? { ...s, w: +S.cw || 36, h: +S.ch || 24 } : s; };

function compass(az, color) {
  if (az == null) return '';
  return `<svg class="compass" viewBox="-22 -22 44 44"><circle r="20" fill="none" stroke="#26314f" stroke-width="2"/>
  <text y="-12" text-anchor="middle" font-size="7" fill="#8d97b3">N</text>
  <g transform="rotate(${az})"><path d="M0,-17 L5,2 L0,-2 L-5,2 Z" fill="${color}"/></g></svg>`;
}

// ---------- icone e tab ----------
const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  sky: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/><circle cx="16" cy="8" r="1.5"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const TABS = [['today', 'tabToday'], ['map', 'tabMap'], ['sky', 'tabSky'], ['moon', 'tabMoon'], ['calc', 'tabCalc']];
function renderTabs() {
  $('#tabs').innerHTML = TABS.map(([id, k]) => `<button data-tab="${id}" class="${S.tab === id ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICONS[id]}</svg>${t(k)}</button>`).join('');
  $('#sub').textContent = t('appSub');
  $('#gear').classList.toggle('on', S.tab === 'settings');
}
$('#gear').addEventListener('click', () => { S.tab = 'settings'; save(); render(); window.scrollTo(0, 0); });
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; save(); render(); window.scrollTo(0, 0); });

// ---------- blocchi comuni ----------
function locationCard() {
  return `<div class="card"><h2>${t('location')}</h2>
    <div class="row"><div><div class="big" style="font-size:18px">${esc(S.place || '—')}</div><div class="hint">${S.lat.toFixed(4)}°, ${S.lon.toFixed(4)}° · ${Math.round(S.elev)} m</div></div>
    <button class="btn sm ghost" id="gps">${t('useGps')}</button></div>
    <div class="datebar" style="margin-top:10px"><button class="btn sm ghost" id="prev">‹</button><input type="date" id="date" value="${ymd(curDate)}"><button class="btn sm ghost" id="next">›</button><button class="btn sm" id="todayBtn">${t('today')}</button></div>
  </div>`;
}
function bindLocation() {
  $('#gps')?.addEventListener('click', () => gps());
  $('#date')?.addEventListener('change', (e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) { curDate = new Date(y, m - 1, d, 12); render(); } });
  $('#prev')?.addEventListener('click', () => { curDate = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate() - 1, 12); render(); });
  $('#next')?.addEventListener('click', () => { curDate = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate() + 1, 12); render(); });
  $('#todayBtn')?.addEventListener('click', () => { curDate = new Date(); render(); });
}
function gps(cb) {
  if (!navigator.geolocation) return toast(t('gpsError'));
  navigator.geolocation.getCurrentPosition(async (p) => {
    S.lat = p.coords.latitude; S.lon = p.coords.longitude; S.elev = p.coords.altitude || 0; S.place = `GPS ${fT(new Date())}`;
    save(); toast(t('gpsOk'));
    await locationChanged();
    if (typeof cb === 'function') cb(S.lat, S.lon); else render();
if (!S.tz) locationChanged().then(() => { if (S.tz) render(); });
  }, () => toast(t('gpsError')), { enableHighAccuracy: true, timeout: 15000 });
}
// fuso orario e quota del luogo (serve la rete; offline resta il valore precedente)
let locSeq = 0;
async function locationChanged() {
  const my = ++locSeq;
  try {
    const info = await fetchPlaceInfo(S.lat, S.lon);
    if (my !== locSeq) return;
    S.tz = info.tz || null; if (info.elev != null) S.elev = info.elev;
    AS.setTimeZone(S.tz); save();
  } catch { /* offline */ }
}

// ---------- Oggi ----------
function viewToday() {
  const sd = AS.sunDay(curDate, S.lat, S.lon, S.elev);
  const md = AS.moonDay(curDate, S.lat, S.lon, S.elev);
  const mw = AS.milkyWay(curDate, S.lat, S.lon, S.elev);
  const now = AS.nowPositions(new Date(), S.lat, S.lon, S.elev);
  const e = sd.events;
  const band = (c, k, a, b) => `<div class="row"><div class="band k"><i style="background:${c}"></i>${t(k)}</div><div class="v">${fT(a)} – ${fT(b)}</div></div>`;
  const ev = (k, d, extra = '') => `<div class="row"><div class="k">${t(k)}</div><div class="v">${fT(d)}${extra}</div></div>`;
  const posStat = (k, p, col) => `<div class="stat"><div class="l">${t(k)}</div>
    <div class="pos" style="justify-content:center;margin-top:4px">${compass(p.az, col)}<div><div class="n">${p.az.toFixed(0)}°</div><div class="s">${p.alt.toFixed(1)}° ${p.alt < 0 ? '↓' : '↑'}</div></div></div></div>`;
  const mwHtml = mw.windows.length
    ? mw.windows.map((w) => `<div class="row"><div class="k">${t('mwWindow')}</div><div class="v">${fT(w.start)} – ${fT(w.end)}</div></div>
       <div class="row"><div class="k">${t('mwMax')}</div><div class="v">${fDeg(w.maxAlt)} · ${fT(w.maxAt)} · ${fAz(w.maxAz)}</div></div>
       <div class="row"><div class="k">${t('moonUp')}</div><div class="v">${Math.round(w.moonUpMin)} ${t('min')}</div></div>`).join('')
    : `<div class="row"><div class="k">${t('mwNone')}</div></div>`;

  view.innerHTML = locationCard() + `
  <div class="card"><h2>${t('now')} · ${fT(new Date())}</h2>
    <div class="grid3">${posStat('sun', now.sun, 'var(--sun)')}${posStat('moon', now.moon, 'var(--moon)')}${posStat('milkyWay', now.gc, 'var(--mw)')}</div>
    <p class="hint">${t('azimuth')} / ${t('altitude')}</p></div>
  <div class="card"><h2><span class="dot" style="background:var(--sun)"></span>${t('sun')}</h2>
    ${sd.polar ? `<div class="row"><div class="k">${t(sd.polar === 'day' ? 'polarDay' : 'polarNight')}</div></div>` : ''}
    <div class="grid2" style="margin-bottom:8px">
      <div class="stat"><div class="l">${t('sunrise')}</div><div class="n">${fT(e.sunrise)}</div><div class="s">${fAz(sd.sunriseAz)}</div></div>
      <div class="stat"><div class="l">${t('sunset')}</div><div class="n">${fT(e.sunset)}</div><div class="s">${fAz(sd.sunsetAz)}</div></div>
    </div>
    ${ev('astroDawn', e.astroDawn)}${ev('nautDawn', e.nautDawn)}
    ${band('var(--blue)', 'blueMorning', e.civilDawn, e.blueMorningEnd)}
    ${band('var(--gold)', 'goldenMorning', e.blueMorningEnd, e.goldenMorningEnd)}
    ${ev('noon', e.noon, sd.noonAlt != null ? ` · ${fDeg(sd.noonAlt)}` : '')}
    ${band('var(--gold)', 'goldenEvening', e.goldenEveningStart, e.blueEveningStart)}
    ${band('var(--blue)', 'blueEvening', e.blueEveningStart, e.civilDusk)}
    ${ev('nautDusk', e.nautDusk)}${ev('astroDusk', e.astroDusk)}
    ${sd.dayLength ? `<div class="row"><div class="k">${t('dayLength')}</div><div class="v">${fDur(sd.dayLength)}</div></div>` : ''}
  </div>
  <div class="card"><h2><span class="dot" style="background:var(--moon)"></span>${t('moon')}</h2>
    <div class="pos"><canvas id="phase" width="120" height="120" style="width:64px;height:64px"></canvas>
      <div><div class="big" style="font-size:18px">${t(md.phase)}</div><div class="hint">${t('illumination')} ${(md.illum * 100).toFixed(0)}% · ${t('age')} ${md.age?.toFixed(1)} ${t('days')}</div></div></div>
    <div class="row"><div class="k">${t('moonrise')}</div><div class="v">${fT(md.rise)} ${md.riseAz != null ? '· ' + fAz(md.riseAz) : ''}</div></div>
    <div class="row"><div class="k">${t('moonset')}</div><div class="v">${fT(md.set)} ${md.setAz != null ? '· ' + fAz(md.setAz) : ''}</div></div>
    <div class="row"><div class="k">${t('distance')}</div><div class="v">${Math.round(md.distKm).toLocaleString(loc())} km</div></div>
  </div>
  <div class="card"><h2><span class="dot" style="background:var(--mw)"></span>${t('milkyWay')}</h2>
    ${mwHtml}
    <div class="row"><div class="k">${t('darkness')}</div><div class="v">${fDur(mw.darkMinutes * 60)}</div></div>
  </div>
  <p class="hint" style="text-align:center">${tzLine()}</p>`;
  bindLocation();
  drawPhase($('#phase'), md.angle);
}

// disegno della fase lunare (terminatore come ellisse)
function drawPhase(cv, angle) {
  if (!cv) return;
  const g = cv.getContext('2d'), R = cv.width / 2 - 4, cx = cv.width / 2, cy = cv.height / 2;
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#2a3352'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  const a = (angle * Math.PI) / 180;
  const k = Math.cos(a); // 1 = nuova, -1 = piena
  const waxing = angle < 180;
  g.fillStyle = '#e9edf8'; g.beginPath();
  // metà illuminata
  g.arc(cx, cy, R, -Math.PI / 2, Math.PI / 2, !waxing);
  // terminatore
  g.ellipse(cx, cy, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
  g.fill();
}

// ---------- Cielo ----------
let skyCache = null;
function viewSky() {
  const pts = AS.skyTrack(curDate, S.lat, S.lon, S.elev, 5);
  skyCache = pts;
  const now = new Date();
  let idx = pts.findIndex((p) => p.t >= now);
  if (idx < 0) idx = Math.floor(pts.length / 2);
  view.innerHTML = locationCard() + `
  <div class="card"><h2>${t('skyChart')}</h2>
    <canvas id="sky" width="800" height="800"></canvas>
    <input type="range" id="slider" min="0" max="${pts.length - 1}" value="${idx}" style="margin-top:10px">
    <div class="legend"><span><i style="background:var(--sun)"></i>${t('sun')}</span><span><i style="background:var(--moon)"></i>${t('moon')}</span><span><i style="background:var(--mw)"></i>${t('milkyWay')}</span></div>
    <div id="readout" class="res"></div>
    <p class="hint">${t('skyHint')}</p>
  </div>`;
  bindLocation();
  const sl = $('#slider');
  const upd = () => drawSky(+sl.value);
  sl.addEventListener('input', upd); upd();
}
function drawSky(i) {
  const cv = $('#sky'); if (!cv) return;
  const g = cv.getContext('2d'), W = cv.width, cx = W / 2, cy = W / 2, R = W / 2 - 40;
  const P = (az, alt) => { const r = R * (1 - Math.max(alt, -5) / 90); const a = (az * Math.PI) / 180; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
  g.clearRect(0, 0, W, W);
  // sfondo in base all'altezza del sole
  const sa = skyCache[i].sun.alt;
  const bg = sa > 0 ? '#1d3b6b' : sa > -6 ? '#1a2a52' : sa > -12 ? '#131d3c' : sa > -18 ? '#0f1630' : '#090d1c';
  g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2f3b5e'; g.lineWidth = 1.5;
  for (const alt of [0, 30, 60]) { g.beginPath(); g.arc(cx, cy, R * (1 - alt / 90), 0, Math.PI * 2); g.stroke(); }
  for (let az = 0; az < 360; az += 45) { const [x, y] = P(az, 0); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
  g.fillStyle = '#8d97b3'; g.font = '600 26px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lbl = getLang() === 'it' ? ['N', 'E', 'S', 'O'] : ['N', 'E', 'S', 'W'];
  [0, 90, 180, 270].forEach((az, k) => { const r = R + 22, a = (az * Math.PI) / 180; g.fillText(lbl[k], cx + r * Math.sin(a), cy - r * Math.cos(a)); });
  g.font = '18px system-ui'; g.fillText('30°', cx + 8, cy - R * (2 / 3) + 14); g.fillText('60°', cx + 8, cy - R / 3 + 14);
  // percorsi
  const path = (key, col) => {
    g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); let pen = false;
    for (const p of skyCache) { const o = p[key]; if (o.alt < 0) { pen = false; continue; } const [x, y] = P(o.az, o.alt); if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y); }
    g.stroke();
  };
  g.setLineDash([]); path('sun', '#ffb347'); path('moon', '#d9dff0');
  g.setLineDash([10, 8]); path('gc', '#c58bff'); g.setLineDash([]);
  // marcatori orari sul percorso del sole
  g.fillStyle = '#ffb347'; g.font = '16px system-ui';
  skyCache.forEach((p) => { if (p.t.getMinutes() === 0 && p.sun.alt > 0) { const [x, y] = P(p.sun.az, p.sun.alt); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.fillText(p.t.getHours(), x, y - 14); } });
  // posizione attuale
  const cur = skyCache[i];
  const dot = (o, col, r) => { if (o.alt < 0) return; const [x, y] = P(o.az, o.alt); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#0b1020'; g.lineWidth = 3; g.stroke(); };
  dot(cur.gc, '#c58bff', 12); dot(cur.moon, '#e9edf8', 16); dot(cur.sun, '#ffb347', 18);
  const line = (k, o, col) => `<div class="row"><div class="band k"><i style="background:${col}"></i>${t(k)}</div><div class="v">${fAz(o.az)} · ${o.alt < 0 ? `<span style="color:var(--mute)">${fDeg(o.alt)}</span>` : fDeg(o.alt)}</div></div>`;
  $('#readout').innerHTML = `<div class="row"><div class="k">${t('time')}</div><div class="v big" style="font-size:18px">${fDT(cur.t)}</div></div>
    ${line('sun', cur.sun, 'var(--sun)')}${line('moon', cur.moon, 'var(--moon)')}${line('milkyWay', cur.gc, 'var(--mw)')}`;
}

// ---------- Luna ----------
function viewMoon() {
  const md = AS.moonDay(curDate, S.lat, S.lon, S.elev);
  const cal = AS.moonCalendar(new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate()), 12);
  const qName = ['new', 'firstQuarter', 'full', 'lastQuarter'];
  const rows = cal.map((q) => `<tr><td>${t(qName[q.quarter])} ${q.supermoon ? `<span class="badge sup">${t('supermoon')}</span>` : q.micromoon ? `<span class="badge mic">${t('micromoon')}</span>` : ''}</td>
    <td>${fD(q.date, { day: 'numeric', month: 'short', year: '2-digit' })}</td><td>${fT(q.date)}</td><td>${Math.round(q.distKm / 1000)}k</td></tr>`).join('');
  view.innerHTML = locationCard() + `
  <div class="card" style="text-align:center"><canvas id="phase" width="320" height="320" style="width:160px;height:160px;margin:0 auto"></canvas>
    <div class="big" style="margin-top:8px">${t(md.phase)}</div><div class="hint">${t('illumination')} ${(md.illum * 100).toFixed(1)}% · ${t('age')} ${md.age?.toFixed(1)} ${t('days')} · ${Math.round(md.distKm).toLocaleString(loc())} km</div></div>
  <div class="card"><h2>${t('moonCalendar')}</h2><table><tr><th></th><th>${t('date')}</th><th>${t('time')}</th><th>km</th></tr>${rows}</table></div>
  <div class="card"><h2><span class="dot" style="background:var(--mw)"></span>${t('mwSeason')}</h2>
    <p class="hint" style="margin-top:0">${t('mwSeasonHint')}</p>
    <button class="btn" id="mwBtn">${t('compute')}</button><div id="mwRes"></div></div>`;
  bindLocation();
  drawPhase($('#phase'), md.angle);
  $('#mwBtn').addEventListener('click', () => {
    $('#mwRes').innerHTML = '<p class="hint">…</p>';
    setTimeout(() => {
      const list = AS.milkyWaySeason(new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate()), S.lat, S.lon, 365, 2);
      // punteggio: durata pesata per buio lunare
      list.forEach((x) => { x.score = x.minutes * (1 - x.illum * Math.min(1, x.moonUpMin / Math.max(1, x.minutes))) * Math.min(1, x.maxAlt / 20 + 0.3); });
      const top = list.sort((a, b) => b.score - a.score).slice(0, 15).sort((a, b) => a.start - b.start);
      $('#mwRes').innerHTML = top.length ? `<table style="margin-top:10px"><tr><th>${t('date')}</th><th>${t('time')}</th><th>${t('mwMax')}</th><th>☾</th></tr>${top.map((x) => `<tr><td>${fD(x.start, { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${fT(x.start)}–${fT(x.end)}</td><td>${fDeg(x.maxAlt)}</td><td>${Math.round(x.illum * 100)}%</td></tr>`).join('')}</table>` : `<p class="hint">${t('mwNone')}</p>`;
    }, 30);
  });
}

// ---------- Calcolatori ----------
function num(id, def) { const v = parseFloat($('#' + id)?.value); return isFinite(v) ? v : def; }
const opt = (arr, sel, fmt = (x) => x) => arr.map((x) => `<option value="${x}" ${+x === +sel ? 'selected' : ''}>${fmt(x)}</option>`).join('');
const sensorSel = (id) => `<select id="${id}">${C.SENSORS.map((s) => `<option value="${s.id}" ${s.id === S.sensor ? 'selected' : ''}>${s.name}</option>`).join('')}</select>`;
const sensorOf = (id) => { const v = $('#' + id)?.value || S.sensor; const s = C.SENSORS.find((x) => x.id === v); return s.id === 'custom' ? { ...s, w: +S.cw || 36, h: +S.ch || 24 } : s; };
const R = (k, v) => `<div class="row"><div class="k">${k}</div><div class="v">${v}</div></div>`;
const shutLbl = (x) => C.fmtShutter(+x);

function viewCalc() {
  const u = S.units;
  view.innerHTML = `
  <details class="calc" open><summary>${t('calcExposure')}</summary><div class="body">
    <label>${t('base')}</label><div class="grid3">
      <select id="e_n">${opt(C.APERTURES, 8, (x) => 'f/' + x)}</select><select id="e_t">${opt(C.SHUTTERS, 1 / 125, shutLbl)}</select><select id="e_i">${opt(C.ISOS, 100)}</select></div>
    <label>${t('target')}</label><div class="grid3">
      <select id="e_n2">${opt(C.APERTURES, 11, (x) => 'f/' + x)}</select><select id="e_i2">${opt(C.ISOS, 100)}</select>
      <select id="e_nd">${opt([0, 1, 2, 3, 4, 5, 6, 8, 10, 13, 15, 16, 20], 10, (x) => (x ? `ND ${x} stop` : 'No ND'))}</select></div>
    <div class="res" id="e_r"></div></div></details>

  <details class="calc"><summary>${t('calcDof')}</summary><div class="body">
    <label>${t('sensor')}</label>${sensorSel('d_s')}
    <div class="grid3"><div><label>${t('focal')}</label><input id="d_f" type="number" value="35" inputmode="decimal"></div>
      <div><label>${t('aperture')}</label><select id="d_n">${opt(C.APERTURES, 8)}</select></div>
      <div><label>${t('focusDist')} (${u === 'imperial' ? 'ft' : 'm'})</label><input id="d_d" type="number" value="${u === 'imperial' ? 10 : 3}" step="0.1" inputmode="decimal"></div></div>
    <div class="res" id="d_r"></div></div></details>

  <details class="calc"><summary>${t('calcHyper')}</summary><div class="body">
    <label>${t('sensor')}</label>${sensorSel('h_s')}
    <label>${t('focal')}</label><input id="h_f" type="number" value="24" inputmode="decimal">
    <div class="res" id="h_r"></div></div></details>

  <details class="calc"><summary>${t('calcFov')}</summary><div class="body">
    <label>${t('sensor')}</label>${sensorSel('f_s')}
    <div class="grid2"><div><label>${t('focal')}</label><input id="f_f" type="number" value="24" inputmode="decimal"></div>
      <div><label>${t('subjectDist')} (${u === 'imperial' ? 'ft' : 'm'})</label><input id="f_d" type="number" value="${u === 'imperial' ? 30 : 10}" inputmode="decimal"></div></div>
    <div class="res" id="f_r"></div></div></details>

  <details class="calc"><summary>${t('calcTimelapse')}</summary><div class="body">
    <div class="grid2"><div><label>${t('interval')}</label><input id="t_i" type="number" value="5" step="0.5"></div>
      <div><label>${t('fps')}</label><select id="t_fps">${opt([24, 25, 30, 50, 60], 25)}</select></div>
      <div><label>${t('clipLen')}</label><input id="t_c" type="number" value="10"></div>
      <div><label>${t('mbShot')}</label><input id="t_mb" type="number" value="25"></div></div>
    <div class="res" id="t_r"></div></div></details>

  <details class="calc"><summary>${t('calcSpot')}</summary><div class="body">
    <label>${t('sensor')}</label>${sensorSel('s_s')}
    <div class="grid2"><div><label>${t('focal')}</label><input id="s_f" type="number" value="14"></div>
      <div><label>${t('aperture')}</label><select id="s_n">${opt(C.APERTURES, 2.8)}</select></div>
      <div><label>${t('mp')}</label><input id="s_mp" type="number" value="24"></div>
      <div><label>${t('dec')}</label><input id="s_dec" type="number" value="0"></div></div>
    <p class="hint">${t('decHint')}</p>
    <div class="res" id="s_r"></div></div></details>

  <details class="calc"><summary>${t('calcTrails')}</summary><div class="body">
    <div class="grid3"><div><label>${t('totalTime')}</label><input id="r_t" type="number" value="60"></div>
      <div><label>${t('exposure')}</label><input id="r_e" type="number" value="30"></div>
      <div><label>${t('gap')}</label><input id="r_g" type="number" value="1"></div></div>
    <div class="res" id="r_r"></div></div></details>`;
  view.addEventListener('input', calcAll);
  view.addEventListener('change', calcAll);
  calcAll();
}
function calcAll() {
  if (S.tab !== 'calc') return;
  const u = S.units, toMm = (v) => (u === 'imperial' ? v * 304.8 : v * 1000);
  // esposizione
  const N = num('e_n', 8), tt = num('e_t', 1 / 125), iso = num('e_i', 100), N2 = num('e_n2', 11), iso2 = num('e_i2', 100), nd = num('e_nd', 0);
  const t2 = C.equivalentTime({ N, t: tt, iso }, { N2, iso2, nd });
  $('#e_r').innerHTML = R(t('result'), `<span class="big">${C.fmtShutter(t2)}</span>`) + R(t('ev'), C.ev100(N, tt, iso).toFixed(1));
  // PdC
  let s = sensorOf('d_s'); const f = num('d_f', 35), dn = num('d_n', 8), c = C.coc(s);
  const r = C.dof(f, dn, toMm(num('d_d', 3)), c);
  $('#d_r').innerHTML = R(t('near'), C.fmtDist(r.near, u)) + R(t('far'), C.fmtDist(r.far, u)) + R(t('total'), C.fmtDist(r.total, u)) + R(t('hyper'), C.fmtDist(r.H, u)) + R(t('coc'), c.toFixed(3) + ' mm');
  // iperfocale
  s = sensorOf('h_s'); const hf = num('h_f', 24), hc = C.coc(s);
  $('#h_r').innerHTML = `<table><tr><th>f/</th><th>${t('hyper')}</th><th>${t('hyperNear')}</th></tr>${C.APERTURES.filter((x) => x >= 1.4).map((n) => { const H = C.hyperfocal(hf, n, hc); return `<tr><td>${n}</td><td>${C.fmtDist(H, u)}</td><td>${C.fmtDist(H / 2, u)}</td></tr>`; }).join('')}</table>`;
  // FoV
  s = sensorOf('f_s'); const ff = num('f_f', 24), fv = C.fov(ff, s), fr = C.frameAt(ff, s, toMm(num('f_d', 10)));
  $('#f_r').innerHTML = R(t('fovH'), fDeg(fv.h)) + R(t('fovV'), fDeg(fv.v)) + R(t('fovD'), fDeg(fv.d)) + R(`${t('frameAt')} ${num('f_d', 10)} ${u === 'imperial' ? 'ft' : 'm'}`, `${C.fmtDist(fr.w, u)} × ${C.fmtDist(fr.h, u)}`);
  // timelapse
  const tl = C.timelapse({ interval: num('t_i', 5), clipSec: num('t_c', 10), fps: num('t_fps', 25), mbPerShot: num('t_mb', 25) });
  $('#t_r').innerHTML = R(t('shots'), tl.shots) + R(t('eventDur'), C.fmtShutter(tl.eventSec)) + R(t('storage'), tl.storageMB >= 1024 ? (tl.storageMB / 1024).toFixed(1) + ' GB' : tl.storageMB + ' MB');
  // stelle puntiformi
  s = sensorOf('s_s');
  const sp = C.spotStars({ f: num('s_f', 14), N: num('s_n', 2.8), s, megapixels: num('s_mp', 24), decDeg: num('s_dec', 0) });
  $('#s_r').innerHTML = R(t('npf'), `<span class="big">${C.fmtShutter(sp.npf)}</span>`) + R(t('npfSimple'), C.fmtShutter(sp.npfSimple)) + R(t('r500'), C.fmtShutter(sp.r500)) + R(t('r300'), C.fmtShutter(sp.r300)) + R(t('pitch'), sp.pitch.toFixed(2) + ' µm');
  // scie
  const st = C.starTrails({ totalSec: num('r_t', 60) * 60, exposure: num('r_e', 30), gap: num('r_g', 1) });
  $('#r_r').innerHTML = R(t('rotation'), fDeg(st.deg)) + R(t('shots'), st.shots) + R(`${t('arcFor')} 90°`, C.fmtShutter(C.timeForArc(90))) + R(`${t('arcFor')} 180°`, C.fmtShutter(C.timeForArc(180)));
}

// ---------- Impostazioni ----------
function tzLine() { return `${t('tzOf')}: ${AS.getTimeZone() || Intl.DateTimeFormat().resolvedOptions().timeZone}`; }

function viewSettings() {
  view.innerHTML = `
  <div class="card"><h2>${t('location')}</h2>
    <label>${t('place')}</label><input id="p_n" value="${esc(S.place)}">
    <div class="grid3"><div><label>${t('lat')}</label><input id="p_lat" type="number" step="0.0001" value="${S.lat}"></div>
      <div><label>${t('lon')}</label><input id="p_lon" type="number" step="0.0001" value="${S.lon}"></div>
      <div><label>${t('elev')}</label><input id="p_e" type="number" value="${Math.round(S.elev)}"></div></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" id="p_save">${t('save')}</button><button class="btn ghost" id="gps">${t('useGps')}</button></div></div>
  <div class="card"><h2>${t('compass')}</h2><label>${t('magDecl')}</label><input id="p_md" type="number" step="0.1" value="${S.magDecl || 0}"><p class="hint">${t('magDeclHint')}</p></div>
  <div class="card"><h2>${t('language')}</h2><div class="seg" id="langSeg"><button data-v="it" class="${getLang() === 'it' ? 'on' : ''}">Italiano</button><button data-v="en" class="${getLang() === 'en' ? 'on' : ''}">English</button></div></div>
  <div class="card"><h2>${t('units')}</h2><div class="seg" id="unitSeg"><button data-v="metric" class="${S.units === 'metric' ? 'on' : ''}">${t('metric')}</button><button data-v="imperial" class="${S.units === 'imperial' ? 'on' : ''}">${t('imperial')}</button></div></div>
  <div class="card"><h2>${t('defaultSensor')}</h2>${sensorSel('def_s')}
    <div class="grid2" id="customDims" ${S.sensor === 'custom' ? '' : 'hidden'}><div><label>W (mm)</label><input id="cw" type="number" step="0.1" value="${S.cw}"></div><div><label>H (mm)</label><input id="ch" type="number" step="0.1" value="${S.ch}"></div></div></div>
  <p class="hint" style="text-align:center">${tzLine()}<br>${t('about')}</p>`;
  $('#gps').addEventListener('click', () => gps());
  $('#p_save').addEventListener('click', () => {
    const lat = parseFloat($('#p_lat').value), lon = parseFloat($('#p_lon').value);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return toast('Lat/Lon?');
    const moved = lat !== S.lat || lon !== S.lon;
    S.lat = lat; S.lon = lon; S.elev = parseFloat($('#p_e').value) || 0; S.place = $('#p_n').value.trim(); S.magDecl = parseFloat($('#p_md').value) || 0; save(); toast('✓');
    if (moved) locationChanged().then(render);
  });
  $('#langSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.lang = b.dataset.v; setLang(S.lang); save(); render(); });
  $('#unitSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.units = b.dataset.v; save(); render(); });
  $('#def_s').addEventListener('change', (e) => { S.sensor = e.target.value; save(); $('#customDims').hidden = S.sensor !== 'custom'; });
  ['cw', 'ch'].forEach((k) => $('#' + k).addEventListener('change', (e) => { S[k] = parseFloat(e.target.value) || S[k]; save(); }));
}

// ---------- render ----------
const ctx = {
  S, save, t, esc, fT, fD, fDT, fAz, fDeg, fDur, card, ymd, toast, gps, locationChanged,
  view: () => view, getDate: () => curDate, setDate: (d) => { curDate = d; }, lang: () => getLang(),
};
function render() {
  clearInterval(tick);
  leaveMap();
  // nuovo nodo per eliminare i listener del tab precedente
  const fresh = view.cloneNode(false); view.replaceWith(fresh); view = fresh;
  renderTabs();
  ({ today: viewToday, map: () => viewMap(ctx), sky: viewSky, moon: viewMoon, calc: viewCalc, settings: viewSettings }[S.tab] || viewToday)();
  if (S.tab === 'today') tick = setInterval(() => { if (S.tab === 'today' && document.visibilityState === 'visible' && !document.activeElement?.matches('input,select')) render(); }, 60000);
}

// PWA: installazione e service worker
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; const b = $('#installBtn'); b.textContent = t('install'); b.hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

render();
if (!S.tz) locationChanged().then(() => { if (S.tz) render(); });
