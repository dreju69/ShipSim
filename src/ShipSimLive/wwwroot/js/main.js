// ShipSim 2027 – interfejs: ekran ustawień, mapa ENC, radar, widok 3D, przyrządy, sterowanie.
// Fizyka własnego statku liczy się na serwerze (C#, model MMG); tu tylko nastawy i obraz.

import { setOrigin, geo, toLL, toNE, D2R, R2D, KN, NM, wrap360, wrap180, fx, hms, fmtLat, fmtLon } from './geo.js';
import { ensureMask, maskNE, maskLL, CLS, tilesOk, tilesErr } from './tiles.js';
import * as tiles from './tiles.js';
import { ensureMarks, reproject } from './seamarks.js';
import * as sm from './seamarks.js';
import { sim, post, initApp, loadShip, startPolling, onState, pose, orders, env, run, keepPolling } from './sim.js';
import { traffic, setupTraffic, updateTraffic, velNE } from './traffic.js';
import { Chart, predict } from './chart.js';
import { Radar } from './radar.js';
import { View3D } from './view3d.js';
import { ShipPreview } from './shippreview.js';
import { RoutePlanner } from './route.js';
import * as G from './instruments.js';
import { layerPicker, encForTimeOfDay } from './layers.js';
import { definePanel, isOut, focusPanel, setWindowKeys, setIdle, setOnBlocked, checkClosed, publishWindows } from './windows.js';
import { T as TC, alpha, bindThemePicker, themeName } from './theme.js';

// Wszystkie elementy są zapamiętane na starcie, bo radar i mapa mogą być w innym oknie, czyli poza tym dokumentem.
const els = {};
document.querySelectorAll('[id]').forEach(el => { els[el.id] = el; });
const $ = id => els[id];

// Miejsca startu – współrzędne przybliżone; dokładne położenie wybiera się kliknięciem na mapie.
const PLACES = [
  { name: 'Zatoka Pomorska – podejście do Świnoujścia', lat: 54.000, lon: 14.270, hdg: 169, spd: 8, zoom: 12 },
  { name: 'Świnoujście – tor podejściowy przed główkami', lat: 53.950, lon: 14.282, hdg: 169, spd: 6, zoom: 13.5 },
  { name: 'Zalew Szczeciński – środek akwenu', lat: 53.760, lon: 14.420, hdg: 150, spd: 8, zoom: 11.5 },
  { name: 'Zatoka Gdańska – podejście do Portu Północnego', lat: 54.450, lon: 18.720, hdg: 195, spd: 8, zoom: 12 },
  { name: 'Otwarte morze – Bałtyk Południowy', lat: 54.600, lon: 15.500, hdg: 90, spd: 12, zoom: 10 },
  { name: 'Wybrane na mapie', custom: true },
];

const DEF = { ship: 'kvlcc2.json', place: 0, lat: 54.0, lon: 14.27, hdg: 169, spd: 8, wDir: 240, wKn: 0, cDir: 0, cKn: 0, depth: 0, tod: 'day', vis: 15, sea: 2, rain: 0, trN: 5 };
let cfg = { ...DEF, ...JSON.parse(localStorage.getItem('shipsim.cfg') || '{}') };
const saveCfg = () => localStorage.setItem('shipsim.cfg', JSON.stringify(cfg));
let runInfo = JSON.parse(localStorage.getItem('shipsim.run') || 'null');

let mode = 'setup', viewMode = 'split', radarOn = true;
let setupChart, chart, radar, v3d, preview, route;
let trail = [], trailT = -1;
let telIdx = 5;

