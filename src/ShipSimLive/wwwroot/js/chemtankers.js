// Zbiornikowce chemikaliowe 93–168 m: kształt i wyposażenie odwzorowane w uproszczeniu ze zdjęć statków w kartach armatora.
// Wspólny układ: niski pokład ładunkowy między podniesioną dziobówką i rufówką, nadbudówka na rufie, maszt na dziobie,
// żuraw do węży, zbiorniki pokładowe, łódź ratunkowa zrzutowa. Rozstaw i wysokości elementów są oszacowane ze zdjęć.
// Napisu i znaku armatora na burcie celowo nie ma, jest tylko nazwa statku.

import * as THREE from '../lib/three.module.min.js';

// poop, fcle: [długość jako część Loa, wysokość ponad pokład ładunkowy w m]; house: przód nadbudówki od rufy jako część Loa
export const CHEM = {
  type: 'chem', depthRatio: 1.27, dpRatio: 0.58, N: 150, railH: 1.1,
  rake: 0.03, bulb: 0.022, entry: [0.24, 0.17], entryPow: [2.0, 2.3], entryRoot: [0.7, 0.55],
  run: [0.28, 0.12], transom: [0.35, 0.86], keelRun: 0.36, bilge: 0.12, sheer: 0,
  poop: [0.27, 2.5], fcle: [0.17, 2.8],
  hull: 0xc4201d, bottom: 0x8a2a24, deck: 0x9c2b22, gear: 0xa92a22,
  house: 0.25, tiers: 4, tierW: 0.74, roof: 0xeeeee8, funnel: 0xc4201d, mast: 'cone', mastC: 0xeeeee8, crane: 0xeeeee8, craneX: 0.02, tanks: [],
};
const RED = 0xc4201d, GREEN = 0x14633a, ORANGE = 0xe8641b;

