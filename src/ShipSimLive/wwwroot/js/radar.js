// Symulator radaru z ARPA.
// Echa lądu powstają z maski OSM (linia brzegowa mocno, wnętrze lądu słabnie z głębokością, zabudowa
// i las dają więcej echa), cele: statki z ruchu, pławy z OpenStreetMap. Do tego szum odbiornika,
// zakłócenia od fal (zależne od stanu morza, tłumione regulatorem SEA) i od opadów (RAIN).
// Obraz jest stabilizowany względem północy; "dziób u góry" tylko obraca wyświetlanie.
// Antena obraca się w czasie rzeczywistym (24 obr/min), niezależnie od przyspieszenia symulacji.

import { D2R, R2D, NM, KN, wrap360, wrap180, fx, brgDist } from './geo.js';
import { maskNE, CLS } from './tiles.js';
import { traffic, cpa, velNE } from './traffic.js';
import { marks } from './seamarks.js';
import { T as TC, alpha } from './theme.js';

const RANGES = [0.25, 0.5, 0.75, 1.5, 3, 6, 12, 24];
const RINGS = [0.05, 0.1, 0.25, 0.25, 0.5, 1, 2, 4];
const SPOKES = 1024, ROT_S = 2.5, TAU = 3.2;
// Rozdzielczość obrazu echa (kwadrat px × px) i liczba komórek odległości zależą od wielkości ekranu radaru.
const resFor = size => size <= 520 ? [512, 256] : size <= 800 ? [800, 512] : [1024, 512];
const MIN_EXT = 256;            // najmniejsze echo celu: 1/256 zakresu

// opis znaku z OpenStreetMap pod wierszem tabeli (nazwy z mapy to obcy tekst, więc idą przez esc)
const KIND = { buoy: 'pława', beacon: 'stawa', light: 'światło', lighthouse: 'latarnia' };
const markLabel = m => KIND[m.kind] + (m.name ? ' ' + m.name : '');
const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

export class Radar {
  constructor(root, getOwn) {
    this.root = root; this.getOwn = getOwn;
    this.ri = 3; this.orient = 'H UP'; this.vectMin = 6; this.trueVec = true; this.ais = true; this.trails = 0;
    this.cpaLim = 0.5; this.gain = 0.6; this.sea = 0.5; this.rain = 0.2;
    this.seaState = 2; this.rainAmt = 0;
    this.ebl = [{ on: false, b: 30 }, { on: false, b: 300 }]; this.vrm = [{ on: false, r: 0.5 }, { on: false, r: 1 }];
    this.sel = null;              // 'e0','e1','v0','v1' – element sterowany myszą
    this.arpa = []; this.nextId = 1;      // cel: { id, s: statek albo znak, kind: 'ship' | 'mark', ... }
    this.refs = []; this.nextRef = 1; this.placing = false;   // ręczne punkty odniesienia { id, n, e }
    this.stamp = new Float32Array(SPOKES).fill(-1e9);
    this.ui = 1;                  // powiększenie opisów i symboli
    this.ant = 0; this.lastT = performance.now() / 1000;
    this.#build();
    this.#resolution(512, 256);
    this.pal = new Uint32Array(256);
    this.#palette();
    addEventListener('shipsim-theme', () => this.#palette());
  }

  // paleta ech: tło ekranu z bieżącego zestawu kolorów, echa zawsze bursztynowe
  #palette() {
    const [r0, g0, b0] = (TC.radbg || '6,15,12').split(',').map(Number);
    for (let i = 0; i < 256; i++) {
      const v = i / 255, lo = Math.min(1, v * 1.8), hi = Math.max(0, (v - 0.55) / 0.45);
      const r = r0 + (225 - r0) * lo + 30 * hi, g = g0 + (125 - g0) * lo + 110 * hi, b = b0 + (25 - b0) * lo + 90 * hi;
      this.pal[i] = (255 << 24) | (Math.round(Math.min(255, b)) << 16) | (Math.round(Math.min(255, g)) << 8) | Math.round(Math.min(255, r));
    }
  }

  get range() { return RANGES[this.ri]; }
  get maskZ() { return this.range >= 6 ? 11 : 13; }

