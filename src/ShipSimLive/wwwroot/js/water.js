// Morze w widoku 3D (tylko obraz, bez wpływu na fizykę): drobne fale z tekstury policzonej z losowego widma,
// odbicia statków, pław i brzegu w wodzie, odblask słońca, cień na wodzie, grzywacze, piana przy burtach i kilwater.
// Kolory są liczone liniowo i zamieniane na sRGB na końcu shadera, tak jak w materiałach Three.js.

import * as THREE from '../lib/three.module.min.js';
import { rng, D2R } from './geo.js';
import { WaveField, WAVES_GLSL, NW } from './waves.js';

// Niebo: ta sama funkcja maluje kopułę i odbicie nieba w wodzie, więc horyzont się zgadza.
export const SKY_GLSL = `uniform vec3 zen, hor, sunCol, sunDir;
  vec3 skyCol(vec3 d){
    float s = max(dot(d, sunDir), 0.0);
    return mix(hor, zen, pow(max(d.y, 0.0), 0.5)) + sunCol * (pow(s, 10.0) * 0.14 + pow(s, 160.0) * 0.3);
  }`;

const N = 256, RANGE = 3.6;                              // bok tekstury fal; zakres nachyleń i wysokości w odchyleniach standardowych
// Kafel fal: RG = nachylenie, B = kwadrat nachylenia (z niego wariancja po uśrednieniu w mipmapach), A = wysokość.
// Dzięki wariancji dalekie fale zmieniają się w szorstkość, a nie w mieniące się prążki.
function waveTexture() {
  const R = rng(20261230), sx = new Float32Array(N * N), sy = new Float32Array(N * N), hh = new Float32Array(N * N);
  for (let w = 0; w < 170; w++) {
    const k = 2.2 * Math.pow(20, R()), a = (R() + R() + R() - 1.5) * 1.5;    // kierunki skupione wokół osi x (z wiatrem)
    const kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a));
    if (!kx && !ky) continue;
    const K = Math.hypot(kx, ky), am = 1 / K ** 1.15, ph = R() * 6.2832, q = 2 * Math.PI / N;
    const cx = new Float32Array(N), sX = new Float32Array(N), cy = new Float32Array(N), sY = new Float32Array(N);
    for (let i = 0; i < N; i++) { cx[i] = Math.cos(q * kx * i + ph); sX[i] = Math.sin(q * kx * i + ph); cy[i] = Math.cos(q * ky * i); sY[i] = Math.sin(q * ky * i); }
    for (let j = 0, p = 0; j < N; j++) for (let i = 0; i < N; i++, p++) {
      const s = sX[i] * cy[j] + cx[i] * sY[j], c = cx[i] * cy[j] - sX[i] * sY[j];
      hh[p] += am * s / K; sx[p] += am * c * kx / K; sy[p] += am * c * ky / K;
    }
  }
  let v = 0, vh = 0; for (let p = 0; p < N * N; p++) { v += sx[p] ** 2 + sy[p] ** 2; vh += hh[p] ** 2; }
  const ns = 1 / Math.sqrt(v / (N * N) / 2), nh = 1 / Math.sqrt(vh / (N * N)), d = new Uint8Array(N * N * 4);
  const enc = x => Math.max(0, Math.min(255, Math.round((x / RANGE * 0.5 + 0.5) * 255)));
  for (let p = 0; p < N * N; p++) {
    const a = sx[p] * ns, b = sy[p] * ns;
    d[p * 4] = enc(a); d[p * 4 + 1] = enc(b); d[p * 4 + 2] = Math.min(255, (a * a + b * b) / (2 * RANGE * RANGE) * 255); d[p * 4 + 3] = enc(hh[p] * nh);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// Warstwy fal: bok kafla [m], odchylenie kierunku od wiatru [°], prędkość przesuwu [m/s], udział w nachyleniu.
const LAYERS = [[410, 12, 7.5, 0.42], [127, -24, 4.6, 0.55], [37, 31, 2.4, 0.55], [9.7, -9, 1.2, 0.46]];
// Średniokwadratowe nachylenie fal i pokrycie grzywaczami dla stanu morza 0–6 (przybliżenie z zależności od wiatru).
const SLOPE = [0.012, 0.045, 0.078, 0.108, 0.135, 0.16, 0.185];
const CAPS = [9, 9, 9, 2.3, 1.8, 1.45, 1.2];           // próg wysokości fali (w odchyleniach), od którego jest piana

export class Water {
  constructor(scene) {
    this.tex = waveTexture(); this.wind = 240; this.scene = scene;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cam = new THREE.PerspectiveCamera(); this.reflect = true;
    this.field = new WaveField();
    // pierścienie coraz szersze ku horyzontowi: odstęp punktów rośnie z odległością (ok. 3%), więc fala przy statku ma gładki kształt
    const g = new THREE.RingGeometry(0.01, 1, 384, 300), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), f = 4 * (Math.exp(9.62 * r) - 1) / r; p.setXYZ(i, x * f, 0, -y * f); }
    g.computeBoundingSphere();
    const v = () => new THREE.Vector4();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.field.u, big: { value: 0 }, waves: { value: this.tex }, off: { value: [v(), v(), v(), v()] }, rot: { value: [v(), v(), v(), v()] }, slope: { value: 0.08 }, caps: { value: 9 },
        zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
        deep: { value: new THREE.Color() }, glint: { value: 1 }, day: { value: 1 },
        fogCol: { value: new THREE.Color() }, fogNear: { value: 1000 }, fogFar: { value: 15000 },
        refl: { value: this.rt.texture }, reflM: { value: new THREE.Matrix4() }, reflOn: { value: 1 },
        shMap: { value: null }, shM: { value: new THREE.Matrix4() }, shOn: { value: 0 },
      },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vL; varying vec3 vW;
