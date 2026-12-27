// Kolorystyka interfejsu: pięć zestawów zdefiniowanych w style.css ([data-theme]).
// Wybór zapisuje się w przeglądarce i obowiązuje na mostku i w analizie nagrań.
// Barwy mapy ENC (dzień / zmierzch / noc) oraz kolory burt i alarmów są wspólne dla wszystkich zestawów.
// [id, nazwa, próbka: tło, kolor główny, akcent] – próbki tylko do podglądu w polu wyboru
export const THEMES = [
  ['grafit', '1. Grafit (obecny)', ['#1d2024', '#1f9e8f', '#d8b45a']],
  ['stal', '2. Metaliczny szary', ['#2a2f35', '#5d7186', '#c9d1da']],
  ['zielen', '3. Ciemne zielenie', ['#16271e', '#2e8a4c', '#c3d167']],
  ['granat', '4. Granatowo-niebieski', ['#14204b', '#2f66f0', '#ffd33d']],
  ['bordo', '5. Bordowo-czerwony', ['#2a161c', '#9c2a3b', '#e6b962']],
];
const KEY = 'shipsim.theme';
export const T = {};   // bieżące kolory dla rysunków na kanwach (przyrządy, radar, wykresy)

export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['bg', 'bg2', 'card', 'line', 'text', 'dim', 'mute', 'acc', 'blue', 'hi', 'rad', 'radbg', 'track'])
    T[k] = cs.getPropertyValue('--' + k).trim();
  return T;
}
export function currentTheme() {
  try { const t = localStorage.getItem(KEY); if (THEMES.some(x => x[0] === t)) return t; } catch { }
  return 'grafit';
}
export function setTheme(id) {
  if (!THEMES.some(x => x[0] === id)) id = 'grafit';
  document.documentElement.dataset.theme = id;
  try { localStorage.setItem(KEY, id); } catch { }
  readTheme();
  dispatchEvent(new Event('shipsim-theme'));
}
// pole wyboru (i opcjonalnie próbki); onChange wywoływane po zmianie
export function bindThemePicker(sel, sw, onChange) {
  sel.innerHTML = THEMES.map(([id, name]) => `<option value="${id}">${name}</option>`).join('');
  const mark = () => { sel.value = currentTheme(); if (sw) sw.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.t === sel.value)); };
  const pick = id => { setTheme(id); mark(); onChange?.(id); };
  sel.onchange = () => pick(sel.value);
  if (sw) {
    sw.innerHTML = THEMES.map(([id, name, c]) => `<button type="button" data-t="${id}" title="${name}">${c.map(x => `<i style="background:${x}"></i>`).join('')}</button>`).join('');
    sw.querySelectorAll('button').forEach(b => b.onclick = () => pick(b.dataset.t));
  }
  mark();
}
export const themeName = () => (THEMES.find(x => x[0] === currentTheme()) || THEMES[0])[1].replace(/^\d+\. /, '');

// hex #rrggbb + krycie 0..1 -> #rrggbbaa
export const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

document.documentElement.dataset.theme = currentTheme();
readTheme();
