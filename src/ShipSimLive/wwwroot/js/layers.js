// Wybór warstw mapy: podkład (ENC z OSM, OSM standard / szary / humanitarny, OpenTopoMap)
// i nakładki (znaki OpenSeaMap, siatka współrzędnych, podgląd maski lądu).
// Ustawienia są wspólne dla mostka, ekranu startowego i analizy nagrań (zapis w przeglądarce).
import { BASES } from './tiles.js';

const KEY = 'shipsim.layers';
const DEF = { base: 'day', seamarks: true, grid: false, mask: false };
const charts = new Set();

export function layers() {
  let L = {};
  try { L = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { }
  L = Object.assign({}, DEF, L);
  if (!BASES[L.base]) L.base = DEF.base;
  return L;
}
function save(L) { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch { } }

export function apply(chart, L = layers()) {
  chart.palette = L.base; chart.seamarks = L.seamarks; chart.grid = L.grid; chart.mask = L.mask; chart.dirty = true;
}
export function setLayers(change) {
  const L = Object.assign(layers(), change); save(L);
  charts.forEach(c => apply(c, L));
  dispatchEvent(new Event('shipsim-layers'));
  return L;
}
// przy pracy na mostku: ENC dopasowuje się do pory dnia, inne podkłady zostają
export function encForTimeOfDay(tod) {
  const L = layers();
  if (BASES[L.base].group === 'enc') setLayers({ base: tod === 'day' ? 'day' : tod });
}

// przycisk "Warstwy" z rozwijanym panelem; chart = mapa, którą obsługuje
export function layerPicker(host, chart) {
  charts.add(chart); apply(chart);
  host.classList.add('lyr');
  host.innerHTML = `<button type="button" class="lyr-btn" title="Podkład i nakładki mapy">🗺 Warstwy</button><div class="lyr-pop" hidden></div>`;
  const btn = host.querySelector('.lyr-btn'), pop = host.querySelector('.lyr-pop');
  const render = () => {
    const L = layers();
    pop.innerHTML = '<p class="lyr-cap">Podkład</p>' +
      Object.entries(BASES).map(([id, b]) => `<label><input type="radio" name="lyrb-${host.id}" value="${id}" ${L.base === id ? 'checked' : ''}> ${b.name}</label>`).join('') +
      '<p class="lyr-cap">Nakładki</p>' +
      `<label><input type="checkbox" data-k="seamarks" ${L.seamarks ? 'checked' : ''}> znaki nawigacyjne (OpenSeaMap)</label>` +
      `<label><input type="checkbox" data-k="grid" ${L.grid ? 'checked' : ''}> siatka współrzędnych</label>` +
      `<label><input type="checkbox" data-k="mask" ${L.mask ? 'checked' : ''}> maska lądu (co widzi radar i alarm)</label>` +
      '<p class="lyr-note">Maska lądu zawsze pochodzi ze standardowej mapy OSM, niezależnie od podkładu.</p>';
    pop.querySelectorAll('input[type=radio]').forEach(i => i.onchange = () => setLayers({ base: i.value }));
    pop.querySelectorAll('input[type=checkbox]').forEach(i => i.onchange = () => setLayers({ [i.dataset.k]: i.checked }));
    btn.textContent = '🗺 ' + BASES[L.base].name.replace('OpenStreetMap', 'OSM');
  };
  render();
  addEventListener('shipsim-layers', render);
  btn.onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; };
  pop.addEventListener('pointerdown', e => e.stopPropagation());
  document.addEventListener('pointerdown', () => { pop.hidden = true; });
}
