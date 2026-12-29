// ShipSimLive – interfejs użytkownika. Cała fizyka jest po stronie serwera (C#);
// ten plik tylko wysyła nastawy, pobiera stan 10 razy na sekundę i rysuje.
'use strict';

const $ = id => document.getElementById(id);
const f = (v, d) => (v == null || !isFinite(v)) ? '–' : v.toFixed(d).replace('.', ',').replace('-', '−');
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const hms = t => { t = Math.max(0, Math.floor(t)); const p = n => String(n).padStart(2, '0'); return p(Math.floor(t / 3600)) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60); };
const D2R = Math.PI / 180;

let ship = { loa: 333, b: 58, lpp: 320 };
let st = null;            // ostatni stan z serwera
let inputsFilled = false;

// ====================================================================== rysowanie mapy (wspólne)
function fitCanvas(cv) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
// widok: środek (cn = północ, ce = wschód) w metrach, mpp = metry na piksel
const toScreen = (v, w, h, n, e) => [w / 2 + (e - v.ce) / v.mpp, h / 2 - (n - v.cn) / v.mpp];

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
function drawGrid(ctx, w, h, v) {
  ctx.fillStyle = css('--water'); ctx.fillRect(0, 0, w, h);
  const step = niceStep(v.mpp * 110);
  ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1; ctx.fillStyle = css('--text-muted'); ctx.font = '11px system-ui';
  const lab = m => Math.abs(m) >= 1000 ? f(m / 1000, step < 1000 ? 1 : 0) + ' km' : f(m, 0) + ' m';
  const e0 = v.ce - w / 2 * v.mpp, e1 = v.ce + w / 2 * v.mpp, n0 = v.cn - h / 2 * v.mpp, n1 = v.cn + h / 2 * v.mpp;
  ctx.beginPath();
  for (let e = Math.ceil(e0 / step) * step; e <= e1; e += step) { const x = Math.round(w / 2 + (e - v.ce) / v.mpp) + .5; ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.fillText('E ' + lab(e), x + 3, h - 6); }
  for (let n = Math.ceil(n0 / step) * step; n <= n1; n += step) { const y = Math.round(h / 2 - (n - v.cn) / v.mpp) + .5; ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.fillText('N ' + lab(n), 4, y - 3); }
  ctx.stroke();
  // podziałka
  const bar = niceStep(v.mpp * 90), px = bar / v.mpp, x0 = w - px - 16, y0 = h - 22;
  ctx.strokeStyle = css('--text-primary'); ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(x0, y0 - 5); ctx.lineTo(x0, y0); ctx.lineTo(x0 + px, y0); ctx.lineTo(x0 + px, y0 - 5); ctx.stroke();
  ctx.fillStyle = css('--text-primary'); ctx.textAlign = 'right';
  ctx.fillText(lab(bar) + '  (' + f(bar / 1852, 2) + ' Mm)', w - 16, y0 - 9); ctx.textAlign = 'left';
}
function drawShip(ctx, w, h, v, n, e, hdgDeg, color, dims) {
  const [sx, sy] = toScreen(v, w, h, n, e), a = hdgDeg * D2R;
  let L = dims.loa / v.mpp, B = dims.b / v.mpp, symbol = false;
  if (L < 14) { L = 18; B = 7; symbol = true; }          // za mały w tej skali: symbol o stałej wielkości
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(0, -L / 2); ctx.lineTo(B / 2, -L / 2 + 0.14 * L); ctx.lineTo(B / 2, L / 2); ctx.lineTo(-B / 2, L / 2); ctx.lineTo(-B / 2, -L / 2 + 0.14 * L); ctx.closePath();
  ctx.fillStyle = color; ctx.globalAlpha = symbol ? 1 : .85; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = css('--surface-1'); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  return [sx, sy];
}
function drawPath(ctx, w, h, v, ns, es, count, color, width) {
  if (count < 2) return;
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.beginPath();
  for (let i = 0; i < count; i++) { const [x, y] = toScreen(v, w, h, ns[i], es[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
  ctx.stroke();
}
// strzałka; heads = liczba grotów na końcu (1 albo 2), width = grubość linii
function arrow(ctx, x0, y0, x1, y1, color, heads, width) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width || 2;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const hs = 6 + 2 * (width || 2);                                          // wielkość grotu rośnie z grubością linii
  for (let k = 0; k < (heads || 1); k++) {
    const tx = x1 - k * 9 * Math.cos(a), ty = y1 - k * 9 * Math.sin(a);     // drugi grot 9 px za pierwszym
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - hs * Math.cos(a - .4), ty - hs * Math.sin(a - .4)); ctx.lineTo(tx - hs * Math.cos(a + .4), ty - hs * Math.sin(a + .4)); ctx.closePath(); ctx.fill();
  }
}
// róża: wiatr (skąd wieje – strzałka do środka) i prąd (dokąd płynie – strzałka od środka)
function drawRose(ctx, w, windKn, windDir, curKn, curDir) {
  const cx = w - 70, cy = 76, r = 44;
  ctx.fillStyle = 'rgba(252,252,251,.92)'; ctx.strokeStyle = css('--border'); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = css('--text-secondary'); ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText('N', cx, cy - r - 2);
  if (windKn > 0) { const a = windDir * D2R; arrow(ctx, cx + r * Math.sin(a), cy - r * Math.cos(a), cx + 8 * Math.sin(a), cy - 8 * Math.cos(a), css('--text-secondary')); }
  if (curKn > 0) { const a = curDir * D2R; arrow(ctx, cx, cy, cx + (r - 6) * Math.sin(a), cy - (r - 6) * Math.cos(a), css('--series-1')); }
  ctx.textAlign = 'right'; ctx.fillStyle = css('--text-primary');
  ctx.fillText('wiatr ' + (windKn > 0 ? f(windKn, 0) + ' w z ' + f(windDir, 0) + '°' : 'brak'), w - 12, cy + r + 30);
  ctx.fillStyle = css('--series-1');
  ctx.fillText('prąd ' + (curKn > 0 ? f(curKn, 1) + ' w na ' + f(curDir, 0) + '°' : 'brak'), w - 12, cy + r + 45);
  ctx.textAlign = 'left';
}

// ====================================================================== MOSTEK
const view = { cn: 0, ce: 0, mpp: 6 };
const trailN = [], trailE = [];
let lastT = -1;

function drawBridge() {
  const { ctx, w, h } = fitCanvas($('map'));
  if (!st) { ctx.fillStyle = css('--water'); ctx.fillRect(0, 0, w, h); return; }
  if ($('follow').checked) { view.cn = st.x; view.ce = st.y; }
  drawGrid(ctx, w, h, view);
  drawPath(ctx, w, h, view, trailN, trailE, trailN.length, css('--trail'), 2);
  const [sx, sy] = drawShip(ctx, w, h, view, st.x, st.y, st.hdg, css('--ship'), ship);
  // wektory 3-minutowe: kurs rzeczywisty (zielony, 1 grot, długość wg prędkości po wodzie)
  // i droga nad dnem (pomarańczowy, 2 groty, długość wg prędkości nad dnem)
  const k = 1852 / 3600 * 180 / view.mpp;
  const lh = st.uKn * k, ah = st.hdg * D2R;            // ujemne przy ruchu wstecz: wektor w stronę rufy
  if (Math.abs(lh) > 4) arrow(ctx, sx, sy, sx + lh * Math.sin(ah), sy - lh * Math.cos(ah), css('--heading'), 1, 2);
  const len = st.sog * k, a = st.cog * D2R;
  if (len > 4) arrow(ctx, sx, sy, sx + len * Math.sin(a), sy - len * Math.cos(a), css('--series-2'), 2, 2);
  drawRose(ctx, w, st.windKn, st.windDir, st.currentKn, st.currentDir);
  ctx.fillStyle = css('--text-secondary'); ctx.font = '11px system-ui';
  ctx.fillText('wektory 3 min: zielony, 1 grot – kurs rzeczywisty (prędkość wzdłużna po wodzie); pomarańczowy, 2 groty – droga nad dnem', 12, h - 24);
}

function fillInputsFromState() {
  $('hdgOrd').value = Math.round(st.headingOrd) % 360;
  $('apLimit').value = Math.round(st.apLimit);
  $('rudOrd').value = Math.round(st.rudderOrd);
  $('spdOrd').value = st.speedOrd;
  $('windKn').value = Math.round(st.windKn); $('windDir').value = Math.round(st.windDir);
  $('curKn').value = +st.currentKn.toFixed(1); $('curDir').value = Math.round(st.currentDir);
  $('depth').value = +st.depthM.toFixed(1);
  $('scale').value = String(st.timeScale);
  inputsFilled = true;
}

function showState() {
  $('clock').textContent = hms(st.t);
  $('btnRun').textContent = st.running ? 'Pauza' : 'Start';
  $('gHdg').textContent = f(st.hdg, 1); $('gCog').textContent = f(st.cog, 1); $('gDrift').textContent = f(st.drift, 1);
  $('gSog').textContent = f(st.sog, 2); $('gStw').textContent = f(st.uKn < 0 ? -st.stw : st.stw, 2);
  $('gStwLabel').textContent = st.uKn < 0 ? 'V po wodzie (wstecz)' : 'V po wodzie';
  $('asternWarn').style.display = st.uKn < -0.05 ? '' : 'none';
  $('asternAp').style.display = (st.uKn < -0.05 && st.mode === 1) ? '' : 'none'; $('gRot').textContent = f(st.rot, 1);
  $('gRud').textContent = f(st.rudder, 1); $('gRpm').textContent = f(st.rpm, 1); $('gRpmOrd').textContent = f(st.rpmOrd, 1);
  $('lowSpeed').style.display = st.lowSpeed ? '' : 'none';
  $('modeAp').classList.toggle('on', st.mode === 1); $('modeMan').classList.toggle('on', st.mode === 0);
  $('apBox').classList.toggle('dim', st.mode !== 1); $('manBox').classList.toggle('dim', st.mode !== 0);
  $('rudOrdVal').textContent = f(+$('rudOrd').value, 0) + '°';
  { const v = +$('spdOrd').value; $('spdOrdVal').textContent = v < 0 ? 'wstecz ' + f(-v, 1) + ' w' : f(v, 1) + ' w'; }
  $('envNow').textContent = 'obowiązuje: wiatr ' + f(st.windKn, 0) + ' w / ' + f(st.windDir, 0) + '°, prąd ' + f(st.currentKn, 1) + ' w / ' + f(st.currentDir, 0) + '°' +
    (st.hOverT > 0 ? ', głębokość h/T = ' + f(st.hOverT, 2) + ' (zapas ' + f(st.ukcM, 1) + ' m), Fr_h = ' + f(st.frH, 2) +
      (st.frH > st.frHLimit ? ' – POZA ZAKRESEM modelu płytkiej wody' : '') : ', woda głęboka');
  $('btnRec').classList.toggle('on', st.recording);
  $('btnRec').textContent = st.recording ? '■ Zatrzymaj i zapisz' : '● Nagrywaj';
  if (st.recording) $('recInfo').textContent = 'nagrywanie: ' + hms(st.recRows * 0.5);
}

async function poll() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' }); st = await r.json();
    if (!inputsFilled) fillInputsFromState();
    if (st.t < lastT) { trailN.length = 0; trailE.length = 0; }      // symulację ustawiono od nowa
    lastT = st.t;
    const k = trailN.length;
    if (!k || Math.hypot(st.x - trailN[k - 1], st.y - trailE[k - 1]) > 4) { trailN.push(st.x); trailE.push(st.y); if (k > 40000) { trailN.splice(0, 2000); trailE.splice(0, 2000); } }
    showState();
    if ($('bridge').classList.contains('on')) drawBridge();
  } catch (e) { $('clock').textContent = 'brak połączenia'; }
}

