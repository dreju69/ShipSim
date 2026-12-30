// Modele 3D statków: podgląd na ekranie startowym i własny statek w widoku 3D (Three.js, bez plików modeli).
// Kadłub powstaje z wymiarów z pliku statku (Loa, B, zanurzenie) i parametrów kształtu dla typu statku:
// część podwodna z gruszką, stewą, śrubą i sterem, burty, pokład. Nadbudówki, rurociągi i kontenery to
// uproszczony obraz typowej jednostki danego typu; linie teoretyczne nie są odtworzone, fizyka z tego nie korzysta.
// Układ: +y w górę (0 = wodnica), dziób w stronę -z, prawa burta +x. Funkcje poniżej liczą w X = -z (naprzód).

import * as THREE from '../lib/three.module.min.js';
import { CHEM_CATALOG, dressChem } from './chemtankers.js';

// Kształt typu statku. Długości jako część Loa, szerokości jako część B/2; pary [na wodnicy, na pokładzie].
const TANKER = {
  type: 'tanker', depthRatio: 1.44, dpRatio: 0.47,
  rake: 0.004, bulb: 0.018, entry: [0.17, 0.14], entryPow: [2.2, 2.2], entryRoot: [0.55, 0.5],
  run: [0.24, 0.13], transom: [0.3, 0.72], keelRun: 0.33, bilge: 0.12, sheer: 0.05,
  hull: 0x23282e, bottom: 0x8e2f27, deck: 0x7c3b2e,
};
export const CONTAINER = {
  type: 'container', depthRatio: 1.76, dpRatio: 0.7,
  rake: 0.03, bulb: 0.024, entry: [0.38, 0.23], entryPow: [1.7, 2.0], entryRoot: [1.0, 0.62],
  run: [0.34, 0.12], transom: [0.55, 0.93], keelRun: 0.42, bilge: 0.2, sheer: 0.32,
  hull: 0x1d4f7c, bottom: 0x8e2f27, deck: 0x59636b, house: 0.24,
};

// Pierwszy pasujący wpis wygrywa. Statek spoza listy dostaje model wg nazwy, a na końcu wg prędkości.
const CATALOG = [
  ...CHEM_CATALOG,
  [/^kcs/i, { ...CONTAINER, depth: 19, dp: 7.9 }],
  [/^kontenerowiec_150m/i, { ...CONTAINER, depth: 12.4, dp: 5.2, hull: 0x7d2630, house: 0.1 }],
  [/^kvlcc2.*l7/i, { ...TANKER, depth: 30, dp: 9.86, hull: 0x2c5a78, deck: 0x3f6b55 }],
  [/^kvlcc2/i, { ...TANKER, depth: 30, dp: 9.86 }],
];
export function modelSpec(ship) {
  const id = `${ship.file || ''} ${ship.name || ''}`;
  for (const [re, spec] of CATALOG) if (re.test(id)) return spec;
  const box = /kontener|container|teu/i.test(id) || (!/zbiornik|tanker|masow|bulk/i.test(id) && ship.maxSpeedKn >= 18);
  if (!box) return TANKER;
  // mniejsze kontenerowce (dowozowe) mają nadbudówkę na samej rufie
  return (ship.loa || ship.lpp) < 200 ? { ...CONTAINER, hull: 0x7d2630, house: 0.1 } : CONTAINER;
}

const lerp = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mat = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });

// Kadłub jako siatka wodnic. Zwraca grupę i funkcję half(X) = połowa szerokości pokładu.
export function buildHull(d, s) {
  const { L, B, T, fb } = d, hb = B / 2, N = s.N || 72;
  const FP = L / 2 - s.rake * L - (s.bulb > s.rake ? (s.bulb - s.rake) * L : 0);
  // wysokość pokładu; rufówka i dziobówka (poop, fcle) wznoszą się nad pokład ładunkowy na odcinku 0,045 L
  const { poop, fcle } = s, rampL = 0.045 * L;
  const deckY = X => fb * (1 + s.sheer * step(L * 0.385, L * 0.42, X))
    + (poop ? poop[1] * (1 - step(-L / 2 + poop[0] * L, -L / 2 + poop[0] * L + rampL, X)) : 0)
    + (fcle ? fcle[1] * step(L / 2 - fcle[0] * L - rampL, L / 2 - fcle[0] * L, X) : 0);
  const R = s.bilge * B;

  // wodnica na poziomie q: q < 0 pod wodą (-1 = stępka), q > 0 nad wodą (1 = pokład)
  const section = q => {
    const u = Math.max(0, q), w = Math.max(0, -q);
    const xf = FP + s.rake * L * u ** 1.3 - 0.012 * L * w ** 4;
    const xa = -L / 2 + 0.052 * L * step(0.02, 0.45, w);
    const Le = L * lerp(s.entry[0], s.entry[1], u), Lr = L * (w > 0 ? lerp(s.run[0], s.keelRun, w) : lerp(s.run[0], s.run[1], u));
    const a = lerp(s.entryPow[0], s.entryPow[1], u), b = lerp(s.entryRoot[0], s.entryRoot[1], u);
    const tr = w > 0 ? lerp(s.transom[0], 0.035, step(0, 0.4, w)) : lerp(s.transom[0], s.transom[1], step(0, 0.6, u));
    const hk = T * (1 - w), inset = hk < R ? R - Math.sqrt(R * R - (R - hk) ** 2) : 0;
    const half = X => {
      const tf = Math.max(0, Math.min(1, (xf - X) / Le)), ta = Math.max(0, Math.min(1, (X - xa) / Lr));
      const fwd = (1 - (1 - tf) ** a) ** b;
      const full = Math.sqrt(1 - (1 - ta) ** 2), fine = step(0, 1, ta);
      const aft = tr + (1 - tr) * lerp(full, fine, w > 0 ? 1 : 1 - u);
      const h = hb * Math.min(fwd, aft);
      return h - inset * h / hb;
    };
    return { xa, xf, half };
  };
  const level = q => {
    const { xa, xf, half } = section(q), pts = [];
    for (let i = 0; i <= N; i++) {
      const X = lerp(xa, xf, (1 - Math.cos(Math.PI * i / N)) / 2);
      pts.push([half(X), q >= 0 ? q * deckY(X) : q * T, X]);
    }
    return { pts, half };
  };

  const g = new THREE.Group();
  const add = (pos, idx, m) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  };
  // pas powierzchni między kolejnymi liniami punktów (wszystkie linie tej samej długości)
  const loft = (rows, m) => {
    const n = rows[0].length, pos = rows.flat(2), idx = [];
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    add(pos, idx, m);
  };
  const side = (l, sg) => l.pts.map(([x, y, X]) => [sg * x, y, -X]);
  const under = [0, 0.04, 0.12, 0.3, 0.6, 1].map(f => -1 + f * Math.min(1, R / T));
  const last = under[under.length - 1];
  for (let k = 1; k <= 9; k++) under.push(k === 9 ? 0 : last * (1 - k / 9));
  const lowL = under.map(level), topL = [0, 0.1, 0.25, 0.45, 0.65, 0.85, 1].map(level);
  const dbl = { side: THREE.DoubleSide };
  const mB = mat(s.bottom, dbl), mH = mat(s.hull, dbl), mD = mat(s.deck, dbl);
  for (const [ls, m] of [[lowL, mB], [topL, mH]]) {
    for (const sg of [1, -1]) loft(ls.map(l => side(l, sg)), m);
    loft([1, -1].map(sg => ls.map(l => side(l, sg)[0])), m);          // pawęż i stewa rufowa
  }
  loft([side(lowL[0], 1), side(lowL[0], -1)], mB);                    // dno
  const deck = topL[topL.length - 1];
  loft([side(deck, 1), side(deck, -1)], mD);

  // gruszka dziobowa
  if (s.bulb > 0) {
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mB);
  bulb.scale.set(B * 0.085, T * 0.27, s.bulb * L * 2); bulb.position.set(0, -T * 0.62, -(L / 2 - s.bulb * L * 2)); g.add(bulb);
  }

  // śruba i ster
  const dp = s.dp || s.dpRatio * T, bronze = mat(0xc79a4b), Xp = -L / 2 + 0.052 * L - dp * 0.12, yp = -T + dp * 0.54;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(dp * 0.08, dp * 0.1, dp * 0.3, 12), bronze);
  hub.rotation.x = Math.PI / 2; hub.position.set(0, yp, -Xp); g.add(hub);
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group(), bl = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), bronze);
    bl.scale.set(dp * 0.13, dp * 0.22, dp * 0.025); bl.position.y = dp * 0.28; bl.rotation.y = 0.5;
    arm.add(bl); arm.rotation.z = k * Math.PI / 2; arm.position.set(0, yp, -Xp); g.add(arm);
  }
  const rh = T * 0.72, rl = 0.026 * L;
  const rud = new THREE.Mesh(new THREE.BoxGeometry(B * 0.02, rh, rl), mB);
  rud.position.set(0, -T * 0.94 + rh / 2, -(Xp - dp * 0.2 - rl / 2)); g.add(rud);

  // reling wzdłuż krawędzi pokładu
  const rail = [], hR = s.railH || Math.min(1.6, fb * 0.22);
  for (const sg of [1, -1]) {
    const e = side(deck, sg);
    for (let i = 0; i < N; i++) for (const h of [hR * 0.5, hR]) rail.push(e[i][0] * 0.985, e[i][1] + h, e[i][2], e[i + 1][0] * 0.985, e[i + 1][1] + h, e[i + 1][2]);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3));
  g.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xd6d9d6, transparent: true, opacity: 0.55 })));

  // piana na wodnicy
  const wl = topL[0], foam = [[], []], off = L * 0.0035;
  for (const sg of [1, -1]) {
    const e = side(wl, sg); if (sg < 0) e.reverse();
    for (const [x, , z] of e) { foam[0].push([x, 0, z]); foam[1].push([x + sg * off, 0, z + (z < 0 ? -off : off) * (Math.abs(z) > L * 0.46 ? 1 : 0)]); }
  }
  for (const f of foam) f.push(f[0]);
  const fm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  loft(foam, fm);
  const ring = g.children[g.children.length - 1]; ring.name = 'piana'; ring.position.y = L * 0.0012; ring.renderOrder = 2; ring.castShadow = ring.receiveShadow = false;

  return { group: g, half: deck.half, deckY, level: section, halfAt: (q, X) => section(q).half(X) };
}