// ====================================================================== USTAWIENIA
async function initSetup() {
  // statki
  try {
    const list = await (await fetch('/api/ships', { cache: 'no-store' })).json();
    $('shipSel').innerHTML = list.map(s => `<option value="${s.file}" ${s.error ? 'disabled' : ''}>${s.name || s.file}${s.error ? ' – błąd pliku' : ''}</option>`).join('');
    if (list.find(s => s.file === cfg.ship && !s.error)) $('shipSel').value = cfg.ship;
    $('srvNote').textContent = '';
  } catch { $('srvNote').textContent = 'Brak połączenia z programem ShipSimLive (dotnet run).'; }
  try { await loadShip(); await matchShip(); } catch { }
  // model 3D wybranego statku; bez WebGL ekran startowy działa dalej, tylko bez podglądu
  try { preview = new ShipPreview($('shipPreview'), { visible: () => mode === 'setup' }); }
  catch { $('shipPreview').parentElement.hidden = true; }
  $('shipSel').onchange = async () => {
    cfg.ship = $('shipSel').value; cfg.draught = null; saveCfg();      // nowy statek zaczyna od swojego zanurzenia projektowego
    await selectShip();
  };
  $('draught').onchange = async () => {
    const s = sim.ship, v = +$('draught').value;
    cfg.draught = Math.max(s.draughtMin, Math.min(s.draughtMax, v > 0 ? v : s.draught)); saveCfg();
    await selectShip();
  };
  async function selectShip() {
    const r = await post('/api/ship/select', { file: cfg.ship, draught: cfg.draught || null });
    if (!r.ok) { alert((await r.json()).error); return; }
    showAutoSaved(await r.json());
    await loadShip(); runInfo = null; localStorage.removeItem('shipsim.run'); refreshSetup();
  }
  // miejsca
  $('placeSel').innerHTML = PLACES.map((p, i) => `<option value="${i}">${p.name}</option>`).join('');
  $('placeSel').value = cfg.place;
  $('placeSel').onchange = () => {
    cfg.place = +$('placeSel').value; const p = PLACES[cfg.place];
    if (!p.custom) { Object.assign(cfg, { lat: p.lat, lon: p.lon, hdg: p.hdg, spd: p.spd }); setupChart.setView(p.lat, p.lon, p.zoom); }
    fillInputs(); refreshSetup();
  };
  const bind = (id, key, num = true) => { $(id).onchange = $(id).oninput = () => { cfg[key] = num ? +$(id).value : $(id).value; saveCfg(); refreshSetup(); }; };
  bind('stHdg', 'hdg'); bind('stSpd', 'spd'); bind('wDir', 'wDir'); bind('wKn', 'wKn'); bind('cDir', 'cDir'); bind('cKn', 'cKn'); bind('depth', 'depth');
  bind('tod', 'tod', false); bind('vis', 'vis'); bind('sea', 'sea'); bind('rain', 'rain'); bind('trN', 'trN');
  document.querySelectorAll('[data-wind]').forEach(b => b.onclick = () => { cfg.wKn = +b.dataset.wind; fillInputs(); refreshSetup(); });
  fillInputs();

  setupChart = new Chart($('setupChart'), {
    onClick: (lat, lon) => {
      cfg.lat = lat; cfg.lon = lon; cfg.place = PLACES.length - 1; $('placeSel').value = cfg.place; refreshSetup();
    },
  });
  layerPicker($('layersSetup'), setupChart);
  setupChart.follow = false;
  setupChart.setView(cfg.lat, cfg.lon, PLACES[cfg.place]?.zoom || 12);
  setupChart.overlay = (ctx, ch) => {
    const [x, y] = ch.project(cfg.lat, cfg.lon);
    setOrigin(cfg.lat, cfg.lon);
    ch.hull(ctx, 0, 0, cfg.hdg, sim.ship.loa, sim.ship.b, alpha(TC.blue, 0.55), TC.track, 16);
    const a = (cfg.hdg - ch.rot) * D2R;
    ctx.strokeStyle = TC.track; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * 120, y - Math.cos(a) * 120); ctx.stroke(); ctx.setLineDash([]);
    $('setupTip').textContent = ch.cursor ? ch.cursorText() : 'Kliknij na mapie, aby wybrać miejsce startu';
  };
  const themeSum = () => { $('sumTheme').textContent = themeName(); };
  bindThemePicker($('themeSel'), $('themeSw'), () => { themeSum(); setupChart.dirty = true; });
  themeSum();
  $('startBtn').onclick = startRun;
  $('resumeBtn').onclick = resumeRun;
  $('helpBtn').onclick = () => $('help').showModal();
  initApp();
  refreshSetup();
}

// Po ponownym uruchomieniu programu serwer ma statek domyślny, a przeglądarka pamięta ostatni wybór.
// Trwająca symulacja ma pierwszeństwo; w przeciwnym razie serwer dostaje statek z listy.
async function matchShip() {
  const want = $('shipSel').value;
  if (!want || sim.ship.file === want) return;
  const st = await (await fetch('/api/state', { cache: 'no-store' })).json();
  if (st.t > 0) { cfg.ship = $('shipSel').value = sim.ship.file; return; }
  const r = await post('/api/ship/select', { file: want, draught: cfg.draught || null });
  if (r.ok) await loadShip();
}

function fillInputs() {
  $('stHdg').value = cfg.hdg; $('stSpd').value = cfg.spd; $('wDir').value = cfg.wDir; $('wKn').value = cfg.wKn;
  $('cDir').value = cfg.cDir; $('cKn').value = cfg.cKn; $('depth').value = cfg.depth; $('tod').value = cfg.tod; $('vis').value = cfg.vis; $('sea').value = cfg.sea;
  $('rain').value = String(cfg.rain); $('trN').value = cfg.trN;
}

function refreshSetup() {
  saveCfg();
  const s = sim.ship;
  preview?.show(s);
  $('shipInfo').textContent = `${s.name}: LOA ${fx(s.loa, 0)} m, Lpp ${fx(s.lpp, 0)} m, B ${fx(s.b, 0)} m, T ${fx(s.draught, 1)} m${s.sixDof ? `, wyporność ${fx(s.displacementT, 0)} t, GM ${fx(s.gm, 2)} m, 6 stopni swobody` : ''}; prędkość eksploatacyjna ${fx(s.maxSpeedKn, 1)} w, wstecz do ${fx(s.asternSpeedKn, 1)} w.`;
  $('draughtRow').hidden = !(s.draughtMax > 0);
  if (s.draughtMax > 0 && document.activeElement !== $('draught')) { $('draught').min = s.draughtMin; $('draught').max = s.draughtMax; $('draught').value = +s.draught.toFixed(2); }
  $('sumShip').textContent = `${s.name.split(' ')[0]} · ${fx(s.loa, 0)} m`;
  const pl = PLACES[cfg.place];
  $('sumStart').textContent = pl.custom ? 'na mapie' : pl.name.split(' – ')[0];
  const land = maskLL(cfg.lat, cfg.lon);
  $('stPos').innerHTML = `${fmtLat(cfg.lat)} ${fmtLon(cfg.lon)}` + (land !== CLS.WATER && land !== CLS.NONE ? ' · <b style="color:#ff8a8a">to miejsce jest na lądzie wg mapy</b>' : '');
  $('sumWind').textContent = cfg.wKn > 0 ? `${String(cfg.wDir).padStart(3, '0')}° · ${cfg.wKn} w` : 'cisza';
  $('sumCur').textContent = (cfg.cKn > 0 ? `do ${String(cfg.cDir).padStart(3, '0')}° · ${fx(cfg.cKn, 1)} w` : 'bez prądu') + ' · ' + (cfg.depth > 0 ? `h ${fx(cfg.depth, 1)} m` : 'głęboka');
  const tods = { day: 'Dzień', dusk: 'Zmierzch', night: 'Noc' };
  $('sumWx').textContent = `${tods[cfg.tod]} · ${fx(cfg.vis, 1)} km · morze ${cfg.sea}`;
  $('sumTr').textContent = cfg.trN ? `${cfg.trN} statków` : 'brak';
  $('fShip').textContent = '🚢 ' + s.name; $('fStart').textContent = '📍 ' + (pl.custom ? 'wybrane na mapie' : pl.name);
  $('fWind').textContent = '🧭 ' + $('sumWind').textContent; $('fTod').textContent = '🌙 ' + $('sumWx').textContent;
  G.windRose($('windRose'), cfg.wDir, cfg.wKn);
  if (setupChart) setupChart.dirty = true;
  $('resumeBtn').style.display = runInfo && sim.st && sim.st.t > 0 ? '' : 'none';
}