function wireBridge() {
  // drugie kliknięcie w ciągu 0,7 s jest pomijane: dwuklik oznaczałby start i natychmiastową pauzę
  let runClickAt = 0;
  $('btnRun').onclick = () => { const now = Date.now(); if (now - runClickAt < 700) return; runClickAt = now; post('/api/sim', { running: !st.running }); };
  $('scale').onchange = () => post('/api/sim', { timeScale: +$('scale').value });
  $('zoomIn').onclick = () => { view.mpp = Math.max(0.3, view.mpp / 1.5); };
  $('zoomOut').onclick = () => { view.mpp = Math.min(400, view.mpp * 1.5); };
  $('map').addEventListener('wheel', e => { e.preventDefault(); view.mpp = Math.min(400, Math.max(0.3, view.mpp * (e.deltaY > 0 ? 1.2 : 1 / 1.2))); }, { passive: false });
  let drag = null;
  $('map').onmousedown = e => { drag = [e.clientX, e.clientY]; };
  window.addEventListener('mouseup', () => { drag = null; });
  window.addEventListener('mousemove', e => {
    if (!drag) return;
    $('follow').checked = false;
    view.ce -= (e.clientX - drag[0]) * view.mpp; view.cn += (e.clientY - drag[1]) * view.mpp; drag = [e.clientX, e.clientY];
  });
  $('clearTrail').onclick = () => { trailN.length = 0; trailE.length = 0; };

  $('modeAp').onclick = () => { const h = Math.round(st.hdg) % 360; $('hdgOrd').value = h; post('/api/orders', { mode: 1, headingDeg: h }); };
  $('modeMan').onclick = () => { $('rudOrd').value = 0; post('/api/orders', { mode: 0, rudderDeg: 0 }); };
  $('hdgOrd').onchange = () => post('/api/orders', { headingDeg: ((+$('hdgOrd').value % 360) + 360) % 360 });
  document.querySelectorAll('[data-dh]').forEach(b => b.onclick = () => {
    const h = ((Math.round(+$('hdgOrd').value) + +b.dataset.dh) % 360 + 360) % 360; $('hdgOrd').value = h; post('/api/orders', { headingDeg: h });
  });
  $('apLimit').onchange = () => post('/api/orders', { apLimitDeg: +$('apLimit').value });
  $('rudOrd').oninput = () => post('/api/orders', { rudderDeg: +$('rudOrd').value });
  document.querySelectorAll('[data-rud]').forEach(b => b.onclick = () => { $('rudOrd').value = b.dataset.rud; post('/api/orders', { rudderDeg: +b.dataset.rud }); });
  $('spdOrd').oninput = () => post('/api/orders', { speedKn: +$('spdOrd').value });
  document.querySelectorAll('[data-spd]').forEach(b => b.onclick = () => { $('spdOrd').value = b.dataset.spd; post('/api/orders', { speedKn: +b.dataset.spd }); });
  $('envApply').onclick = () => post('/api/env', { windKn: +$('windKn').value, windDirDeg: +$('windDir').value, currentKn: +$('curKn').value, currentDirDeg: +$('curDir').value, depthM: +$('depth').value });

  $('btnRec').onclick = async () => {
    if (!st.recording) { await post('/api/rec/start', { name: $('recName').value }); return; }
    const r = await (await post('/api/rec/stop')).json();
    $('recInfo').textContent = r.error ? r.error : r.file ? 'zapisano: ' + r.file : 'nagranie puste – nie zapisano';
    loadList();
  };
  $('btnReset').onclick = async () => { const r = await (await post('/api/reset', { speedKn: +$('rstSpd').value, headingDeg: +$('rstHdg').value })).json(); inputsFilled = false;
    $('recInfo').textContent = r.saveError || (r.saved ? 'zapisano: ' + r.saved : ''); };
}