// Elementy pokładowe: y to spód bryły, X to położenie wzdłuż statku (naprzód dodatnie).
export function kit(g) {
  const put = (m, x, y, X) => { m.position.set(x, y, -X); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  return {
    box: (w, h, l, m, x, y, X) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m), x, y + h / 2, X),
    cyl: (r, h, m, x, y, X, r2 = r) => put(new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 16), m), x, y + h / 2, X),
    pipeL: (r, l, m, x, y, X) => { const p = put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8), m), x, y, X); p.rotation.x = Math.PI / 2; return p; },
    pipeT: (r, l, m, x, y, X) => { const p = put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8), m), x, y, X); p.rotation.z = Math.PI / 2; return p; },
  };
}
export const M = () => ({ white: mat(0xeeeee8), glass: mat(0x1c2c38), dark: mat(0x23272d), grey: mat(0x9aa19f), pipe: mat(0xb9b29c), yellow: mat(0xd9a326), orange: mat(0xe8641b), green: mat(0x4a6b58) });

// Nadbudówka: pokłady z rzędami okien, mostek ze skrzydłami, maszt radarowy.
// Zwraca punkt obserwacji: tuż przed oknami mostka, na wysokości oczu (x skrzydeł = wing).
export function house(k, m, { X, y, w, l, decks, dh, wing }) {
  for (let i = 0; i < decks; i++) {
    const wi = w * (i === 0 ? 1.12 : 1);
    k.box(wi, dh * 0.94, l, m.white, 0, y + i * dh, X);
    k.box(wi * 0.9, dh * 0.3, l * 1.012, m.glass, 0, y + (i + 0.42) * dh, X);
    k.box(wi * 1.006, dh * 0.3, l * 0.8, m.glass, 0, y + (i + 0.42) * dh, X);
    k.box(wi * 1.04, dh * 0.07, l * 1.06, m.grey, 0, y + (i + 0.94) * dh, X);
  }
  const top = y + decks * dh, bl = l * 0.62, bx = X + l * 0.2;
  k.box(wing, dh * 0.35, bl * 0.7, m.white, 0, top, bx + bl * 0.1);
  k.box(w * 0.94, dh, bl, m.white, 0, top, bx);
  k.box(w * 0.96, dh * 0.42, bl * 1.03, m.glass, 0, top + dh * 0.42, bx);
  k.box(w, dh * 0.12, bl * 1.1, m.white, 0, top + dh, bx);
  const mt = top + dh * 1.1;
  k.cyl(dh * 0.16, dh * 2.6, m.white, 0, mt, bx, dh * 0.09);
  k.box(dh * 2, dh * 0.14, dh * 0.25, m.white, 0, mt + dh * 1.5, bx + dh * 0.2);
  k.box(dh * 1.3, dh * 0.14, dh * 0.2, m.white, 0, mt + dh * 2.1, bx + dh * 0.2);
  for (const sg of [1, -1]) k.cyl(dh * 0.25, dh * 0.6, m.white, sg * w * 0.32, mt, bx - bl * 0.2, dh * 0.2);
  return { y: top + dh * 0.65, z: -(bx + bl * 0.55 + 0.8), wing: wing / 2 + 0.8 };
}