async function startRun() {
  $('startBtn').disabled = true;
  let auto = {};
  try {
    const cur = await (await fetch('/api/ship', { cache: 'no-store' })).json();
    if (cur.file !== cfg.ship || (cur.draughtMax > 0 && cfg.draught > 0 && Math.abs(cur.draught - cfg.draught) > 1e-6)) { const r = await post('/api/ship/select', { file: cfg.ship, draught: cfg.draught || null }); const j = await r.json(); if (!r.ok) throw new Error(j.error); auto = j; }
    await loadShip();
    await env({ windKn: cfg.wKn, windDirDeg: cfg.wDir, currentKn: cfg.cKn, currentDirDeg: cfg.cDir, depthM: cfg.depth });
    const spd = Math.min(cfg.spd, sim.ship.maxSpeedKn);
    await post('/api/geo', { lat: cfg.lat, lon: cfg.lon });
    const rs = await (await post('/api/reset', { speedKn: spd, headingDeg: cfg.hdg })).json();
    if (rs.saved || rs.saveError) auto = rs;
    await orders({ mode: 0, rudderDeg: 0, speedKn: spd });
    await run({ running: true, timeScale: 1 });
    runInfo = { lat0: cfg.lat, lon0: cfg.lon, seed: Math.floor(Math.random() * 1e6), trN: cfg.trN, at: Date.now() };
    localStorage.setItem('shipsim.run', JSON.stringify(runInfo));
    trail = []; trailT = -1;
    enterSim(true);
    showAutoSaved(auto);
  } catch (e) { alert('Nie udało się uruchomić symulacji: ' + e.message); }
  $('startBtn').disabled = false;
}

const recLink = file => `<a href="analiza.html?plik=${encodeURIComponent(file)}" target="_blank">otwórz w analizie</a>`;
// Nagranie w toku program zapisuje sam przy nowym starcie i zmianie statku.
function showAutoSaved(r) {
  if (r.saveError) { $('lastRec').textContent = r.saveError; notify(r.saveError, 15000); }
  else if (r.saved) savedInfo(r.saved, 'Poprzednie nagranie zapisano');
}
function savedInfo(file, text) {
  const html = `${text}: ${file} · ${recLink(file)}`;
  $('lastRec').innerHTML = html; $('recInfo').innerHTML = html; notify(html, 10000);
}
// Kończy nagrywanie. Zwraca nazwę pliku albo ''; błąd zapisu rzuca z opisem z programu.
async function stopRec() {
  const res = await post('/api/rec/stop');
  const r = await res.json();
  if (!res.ok) throw new Error(r.error || 'HTTP ' + res.status);
  return r.file;
}

async function resumeRun() {
  await loadShip();
  try { const g = await (await fetch('/api/geo', { cache: 'no-store' })).json(); if (g.lat != null) { runInfo.lat0 = g.lat; runInfo.lon0 = g.lon; } } catch { }
  await run({ running: true }); enterSim(false);
}

function enterSim(fresh) {
  setOrigin(runInfo.lat0, runInfo.lon0);
  reproject(); v3d.resetBuoys();
  setupTraffic(runInfo.trN, runInfo.seed);
  if (fresh) radar.reset();
  radar.seaState = cfg.sea; radar.rainAmt = cfg.rain;
  v3d.setTimeOfDay(cfg.tod); v3d.setRain(cfg.rain); v3d.setVisibility(cfg.vis); v3d.setSeaState(cfg.sea); v3d.setWind(cfg.wDir, cfg.wKn);
  v3d.buildOwnShip(sim.ship);
  v3d.land.cn = 1e9;                                   // wymuś budowę lądu
  encForTimeOfDay(cfg.tod);
  route.refresh();
  chart.follow = true; $('followBtn').classList.add('on');
  chart.setView(runInfo.lat0, runInfo.lon0, 14);
  $('eWDir').value = cfg.wDir; $('eWKn').value = cfg.wKn; $('eCDir').value = cfg.cDir; $('eCKn').value = cfg.cKn; $('eDepth').value = cfg.depth; $('eTr').value = cfg.trN;
  mode = 'sim'; document.body.className = 'mode-sim'; setIdle(false);
  if (fresh) telIdx = G.telegraphIndex(cfg.spd, sim.ship);
}