// ====================================================================== ANALIZA NAGRAŃ
let rec = null, cur = 0, playing = null;
const rview = { cn: 0, ce: 0, mpp: 10 };
const chartList = [];
const chartDefs = [
  { title: 'Kurs', unit: '°', note: 'liczony narastająco (bez przeskoku 360/0)', d: 1, series: [{ key: 'psi', label: 'kurs', c: '--series-1' }, { key: 'hdgOrd', label: 'kurs zadany (autopilot)', c: '--series-2', dash: true }] },
  { title: 'Prędkość', unit: 'w', d: 2, series: [{ key: 'sog', label: 'nad dnem', c: '--series-1' }, { key: 'stw', label: 'po wodzie', c: '--series-2', dash: true }] },
  { title: 'Ster', unit: '°', d: 1, series: [{ key: 'rud', label: 'wychylenie', c: '--series-1' }, { key: 'rudOrd', label: 'nastawa ręczna', c: '--series-2', dash: true }] },
  { title: 'Prędkość kątowa', unit: '°/min', d: 1, series: [{ key: 'rot', label: 'prędkość kątowa', c: '--series-1' }] },
  { title: 'Dryf', unit: '°', d: 1, series: [{ key: 'drift', label: 'kąt dryfu', c: '--series-1' }] },
  { title: 'Obroty śruby', unit: '/min', d: 1, series: [{ key: 'rpm', label: 'rzeczywiste', c: '--series-1' }, { key: 'rpmOrd', label: 'zadane', c: '--series-2', dash: true }] },
];

