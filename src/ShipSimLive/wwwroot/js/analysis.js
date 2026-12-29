// Analiza nagrań w stylu mostka ShipSim 2027: tor na mapie ENC (ta sama mapa co w symulacji),
// przyrządy w chwili kursora, odtwarzanie, wykresy ze wspólnym kursorem, wskaźniki próby.
// Dane i ponowne przeliczenie nagrania liczy serwer (/api/rec/get), tak jak w poprzedniej wersji.

import { setOrigin, toLL, D2R, KN, fx, hms, fmtLat, fmtLon } from './geo.js';
import { Chart } from './chart.js';
import * as G from './instruments.js';
import { initApp } from './sim.js';
import { layerPicker } from './layers.js';
import { T as TC, alpha, bindThemePicker } from './theme.js';

const $ = id => document.getElementById(id);
const C1 = '@1', C2 = '@2';   // kolory serii z bieżącego zestawu (theme.js)
const sc = c => c === C1 ? TC.hi : c === C2 ? TC.acc : c;
let rec = null, cur = 0, playing = null, map = null, follow = false;

// ---------------------------------------------------------------- położenie toru na mapie
// Nagrania od wersji z mapą mają w nagłówku punkt (0, 0); starsze pokazuje się od punktu zastępczego,
// który można przenieść kliknięciem na mapie (zapamiętany w przeglądarce dla danego pliku).
async function anchorFor(r) {
  if (r.lat0 != null) return { lat: r.lat0, lon: r.lon0, real: true };
  const saved = JSON.parse(localStorage.getItem('shipsim.anchor.' + r.file) || 'null');
  if (saved) return { ...saved, real: false };
  const cfg = JSON.parse(localStorage.getItem('shipsim.cfg') || '{}');
  if (cfg.lat != null) return { lat: cfg.lat, lon: cfg.lon, real: false };
  return { lat: 54.6, lon: 15.5, real: false };     // otwarte morze, Bałtyk Południowy
}

function geoNote() {
  $('geoNote').innerHTML = rec.anchor.real ? '' :
    `Nagranie bez położenia na mapie (zapisane przed wersją z mapą). Tor zaczyna się w ${fmtLat(rec.anchor.lat)} ${fmtLon(rec.anchor.lon)} – kliknij na mapie, aby przenieść początek.`;
}

// ---------------------------------------------------------------- mapa
function initMap() {
  map = new Chart($('rmap'), {
    onClick: (lat, lon) => {
      if (!rec || rec.anchor.real) return;
      rec.anchor = { lat, lon, real: false };
      localStorage.setItem('shipsim.anchor.' + rec.file, JSON.stringify({ lat, lon }));
      setOrigin(lat, lon); geoNote(); fit();
    },
    onUserPan: () => { follow = false; $('followBtn').classList.remove('on'); },
  });
  map.overlay = drawOverlay;
  layerPicker($('layersAn'), map);
  $('ghostOn').onchange = $('ghostStep').onchange = () => { map.dirty = true; };
  $('fitBtn').onclick = fit;
  $('followBtn').onclick = () => { follow = !follow; $('followBtn').classList.toggle('on', follow); map.dirty = true; };
  const loop = () => { requestAnimationFrame(loop); if (rec && (map.dirty || follow)) { if (follow) { const [la, lo] = toLL(rec.x[cur], rec.y[cur]); map.setView(la, lo); } map.draw(); } };
  loop();
}

function fit() {
  const n0 = Math.min(...rec.x), n1 = Math.max(...rec.x), e0 = Math.min(...rec.y), e1 = Math.max(...rec.y);
  const [la, lo] = toLL((n0 + n1) / 2, (e0 + e1) / 2);
  const w = map.cv.clientWidth || 800, h = map.cv.clientHeight || 400;
  const mpp = Math.max(1, 1.3 * Math.max((n1 - n0 + rec.loa) / h, (e1 - e0 + rec.loa) / w));
  const z = Math.log2(156543.03 * Math.cos(la * D2R) / mpp);
  map.setView(la, lo, Math.max(6, Math.min(17.5, z)));
}