export const CHEM_CATALOG = [
  [/^amazonith/i, { ...CHEM, label: 'AMAZONITH', depth: 7.2, dp: 3.3, fcle: [0.21, 3.4], crane: 0xb0202a, craneX: -0.13, funnel: 0xeeeee8, tanks: [[0, -0.17, 1.0, 3, 0xc4201d]] }],
  [/^amethyst/i, { ...CHEM, label: 'AMETHYST', depth: 7.65, dp: 3.2, hull: 0xa5122a, deck: 0x9a1c26, gear: 0xa5162a, fcle: [0.12, 2.2], poop: [0.33, 2.6], house: 0.28, tiers: 3,
    funnel: 0x17181c, mast: 'pole', crane: 0xb0182a, craneX: -0.13, box: [-0.25, 0.2, 0xb5202c] }],
  [/^amonith/i, { ...CHEM, label: 'AMONITH', depth: 7.7, dp: 3.75, hull: 0xcf221c, fcle: [0.16, 2.8], poop: [0.29, 2.6], roof: 0xf08a24, funnel: 0xeeeee8, mast: 'lattice', crane: RED, craneX: -0.13,
    tanks: [[-0.1, 0.24, 1.5, 9, 0xe04a22]] }],
  [/^aragonith/i, { ...CHEM, label: 'ARAGONITH', depth: 7.7, dp: 3.75, hull: 0x9a1a26, deck: 0x9a1c26, fcle: [0.16, 2.8], poop: [0.29, 2.6], roof: 0xe8481b, funnel: 0x1b2030, mast: 'lattice', crane: 0x9a1a26, craneX: -0.13,
    tanks: [[-0.1, 0.24, 1.5, 9, 0xb02a26]] }],
  [/^amuleth/i, { ...CHEM, label: 'AMULETH', depth: 8.2, dp: 3.7, hull: 0xd6201a, deck: 0x1f6b66, gear: 0x2b7a74, fcle: [0.11, 2.6], poop: [0.40, 2.9], house: 0.33, funnel: 0xc8141c, mast: 'lattice',
    craneX: -0.07, tanks: [[-0.24, 0.27, 1.8, 10, 0x1f6b78]] }],
  [/^azuryth/i, { ...CHEM, label: 'AZURYTH', depth: 8.0, dp: 3.7, hull: 0xa8141f, deck: 0x96201f, fcle: [0.23, 3.6], poop: [0.25, 2.4], funnel: 0x1b1d22, mastC: 0xe9e2cf, crane: 0xb0202a, craneX: -0.13,
    tanks: [[-0.24, 0.18, 1.8, 11, 0xa8141f], [0.24, 0.18, 1.8, 11, 0xa8141f]] }],
  [/^agath/i, { ...CHEM, label: 'AGATH', depth: 8.2, dp: 3.6, hull: 0x151b45, bottom: 0xb5583f, deck: 0x2c5a94, gear: 0x35689f, fcle: [0.17, 3.4], roof: 0xc23a26, funnel: 0x1e2a5c, craneX: -0.05,
    tanks: [[-0.24, 0.15, 1.9, 13, 0x2a66b0], [0.24, 0.15, 1.9, 13, 0x2a66b0]] }],
  [/^amaranth/i, { ...CHEM, label: 'AMARANTH', depth: 8.3, dp: 3.8, hull: GREEN, bottom: 0x7c2226, fcle: [0.15, 2.6], poop: [0.23, 2.8], house: 0.215, roof: 0xf08a3c, funnel: GREEN, mast: 'slim', crane: 0xc02a22, craneX: 0.0,
    tanks: [[-0.27, 0.13, 1.8, 14, 0xb02a24], [0.27, 0.13, 1.8, 14, 0xb02a24]] }],
  [/^alvanith/i, { ...CHEM, label: 'ALVANITH', depth: 8.5, dp: 3.8, hull: 0xcc221c, rake: 0.012, bulb: 0.012, entry: [0.22, 0.13], fcle: [0.18, 3.2], poop: [0.24, 2.8], funnel: 0xeeeee8, craneX: -0.08 }],
  [/^apatyth_2024/i, { ...CHEM, label: 'APATYTH', depth: 9.0, dp: 3.9, hull: GREEN, bottom: 0x6e3238, rake: 0.002, bulb: 0, entry: [0.21, 0.14], fcle: [0.13, 2.8], poop: [0.24, 2.8], house: 0.225, roof: 0xf08a2c, funnel: 0x174a34,
    craneX: -0.09, tanks: [[-0.27, 0.05, 1.8, 14, 0xc23028], [0.27, 0.05, 1.8, 14, 0xc23028]] }],
  // większy statek o gładkim pokładzie, bez podniesionej dziobówki; żółte maszty i słupy
  [/^apatyth_2004/i, { ...CHEM, label: 'APATYTH', depth: 13.8, dp: 5.5, hull: 0xc92a22, bottom: 0xa8403a, deck: 0x7a2420, gear: 0x8a3028, rake: 0.026, bulb: 0.026, poop: null, fcle: [0.09, 1.0], house: 0.2, tiers: 6, tierW: 0.8, big: true,
    roof: 0xdfe3e4, funnel: 0xb8242a, mast: 'platform', mastC: 0xd9a326, crane: 0x24262b, craneX: 0.03, posts: [[0, 0.3, 11], [0, -0.23, 15]] }],
];

