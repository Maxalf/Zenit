// Zenit — planner su mappa (Leaflet + OpenStreetMap)
import * as AS from './astro.js';

let map = null, layers = null, obsMk = null, tgtMk = null, headingLine = null;
let heading = null, compassOn = false, rafPending = false;
let ctx = null;

const L = () => globalThis.L;
const pinIcon = (color, ring) => L().divIcon({
  className: '', iconSize: [30, 42], iconAnchor: [15, 40],
  html: `<svg width="30" height="42" viewBox="0 0 30 42"><path d="M15 41C15 41 2 24.5 2 15a13 13 0 0 1 26 0c0 9.5-13 26-13 26z" fill="${color}" stroke="#0b1020" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="${ring}"/></svg>`,
});

// ---------- servizi di rete (solo con connessione) ----------
export async function fetchPlaceInfo(lat, lon) {
  // Open-Meteo: fuso orario IANA e quota del terreno (DEM 90 m) in una sola chiamata
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(5)}&longitude=${lon.toFixed(5)}&timezone=auto&forecast_days=1&current=temperature_2m`;
  const r = await fetch(u); if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  return { tz: j.timezone, elev: j.elevation };
}
async function fetchElevation(lat, lon) {
  const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lon.toFixed(5)}`);
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json(); return j.elevation?.[0];
}
async function geocode(q, lang) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${lang}&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}

