// Tworzy plik znaków nawigacyjnych dla polskich akwenów: src/ShipSimLive/wwwroot/dane/znaki_pl.json
//   node narzedzia/pobierz_znaki.mjs                    pobiera dane z Overpass API
//   node narzedzia/pobierz_znaki.mjs odpowiedz.json     bierze zapisaną odpowiedź Overpass (out center)
// Dane: © OpenStreetMap contributors, licencja ODbL.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { query, fromOverpass, pack } from '../src/ShipSimLive/wwwroot/js/seamarks.js';

const AREA = [49, 13.75, 56, 24.25];        // S, W, N, E: Polska z polską częścią Bałtyku, granice co 0,25°
let j;
if (process.argv[2]) j = JSON.parse(readFileSync(process.argv[2], 'utf8'));
else for (const host of ['overpass-api.de', 'overpass.kumi.systems']) {
  try {
    const r = await fetch(`https://${host}/api/interpreter`, { method: 'POST', body: 'data=' + encodeURIComponent(query(...AREA, 180)),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ShipSim-znaki/1.0' } });
    if (r.ok) { j = await r.json(); break; }
    console.error(`${host}: HTTP ${r.status}`);
  } catch (e) { console.error(`${host}: ${e.message}`); }
}
if (!j) throw new Error('Żaden serwer Overpass nie odpowiedział – plik bez zmian.');
const marks = fromOverpass(j).filter(m => m.lat >= AREA[0] && m.lat <= AREA[2] && m.lon >= AREA[1] && m.lon <= AREA[3]).sort((a, b) => a.lat - b.lat || a.lon - b.lon);
if (marks.length < 500) throw new Error(`Podejrzanie mało znaków (${marks.length}) – plik bez zmian.`);
const date = (j.osm3s?.timestamp_osm_base || new Date().toISOString()).slice(0, 10);
const out = new URL('../src/ShipSimLive/wwwroot/dane/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('znaki_pl.json', out), `{"zrodlo":"© OpenStreetMap contributors, ODbL 1.0","data":"${date}","obszar":${JSON.stringify(AREA)},"znaki":[\n${marks.map(m => JSON.stringify(pack(m))).join(',\n')}\n]}\n`);
const n = k => marks.filter(m => m.kind === k).length;
console.log(`${marks.length} znaków z ${date}: pławy ${n('buoy')}, stawy ${n('beacon')}, światła ${n('light')}, latarnie ${n('lighthouse')}`);
