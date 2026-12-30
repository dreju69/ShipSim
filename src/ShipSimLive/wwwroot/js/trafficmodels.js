// Modele 3D statków obcych: kontenerowiec, masowiec, zbiornikowiec, prom, drobnicowiec, kuter rybacki i holownik.
// Kadłub powstaje tak samo jak dla własnego statku (buildHull), wyposażenie odpowiada typowej jednostce danego rodzaju.
// Barwy i nazwa zależą od statku (MMSI), więc dwa masowce nie wyglądają tak samo. Wymiary, promień i wysokość dla radaru są w traffic.js.
// Układ jak w shipmodels.js: X naprzód, y w górę od wodnicy, prawa burta +x.

import * as THREE from '../lib/three.module.min.js';
import { buildHull, kit, M, mat, house, bowGear, hash, dressContainer, mergeModel, CONTAINER } from './shipmodels.js';
import { CHEM, dressChem, nameDecal } from './chemtankers.js';

const BOTTOM = 0x8e2f27;
// T, depth: zanurzenie i wysokość boczna jako część L; light: o ile metrów na każdy metr zanurzenia statek jest wynurzony (niepełny ładunek)
const SPEC = {
  box: { ...CONTAINER, T: 0.044, depth: 0.079, light: 0.08, house: 0.24, hulls: [0x1d4f7c, 0x23282e, 0x7d2630, 0x2f6b58, 0x8b8f92, 0x2c3d63] },
  bulk: { rake: 0.012, bulb: 0.02, entry: [0.19, 0.14], entryPow: [2.2, 2.2], entryRoot: [0.6, 0.5], run: [0.26, 0.13], transom: [0.3, 0.78], keelRun: 0.33, bilge: 0.1, sheer: 0,
    fcle: [0.075, 2.6], T: 0.058, depth: 0.088, light: 0.2, hulls: [0x23282e, 0x6b2222, 0x1f3f63, 0x2b4a3c, 0x5a2a2a], decks: [0x7c3b2e, 0x4c6657] },
  tank: { ...CHEM, rake: 0.026, bulb: 0.026, poop: null, fcle: [0.09, 1.0], house: 0.2, tiers: 5, tierW: 0.8, big: true, roof: 0xdfe3e4, mast: 'platform', craneX: 0.03, posts: [[0, 0.3, 11], [0, -0.23, 13]],
    T: 0.055, depth: 0.084, light: 0.16, hulls: [0x1d2126, 0x8f2320, 0x24425f, 0x33383c], decks: [0x7a2f26, 0x4a6b58, 0x7c3b2e] },
  ferry: { rake: 0.045, bulb: 0.02, entry: [0.36, 0.2], entryPow: [1.7, 2.1], entryRoot: [1.0, 0.6], run: [0.3, 0.06], transom: [0.7, 0.98], keelRun: 0.4, bilge: 0.18, sheer: 0.12,
    T: 0.032, depth: 0.077, light: 0, hulls: [0x16365f, 0xe9ebea, 0x1b4f8a, 0x9a1f26], deck: 0x4e6a5a },
  coaster: { rake: 0.03, bulb: 0.02, entry: [0.22, 0.15], entryPow: [2.1, 2.2], entryRoot: [0.65, 0.5], run: [0.24, 0.1], transom: [0.4, 0.9], keelRun: 0.32, bilge: 0.12, sheer: 0,
    poop: [0.19, 2.3], fcle: [0.1, 2.4], T: 0.056, depth: 0.082, light: 0.12, hulls: [0x2f5a3a, 0x1f3a66, 0x7a2524, 0x2a2e33, 0x2c6f86], deck: 0x6d3a2e },
  trawler: { rake: 0.09, bulb: 0, entry: [0.42, 0.34], entryPow: [1.7, 1.9], entryRoot: [0.85, 0.6], run: [0.3, 0.14], transom: [0.55, 0.92], keelRun: 0.4, bilge: 0.25, sheer: 0,
    fcle: [0.3, 1.5], T: 0.12, depth: 0.19, light: 0, railH: 0.9, hulls: [0x9c2f22, 0x1f4f7d, 0x2e6b46, 0x2b6e8c], deck: 0x7d6a50 },
  tug: { rake: 0.05, bulb: 0, entry: [0.4, 0.3], entryPow: [2.0, 2.4], entryRoot: [0.7, 0.5], run: [0.32, 0.16], transom: [0.6, 0.9], keelRun: 0.42, bilge: 0.22, sheer: 0,
    fcle: [0.42, 1.5], T: 0.13, depth: 0.175, light: 0, railH: 0.9, hulls: [0x20242a, 0x1c3c66, 0x7a1f1f], deck: 0x3f5f52 },
};
const KIND = { Kontenerowiec: 'box', Masowiec: 'bulk', Zbiornikowiec: 'tank', Prom: 'ferry', Drobnicowiec: 'coaster', 'Kuter rybacki': 'trawler', Holownik: 'tug' };
const FUNNEL = [0x1d4f7c, 0xb3261e, 0xd9a326, 0x2f6b46, 0x23272d, 0xe0662a];