function drawOverlay(ctx, ch) {
  if (!rec) return;
  const night = ch.palette === 'night' || ch.palette === 'dusk', n = rec.t.length;
  const pts = rec.x.map((x, i) => [x, rec.y[i]]);
  ch.lineNE(ctx, pts, night ? 'rgba(200,210,220,.45)' : 'rgba(60,70,80,.45)', 1.5, [5, 4]);
  ch.lineNE(ctx, pts.slice(0, cur + 1), night ? '#e0bf6a' : TC.track, 2.5);
  // sylwetki co zadany czas
  if ($('ghostOn').checked) {
    const step = +$('ghostStep').value; let next = 0;
    for (let i = 0; i < n; i++) if (rec.t[i] >= next) {
      next = rec.t[i] + step;
      ch.hull(ctx, rec.x[i], rec.y[i], rec.hdg[i], rec.loa, rec.b, null, i <= cur ? (night ? 'rgba(255,179,71,.6)' : alpha(TC.track, 0.6)) : (night ? 'rgba(200,210,220,.3)' : 'rgba(60,70,80,.3)'), 8);
    }
  }
  // chwila odniesienia t0
  const i0 = rec.t.findIndex(t => t >= rec.metrics.t0);
  if (i0 > 0) {
    const [x, y] = ch.projectNE(rec.x[i0], rec.y[i0]);
    ctx.fillStyle = TC.acc; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ch.ink(); ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText('t0 – zmiana nastawy', x + 8, y - 6);
  }
  // statek w chwili kursora: linia kursu i wektor COG/SOG (3 min)
  const xn = rec.x[cur], ye = rec.y[cur], hdg = rec.hdg[cur];
  const [sx, sy] = ch.projectNE(xn, ye), ink = night ? '#e0bf6a' : '#1b1b1b';
  const [hx, hy] = ch.projectNE(xn + 1852 * Math.cos(hdg * D2R), ye + 1852 * Math.sin(hdg * D2R));
  ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
  const vl = rec.sog[cur] * KN * 180, [vx, vy] = ch.projectNE(xn + vl * Math.cos(rec.cog[cur] * D2R), ye + vl * Math.sin(rec.cog[cur] * D2R));
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(vx, vy); ctx.stroke();
  ch.hull(ctx, xn, ye, hdg, rec.loa, rec.b, night ? 'rgba(255,179,71,.5)' : 'rgba(255,255,255,.75)', ink, 16);
  $('cursorInfo').textContent = ch.cursorText(xn, ye);
}

// ---------------------------------------------------------------- przyrządy w chwili kursora
function showInstruments() {
  const i = cur, ap = rec.hdgOrd[i] != null;
  $('cHdg').textContent = fx(rec.hdg[i], 1); $('cCog').textContent = fx(rec.cog[i], 1); $('cSog').textContent = fx(rec.sog[i], 1);
  $('cStw').textContent = fx(rec.stw[i], 1); $('cRot').textContent = fx(rec.rot[i], 1); $('cDrift').textContent = fx(rec.drift[i], 1);
  $('cRpm').textContent = fx(rec.rpm[i], 0);
  $('cDepth').textContent = rec.depth && rec.depth[i] > 0 ? fx(rec.depth[i], 1) : 'głęboka';
  $('cEnv').textContent = `${rec.wind[i] > 0.2 ? fx(rec.wind[i], 0) + ' w' : '0'} / ${rec.cur[i] > 0.05 ? fx(rec.cur[i], 1) + ' w' : '0'}`;
  const setHdg = ap ? ((rec.hdgOrd[i] % 360) + 360) % 360 : null;
  G.compass($('gComp'), rec.hdg[i], setHdg, rec.cog[i], ap);
  G.rotGauge($('gRot'), rec.rot[i]); $('gRotBig').textContent = fx(rec.rot[i], 1) + '°/min';
  G.rudderGauge($('gRud'), rec.rud[i], rec.rudOrd[i]);
  $('gRudTag').textContent = ap ? 'AUTOPILOT' : `nastawa ${fx(Math.abs(rec.rudOrd[i] ?? 0), 0)}°`;
}