// ====================================================================== SYMULACJA
function initSim() {
  chart = new Chart($('chart'), { onUserPan: () => $('followBtn').classList.remove('on') });
  chart.overlay = drawChartOverlay;
  radar = new Radar($('radar'), () => mode === 'sim' ? pose() : null);
  v3d = new View3D($('v3d'), $('tape'));

  // widoki
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
  $('radarBtn').onclick = () => { if (isOut('radar')) focusPanel('radar'); else { radarOn = !radarOn; showRadar(); } };
  definePanel('radar', $('radar'), {
    size: [1100, 780], draw: () => { const own = advance(); if (own) radar.frame(own, sim.st); },
    onChange: out => { radarOn = true; showRadar(); setLabel($('radarBtn'), out ? 'Radar ⧉' : 'Radar'); },
  });
  definePanel('mapa', $('vchart'), {
    size: [1100, 780], draw: () => { const own = advance(); if (own) drawChart(own); },
    onChange: applyView,
  });
  setWindowKeys(onKey);
  setOnBlocked(() => notify('Przeglądarka zablokowała osobne okno. Zezwól tej stronie na wyskakujące okna (ikona w pasku adresu) i kliknij jeszcze raz.', 10000));
  publishWindows();
  document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => { v3d.setView(b.dataset.cam); document.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('on', x === b)); });
  $('binoc').onclick = () => $('binoc').classList.toggle('on', v3d.toggleBinoculars());
  dragFloat($('radar'), $('radar').querySelector('.rad-head'));

  // mapa
  $('zIn').onclick = () => chart.zoomBy(0.5); $('zOut').onclick = () => chart.zoomBy(-0.5);
  $('followBtn').onclick = () => { chart.follow = !chart.follow; $('followBtn').classList.toggle('on', chart.follow); };
  $('orient').onclick = () => {
    chart.orient = { north: 'head', head: 'course', course: 'north' }[chart.orient];
    if (chart.orient === 'course') chart.courseRef = Math.round(pose().hdg);
    $('orient').textContent = { north: 'Północ ↑', head: 'Dziób ↑', course: 'Kurs ↑' }[chart.orient];
    if (chart.orient === 'north') chart.rot = 0;
    chart.follow = true; $('followBtn').classList.add('on');
  };
  layerPicker($('layersBridge'), chart);
  route = new RoutePlanner(chart, $('routePanel'), $('routeBtn'), notify);

  // czas
  $('runBtn').onclick = () => run({ running: !sim.st.running });
  $('scaleSel').onchange = () => run({ timeScale: +$('scaleSel').value });
  $('endBtn').onclick = async () => {
    await run({ running: false });
    if (sim.st?.recording) {                          // wyjście z mostka kończy nagranie, żeby od razu było na liście
      try { const f = await stopRec(); if (f) savedInfo(f, 'Zapisano nagranie'); }
      catch (e) { notify(e.message + '. Nagranie nadal trwa.', 10000); return; }
    }
    mode = 'setup'; document.body.className = 'mode-setup'; setIdle(true); refreshSetup();
  };
  $('recBtn').onclick = async () => {
    try {
      if (!sim.st.recording) {
        const res = await post('/api/rec/start', { name: $('recName').value || 'proba' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const msg = sim.st.running ? 'Nagrywanie rozpoczęte.' : 'Nagrywanie włączone, ale symulacja jest wstrzymana – zapis ruszy po wznowieniu (spacja).';
        $('recInfo').textContent = msg; notify(msg, 4000);
        return;
      }
      const file = await stopRec();
      if (file) savedInfo(file, 'Zapisano nagranie');
      else { const msg = 'Nagranie puste (symulacja nie szła) – nic nie zapisano.'; $('recInfo').textContent = msg; notify(msg, 8000); }
    } catch (e) {
      notify(e instanceof TypeError ? 'Nagrywanie nie działa: brak odpowiedzi programu ShipSim. Sprawdź, czy program jest uruchomiony.' : e.message, 10000);
    }
  };

  // ster
  initRudderSlider();
  $('wheel').onclick = ev => { const r = ev.target.getBoundingClientRect(); stepRudder(ev.clientX - r.left < r.width / 2 ? -1 : 1); };
  $('apBtn').onclick = toggleAp;
  document.querySelectorAll('[data-h]').forEach(b => b.onclick = () => nudgeCourse(+b.dataset.h));
  // telegraf
  $('telegraph').onclick = ev => {
    const r = ev.target.getBoundingClientRect(), y = ev.clientY - r.top;
    const top = 14, rowH = (r.height - 28) / (G.TELEGRAPH.length - 1);
    setTelegraph(Math.max(0, Math.min(G.TELEGRAPH.length - 1, Math.round((y - top) / rowH))));
  };
  // środowisko w trakcie
  $('eApply').onclick = () => {
    cfg.wDir = +$('eWDir').value; cfg.wKn = +$('eWKn').value; cfg.cDir = +$('eCDir').value; cfg.cKn = +$('eCKn').value; cfg.depth = +$('eDepth').value; saveCfg();
    env({ windKn: cfg.wKn, windDirDeg: cfg.wDir, currentKn: cfg.cKn, currentDirDeg: cfg.cDir, depthM: cfg.depth }); v3d.setWind(cfg.wDir, cfg.wKn);
    const n = +$('eTr').value; if (n !== traffic.count) { runInfo.trN = n; localStorage.setItem('shipsim.run', JSON.stringify(runInfo)); setupTraffic(n, runInfo.seed + 1); }
  };

  document.addEventListener('keydown', onKey);
  onState(onStateUpdate);
  requestAnimationFrame(loop);
}

function setView(v) {
  if (isOut('mapa')) { if (v !== 'bridge') focusPanel('mapa'); return; }
  viewMode = v; applyView();
}
// Mapa w osobnym oknie: tu zostaje widok 3D, a po powrocie mapy wraca poprzedni układ.
const shownView = () => isOut('mapa') ? 'bridge' : viewMode;
function applyView() {
  const v = shownView(), out = isOut('mapa');
  $('stage').className = 'v-' + v;
  document.querySelectorAll('[data-view]').forEach(b => {
    b.classList.toggle('on', b.dataset.view === v || (out && b.dataset.view === 'chart'));
    if (b.dataset.view === 'split') b.hidden = out;
    if (b.dataset.view === 'chart') setLabel(b, out ? 'Mapa ⧉' : 'Mapa');
  });
  chart.dirty = true;
}
function showRadar() { $('radar').classList.toggle('hidden', !radarOn); $('radarBtn').classList.toggle('on', radarOn); }

const curRud = () => sim.st ? (sim.st.mode === 0 ? sim.st.rudderOrd : sim.st.rudder) : 0;
const trackOff = () => { if (sim.st?.track) sim.st.track.on = false; };          // ręczna nastawa wyłącza track control (tak samo w programie)
function setRudder(r) { trackOff(); r = Math.max(-35, Math.min(35, Math.round(r))); orders({ mode: 0, rudderDeg: r }); if (sim.st) { sim.st.mode = 0; sim.st.rudderOrd = r; } }

// Suwak steru: kliknięcie wybiera najbliższą wartość ze skali (co 5°), przeciąganie ustawia co 1°.
let rudSending = false, rudNext = null;
// W trakcie przeciągania kolejna nastawa czeka na przyjęcie poprzedniej, żeby ostatnia zawsze dotarła na końcu.
async function dragRudder(r) {
  trackOff();
  if (sim.st) { sim.st.mode = 0; sim.st.rudderOrd = r; showRudder(); }
  rudNext = r;
  if (rudSending) return;
  rudSending = true;
  try { while (rudNext !== null) { const v = rudNext; rudNext = null; await orders({ mode: 0, rudderDeg: v }); } }
  catch (e) { rudNext = null; }
  finally { rudSending = false; }
}
function initRudderSlider() {
  const el = $('rudSl'), scale = $('rudScale');
  for (let d = -35; d <= 35; d += 5) {
    const side = d % 10 ? 'up' : 'dn', left = (d + 35) / 70 * 100 + '%';
    const tick = document.createElement('i'), num = document.createElement('span');
    tick.className = 'tick ' + side; num.className = `num ${side} ${d < 0 ? 'port' : d > 0 ? 'stbd' : ''}`;
    num.textContent = Math.abs(d); tick.style.left = num.style.left = left;
    scale.insertBefore(tick, $('rudThumb')); scale.append(num);
  }
  const lim = v => Math.max(-35, Math.min(35, v)) + 0;          // + 0 zamienia -0 na 0
  const at = x => { const r = scale.getBoundingClientRect(); return (x - r.left) / r.width * 70 - 35; };
  let drag = null;
  el.onpointerdown = ev => {
    if (ev.button !== 0 || !sim.st) return;
    ev.preventDefault(); el.setPointerCapture(ev.pointerId);
    const t = $('rudThumb').getBoundingClientRect();
    const grab = ev.clientX >= t.left - 1 && ev.clientX <= t.right + 1 && ev.clientY >= t.top && ev.clientY <= t.bottom;
    drag = { id: ev.pointerId, x: ev.clientX, off: grab ? curRud() - at(ev.clientX) : 0, moved: false, last: null };
    if (!grab) dragRudder(drag.last = lim(5 * Math.round(at(ev.clientX) / 5)));
  };
  el.onpointermove = ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(ev.clientX - drag.x) < 3) return;
    drag.moved = true;
    const v = lim(Math.round(at(ev.clientX) + drag.off));
    if (v !== drag.last) dragRudder(drag.last = v);
  };
  el.onpointerup = ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved && drag.last === null) dragRudder(lim(5 * Math.round(at(ev.clientX) / 5)));   // kliknięcie w sam uchwyt
    drag = null;
  };
  el.onpointercancel = () => { drag = null; };
}
// Koło i suwak: w trybie ręcznym nastawa, na autopilocie rzeczywiste wychylenie.
function showRudder() {
  const ap = sim.st.mode === 1, r = curRud(), x = v => (Math.max(-35, Math.min(35, v)) + 35) / 70 * 100;
  G.wheel($('wheel'), r);
  $('rudSl').classList.toggle('ap', ap);
  $('rudSl').setAttribute('aria-valuenow', Math.round(r));
  $('rudThumb').style.left = x(r) + '%';
  const f = $('rudFill'); f.style.left = Math.min(50, x(r)) + '%'; f.style.width = Math.abs(x(r) - 50) + '%'; f.classList.toggle('port', r < 0);
}
// następna nastawa z podziałki co 5° (także z wychylenia pośredniego, np. po autopilocie)
function stepRudder(dir) { const q = Math.round(curRud()) / 5; setRudder(5 * (dir < 0 ? Math.ceil(q) - 1 : Math.floor(q) + 1)); }
// Przycisk AP i klawisz A: ręczny -> autopilot na bieżącym kursie; autopilot -> ręczny ze sterem w położeniu zero (midship).
function toggleAp() {
  if (!sim.st) return;
  if (sim.st.mode === 1) setRudder(0);
  else { const h = Math.round(sim.st.hdg) % 360; orders({ mode: 1, headingDeg: h }); sim.st.mode = 1; sim.st.headingOrd = h; }
}
function nudgeCourse(d) {
  if (!sim.st) return;
  trackOff();
  const base = sim.st.mode === 1 ? sim.st.headingOrd : Math.round(sim.st.hdg);
  const h = wrap360(Math.round(base + d));
  orders({ mode: 1, headingDeg: h }); sim.st.mode = 1; sim.st.headingOrd = h;
}
function setTelegraph(i) { telIdx = i; orders({ speedKn: G.telegraphSpeed(i, sim.ship) }); }