  #build() {
    this.root.innerHTML = `
      <div class="rad-head drag"><span>RADAR</span> <b class="rad-rng"></b> <span class="rad-mode"></span><span class="sp"></span>
        <button class="mini" data-win="toggle">⧉ Osobne okno</button><button class="mini only-win" data-win="full" title="Pełny ekran">⛶</button>
        <button class="mini rad-min" title="Zwiń">▾</button></div>
      <div class="rad-body">
        <div class="rad-scope"><canvas class="rad-echo" ></canvas><canvas class="rad-ovl"></canvas></div>
        <div class="rad-side">
        <div class="rad-ctl">
          <button data-a="rng-">−</button><b class="rad-rng2"></b><button data-a="rng+">+</button>
          <button data-a="orient"></button><button data-a="clr" title="Usuń cele ARPA">CLR</button>
          <button data-a="e0">EBL1</button><button data-a="v0">VRM1</button><button data-a="e1">EBL2</button><button data-a="v1">VRM2</button>
          <button data-a="ais"></button><button data-a="vect"></button><button data-a="tv"></button><button data-a="cpa"></button>
          <button data-a="trails"></button>
          <button data-a="ref" title="Punkt odniesienia: kliknij, a potem wskaż na radarze np. cypel albo główkę falochronu">PKT LĄD</button>
        </div>
        <div class="rad-sliders">
          <label>GAIN <input type="range" min="0" max="1" step="0.01" data-s="gain"></label>
          <label>SEA <input type="range" min="0" max="1" step="0.01" data-s="sea"></label>
          <label>RAIN <input type="range" min="0" max="1" step="0.01" data-s="rain"></label>
        </div>
        <div class="rad-alarm"></div>
        <table class="rad-tgt"><thead><tr><th>#</th><th>NAM</th><th>ODL</th><th>COG</th><th>SOG</th><th>CPA</th><th>TCPA</th><th></th></tr></thead><tbody></tbody></table>
        <div class="rad-hint">Kliknij echo statku, pławy, stawy albo latarni, aby je śledzić (ARPA). PKT LĄD: kliknij przycisk, potem miejsce na brzegu. EBL/VRM: kliknij przycisk, potem przeciągnij po ekranie.</div>
        </div>
      </div>`;
    const q = s => this.root.querySelector(s);
    this.echo = q('.rad-echo'); this.ectx = this.echo.getContext('2d');
    this.ovl = q('.rad-ovl'); this.octx = this.ovl.getContext('2d');
    this.scope = q('.rad-scope');
    this.root.querySelectorAll('[data-s]').forEach(el => { el.value = this[el.dataset.s]; el.oninput = () => { this[el.dataset.s] = +el.value; }; });
    this.root.querySelectorAll('[data-a]').forEach(el => el.onclick = () => this.#act(el.dataset.a));
    q('.rad-min').onclick = () => this.root.classList.toggle('collapsed');
    // tabela rysuje się co pół sekundy, więc usuwanie działa od razu na wciśnięcie, a nie na kliknięcie
    q('.rad-tgt').addEventListener('pointerdown', ev => {
      const k = ev.target.dataset.del; if (!k) return;
      if (k[0] === 'R') this.refs = this.refs.filter(p => 'R' + p.id !== k); else this.arpa = this.arpa.filter(a => String(a.id) !== k);
      this._tblT = 0;
    });
    this.#labels();

    let drag = null;
    const pos = ev => { const r = this.ovl.getBoundingClientRect(); return [ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2, Math.min(r.width, r.height) / 2]; };
    this.ovl.addEventListener('pointerdown', ev => { drag = { moved: false, p: pos(ev) }; this.ovl.setPointerCapture(ev.pointerId); });
    this.ovl.addEventListener('pointermove', ev => {
      const [x, y, R] = pos(ev);
      this.cursor = [x, y, R];
      if (drag && this.sel && !this.placing && (drag.moved || Math.hypot(x - drag.p[0], y - drag.p[1]) > 3)) { drag.moved = true; this.#setSel(x, y, R); }
    });
    this.ovl.addEventListener('pointerup', ev => {
      const [x, y, R] = pos(ev);
      if (drag && !drag.moved && this.placing) this.#placeRef(x, y, R);
      else if (drag && !drag.moved) { if (!this.#acquire(x, y, R) && this.sel) this.#setSel(x, y, R); }
      drag = null;
    });
    this.ovl.addEventListener('pointerleave', () => { this.cursor = null; });
    this.ovl.addEventListener('wheel', ev => { ev.preventDefault(); this.#act(ev.deltaY > 0 ? 'rng+' : 'rng-'); }, { passive: false });
  }

  #labels() {
    const q = s => this.root.querySelector(s);
    q('.rad-rng').textContent = fx(this.range, this.range < 1 ? 2 : 1) + ' NM';
    q('.rad-rng2').textContent = fx(this.range, this.range < 1 ? 2 : 1) + ' NM';
    q('.rad-mode').textContent = '· ' + this.orient;
    const set = (a, t, on) => { const b = this.root.querySelector(`[data-a="${a}"]`); b.textContent = t; b.classList.toggle('on', !!on); };
    set('orient', this.orient);
    set('ais', this.ais ? 'AIS ON' : 'AIS OFF', this.ais);
    set('vect', `VECT ${this.vectMin}m`);
    set('tv', this.trueVec ? 'TRUE' : 'REL');
    set('cpa', `CPA ${fx(this.cpaLim, 1)}`);
    set('trails', this.trails ? `TRAILS ${this.trails}m` : 'TRAILS OFF', this.trails);
    this.root.querySelector('[data-a="ref"]').classList.toggle('sel', this.placing);
    ['e0', 'e1', 'v0', 'v1'].forEach(k => {
      const it = k[0] === 'e' ? this.ebl[+k[1]] : this.vrm[+k[1]];
      const b = this.root.querySelector(`[data-a="${k}"]`); b.classList.toggle('on', it.on); b.classList.toggle('sel', this.sel === k);
    });
  }

  #act(a) {
    const cyc = (arr, v) => arr[(arr.indexOf(v) + 1) % arr.length];
    if (a === 'rng+') this.ri = Math.min(RANGES.length - 1, this.ri + 1);
    else if (a === 'rng-') this.ri = Math.max(0, this.ri - 1);
    else if (a === 'orient') this.orient = cyc(['H UP', 'N UP', 'C UP'], this.orient);
    else if (a === 'ais') this.ais = !this.ais;
    else if (a === 'vect') this.vectMin = cyc([3, 6, 12, 24], this.vectMin);
    else if (a === 'tv') this.trueVec = !this.trueVec;
    else if (a === 'cpa') this.cpaLim = cyc([0.1, 0.2, 0.5, 1, 2], this.cpaLim);
    else if (a === 'trails') this.trails = cyc([0, 3, 6, 12], this.trails);
    else if (a === 'clr') { this.arpa = []; this.refs = []; this.placing = false; }
    else if (a === 'ref') this.placing = !this.placing;
    else if (/^[ev]\d$/.test(a)) {
      const it = a[0] === 'e' ? this.ebl[+a[1]] : this.vrm[+a[1]];
      if (this.sel === a) { it.on = false; this.sel = null; } else { it.on = true; this.sel = a; }
    }
    if (a.startsWith('rng')) { this.buf.fill(0); }
    this.#labels();
  }

  // obrót wyświetlania [°]: namiar rzeczywisty, który jest u góry ekranu
  upBrg(own) { return this.orient === 'N UP' ? 0 : this.orient === 'H UP' ? own.hdg : (this.cUp ?? own.hdg); }

  #setSel(x, y, R) {
    const own = this.getOwn(); if (!own) return;
    const b = wrap360(Math.atan2(x, -y) * R2D + this.upBrg(own)), r = Math.hypot(x, y) / R * this.range;
    if (this.sel[0] === 'e') this.ebl[+this.sel[1]].b = b; else this.vrm[+this.sel[1]].r = Math.min(this.range, r);
  }

  // punkt na lądzie (albo gdziekolwiek): stałe miejsce wskazane na ekranie
  #placeRef(x, y, R) {
    const own = this.getOwn(), d = Math.hypot(x, y) / R * this.range * NM; if (!own || Math.hypot(x, y) > R) return;
    const b = Math.atan2(x, -y) + this.upBrg(own) * D2R;
    this.refs.push({ id: this.nextRef++, n: own.n + d * Math.cos(b), e: own.e + d * Math.sin(b) });
    this.placing = false; this._tblT = 0; this.#labels();
  }

  // nowy przebieg: cele i punkty z poprzedniego nie mają już sensu
  reset() { this.arpa = []; this.refs = []; this.nextId = this.nextRef = 1; this.placing = false; this._tblT = 0; this.#labels(); }

  #acquire(x, y, R) {
    const own = this.getOwn(); if (!own) return false;
    const up = this.upBrg(own) * D2R, scale = R / (this.range * NM);
    let best = null, kind = '', bd = 14 * this.ui;
    for (const [list, k] of [[traffic.ships, 'ship'], [marks, 'mark']]) for (const s of list) {
      if (s.n == null) continue;
      const dn = s.n - own.n, de = s.e - own.e;
      const a = Math.atan2(de, dn) - up, d = Math.hypot(dn, de) * scale;
      const px = Math.sin(a) * d, py = -Math.cos(a) * d, dd = Math.hypot(px - x, py - y);
      if (dd < bd && d <= R) { bd = dd; best = s; kind = k; }
    }
    if (!best) return false;
    if (!this.arpa.find(t => t.s === best)) this.arpa.push({ id: this.nextId++, s: best, kind, samples: [], vn: 0, ve: 0, lastPlot: -1 });
    return true;
  }

  // ------------------------------------------------------------ LUT: piksel -> (kierunek, odległość)
  #resolution(PX, BINS) {
    const old = this.buf, ob = this.bins;
    this.px = PX; this.bins = BINS;
    this.buf = new Uint8Array(SPOKES * BINS);
    if (old) for (let k = 0; k < SPOKES; k++) for (let i = 0; i < BINS; i++) this.buf[k * BINS + i] = old[k * ob + Math.floor(i * ob / BINS)];   // obraz zostaje
    this.echo.width = this.echo.height = PX;
    this.img = this.ectx.createImageData(PX, PX); this.u32 = new Uint32Array(this.img.data.buffer);
    this.#lut();
  }