export function buildTrafficModel(t) {
  const kind = KIND[t.type] || 'bulk', id = t.mmsi, pick = (a, k) => a[Math.floor(hash(id % 9973, k) * a.length)];
  const s = { N: 60, ...SPEC[kind] }, { L, B } = t;
  s.bottom ??= BOTTOM; s.hull = pick(s.hulls, 1); if (s.decks) s.deck = pick(s.decks, 2);
  s.funnel = pick(FUNNEL, 3); s.gear = new THREE.Color(s.deck).multiplyScalar(1.15).getHex(); s.dpRatio ??= 0.6; s.label = t.name;
  if (kind === 'tank') { s.mastC = pick([0xd9a326, 0xeeeee8], 4); s.crane = s.mastC; }
  const T = s.T * L, rise = s.light * T * (0.4 + 0.6 * hash(id % 9973, 5));             // wynurzenie: nad wodą widać pas farby dennej
  const d = { L, B, T, fb: s.depth * L - T };
  const hull = buildHull(d, s), body = new THREE.Group(), k = kit(body), m = M();
  body.add(hull.group);
  const ring = hull.group.getObjectByName('piana'); ring.removeFromParent(); ring.geometry.dispose(); ring.material.dispose();
  const f = { box: () => dressContainer(body, d, s, hull), tank: () => dressChem(body, d, s, hull, { kit, mat, M }), bulk, ferry, coaster, trawler, tug }[kind];
  const pts = f({ g: body, k, m, d, s, hull, id });
  if (kind !== 'tank' && kind !== 'tug') {                                                                // nazwa na dziobie, na promie duża na burcie
    const h = kind === 'ferry' ? 4 : Math.max(0.55, Math.min(2, d.fb * 0.24)), len = t.name.length * h * 0.75, a = kind === 'ferry' ? L * 0.02 - len / 2 : L * (0.5 - s.rake - 0.06) - len;
    nameDecal(body, hull, t.name, a, len, h, s.hull > 0xc00000 ? '#1b3f74' : undefined);
  }
  mergeModel(body); body.position.y = rise;
  const g = new THREE.Group(); g.add(body);
  g.rotation.order = body.rotation.order = 'YXZ';
  const wl = hull.level(-Math.min(0.9, rise / T));
  g.userData = { L, B, body, rise, kind, wl, ...pts };
  return g;
}