${WAVES_GLSL}
void main(){ vL = position; vec4 w = modelMatrix * vec4(position + waveShift(position.xz), 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <packing>
#include <logdepthbuf_pars_fragment>
${SKY_GLSL}
uniform sampler2D waves, refl, shMap; uniform vec4 off[4], rot[4];                  // rot: cos, sin, 1/bok, udział
uniform vec4 wv[${NW}]; uniform float wph[${NW}], big;                             // duże fale (waves.js); big = odwrotność odchylenia wysokości
uniform float slope, caps, glint, day, fogNear, fogFar, reflOn, shOn; uniform vec3 deep, fogCol; uniform mat4 reflM, shM;
varying vec3 vL, vW;
void layer(vec4 o, vec4 r, inout vec2 s, inout float va, inout float h, float wh){
  vec2 p = vec2(dot(vL.xz, r.xy), dot(vL.xz, vec2(-r.y, r.x)));
  vec4 q = texture2D(waves, p * r.z + o.xy), q2 = texture2D(waves, p.yx * vec2(-0.83, 0.83) * r.z + o.zw);   // dwa kafle w różnych kierunkach
  vec2 a = (q.rg * 2.0 - 1.0) * ${RANGE.toFixed(1)}, b = (q2.rg * 2.0 - 1.0) * ${RANGE.toFixed(1)}; float w = r.w * slope;
  va += w * w * (0.72 * max(0.0, q.b * ${(2 * RANGE * RANGE).toFixed(2)} - dot(a, a)) + 0.28 * max(0.0, q2.b * ${(2 * RANGE * RANGE).toFixed(2)} - dot(b, b)));
  vec2 t = 0.85 * a + 0.53 * vec2(b.y, -b.x);
  s += w * vec2(t.x * r.x - t.y * r.y, t.x * r.y + t.y * r.x);
  h += wh * (0.85 * (q.a * 2.0 - 1.0) + 0.53 * (q2.a * 2.0 - 1.0)) * ${RANGE.toFixed(1)};
}
float lit(){                                                                       // cień statku na wodzie
  if (shOn < 0.5) return 1.0;
  vec4 c = shM * vec4(vW, 1.0); c.xyz /= c.w;
  if (any(lessThan(c.xyz, vec3(0.0))) || any(greaterThan(c.xyz, vec3(1.0)))) return 1.0;
  float s = 0.0, e = 1.0 / 1500.0;
  for (int i = 0; i < 4; i++) s += step(c.z - 0.001, unpackRGBAToDepth(texture2D(shMap, c.xy + e * vec2(i < 2 ? -0.5 : 0.5, i == 0 || i == 2 ? -0.5 : 0.5))));
  return s * 0.25;
}
void main(){
#include <logdepthbuf_fragment>
  vec2 s = vec2(0.0); float va = 0.0, h = 0.0, dist = length(cameraPosition - vW);
  layer(off[0], rot[0], s, va, h, 0.4); layer(off[1], rot[1], s, va, h, 0.55); layer(off[2], rot[2], s, va, h, 0.73);
  float fine = 0.0; layer(off[3], rot[3], s, va, fine, 1.0);
  // nachylenie dużych fal liczone w każdym punkcie obrazu; te zbyt drobne w oddali przechodzą w szorstkość
  float eta = 0.0; vec2 px = fwidth(vL.xz); float foot = max(px.x, px.y);
  for (int i = 0; i < ${NW}; i++) {
    float k = wv[i].z, a = wv[i].w, w = 1.0 - smoothstep(0.5, 1.6, foot * k), f = k * dot(wv[i].xy, vL.xz) + wph[i], ak = a * k;
    s -= wv[i].xy * ak * w * sin(f) / (1.0 - 0.6 * ak * cos(f)); eta += a * w * cos(f); va += 0.5 * ak * ak * (1.0 - w * w);
  }
  h = big > 0.0 ? 0.75 * h + 0.75 * eta * big : h;                                  // grzywacze na grzbietach
  float sig = sqrt(va * 0.5) + 0.003;
  vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), v = normalize(cameraPosition - vW);
  float c = max(dot(n, v), 0.02);
  float fr = 0.02 + 0.98 * pow(1.0 - c, 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5));
  vec3 r = reflect(-v, n); r.y = abs(r.y) + sig * 1.2; r = normalize(r);
  vec3 sk = skyCol(r);
  float sun = lit();
  if (reflOn > 0.5) {                                                              // odbicie statków i brzegu: promień odbity przecina scenę ok. D m dalej
    vec3 fl = normalize(vec3(-v.x, max(v.y, 0.001), -v.z));
    vec3 rr = mix(fl, normalize(vec3(r.x, max(r.y - sig * 1.2, 0.002), r.z)), 0.75);
    float D = clamp(dist * 0.35, 12.0, 260.0);
    vec4 q = reflM * vec4(vW + rr * D, 1.0); vec2 uv = q.xy / q.w;
    if (q.w > 0.0) { vec4 o = texture2D(refl, clamp(uv, 0.002, 0.998), min(4.5, sig * 34.0 + (big > 0.0 ? min(2.0, 3.2 / big) : 0.0))); sk = sk * (1.0 - clamp(o.a, 0.0, 1.0)) + o.rgb; }
  }
  float up = clamp(0.5 + 0.22 * h, 0.0, 1.4);
  vec3 col = mix(deep * (0.55 + 0.45 * sun) * (0.75 + 0.5 * up), sk, fr);
  // odblask słońca z rozkładu nachyleń (Cox i Munk)
  vec3 hv = normalize(sunDir + v); vec2 hs = -hv.xz / max(hv.y, 0.05) - s; float m = va * 0.5 + 0.00035;
  float sp = exp(-dot(hs, hs) / (2.0 * m)) / (6.2832 * m) * (0.02 + 0.98 * pow(1.0 - max(dot(hv, v), 0.0), 5.0)) / (4.0 * pow(hv.y, 4.0) * max(v.y, 0.08));
  col += sunCol * min(sp * glint * step(0.0, sunDir.y), 5.0) * sun;
  // grzywacze
  float lace = 0.6 * (texture2D(waves, vW.xz / 5.3 + off[3].xy * 0.2).a * 2.0 - 1.0) * ${RANGE.toFixed(1)} + 0.7 * fine;      // postrzępione brzegi zamiast gładkich plam
  float cap = smoothstep(caps, caps + 1.2, h + 0.35 * lace) * smoothstep(-0.9, 1.5, lace + 1.1 * (h - caps));
  col = mix(col, vec3(0.8, 0.85, 0.88) * day * (0.6 + 0.4 * sun), 0.85 * cap);
  col = mix(col, fogCol, smoothstep(fogNear, fogFar, dist));
  gl_FragColor = vec4(col, 1.0);
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.foamU = { ...this.field.u, amp: { value: 0 }, waves: { value: this.tex }, t: { value: 0 }, day: this.mat.uniforms.day, fogNear: this.mat.uniforms.fogNear, fogFar: this.mat.uniforms.fogFar };
    this.sea = 2; this.setSeaState(2); this.setWind(240);
    this.noRefl = [];                                    // obiekty pomijane w odbiciu (oprócz wody i piany)
  }
  setSeaState(s) { s = Math.max(0, Math.min(6, Math.round(s) || 0)); this.mat.uniforms.slope.value = SLOPE[s]; this.mat.uniforms.caps.value = CAPS[s]; this.sea = s; this.field.set(s, this.wind); this.mat.uniforms.big.value = s >= 2 ? 4 / this.field.hs : 0; this.foamU.amp.value = this.field.hs; }
  setWind(from) { this.wind = from; this.field.set(this.sea, from); }
  // Własny statek na wodzie: tam, gdzie kadłub, woda podąża za nurzaniem.
  setHull(cam, x, z, hdg, L, B, heave) { this.field.u.calmP.value.set(x - cam.position.x, z - cam.position.z, Math.sin(hdg), -Math.cos(hdg)); this.field.u.calmD.value.set(L / 2 + 4, B / 2 + 5, heave, 0); }

  // Położenie kafli względem kamery (dokładność nie zależy od odległości od początku układu).
  update(time, cam) {
    const u = this.mat.uniforms, to = (this.wind + 180) * D2R, X = cam.position.x, Z = cam.position.z, fr = x => x - Math.floor(x);
    this.mesh.position.set(X, 0, Z); this.field.update(time, X, Z);
    LAYERS.forEach(([size, da, sp, w], i) => {
      const a = to + da * D2R, c = Math.sin(a), s = -Math.cos(a), k = 1 / size;      // oś x kafla wzdłuż biegu fali; świat: x = wschód, z = południe
      const p = (X * c + Z * s) * k, q = (-X * s + Z * c) * k, m = time * sp * k;
      u.rot.value[i].set(c, s, k, w);
      u.off.value[i].set(fr(p - m), fr(q), fr(-0.83 * q - m * 0.8), fr(0.83 * p + m * 0.35));
    });
    this.foamU.t.value = time;
  }

  // Obraz sceny widzianej od spodu lustra wody; alfa = 0 tam, gdzie widać samo niebo.
  renderReflection(renderer, scene, cam, w, h) {
    const u = this.mat.uniforms; u.reflOn.value = this.reflect ? 1 : 0;
    if (!this.reflect) return;
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const vc = this.cam, e = cam.matrixWorld.elements;
    vc.fov = cam.fov; vc.aspect = cam.aspect; vc.near = cam.near; vc.far = 9000; vc.updateProjectionMatrix();
    vc.position.set(cam.position.x, -cam.position.y, cam.position.z);
    vc.up.set(e[4], -e[5], e[6]).negate();
    vc.lookAt(vc.position.x - e[8], vc.position.y + e[9], vc.position.z - e[10]);
    vc.updateMatrixWorld();
    u.reflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    const hide = [this.mesh, ...this.noRefl].filter(o => o && o.visible);
    scene.traverse(o => { if (o.userData.onWater && o.visible) hide.push(o); });
    for (const o of hide) o.visible = false;
    const fog = scene.fog, ca = renderer.getClearAlpha(), planes = renderer.clippingPlanes;
    renderer.clippingPlanes = CLIP; renderer.setClearAlpha(0); renderer.setRenderTarget(this.rt); renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(null); renderer.setClearAlpha(ca); renderer.clippingPlanes = planes; scene.fog = fog;
    for (const o of hide) o.visible = true;
  }

  // Cień z mapy cienia słońca (light = światło najbliższej kaskady).
  shadowFrom(light, on) {
    const u = this.mat.uniforms, map = light.shadow.map;
    u.shOn.value = on && map ? 1 : 0; if (map) { u.shMap.value = map.texture; u.shM.value = light.shadow.matrix; }
  }
}
const CLIP = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05)];

