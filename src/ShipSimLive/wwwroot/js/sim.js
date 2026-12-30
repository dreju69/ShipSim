// Łączność z serwerem (fizyka w C#): stan 10 razy na sekundę, nastawy, środowisko.
// Między odczytami położenie jest przewidywane z prędkości, żeby obraz 3D i radar płynęły równo.

import { KN, D2R, wrap360 } from './geo.js';

// Program uruchomiony z gotowej paczki: pełna ścieżka nagrań i przycisk zakończenia (jeśli jest na stronie).
export async function initApp() {
  try {
    const a = await (await fetch('/api/app', { cache: 'no-store' })).json();
    showRecDir(a);
    if (!a.packaged) return;
    const btn = document.getElementById('quitBtn');
    if (!btn) return;
    btn.hidden = false;
    btn.onclick = async () => {
      btn.disabled = true;
      let saved;
      try {
        let res = await post('/api/quit', { quit: true });
        if (res.status === 500) {
          const err = (await res.json()).error;
          if (!confirm(err + '\n\nZakończyć program mimo to? Nagranie w toku przepadnie.')) { btn.disabled = false; return; }
          res = await post('/api/quit', { quit: true, force: true });
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        saved = await res.json();
      } catch (e) { btn.disabled = false; return; }
      const end = document.createElement('div');
      end.className = 'app-ended';
      end.textContent = 'Program ShipSim został zakończony. Możesz zamknąć tę kartę.'
        + (saved.file ? ` Nagranie zapisano: ${saved.recDir} → ${saved.file}` : '');
      document.body.append(end);
      dispatchEvent(new Event('shipsim-quit'));          // zamyka osobne okna radaru i mapy
    };
  } catch (e) { /* starszy serwer bez /api/app */ }
}

// Folder nagrań i ewentualne wyjaśnienie, dlaczego nie jest to folder programu.
// Dopóki system czeka na zgodę użytkownika na zapis obok programu, stan sprawdza się ponownie.
function showRecDir(a) {
  document.querySelectorAll('.recDir').forEach(el => { el.textContent = a.recDir; });
  document.querySelectorAll('.recNote').forEach(el => {
    el.textContent = a.recPending ? 'Czekam na zgodę systemu na zapis w folderze programu. Jeśli jej nie będzie, nagrania trafią do folderu podanego wyżej.' : a.recNote;
  });
  if (a.recPending) setTimeout(async () => {
    try { showRecDir(await (await fetch('/api/app', { cache: 'no-store' })).json()); } catch (e) { /* program zakończony */ }
  }, 1500);
}

export const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

export const sim = {
  ship: { loa: 333, b: 58, lpp: 320, draught: 20.8, maxSpeedKn: 15.5, asternSpeedKn: 8, maxRpm: 80, maxRudderDeg: 35, name: '' },
  st: null,            // ostatni stan z serwera
  at: 0,               // performance.now() odczytu
  online: false,
  listeners: new Set(),
};
export const onState = fn => sim.listeners.add(fn);

export async function loadShip() {
  const r = await fetch('/api/ship', { cache: 'no-store' });
  sim.ship = await r.json();
  return sim.ship;
}

// Odczyt stanu, który minął się z nową nastawą, jest pomijany – inaczej na chwilę wracałby poprzedni tryb steru.
let orderSeq = 0, ordersPending = 0;
let polling = false, polledAt = 0;

async function poll() {
  if (polling) return;
  polling = true;
  try {
    const seq = orderSeq, busy = ordersPending > 0;
    const r = await fetch('/api/state', { cache: 'no-store' });
    const st = await r.json(); sim.online = true;
    if (!busy && seq === orderSeq) {
      sim.st = st; sim.at = performance.now();
      sim.listeners.forEach(fn => fn(sim.st));
    }
  } catch { sim.online = false; }
  polling = false; polledAt = performance.now();
}
export async function startPolling() { await poll(); setTimeout(startPolling, 100); }
// Przeglądarka spowalnia setTimeout w zasłoniętym oknie; wtedy odczyt pogania klatka z osobnego okna radaru lub mapy.
export function keepPolling() { if (performance.now() - polledAt > 150) poll(); }

// Pozycja przewidziana na chwilę bieżącą (n, e w m; hdg w °; t w s czasu symulacji).
export function pose() {
  const s = sim.st;
  if (!s) return { n: 0, e: 0, hdg: 0, t: 0, cog: 0, sog: 0 };
  const dt = s.running ? Math.min(0.5, (performance.now() - sim.at) / 1000) * s.timeScale : 0;
  const v = s.sog * KN;
  return {
    n: s.x + v * Math.cos(s.cog * D2R) * dt,
    e: s.y + v * Math.sin(s.cog * D2R) * dt,
    hdg: wrap360(s.hdg + s.rot / 60 * dt),
    t: s.t + dt, cog: s.cog, sog: s.sog,
    roll: s.rollDeg || 0, pitch: s.pitchDeg || 0, heave: s.heaveM || 0,
  };
}

export async function orders(o) {
  orderSeq++; ordersPending++;
  try { return await post('/api/orders', o); } finally { ordersPending--; }
}
export const env = o => post('/api/env', o);
export const run = o => post('/api/sim', o);
