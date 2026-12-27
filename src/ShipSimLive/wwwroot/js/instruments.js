// Przyrządy mostka rysowane na canvasie: kompas z kursem zadanym, wskaźnik prędkości kątowej,
// wskaźnik steru, koło sterowe, telegraf maszynowy, wiatr pozorny.

import { D2R, fx, wrap360 } from './geo.js';
import { T as TC } from './theme.js';

// kolory z bieżącego zestawu (theme.js); burty zawsze czerwona / zielona
const C = {
  get bg() { return TC.bg; }, get face() { return TC.bg2; }, get ring() { return TC.line; }, get tick() { return TC.dim; },
  get text() { return TC.text; }, get dim() { return TC.mute; }, get acc() { return TC.acc; }, get blue() { return TC.hi; },
  port: '#e5484d', stbd: '#30a46c',
};

export function fit(cv) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

// kompas (róża obraca się, linia kursu u góry)
export function compass(cv, hdg, set, cog, apOn) {
  const { ctx, w, h } = fit(cv), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 4;
  ctx.fillStyle = C.face; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.strokeStyle = C.ring; ctx.lineWidth = 2; ctx.stroke();
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-hdg * D2R);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 5) {
    const big = d % 10 === 0, a = d * D2R;
    ctx.strokeStyle = big ? C.text : C.tick; ctx.lineWidth = big ? 1.4 : 1;
    ctx.beginPath(); ctx.moveTo(Math.sin(a) * R * 0.92, -Math.cos(a) * R * 0.92); ctx.lineTo(Math.sin(a) * R * (big ? 0.8 : 0.86), -Math.cos(a) * R * (big ? 0.8 : 0.86)); ctx.stroke();
    if (d % 30 === 0) {
      ctx.save(); ctx.translate(Math.sin(a) * R * 0.66, -Math.cos(a) * R * 0.66); ctx.rotate(a);
      const lbl = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10);
      ctx.fillStyle = d === 0 ? C.port : lbl.length === 1 && isNaN(lbl) ? C.acc : C.text;
      ctx.font = (isNaN(lbl) ? 'bold 12px' : '11px') + ' system-ui'; ctx.fillText(lbl, 0, 0); ctx.restore();
    }
  }
  // kurs zadany (znacznik na róży)
  if (set != null) {
    const a = set * D2R; ctx.fillStyle = apOn ? C.blue : C.dim;
    ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -R * 0.93); ctx.lineTo(6, -R + 1); ctx.lineTo(-6, -R + 1); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  if (cog != null) { const a = cog * D2R; ctx.strokeStyle = C.acc; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a) * R * 0.5, -Math.cos(a) * R * 0.5); ctx.stroke(); }
  ctx.restore();
  // linia dziobu
  ctx.fillStyle = C.acc; ctx.beginPath(); ctx.moveTo(cx, cy - R + 2); ctx.lineTo(cx - 6, cy - R - 6 + 2); ctx.lineTo(cx + 6, cy - R - 6 + 2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = C.text; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - R * 0.45); ctx.stroke();
  ctx.fillStyle = C.text; ctx.font = 'bold 15px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(fx(hdg, 1) + '°', cx, cy + 4);
}

// łuk ze wskazówką: wartość v w zakresie [-max, max]
function arcGauge(cv, v, max, ticks, unit, labels, order) {
  const { ctx, w, h } = fit(cv), cx = w / 2, cy = h * 0.86, R = Math.min(w / 2 - 8, h * 0.78);
  const A = 70 * D2R;                                   // pół rozwarcia
  const ang = x => -Math.PI / 2 + Math.max(-1, Math.min(1, x / max)) * A;
  ctx.lineWidth = 7;
  ctx.strokeStyle = C.port; ctx.beginPath(); ctx.arc(cx, cy, R, ang(-max), ang(0)); ctx.stroke();
  ctx.strokeStyle = C.stbd; ctx.beginPath(); ctx.arc(cx, cy, R, ang(0), ang(max)); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = C.tick; ctx.fillStyle = C.dim; ctx.font = '10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of ticks) {
    const a = ang(t); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); ctx.lineTo(cx + Math.cos(a) * (R - 13), cy + Math.sin(a) * (R - 13)); ctx.stroke();
    ctx.fillText(String(Math.abs(t)), cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22));
  }
  if (order != null) {
    const a = ang(order); ctx.fillStyle = C.acc;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R + 1), cy + Math.sin(a) * (R + 1)); ctx.lineTo(cx + Math.cos(a - 0.06) * (R + 10), cy + Math.sin(a - 0.06) * (R + 10)); ctx.lineTo(cx + Math.cos(a + 0.06) * (R + 10), cy + Math.sin(a + 0.06) * (R + 10)); ctx.closePath(); ctx.fill();
  }
  const a = ang(v); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
  ctx.font = '10px system-ui'; ctx.fillStyle = C.port; ctx.textAlign = 'left'; ctx.fillText(labels[0], 4, h - 8);
  ctx.fillStyle = C.stbd; ctx.textAlign = 'right'; ctx.fillText(labels[1], w - 4, h - 8);
  ctx.fillStyle = C.dim; ctx.textAlign = 'center'; ctx.fillText(unit, cx, cy - R * 0.45);
}
export const rotGauge = (cv, rot) => {
  const m = Math.abs(rot) > 55 ? 120 : 60;
  arcGauge(cv, rot, m, m === 60 ? [-60, -40, -20, 0, 20, 40, 60] : [-120, -80, -40, 0, 40, 80, 120], '°/min', ['L', 'P']);
};
export const rudderGauge = (cv, rud, ord) => arcGauge(cv, rud, 35, [-35, -30, -20, -10, 0, 10, 20, 30, 35], 'ster °', ['LEWO', 'PRAWO'], ord);