function onKey(ev) {
  if (mode !== 'sim' || /INPUT|SELECT|TEXTAREA/.test(ev.target.ownerDocument?.activeElement?.tagName)) return;
  const k = ev.key;
  if (k === 'ArrowLeft' || k === 'ArrowRight') { const d = k === 'ArrowLeft' ? -1 : 1; if (ev.shiftKey) setRudder(curRud() + d); else stepRudder(d); }
  else if (k === 'ArrowUp') setTelegraph(Math.max(0, telIdx - 1));
  else if (k === 'ArrowDown') setTelegraph(Math.min(G.TELEGRAPH.length - 1, telIdx + 1));
  else if (k === '0' || k === 'm' || k === 'M') setRudder(0);
  else if (k === 'a' || k === 'A') toggleAp();
  else if (k === 't' || k === 'T') route.toggleTrack();
  else if (k === '[' || k === '{') nudgeCourse(ev.shiftKey ? -5 : -1);
  else if (k === ']' || k === '}') nudgeCourse(ev.shiftKey ? 5 : 1);
  else if (k === ' ') run({ running: !sim.st.running });
  else if (k === '1') setView('chart'); else if (k === '2') setView('split'); else if (k === '3') setView('bridge');
  else if (k === 'r' || k === 'R') $('radarBtn').click();
  else if (k === 'b' || k === 'B') $('binoc').click();
  else return;
  ev.preventDefault();
}

