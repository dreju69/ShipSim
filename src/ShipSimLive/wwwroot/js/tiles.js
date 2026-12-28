// Kafelki OpenStreetMap: pobieranie, klasyfikacja pikseli (woda / ląd / zabudowa / las),
// maska lądu dla radaru, widoku 3D i wykrywania wejścia na ląd, oraz przekolorowanie na wygląd ENC.
//
// Ograniczenie: mapa OSM nie zawiera głębokości. Maska rozróżnia tylko wodę i ląd, tak jak je
// rysuje styl OSM (kolor wody #aad3df). Granice administracyjne, granice obszarów chronionych, strefy
// niebezpieczne i podpisy leżą na wodzie tylko umownie, dlatego są z maski usuwane (patrz classify).
// Mosty nad wodą nadal mogą dać drobne fałszywe "lądy".

import { llToPx, toLL } from './geo.js';

const OSM_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const SEAMARK_URL = (z, x, y) => `https://tiles.openseamap.org/seamark/${z}/${x}/${y}.png`;
export const MASK_Z = 13;          // skala maski: piksel ok. 11 m na 54°N

export const CLS = { WATER: 0, LAND: 1, BUILT: 2, FOREST: 3, NONE: 255 };

const listeners = new Set();
export const onTile = fn => listeners.add(fn);
let emitPending = false;
function emit() {
  if (emitPending) return;
  emitPending = true;
  setTimeout(() => { emitPending = false; listeners.forEach(fn => fn()); }, 120);
}

// ---------------------------------------------------------------- pobieranie (kolejka, najpierw najnowsze)
const raw = new Map();
const queue = [];
let active = 0;
export let tilesOk = 0, tilesErr = 0;

function pump() {
  while (active < 6 && queue.length) {
    const e = queue.pop();
    if (e.state !== 'queued') continue;
    e.state = 'loading'; active++;
    fetch(OSM_URL(e.z, e.x, e.y), { mode: 'cors' })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then(b => createImageBitmap(b))
      .then(img => { e.img = img; e.state = 'ok'; tilesOk++; })
      .catch(() => { e.state = 'err'; tilesErr++; })
      .finally(() => { active--; emit(); pump(); });
  }
  if (queue.length > 400) queue.splice(0, queue.length - 400).forEach(e => { if (e.state === 'queued') { e.state = 'new'; } });
}

// wpis kafelka; zaczyna pobieranie, jeśli trzeba
export function tile(z, x, y) {
  const n = 1 << z;
  if (y < 0 || y >= n) return null;
  x = ((x % n) + n) % n;
  const k = z + '/' + x + '/' + y;
  let e = raw.get(k);
  if (!e) { e = { z, x, y, state: 'new', img: null, cls: null, enc: {} }; raw.set(k, e); }
  if (e.state === 'new') { e.state = 'queued'; queue.push(e); pump(); }
  return e;
}

// ---------------------------------------------------------------- klasyfikacja pikseli
// Barwy oznaczeń umownych wynikają ze stylu OSM (openstreetmap-carto): granice administracyjne to
// półprzezroczysty fiolet, obszary chronione zieleń o kryciu 15%, strefy wojskowe i niebezpieczne czerwień
// #ff5555 o małym kryciu. Piksel, którego barwa pochodzi od takiej linii albo podpisu, dostaje klasę
// UNSURE, a resolve() nadaje mu klasę najbliższego pewnego piksela: na wodzie wodę, na lądzie ląd.
// WEAK to możliwy brzeg falochronu lub pirsu: zostaje lądem tylko obok pewnego lądu, bo taką samą barwę
// mają kropki, którymi OSM oznacza piaszczyste płycizny.
const UNSURE = 4, WEAK = 5;
const near = (v, w, tol) => Math.abs(v - w) <= tol;