// ---------------------------------------------------------------- wykresy
const chartDefs = [
  { title: 'Kurs', unit: '°', note: 'narastająco, bez przeskoku 360/0', d: 1, series: [{ key: 'psi', label: 'kurs', c: C1 }, { key: 'hdgOrd', label: 'kurs zadany (AP)', c: C2, dash: true }] },
  { title: 'Prędkość', unit: 'w', d: 2, series: [{ key: 'sog', label: 'nad dnem', c: C1 }, { key: 'stw', label: 'po wodzie', c: C2, dash: true }] },
  { title: 'Ster', unit: '°', d: 1, series: [{ key: 'rud', label: 'wychylenie', c: C1 }, { key: 'rudOrd', label: 'nastawa ręczna', c: C2, dash: true }] },
  { title: 'Prędkość kątowa', unit: '°/min', d: 1, series: [{ key: 'rot', label: 'ROT', c: C1 }] },
  { title: 'Dryf', unit: '°', d: 1, series: [{ key: 'drift', label: 'kąt dryfu', c: C1 }] },
  { title: 'Obroty śruby', unit: '/min', d: 1, series: [{ key: 'rpm', label: 'rzeczywiste', c: C1 }, { key: 'rpmOrd', label: 'zadane', c: C2, dash: true }] },
  { title: 'Przechył i przegłębienie', unit: '°', d: 2, onlyIf: r => r.sixDof, note: 'przechył + na prawą burtę, przegłębienie + dziób w górę', series: [{ key: 'roll', label: 'przechył', c: C1 }, { key: 'pitch', label: 'przegłębienie', c: C2, dash: true }] },
  { title: 'Głębokość', unit: 'm', d: 1, onlyIf: r => r.depth && r.depth.some(v => v > 0), series: [{ key: 'depth', label: 'głębokość (0 = głęboka)', c: C1 }] },
];
const charts = [];
const niceStep = raw => { const p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

function buildCharts() {
  const host = $('charts'); host.innerHTML = ''; charts.length = 0;
  for (const def of chartDefs) {
    if (def.onlyIf && !def.onlyIf(rec)) continue;
    const el = document.createElement('div'); el.className = 'chart';
    const lg = def.series.length > 1 ? def.series.map(s => `<span><i class="${s.dash ? 'dash' : ''}" style="border-color:${sc(s.c)}"></i>${s.label}</span>`).join('') : '';
    el.innerHTML = `<div class="hd"><span class="ttl">${def.title.toUpperCase()} [${def.unit}]</span><span class="lg">${lg}</span><span class="note">${def.note || ''}</span><span class="rd"></span></div><canvas></canvas>`;
    host.appendChild(el);
    const cv = el.querySelector('canvas'), ch = { def, cv, rd: el.querySelector('.rd') };
    const pick = e => { if (e.type === 'mousemove' && !e.buttons) return; const b = cv.getBoundingClientRect(); setCursor(Math.round((e.clientX - b.left - ch.x0) / (ch.x1 - ch.x0) * (rec.t.length - 1))); };
    cv.addEventListener('mousemove', pick); cv.addEventListener('mousedown', pick);
    charts.push(ch);
  }
}

function drawChart(ch) {
  const { ctx, w, h } = G.fit(ch.cv), def = ch.def, n = rec.t.length;
  const x0 = 52, x1 = w - 10, y0 = 8, y1 = h - 20; ch.x0 = x0; ch.x1 = x1;
  let lo = Infinity, hi = -Infinity;
  for (const s of def.series) for (const v of rec[s.key]) if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const stp = niceStep((hi - lo) / 3); lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  const X = i => x0 + (x1 - x0) * i / Math.max(1, n - 1), Y = v => y1 - (y1 - y0) * (v - lo) / (hi - lo);
  ctx.font = '10px system-ui'; ctx.fillStyle = TC.mute; ctx.strokeStyle = TC.line; ctx.lineWidth = 1; ctx.textAlign = 'right';
  ctx.beginPath();
  for (let v = lo; v <= hi + stp / 2; v += stp) { const y = Math.round(Y(v)) + .5; ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.fillText(fx(v, stp < 1 ? 1 : 0), x0 - 6, y + 3); }
  ctx.stroke();
  const T = rec.t[n - 1] || 1, inS = T < 180, ts = inS ? niceStep(T / 8) : niceStep(T / 60 / 8) * 60; ctx.textAlign = 'center';
  for (let t = 0; t <= T; t += ts) ctx.fillText(inS ? fx(t, ts < 1 ? 1 : 0) + ' s' : fx(t / 60, ts < 60 ? 1 : 0) + ' min', x0 + (x1 - x0) * t / T, h - 5);
  // część przebyta jaśniej, przyszła przygaszona
  const skip = Math.max(1, Math.floor(n / (2 * (x1 - x0))));
  for (const s of def.series) {
    ctx.strokeStyle = sc(s.c); ctx.lineWidth = 2; ctx.setLineDash(s.dash ? [6, 4] : []); ctx.lineJoin = 'round';
    const a = rec[s.key];
    for (const [from, to, alpha] of [[0, cur, 1], [cur, n - 1, 0.35]]) {
      ctx.globalAlpha = alpha; ctx.beginPath(); let pen = false;
      for (let i = from; i <= to; i += skip) { const v = a[i]; if (v == null) { pen = false; continue; } if (pen) ctx.lineTo(X(i), Y(v)); else { ctx.moveTo(X(i), Y(v)); pen = true; } }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([]);
  const xc = Math.round(X(cur)) + .5;
  ctx.strokeStyle = TC.text; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xc, y0); ctx.lineTo(xc, y1); ctx.stroke();
  for (const s of def.series) { const v = rec[s.key][cur]; if (v == null) continue; ctx.fillStyle = sc(s.c); ctx.strokeStyle = TC.card; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(xc, Y(v), 4, 0, 7); ctx.fill(); ctx.stroke(); }
  ch.rd.textContent = def.series.map(s => s.label + ': ' + fx(rec[s.key][cur], def.d)).join('   ');
}

// ---------------------------------------------------------------- wskaźniki
function showMetrics() {
  const m = rec.metrics, L = rec.lpp, rows = [];
  const add = (k, v) => rows.push(`<tr><td>${k}</td><td>${v}</td></tr>`);
  const perL = v => v == null ? '–' : fx(v, 0) + ' m (' + fx(v / L, 2) + ' L)';
  add('Statek', rec.shipName);
  add('Czas nagrania', hms(m.durationS));
  add('Droga nad dnem', fx(m.distanceM / 1852, 2) + ' Mm');
  add('Chwila odniesienia t0', hms(m.t0));
  add('Kurs / prędkość w t0', fx(m.heading0Deg, 1) + '° / ' + fx(m.speed0Kn, 2) + ' w');
  add('Największa zmiana kursu', fx(m.headingChangeDeg, 1) + '°');
  add('Wysunięcie (90°)', perL(m.advanceM));
  add('Przesunięcie boczne (90°)', perL(m.transferM));
  add('Średnica taktyczna (180°)', perL(m.tacticalDiameterM));
  add('Średnica ustalona', perL(m.steadyDiameterM));
  add('Czas do 90° / 180° / 360°', [m.time90S, m.time180S, m.time360S].map(t => t == null ? '–' : fx(t, 0) + ' s').join(' / '));
  add('Prędkość najmn. / końcowa', fx(m.minSpeedKn, 2) + ' / ' + fx(m.finalSpeedKn, 2) + ' w');
  add('Największa prędkość kątowa', fx(m.maxRotDegMin, 1) + ' °/min');
  add('Największy dryf', fx(m.maxDriftDeg, 1) + '°');
  add('Największe wychylenie steru', fx(m.maxRudderDeg, 1) + '°');
  add('Początek toru', rec.anchor.real ? `${fmtLat(rec.anchor.lat)} ${fmtLon(rec.anchor.lon)}` : 'nie zapisany');
  let check;
  if (rec.resimPosErr == null) check = 'nie wykonano – ' + rec.resimNote + '.';
  else if (rec.resimPosErr < 0.01) check = '<span class="ok">zgodne</span> – różnica pozycji ' + rec.resimPosErr.toExponential(1) + ' m.';
  else check = '<span class="warn">NIEZGODNE</span> – różnica pozycji ' + fx(rec.resimPosErr, 1) + ' m, kursu ' + fx(rec.resimHdgErrDeg, 2) + '°. Dane statku w pliku ' + rec.shipFile + ' zmieniły się od czasu nagrania.';
  $('metrics').innerHTML = `<h3>WSKAŹNIKI PRÓBY</h3><h2>${rec.name || rec.file}</h2><table>${rows.join('')}</table>` +
    `<p class="note">Wielkości drogi liczone nad dnem, w układzie kursu z chwili t0. L = ${fx(L, 0)} m.</p>` +
    `<p class="note">Ponowne przeliczenie nagrania: ${check}</p>`;
}

// ---------------------------------------------------------------- kursor, odtwarzanie, lista
function setCursor(i) {
  if (!rec) return;
  cur = Math.max(0, Math.min(rec.t.length - 1, i | 0));
  $('rslider').value = cur; $('rclock').textContent = hms(rec.t[cur]);
  map.dirty = true; showInstruments(); charts.forEach(drawChart);
}

async function openRec(file) {
  stopPlay();
  const r = await (await fetch('/api/rec/get?file=' + encodeURIComponent(file), { cache: 'no-store' })).json();
  r.file = file;
  r.anchor = await anchorFor(r);
  rec = r;
  setOrigin(rec.anchor.lat, rec.anchor.lon);
  $('rempty').style.display = 'none'; $('rcontent').style.display = '';
  document.querySelectorAll('#reclist button').forEach(b => b.classList.toggle('on', b.dataset.file === file));
  $('rslider').max = rec.t.length - 1;
  geoNote(); buildCharts(); showMetrics();
  requestAnimationFrame(() => { fit(); setCursor(0); });
}

let listKey = '';
async function loadList() {
  const list = await (await fetch('/api/rec/list', { cache: 'no-store' })).json(), host = $('reclist');
  let recording = false;
  try { recording = (await (await fetch('/api/state', { cache: 'no-store' })).json()).recording; } catch (e) { /* lista jest ważniejsza */ }
  const key = JSON.stringify([list, recording]);
  if (key === listKey) return;                     // bez zmian: podmiana przycisków w trakcie kliknięcia gubi kliknięcie
  listKey = key;
  host.innerHTML = (recording ? '<div class="note">Trwa nagrywanie. Pojawi się tu po kliknięciu „Zapisz” na mostku.</div>' : '')
    + (list.length || recording ? '' : '<div class="note">Brak nagrań. Nagrywanie włącza przycisk REC na mostku; ten sam przycisk kończy je i zapisuje.</div>');
  for (const r of list) {
    const b = document.createElement('button'); b.dataset.file = r.file;
    b.innerHTML = `<b>${r.name || '(bez nazwy)'}</b><br><span class="meta">${r.file} · ${r.sizeKb} kB</span>`;
    b.onclick = () => openRec(r.file); host.appendChild(b);
    if (rec && rec.file === r.file) b.classList.add('on');
  }
}

function stopPlay() { if (playing) { clearInterval(playing); playing = null; } $('rplay').textContent = '▶ Odtwórz'; }

function wire() {
  $('recRefresh').onclick = loadList;
  window.addEventListener('focus', loadList);      // nagranie zrobione w innej karcie
  $('rslider').oninput = () => setCursor(+$('rslider').value);
  $('rplay').onclick = () => {
    if (playing) { stopPlay(); return; }
    if (cur >= rec.t.length - 1) setCursor(0);
    $('rplay').textContent = '❚❚ Pauza';
    let acc = 0;                                   // wiersz nagrania = 0,5 s; odświeżanie co 50 ms
    playing = setInterval(() => {
      acc += +$('rspeed').value * 0.05 / 0.5; const k = Math.floor(acc); acc -= k;
      if (cur + k >= rec.t.length - 1) { setCursor(rec.t.length - 1); stopPlay(); } else setCursor(cur + k);
    }, 50);
  };
  document.addEventListener('keydown', e => {
    if (!rec || /INPUT|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === ' ') { $('rplay').click(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') setCursor(cur - (e.shiftKey ? 120 : 10));
    else if (e.key === 'ArrowRight') setCursor(cur + (e.shiftKey ? 120 : 10));
  });
  window.addEventListener('resize', () => { if (rec) { map.dirty = true; charts.forEach(drawChart); } });
}

initMap();
wire();
bindThemePicker($('themeSel'), null, () => { map.dirty = true; if (rec) { buildCharts(); setCursor(cur); } });
initApp();
await loadList();
const want = new URLSearchParams(location.search).get('plik');
if (want) openRec(want);