// ---------------------------------------------------------------- wspólne części
// rząd okien na ścianie: n sztuk w osi (dir 'x' = ściana przednia lub tylna, 'z' = burtowa)
function windows(k, m, n, w, h, x0, x1, y, at, dir) {
  for (let i = 0; i < n; i++) { const p = x0 + (x1 - x0) * (n > 1 ? i / (n - 1) : 0.5); if (dir === 'x') k.box(w, h, 0.12, m.glass, p, y, at); else k.box(0.12, h, w, m.glass, at, y, p); }
}
function funnel(k, m, s, x, y, X, w, h, l) {
  k.box(w, h, l, mat(s.funnel), x, y, X); k.box(w * 1.02, h * 0.2, l * 1.02, m.white, x, y + h * 0.5, X); k.box(w * 1.03, h * 0.12, l * 1.03, m.dark, x, y + h * 0.9, X);
  for (const a of [-0.25, 0.25]) k.cyl(w * 0.09, h * 0.22, m.dark, x + a * w, y + h, X);
}
function freefall(g, k, m, x, y, X, z = 1) {
  for (const sg of [1, -1]) { const a = k.box(0.35 * z, 0.35 * z, 8 * z, m.white, x + sg * 1.3 * z, y + 3.4 * z, X); a.rotation.x = 0.6; k.cyl(0.18 * z, 5.2 * z, m.white, x + sg * 1.3 * z, y, X + 2.2 * z); }
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(1.15 * z, 4 * z, 5, 10), m.orange); b.castShadow = true; b.position.set(x, y + 5 * z, -X); b.rotation.x = Math.PI / 2 + 0.6; g.add(b);
}
// pas odbojowy lub falszburta wzdłuż krawędzi pokładu: odcinki między X0 a X1
function band(g, hull, X0, X1, y0, h, off, th, m, n = 26) {
  for (const sg of [1, -1]) for (let i = 0; i < n; i++) {
    const a = X0 + (X1 - X0) * i / n, b = X0 + (X1 - X0) * (i + 1) / n, xa = hull.half(a) + off, xb = hull.half(b) + off, l = Math.hypot(b - a, xb - xa);
    const dy = hull.deckY(b) - hull.deckY(a), p = new THREE.Mesh(new THREE.BoxGeometry(th, h, Math.hypot(l, dy) * 1.05), m); p.position.set(sg * (xa + xb) / 2, (hull.deckY(a) + hull.deckY(b)) / 2 + y0 + h / 2, -(a + b) / 2);
    p.rotation.y = sg * Math.atan2(xa - xb, b - a); p.rotation.x = Math.atan2(dy, l); p.rotation.order = 'YXZ'; p.castShadow = p.receiveShadow = true; g.add(p);
  }
}

// ---------------------------------------------------------------- masowiec: luki, żurawie pokładowe, nadbudówka na rufie
function bulk({ g, k, m, d, s, hull, id }) {
  const { L, B, fb } = d, u = B / 30, Xh = -L / 2 + 0.105 * L, hl = 11 * u, dh = 2.75 * Math.min(1.15, u);
  const eye = house(k, m, { X: Xh, y: fb, w: B * 0.7, l: hl, decks: 5, dh, wing: B * 1.0 });
  const Xf = Xh - hl / 2 - 4.5 * u;
  k.box(B * 0.42, dh * 2.2, 8 * u, m.white, 0, fb, Xf); funnel(k, m, s, 0, fb + dh * 2.2, Xf, 5 * u, dh * 3.3, 6.5 * u);
  freefall(g, k, m, B * 0.24, fb, -L / 2 + 6, 1);
  const n = L > 175 ? 6 : 5, X0 = Xh + hl / 2 + 3 * u, X1 = L / 2 - (s.fcle[0] + 0.055) * L, p = (X1 - X0) / n;
  const cover = mat(hash(id % 9973, 6) < 0.5 ? 0x8a3b2c : 0x6f7f78), coam = mat(new THREE.Color(s.deck).multiplyScalar(0.8)), cr = mat(hash(id % 9973, 7) < 0.6 ? 0xe9e6da : 0xd9a326), gear = L < 215;
  for (let i = 0; i < n; i++) {
    const X = X0 + p * (i + 0.5), l = p * 0.7, w = Math.min(B * 0.56, hull.half(X + l / 2) * 1.5);
    k.box(w, 1.5, l, coam, 0, fb, X); k.box(w + 0.7, 0.8, l + 0.7, cover, 0, fb + 1.5, X);
    for (let j = 1; j < 6; j++) k.box(w + 0.75, 0.16, 0.25, coam, 0, fb + 2.3, X + (j / 6 - 0.5) * l);
    k.box(w * 0.7, 2.3, p * 0.1, m.grey, 0, fb, X + p * 0.44);
    if (gear && i < n - 1) {                                                             // żuraw między lukami, wysięgnik złożony ku rufie
      const Xc = X + p * 0.5; k.cyl(1.35 * u, 11 * u, cr, 0, fb, Xc, 1.15 * u); k.box(3.4 * u, 3.6 * u, 3.6 * u, cr, 0, fb + 10.5 * u, Xc); k.box(1.6 * u, 1.3 * u, 0.2, m.glass, 0.6 * u, fb + 12.2 * u, Xc - 1.85 * u);
      for (const sg of [1, -1]) { const a = k.box(0.35 * u, 0.7 * u, p * 1.12, cr, sg * 0.95 * u, fb + 9.6 * u, Xc - p * 0.56); a.rotation.x = 0.07; }
      k.box(2.4 * u, 0.5 * u, 0.6 * u, cr, 0, fb + 8.2 * u, Xc - p * 1.08);
    }
  }
  for (const sg of [1, -1]) for (let i = 0; i < 9; i++) k.cyl(0.35, 1.5, m.white, sg * B * 0.4, fb, X0 + (X1 - X0) * i / 9);
  return { eye, mast: bowGear(k, m, d, hull, 0.8 * u) };
}

