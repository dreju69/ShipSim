// Znaki nawigacyjne (pławy, stawy, światła) z OpenStreetMap.
// Służą radarowi (echa pław) i widokowi 3D (bryły pław, światła nocą). Na mapie znaki rysuje warstwa kafelków OpenSeaMap.
// Dla polskich akwenów znaki są w pliku dołączonym do programu (dane/znaki_pl.json, tworzy go narzedzia/pobierz_znaki.mjs).
// Poza obszarem pliku pobiera je Overpass API: nieudane komórki są ponawiane, a pobrane – pamiętane w przeglądarce.

import { toNE } from './geo.js';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CELL = 0.25;                    // komórka pobierania [°]
const cells = new Map();              // komórka -> { ok, next: kiedy spróbować ponownie, wait }
const KEEP = 30 * 86400e3;            // tak długo komórka pobrana z Overpass jest pamiętana w przeglądarce
export const marks = [];              // { id, lat, lon, n, e, kind, colour, cat, light:{colour, period, char}, name, height }
const ids = new Set();
const listeners = new Set();
export const onMarks = fn => listeners.add(fn);
export let status = '';               // '' albo opis braku znaków w pobliżu
export let bundled = null;            // { date, area: [S, W, N, E] } – plik dołączony do programu

export function parse(tags) {
  const type = tags['seamark:type'] || '';
  const t = k => tags[`seamark:${type}:${k}`] || '';
  const L = k => tags[`seamark:light:${k}`] || tags[`seamark:light:1:${k}`] || '';
  let colour = t('colour'), cat = t('category');
  let kind = 'other';
  if (/^buoy_/.test(type)) kind = 'buoy';
  else if (/^beacon_/.test(type)) kind = 'beacon';
  else if (/^light_major|lighthouse/.test(type)) kind = 'lighthouse';
  else if (/^light_minor|light_vessel|light_float/.test(type)) kind = 'light';
  if (!colour) {
    if (cat === 'port') colour = 'red';
    else if (cat === 'starboard') colour = 'green';
    else if (type.includes('cardinal')) colour = 'black;yellow';
    else if (type.includes('safe_water')) colour = 'red;white';
    else if (type.includes('special')) colour = 'yellow';
    else if (type.includes('isolated')) colour = 'black;red;black';
  }
  return {
    type, kind, colour, cat, shape: t('shape'), name: tags['seamark:name'] || tags.name || '',
    light: L('colour') ? { colour: L('colour'), period: parseFloat(L('period')) || 4, char: L('character') || 'Fl' } : null,
    height: parseFloat(tags['seamark:light:height'] || tags.height || '') || 0,
  };
}

// zapytanie Overpass o znaki w prostokącie (używa go też narzedzia/pobierz_znaki.mjs)
export const query = (s, w, n, e, timeout = 25) =>
  `[out:json][timeout:${timeout}];nwr["seamark:type"~"^(buoy_|beacon_|light_|lighthouse)"](${s},${w},${n},${e});out center;`;

// odpowiedź Overpass -> znaki
export function fromOverpass(j) {
  const out = [];
  for (const el of j.elements || []) {
    const m = parse(el.tags || {}), at = el.center || el;
    if (m.kind === 'other' || at.lat == null) continue;
    out.push({ ...m, id: el.type[0] + el.id, lat: at.lat, lon: at.lon });
  }
  return out;
}

// wiersz pliku znaki_pl.json: znak bez powtarzania nazw pól
export const pack = m => [m.id, +m.lat.toFixed(6), +m.lon.toFixed(6), m.kind, m.colour, m.cat, m.name, m.height, ...(m.light ? [m.light.colour, m.light.period, m.light.char] : [])];
const unpack = ([id, lat, lon, kind, colour, cat, name, height, lc, lp, lch]) =>
  ({ id, lat, lon, kind, colour, cat, name, height, light: lc ? { colour: lc, period: lp, char: lch } : null });

function add(list) {
  for (const m of list) {
    if (ids.has(m.id)) continue;
    ids.add(m.id); [m.n, m.e] = toNE(m.lat, m.lon); marks.push(m);
  }
  listeners.forEach(fn => fn());
}

let bundle = null;
const loadBundle = () => bundle ||= fetch('dane/znaki_pl.json').then(r => r.json()).then(j => { bundled = { date: j.data, area: j.obszar }; add(j.znaki.map(unpack)); }).catch(() => { });

const inBundle = (s, w) => bundled && s >= bundled.area[0] && w >= bundled.area[1] && s + CELL <= bundled.area[2] && w + CELL <= bundled.area[3];

async function load(k, c) {
  const [ci, cj] = k.split(':').map(Number), s = ci * CELL, w = cj * CELL, key = 'shipsim.znaki.' + k;
  try {
    const old = JSON.parse(localStorage.getItem(key) || 'null');
    if (old && Date.now() - old.t < KEEP) { add(old.m.map(unpack)); c.ok = true; return; }
  } catch { }
  for (const url of SERVERS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query(s, w, s + CELL, w + CELL)), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) continue;
      const j = await r.json();
      if (j.remark && !j.elements?.length) continue;                 // Overpass zgłasza przekroczenie czasu w treści odpowiedzi
      const m = fromOverpass(j); add(m); c.ok = true;
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), m: m.map(pack) })); } catch { /* brak miejsca */ }
      return;
    } catch { /* następny serwer */ }
  }
  c.fails = (c.fails || 0) + 1;
  c.next = performance.now() + Math.min(600, 30 * 2 ** (c.fails - 1)) * 1000;
}

// położenia w układzie lokalnym liczy się na nowo po zmianie punktu startu
export function reproject() { for (const m of marks) [m.n, m.e] = toNE(m.lat, m.lon); }

// Wołane co sekundę: komórka statku i osiem sąsiednich, po jednym zapytaniu naraz (Overpass ogranicza ich liczbę).
let busy = false;
export async function ensureMarks(lat, lon) {
  if (busy) return;
  busy = true;
  try {
    await loadBundle();
    const ci = Math.floor(lat / CELL), cj = Math.floor(lon / CELL), near = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) near.push([di * di + dj * dj, (ci + di) + ':' + (cj + dj), (ci + di) * CELL, (cj + dj) * CELL]);
    near.sort((a, b) => a[0] - b[0]);
    const need = near.filter(([, , s, w]) => !inBundle(s, w)).map(([, k]) => { if (!cells.has(k)) cells.set(k, { ok: false, next: 0 }); return [k, cells.get(k)]; });
    const todo = need.find(([, c]) => !c.ok && performance.now() >= c.next);
    if (todo) await load(...todo);
    const bad = need.filter(([, c]) => c.fails && !c.ok).length;
    status = bad ? `Znaki nawigacyjne: ${bad} z ${need.length} obszarów w pobliżu jeszcze niepobranych (serwer Overpass nie odpowiada, program ponawia próby). Radar i 3D mogą nie pokazywać tam pław.` : '';
  } finally { busy = false; }
}
