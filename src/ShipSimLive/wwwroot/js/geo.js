// Geografia: układ lokalny symulacji (metry: n = północ, e = wschód, od punktu startu)
// <-> szerokość i długość geograficzna (WGS84) <-> piksele odwzorowania Merkatora (kafelki 256 px).
// Fizyka w C# liczy w metrach od punktu (0, 0); punkt startu na mapie zna tylko interfejs.

export const NM = 1852;
export const KN = 1852 / 3600;
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export const geo = { lat0: 53.93, lon0: 14.28, mLat: 111300, mLon: 65000 };

export function setOrigin(lat, lon) {
  geo.lat0 = lat; geo.lon0 = lon;
  const p = lat * D2R;
  geo.mLat = 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
  geo.mLon = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
}
setOrigin(geo.lat0, geo.lon0);

export const toLL = (n, e) => [geo.lat0 + n / geo.mLat, geo.lon0 + e / geo.mLon];
export const toNE = (lat, lon) => [(lat - geo.lat0) * geo.mLat, (lon - geo.lon0) * geo.mLon];

// piksele Merkatora w skali z (świat = 256 * 2^z pikseli)
export function llToPx(lat, lon, z) {
  const s = 256 * Math.pow(2, z);
  const sl = Math.sin(lat * D2R);
  return [(lon + 180) / 360 * s, (0.5 - Math.log((1 + sl) / (1 - sl)) / (4 * Math.PI)) * s];
}
export function pxToLL(x, y, z) {
  const s = 256 * Math.pow(2, z);
  const lon = x / s * 360 - 180;
  const lat = R2D * Math.atan(Math.sinh(Math.PI * (1 - 2 * y / s)));
  return [lat, lon];
}

export const wrap360 = a => ((a % 360) + 360) % 360;
export const wrap180 = a => { a = wrap360(a); return a > 180 ? a - 360 : a; };

// namiar [°] i odległość [m] z punktu (n0, e0) do (n1, e1)
export function brgDist(n0, e0, n1, e1) {
  const dn = n1 - n0, de = e1 - e0;
  return [wrap360(Math.atan2(de, dn) * R2D), Math.hypot(dn, de)];
}

export function fmtLat(lat) {
  const h = lat >= 0 ? 'N' : 'S'; lat = Math.abs(lat);
  const d = Math.floor(lat), m = (lat - d) * 60;
  return `${String(d).padStart(2, '0')}°${m.toFixed(3).padStart(6, '0').replace('.', ',')}′${h}`;
}
export function fmtLon(lon) {
  const h = lon >= 0 ? 'E' : 'W'; lon = Math.abs(lon);
  const d = Math.floor(lon), m = (lon - d) * 60;
  return `${String(d).padStart(3, '0')}°${m.toFixed(3).padStart(6, '0').replace('.', ',')}′${h}`;
}

// liczba z przecinkiem dziesiętnym
export const fx = (v, d) => (v == null || !isFinite(v)) ? '–' : v.toFixed(d).replace('.', ',').replace('-', '−');
export const hms = t => { t = Math.max(0, Math.floor(t)); const p = n => String(n).padStart(2, '0'); return p(Math.floor(t / 3600)) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60); };

// deterministyczny generator liczb losowych (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// skrót liczbowy dwóch liczb całkowitych -> [0, 1)
export function hash2(i, j) {
  let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