function buildCharts() {
  const host = $('charts'); host.innerHTML = ''; chartList.length = 0;
  for (const def of chartDefs) {
    const el = document.createElement('div'); el.className = 'chart';
    const lg = def.series.length > 1 ? def.series.map(s => `<span><i class="${s.dash ? 'dash' : ''}" style="border-color:${css(s.c)}"></i>${s.label}</span>`).join('') : '';
    el.innerHTML = `<div class="hd"><span class="ttl">${def.title} [${def.unit}]</span><span class="lg">${lg}</span><span class="note">${def.note || ''}</span><span class="rd"></span></div><canvas></canvas>`;
    host.appendChild(el);
    const cv = el.querySelector('canvas'), ch = { def, cv, rd: el.querySelector('.rd') };
    const pick = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left; setCursor(Math.round((x - ch.x0) / (ch.x1 - ch.x0) * (rec.t.length - 1))); };
    cv.addEventListener('mousemove', pick); cv.addEventListener('click', pick);
    chartList.push(ch);
  }
}

function drawChart(ch) {
  const { ctx, w, h } = fitCanvas(ch.cv), def = ch.def, n = rec.t.length;
  const x0 = 52, x1 = w - 10, y0 = 8, y1 = h - 20; ch.x0 = x0; ch.x1 = x1;
  ctx.clearRect(0, 0, w, h);
  let lo = Infinity, hi = -Infinity;
  for (const s of def.series) for (const v of rec[s.key]) if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const stp = niceStep((hi - lo) / 3); lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  const X = i => x0 + (x1 - x0) * i / (n - 1), Y = v => y1 - (y1 - y0) * (v - lo) / (hi - lo);
  ctx.font = '11px system-ui'; ctx.fillStyle = css('--text-muted'); ctx.strokeStyle = css('--border'); ctx.lineWidth = 1;
  ctx.textAlign = 'right'; ctx.beginPath();
  for (let v = lo; v <= hi + stp / 2; v += stp) { const y = Math.round(Y(v)) + .5; ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.fillText(f(v, stp < 1 ? 1 : 0), x0 - 6, y + 4); }
  ctx.stroke();
  // oś czasu w minutach
  const T = rec.t[n - 1], ts = niceStep(T / 60 / 8) * 60; ctx.textAlign = 'center';
  for (let t = 0; t <= T; t += ts) ctx.fillText(f(t / 60, ts < 60 ? 1 : 0) + ' min', x0 + (x1 - x0) * t / T, h - 5);
  ctx.textAlign = 'left';
  // serie: linia 2 px; zadane przerywaną
  const skip = Math.max(1, Math.floor(n / (2 * (x1 - x0))));
  for (const s of def.series) {
    ctx.strokeStyle = css(s.c); ctx.lineWidth = 2; ctx.setLineDash(s.dash ? [6, 4] : []); ctx.lineJoin = 'round'; ctx.beginPath();
    let pen = false; const a = rec[s.key];
    for (let i = 0; i < n; i += skip) { const v = a[i]; if (v == null) { pen = false; continue; } if (pen) ctx.lineTo(X(i), Y(v)); else { ctx.moveTo(X(i), Y(v)); pen = true; } }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // kursor wspólny dla wszystkich wykresów i mapy
  const xc = Math.round(X(cur)) + .5;
  ctx.strokeStyle = css('--text-primary'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xc, y0); ctx.lineTo(xc, y1); ctx.stroke();
  for (const s of def.series) { const v = rec[s.key][cur]; if (v == null) continue; ctx.fillStyle = css(s.c); ctx.strokeStyle = css('--surface-1'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(xc, Y(v), 4, 0, 7); ctx.fill(); ctx.stroke(); }
  ch.rd.textContent = def.series.map(s => s.label + ': ' + f(rec[s.key][cur], def.d) + ' ' + def.unit).join('   ');
}

function drawReplayMap() {
  const { ctx, w, h } = fitCanvas($('rmap'));
  drawGrid(ctx, w, h, rview);
  drawPath(ctx, w, h, rview, rec.x, rec.y, rec.x.length, css('--path-rest'), 1.5);
  drawPath(ctx, w, h, rview, rec.x, rec.y, cur + 1, css('--trail'), 2);
  const m = rec.metrics, i0 = rec.t.findIndex(t => t >= m.t0);
  if (i0 > 0) { const [x, y] = toScreen(rview, w, h, rec.x[i0], rec.y[i0]); ctx.fillStyle = css('--series-2'); ctx.strokeStyle = css('--surface-1'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = css('--text-primary'); ctx.font = '11px system-ui'; ctx.fillText('zmiana nastawy (t0)', x + 8, y - 6); }
  drawShip(ctx, w, h, rview, rec.x[cur], rec.y[cur], rec.hdg[cur], css('--ship'), rec);
  drawRose(ctx, w, rec.wind[cur], rec.windDir[cur], rec.cur[cur], rec.curDir[cur]);
}

function setCursor(i) {
  if (!rec) return;
  cur = Math.max(0, Math.min(rec.t.length - 1, i | 0));
  $('rslider').value = cur; $('rclock').textContent = hms(rec.t[cur]);
  drawReplayMap(); chartList.forEach(drawChart);
}

function showMetrics() {
  const m = rec.metrics, L = rec.lpp, rows = [];
  const add = (k, v) => rows.push(`<tr><td>${k}</td><td>${v}</td></tr>`);
  const perL = v => v == null ? '–' : f(v, 0) + ' m (' + f(v / L, 2) + ' L)';
  add('Statek', rec.shipName);
  add('Czas nagrania', hms(m.durationS));
  add('Droga nad dnem', f(m.distanceM / 1852, 2) + ' Mm');
  add('Chwila odniesienia t0', hms(m.t0));
  add('Kurs / prędkość w t0', f(m.heading0Deg, 1) + '° / ' + f(m.speed0Kn, 2) + ' w');
  add('Największa zmiana kursu', f(m.headingChangeDeg, 1) + '°');
  add('Wysunięcie (90°)', perL(m.advanceM));
  add('Przesunięcie boczne (90°)', perL(m.transferM));
  add('Średnica taktyczna (180°)', perL(m.tacticalDiameterM));
  add('Średnica ustalona', perL(m.steadyDiameterM));
  add('Czas do 90° / 180° / 360°', [m.time90S, m.time180S, m.time360S].map(t => t == null ? '–' : f(t, 0) + ' s').join(' / '));
  add('Prędkość najmniejsza / końcowa', f(m.minSpeedKn, 2) + ' / ' + f(m.finalSpeedKn, 2) + ' w');
  add('Największa prędkość kątowa', f(m.maxRotDegMin, 1) + ' °/min');
  add('Największy dryf', f(m.maxDriftDeg, 1) + '°');
  add('Największe wychylenie steru', f(m.maxRudderDeg, 1) + '°');
  let check;
  if (rec.resimPosErr == null) check = 'nie wykonano – ' + rec.resimNote + '.';
  else if (rec.resimPosErr < 0.01) check = 'ponowne przeliczenie zgodne – różnica pozycji ' + rec.resimPosErr.toExponential(1) + ' m.';
  else check = '<span class="warn">ponowne przeliczenie NIEZGODNE</span> – różnica pozycji ' + f(rec.resimPosErr, 1) + ' m, kursu ' + f(rec.resimHdgErrDeg, 2) + '°. Dane statku w pliku ' + rec.shipFile + ' zmieniły się od czasu nagrania.';
  $('metrics').innerHTML = `<h2>${rec.name || rec.file}</h2><table>${rows.join('')}</table>` +
    `<p class="note">Wielkości drogi liczone nad dnem, w układzie kursu z chwili t0. L = ${f(L, 0)} m.</p>` +
    `<p class="note">Kontrola: ${check}</p>`;
}

async function openRec(file) {
  stopPlay();
  rec = await (await fetch('/api/rec/get?file=' + encodeURIComponent(file))).json();
  $('rempty').style.display = 'none'; $('rcontent').style.display = '';
  document.querySelectorAll('#reclist button').forEach(b => b.classList.toggle('on', b.dataset.file === file));
  // dopasowanie widoku do całej trajektorii
  const nmin = Math.min(...rec.x), nmax = Math.max(...rec.x), emin = Math.min(...rec.y), emax = Math.max(...rec.y);
  const cv = $('rmap'); rview.cn = (nmin + nmax) / 2; rview.ce = (emin + emax) / 2;
  rview.mpp = Math.max(0.5, 1.25 * Math.max((nmax - nmin + rec.loa) / cv.clientHeight, (emax - emin + rec.loa) / cv.clientWidth));
  $('rslider').max = rec.t.length - 1;
  buildCharts(); showMetrics(); setCursor(0);
}

async function loadList() {
  const list = await (await fetch('/api/rec/list')).json(), host = $('reclist');
  host.innerHTML = list.length ? '' : '<div class="note">Brak nagrań.</div>';
  for (const r of list) {
    const b = document.createElement('button'); b.dataset.file = r.file;
    b.innerHTML = `<b>${r.name || '(bez nazwy)'}</b><br><span class="note">${r.file} · ${r.sizeKb} kB</span>`;
    b.onclick = () => openRec(r.file); host.appendChild(b);
    if (rec && rec.file === r.file) b.classList.add('on');
  }
}

function stopPlay() { if (playing) { clearInterval(playing); playing = null; } $('rplay').textContent = '▶ Odtwórz'; }
function wireReplay() {
  $('recRefresh').onclick = loadList;
  $('rslider').oninput = () => setCursor(+$('rslider').value);
  $('rplay').onclick = () => {
    if (playing) { stopPlay(); return; }
    if (cur >= rec.t.length - 1) setCursor(0);
    $('rplay').textContent = '❚❚ Pauza';
    let acc = 0;                                   // wiersz nagrania = 0,5 s; odświeżanie co 50 ms
    playing = setInterval(() => { acc += +$('rspeed').value * 0.05 / 0.5; const k = Math.floor(acc); acc -= k; if (cur + k >= rec.t.length - 1) { setCursor(rec.t.length - 1); stopPlay(); } else setCursor(cur + k); }, 50);
  };
  $('rmap').addEventListener('wheel', e => { e.preventDefault(); rview.mpp = Math.min(400, Math.max(0.3, rview.mpp * (e.deltaY > 0 ? 1.2 : 1 / 1.2))); drawReplayMap(); }, { passive: false });
}

// ====================================================================== wybór statku
// Dopasowuje interfejs do wczytanego statku: opis, zakres nastawy prędkości, przyciski, stan początkowy.
async function applyShip() {
  ship = await (await fetch('/api/ship', { cache: 'no-store' })).json();
  $('shipname').textContent = `${f(ship.loa, 0)} × ${f(ship.b, 0)} m · T ${f(ship.draught, 1)} m · ${f(ship.maxSpeedKn, 1)} w`;
  $('shipSel').value = ship.file;
  $('spdOrd').max = ship.maxSpeedKn; $('spdOrd').min = -ship.asternSpeedKn; $('rstSpd').max = ship.maxSpeedKn; $('rstSpd').value = ship.maxSpeedKn;
  document.querySelectorAll('[data-frac]').forEach(b => {
    const v = +b.dataset.frac === 1 ? ship.maxSpeedKn : Math.round(ship.maxSpeedKn * +b.dataset.frac * 2) / 2;
    b.dataset.spd = v; b.textContent = f(v, v % 1 ? 1 : 0);
  });
  document.querySelectorAll('[data-afrac]').forEach(b => {
    const v = Math.round(ship.asternSpeedKn * +b.dataset.afrac * 2) / 2;
    b.dataset.spd = -v; b.textContent = (+b.dataset.afrac === 1 ? '⇐ ' : '← ') + f(v, v % 1 ? 1 : 0);
  });
  inputsFilled = false;                 // nastawy na ekranie odczytać od nowa ze stanu
}
async function loadShips() {
  const list = await (await fetch('/api/ships', { cache: 'no-store' })).json(), sel = $('shipSel');
  sel.innerHTML = '';
  for (const s of list) {
    const o = document.createElement('option'); o.value = s.file;
    o.textContent = s.error ? s.file + ' – błąd w pliku' : s.name; o.disabled = !!s.error; o.title = s.error || s.file;
    sel.appendChild(o);
  }
}
function wireShips() {
  $('shipSel').onchange = async () => {
    const r = await post('/api/ship/select', { file: $('shipSel').value });
    if (!r.ok) { const e = await r.json(); window.console.error(e.error); $('shipname').textContent = 'nie wczytano: ' + e.error; $('shipSel').value = ship.file; return; }
    trailN.length = 0; trailE.length = 0; $('recInfo').textContent = '';
    await applyShip();
  };
}

// ====================================================================== start
function showTab(which) {
  $('bridge').classList.toggle('on', which === 'bridge'); $('replay').classList.toggle('on', which === 'replay');
  $('tabBridge').classList.toggle('on', which === 'bridge'); $('tabReplay').classList.toggle('on', which === 'replay');
  if (which === 'replay') { loadList(); if (rec) setCursor(cur); }
}
window.addEventListener('resize', () => { if (rec && $('replay').classList.contains('on')) setCursor(cur); });

(async function start() {
  await loadShips(); await applyShip(); wireShips();
  $('tabBridge').onclick = () => showTab('bridge'); $('tabReplay').onclick = () => showTab('replay');
  wireBridge(); wireReplay();
  setInterval(poll, 100); poll();
  // adres .../#analiza=<plik.csv> otwiera od razu analizę nagrania
  if (location.hash.startsWith('#analiza')) { showTab('replay'); const file = decodeURIComponent(location.hash.split('=')[1] || ''); if (file) openRec(file); }
})();