// ---------------------------------------------------------------- przyrządy (10 razy na sekundę)
// Napis na przycisku zmieniany tylko wtedy, gdy jest inny: podmiana treści między wciśnięciem
// a puszczeniem myszy powoduje, że przeglądarka gubi kliknięcie.
function setLabel(el, text) { if (el.textContent !== text) el.textContent = text; }
function onStateUpdate(st) {
  if (mode === 'setup') { if (setupChart) refreshSetupLight(); return; }
  const s = sim.ship, rotRad = st.rot / 60 * D2R;
  $('clock').textContent = hms(st.t);
  setLabel($('runBtn'), st.running ? '❚❚' : '▶');
  if (document.activeElement !== $('scaleSel')) $('scaleSel').value = String(st.timeScale);
  $('recBtn').classList.toggle('on', st.recording);
  setLabel($('recLbl'), st.recording ? 'Zapis' : 'REC');
  setLabel($('recT'), st.recording ? hms(st.recRows * 0.5).replace(/^00:/, '') : '');
  $('recBtn').title = st.recording ? 'Nagrywanie trwa – kliknij, aby zakończyć i zapisać' : 'Nagrywanie próby';
  $('shipLine').textContent = `▸ ${s.name} · LOA ${fx(s.loa, 0)} m · T ${fx(s.draught, 1)} m · ${st.depthM > 0 ? 'h ' + fx(st.depthM, 1) + ' m' : 'woda głęboka'} · wiatr ${st.windKn > 0.2 ? String(Math.round(st.windDir)).padStart(3, '0') + '° ' + fx(st.windKn, 0) + ' w' : 'cisza'} · prąd ${st.currentKn > 0.05 ? fx(st.currentKn, 1) + ' w' : 'brak'}`;
  $('lLong').textContent = fx(st.uKn, 1);
  $('lBow').textContent = fx(st.vKn + rotRad * s.lpp / 2 / KN, 1);
  $('lStern').textContent = fx(st.vKn - rotRad * s.lpp / 2 / KN, 1);
  $('lHdg').textContent = fx(st.hdg, 1); $('lCog').textContent = fx(st.cog, 1); $('lSog').textContent = fx(st.sog, 1);
  $('lStw').textContent = fx(st.stw, 1); $('lRot').textContent = fx(st.rot, 1); $('lDrift').textContent = fx(st.drift, 1);
  const shallow = st.depthM > 0;
  $('lDepth').textContent = shallow ? fx(st.depthM, 1) : 'głęboka';
  $('lUkc').textContent = shallow ? fx(st.ukcM, 1) : '–';
  $('lHt').textContent = shallow ? fx(st.hOverT, 2) : '–';
  $('motion6').hidden = !s.sixDof;
  if (s.sixDof) {
    $('lRoll').textContent = fx(Math.abs(st.rollDeg), 1) + (Math.abs(st.rollDeg) < 0.05 ? '' : st.rollDeg > 0 ? ' P' : ' L');
    $('lPitch').textContent = fx(st.pitchDeg, 2); $('lHeave').textContent = fx(st.heaveM, 2);
  }
  const ap = st.mode === 1, trk = ap && st.track.on;
  $('modeTag').textContent = trk ? 'TRACK' : ap ? 'AUTOPILOT' : 'RĘCZNY';
  setLabel($('apBtn'), ap ? `${trk ? 'TR' : 'AP'} ${String(Math.round(st.headingOrd) % 360).padStart(3, '0')}°` : 'AP wył.');
  $('apBtn').classList.toggle('on', ap);
  showRudder(); route.state(st);
  const exact = Math.abs(G.telegraphSpeed(telIdx, s) - st.speedOrd) < 0.05;
  if (!exact) telIdx = G.telegraphIndex(st.speedOrd, s);
  G.telegraph($('telegraph'), telIdx, exact, st.rpm / Math.max(1, s.maxRpm));
  $('rpmVal').textContent = fx(st.rpm, 0);
  $('telLbl').textContent = `nastawa ${fx(st.speedOrd, 1)} w · ${fx(st.rpmOrd, 0)} obr/min`;
  G.compass($('compass'), st.hdg, ap ? st.headingOrd : null, st.cog, ap);
  G.rotGauge($('rotG'), st.rot); $('rotBig').textContent = fx(st.rot, 1) + '°/min';
  G.rudderGauge($('rudG'), st.rudder, ap ? null : st.rudderOrd);
  $('rudSet').textContent = ap ? `AP limit ${fx(st.apLimit, 0)}°` : `nastawa ${fx(Math.abs(st.rudderOrd), 0)}° ${st.rudderOrd > 0 ? 'P' : st.rudderOrd < 0 ? 'L' : ''}`;
  // wiatr pozorny
  const wtn = -st.windKn * Math.cos(st.windDir * D2R), wte = -st.windKn * Math.sin(st.windDir * D2R);
  const an = wtn - st.sog * Math.cos(st.cog * D2R), ae = wte - st.sog * Math.sin(st.cog * D2R);
  const aKn = Math.hypot(an, ae), aFrom = Math.atan2(-ae, -an) * R2D;
  G.relWind($('relwind'), wrap360(aFrom - st.hdg), aKn, st.windKn > 0.2 ? wrap360(st.windDir - st.hdg) : null);
}
let lastLight = 0;
function refreshSetupLight() { if (performance.now() - lastLight > 2000) { lastLight = performance.now(); $('resumeBtn').style.display = runInfo && sim.st && sim.st.t > 0 ? '' : 'none'; } }