// ---------------------------------------------------------------- piana
const FOAM_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 foam; varying vec3 vF; varying vec3 vP; varying vec2 vN;
uniform vec2 org; uniform float amp, lift;
${WAVES_GLSL}
void main(){ vF = foam; vec4 w = modelMatrix * vec4(position, 1.0); w.xyz += waveShift(w.xz - cameraPosition.xz); vP = w.xyz; vN = w.xz - org; gl_Position = projectionMatrix * viewMatrix * w;
#include <logdepthbuf_vertex>
  vFragDepth = max(1.0, vFragDepth - lift * amp);                                    // siatka piany jest rzadsza niż wody, więc na fali leży nieco bliżej kamery
}`;
const foamMat = (U, lift, body) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { ...U, lift: { value: lift }, power: { value: 0 }, org: { value: new THREE.Vector2() } },
  vertexShader: FOAM_VS,
  fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D waves; uniform float t, day, power, fogNear, fogFar; varying vec3 vF, vP; varying vec2 vN;
float ns(vec2 p){ return (texture2D(waves, p).a * 2.0 - 1.0) * ${RANGE.toFixed(1)}; }
// kłębiasta piana: dwa obrócone szumy z zaburzonymi współrzędnymi, bez widocznej kratki
float froth(){ vec2 w = vec2(ns(vN / 36.0), ns(vN.yx / 36.0 + 0.4)), p = vN + 1.7 * w; return 0.5 * w.x + 0.5 * ns(p / 18.0) + 0.5 * ns(vec2(p.x + p.y, p.y - p.x) / 12.0); }
void main(){
#include <logdepthbuf_fragment>
  float a = 0.0, dist = length(cameraPosition - vP); vec3 col = vec3(0.82, 0.88, 0.9);
  ${body}
  a *= 1.0 - smoothstep(fogNear, fogFar, dist);
  gl_FragColor = vec4(col * day, clamp(a, 0.0, 0.95));
#include <colorspace_fragment>
}`,
});

