// Ruch innych statków. To NIE jest model hydrodynamiczny: statki płyną ze stałą prędkością
// i skręcają ze stałą prędkością kątową, omijając ląd według maski OSM. Służą jako cele dla radaru,
// AIS i obserwacji z mostka. Czas biegnie z czasem symulacji (pauza i przyspieszenie działają).

import { rng, D2R, R2D, KN, wrap360, wrap180 } from './geo.js';
import { maskNE, CLS } from './tiles.js';

const TYPES = [
  { type: 'Kontenerowiec', L: 260, B: 36, spd: [12, 16], hull: 0x2a3f66, sup: 0xf0f0f0, h: 30, cargo: 'box' },
  { type: 'Masowiec', L: 190, B: 30, spd: [9, 12], hull: 0x6b2222, sup: 0xf2f2f2, h: 26, cargo: 'bulk' },
  { type: 'Zbiornikowiec', L: 180, B: 32, spd: [9, 13], hull: 0x1c1c1c, sup: 0xffffff, h: 26, cargo: 'tank' },
  { type: 'Prom', L: 200, B: 30, spd: [14, 18], hull: 0x16365f, sup: 0xffffff, h: 34, cargo: 'ferry' },
  { type: 'Drobnicowiec', L: 90, B: 14, spd: [8, 11], hull: 0x2f5a3a, sup: 0xeeeeee, h: 14, cargo: 'bulk' },
  { type: 'Kuter rybacki', L: 25, B: 7, spd: [5, 9], hull: 0x9c2f22, sup: 0xffffff, h: 7, cargo: 'none' },
  { type: 'Holownik', L: 32, B: 11, spd: [6, 10], hull: 0x252525, sup: 0xd94b1f, h: 9, cargo: 'none' },
];
const NAMES = ['NORDIC STAR', 'BALTIC WIND', 'ODRA TRADER', 'WOLIN', 'POMERANIA', 'SKANDIA', 'MARE LIBERUM', 'KORMORAN',
  'GRYF', 'SEA PILOT', 'AMBER BAY', 'POLARIS', 'VISTULA', 'HANSA LINK', 'JANTAR', 'BALTIC MERMAID'];

export const traffic = { ships: [], t: -1, count: 0, seed: 1, pending: 0, ownN: 0, ownE: 0 };

export function setupTraffic(count, seed) {
  traffic.ships = []; traffic.t = -1; traffic.count = count; traffic.seed = seed; traffic.pending = count; traffic.R = rng(seed);
}

// maska w skali 11 (piksel ok. 45 m) – wczytywana w promieniu 30 km, wystarcza do omijania lądu
const isWater = (n, e) => maskNE(n, e, 11) === CLS.WATER;
const known = (n, e) => maskNE(n, e, 11) !== CLS.NONE;

// długość wolnej wody w kierunku crs [m], do max
function freeRun(n, e, crs, max) {
  const cn = Math.cos(crs * D2R), ce = Math.sin(crs * D2R);
  for (let d = 100; d <= max; d += 100) if (!isWater(n + cn * d, e + ce * d)) return d - 100;
  return max;
}

function trySpawn(R, ownN, ownE) {
  let unknown = 0;
  for (let k = 0; k < 40; k++) {
    const r = (0.8 + R() * 5.5) * 1852, a = R() * 360;
    const n = ownN + r * Math.cos(a * D2R), e = ownE + r * Math.sin(a * D2R);
    if (!known(n, e)) { unknown++; continue; }         // maska jeszcze się wczytuje
    if (!isWater(n, e) || !isWater(n + 150, e) || !isWater(n - 150, e) || !isWater(n, e + 150) || !isWater(n, e - 150)) continue;
    let best = 0, crs = 0;
    for (let c = 0; c < 360; c += 15) {
      const f = freeRun(n, e, c, 4000) + R() * 600;
      if (f > best) { best = f; crs = c; }
    }
    if (best < 1200) continue;
    const ty = TYPES[Math.floor(R() * TYPES.length)];
    const L = ty.L * (0.8 + R() * 0.4);
    return {
      ...ty, L, B: ty.B * L / ty.L, n, e, crs, hdg: crs, rot: 0, target: crs,
      sog: ty.spd[0] + R() * (ty.spd[1] - ty.spd[0]),
      name: NAMES[Math.floor(R() * NAMES.length)], mmsi: 261000000 + Math.floor(R() * 999999),
      checkT: 0, trail: [],
    };
  }
  return unknown > 20 ? null : undefined;
}

// krok całego ruchu do czasu symulacji t [s]
export function updateTraffic(t, ownN, ownE) {
  traffic.ownN = ownN; traffic.ownE = ownE;
  if (t < traffic.t - 1 || traffic.t < 0) {            // nowy przebieg
    traffic.ships = []; traffic.pending = traffic.count; traffic.t = t; traffic.R = rng(traffic.seed);
    traffic.tries = 0;
  }
  if (traffic.pending > 0) {
    const s = trySpawn(traffic.R, ownN, ownE);
    if (s) { traffic.ships.push(s); traffic.pending--; }
    else if (s === undefined || ++traffic.tries > 600) traffic.pending--;   // brak miejsca na wodzie
  }
  let dtAll = Math.min(t - traffic.t, 600);
  traffic.t = t;
  while (dtAll > 1e-6) {
    const dt = Math.min(1, dtAll); dtAll -= dt;
    for (const s of traffic.ships) step(s, dt);
  }
}

function step(s, dt) {
  s.checkT -= dt;
  if (s.checkT <= 0) {
    s.checkT = 4;
    const look = Math.max(600, s.L * 4);
    if (freeRun(s.n, s.e, s.hdg, look) < look) {
      let best = -1, crs = s.hdg;
      for (const d of [15, -15, 30, -30, 45, -45, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
        const f = freeRun(s.n, s.e, s.hdg + d, 3000) - Math.abs(d) * 4;
        if (f > best) { best = f; crs = s.hdg + d; }
      }
      s.target = wrap360(crs);
    }
  }
  const err = wrap180(s.target - s.hdg);
  const rotMax = s.L > 150 ? 15 : 40;                 // °/min
  s.rot = Math.max(-rotMax, Math.min(rotMax, err * 6));
  s.hdg = wrap360(s.hdg + s.rot / 60 * dt);
  s.crs = s.hdg;
  const v = s.sog * KN;
  s.n += v * Math.cos(s.hdg * D2R) * dt;
  s.e += v * Math.sin(s.hdg * D2R) * dt;
  s.trailT = (s.trailT || 0) - dt;
  if (s.trailT <= 0) { s.trailT = 30; s.trail.push([s.n, s.e]); if (s.trail.length > 40) s.trail.shift(); }
}

// CPA/TCPA względem własnego statku (vn, ve w m/s)
export function cpa(n, e, vn, ve, tn, te, tvn, tve) {
  const rn = tn - n, re = te - e, wn = tvn - vn, we = tve - ve;
  const w2 = wn * wn + we * we;
  const tc = w2 < 1e-6 ? 0 : -(rn * wn + re * we) / w2;
  return { tcpa: tc, cpa: Math.hypot(rn + wn * tc, re + we * tc) };
}
export const velNE = s => [s.sog * KN * Math.cos(s.crs * D2R), s.sog * KN * Math.sin(s.crs * D2R)];