// koło sterowe obrócone proporcjonalnie do nastawy steru
export function wheel(cv, ord) {
  const { ctx, w, h } = fit(cv), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 6;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ord / 35 * 1.6 * Math.PI / 2);
  ctx.strokeStyle = '#565c63'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, R * 0.82, 0, 7); ctx.stroke();
  ctx.lineWidth = 4;
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.lineTo(Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82); ctx.stroke(); }
  ctx.fillStyle = C.ring; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
  ctx.fillStyle = C.acc; ctx.fillRect(-2, -R * 0.82 - 6, 4, 10);
  ctx.restore();
  ctx.fillStyle = C.text; ctx.font = 'bold 12px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(Math.abs(ord)) + '°' + (ord > 0.5 ? 'P' : ord < -0.5 ? 'L' : ''), cx, cy);
}

// telegraf: lista pozycji od "cała naprzód morska" do "cała wstecz"
export const TELEGRAPH = [
  { k: 'MORSKA', f: 1.0 }, { k: 'CAŁA', f: 0.8 }, { k: 'PÓŁ', f: 0.62 }, { k: 'WOLNO', f: 0.45 }, { k: 'B.WOLNO', f: 0.3 },
  { k: 'STOP', f: 0 },
  { k: 'B.WOLNO', f: -0.3 }, { k: 'WOLNO', f: -0.5 }, { k: 'PÓŁ', f: -0.75 }, { k: 'CAŁA', f: -1.0 },
];
export function telegraphSpeed(i, ship) { const t = TELEGRAPH[i]; return t.f >= 0 ? t.f * ship.maxSpeedKn : t.f * ship.asternSpeedKn; }
export function telegraphIndex(kn, ship) {
  let best = 5, bd = 1e9;
  TELEGRAPH.forEach((t, i) => { const d = Math.abs(telegraphSpeed(i, ship) - kn); if (d < bd) { bd = d; best = i; } });
  return best;
}
export function telegraph(cv, idx, exact, rpmFrac) {
  const { ctx, w, h } = fit(cv), n = TELEGRAPH.length, top = 14, bot = h - 14, rowH = (bot - top) / (n - 1);
  const lx = 22;
  ctx.fillStyle = C.bg; ctx.fillRect(lx - 5, top - 6, 10, bot - top + 12);
  ctx.font = '10px system-ui'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  TELEGRAPH.forEach((t, i) => {
    const y = top + i * rowH, on = i === idx;
    ctx.fillStyle = on ? (exact ? C.acc : '#c8a25a') : t.f > 0 ? C.tick : t.f < 0 ? '#c99' : C.text;
    ctx.font = (on ? 'bold ' : '') + '10px system-ui';
    ctx.fillText(t.k, lx + 14, y);
    ctx.strokeStyle = C.ring; ctx.beginPath(); ctx.moveTo(lx + 6, y); ctx.lineTo(lx + 11, y); ctx.stroke();
  });
  ctx.fillStyle = C.dim; ctx.font = '9px system-ui'; ctx.textAlign = 'right';
  ctx.save(); ctx.translate(9, top + 2.5 * rowH); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('NAPRZÓD', 0, 0); ctx.restore();
  ctx.save(); ctx.translate(9, top + 7.5 * rowH); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('WSTECZ', 0, 0); ctx.restore();
  const y = top + idx * rowH;
  ctx.fillStyle = '#e6e1d6'; ctx.fillRect(lx - 9, y - 5, 18, 10);
  ctx.fillStyle = C.acc; ctx.fillRect(lx - 9, y - 1, 18, 2);
  // obroty rzeczywiste: pasek po prawej
  const bx = w - 12, mid = top + 5 * rowH, len = (bot - top) / 2;
  ctx.fillStyle = C.bg; ctx.fillRect(bx - 3, top, 6, bot - top);
  const f = Math.max(-1, Math.min(1, rpmFrac));
  ctx.fillStyle = f >= 0 ? C.stbd : C.port;
  ctx.fillRect(bx - 3, f >= 0 ? mid - f * len : mid, 6, Math.abs(f) * len);
  return { top, rowH };
}

