// Falowanie widoczne w 3D: suma dziesięciu fal o wysokości i okresie zależnych od stanu morza, biegnących z wiatrem.
// Ten sam zestaw fal liczy karta graficzna (kształt wody, WAVES_GLSL) i ten moduł (kołysanie statków i pław),
// więc statek wchodzi na falę, którą widać. To tylko obraz: fizyka ruchu statku falowania nie zna.

import * as THREE from '../lib/three.module.min.js';
import { rng, D2R } from './geo.js';

export const NW = 10;
// Stan morza 0–6 (skala Douglasa): wysokość znacząca fali [m] i okres szczytowy [s]; fala krótka, bałtycka.
const HS = [0, 0.07, 0.35, 0.9, 1.9, 3.2, 5.0], TP = [2, 2.2, 3.2, 4.5, 6, 7.5, 9];

export const WAVES_GLSL = `
uniform vec4 wv[${NW}]; uniform float wph[${NW}];                    // kierunek x, z, liczba falowa, amplituda; faza w miejscu kamery
uniform vec4 calmP; uniform vec4 calmD;                              // własny statek: środek (względem kamery), kierunek; połówki długości i szerokości, nurzanie
// p = położenie względem kamery [m]; przy kadłubie woda idzie za statkiem, żeby fala nie przechodziła przez pokład
vec3 waveShift(vec2 p){
  vec3 o = vec3(0.0); float dist = length(p);
  for (int i = 0; i < ${NW}; i++) {
    float k = wv[i].z, a = wv[i].w * (1.0 - smoothstep(19.0, 44.0, dist * k)), f = k * dot(wv[i].xy, p) + wph[i];
    o.y += a * cos(f); o.xz -= wv[i].xy * a * 0.8 * sin(f);
  }
  o.y = max(o.y, -3.4);                                             // głębiej widać by było dno sceny
  vec2 d = p - calmP.xy, q = vec2(dot(d, calmP.zw), dot(d, vec2(-calmP.w, calmP.z)));
  float in_ = 1.0 - smoothstep(0.95, 1.7, length(q / calmD.xy));
  return vec3(o.x * (1.0 - in_), mix(o.y, calmD.z + (o.y - calmD.z) * 0.35, in_), o.z * (1.0 - in_));
}`;

export class WaveField {
  constructor() {
    this.sea = 2; this.wind = 240; this.t = 0; this.w = [];
    this.u = {
      wv: { value: Array.from({ length: NW }, () => new THREE.Vector4(1, 0, 0.1, 0)) }, wph: { value: new Array(NW).fill(0) },
      calmP: { value: new THREE.Vector4(1e6, 0, 1, 0) }, calmD: { value: new THREE.Vector4(1, 1, 0, 0) },
    };
    this.#build();
  }
  set(sea, windFrom) { this.sea = sea; this.wind = windFrom; this.#build(); }
  get hs() { return HS[this.sea]; }

  #build() {
    const R = rng(2027), wp = 2 * Math.PI / TP[this.sea], to = (this.wind + 180) * D2R, w = [];
    let e = 0;
    for (let i = 0; i < NW; i++) {
      const f = 0.72 + 1.25 * (i + 0.2 + 0.6 * R()) / NW, om = wp * f, a = Math.sqrt(f ** -5 * Math.exp(-1.25 * f ** -4));
      const dir = to + (R() - 0.5) * 2 * (20 + 35 * Math.abs(f - 1)) * D2R;
      w.push({ om, k: om * om / 9.81, a, dx: Math.sin(dir), dz: -Math.cos(dir), p0: R() * 6.2832 }); e += a * a / 2;
    }
    const s = HS[this.sea] / 4 / Math.sqrt(e);
    this.w = w; w.forEach((c, i) => { c.a *= s; this.u.wv.value[i].set(c.dx, c.dz, c.k, c.a); });
  }

  // świat: x = wschód, z = południe
  #phase(c, x, z) { return c.k * (c.dx * x + c.dz * z) - c.om * this.t + c.p0; }
  update(t, camX, camZ) { this.t = t; this.w.forEach((c, i) => { this.u.wph.value[i] = this.#phase(c, camX, camZ) % (2 * Math.PI); }); }

  // wysokość wody i jej nachylenie w punkcie (pławy)
  at(x, z) {
    let y = 0, sx = 0, sz = 0;
    for (const c of this.w) { const f = this.#phase(c, x, z), s = -c.a * c.k * Math.sin(f); y += c.a * Math.cos(f); sx += s * c.dx; sz += s * c.dz; }
    return [y, sx, sz];
  }

  // Kołysanie statku na fali: nurzanie [m], przegłębienie (+ dziób w górę) i przechył (+ prawa burta w górę) [rad].
  // Kadłub uśrednia fale krótsze od siebie, a przechył rośnie, gdy okres spotkania zbliża się do okresu własnego.
  // m = pamięć statku; v = prędkość [m/s]; dt [s] czasu rzeczywistego
  ship(m, x, z, hdg, L, B, v, dt) {
    const fx = Math.sin(hdg), fz = -Math.cos(hdg), T = B / 3.2, wn = 2 * Math.PI / (3.2 * Math.sqrt(B));
    const sinc = u => Math.abs(u) < 1e-3 ? 1 : Math.sin(u) / u, lin = u => Math.abs(u) < 0.05 ? 1 : 3 * (Math.sin(u) - u * Math.cos(u)) / u ** 3;
    m.ph ||= this.w.map(c => this.#phase(c, x, z));
    let heave = 0, pitch = 0, roll = 0;
    this.w.forEach((c, i) => {
      const al = c.dx * fx + c.dz * fz, ac = -c.dx * fz + c.dz * fx, we = c.om - c.k * v * al;
      // Faza płynie z rzeczywistą prędkością statku także przy przyspieszonym czasie (inaczej statek by drgał) i dogania falę widoczną pod nim.
      m.ph[i] -= we * dt;
      let d = (this.#phase(c, x, z) - m.ph[i]) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
      m.ph[i] += d * Math.min(1, dt * (Math.abs(d) < 0.5 ? 1.5 : 0.25));
      const f = m.ph[i], u = c.k * L * al / 2, w = c.k * B * ac / 2, deep = Math.exp(-c.k * T), r = we / wn;
      heave += c.a * sinc(u) * sinc(w) * deep * Math.cos(f);
      pitch -= c.a * c.k * al * lin(u) * deep * Math.sin(f);
      roll -= c.a * c.k * ac * sinc(u * 0.6) * deep * Math.sin(f) * Math.min(3.5, 1 / Math.hypot(1 - r * r, 0.24 * r));
    });
    // długie, wolne kołysanie dużych statków: fale z tego zestawu są dla nich za krótkie, a ruch ma być widoczny
    const q = this.sea * this.sea * Math.min(1, L / 250), sw = (k, p) => 0.65 * Math.sin(wn * k * this.t + p) + 0.35 * Math.sin(wn * k * 0.83 * this.t + 2 * p);
    heave += 0.015 * q * sw(1.3, 1); pitch += 0.0003 * q * sw(1.6, 2.2); roll += 0.0007 * q * sw(1, 0.4);
    // rzeczywisty przechył dużego statku byłby na ekranie prawie niewidoczny, więc obraz jest wzmocniony, a duże wychylenia ograniczone
    const lim = (a, max) => max * Math.tanh(a / max);
    return { heave, pitch: lim(pitch * 1.5, 0.14), roll: lim(roll * ROLL_GAIN, 0.42) };
  }
}
const ROLL_GAIN = 2;