// ---------------------------------------------------------------- prom pasażersko-samochodowy
function ferry({ g, k, m, d, s, hull, id }) {
  const { L, B, fb } = d, dh = 2.75, white = m.white, n = 5, X1 = L * 0.3, X0 = -L * 0.43;
  // kolejne pokłady: zarys z zaokrąglonym przodem, każdy wyższy krótszy
  const tier = (xa, xb, w, y, h, mt, nose = 0.24) => {
    const sh = new THREE.Shape(), r = w * nose, c = w / 2;
    sh.moveTo(-c, xa); sh.lineTo(c, xa); sh.lineTo(c, xb - r * 1.6); sh.quadraticCurveTo(c * 0.96, xb - r * 0.25, c * 0.45, xb); sh.lineTo(-c * 0.45, xb); sh.quadraticCurveTo(-c * 0.96, xb - r * 0.25, -c, xb - r * 1.6); sh.closePath();
    const e = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 8 }), mt); e.rotation.x = -Math.PI / 2; e.position.y = y; e.castShadow = e.receiveShadow = true; g.add(e);
  };
  const y0 = fb, W = B * 0.985;
  for (let i = 0; i < n; i++) {
    const xb = X1 - i * L * 0.012, xa = X0 + Math.max(0, i - 1) * L * 0.035, w = i < 2 ? W : B * 0.86, y = y0 + i * dh;
    tier(xa, xb, w, y, dh, white); tier(xa - 1.2, xb + 0.5, w + 0.6, y + dh - 0.16, 0.16, m.grey);
    const len = xb - xa - 14, nw = Math.floor(len / (i % 2 ? 3.2 : 2.7));
    for (const sg of [1, -1]) windows(k, m, nw, i === 1 ? 2.1 : 1.15, i === 1 ? 1.5 : 1.0, xa + 4, xa + 4 + len, y + 0.95, sg * w / 2, 'z');
    windows(k, m, 9, 1.5, 1.1, -w * 0.2, w * 0.2, y + 0.95, xb, 'x');
  }
  const top = y0 + n * dh;
  // łodzie ratunkowe w wykuszach pokładu 3
  for (const sg of [1, -1]) for (let i = 0; i < 4; i++) {
    const X = -L * 0.12 + i * 15, b = new THREE.Mesh(new THREE.CapsuleGeometry(1.45, 7, 5, 12), m.orange); b.rotation.x = Math.PI / 2; b.position.set(sg * (B * 0.43 + 1.5), y0 + 2.75 * dh, -X); b.castShadow = true; g.add(b);
    for (const e of [-3, 3]) { k.box(0.3, 3.6, 0.3, white, sg * (B * 0.43 + 0.4), y0 + 2.2 * dh, X + e); k.box(2.2, 0.3, 0.3, white, sg * (B * 0.43 + 1.2), y0 + 3.45 * dh, X + e); }
  }
  // mostek na całą szerokość
  const Xb = X1 - n * L * 0.012 - 6;
  tier(Xb - 12, Xb + 3.5, B * 0.8, top, dh * 1.05, white, 0.12); k.box(B * 1.04, 1.1, 4.4, white, 0, top + 0.1, Xb); k.box(B * 1.045, 1.15, 4.6, m.glass, 0, top + 1.2, Xb); tier(Xb - 10, Xb + 3.65, B * 0.802, top + 1.2, 1.15, m.glass, 0.12);
  k.box(B * 1.06, 0.3, 5.2, white, 0, top + 2.4, Xb);
  const ym = top + dh * 1.05; k.cyl(0.6, 9, white, 0, ym, Xb - 6, 0.3); k.box(6, 0.3, 0.5, white, 0, ym + 5, Xb - 6); k.box(3.6, 0.25, 0.4, white, 0, ym + 7, Xb - 5.6);
  for (const sg of [1, -1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8), white); o.position.set(sg * 6, ym + 2, -(Xb - 9)); g.add(o); k.cyl(0.4, 1.2, white, sg * 6, ym, Xb - 9); }
  // komin z pasem armatora, szyby wentylacyjne, pokład górny
  const Xf = -L * 0.2; k.box(B * 0.5, 3, L * 0.13, white, 0, top, Xf); tier(Xf - 9, Xf + 8, 9, top + 3, 8.5, mat(s.funnel), 0.5); tier(Xf - 9.1, Xf + 8.1, 9.1, top + 7, 1.8, white, 0.5); for (const a of [-2.4, 0, 2.4]) k.cyl(0.6, 2.2, m.dark, a, top + 11.4, Xf - 2);
  k.box(B * 0.6, 2.4, L * 0.09, white, 0, top, L * 0.06); for (let i = 0; i < 5; i++) k.box(2.5, 1.5, 3, m.grey, (i - 2) * 4, top, -L * 0.33);
  // rampa rufowa, pas barwny na burcie nad wodą
  k.box(B * 0.62, fb * 0.8, 0.4, m.grey, 0, fb * 0.12, -L / 2 - 0.25); for (const a of [-0.2, 0, 0.2]) k.box(0.3, fb * 0.8, 0.6, m.dark, a * B, fb * 0.12, -L / 2 - 0.3);
  const X = L * 0.41, y = hull.deckY(X); for (const sg of [1, -1]) k.pipeT(1, 3.2, m.dark, sg * 4, y + 1.2, X); k.cyl(0.35, 8, white, 0, y, L * 0.44, 0.2);
  return { eye: { y: top + 1.8, z: -(Xb + 3), wing: B * 0.52 }, mast: { y: ym + 9.5, z: -(Xb - 6) } };
}

