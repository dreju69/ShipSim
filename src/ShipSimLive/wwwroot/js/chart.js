// Mapa w stylu ENC: kafelki OSM przekolorowane na paletę ECDIS (dzień / zmierzch / noc),
// znaki nawigacyjne OpenSeaMap, własny statek w skali, wektory, prognoza ruchu, cele AIS.
// Własny renderer na canvasie (obrót mapy: północ u góry, kurs u góry, dziób u góry).

import { llToPx, pxToLL, toLL, toNE, D2R, R2D, KN, wrap360, fx, fmtLat, fmtLon, brgDist } from './geo.js';
import { baseTile, seamarkTile, maskOverlay, onTile, BASES } from './tiles.js';

export class Chart {
  constructor(canvas, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.lat = 53.93; this.lon = 14.28; this.zoom = 13; this.rot = 0;
    this.palette = 'day'; this.seamarks = true; this.grid = false; this.mask = false;   // palette = podkład (BASES)
    this.follow = true; this.orient = 'north';
    this.overlay = null;            // funkcja (ctx, chart) rysująca warstwy
    this.onClick = opts.onClick || null;
    this.onUserPan = opts.onUserPan || null;
    this.tool = null;               // narzędzie przejmujące mysz: { down(x, y, ev) -> bool, move(x, y), up(), menu(x, y) -> bool }
    this.cursor = null;
    this.dirty = true;
    onTile(() => { this.dirty = true; });
    this.#bindMouse();
  }