// ---------------------------------------------------------------- warstwy mapy
function drawChartOverlay(ctx, ch) {
  const own = pose(), st = sim.st; if (!st) return;
  const s = sim.ship, night = ch.palette === 'night' || ch.palette === 'dusk';
  const ownC = night ? '#ffb347' : '#1b1b1b';
  route.draw(ctx, ch, night);
  // ślad
  ch.lineNE(ctx, trail.concat([[own.n, own.e]]), night ? 'rgba(255,180,80,.7)' : 'rgba(30,60,160,.75)', 2);
  // prognoza
  if ($('predOn').checked) {
    const pr = predict(st, own.n, own.e, own.hdg, 180, 10);
    ch.lineNE(ctx, pr.map(p => [p[0], p[1]]), night ? '#ffd27a' : '#c0392b', 1.5, [5, 4]);
    for (const p of pr) if (p[3] > 0 && p[3] % 60 === 0) ch.hull(ctx, p[0], p[1], p[2], s.loa, s.b, null, night ? 'rgba(255,210,122,.8)' : 'rgba(192,57,43,.8)', 10);
  }
  // linia kursu i wektor COG/SOG (6 min)
  const [sx, sy] = ch.projectNE(own.n, own.e);
  const hl = 1852 * 2, [hx, hy] = ch.projectNE(own.n + hl * Math.cos(own.hdg * D2R), own.e + hl * Math.sin(own.hdg * D2R));
  ctx.strokeStyle = ownC; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
  const vl = st.sog * KN * 360, [vx, vy] = ch.projectNE(own.n + vl * Math.cos(st.cog * D2R), own.e + vl * Math.sin(st.cog * D2R));
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(vx, vy); ctx.stroke();
  // inne statki (AIS)
  ctx.font = '11px system-ui'; ctx.textAlign = 'left';
  for (const t of traffic.ships) {
    const c = night ? '#7ee0ff' : '#0b6e4f';
    const [tx, ty, l] = ch.hull(ctx, t.n, t.e, t.hdg, t.L, t.B, night ? 'rgba(126,224,255,.25)' : 'rgba(11,110,79,.25)', c, 12);
    const [vn, ve] = velNE(t), [ex, ey] = ch.projectNE(t.n + vn * 360, t.e + ve * 360);
    ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
    if (ch.zoom > 12) { ctx.fillStyle = c; ctx.fillText(t.name, tx + l / 2 + 4, ty - 4); }
  }
  // własny statek
  ch.hull(ctx, own.n, own.e, own.hdg, s.loa, s.b, night ? 'rgba(255,179,71,.45)' : 'rgba(255,255,255,.65)', ownC, 16);
  $('cursorInfo').textContent = ch.cursorText(own.n, own.e);
}

