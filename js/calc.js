// Zenit — calcolatori fotografici (funzioni pure, unità: mm, secondi)

export const SENSORS = [
  { id: 'ff', name: 'Full frame 36×24', w: 36, h: 24 },
  { id: 'mf44', name: 'Medium format 44×33', w: 43.8, h: 32.9 },
  { id: 'apsc', name: 'APS-C 23.5×15.6', w: 23.5, h: 15.6 },
  { id: 'apscc', name: 'APS-C 22.3×14.9 (Canon)', w: 22.3, h: 14.9 },
  { id: 'mft', name: 'Micro 4/3 17.3×13', w: 17.3, h: 13 },
  { id: 'one', name: '1" 13.2×8.8', w: 13.2, h: 8.8 },
  { id: 'phone', name: '1/1.3" 9.6×7.2', w: 9.6, h: 7.2 },
  { id: 'custom', name: 'Custom', w: 36, h: 24 },
];

export const FF_DIAG = Math.hypot(36, 24);
export const diag = (s) => Math.hypot(s.w, s.h);
export const crop = (s) => FF_DIAG / diag(s);
// Circolo di confusione: diagonale / 1443 (0,030 mm sul full frame)
export const coc = (s) => diag(s) / 1443;

export const APERTURES = [1, 1.2, 1.4, 1.8, 2, 2.8, 3.5, 4, 5.6, 6.3, 8, 11, 13, 16, 22, 32];
export const SHUTTERS = [1 / 8000, 1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 15, 30];
export const ISOS = [50, 64, 100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600];

export function hyperfocal(f, N, c) { return (f * f) / (N * c) + f; }

export function dof(f, N, s, c) {
  // f, s, c in mm; s = distanza di messa a fuoco dal piano focale
  const H = hyperfocal(f, N, c);
  const near = (s * (H - f)) / (H + s - 2 * f);
  const far = s < H ? (s * (H - f)) / (H - s) : Infinity;
  return { H, near, far, total: far - near, front: s - near, back: far - s };
}

export function fov(f, s) {
  const a = (x) => (2 * Math.atan(x / (2 * f)) * 180) / Math.PI;
  return { h: a(s.w), v: a(s.h), d: a(diag(s)) };
}
// dimensioni della scena inquadrata a distanza dist (mm)
export function frameAt(f, s, dist) {
  return { w: (s.w * dist) / f, h: (s.h * dist) / f };
}

// Esposizione equivalente: dal setup base (N, t, ISO) a (N2, ISO2) con ND in stop
export function equivalentTime({ N, t, iso }, { N2, iso2, nd = 0 }) {
  return t * (N2 / N) ** 2 * (iso / iso2) * 2 ** nd;
}
export function ev100(N, t, iso) { return Math.log2((N * N) / t) - Math.log2(iso / 100); }

export function timelapse({ interval, clipSec, fps, mbPerShot = 25, eventSec }) {
  // se eventSec è dato, calcola la durata della clip; altrimenti la durata dell'evento
  if (eventSec != null) {
    const shots = Math.floor(eventSec / interval) + 1;
    return { shots, clipSec: shots / fps, eventSec, storageMB: shots * mbPerShot };
  }
  const shots = Math.ceil(clipSec * fps);
  return { shots, clipSec, eventSec: (shots - 1) * interval, storageMB: shots * mbPerShot };
}

export function pixelPitchUm(s, megapixels) {
  const px = megapixels * 1e6;
  const wPx = Math.sqrt(px * (s.w / s.h));
  return (s.w / wPx) * 1000;
}

// Stelle puntiformi
export function spotStars({ f, N, s, megapixels, decDeg = 0, accuracy = 1 }) {
  const p = pixelPitchUm(s, megapixels);
  const cosd = Math.cos((decDeg * Math.PI) / 180) || 1e-6;
  // NPF esteso (Frédéric Michaud, Société Astronomique de France)
  const npf = (accuracy * (16.856 * N + 0.0997 * f + 13.713 * p)) / (f * cosd);
  const npfSimple = (35 * N + 30 * p) / f;
  const r500 = 500 / (f * crop(s));
  const r300 = 300 / (f * crop(s));
  return { pitch: p, npf, npfSimple, r500, r300 };
}

// Scie stellari: rotazione apparente del cielo
export const SIDEREAL_DAY = 86164.0905;
export function starTrails({ totalSec, exposure, gap = 1 }) {
  const deg = (totalSec / SIDEREAL_DAY) * 360;
  const shots = Math.floor(totalSec / (exposure + gap));
  return { deg, shots };
}
export function timeForArc(deg) { return (deg / 360) * SIDEREAL_DAY; }

export function fmtShutter(t) {
  if (!isFinite(t)) return '∞';
  if (t >= 3600) { const h = Math.floor(t / 3600), m = Math.round((t % 3600) / 60); return `${h}h ${m}m`; }
  if (t >= 60) { const m = Math.floor(t / 60), s = Math.round(t % 60); return `${m}m ${s}s`; }
  if (t >= 1) return `${+t.toFixed(t < 10 ? 1 : 0)}s`;
  return `1/${Math.round(1 / t)}s`;
}

export function fmtDist(mm, units = 'metric') {
  if (!isFinite(mm)) return '∞';
  if (units === 'imperial') {
    const ft = mm / 304.8;
    return ft < 10 ? `${ft.toFixed(2)} ft` : `${ft.toFixed(1)} ft`;
  }
  const m = mm / 1000;
  if (m < 1) return `${(mm / 10).toFixed(1)} cm`;
  if (m < 10) return `${m.toFixed(2)} m`;
  if (m < 1000) return `${m.toFixed(1)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}