// h: { kit, mat, M } z shipmodels.js. Zwraca punkt obserwacji z mostka i miejsce światła masztowego.
export function dressChem(g, d, s, hull, h) {
  const { L, B, fb } = d, k = h.kit(g), m = h.M(), u = s.big ? B / 20 : B / 16, mat = h.mat;
  const gear = mat(s.gear), deckC = mat(new THREE.Color(s.deck).multiplyScalar(0.8)), roof = mat(s.roof), dh = 2.7;
  const Xf = -L / 2 + s.house * L, hl = s.big ? 13 : 9.5, Xh = Xf - hl / 2;         // przód i środek nadbudówki
  const y0 = hull.deckY(Xh), w = B * s.tierW;

  // --- nadbudówka: pokłady z pojedynczymi oknami, wyżej sterówka na całą szerokość
  const n = s.tiers, top = y0 + n * dh;
  k.box(w, n * dh, hl, m.white, 0, y0, Xh);
  for (let i = 0; i < n; i++) {
    const nw = s.big ? 9 : 5;
    for (let j = 0; j < nw; j++) k.box(0.65, 0.8, 0.12, m.glass, (j - (nw - 1) / 2) * w * 0.86 / (nw - 1), y0 + i * dh + 1.2, Xf);
    for (const sg of [1, -1]) for (let j = 0; j < 4; j++) k.box(0.12, 0.8, 0.65, m.glass, sg * w / 2, y0 + i * dh + 1.2, Xh + (j - 1.5) * hl * 0.23);
    k.box(w + 0.5, 0.12, hl + 0.5, m.grey, 0, y0 + (i + 1) * dh - 0.06, Xh);
  }
  const bl = hl * 0.72, bx = Xf - bl / 2 + 0.6, bw = Math.min(B * (s.big ? 0.62 : 0.9), 17), wing = B * (s.big ? 1.0 : 0.98);
  k.box(wing, 1.1, bl * 0.55, m.white, 0, top, bx + bl * 0.1);                       // skrzydła mostka
  k.box(bw, 0.9, bl, m.white, 0, top, bx);
  k.box(bw + 0.25, 1.15, bl + 0.25, m.glass, 0, top + 0.9, bx);
  for (let j = 0; j <= 8; j++) k.box(0.16, 1.15, bl + 0.4, m.white, (j / 8 - 0.5) * bw, top + 0.9, bx);
  k.box(bw + 0.9, 0.6, bl + 1.1, roof, 0, top + 2.05, bx);                           // krawędź dachu, u części statków pomarańczowa
  k.box(bw + 0.3, 0.14, bl + 0.5, m.white, 0, top + 2.62, bx);
  // maszt radarowy z rejami i antenami
  const ym = top + 2.7, Xm = bx - bl * 0.15;
  for (const sg of [1, -1]) k.cyl(0.14, 6.5, m.white, sg * 0.7, ym, Xm, 0.1);
  k.cyl(0.16, 9.5, m.white, 0, ym, Xm - 0.6, 0.08);
  for (const [yy, ww] of [[3.4, 3.8], [5.2, 3.2], [7.0, 2.6]]) k.box(ww, 0.14, 0.3, m.white, 0, ym + yy, Xm - 0.3);
  k.box(3.0, 0.22, 0.3, m.white, 0, ym + 4.1, Xm + 0.5);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10), m.white); dome.position.set(-bw * 0.32, ym + 1.3, -Xm); g.add(dome);
  k.cyl(0.12, 0.8, m.white, -bw * 0.32, ym, Xm);

  // --- szyb maszynowy, komin, łódź zrzutowa na pochylni
  const fl = 4.2 * u, Xk = Xh - hl / 2 - fl / 2 - 0.4, yk = hull.deckY(Xk), fh = (n + 0.6) * dh;
  k.box(w * 0.8, dh * (n > 4 ? 3 : 1.6), fl + 2, m.white, 0, yk, Xk);
  k.box(3.0 * u, fh, fl, mat(s.funnel), s.big ? 0 : -B * 0.1, yk, Xk);
  k.box(3.06 * u, 0.9, fl + 0.06, m.dark, s.big ? 0 : -B * 0.1, yk + fh - 0.3, Xk);
  for (const x of [-0.8, 0, 0.8]) k.cyl(0.28 * u, 1.5, m.dark, (s.big ? 0 : -B * 0.1) + x * u, yk + fh + 0.5, Xk);
  const Xl = -L / 2 + 5.4, yl = hull.deckY(Xl);
  for (const sg of [1, -1]) { const a = k.box(0.35, 0.35, 8, m.white, B * 0.2 + sg * 1.3, yl + 3.4, Xl + 0.4); a.rotation.x = 0.6; k.cyl(0.18, 5.2, m.white, B * 0.2 + sg * 1.3, yl, Xl + 2.6); }
  const boat = new THREE.Mesh(new THREE.CapsuleGeometry(1.15, 4, 6, 14), m.orange); boat.castShadow = true;
  boat.position.set(B * 0.2, yl + 5.0, -(Xl + 0.4)); boat.rotation.x = Math.PI / 2 + 0.6; g.add(boat);

  // --- pokład ładunkowy: rurociągi, kładka, kolektor, włazy, wentyle
  const X0 = Xf + 2, X1 = L / 2 - (s.fcle[0] + 0.055) * L, len = X1 - X0, Xc = (X0 + X1) / 2;
  const yd = X => hull.deckY(X);
  const yb = yd(Xc);
  for (const [x, r] of [[-2.6, 0.2], [-2.0, 0.2], [-1.4, 0.16], [1.4, 0.16], [2.0, 0.2], [2.6, 0.2]]) k.pipeL(r * u, len * 0.94, gear, x * u, yb + 1.1, Xc);
  k.box(1.3, 0.14, len, m.grey, 0, yb + 2.4, Xc);
  for (const sg of [1, -1]) for (const y of [2.95, 3.45]) k.pipeL(0.035, len, m.white, sg * 0.65, yb + y, Xc);
  for (let i = 0; i <= 12; i++) {
    const X = X0 + len * i / 12;
    k.box(1.4, 2.4, 0.18, gear, 0, yb, X);
    k.box(Math.min(B * 0.92, hull.half(X) * 1.84), 0.35, 0.3, deckC, 0, yb, X);
  }
  const Xman = s.big ? 0 : Math.max(X0 + 6, -0.02 * L);
  for (let i = -2; i <= 2; i++) k.pipeT(0.17 * u, B * 0.84, gear, 0, yb + 1.5, Xman + i * 1.3);
  for (const sg of [1, -1]) k.box(1.3, 0.8, 9, gear, sg * B * 0.41, yb, Xman);
  for (let i = 0; i < 6; i++) for (const sg of [1, -1]) {
    const X = X0 + len * (i + 0.5) / 6;
    k.cyl(0.6, 0.9, gear, sg * B * 0.3, yb, X); k.cyl(0.12, 2.6, m.white, sg * B * 0.2, yb, X + 2);
  }
  // pomosty obsługi przy masztach cumowniczych i kolektorze
  for (const X of [X0 + len * 0.22, X0 + len * 0.8]) {
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.cyl(0.12, 4.2, m.white, 1.9 * a, yb, X + 1.5 * b);
    k.box(4.4, 0.15, 3.4, gear, 0, yb + 4.2, X);
  }
  // zbiorniki pokładowe: [x jako część B, X jako część L, promień, długość, kolor]
  for (const [x, X, r, l, c] of s.tanks) {
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(r, l - r, 8, 20), mat(c)); t.castShadow = t.receiveShadow = true;
    t.rotation.x = Math.PI / 2; t.position.set(x * B, yb + r + 0.7, -X * L); g.add(t);
    for (const e of [-0.32, 0, 0.32]) { k.box(r * 1.5, 0.8, 0.4, deckC, x * B, yb, X * L + e * l); const ring = k.pipeL(r * 1.03, 0.16, deckC, x * B, yb + r + 0.7, X * L + e * l); ring.name = 'opaska'; }
  }
  if (s.box) k.box(2.44, 2.6, 6.1, mat(s.box[2]), s.box[0] * B, yb + 0.5, s.box[1] * L);
  // żuraw do węży: słup, wysięgnik ku dziobowi, podpora
  const cm = mat(s.crane), Xz = s.craneX * L, ch = 6.4 * u, reach = 11 * u;
  k.cyl(0.55 * u, ch, cm, 0.8, yb, Xz); k.box(1.4 * u, 1.3 * u, 1.6 * u, cm, 0.8, yb + ch, Xz);
  k.box(0.55 * u, 0.6 * u, reach, cm, 0.8, yb + ch + 0.6 * u, Xz + reach / 2); k.box(0.35, ch, 0.35, cm, 0.8, yb, Xz + reach * 0.9);
  for (const [x, X, hh] of s.posts || []) { k.cyl(0.7, hh, mat(s.mastC), x, yb, X * L, 0.5); k.box(5, 0.4, 1.4, mat(s.mastC), x, yb + hh - 1.5, X * L); k.cyl(0.35, hh * 0.8, mat(s.mastC), x + 2, yb, X * L); }

  // --- dziobówka: maszt, windy, półkluzy; rufa: windy cumownicze
  const Xw = L / 2 - (s.big ? 0.07 : 0.085) * L, yw = yd(Xw), Xt = L / 2 - (s.big ? 0.085 : Math.min(0.125, s.fcle[0] - 0.01)) * L, yt = yd(Xt), mc = mat(s.mastC);
  const H = (s.big ? 15 : 11);
  if (s.mast === 'cone' || s.mast === 'slim') {
    const r = s.mast === 'cone' ? 1.0 : 0.6;
    k.cyl(r, H * 0.8, mc, 0, yt, Xt, r * 0.5); k.cyl(0.14, H * 0.25, mc, 0, yt + H * 0.8, Xt);
    k.box(r * 4.2, 0.18, 1.6, mc, 0, yt + H * 0.62, Xt);
    for (const sg of [1, -1]) k.box(0.5, 0.45, 0.4, m.grey, sg * r * 1.9, yt + H * 0.65, Xt);
  } else if (s.mast === 'platform') {
    k.cyl(0.6, H, mc, 0, yt, Xt, 0.35); k.cyl(0.3, H * 0.8, mc, 1.6, yt, Xt, 0.25);
    k.box(6.5, 0.3, 2.4, mc, 0, yt + H * 0.8, Xt); k.box(3.5, 0.3, 1.4, mc, 0, yt + H * 0.92, Xt);
  } else {                                                                          // pole: smukły z reją; lattice: kratowy
    const b = s.mast === 'lattice' ? 0.75 : 0.4;
    if (s.mast === 'lattice') k.box(2.2, 2.0, 2.2, gear, 0, yt, Xt);
    for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.cyl(0.1, H, mc, a * b * 0.7, yt, Xt + c * b * 0.7);
    for (let i = 1; i <= 8; i++) k.box(b * 1.6, 0.09, b * 1.6, mc, 0, yt + H * i / 8, Xt);
    k.box(3.4, 0.16, 0.5, mc, 0, yt + H * 0.75, Xt); k.cyl(0.08, 1.5, mc, 0, yt + H, Xt);
  }
  for (const sg of [1, -1]) {
    const x = sg * Math.min(hull.half(Xw) * 0.45, B * 0.24);
    k.box(1.6 * u, 1.3 * u, 1.6 * u, gear, x, yw, Xw - 1.5 * u); k.pipeT(0.7 * u, 2.2 * u, m.dark, x, yw + 0.9 * u, Xw);
    k.pipeT(0.55 * u, 1.8 * u, m.dark, sg * B * 0.28, hull.deckY(-L * 0.485) + 0.7 * u, -L * 0.48);
    // kotwica w kluzie na burcie dziobówki
    const Xa = L / 2 - 0.085 * L, l = hull.level(0.55), an = k.box(0.35, 1.7, 1.3, m.dark, sg * (l.half(Xa) + 0.1), 0.55 * hull.deckY(Xa) - 0.6, Xa); an.name = 'kotwica';
  }
  const nl = s.big ? 11 : 1.15 * s.label.length + 0.5; // napis kończy się przed kotwicą
  nameDecal(g, hull, s.label, Math.min(L / 2 - (s.big ? 0.17 : s.fcle[0]) * L, L / 2 - 0.085 * L - 1.6 - nl), nl, s.big ? 2.0 : 1.35);
  return { eye: { y: top + 1.75, z: -(bx + bl / 2 + 0.5), wing: wing / 2 + 1.0 }, mast: { y: yt + H + 0.6, z: -Xt } };
}

// Nazwa na obu burtach dziobu: siatka przylegająca do poszycia. X0 = rufowy koniec napisu, len i hgt w metrach.
export function nameDecal(g, hull, text, X0, len, hgt, color = '#f4f4f0') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const t = c.getContext('2d'); t.fillStyle = color; t.font = 'bold 118px Arial, Helvetica, sans-serif'; t.textAlign = 'center'; t.textBaseline = 'middle';
  t.fillText(text, 512, 70, 1000);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const NX = 24, NY = 4, yTop = Math.min(hull.deckY(X0 + len / 2) * 0.86, hull.deckY(X0) * 0.96);
  for (const sg of [1, -1]) {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const X = X0 + len * i / NX, y = yTop - hgt * (1 - j / NY), q = y / hull.deckY(X);
      pos.push(sg * (hull.halfAt(q, X) + 0.07), y, -X); uv.push(sg > 0 ? i / NX : 1 - i / NX, j / NY);
      if (i < NX && j < NY) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false })); mesh.name = 'nazwa'; g.add(mesh);
  }
}