// ---------------------------------------------------------------- drobnicowiec: jedna długa ładownia, nadbudówka na rufie
function coaster({ g, k, m, d, s, hull, id }) {
  const { L, B, fb } = d, u = B / 14, Xh = -L / 2 + 0.115 * L, y = hull.deckY(Xh), hl = 0.085 * L, dh = 2.5 * Math.max(0.9, u);
  const eye = house(k, m, { X: Xh, y, w: B * 0.74, l: hl, decks: 2, dh, wing: B * 0.9 });
  funnel(k, m, s, B * 0.18, y, Xh - hl / 2 - 1.6 * u, 1.9 * u, dh * 2.7, 2.4 * u); freefall(g, k, m, -B * 0.2, y, -L / 2 + 3.4 * u, 0.62 * u);
  const X0 = Xh + hl / 2 + 0.055 * L, X1 = L / 2 - (s.fcle[0] + 0.06) * L, len = X1 - X0, w = B * 0.78, coam = mat(new THREE.Color(s.deck).multiplyScalar(0.8)), cover = mat(0x6d8a93);
  k.box(w, 2.0 * u, len, coam, 0, fb, (X0 + X1) / 2);
  const n = Math.round(len / 5.2); for (let i = 0; i < n; i++) { const X = X0 + len * (i + 0.5) / n; k.box(w + 0.4, 0.55, len / n * 0.95, cover, 0, fb + 2.0 * u, X); k.box(w * 1.02, 0.2, 0.3, coam, 0, fb + 2.0 * u + 0.5, X); }
  for (const sg of [1, -1]) for (let i = 0; i <= 14; i++) k.box(0.2, 1.9 * u, 0.25, coam, sg * w * 0.51, fb, X0 + len * i / 14);
  k.box(B * 0.9, 1.6, 1.2, mat(0xd9a326), 0, fb + 2.5 * u, X0 + 1.5); for (const sg of [1, -1]) k.box(0.6, 3.6 * u, 1.2, mat(0xd9a326), sg * B * 0.44, fb, X0 + 1.5);   // suwnica do pokryw
  return { eye, mast: bowGear(k, m, d, hull, 0.55 * u) };
}