// ---------- vista ----------
export function viewMap(c) {
  ctx = c;
  const { S, t, esc } = c;
  if (map) { map.remove(); map = null; }
  const v = c.view();
  v.innerHTML = `
  <style>
    #map{height:52vh;min-height:300px;border-radius:var(--r);border:1px solid var(--line);background:#0f1630;z-index:1}
    .mapwrap{position:relative;margin-bottom:12px}
    .mapsearch{position:absolute;top:10px;left:10px;right:10px;z-index:500;display:flex;gap:6px}
    .mapsearch input{background:rgba(18,26,48,.94);box-shadow:0 2px 10px rgba(0,0,0,.4)}
    .results{position:absolute;top:56px;left:10px;right:10px;z-index:501;background:var(--card);border:1px solid var(--line);border-radius:10px;max-height:40vh;overflow:auto}
    .results button{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);color:var(--text);padding:10px;font:inherit;cursor:pointer}
    .mapbtns{position:absolute;right:10px;bottom:24px;z-index:500;display:flex;flex-direction:column;gap:8px}
    .mbtn{width:44px;height:44px;border-radius:12px;border:1px solid var(--line);background:rgba(18,26,48,.94);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer}
    .mbtn.on{color:#1a1300;background:var(--gold)}
    .mbtn svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8}
    .leaflet-container{font:inherit}
    .leaflet-control-attribution{background:rgba(11,16,32,.75)!important;color:#8d97b3!important}
    .leaflet-control-attribution a{color:#c9d2ea!important}
    .timebar{display:flex;align-items:center;gap:10px}
    .timebar .big{min-width:64px;text-align:right;font-variant-numeric:tabular-nums}
    .lg i{width:16px;height:4px}
    tr.pick{cursor:pointer} tr.pick:hover td{background:var(--bg2)}
  </style>
  <div class="mapwrap">
    <div id="map"></div>
    <form class="mapsearch" id="msForm"><input id="msQ" placeholder="${t('searchPlace')}" autocomplete="off"><button class="btn sm" type="submit">${t('search')}</button></form>
    <div class="results" id="msRes" hidden></div>
    <div class="mapbtns">
      <button class="mbtn" id="mGps" title="GPS"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/></svg></button>
      <button class="mbtn ${compassOn ? 'on' : ''}" id="mCompass" title="${t('compass')}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg></button>
    </div>
  </div>
  <div class="card">
    <div class="seg" id="tapSeg"><button data-v="obs" class="${S.tapMode !== 'tgt' ? 'on' : ''}">${t('tapObserver')}</button><button data-v="tgt" class="${S.tapMode === 'tgt' ? 'on' : ''}">${t('tapTarget')}</button></div>
    <div class="datebar" style="margin-top:10px"><button class="btn sm ghost" id="prev">‹</button><input type="date" id="date" value="${c.ymd(c.getDate())}"><button class="btn sm ghost" id="next">›</button><button class="btn sm" id="nowBtn">${t('now')}</button></div>
    <div class="timebar" style="margin-top:10px"><input type="range" id="tSl" min="0" max="1439" step="1"><div class="big" id="tLbl">--:--</div></div>
    <div class="legend lg">
      <span><i style="background:#ffd9a0"></i>${t('sunrise')}</span><span><i style="background:#ff8a3d"></i>${t('sunset')}</span><span><i style="background:var(--sun);height:6px"></i>${t('sun')}</span>
      <span><i style="background:#9fb6ff"></i>${t('moonriseL')}</span><span><i style="background:#5d6b94"></i>${t('moonsetL')}</span><span><i style="background:var(--moon);height:6px"></i>${t('moon')}</span>
      <span><i style="background:var(--mw)"></i>${t('milkyWay')}</span><span><i style="background:var(--ok)"></i>${t('compass')}</span>
    </div>
    <p class="hint" id="tzNote"></p>
  </div>
  <div class="card"><h2>${t('atTime')}</h2><div id="mInfo"></div></div>
  <div class="card"><h2><span class="dot" style="background:var(--warn)"></span>${t('target')}</h2><div id="tInfo"></div></div>
  <div class="card"><h2>${t('alignFinder')}</h2>
    <div class="seg" id="alBody"><button data-v="Sun" class="${S.alBody !== 'Moon' ? 'on' : ''}">${t('sun')}</button><button data-v="Moon" class="${S.alBody === 'Moon' ? 'on' : ''}">${t('moon')}</button></div>
    <div class="grid2">
      <div><label>${t('period')}</label><select id="alDays">${[[30, '1'], [91, '3'], [182, '6'], [365, '12'], [730, '24']].map(([d, m]) => `<option value="${d}" ${+S.alDays === d ? 'selected' : ''}>${m} ${t('months')}</option>`).join('')}</select></div>
      <div><label>${t('azTol')}</label><select id="alTol">${[0.25, 0.5, 1, 2, 3].map((x) => `<option ${+S.alTol === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    </div>
    <div id="alMoonOpts" ${S.alBody === 'Moon' ? '' : 'hidden'}><label>${t('minIllum')}: <b id="alIllV">${Math.round((S.alIll ?? 0) * 100)}%</b></label><input type="range" id="alIll" min="0" max="1" step="0.05" value="${S.alIll ?? 0}"></div>
    <p class="hint">${t('alignHint')}</p>
    <button class="btn" id="alGo" style="margin-top:6px">${t('compute')}</button>
    <div id="alRes"></div>
  </div>`;

  initMap();
  bind();
  const d = c.getDate();
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  const sl = document.getElementById('tSl');
  sl.value = S.mapMin != null && !sameDay ? S.mapMin : minutesInZone(today);
  update();
}

function minutesInZone(date) {
  const tz = AS.getTimeZone();
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const g = (k) => +p.find((x) => x.type === k).value;
  return g('hour') * 60 + g('minute');
}
function selectedTime() {
  const d = ctx.getDate();
  const min = +document.getElementById('tSl').value;
  return AS.zoned(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(min / 60), min % 60);
}

function initMap() {
  const { S } = ctx;
  if (!L()) { document.getElementById('map').innerHTML = '<p class="hint" style="padding:20px">Leaflet?</p>'; return; }
  map = L().map('map', { zoomControl: false, attributionControl: true }).setView([S.lat, S.lon], S.mapZoom || 13);
  L().tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  layers = L().layerGroup().addTo(map);
  obsMk = L().marker([S.lat, S.lon], { draggable: true, icon: pinIcon('#ffcf6e', '#0b1020'), zIndexOffset: 1000 }).addTo(map);
  obsMk.on('dragend', () => { const p = obsMk.getLatLng(); setObserver(p.lat, p.lng); });
  if (S.tLat != null) placeTarget(S.tLat, S.tLon);
  map.on('click', (e) => {
    if (S.tapMode === 'tgt') { S.tLat = e.latlng.lat; S.tLon = e.latlng.lng; S.tGround = null; ctx.save(); placeTarget(S.tLat, S.tLon); refreshTargetElev(); update(); }
    else { obsMk.setLatLng(e.latlng); setObserver(e.latlng.lat, e.latlng.lng); }
  });
  map.on('zoomend moveend', () => { S.mapZoom = map.getZoom(); ctx.save(); drawLines(); });
}

function placeTarget(lat, lon) {
  if (!tgtMk) {
    tgtMk = L().marker([lat, lon], { draggable: true, icon: pinIcon('#ff7a7a', '#0b1020') }).addTo(map);
    tgtMk.on('dragend', () => { const p = tgtMk.getLatLng(); ctx.S.tLat = p.lat; ctx.S.tLon = p.lng; ctx.S.tGround = null; ctx.save(); refreshTargetElev(); update(); });
  } else tgtMk.setLatLng([lat, lon]);
}

function setObserver(lat, lon) {
  const { S } = ctx;
  S.lat = lat; S.lon = lon; S.place = `${lat.toFixed(4)}, ${lon.toFixed(4)}`; ctx.save();
  update();
  ctx.locationChanged().then(update);
}

async function refreshTargetElev() {
  const { S } = ctx;
  if (S.tLat == null) return;
  try { S.tGround = await fetchElevation(S.tLat, S.tLon); ctx.save(); update(); } catch { /* offline: quota manuale */ }
}

function lineLen() {
  if (!map) return 5000;
  const b = map.getBounds();
  return 0.42 * map.distance(b.getSouthWest(), b.getNorthEast());
}
function ray(az, color, weight, dash) {
  const { S } = ctx;
  const end = AS.destination(S.lat, S.lon, az, lineLen());
  // segmentato per seguire la geodetica sulle distanze lunghe
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(AS.destination(S.lat, S.lon, az, (lineLen() * i) / 12));
  L().polyline(pts.length ? pts : [[S.lat, S.lon], end], { color, weight, dashArray: dash, opacity: 0.95, interactive: false }).addTo(layers);
}

let cache = null;
function drawLines() {
  if (!map || !layers || !cache) return;
  const { S } = ctx;
  layers.clearLayers();
  const c = cache;
  if (c.sunriseAz != null) ray(c.sunriseAz, '#ffd9a0', 3);
  if (c.sunsetAz != null) ray(c.sunsetAz, '#ff8a3d', 3);
  if (c.moonriseAz != null) ray(c.moonriseAz, '#9fb6ff', 3);
  if (c.moonsetAz != null) ray(c.moonsetAz, '#5d6b94', 3);
  if (c.pos.gc.alt > 0) ray(c.pos.gc.az, '#c58bff', 3, '8 8');
  ray(c.pos.moon.az, '#d9dff0', c.pos.moon.alt > 0 ? 6 : 2, c.pos.moon.alt > 0 ? null : '4 8');
  ray(c.pos.sun.az, '#ffb347', c.pos.sun.alt > 0 ? 7 : 2, c.pos.sun.alt > 0 ? null : '4 8');
  if (S.tLat != null) L().polyline([[S.lat, S.lon], [S.tLat, S.tLon]], { color: '#ff7a7a', weight: 3, dashArray: '2 8', interactive: false }).addTo(layers);
  drawHeading();
}
function drawHeading() {
  if (!map) return;
  if (headingLine) { headingLine.remove(); headingLine = null; }
  if (!compassOn || heading == null) return;
  const { S } = ctx;
  const h = (heading + (+S.magDecl || 0) + 360) % 360;
  const pts = []; for (let i = 0; i <= 8; i++) pts.push(AS.destination(S.lat, S.lon, h, (lineLen() * 1.1 * i) / 8));
  headingLine = L().polyline(pts, { color: '#5fd39a', weight: 5, interactive: false }).addTo(map);
}

function update() {
  if (!ctx) return;
  const { S, t, fT, fAz, fDeg } = ctx;
  if (obsMk) obsMk.setLatLng([S.lat, S.lon]);
  const when = selectedTime();
  document.getElementById('tLbl').textContent = fT(when);
  S.mapMin = +document.getElementById('tSl').value;
  const day = ctx.getDate();
  const sd = AS.sunDay(day, S.lat, S.lon, S.elev);
  const md = AS.moonDay(day, S.lat, S.lon, S.elev);
  const pos = AS.nowPositions(when, S.lat, S.lon, S.elev);
  const illum = globalThis.Astronomy.Illumination(globalThis.Astronomy.Body.Moon, when).phase_fraction;
  cache = { sunriseAz: sd.sunriseAz, sunsetAz: sd.sunsetAz, moonriseAz: md.riseAz, moonsetAz: md.setAz, pos };
  drawLines();
  const tz = AS.getTimeZone();
  document.getElementById('tzNote').textContent = `${t('tzOf')}: ${tz || Intl.DateTimeFormat().resolvedOptions().timeZone} · ${S.lat.toFixed(4)}, ${S.lon.toFixed(4)} · ${Math.round(S.elev)} m`;
  const R = (k, v, col) => `<div class="row"><div class="band k">${col ? `<i style="background:${col}"></i>` : ''}${k}</div><div class="v">${v}</div></div>`;
  const P = (o) => `${fAz(o.az)} · ${o.alt < 0 ? `<span style="color:var(--mute)">${fDeg(o.alt)}</span>` : fDeg(o.alt)}`;
  let hd = '';
  if (compassOn) {
    const h = heading == null ? null : (heading + (+S.magDecl || 0) + 360) % 360;
    const diff = (az) => (h == null ? '' : ` · Δ ${(((az - h + 540) % 360) - 180).toFixed(0)}°`);
    hd = R(t('compass'), h == null ? t('waitingSensor') : `${h.toFixed(0)}° ${ctx.card(h)}`, 'var(--ok)') + (h == null ? '' : R(`Δ ${t('sun')} / ${t('moon')}`, `${diff(pos.sun.az).slice(3)} / ${diff(pos.moon.az).slice(3)}`));
  }
  document.getElementById('mInfo').innerHTML = hd +
    R(t('sun'), P(pos.sun), 'var(--sun)') +
    R(t('moon'), `${P(pos.moon)} · ${Math.round(illum * 100)}%`, 'var(--moon)') +
    R(t('milkyWay'), P(pos.gc), 'var(--mw)') +
    R(t('sunrise'), `${fT(sd.events.sunrise)} · ${fAz(sd.sunriseAz)}`, '#ffd9a0') +
    R(t('sunset'), `${fT(sd.events.sunset)} · ${fAz(sd.sunsetAz)}`, '#ff8a3d') +
    R(t('moonriseL'), `${fT(md.rise)} · ${fAz(md.riseAz)}`, '#9fb6ff') +
    R(t('moonsetL'), `${fT(md.set)} · ${fAz(md.setAz)}`, '#5d6b94');
  targetInfo();
}

function targetGeometry() {
  const { S } = ctx;
  if (S.tLat == null) return null;
  const dist = AS.distance(S.lat, S.lon, S.tLat, S.tLon);
  const brg = AS.bearing(S.lat, S.lon, S.tLat, S.tLon);
  const hObs = (+S.elev || 0) + (+S.oH || 1.6);
  const hT = (+S.tGround || 0) + (+S.tH || 0);
  const alt = AS.elevationAngle(hObs, hT, dist);
  return { dist, brg, alt, hObs, hT };
}
function targetInfo() {
  const { S, t, fAz, fDeg } = ctx;
  const el = document.getElementById('tInfo');
  const g = targetGeometry();
  if (!g) { el.innerHTML = `<p class="hint" style="margin:0">${t('targetHint')}</p>`; return; }
  const R = (k, v) => `<div class="row"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const dist = g.dist < 1000 ? `${g.dist.toFixed(0)} m` : `${(g.dist / 1000).toFixed(2)} km`;
  el.innerHTML = R(t('distance'), dist) + R(t('direction'), fAz(g.brg)) + R(t('elevAngle'), fDeg(g.alt)) +
    `<div class="grid3"><div><label>${t('obsHeight')}</label><input id="oH" type="number" step="0.1" value="${S.oH ?? 1.6}"></div>
     <div><label>${t('groundElev')}</label><input id="tG" type="number" step="1" value="${S.tGround != null ? Math.round(S.tGround) : ''}" placeholder="?"></div>
     <div><label>${t('targetHeight')}</label><input id="tH" type="number" step="1" value="${S.tH ?? 0}"></div></div>
     <p class="hint">${t('obsElevNote')} ${Math.round(S.elev)} m. ${t('targetHeightHint')}</p>
     <button class="btn sm ghost" id="tDel" style="margin-top:6px">${t('removeTarget')}</button>`;
  const on = (id, k) => document.getElementById(id).addEventListener('change', (e) => { S[k] = parseFloat(e.target.value) || 0; ctx.save(); targetInfo(); });
  on('oH', 'oH'); on('tG', 'tGround'); on('tH', 'tH');
  document.getElementById('tDel').addEventListener('click', () => { S.tLat = S.tLon = null; ctx.save(); if (tgtMk) { tgtMk.remove(); tgtMk = null; } update(); });
}

function bind() {
  const { S, t } = ctx;
  const $ = (id) => document.getElementById(id);
  $('tSl').addEventListener('input', () => { S.mapMin = +$('tSl').value; update(); });
  $('date').addEventListener('change', (e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) { ctx.setDate(new Date(y, m - 1, d, 12)); update(); } });
  $('prev').addEventListener('click', () => { const d = ctx.getDate(); ctx.setDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12)); $('date').value = ctx.ymd(ctx.getDate()); update(); });
  $('next').addEventListener('click', () => { const d = ctx.getDate(); ctx.setDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12)); $('date').value = ctx.ymd(ctx.getDate()); update(); });
  $('nowBtn').addEventListener('click', () => { ctx.setDate(new Date()); $('date').value = ctx.ymd(ctx.getDate()); $('tSl').value = minutesInZone(new Date()); update(); });
  $('tapSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.tapMode = b.dataset.v; ctx.save(); [...$('tapSeg').children].forEach((x) => x.classList.toggle('on', x === b)); });
  $('mGps').addEventListener('click', () => ctx.gps((lat, lon) => { if (map) map.setView([lat, lon]); update(); }));
  $('mCompass').addEventListener('click', toggleCompass);
  $('msForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('msQ').value.trim(); if (!q) return;
    const box = $('msRes'); box.hidden = false; box.innerHTML = '<p class="hint" style="padding:10px">…</p>';
    try {
      const res = await geocode(q, ctx.lang());
      box.innerHTML = res.length ? '' : `<p class="hint" style="padding:10px">${t('noResults')}</p>`;
      res.forEach((r) => {
        const b = document.createElement('button'); b.textContent = r.display_name;
        b.addEventListener('click', () => {
          box.hidden = true; const lat = +r.lat, lon = +r.lon;
          map.setView([lat, lon], 14);
          if (S.tapMode === 'tgt') { S.tLat = lat; S.tLon = lon; S.tGround = null; ctx.save(); placeTarget(lat, lon); refreshTargetElev(); update(); }
          else { setObserver(lat, lon); S.place = r.name || r.display_name.split(',')[0]; ctx.save(); }
        });
        box.appendChild(b);
      });
    } catch { box.innerHTML = `<p class="hint" style="padding:10px">${t('offline')}</p>`; }
  });
  $('alBody').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.alBody = b.dataset.v; ctx.save(); [...$('alBody').children].forEach((x) => x.classList.toggle('on', x === b)); $('alMoonOpts').hidden = S.alBody !== 'Moon'; });
  $('alDays').addEventListener('change', (e) => { S.alDays = +e.target.value; ctx.save(); });
  $('alTol').addEventListener('change', (e) => { S.alTol = +e.target.value; ctx.save(); });
  $('alIll').addEventListener('input', (e) => { S.alIll = +e.target.value; $('alIllV').textContent = Math.round(S.alIll * 100) + '%'; ctx.save(); });
  $('alGo').addEventListener('click', runAlign);
}