  // ------------------------------------------------------------ odwzorowanie
  #size() {
    const dpr = (this.cv.ownerDocument.defaultView || window).devicePixelRatio || 1, w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
    this.w = w; this.h = h; this.dpr = dpr;
  }
  project(lat, lon) {
    const [px, py] = llToPx(lat, lon, this.zoom), [cx, cy] = llToPx(this.lat, this.lon, this.zoom);
    const dx = px - cx, dy = py - cy, r = this.rot * D2R, c = Math.cos(r), s = Math.sin(r);
    return [this.w / 2 + dx * c + dy * s, this.h / 2 - dx * s + dy * c];
  }
  projectNE(n, e) { const [la, lo] = toLL(n, e); return this.project(la, lo); }
  unproject(sx, sy) {
    const dx0 = sx - this.w / 2, dy0 = sy - this.h / 2, r = this.rot * D2R, c = Math.cos(r), s = Math.sin(r);
    const dx = dx0 * c - dy0 * s, dy = dx0 * s + dy0 * c;
    const [cx, cy] = llToPx(this.lat, this.lon, this.zoom);
    return pxToLL(cx + dx, cy + dy, this.zoom);
  }
  // metry na piksel ekranu
  mpp() { return 156543.03 * Math.cos(this.lat * D2R) / Math.pow(2, this.zoom); }

  setView(lat, lon, zoom) { this.lat = lat; this.lon = lon; if (zoom != null) this.zoom = zoom; this.dirty = true; }
  zoomBy(d, sx, sy) {
    const z = Math.max(5, Math.min(18.5, this.zoom + d));
    if (sx != null) {
      const [la, lo] = this.unproject(sx, sy);
      this.zoom = z;
      const [la2, lo2] = this.unproject(sx, sy);
      this.lat += la - la2; this.lon += lo - lo2;
    } else this.zoom = z;
    this.dirty = true;
  }

  // ------------------------------------------------------------ mysz
  #bindMouse() {
    let drag = null, held = false;
    const pos = ev => { const r = this.cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    this.cv.addEventListener('pointerdown', ev => {
      const [x, y] = pos(ev);
      if (this.tool?.down(x, y, ev)) { held = true; this.cv.setPointerCapture(ev.pointerId); return; }
      if (ev.button) return;
      drag = { x, y, lat: this.lat, lon: this.lon, moved: false }; this.cv.setPointerCapture(ev.pointerId);
    });
    this.cv.addEventListener('pointermove', ev => {
      const [x, y] = pos(ev);
      this.cursor = [x, y];
      if (held) this.tool.move(x, y);
      if (drag) {
        if (Math.hypot(x - drag.x, y - drag.y) > 4) drag.moved = true;
        if (drag.moved) {
          const sLat = this.lat, sLon = this.lon;
          this.lat = drag.lat; this.lon = drag.lon;
          const [a1, o1] = this.unproject(drag.x, drag.y), [a2, o2] = this.unproject(x, y);
          this.lat = drag.lat + a1 - a2; this.lon = drag.lon + o1 - o2;
          if (sLat !== this.lat || sLon !== this.lon) { this.follow = false; this.onUserPan && this.onUserPan(); }
        }
      }
      this.dirty = true;
    });
    this.cv.addEventListener('pointerup', ev => {
      const [x, y] = pos(ev);
      if (held) { held = false; this.tool.up(); return; }
      if (drag && !drag.moved && this.onClick) this.onClick(...this.unproject(x, y), ev);
      drag = null;
    });
    this.cv.addEventListener('pointercancel', () => { if (held) { held = false; this.tool.up(); } drag = null; });
    this.cv.addEventListener('contextmenu', ev => { if (this.tool?.menu(...pos(ev))) ev.preventDefault(); });
    this.cv.addEventListener('pointerleave', () => { this.cursor = null; this.dirty = true; });
    this.cv.addEventListener('wheel', ev => { ev.preventDefault(); const [x, y] = pos(ev); this.zoomBy(-ev.deltaY / 400, x, y); }, { passive: false });
  }

  // ------------------------------------------------------------ rysowanie
  draw() {
    this.#size();
    const ctx = this.ctx, w = this.w, h = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const base = BASES[this.palette] || BASES.day;
    ctx.fillStyle = base.bg; ctx.fillRect(0, 0, w, h);

    const zi = Math.max(3, Math.min(18, Math.round(this.zoom)));
    const sc = Math.pow(2, this.zoom - zi);
    const [cx, cy] = llToPx(this.lat, this.lon, zi);
    const rad = Math.hypot(w, h) / 2 / sc + 2;
    const tx0 = Math.floor((cx - rad) / 256), tx1 = Math.floor((cx + rad) / 256);
    const ty0 = Math.floor((cy - rad) / 256), ty1 = Math.floor((cy + rad) / 256);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.rotate(-this.rot * D2R); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    ctx.imageSmoothingEnabled = true;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const img = baseTile(zi, tx, ty, this.palette);
      if (img) { ctx.drawImage(img, tx * 256, ty * 256, 256.6, 256.6); continue; }
      // zastępczo: kafelek z mniejszej skali
      for (let up = 1; up <= 4; up++) {
        const pz = zi - up; if (pz < 0) break;
        const k = 1 << up, px = Math.floor(tx / k), py = Math.floor(ty / k);
        const pimg = baseTile(pz, px, py, this.palette);
        if (pimg) {
          const sz = 256 / k, sx = (tx - px * k) * sz, sy = (ty - py * k) * sz;
          ctx.drawImage(pimg, sx, sy, sz, sz, tx * 256, ty * 256, 256.6, 256.6);
          break;
        }
      }
    }
    if (this.seamarks && zi >= 9) {
      ctx.globalAlpha = this.palette === 'night' ? 0.55 : this.palette === 'dusk' ? 0.8 : 1;
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const im = seamarkTile(zi, tx, ty);
        if (im) ctx.drawImage(im, tx * 256, ty * 256, 256, 256);
      }
      ctx.globalAlpha = 1;
    }
    if (this.mask) {
      const mz = Math.min(zi, 15), k = 1 << (zi - mz);
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const px = Math.floor(tx / k), py = Math.floor(ty / k), m = maskOverlay(mz, px, py);
        if (m) { const sz = 256 / k; ctx.drawImage(m, (tx - px * k) * sz, (ty - py * k) * sz, sz, sz, tx * 256, ty * 256, 256.6, 256.6); }
      }
    }
    ctx.restore();
    if (this.grid) this.#graticule(ctx);

    if (this.overlay) this.overlay(ctx, this);
    this.#scaleBar(ctx);
    this.dirty = false;
  }

  dark() { return this.palette === 'night' || this.palette === 'dusk'; }
  ink() { return this.palette === 'night' ? '#9aa4ad' : this.palette === 'dusk' ? '#d4d8dc' : '#1c2430'; }

  #scaleBar(ctx) {
    const w = this.w, h = this.h, mpp = this.mpp();
    const raw = mpp * 110, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, px = step / mpp;
    const x0 = 14, y0 = h - 16;
    ctx.fillStyle = this.dark() ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.8)';
    ctx.fillRect(x0 - 6, y0 - 20, px + 70, 28);
    ctx.strokeStyle = this.ink(); ctx.fillStyle = this.ink(); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, y0 - 5); ctx.lineTo(x0, y0); ctx.lineTo(x0 + px, y0); ctx.lineTo(x0 + px, y0 - 5); ctx.stroke();
    ctx.font = '11px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(step >= 1000 ? fx(step / 1000, 0) + ' km' : fx(step, 0) + ' m', x0 + px + 6, y0 - 1);
    ctx.fillText(fx(step / 1852, 2) + ' Mm', x0, y0 - 9);
    // strzałka północy
    const nx = w - 26, ny = h - 34, a = -this.rot * D2R;
    ctx.save(); ctx.translate(nx, ny); ctx.rotate(a);
    ctx.fillStyle = this.dark() ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#d03030'; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(5, 3); ctx.lineTo(0, 0); ctx.lineTo(-5, 3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = this.ink(); ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('N', 0, 12);
    ctx.restore();
    // atrybucja
    ctx.font = '10px system-ui'; ctx.textAlign = 'right';
    const att = (BASES[this.palette] || BASES.day).att + (this.seamarks ? ' · znaki © OpenSeaMap' : '') + ' · bez głębokości – nie do nawigacji';
    const tw = ctx.measureText(att).width;
    ctx.fillStyle = this.dark() ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.75)'; ctx.fillRect(w - tw - 58, h - 14, tw + 8, 14);
    ctx.fillStyle = this.ink(); ctx.fillText(att, w - 54, h - 3);
  }

  // siatka współrzędnych (co 0,1′ … 5°, zależnie od skali), z opisami przy krawędziach
  #graticule(ctx) {
    const w = this.w, h = this.h;
    const cs = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => this.unproject(x, y));
    const la0 = Math.min(...cs.map(c => c[0])), la1 = Math.max(...cs.map(c => c[0]));
    const lo0 = Math.min(...cs.map(c => c[1])), lo1 = Math.max(...cs.map(c => c[1]));
    const wantMin = this.mpp() * 140 / 1852;                 // ok. 140 px między liniami, w minutach
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const st = (steps.find(s => s >= wantMin) || 300) / 60;
    const ink = this.ink();
    ctx.save();
    ctx.strokeStyle = ink; ctx.globalAlpha = 0.35; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.font = '10px ui-monospace, Menlo, monospace'; ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const lab = [];
    for (let la = Math.ceil(la0 / st) * st; la <= la1; la += st) {
      const [x0, y0] = this.project(la, lo0), [x1, y1] = this.project(la, lo1);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      lab.push([fmtLat(la), Math.min(x0, x1) < 0 ? 4 : Math.min(x0, x1) + 4, (x0 < x1 ? y0 : y1) - 3, la]);
    }
    for (let lo = Math.ceil(lo0 / st) * st; lo <= lo1; lo += st) {
      const [x0, y0] = this.project(la1, lo), [x1, y1] = this.project(la0, lo);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (this.rot === 0) lab.push([fmtLon(lo), x0 + 3, h - 42, lo]);
    }
    ctx.globalAlpha = 0.8; ctx.setLineDash([]);
    if (this.rot === 0) for (const [t, x, y] of lab) if (y > 44 && y < h - 20) ctx.fillText(t, x, y);
    ctx.restore();
  }

  // ------------------------------------------------------------ elementy wspólne
  // obrys statku (n, e = owręże; hdg w °; L, B w m)
  hull(ctx, n, e, hdg, L, B, fill, stroke, minPx = 14) {
    const mpp = this.mpp();
    const [sx, sy] = this.projectNE(n, e);
    const a = (hdg - this.rot) * D2R;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
    let l = L / mpp, b = B / mpp, symbol = false;
    if (l < minPx) { l = minPx; b = minPx * 0.38; symbol = true; }
    ctx.beginPath();
    ctx.moveTo(0, -l / 2); ctx.quadraticCurveTo(b / 2, -l / 2 + 0.06 * l, b / 2, -l / 2 + 0.18 * l);
    ctx.lineTo(b / 2, l / 2 - 0.04 * l); ctx.lineTo(b * 0.4, l / 2); ctx.lineTo(-b * 0.4, l / 2); ctx.lineTo(-b / 2, l / 2 - 0.04 * l);
    ctx.lineTo(-b / 2, -l / 2 + 0.18 * l); ctx.quadraticCurveTo(-b / 2, -l / 2 + 0.06 * l, 0, -l / 2);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = symbol ? 1.5 : 1.2; ctx.stroke(); }
    ctx.restore();
    return [sx, sy, l];
  }

  lineNE(ctx, pts, color, width, dash) {
    if (pts.length < 2) return;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
    ctx.beginPath();
    pts.forEach(([n, e], i) => { const [x, y] = this.projectNE(n, e); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]);
  }

  cursorText(ownN, ownE) {
    if (!this.cursor) return '';
    const [la, lo] = this.unproject(...this.cursor);
    let s = fmtLat(la) + '  ' + fmtLon(lo);
    if (ownN != null) {
      const [n, e] = toNE(la, lo), [b, d] = brgDist(ownN, ownE, n, e);
      s += `   ·   ${fx(b, 1)}°  ${fx(d / 1852, 2)} Mm`;
    }
    return s;
  }
}

// Prognoza ruchu własnego statku przy stałej prędkości kątowej i stałych prędkościach po wodzie.
export function predict(st, n, e, hdg, seconds, step = 10) {
  const out = [];
  const U = st.uKn * KN, V = st.vKn * KN, r = st.rot / 60 * D2R;
  const cn = st.currentKn * KN * Math.cos(st.currentDir * D2R), ce = st.currentKn * KN * Math.sin(st.currentDir * D2R);
  let psi = hdg * D2R;
  for (let t = 0; t <= seconds + 1e-6; t += step) {
    out.push([n, e, wrap360(psi * R2D), t]);
    const sub = 5, dt = step / sub;
    for (let k = 0; k < sub; k++) {
      n += (U * Math.cos(psi) - V * Math.sin(psi) + cn) * dt;
      e += (U * Math.sin(psi) + V * Math.cos(psi) + ce) * dt;
      psi += r * dt;
    }
  }
  return out;
}