function classify(r, g, b) {
  if (near(r, 170, 12) && near(g, 211, 12) && near(b, 223, 12)) return CLS.WATER;
  const red = (r - 170) / 85;                                                 // woda pod czerwoną strefą
  if (red > 0 && red <= 0.45 && near(g, 211 - 126 * red, 8) && near(b, 223 - 138 * red, 8)) return CLS.WATER;
  if (b >= r + 8) {                                                           // odcień wody, ale nie sama woda
    if (r >= 158 && g <= 203 && b - g <= 9) return WEAK;                      // brzeg falochronu (#aaa)
    const pier = (r - 170) / 72;                                              // brzeg pirsu lub lądu (#f2efe9)
    if (pier >= 0.5 && near(g, 211 + 28 * pier, 4) && near(b, 223 + 10 * pier, 4)) return WEAK;
    return UNSURE;                                                            // granica, podpis, obwódka podpisu
  }
  if (b >= g + 15 && b >= r - 2 && r <= 200) return UNSURE;                   // środek fioletowej granicy
  if (r <= 125 && g > r + 30) return UNSURE;                                  // zielone nazwy obszarów chronionych
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  if (hi <= 150 && hi - lo <= 30 && !(near(r, 120, 4) && hi - lo <= 4)) return UNSURE; // czarne podpisy (#787878 to zapora)
  if (g > r + 18 && g > b + 25) return CLS.FOREST;                            // las, park, łąka
  if (r > 195 && r < 236 && Math.abs(r - g) < 22 && Math.abs(g - b) < 26) return CLS.BUILT; // zabudowa
  return CLS.LAND;
}

// Resztki podpisów: małe skupiska "lądu", w których żadne dwa sąsiednie piksele nie mają tej samej barwy.
// Prawdziwa wysepka lub budowla ma jednolite wypełnienie, a wygładzone litery nie. Skupiska stykające się
// z krawędzią kafelka zostają, bo nie widać ich w całości.
const SPECK_MAX = 40;
function dropSpecks(c, d) {
  const seen = new Uint8Array(65536), q = new Int32Array(65536);
  const isLand = i => c[i] === CLS.LAND || c[i] === CLS.BUILT || c[i] === CLS.FOREST;
  const same = (i, k) => d[i * 4] === d[k * 4] && d[i * 4 + 1] === d[k * 4 + 1] && d[i * 4 + 2] === d[k * 4 + 2];
  for (let s = 0; s < 65536; s++) {
    if (seen[s] || !isLand(s)) continue;
    let tail = 0, keep = false;
    q[tail++] = s; seen[s] = 1;
    for (let head = 0; head < tail; head++) {
      const i = q[head], x = i & 255, y = i >> 8;
      if (x === 0 || y === 0 || x === 255 || y === 255) keep = true;
      for (let v = Math.max(0, y - 1); v <= Math.min(255, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(255, x + 1); u++) {
          const k = v * 256 + u;
          if (k === i || !isLand(k)) continue;
          if ((u === x || v === y) && same(i, k)) keep = true;
          if (!seen[k]) { seen[k] = 1; q[tail++] = k; }
        }
    }
    if (!keep && tail <= SPECK_MAX) for (let h = 0; h < tail; h++) c[q[h]] = UNSURE;
  }
}

// piksele UNSURE przejmują klasę najbliższego pewnego piksela kafelka (rozlewanie warstwami)
function resolve(c, d) {
  const q = new Int32Array(65536);
  let tail = 0;
  for (let i = 0; i < 65536; i++) {
    if (c[i] !== WEAK) continue;
    const x = i & 255, y = i >> 8;
    let land = false;
    for (let v = Math.max(0, y - 1); v <= Math.min(255, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(255, x + 1); u++) {
        const k = c[v * 256 + u];
        if (k === CLS.LAND || k === CLS.BUILT || k === CLS.FOREST) land = true;
      }
    if (!land) c[i] = UNSURE;
  }
  for (let i = 0; i < 65536; i++) if (c[i] === WEAK) c[i] = CLS.LAND;
  dropSpecks(c, d);
  for (let i = 0; i < 65536; i++) if (c[i] !== UNSURE) q[tail++] = i;
  if (tail === 0) return c.fill(CLS.WATER);
  if (tail === 65536) return c;
  for (let head = 0; head < tail; head++) {
    const i = q[head], x = i & 255, k = c[i];
    if (x > 0 && c[i - 1] === UNSURE) { c[i - 1] = k; q[tail++] = i - 1; }
    if (x < 255 && c[i + 1] === UNSURE) { c[i + 1] = k; q[tail++] = i + 1; }
    if (i >= 256 && c[i - 256] === UNSURE) { c[i - 256] = k; q[tail++] = i - 256; }
    if (i < 65280 && c[i + 256] === UNSURE) { c[i + 256] = k; q[tail++] = i + 256; }
  }
  return c;
}

let work = null;
function pixels(img) {
  if (!work) work = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
  work.clearRect(0, 0, 256, 256);
  work.drawImage(img, 0, 0);
  return work.getImageData(0, 0, 256, 256);
}

function classOf(e) {
  if (e.cls) return e.cls;
  const d = pixels(e.img).data, c = new Uint8Array(65536);
  for (let i = 0, p = 0; i < 65536; i++, p += 4) c[i] = classify(d[p], d[p + 1], d[p + 2]);
  return (e.cls = resolve(c, d));
}

// klasy pikseli kafelka dowolnej skali (null, gdy niedostępny)
export function classTile(z, x, y) {
  const e = tile(z, x, y);
  if (!e || e.state !== 'ok') return e && e.state === 'err' ? 'err' : null;
  return classOf(e);
}

// klasa terenu w punkcie (lat, lon); NONE, gdy kafelek nie jest (jeszcze) dostępny
export function maskLL(lat, lon, z = MASK_Z) {
  const [px, py] = llToPx(lat, lon, z);
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const e = tile(z, tx, ty);
  if (!e || e.state !== 'ok') return CLS.NONE;
  const c = classOf(e);
  return c[(Math.floor(py) - ty * 256) * 256 + (Math.floor(px) - tx * 256)];
}
export const maskNE = (n, e, z) => { const [la, lo] = toLL(n, e); return maskLL(la, lo, z); };

// zamawia kafelki maski w promieniu radiusM wokół punktu
export function ensureMask(lat, lon, radiusM, z = MASK_Z) {
  const [px, py] = llToPx(lat, lon, z);
  const mpp = 156543.03 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z);
  const r = Math.ceil(radiusM / mpp / 256);
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  let ready = 0, total = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const e = tile(z, tx + dx, ty + dy);
    if (!e) continue;
    total++; if (e.state === 'ok' || e.state === 'err') ready++;
  }
  return total ? ready / total : 1;
}