// Szum piany jest przypięty do wody; początek przesuwa się o wielokrotność kafli, żeby zachować dokładność.
export const anchor = (m, n, e) => m.uniforms.org.value.set(Math.round(e / 3600) * 3600, -Math.round(n / 3600) * 3600);

// Piana wzdłuż burt i odkos dziobowy. half(X) = połowa szerokości wodnicy, X od xa (rufa) do xf (dziób).
export function hullFoam(U, { half, xa, xf, L, B }) {
  const pos = [], att = [], idx = [], n = 48;
  for (const sg of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const f = i / n, X = xf + (xa - xf) * f * f * (3 - 2 * f), s = (xf - X) / L, b = half(X);
      const w = B * (0.05 + 0.42 * Math.min(1, s * 2.6)) * (1 - 0.35 * s);           // odkos rozchodzi się ku rufie
      pos.push(sg * Math.max(0, b - 0.3), 0, -X, sg * (b + w), 0, -(X - w * 0.7)); att.push(0, s, sg, 1, s, sg);
      if (i < n) { const a = o + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('foam', new THREE.Float32BufferAttribute(att, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, foamMat(U, 0.15, `
    float n = froth();
    float hug = exp(-vF.x * 9.0) * (0.55 + 0.45 * exp(-vF.y * 7.0));                 // pas przy samej burcie
    float crest = exp(-pow((vF.x - 0.82) * 6.0, 2.0)) * exp(-vF.y * 5.5) * smoothstep(0.0, 0.03, vF.y);   // grzbiet odkosu
    a = power * (hug * smoothstep(-1.2, 0.8, n + 1.0 - vF.y) + 0.9 * crest * smoothstep(-0.3, 1.1, n) + 0.22 * exp(-vF.y * 4.0) * smoothstep(0.2, 1.5, n) * (1.0 - vF.x));`));
  m.userData.onWater = true; m.renderOrder = 2; return m;
}

// Kilwater: wstęga wzdłuż przebytej drogi rufy, więc na zakręcie jest zakrzywiony.
export class Wake {
  constructor(U, L, B) {
    this.L = L; this.B = B; this.n = 112; this.ds = L * 0.055; this.pts = [];
    const g = new THREE.BufferGeometry(), k = this.n * 5, idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(k * 3), 3)); g.setAttribute('foam', new THREE.BufferAttribute(new Float32Array(k * 3), 3));
    for (let i = 0; i + 1 < this.n; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 1, a + 5, a + 5, a + 1, a + 6); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, foamMat(U, 0.5, `
      float x = abs(vF.x), s = vF.y, n = froth();
      float core = (1.0 - smoothstep(0.25, 1.0, x)) * exp(-s * 1.5), edge = exp(-pow((x - 0.8) * 6.0, 2.0)) * exp(-s * 0.7);
      a = power * (0.85 * core * smoothstep(-1.3 + 1.6 * min(s, 1.4), 1.3, n) + 0.4 * edge * smoothstep(-0.2, 1.4, n) + 0.12 * (1.0 - x * x) * exp(-s * 0.45)) * smoothstep(6.1, 4.0, s);
      col = mix(col, vec3(0.35, 0.55, 0.58), smoothstep(0.3, 3.0, s) * 0.6);`));
    this.mesh.frustumCulled = false; this.mesh.userData.onWater = true; this.mesh.renderOrder = 1;
  }
  // n, e – środek statku; hdg [rad]; v – prędkość [m/s]
  update(n, e, hdg, v) {
    const sn = n - Math.cos(hdg) * this.L * 0.47, se = e - Math.sin(hdg) * this.L * 0.47, P = this.pts, last = P[0];
    const d = last ? Math.hypot(sn - last[0], se - last[1]) : 1e9;
    if (d > this.L * 3) {                                 // start albo przeskok: kilwater na wprost za rufą
      P.length = 0; for (let i = 0; i < this.n; i++) P.push([sn - Math.cos(hdg) * i * this.ds, se - Math.sin(hdg) * i * this.ds]);
    } else if (d >= this.ds) { P.unshift([sn, se]); if (P.length > this.n) P.pop(); }
    const pa = this.mesh.geometry.attributes.position, fa = this.mesh.geometry.attributes.foam;
    let s = 0, pn = sn, pe = se;
    for (let i = 0; i < this.n; i++) {
      const [qn, qe] = i ? P[Math.min(i, P.length) - 1] : [sn, se], [bn, be] = P[Math.min(i, P.length - 1)];
      s += Math.hypot(qn - pn, qe - pe); pn = qn; pe = qe;
      let tn = qn - bn, te = qe - be; const l = Math.hypot(tn, te); if (l < 0.01) { tn = Math.cos(hdg); te = Math.sin(hdg); } else { tn /= l; te /= l; }
      const sl = s / this.L, w = this.B * (0.42 + 0.5 * Math.sqrt(sl));
      for (let j = 0; j < 5; j++) {
        const k = i * 5 + j, sg = j / 2 - 1;
        pa.setXYZ(k, qe - e + sg * tn * w, 0, -(qn - n) + sg * te * w); fa.setXYZ(k, sg, sl, 0);
      }
    }
    pa.needsUpdate = fa.needsUpdate = true;
    this.mesh.position.set(e, 0.06, -n);
    this.mesh.material.uniforms.power.value = Math.min(1, Math.max(0, (v - 0.6) / 6));
    anchor(this.mesh.material, n, e);
  }
}