  // Dopasowanie do miejsca: koło echa wypełnia krótszy bok, opisy i symbole rosną na dużym ekranie.
  #fit() {
    const W = this.ovl.clientWidth, H = this.ovl.clientHeight, S = Math.min(W, H);
    if (S < 20 || (W === this.fitW && H === this.fitH)) return;
    this.fitW = W; this.fitH = H;
    this.ui = Math.max(1, Math.min(2.2, S / 620));
    Object.assign(this.echo.style, { width: S + 'px', height: S + 'px', left: this.ovl.offsetLeft + (W - S) / 2 + 'px', top: this.ovl.offsetTop + (H - S) / 2 + 'px' });
    const [px, bins] = resFor(S);
    if (px !== this.px || bins !== this.bins) this.#resolution(px, bins);
  }

  #lut() {
    const PX = this.px, BINS = this.bins;
    this.lutA = new Int16Array(PX * PX); this.lutB = new Int16Array(PX * PX);
    const c = PX / 2;
    for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, r = Math.hypot(dx, dy) / c;
      const i = y * PX + x;
      if (r >= 1) { this.lutB[i] = -1; continue; }
      this.lutB[i] = Math.min(BINS - 1, Math.floor(r * BINS));
      this.lutA[i] = Math.floor(wrap360(Math.atan2(dx, -dy) * R2D) / 360 * SPOKES) % SPOKES;
    }
  }

  // ------------------------------------------------------------ jeden promień anteny
  #spoke(k, own, tgts, now) {
    const BINS = this.bins;
    const brg = (k + 0.5) / SPOKES * 360, cb = Math.cos(brg * D2R), sb = Math.sin(brg * D2R);
    const binM = this.range * NM / BINS, base = k * BINS;
    const g = 0.35 + this.gain * 1.6;
    const seaRange = (0.1 + this.seaState * 0.09) * NM;
    let inLand = 0, landDepth = 0, shadow = 1;
    for (let i = 0; i < BINS; i++) {
      const r = (i + 0.5) * binM;
      let v = 0;
      // ląd
      const c = (i & 1) && binM < 20 ? -1 : maskNE(own.n + r * cb, own.e + r * sb, this.maskZ);
      const land = c === -1 ? inLand : (c !== CLS.WATER && c !== CLS.NONE);
      if (land) {
        if (!inLand) { landDepth = 0; v = 0.95 * shadow; }
        else {
          landDepth += binM;
          const kind = c === CLS.BUILT ? 0.8 : c === CLS.FOREST ? 0.55 : 0.3;
          v = shadow * (kind * Math.exp(-landDepth / 700) + 0.15 * kind) * (0.6 + 0.8 * Math.random());
        }
        inLand = 1;
      } else {
        if (inLand && landDepth > 150) shadow *= 0.45;
        inLand = 0;
      }
      // fale
      if (this.seaState > 0) {
        const ex = Math.exp(-r / seaRange);
        const sc = (0.3 + this.seaState / 6) * ex * (Math.random() ** 4) * 1.7;
        v += Math.max(0, sc - this.sea * ex * 0.8);
      }
      // opady
      if (this.rainAmt > 0) v += Math.max(0, this.rainAmt * Math.random() * 0.7 - this.rain * 0.6);
      v += Math.random() * 0.08;                            // szum odbiornika
      v *= g;
      this.buf[base + i] = v < 0.32 ? 0 : Math.min(255, v * 200);
    }
    // cele punktowe
    for (const t of tgts) {
      const da = Math.abs(wrap180(brg - t.b));
      if (da > t.ha + 0.9) continue;
      const i0 = Math.max(0, Math.floor((t.r - t.ext) / binM)), i1 = Math.min(BINS - 1, Math.ceil((t.r + t.ext) / binM));
      const fall = da > t.ha ? 1 - (da - t.ha) / 0.9 : 1;
      for (let i = i0; i <= i1; i++) {
        const v = Math.min(255, t.s * fall * 230 * g * (0.8 + 0.4 * Math.random()));
        if (v > this.buf[base + i]) this.buf[base + i] = v;
      }
    }
    this.stamp[k] = now;
  }

  // ------------------------------------------------------------ ramka
  frame(own, st) {
    const now = performance.now() / 1000, dt = Math.min(0.25, now - this.lastT);
    this.lastT = now;
    if (!own) return;
    this.#fit();
    const BINS = this.bins;
    const rngM = this.range * NM;
    // cele w zasięgu
    const tgts = [];
    const addT = (n, e, size, s) => {
      const [b, r] = brgDist(own.n, own.e, n, e);
      if (r > rngM || r < 15) return;
      tgts.push({ b, r, ha: Math.atan2(size / 2, r) * R2D, ext: Math.max(size / 2, rngM / MIN_EXT), s });
    };
    for (const s of traffic.ships) addT(s.n, s.e, s.L * 0.7, Math.min(1, 0.45 + s.L / 300));
    for (const m of marks) if (m.n != null) addT(m.n, m.e, 6, m.kind === 'lighthouse' ? 0.9 : 0.55);

    // obrót anteny
    const a0 = this.ant, a1 = a0 + dt / ROT_S * SPOKES;
    for (let k = Math.floor(a0); k < Math.floor(a1); k++) this.#spoke(((k % SPOKES) + SPOKES) % SPOKES, own, tgts, now);
    this.ant = a1 % SPOKES;
    this.#plotArpa(own, st);

    // obraz echa
    const up = this.upBrg(own), off = Math.round(up / 360 * SPOKES);
    const u32 = this.u32, buf = this.buf, stamp = this.stamp, lutA = this.lutA, lutB = this.lutB, pal = this.pal;
    const fade = new Float32Array(SPOKES);
    for (let k = 0; k < SPOKES; k++) fade[k] = Math.exp(-(now - stamp[k]) / TAU);
    const bg = this.pal[0];
    for (let p = 0; p < u32.length; p++) {
      const b = lutB[p];
      if (b < 0) { u32[p] = 0; continue; }
      const k = (lutA[p] + off) % SPOKES;
      const v = buf[k * BINS + b] * fade[k];
      u32[p] = v < 6 ? bg : pal[v > 255 ? 255 : v | 0];
    }
    this.ectx.putImageData(this.img, 0, 0);
    this.#overlay(own, st, up);
  }

  // ARPA: pomiar położenia raz na obrót anteny, prędkość z regresji z ostatnich 90 s
  #plotArpa(own, st) {
    const t = own.t;
    for (const a of this.arpa) {
      const s = a.s;
      if (a.kind === 'ship' && !traffic.ships.includes(s)) { a.lost = true; continue; }
      const [, r] = brgDist(own.n, own.e, s.n, s.e);
      if (r > this.range * NM * 1.05 && r > 3 * NM) { a.lost = true; }
      if (performance.now() / 1000 - (a.lastPlot || 0) < ROT_S) continue;
      a.lastPlot = performance.now() / 1000;
      const sig = 8 + r * 0.004;
      const nz = () => (Math.random() + Math.random() + Math.random() - 1.5) * sig;
      a.samples.push([t, s.n + nz(), s.e + nz()]);
      while (a.samples.length > 2 && t - a.samples[0][0] > 90) a.samples.shift();
      const S = a.samples, m = S.length;
      if (m >= 3 && S[m - 1][0] - S[0][0] > 5) {
        let st_ = 0, sn = 0, se = 0, stt = 0, stn = 0, ste = 0;
        for (const [tt, nn, ee] of S) { st_ += tt; sn += nn; se += ee; stt += tt * tt; stn += tt * nn; ste += tt * ee; }
        const den = m * stt - st_ * st_;
        if (den > 1e-6) { a.vn = (m * stn - st_ * sn) / den; a.ve = (m * ste - st_ * se) / den; }
        const tm = st_ / m; a.n = sn / m + a.vn * (t - tm); a.e = se / m + a.ve * (t - tm);
      } else { a.n = s.n; a.e = s.e; }
      a.age = S[m - 1][0] - S[0][0];
    }
    this.arpa = this.arpa.filter(a => !a.lost);
  }

  #overlay(own, st, up) {
    const cv = this.ovl, ctx = this.octx, dpr = (cv.ownerDocument.defaultView || window).devicePixelRatio || 1, k = this.ui;
    const cw = Math.round(cv.clientWidth * dpr), ch = Math.round(cv.clientHeight * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const W = cv.clientWidth / k, H = cv.clientHeight / k;              // jednostki rysunku: piksele ekranu / k
    ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0); ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2, sc = R / (this.range * NM);
    const scr = (brg, d) => { const a = (brg - up) * D2R; return [cx + Math.sin(a) * d * sc, cy - Math.cos(a) * d * sc]; };
    const scrNE = (n, e) => { const [b, d] = brgDist(own.n, own.e, n, e); return scr(b, d); };
    const col = TC.rad, dim = alpha(TC.rad, 0.35);
    ctx.lineWidth = 1; ctx.font = '10px ui-monospace, Menlo, monospace';
    // pierścienie
    ctx.strokeStyle = dim;
    const ring = RINGS[this.ri];
    for (let r = ring; r < this.range + 1e-6; r += ring) { ctx.beginPath(); ctx.arc(cx, cy, r * NM * sc, 0, 7); ctx.stroke(); }
    // skala namiarów
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let b = 0; b < 360; b += 5) {
      const a = (b - up) * D2R, l = b % 30 === 0 ? 9 : b % 10 === 0 ? 6 : 3;
      ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.lineTo(cx + Math.sin(a) * (R - l), cy - Math.cos(a) * (R - l)); ctx.stroke();
      if (b % 30 === 0) ctx.fillText(String(b).padStart(3, '0'), cx + Math.sin(a) * (R - 18), cy - Math.cos(a) * (R - 18));
    }
    // linia kursu i wektor własny
    const [hx, hy] = scr(own.hdg, this.range * NM);
    ctx.strokeStyle = '#eef7f0'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    if (this.trueVec && st) {
      const [vx, vy] = scr(st.cog, st.sog * KN * this.vectMin * 60);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(vx, vy); ctx.stroke();
    }
    // sylwetka własna
    const s1 = scr(own.hdg, 0), L = Math.max(8, 320 * sc);
    ctx.save(); ctx.translate(s1[0], s1[1]); ctx.rotate((own.hdg - up) * D2R);
    ctx.strokeStyle = '#eef7f0'; ctx.lineWidth = 1; ctx.strokeRect(-L * 0.09, -L / 2, L * 0.18, L); ctx.restore();
    // EBL / VRM
    ctx.setLineDash([6, 4]);
    this.ebl.forEach((e, i) => { if (!e.on) return; const [x, y] = scr(e.b, this.range * NM); ctx.strokeStyle = i ? '#ffd66b' : '#9effa0'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); });
    this.vrm.forEach((v, i) => { if (!v.on) return; ctx.strokeStyle = i ? '#ffd66b' : '#9effa0'; ctx.beginPath(); ctx.arc(cx, cy, v.r * NM * sc, 0, 7); ctx.stroke(); });
    ctx.setLineDash([]);
    // AIS
    const [ovn, ove] = st ? [st.sog * KN * Math.cos(st.cog * D2R), st.sog * KN * Math.sin(st.cog * D2R)] : [0, 0];
    if (this.ais) for (const s of traffic.ships) {
      const [x, y] = scrNE(s.n, s.e);
      if (Math.hypot(x - cx, y - cy) > R) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate((s.hdg - up) * D2R);
      ctx.strokeStyle = '#b6f0d2'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.stroke();
      ctx.restore();
      const [vn, ve] = velNE(s);
      const [ex, ey] = this.trueVec ? scrNE(s.n + vn * this.vectMin * 60, s.e + ve * this.vectMin * 60)
        : scrNE(s.n + (vn - ovn) * this.vectMin * 60, s.e + (ve - ove) * this.vectMin * 60);
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
    }
    // ślady
    if (this.trails) for (const s of traffic.ships) {
      ctx.fillStyle = 'rgba(255,190,90,.7)';
      const n = Math.round(this.trails * 2);
      for (const [tn, te] of s.trail.slice(-n)) { const [x, y] = scrNE(tn, te); if (Math.hypot(x - cx, y - cy) < R) ctx.fillRect(x - 1, y - 1, 2, 2); }
    }
    // ARPA
    let alarm = [];
    const blink = (performance.now() / 500 | 0) % 2;
    for (const a of this.arpa) {
      const [x, y] = scrNE(a.n, a.e);
      const ready = a.age > 30;
      const c = cpa(own.n, own.e, ovn, ove, a.n, a.e, a.vn, a.ve);
      a.cpa = c.cpa / NM; a.tcpa = c.tcpa / 60;
      a.danger = a.kind === 'ship' && ready && a.cpa < this.cpaLim && a.tcpa > 0 && a.tcpa < 12;
      if (a.danger) alarm.push(a.id);
      ctx.strokeStyle = a.danger ? (blink ? '#ff4d4d' : '#ffb0b0') : '#ffffff'; ctx.lineWidth = 1.4;
      if (!ready) { ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      else if (a.danger) { ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x + 9, y + 6); ctx.lineTo(x - 9, y + 6); ctx.closePath(); ctx.stroke(); }
      else if (a.kind === 'mark') { ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.stroke(); }
      if (ready) {
        const T = this.vectMin * 60;
        const [ex, ey] = this.trueVec ? scrNE(a.n + a.vn * T, a.e + a.ve * T) : scrNE(a.n + (a.vn - ovn) * T, a.e + (a.ve - ove) * T);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
      }
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.fillText(a.kind === 'mark' && a.s.name ? `${a.id} ${a.s.name}` : String(a.id), x + 10, y - 8);
    }
    // ręczne punkty odniesienia: nieruchome, bez alarmu
    for (const p of this.refs) {
      const c = cpa(own.n, own.e, ovn, ove, p.n, p.e, 0, 0); p.cpa = c.cpa / NM; p.tcpa = c.tcpa / 60;
      const [x, y] = scrNE(p.n, p.e); if (Math.hypot(x - cx, y - cy) > R) continue;
      ctx.strokeStyle = ctx.fillStyle = '#7fd4ff'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.moveTo(x, y - 10); ctx.lineTo(x, y + 10); ctx.stroke();
      ctx.textAlign = 'left'; ctx.fillText('R' + p.id, x + 10, y - 8);
    }
    // napisy
    ctx.fillStyle = col; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillText(`${this.orient}  RM`, 6, 6);
    ctx.fillText(`HDG ${fx(own.hdg, 1)}°`, 6, 19);
    ctx.textAlign = 'right';
    ctx.fillText(`${fx(this.range, this.range < 1 ? 2 : 1)} NM`, W - 6, 6);
    ctx.fillText(`RINGS ${fx(ring, 2)} NM`, W - 6, 19);
    ctx.fillText(`VECT ${this.vectMin} min ${this.trueVec ? 'T' : 'R'}`, W - 6, 32);
    ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
    if (st) { ctx.fillText(`SOG ${fx(st.sog, 1)} kn`, 6, H - 19); ctx.fillText(`COG ${fx(st.cog, 1)}°`, 6, H - 6); }
    ctx.textAlign = 'right';
    const lbl = [];
    this.ebl.forEach((e, i) => e.on && lbl.push(`EBL${i + 1} ${fx(e.b, 1)}°`));
    this.vrm.forEach((v, i) => v.on && lbl.push(`VRM${i + 1} ${fx(v.r, 2)} NM`));
    lbl.reverse().forEach((t, i) => ctx.fillText(t, W - 6, H - 6 - 13 * i));
    if (this.cursor) {
      const [x, y, Rc] = this.cursor;
      const b = wrap360(Math.atan2(x, -y) * R2D + up), r = Math.hypot(x, y) / Rc * this.range;
      if (this.placing) { ctx.textAlign = 'center'; ctx.fillText('Wskaż punkt odniesienia', W / 2, H - 19); }
      if (r <= this.range) { ctx.textAlign = 'center'; ctx.fillText(`${fx(b, 1)}°  ${fx(r, 2)} NM`, W / 2, H - 6); }
    }
    // przemiatanie
    const sa = (this.ant / SPOKES * 360 - up) * D2R;
    ctx.strokeStyle = 'rgba(255,220,140,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(sa) * R, cy - Math.cos(sa) * R); ctx.stroke();

    // tabela celów i alarm
    if (!this._tblT || performance.now() - this._tblT > 500) {
      this._tblT = performance.now();
      const tb = this.root.querySelector('.rad-tgt tbody');
      const near = o => `<td>${fx(o.cpa, 2)}</td><td>${o.tcpa < 0 ? '—' : fx(o.tcpa, 1)}</td>`;
      const row = (id, b, d, rest, danger) => `<tr class="${danger ? 'danger' : ''}"><td>${id}</td><td>${fx(b, 1)}°</td><td>${fx(d / NM, 2)}</td>${rest}<td><button class="mini" data-del="${id}" title="Usuń">×</button></td></tr>`;
      tb.innerHTML = this.arpa.map(a => {
        const [b, d] = brgDist(own.n, own.e, a.n, a.e), ready = a.age > 30;
        const sog = Math.hypot(a.vn, a.ve) / KN, cog = wrap360(Math.atan2(a.ve, a.vn) * R2D);
        const fix = a.kind === 'mark' && sog < 1;              // kurs nieruchomego znaku to sam szum pomiaru
        return row(a.id, b, d, ready ? `<td>${fix ? '—' : fx(cog, 0) + '°'}</td><td>${fx(sog, 1)}</td>` + near(a) : '<td colspan="4">pozyskiwanie…</td>', a.danger)
          + (a.kind === 'mark' ? `<tr class="nm"><td></td><td colspan="7">${esc(markLabel(a.s))}</td></tr>` : '');
      }).join('') + this.refs.map(p => row('R' + p.id, ...brgDist(own.n, own.e, p.n, p.e), '<td>—</td><td>—</td>' + near(p))).join('');
      const al = this.root.querySelector('.rad-alarm');
      al.textContent = alarm.length ? `ALARM CPA/TCPA: cel ${alarm.join(', ')}` : '';
      al.classList.toggle('on', alarm.length > 0);
    }
  }
}