function crane(k, m, x, y, X, h, reach, dir) {
  k.cyl(h * 0.09, h, m.yellow, x, y, X);
  const j = k.box(h * 0.09, h * 0.09, reach, m.yellow, x, y + h, X + dir * reach / 2);
  return j;
}

function dressTanker(g, d, s, hull) {
  const { L, B, fb } = d, k = kit(g), m = M(), u = B / 58;               // u = skala wyposażenia
  const Xh = -L / 2 + 0.092 * L, hl = 0.05 * L, dh = 3.1 * u;
  const eye = house(k, m, { X: Xh, y: fb, w: B * 0.62, l: hl, decks: 5, dh, wing: B * 1.02 });
  // szyb maszynowy, komin, łódź ratunkowa na rufie
  const Xf = Xh - hl / 2 - 6.5 * u;
  k.box(B * 0.36, dh * 2.4, 12 * u, m.white, 0, fb, Xf);
  k.box(B * 0.17, dh * 3.8, 9 * u, mat(s.hull), 0, fb + dh * 2.4, Xf);
  k.box(B * 0.174, dh * 0.8, 9.2 * u, m.orange, 0, fb + dh * 4.4, Xf);
  for (const x of [-1.6, 0, 1.6]) k.cyl(0.6 * u, 2.2 * u, m.dark, x * u, fb + dh * 6.2, Xf);
  const lb = k.box(2.8 * u, 2.8 * u, 9 * u, m.orange, B * 0.25, fb + 5 * u, -L / 2 + 5 * u); lb.rotation.x = 0.5;
  // rurociągi ładunkowe, kładka i podpory
  const X0 = Xh + hl / 2 + 3 * u, X1 = L * 0.4, len = X1 - X0, Xm = (X0 + X1) / 2;
  for (const [x, r] of [[-5.6, 0.55], [-4, 0.55], [-2.4, 0.4], [2.4, 0.4], [4, 0.55], [5.6, 0.55]]) k.pipeL(r * u, len, m.pipe, x * u, fb + 1.7 * u, Xm);
  k.box(1.7 * u, 0.3 * u, len, m.grey, 0, fb + 3.2 * u, Xm);
  for (let i = 0; i <= 16; i++) k.box(13 * u, 0.5 * u, 0.7 * u, m.grey, 0, fb + 0.7 * u, X0 + len * i / 16);
  // kolektor na śródokręciu z dźwigami do węży
  for (let i = -2; i <= 2; i++) k.pipeT(0.55 * u, B * 0.8, m.pipe, 0, fb + 2.5 * u, i * 3 * u);
  for (const sg of [1, -1]) {
    k.box(2.4 * u, 1.2 * u, 18 * u, m.grey, sg * B * 0.4, fb, 0);
    crane(k, m, sg * 11 * u, fb, 0, 15 * u, 20 * u, sg);
  }
  // zbiorniki: poprzeczne usztywnienia pokładu, włazy, zawory oddechowe
  const tank = mat(new THREE.Color(s.deck).multiplyScalar(0.72));
  for (let i = 0; i <= 10; i++) {
    const X = X0 + len * i / 10;
    k.box(Math.min(B * 0.93, hull.half(X) * 1.86), 0.7 * u, 0.9 * u, tank, 0, fb, X);
  }
  for (let i = 0; i < 5; i++) for (const x of [-0.33, 0.33]) {
    const X = X0 + len * (i + 0.5) / 5;
    k.cyl(1.5 * u, 1.3 * u, m.green, x * B, fb, X); k.cyl(0.35 * u, 4 * u, m.white, x * B * 0.72, fb, X + 6 * u);
  }
  // lądowisko śmigłowca
  const hx = -B * 0.27, hX = L * 0.2;
  k.cyl(11 * u, 0.5 * u, m.green, hx, fb + 0.6 * u, hX); k.cyl(8 * u, 0.55 * u, m.yellow, hx, fb + 0.62 * u, hX); k.cyl(7.2 * u, 0.6 * u, m.green, hx, fb + 0.64 * u, hX);
  k.box(0.9 * u, 0.7 * u, 6 * u, m.white, hx - 2 * u, fb + 0.64 * u, hX); k.box(0.9 * u, 0.7 * u, 6 * u, m.white, hx + 2 * u, fb + 0.64 * u, hX); k.box(4 * u, 0.7 * u, 0.9 * u, m.white, hx, fb + 0.64 * u, hX);
  return { eye, mast: bowGear(k, m, d, hull, u) };
}