// ---------------------------------------------------------------- podkłady mapy
// Maska lądu (radar, 3D, alarm wejścia na ląd) zawsze pochodzi ze standardowych kafelków OSM,
// niezależnie od wybranego podkładu. Podkłady zewnętrzne są tylko obrazem (nie czytamy ich pikseli).
export const BASES = {
  day:   { name: 'ENC – dzień', group: 'enc', bg: '#cde8f3', att: '© OpenStreetMap contributors (barwy ENC)' },
  dusk:  { name: 'ENC – zmierzch', group: 'enc', bg: '#3e566e', att: '© OpenStreetMap contributors (barwy ENC)' },
  night: { name: 'ENC – noc', group: 'enc', bg: '#0c1622', att: '© OpenStreetMap contributors (barwy ENC)' },
  osm:   { name: 'OpenStreetMap – standard', bg: '#aad3df', att: '© OpenStreetMap contributors' },
  grey:  { name: 'OpenStreetMap – szary', bg: '#dfe4e8', att: '© OpenStreetMap contributors' },
  hot:   { name: 'OpenStreetMap – humanitarny (HOT)', bg: '#aad3df', maxZ: 19, att: '© OpenStreetMap contributors, styl HOT – OSM France',
           url: (z, x, y) => `https://${'abc'[(x + y) % 3]}.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png` },
  topo:  { name: 'OpenTopoMap', bg: '#97d2e3', maxZ: 17, att: '© OpenStreetMap contributors, SRTM · styl © OpenTopoMap (CC-BY-SA)',
           url: (z, x, y) => `https://${'abc'[(x + y) % 3]}.tile.opentopomap.org/${z}/${x}/${y}.png` },
};

const ext = new Map();
function extTile(id, z, x, y) {
  const B = BASES[id];
  if (z > (B.maxZ || 19)) return null;
  const k = id + '/' + z + '/' + x + '/' + y;
  let im = ext.get(k);
  if (!im) {
    if (ext.size > 1500) ext.clear();
    im = new Image();
    im.onload = emit;
    im.onerror = () => { im.failed = true; };
    im.src = B.url(z, x, y);
    ext.set(k, im);
  }
  return im.complete && !im.failed && im.naturalWidth ? im : null;
}

// obraz kafelka wybranego podkładu (null, gdy jeszcze niedostępny)
export function baseTile(z, x, y, id) {
  const n = 1 << z;
  if (y < 0 || y >= n) return null;
  x = ((x % n) + n) % n;
  if (BASES[id] && BASES[id].url) return extTile(id, z, x, y);
  return encTile(z, x, y, BASES[id] ? id : 'day');
}