// ---------------------------------------------------------------- alarmy
let alertT = 0;
function checkAlerts(own) {
  if (performance.now() - alertT < 400) return; alertT = performance.now();
  const st = sim.st, s = sim.ship, out = [];
  if (!st) return;
  const c = Math.cos(own.hdg * D2R), sn = Math.sin(own.hdg * D2R), L = s.loa / 2, B = s.b / 2;
  const pts = [[L, 0], [-L, 0], [0, B], [0, -B], [L * 0.6, B * 0.8], [L * 0.6, -B * 0.8], [-L * 0.6, B * 0.8], [-L * 0.6, -B * 0.8]];
  let land = 0;
  for (const [a, b] of pts) { const k = maskNE(own.n + a * c - b * sn, own.e + a * sn + b * c); if (k !== CLS.WATER && k !== CLS.NONE) land++; }
  if (land >= 2) out.push(['KONTAKT Z LĄDEM (wg mapy OSM)', '']);
  for (const t of traffic.ships) {
    if (Math.hypot(t.n - own.n, t.e - own.e) > (s.loa + t.L) / 2) continue;
    const tc = Math.cos(t.hdg * D2R), ts = Math.sin(t.hdg * D2R);
    for (let k = -3; k <= 3; k++) {
      const pn = t.n + tc * t.L / 2 * k / 3 - own.n, pe = t.e + ts * t.L / 2 * k / 3 - own.e;
      const al = pn * c + pe * sn, cr = -pn * sn + pe * c;
      if (Math.abs(al) < L && Math.abs(cr) < B + t.B / 2) { out.push([`KOLIZJA: ${t.name}`, '']); break; }
    }
  }
  if (st.uKn < -0.1) out.push(['Ruch wstecz – model zastępczy, wynik jakościowy', 'warn']);
  else if (st.lowSpeed) out.push(['Prędkość po wodzie < 2 w – model MMG mniej wiarygodny', 'warn']);
  if (st.depthM > 0 && st.frH > st.frHLimit) out.push([`Fr_h ${fx(st.frH, 2)} > ${fx(st.frHLimit, 2)} – poza zakresem modelu płytkiej wody`, 'warn']);
  if (!st.running) out.push(['PAUZA', 'warn']);
  if (!sim.online) out.push(['Brak połączenia z programem ShipSimLive', '']);
  $('alerts').innerHTML = out.map(([t, c]) => `<div class="${c}">${t}</div>`).join('');
  const msgs = [];
  if (tiles.tilesErr > 8 && tiles.tilesOk === 0) msgs.push('Brak dostępu do kafelków OpenStreetMap – mapa, ląd i echa lądu są niedostępne.');
  if (sm.status) msgs.push(sm.status);
  $('loading').textContent = msgs.join(' ');
}

// krótki komunikat nad mapą (np. wynik nagrywania)
let noticeTimer = 0;
function notify(html, ms) {
  const el = $('notice'); el.innerHTML = html; el.hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { el.hidden = true; }, ms || 5000);
}

// ---------------------------------------------------------------- pętla obrazu
let lastAux = 0, lastChart = 0;
// Wspólny krok przed rysowaniem: ruch statków, ślad, dane mapy. Wołany z każdego okna; liczy się tylko czas symulacji.
// Zwraca położenie własnego statku albo null, gdy nie ma czego rysować.
function advance() {
  keepPolling();
  if (mode === 'setup' || !sim.st) return null;
  const own = pose();
  updateTraffic(own.t, own.n, own.e);
  if (own.t < trailT - 1) { trail = []; trailT = -1; }
  if (own.t - trailT >= 10) { trail.push([own.n, own.e]); trailT = own.t; if (trail.length > 2000) trail.shift(); }
  const now = performance.now();
  if (now - lastAux > 1000) {
    lastAux = now;
    const [lat, lon] = toLL(own.n, own.e);
    ensureMask(lat, lon, 6000);
    if (radar.maskZ === 11) ensureMask(lat, lon, radar.range * NM * 1.05, 11);
    else ensureMask(lat, lon, radar.range * NM * 1.05);
    ensureMask(lat, lon, 30000, 11);
    ensureMarks(lat, lon);
  }
  return own;
}
function drawChart(own) {
  const now = performance.now();
  if (now - lastChart <= 33) return;
  lastChart = now;
  if (chart.follow) {
    const up = chart.orient === 'north' ? 0 : chart.orient === 'head' ? own.hdg : chart.courseRef;
    chart.rot = up;
    const off = chart.orient === 'north' ? 0 : (chart.h || 600) * 0.22 * chart.mpp();
    const [la, lo] = toLL(own.n + off * Math.cos(up * D2R), own.e + off * Math.sin(up * D2R));
    chart.setView(la, lo);
  }
  chart.draw();
}
// pętla okna głównego; radar i mapa w osobnych oknach rysują się same (windows.js)
function loop() {
  requestAnimationFrame(loop);
  checkClosed();
  if (mode === 'setup') { if (setupChart && (setupChart.dirty)) setupChart.draw(); return; }
  const own = advance();
  if (!own) return;
  const v = shownView();
  if (!isOut('mapa') && v !== 'bridge') drawChart(own);
  if (!isOut('radar') && radarOn) radar.frame(own, sim.st);
  v3d.frame(own, v !== 'chart');
  checkAlerts(own);
}

// przesuwanie pływającego okna radaru
function dragFloat(el, handle) {
  let d = null;
  handle.addEventListener('pointerdown', ev => {
    if (ev.target.tagName === 'BUTTON' || el.ownerDocument !== document) return;
    const r = el.getBoundingClientRect(), pr = el.parentElement.getBoundingClientRect();
    d = { x: ev.clientX, y: ev.clientY, l: r.left - pr.left, t: r.top - pr.top };
    handle.setPointerCapture(ev.pointerId);
  });
  handle.addEventListener('pointermove', ev => {
    if (!d) return;
    const pr = el.parentElement.getBoundingClientRect();
    el.style.left = Math.max(0, Math.min(pr.width - 120, d.l + ev.clientX - d.x)) + 'px';
    el.style.top = Math.max(0, Math.min(pr.height - 30, d.t + ev.clientY - d.y)) + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
  });
  handle.addEventListener('pointerup', () => { d = null; });
}

// ====================================================================== start
startPolling();
initSim();
initSetup();
// dostęp diagnostyczny z konsoli przeglądarki (np. __shipsim.traffic.ships)
window.__shipsim = { get chart() { return chart; }, get radar() { return radar; }, get v3d() { return v3d; }, traffic, sim, pose, tiles, geo, marks: sm, get route() { return route; } };