// Dziób: maszt, windy kotwiczne; rufa: windy cumownicze. Zwraca miejsce światła masztowego.
export function bowGear(k, m, d, hull, u) {
  const { L, B, fb } = d, X = L * 0.445, y = hull.deckY(X);
  k.cyl(0.7 * u, 15 * u, m.white, 0, y, L * 0.43, 0.35 * u); k.box(5 * u, 0.4 * u, 0.6 * u, m.white, 0, y + 11 * u, L * 0.43);
  for (const sg of [1, -1]) {
    k.box(4 * u, 2.4 * u, 3 * u, m.green, sg * hull.half(X) * 0.42, y, X); k.pipeT(1.4 * u, 5 * u, m.dark, sg * hull.half(X) * 0.42, y + 1.8 * u, X + 3 * u);
    k.pipeT(1.1 * u, 4 * u, m.dark, sg * B * 0.2, fb + 1.4 * u, -L * 0.485);
  }
  return { y: y + 15.5 * u, z: -L * 0.43 };
}

// Kontenery: instancje jednego pudła z teksturą blachy falistej, kolory losowe, ale zawsze te same.
const BOX_COLORS = [0xa8402f, 0x2a5f96, 0x3b7d53, 0xc98a2b, 0x7d8489, 0x8a3040, 0xd8d5cb, 0x27435c, 0xb85c2a, 0x3f8f98];
function boxTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 128; i += 8) { x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(i, 0, 3, 64); }
  x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 5; x.strokeRect(0, 0, 128, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function dressContainer(g, d, s, hull) {
  const { L, B, fb } = d, k = kit(g), m = M(), u = Math.max(0.6, B / 32.2);
  const cw = 2.44, ch = 2.6, cl = 12.2, rows = Math.floor((B - 0.3) / (cw + 0.04)), pitch = cl + 2.2, base = fb + 1.8 * u;
  const tiers = Math.max(3, Math.round(B / 6.2)), Xh = -L / 2 + s.house * L, hl = Math.max(9, 0.052 * L);
  const decks = tiers + 2, dh = (tiers * ch + 1.8 * u + 1.5) / decks * 1.08;
  const eye = house(k, m, { X: Xh, y: fb, w: B * 0.84, l: hl, decks, dh, wing: B * 1.01 });
  // komin za nadbudówką
  const Xf = Xh - hl / 2 - 4.2 * u, fh = decks * dh * 0.98;
  k.box(B * 0.42, fh * 0.72, 7.4 * u, m.white, 0, fb, Xf); k.box(B * 0.24, fh * 0.42, 6.4 * u, mat(s.hull), 0, fb + fh * 0.72, Xf);
  k.box(B * 0.245, fh * 0.1, 6.5 * u, m.white, 0, fb + fh * 0.9, Xf);
  for (const x of [-1, 1]) k.cyl(0.55 * u, 1.8 * u, m.dark, x * 1.4 * u, fb + fh * 1.14, Xf);
  for (const sg of [1, -1]) k.box(2.6 * u, 2.6 * u, 7.5 * u, m.orange, sg * B * 0.45, fb + dh * 2.1, Xh);

  // rzędy kontenerów (bay) przed i za nadbudówką
  const bays = [], fwdEnd = L * 0.4, aftEnd = -L / 2 + 3;
  for (let X = Xh + hl / 2 + 1.6 + cl / 2; X + cl / 2 < fwdEnd; X += pitch) bays.push(X);
  for (let X = Xf - 3.7 * u - 1.4 - cl / 2; X - cl / 2 > aftEnd; X -= pitch) bays.push(X);
  const list = [], front = Math.max(...bays);
  bays.forEach((X, b) => {
    const usable = Math.min(hull.half(X + cl / 2), hull.half(X - cl / 2)) * 2;
    const n = Math.min(rows, Math.floor((usable + 0.8) / (cw + 0.04)));
    if (n < 3) return;
    k.box(Math.min(B * 0.96, n * 2.48), 1.7 * u, cl + 0.6, m.grey, 0, fb, X);                       // zrębnice i pokrywy luków
    if (X > Xh || b % 2) k.box(Math.min(B * 0.98, n * 2.48 + 0.4), ch * 2.1, 0.7, m.dark, 0, fb, X - cl / 2 - 1.1);  // pomost mocowania
    const max = tiers - (front - X < pitch * 0.5 ? 2 : front - X < pitch * 1.5 ? 1 : 0);
    for (let r = 0; r < n; r++) {
      const rnd = hash(b, r), h = Math.max(1, max - (rnd < 0.16 ? 1 : 0) - (rnd < 0.04 ? 1 : 0));
      for (let t = 0; t < h; t++) list.push([(r - (n - 1) / 2) * (cw + 0.04), base + (t + 0.5) * ch, -X, hash(b * 31 + r, t + 7)]);
    }
  });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(cw, ch * 0.98, cl), new THREE.MeshLambertMaterial({ map: boxTexture() }), list.length);
  const q = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach(([x, y, z, r], i) => { im.setMatrixAt(i, q.makeTranslation(x, y, z)); im.setColorAt(i, c.setHex(BOX_COLORS[Math.floor(r * BOX_COLORS.length)])); });
  im.castShadow = im.receiveShadow = true; g.add(im);
  // falochron na dziobie
  const Xb = L * 0.415; k.box(hull.half(Xb) * 1.7, 3.4 * u, 0.6, mat(s.hull), 0, hull.deckY(Xb), Xb);
  return { eye, mast: bowGear(k, m, d, hull, u * 0.8) };
}
export const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// Model statku z danych /api/ship. userData: wymiary, punkt obserwacji z mostka (eye), światło masztowe (mast).
export function buildShipModel(ship) {
  const s = modelSpec(ship), T = ship.draught, L = ship.loa || ship.lpp * 1.04;
  const d = { L, B: ship.b, T, fb: (s.depth || s.depthRatio * T) - T };
  const hull = buildHull(d, s), g = new THREE.Group();
  g.add(hull.group);
  const pts = ({ container: dressContainer, chem: dressChem }[s.type] || dressTanker)(g, d, s, hull, { kit, mat, M });
  g.userData = { ...d, type: s.type, ...pts, hull };
  return g;
}