// półprzezroczysta warstwa "co program uważa za ląd" (podgląd maski)
export function maskOverlay(z, x, y) {
  const e = tile(z, x, y);
  if (!e || e.state !== 'ok') return null;
  if (e.maskCv) return e.maskCv;
  const c = classOf(e), cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d'), id = g.createImageData(256, 256), d = id.data;
  for (let i = 0, p = 0; i < 65536; i++, p += 4) if (c[i] !== CLS.WATER) { d[p] = 230; d[p + 1] = 40; d[p + 2] = 60; d[p + 3] = 95; }
  g.putImageData(id, 0, 0);
  return (e.maskCv = cv);
}

// ---------------------------------------------------------------- przekolorowanie (wygląd ENC)
// Paleta: woda, ląd, "tusz" (ciemne elementy mapy: podpisy, granice), zabudowa,
// las i "limit", czyli linie granic obszarów na wodzie.
export const PALETTES = {
  day:   { water: [205, 232, 243], land: [236, 214, 160], ink: [92, 74, 46],  built: [214, 190, 140], forest: [222, 210, 150], limit: [150, 60, 140] },
  dusk:  { water: [62, 86, 110],   land: [118, 104, 72],  ink: [28, 22, 14],  built: [100, 88, 60],   forest: [108, 98, 66],   limit: [150, 90, 145] },
  night: { water: [12, 22, 34],    land: [44, 37, 22],    ink: [6, 5, 3],     built: [38, 31, 18],    forest: [40, 34, 20],    limit: [95, 45, 90] },
};

export function encTile(z, x, y, pal) {
  const e = tile(z, x, y);
  if (!e || e.state !== 'ok') return null;
  if (pal === 'osm') return e.img;
  if (e.enc[pal]) return e.enc[pal];
  const P = PALETTES[pal];
  const cls = classOf(e), id = pixels(e.img), d = id.data;
  if (pal === 'grey') {
    for (let p = 0; p < d.length; p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      if (classify(r, g, b) === CLS.WATER && !(b > r + 35 && r < 140)) { d[p] = 223; d[p + 1] = 228; d[p + 2] = 232; continue; }
      const l = 0.3 * r + 0.59 * g + 0.11 * b; d[p] = d[p + 1] = d[p + 2] = 40 + l * 0.78;
    }
  } else for (let p = 0; p < d.length; p += 4) {
    const r = d[p], g = d[p + 1], b = d[p + 2], c = cls[p >> 2];
    let o;
    if (c === CLS.WATER) {
      // niebieskie podpisy wody zostają widoczne jako ciemniejszy błękit
      const k = (b > r + 35 && r < 140) ? 0.55 : 0;
      o = [P.water[0] * (1 - k) + 40 * k, P.water[1] * (1 - k) + 80 * k, P.water[2] * (1 - k) + 130 * k];
      // granice obszarów i inne oznaczenia na wodzie: cienka linia w barwie granic ENC, bez barwy lądu
      const m = k ? 0 : Math.min(0.6, Math.max(0, 211 - g - 6) / 80);
      if (m) o = o.map((v, i) => v * (1 - m) + P.limit[i] * m);
    } else {
      const base = c === CLS.BUILT ? P.built : c === CLS.FOREST ? P.forest : P.land;
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const k = Math.min(1, Math.max(0, (215 - lum) / 150)) * 0.85;   // ciemne linie i napisy
      o = [base[0] * (1 - k) + P.ink[0] * k, base[1] * (1 - k) + P.ink[1] * k, base[2] * (1 - k) + P.ink[2] * k];
    }
    d[p] = o[0]; d[p + 1] = o[1]; d[p + 2] = o[2];
  }
  const cv = new OffscreenCanvas(256, 256);
  cv.getContext('2d').putImageData(id, 0, 0);
  e.enc[pal] = cv;
  return cv;
}

// ---------------------------------------------------------------- znaki nawigacyjne OpenSeaMap (tylko rysunek)
const seamarks = new Map();
export function seamarkTile(z, x, y) {
  const n = 1 << z;
  if (y < 0 || y >= n || z < 9 || z > 18) return null;
  x = ((x % n) + n) % n;
  const k = z + '/' + x + '/' + y;
  let im = seamarks.get(k);
  if (!im) {
    im = new Image();
    im.onload = emit;
    im.onerror = () => { im.failed = true; };
    im.src = SEAMARK_URL(z, x, y);
    seamarks.set(k, im);
  }
  return im.complete && !im.failed && im.naturalWidth ? im : null;
}
