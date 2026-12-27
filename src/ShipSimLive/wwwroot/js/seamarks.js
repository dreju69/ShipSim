// Znaki nawigacyjne (pławy, stawy, światła) z OpenStreetMap przez Overpass API.
// Służą radarowi (echa pław) i widokowi 3D (bryły pław, światła nocą).
// Na mapie znaki rysuje warstwa kafelków OpenSeaMap.

import { toNE } from './geo.js';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CELL = 0.25;                    // komórka pobierania [°]
const cells = new Map();
export const marks = [];              // { id, lat, lon, n, e, kind, colour, cat, light:{colour, period, char}, name, height }
const ids = new Set();
const listeners = new Set();
export const onMarks = fn => listeners.add(fn);
export let status = '';

function parse(tags) {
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

async function load(ci, cj) {
  const s = ci * CELL, w = cj * CELL, n = s + CELL, e = w + CELL;
  const q = `[out:json][timeout:25];node["seamark:type"~"buoy_|beacon_|light_|lighthouse"](${s},${w},${n},${e});out;`;
  for (const url of SERVERS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) continue;
      const j = await r.json();
      for (const el of j.elements || []) {
        if (ids.has(el.id)) continue;
        ids.add(el.id);
        const m = parse(el.tags || {});
        if (m.kind === 'other') continue;
        m.id = el.id; m.lat = el.lat; m.lon = el.lon;
        marks.push(m);
      }
      status = `znaki: ${marks.length}`;
      reproject();
      listeners.forEach(fn => fn());
      return true;
    } catch { /* następny serwer */ }
  }
  status = 'znaki nawigacyjne niedostępne (Overpass)';
  return false;
}

// położenia w układzie lokalnym liczy się na nowo po zmianie punktu startu
export function reproject() { for (const m of marks) [m.n, m.e] = toNE(m.lat, m.lon); }

export function ensureMarks(lat, lon) {
  const ci = Math.floor(lat / CELL), cj = Math.floor(lon / CELL);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const k = (ci + di) + ':' + (cj + dj);
    if (cells.has(k)) continue;
    // najpierw komórka statku, sąsiednie z opóźnieniem (Overpass ogranicza liczbę zapytań)
    const delay = (di || dj) ? 2500 + 1500 * cells.size : 0;
    cells.set(k, setTimeout(() => load(ci + di, cj + dj), delay));
  }
}