// Scala elementy bez tekstur w najwyżej dwie siatki z kolorem w wierzchołkach. Obraz jest ten sam, a statek rysuje się
// w kilku wywołaniach zamiast kilkuset, co jest potrzebne przy cieniach i odbiciach (scena rysowana kilka razy na klatkę).
export function mergeModel(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), M4 = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3();
  const bins = new Map(), used = [];
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.material.isMeshLambertMaterial || o.material.map || o.material.transparent) return;
    const b = bins.get(o.material.side) || bins.set(o.material.side, { p: [], n: [], c: [], i: [] }).get(o.material.side);
    const { position: P, normal: Nn } = o.geometry.attributes, base = b.p.length / 3, c = o.material.color, ix = o.geometry.index;
    M4.multiplyMatrices(inv, o.matrixWorld); N3.getNormalMatrix(M4);
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k).applyMatrix4(M4); b.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(Nn, k).applyMatrix3(N3).normalize(); b.n.push(v.x, v.y, v.z); b.c.push(c.r, c.g, c.b);
    }
    for (let k = 0, e = ix ? ix.count : P.count; k < e; k++) b.i.push(base + (ix ? ix.getX(k) : k));
    used.push(o);
  });
  for (const o of used) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
  for (const [side, b] of bins) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); geo.setIndex(b.i);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side })); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  return g;
}

export function disposeModel(g) {
  g.traverse(o => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
}
