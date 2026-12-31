// Planowanie trasy na mapie i włączanie track control.
// Punkty zwrotu są zapisane jako szerokość i długość (localStorage), więc trasa zostaje po nowym starcie.
// Kursy, odległości i łuki zwrotów liczy program (/api/route/plan) – te same, po których potem prowadzi statek.

import { toNE, NM, KN, wrap360, fx, brgDist } from './geo.js';
import { sim, post, pose } from './sim.js';

const KEY = 'shipsim.trasa', HIT = 12, MAX = 100;
const deg3 = v => { const [a, b] = wrap360(Math.round(v * 10) / 10).toFixed(1).split('.'); return `${a.padStart(3, '0')},${b}°`; };

export class RoutePlanner {
  constructor(chart, host, btn, notify) {
    this.chart = chart; this.host = host; this.btn = btn; this.notify = notify;
    this.pts = []; this.radius = null;                 // [szer., dł.]; promień [Mm], null = domyślny dla statku
    try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r) { this.pts = r.pts.filter(p => p.length === 2 && p.every(isFinite)); this.radius = r.radius > 0 ? r.radius : null; } } catch { }
    this.plan = null; this.error = ''; this.drawing = false; this.noteId = null;
    host.innerHTML = `
      <div class="rt-head"><b>TRASA</b><span class="sp"></span><button data-r="close" title="Zamknij panel (trasa zostaje)">✕</button></div>
      <div class="rt-btns"><button data-r="draw" title="Kliknięcia na mapie dodają punkty zwrotu">✎ Rysuj</button><button data-r="undo" title="Usuń ostatni punkt">↶ Cofnij</button><button data-r="clear">Wyczyść</button></div>
      <p class="note rt-hint"></p>
      <table class="rt-tab"><thead><tr><th>#</th><th>kurs</th><th>Mm</th><th>suma</th><th></th></tr></thead><tbody></tbody></table>
      <label class="rt-rad">Promień zwrotu (Mm) <input type="number" min="0.05" max="5" step="0.05"></label>
      <p class="note rt-warn"></p>
      <button data-r="track" class="rt-track" title="Track control: autopilot prowadzi statek po trasie (T)">▶ Płyń po trasie (TRACK)</button>
      <p class="note rt-state"></p>`;
    const q = s => host.querySelector(s);
    this.ui = { hint: q('.rt-hint'), body: q('tbody'), tab: q('table'), rad: q('input'), warn: q('.rt-warn'), track: q('.rt-track'), state: q('.rt-state'), draw: q('[data-r="draw"]') };
    host.addEventListener('click', ev => { const a = ev.target.closest('[data-r]')?.dataset.r; if (a) this.#act(a); });
    this.ui.body.addEventListener('pointerdown', ev => { const i = ev.target.dataset.del; if (i != null) this.#edit(() => this.pts.splice(+i, 1)); });
    this.ui.rad.onchange = () => { this.radius = Math.max(0.05, Math.min(5, +this.ui.rad.value || this.#defRadius())); this.ui.rad.blur(); this.#edit(() => { }); };
    btn.onclick = () => this.show(host.hidden);
    chart.tool = { down: (x, y, ev) => this.#down(x, y, ev), move: (x, y) => this.#move(x, y), up: () => this.#up(), menu: (x, y) => this.#menu(x, y) };
    chart.onClick = (lat, lon) => { if (this.drawing) this.#add(lat, lon); };
  }

  show(on) { this.host.hidden = !on; this.btn.classList.toggle('on', on); this.drawing = on && (!this.pts.length || this.drawing); this.#render(); }

  // Domyślnie 5 długości statku: autopilot mieści się w takim zwrocie z zapasem steru.
  #defRadius() { return Math.max(0.1, Math.ceil(sim.ship.lpp * 5 / NM / 0.05) * 0.05); }
  get radiusM() { return (this.radius || this.#defRadius()) * NM; }
  #ne() { return this.pts.map(([la, lo]) => toNE(la, lo)); }

  // nowy start albo inny statek: nowy początek układu i promień domyślny
  refresh() { this.noteId = null; this.#replan(); }

  #act(a) {
    if (a === 'close') this.show(false);
    else if (a === 'draw') { this.drawing = !this.drawing; this.#render(); }
    else if (a === 'undo') this.#edit(() => this.pts.pop());
    else if (a === 'clear') this.#edit(() => { this.pts = []; this.drawing = true; });
    else if (a === 'track') this.toggleTrack();
  }

  #edit(fn) {
    fn();
    try { localStorage.setItem(KEY, JSON.stringify({ pts: this.pts, radius: this.radius })); } catch { }
    this.#replan(true);
  }

  // Zapytania idą po kolei, a liczy się ostatni układ punktów (przy przeciąganiu jest ich wiele).
  async #replan(edited = false) {
    this.edited ||= edited; this.stale = true;
    if (this.pts.length < 2) this.plan = null;
    this.chart.dirty = true; this.#render();
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.stale) {
        this.stale = false;
        if (this.pts.length < 2) { this.plan = null; this.error = ''; continue; }
        const r = await post('/api/route/plan', { points: this.#ne(), radiusM: this.radiusM }), j = await r.json();
        this.plan = r.ok ? j : null; this.error = r.ok ? '' : j.error;
      }
      if (this.edited && this.grab == null) {
        this.edited = false;
        if (sim.st?.track.on) await this.#engage();              // zmiana trasy w trakcie płynięcia
      }
    } catch { this.error = 'Brak odpowiedzi programu ShipSim.'; }
    this.busy = false; this.chart.dirty = true; this.#render();
    if (this.stale) this.#replan();
  }

  async #engage() {
    if (this.pts.length < 2) { await post('/api/track', { on: false }); this.notify('TRACK wyłączony: trasa ma mniej niż 2 punkty. Autopilot trzyma kurs.', 8000); return; }
    const r = await post('/api/track', { on: true, points: this.#ne(), radiusM: this.radiusM });
    if (!r.ok) {
      const e = (await r.json()).error;
      if (sim.st?.track.on) await post('/api/track', { on: false });  // nie płynie dalej po trasie, której nie ma już na mapie
      this.notify(e, 8000);
    }
  }
  async toggleTrack() {
    if (!sim.st) return;
    try {
      if (sim.st.track.on) await post('/api/track', { on: false });
      else if (this.pts.length < 2) { this.show(true); this.drawing = true; this.#render(); this.notify('Najpierw narysuj trasę: kliknij na mapie co najmniej 2 punkty.', 6000); }
      else { this.drawing = false; await this.#engage(); this.#render(); }
    } catch { this.notify('Brak odpowiedzi programu ShipSim.', 8000); }
  }

  // ------------------------------------------------------------ mysz na mapie
  #hit(x, y) {
    let best = -1, bd = HIT;
    this.pts.forEach(([la, lo], i) => { const [px, py] = this.chart.project(la, lo), d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  #down(x, y, ev) {
    if (!this.drawing || ev.button) return false;
    const i = this.#hit(x, y);
    if (i < 0) return false;
    this.grab = i; return true;
  }
  #move(x, y) { this.pts[this.grab] = this.chart.unproject(x, y); this.moved = true; this.#replan(); }
  #up() { const m = this.moved; this.grab = null; this.moved = false; if (m) this.#edit(() => { }); }
  #menu(x, y) { const i = this.drawing ? this.#hit(x, y) : -1; if (i >= 0) this.#edit(() => this.pts.splice(i, 1)); return i >= 0; }
  #add(lat, lon) {
    if (this.pts.length >= MAX) { this.notify(`Trasa może mieć najwyżej ${MAX} punktów.`, 5000); return; }
    // kliknięcie w istniejący odcinek wstawia punkt pośrodku trasy
    const [x, y] = this.chart.project(lat, lon), S = this.pts.map(p => this.chart.project(...p));
    let at = this.pts.length;
    for (let i = 1; i < S.length; i++) {
      const [ax, ay] = S[i - 1], dx = S[i][0] - ax, dy = S[i][1] - ay, l2 = dx * dx + dy * dy, f = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : -1;
      if (f > 0 && f < 1 && Math.hypot(ax + f * dx - x, ay + f * dy - y) < 6) { at = i; break; }
    }
    this.#edit(() => this.pts.splice(at, 0, [lat, lon]));
  }

  // ------------------------------------------------------------ panel
  #render() {
    const U = this.ui, n = this.pts.length, W = this.plan?.wps;
    U.draw.classList.toggle('on', this.drawing);
    this.chart.cv.classList.toggle('plan', this.drawing);
    if (this.host.hidden) return;
    U.hint.textContent = this.drawing ? 'Klikaj na mapie, aby dodawać punkty. Punkt można przeciągnąć, prawy przycisk myszy go usuwa, a kliknięcie w linię wstawia nowy.' : n ? 'Kliknij „Rysuj”, aby zmienić trasę.' : '';
    U.tab.hidden = !n;
    let sum = 0;
    U.body.innerHTML = this.pts.map((_, i) => {
      const w = i && W && W.length === n ? W[i] : null; if (w) sum += w.dist;
      return `<tr data-wp="${i}"><td>${i + 1}</td><td>${w ? deg3(w.course) : ''}</td><td>${w ? fx(w.dist / NM, 2) : ''}</td><td>${w ? fx(sum / NM, 2) : ''}</td><td><button data-del="${i}" title="Usuń punkt ${i + 1}">×</button></td></tr>`;
    }).join('');
    if (U.rad.ownerDocument.activeElement !== U.rad) U.rad.value = (this.radius || this.#defRadius()).toFixed(2);
    const tight = (W || []).map((w, i) => w.tight ? i + 1 : 0).filter(Boolean);
    U.warn.textContent = this.error || (tight.length ? `Zwrot za ciasny dla tego statku w punkcie ${tight.join(', ')}: statek zejdzie z trasy. Zwiększ promień albo wydłuż odcinki.` : '');
    this.state(sim.st);
  }

  // stan track control, 10 razy na sekundę
  state(st) {
    if (!st?.track) return;
    const t = st.track, U = this.ui;
    if (this.noteId === null) this.noteId = t.noteId;
    else if (t.noteId !== this.noteId) { this.noteId = t.noteId; if (t.note) this.notify(t.note, 12000); }
    if (this.host.hidden) return;
    const set = (el, s) => { if (el.textContent !== s) el.textContent = s; };
    set(U.track, t.on ? '■ Wyłącz TRACK' : '▶ Płyń po trasie (TRACK)');
    U.track.classList.toggle('on', t.on);
    U.body.querySelectorAll('tr').forEach(r => r.classList.toggle('act', t.on && +r.dataset.wp === t.nextWp));
    let s = '';
    if (t.on) {
      const h = st.sog > 0.5 ? t.remaining / (st.sog * KN) / 3600 : null, hm = h == null ? '–' : `${Math.floor(h)} h ${String(Math.floor(h * 60) % 60).padStart(2, '0')} min`;
      const side = Math.abs(t.xte) < 0.5 ? 'na trasie' : `${fx(Math.abs(t.xte), 0)} m w ${t.xte > 0 ? 'prawo' : 'lewo'}`;
      s = `${t.turning ? 'Zwrot w punkcie' : t.direct ? 'Dojście do punktu' : 'Do punktu'} ${t.nextWp + 1}` + (t.turning ? '' : `: ${fx(t.toWp / NM, 2)} Mm`)
        + (t.toTurn >= 0 ? `, początek zwrotu za ${fx(t.toTurn / NM, 2)} Mm` : '') + `. Odchylenie: ${side}. Do końca ${fx(t.remaining / NM, 1)} Mm, ok. ${hm}.`;
    } else if (this.pts.length > 1) s = 'Prędkość ustawiasz telegrafem. Ruch sterem, suwakiem albo zmiana kursu wyłącza TRACK.';
    set(U.state, s);
  }

  // ------------------------------------------------------------ rysunek na mapie
  draw(ctx, ch, dark) {
    const n = this.pts.length; if (!n || (this.host.hidden && !sim.st?.track.on && !this.plan)) return;
    const col = dark ? '#ff7ad9' : '#b3129a', halo = dark ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.85)', t = sim.st?.track;
    const S = this.pts.map(p => ch.project(...p)), W = this.plan?.wps, live = W && W.length === n && !this.stale;
    // proste między punktami i droga z łukami
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash(live ? [3, 4] : []);
    ctx.beginPath(); S.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]);
    if (live) ch.lineNE(ctx, this.plan.path, col, 2.2);
    if (t?.on && t.direct) {                             // dojście do trasy
      const o = pose(); ctx.setLineDash([8, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...ch.projectNE(o.n, o.e)); ctx.lineTo(...S[Math.min(t.nextWp, n - 1)]); ctx.stroke(); ctx.setLineDash([]);
    }
    // opis odcinka: kurs i odległość, wzdłuż linii, zawsze czytelny
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    const NE = this.#ne();
    for (let i = 1; i < n; i++) {
      const [b, d] = brgDist(...NE[i - 1], ...NE[i]), [ax, ay] = S[i - 1], [bx, by] = S[i], len = Math.hypot(bx - ax, by - ay);
      const act = t?.on && t.nextWp === i && !t.direct;
      ctx.font = `${act ? '700' : '600'} 12px system-ui`;
      const txt = `${deg3(b)}  ${fx(d / NM, 2)} Mm`;
      if (len < ctx.measureText(txt).width + 24) continue;
      let a = Math.atan2(by - ay, bx - ax); if (a > Math.PI / 2 || a <= -Math.PI / 2) a += Math.PI;
      ctx.save(); ctx.translate((ax + bx) / 2, (ay + by) / 2); ctx.rotate(a);
      ctx.strokeStyle = halo; ctx.lineWidth = 3.5; ctx.strokeText(txt, 0, -6); ctx.fillStyle = col; ctx.fillText(txt, 0, -6);
      ctx.restore();
    }
    // punkty zwrotu
    ctx.font = '700 11px system-ui';
    S.forEach(([x, y], i) => {
      const act = t?.on && t.nextWp === i;
      ctx.beginPath(); ctx.arc(x, y, act ? 7 : 5.5, 0, 7); ctx.fillStyle = act ? col : halo; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = halo; ctx.lineWidth = 3; ctx.strokeText(String(i + 1), x + 13, y + 14); ctx.fillStyle = col; ctx.fillText(String(i + 1), x + 13, y + 14);
    });
    ctx.restore();
  }
}