// ---------------------------------------------------------------- kuter rybacki: sterówka na śródokręciu, bramownica i bęben sieciowy na rufie
function trawler({ g, k, m, d, s, hull }) {
  const { L, B, fb } = d, u = L / 25, X = L * 0.1, y = fb, hc = mat(s.hull), y2 = y + 2.3 * u;
  band(g, hull, -L * 0.47, L * 0.485, -0.05, 0.85 * u, -0.06, 0.12, hc, 44); k.box(hull.half(-L * 0.47) * 1.9, 0.85 * u, 0.14, hc, 0, fb, -L * 0.485);
  k.box(B * 0.66, 2.3 * u, 7.2 * u, m.white, 0, y, X - 0.6 * u); windows(k, m, 4, 0.5 * u, 0.5 * u, X - 3 * u, X + 1.8 * u, y + 1.1 * u, B * 0.33, 'z'); windows(k, m, 4, 0.5 * u, 0.5 * u, X - 3 * u, X + 1.8 * u, y + 1.1 * u, -B * 0.33, 'z');
  k.box(B * 0.54, 1.0 * u, 3.6 * u, m.white, 0, y2, X + 0.8 * u); k.box(B * 0.545, 0.8 * u, 3.7 * u, m.glass, 0, y2 + 1.0 * u, X + 0.8 * u); for (let i = 0; i <= 5; i++) k.box(0.12 * u, 0.8 * u, 3.76 * u, m.white, (i / 5 - 0.5) * B * 0.53, y2 + 1.0 * u, X + 0.8 * u);
  k.box(B * 0.6, 0.25 * u, 4.3 * u, mat(s.funnel), 0, y2 + 1.8 * u, X + 0.8 * u);
  const yt = y2 + 2.05 * u, Xm = X - 0.4 * u; k.cyl(0.14 * u, 4.6 * u, m.white, 0, yt, Xm, 0.08 * u); k.box(2.2 * u, 0.1 * u, 0.12 * u, m.white, 0, yt + 2.2 * u, Xm); k.box(1.5 * u, 0.14 * u, 0.2 * u, m.white, 0, yt + 1.1 * u, Xm + 0.4 * u); k.cyl(0.3 * u, 0.5 * u, m.white, 0.9 * u, yt, X + 1.2 * u);
  funnel(k, m, s, -B * 0.2, y + 2.3 * u, X - 3 * u, 0.8 * u, 1.9 * u, 1.1 * u);
  // bramownica, bom, bęben z siecią, winda, skrzynki
  const Xg = -L * 0.43, yel = mat(0xd98f1f); for (const sg of [1, -1]) { k.box(0.32 * u, 4.6 * u, 0.42 * u, yel, sg * B * 0.36, fb, Xg); k.box(0.1 * u, 1.7 * u, 1.3 * u, m.dark, sg * B * 0.4, fb + 1.1 * u, Xg - 0.5 * u); } k.box(B * 0.78, 0.36 * u, 0.46 * u, yel, 0, fb + 4.5 * u, Xg);
  const bm = k.box(0.2 * u, 0.2 * u, 7.5 * u, yel, 0, fb + 4.6 * u, X - 7.2 * u); bm.rotation.x = -0.16;
  k.pipeT(0.95 * u, B * 0.5, mat(0x2f7f6a), 0, fb + 1.2 * u, -L * 0.33); for (const sg of [1, -1]) k.pipeT(1.15 * u, 0.12 * u, m.grey, sg * B * 0.26, fb + 1.2 * u, -L * 0.33);
  k.pipeT(0.5 * u, B * 0.4, m.dark, 0, fb + 0.7 * u, -L * 0.2); k.box(1.6 * u, 0.8 * u, 1.2 * u, mat(0x2a66b0), B * 0.24, fb, -L * 0.13); k.box(0.9 * u, 0.7 * u, 0.9 * u, m.orange, -B * 0.26, fb, -L * 0.14);
  const yb = hull.deckY(L * 0.36); k.pipeT(0.32 * u, 1.3 * u, m.dark, 0, yb + 0.4 * u, L * 0.34); k.cyl(0.07 * u, 2.2 * u, m.white, 0, yb, L * 0.42);
  return { eye: { y: y2 + 1.4 * u, z: -(X + 2.6 * u), wing: B * 0.3 }, mast: { y: yt + 4.7 * u, z: -Xm } };
}