function runAlign() {
  const { S, t, fT, fD, fAz, fDeg } = ctx;
  const out = document.getElementById('alRes');
  const g = targetGeometry();
  if (!g) { out.innerHTML = `<p class="hint">${t('targetHint')}</p>`; return; }
  out.innerHTML = '<p class="hint">…</p>';
  setTimeout(() => {
    const body = S.alBody === 'Moon' ? 'Moon' : 'Sun';
    const list = AS.findAlignments({ body, lat: S.lat, lon: S.lon, elev: S.elev, az: g.brg, alt: g.alt, from: ctx.getDate(), days: +S.alDays || 365, azTol: +S.alTol || 1, minIllum: body === 'Moon' ? +S.alIll || 0 : 0 });
    if (!list.length) { out.innerHTML = `<p class="hint">${t('noAlign')}</p>`; return; }
    out.innerHTML = `<p class="hint">${t('alignAt')} ${fAz(g.brg)} · ${fDeg(g.alt)}</p><table><tr><th>${t('date')}</th><th>${t('time')}</th><th>Δaz</th>${body === 'Moon' ? '<th>☾</th>' : ''}</tr>
      ${list.map((x, i) => `<tr class="pick" data-i="${i}"><td>${fD(x.t, { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' })} ${x.rising ? '↑' : '↓'}</td><td>${fT(x.t)}</td><td>${x.dAz >= 0 ? '+' : ''}${x.dAz.toFixed(2)}°</td>${body === 'Moon' ? `<td>${Math.round(x.illum * 100)}%</td>` : ''}</tr>`).join('')}</table>
      <p class="hint">${t('alignTap')}</p>`;
    out.querySelectorAll('tr.pick').forEach((tr) => tr.addEventListener('click', () => {
      const x = list[+tr.dataset.i];
      // giorno di calendario nel fuso del luogo
      const tz = AS.getTimeZone();
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(x.t).split('-').map(Number);
      ctx.setDate(new Date(p[0], p[1] - 1, p[2], 12));
      document.getElementById('date').value = ctx.ymd(ctx.getDate());
      document.getElementById('tSl').value = minutesInZone(x.t);
      update(); window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  }, 30);
}

// ---------- bussola ----------
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading; // iOS: già riferita al nord magnetico
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha; // Android: deviceorientationabsolute
  if (h == null) return;
  const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  heading = (h + so + 360) % 360;
  if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; drawHeading(); update(); }); }
}
async function toggleCompass() {
  const btn = document.getElementById('mCompass');
  if (compassOn) {
    compassOn = false; heading = null;
    window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient);
    btn.classList.remove('on'); update(); return;
  }
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') throw new Error('denied');
    }
  } catch { ctx.toast(ctx.t('compassDenied')); return; }
  compassOn = true; btn.classList.add('on');
  if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient);
  else window.addEventListener('deviceorientation', onOrient);
  update();
  setTimeout(() => { if (compassOn && heading == null) ctx.toast(ctx.t('compassNone')); }, 3000);
}

export function leaveMap() {
  if (compassOn) { window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient); }
  if (map) { map.remove(); map = null; }
  tgtMk = null; obsMk = null; layers = null; headingLine = null;
}
