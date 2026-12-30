// Radar i mapa w osobnych oknach przeglądarki (np. na drugim i trzecim monitorze).
// Panel nie jest kopiowany, tylko przenoszony do dokumentu nowego okna, razem z obsługą zdarzeń,
// więc nastawy, śledzone cele i widok mapy zostają. Cały kod nadal działa w oknie głównym.
// Każde okno rysuje swój panel we własnym requestAnimationFrame: przeglądarka wstrzymuje ten zegar
// w oknie zasłoniętym, więc radar i mapa nie mogą zależeć od zegara okna głównego.

import { currentTheme } from './theme.js';

const panels = {};      // rodzaj -> { el, mark, win, size, draw, onChange }
let onKey = null, idle = true;

// el = panel w oknie głównym; draw = rysowanie jednej klatki; onChange = po przeniesieniu w którąkolwiek stronę
export function definePanel(kind, el, { size, draw, onChange }) {
  const mark = document.createComment(kind);
  el.before(mark);                                     // tu panel wraca
  panels[kind] = { el, mark, win: null, size, draw, onChange };
  el.querySelectorAll('[data-win="toggle"]').forEach(b => b.onclick = () => { if (isOut(kind)) dock(kind); else open(kind); });
  el.querySelectorAll('[data-win="full"]').forEach(b => b.onclick = () => {
    const d = el.ownerDocument;
    if (d.fullscreenElement) d.exitFullscreen(); else d.documentElement.requestFullscreen?.()?.catch(() => { });
  });
}
export const isOut = kind => !!panels[kind].win;
export function focusPanel(kind) { panels[kind].win?.focus(); }
export function setWindowKeys(fn) { onKey = fn; }
// na ekranie ustawień okna zostają otwarte, ale zasłania je komunikat
export function setIdle(v) { idle = v; Object.values(panels).forEach(mark); }
function mark(p) {
  if (!p.win) return;
  p.win.document.body.classList.toggle('idle', idle);
  p.win.document.getElementById('winmsg').textContent = 'Symulacja nie trwa. Uruchom ją w oknie głównym.';
}

// false = przeglądarka zablokowała okno
let onBlocked = null;
export function setOnBlocked(fn) { onBlocked = fn; }
const posKey = kind => 'shipsim.okno.' + kind;
function open(kind) {
  const p = panels[kind];
  let g = null;
  try { g = JSON.parse(localStorage.getItem(posKey(kind))); } catch { }
  const [w, h] = g ? [g.w, g.h] : p.size;
  const f = `popup=yes,width=${w},height=${h}` + (g ? `,left=${g.x},top=${g.y}` : '');
  const win = window.open('okno.html?co=' + kind, 'shipsim-' + kind, f);
  if (!win) onBlocked?.();
}

// wywołuje okno.html, gdy jest gotowe
function attach(kind, win) {
  const p = panels[kind];
  if (!p) return false;
  if (p.win && p.win !== win && !p.win.closed) return false;      // panel jest już w innym oknie
  const doc = win.document;
  p.win = win;
  doc.getElementById('host').replaceChildren(doc.adoptNode(p.el));
  doc.documentElement.dataset.theme = currentTheme();
  doc.addEventListener('keydown', ev => onKey?.(ev));
  doc.addEventListener('pointerdown', () => document.dispatchEvent(new Event('pointerdown')));   // zamyka rozwinięte listy
  win.addEventListener('pagehide', () => {
    try { if (win.innerWidth > 0) localStorage.setItem(posKey(kind), JSON.stringify({ w: win.innerWidth, h: win.innerHeight, x: win.screenX, y: win.screenY })); } catch { }
    if (p.win === win) bringBack(p);
  });
  const loop = () => {
    if (p.win !== win) return;
    win.requestAnimationFrame(loop);
    p.draw();
  };
  win.requestAnimationFrame(loop);
  changed(p);
  return true;
}
function bringBack(p) {
  p.win = null;
  p.mark.after(document.adoptNode(p.el));
  changed(p);
}
function changed(p) {
  p.el.querySelectorAll('[data-win="toggle"]').forEach(b => {
    b.textContent = p.win ? '↩ Do okna głównego' : '⧉ Osobne okno';
    b.title = p.win ? 'Przenieś z powrotem do okna głównego' : 'Otwórz w osobnym oknie, które można przenieść na inny monitor';
  });
  mark(p); p.onChange?.(!!p.win);
}
export function dock(kind) { const p = panels[kind], w = p.win; if (!w) return; bringBack(p); w.close(); }
// zabezpieczenie, gdyby okno zniknęło bez zdarzenia pagehide
export function checkClosed() { for (const p of Object.values(panels)) if (p.win?.closed) bringBack(p); }

addEventListener('shipsim-theme', () => { for (const p of Object.values(panels)) if (p.win) p.win.document.documentElement.dataset.theme = currentTheme(); });
addEventListener('shipsim-quit', () => Object.keys(panels).forEach(dock));
// udostępniane dopiero, gdy panele są gotowe
export function publishWindows() { window.__shipsimWindows = { attach }; }