// ---------------------------------------------------------------- holownik: przeszklona sterówka, dwa kominy, winda i hak, odbojnice
function tug({ g, k, m, d, s, hull }) {
  const { L, B, fb } = d, u = L / 32, X = L * 0.1, sup = mat(0xe9e4d6), acc = mat(0xd9731f), rub = mat(0x15171a), hc = mat(s.hull);
  band(g, hull, -L * 0.48, L * 0.46, -0.5 * u, 0.55 * u, 0.12 * u, 0.5 * u, rub, 44); band(g, hull, -L * 0.46, L * 0.47, 0, 0.8 * u, -0.1, 0.14, hc, 44);
  const xb = L * 0.462; for (const y of [0.1, 0.75]) k.pipeT(0.5 * u, hull.half(xb) * 1.9, rub, 0, hull.deckY(xb) * (1 - 0.16 * y) - 0.5 * u, xb + 0.25 * u);
  for (const sg of [1, -1]) for (let i = 0; i < 6; i++) { const Xo = -L * 0.38 + i * L * 0.11, t = new THREE.Mesh(new THREE.TorusGeometry(0.5 * u, 0.2 * u, 6, 12), rub); t.rotation.y = Math.PI / 2; t.position.set(sg * (hull.halfAt(0.6, Xo) + 0.3 * u), hull.deckY(Xo) * 0.55, -Xo); g.add(t); }
  const y = fb; k.box(B * 0.66, 2.9 * u, 11.5 * u, sup, 0, y, X); k.box(B * 0.5, 2.3 * u, 7 * u, sup, 0, y + 2.9 * u, X + 1.2 * u); k.box(B * 0.72, 0.16 * u, 12 * u, m.grey, 0, y + 2.85 * u, X);
  for (const sg of [1, -1]) { windows(k, m, 5, 0.6 * u, 0.6 * u, X - 3.5 * u, X + 4 * u, y + 1.5 * u, sg * B * 0.33, 'z'); windows(k, m, 3, 0.6 * u, 0.6 * u, X - 1 * u, X + 3.6 * u, y + 4 * u, sg * B * 0.25, 'z'); }
  const yw = y + 5.2 * u, Xw = X + 1.6 * u; const w8 = (r, h, mt, yy, r2 = r) => { const c = k.cyl(r, h, mt, 0, yy, Xw, r2); c.rotation.y = Math.PI / 8; const e = new THREE.CylinderGeometry(r2, r, h, 8); c.geometry.dispose(); c.geometry = e; };
  w8(2.7 * u, 0.9 * u, sup, yw); w8(2.72 * u, 1.35 * u, m.glass, yw + 0.9 * u, 3.0 * u); w8(3.25 * u, 0.35 * u, acc, yw + 2.25 * u);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; k.box(0.16 * u, 1.35 * u, 0.16 * u, sup, Math.sin(a) * 2.9 * u, yw + 0.9 * u, Xw + Math.cos(a) * 2.9 * u); }
  const ym = yw + 2.6 * u; k.cyl(0.2 * u, 5 * u, acc, 0, ym, Xw - 1.2 * u, 0.1 * u); k.box(2.6 * u, 0.12 * u, 0.16 * u, acc, 0, ym + 3 * u, Xw - 1.2 * u); k.box(1.9 * u, 0.18 * u, 0.24 * u, m.white, 0, ym + 1.5 * u, Xw - 0.7 * u); for (const sg of [1, -1]) k.box(0.7 * u, 0.6 * u, 0.6 * u, rub, sg * 1.5 * u, ym, Xw + 1.2 * u);
  for (const sg of [1, -1]) funnel(k, m, s, sg * B * 0.24, y + 2.9 * u, X - 4.2 * u, 1.3 * u, 3.6 * u, 1.9 * u);
  k.pipeT(1.1 * u, 3.4 * u, m.dark, 0, y + 1.3 * u, -L * 0.17); k.box(4 * u, 1.1 * u, 2.4 * u, m.green, 0, y, -L * 0.17); k.cyl(0.5 * u, 1.5 * u, acc, 0, y, -L * 0.28);
  for (const sg of [1, -1]) { k.box(0.35 * u, 2.2 * u, 0.35 * u, acc, sg * 1.7 * u, y, -L * 0.36); } k.pipeT(0.18 * u, 3.7 * u, acc, 0, y + 2.2 * u, -L * 0.36);
  const yb = hull.deckY(L * 0.36); k.pipeT(0.75 * u, 2.6 * u, m.dark, 0, yb + 0.9 * u, L * 0.35); k.box(3.2 * u, 0.7 * u, 1.6 * u, m.green, 0, yb, L * 0.35);
  return { eye: { y: yw + 1.5 * u, z: -(Xw + 2.6 * u), wing: 2.8 * u }, mast: { y: ym + 5.1 * u, z: -(Xw - 1.2 * u) } };
}