// wiatr pozorny: strzałka względem dziobu
export function relWind(cv, relDir, kn, trueRel) {
  const { ctx, w, h } = fit(cv), cx = w / 2, cy = h / 2 - 6, R = Math.min(w, h - 16) / 2 - 4;
  ctx.fillStyle = 'rgba(16,18,20,.65)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.strokeStyle = C.ring; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = C.tick; ctx.lineWidth = 1;
  for (let d = 0; d < 360; d += 30) { const a = d * D2R; ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.lineTo(cx + Math.sin(a) * (R - 5), cy - Math.cos(a) * (R - 5)); ctx.stroke(); }
  // sylwetka statku
  ctx.fillStyle = C.tick; ctx.beginPath(); ctx.moveTo(cx, cy - R * 0.55); ctx.lineTo(cx + 5, cy - R * 0.3); ctx.lineTo(cx + 5, cy + R * 0.5); ctx.lineTo(cx - 5, cy + R * 0.5); ctx.lineTo(cx - 5, cy - R * 0.3); ctx.closePath(); ctx.fill();
  if (kn > 0.2) {
    if (trueRel != null) { const a = trueRel * D2R; ctx.strokeStyle = C.dim; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx + Math.sin(a) * (R - 9), cy - Math.cos(a) * (R - 9), 4, 0, 7); ctx.stroke(); }
    const a = relDir * D2R, x0 = cx + Math.sin(a) * (R - 3), y0 = cy - Math.cos(a) * (R - 3), x1 = cx + Math.sin(a) * R * 0.35, y1 = cy - Math.cos(a) * R * 0.35;
    ctx.strokeStyle = C.acc; ctx.fillStyle = C.acc; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    const b = Math.atan2(y1 - y0, x1 - x0); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 9 * Math.cos(b - 0.45), y1 - 9 * Math.sin(b - 0.45)); ctx.lineTo(x1 - 9 * Math.cos(b + 0.45), y1 - 9 * Math.sin(b + 0.45)); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = C.text; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  const side = wrap360(relDir) > 180 ? 'L' : 'P', ang = Math.round(Math.min(wrap360(relDir), 360 - wrap360(relDir)));
  ctx.fillText(kn > 0.2 ? `${side} ${ang}° · ${fx(kn, 0)} w` : 'cisza', cx, h - 1);
}

// mała róża do ustawiania wiatru (ekran ustawień)
export function windRose(cv, dir, kn) {
  const { ctx, w, h } = fit(cv), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 12;
  ctx.strokeStyle = '#454b52'; ctx.lineWidth = 1;
  for (const r of [R, R * 0.66, R * 0.33]) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke(); }
  ctx.fillStyle = C.dim; ctx.font = '10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, d]) => { const a = d * D2R; ctx.fillText(t, cx + Math.sin(a) * (R + 8), cy - Math.cos(a) * (R + 8)); });
  if (kn > 0.2) {
    const a = dir * D2R, x0 = cx + Math.sin(a) * R, y0 = cy - Math.cos(a) * R;
    ctx.strokeStyle = C.blue; ctx.fillStyle = C.blue; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(cx, cy); ctx.stroke();
    const b = Math.atan2(cy - y0, cx - x0); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - 10 * Math.cos(b - 0.45), cy - 10 * Math.sin(b - 0.45)); ctx.lineTo(cx - 10 * Math.cos(b + 0.45), cy - 10 * Math.sin(b + 0.45)); ctx.closePath(); ctx.fill();
  } else { ctx.fillStyle = C.text; ctx.fillText('CISZA', cx, cy); }
}
