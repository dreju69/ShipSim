// Deszcz w widoku 3D: smugi kropel wokół kamery i krople na szybie mostka (widok „Naprzód”).
// Krople na szybie załamują gotowy obraz sceny, więc widać w nich morze i światła.

import * as THREE from '../lib/three.module.min.js';
import { rng, D2R } from './geo.js';

const N = 9000, BOX = [70, 40, 70];                      // liczba smug i bok pudełka wokół kamery [m]

export class Rain {
  constructor(scene) {
    this.amount = 0; this.vel = new THREE.Vector3(0, -8, 0); this.last = 0; this.shift = new THREE.Vector3();
    const R = rng(77), pos = new Float32Array(N * 12), cor = new Float32Array(N * 8), idx = new Uint32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const p = [R(), R(), R()];
      for (let j = 0; j < 4; j++) { pos.set(p, (i * 4 + j) * 3); cor.set([j & 1 ? 1 : -1, j >> 1], (i * 4 + j) * 2); }
      idx.set([0, 1, 2, 2, 1, 3].map(k => i * 4 + k), i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.BufferAttribute(cor, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { box: { value: new THREE.Vector3(...BOX) }, shift: { value: this.shift }, vel: { value: this.vel }, col: { value: new THREE.Color(0xffffff) }, op: { value: 0.3 } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec2 corner; uniform vec3 box, shift, vel; varying float vA; varying vec2 vC;
void main(){
  vec3 p = mod(position * box + shift, box) - 0.5 * box, d = normalize(vel);         // względem kamery
  float r = length(p); vec3 side = normalize(cross(d, p) + vec3(1e-5, 0.0, 0.0));
  p += d * (corner.y - 0.5) * length(vel) * 0.075 + side * corner.x * max(0.004, r * 0.0008);
  vA = smoothstep(2.0, 5.0, r) * (1.0 - smoothstep(16.0, 34.0, r)); vC = corner;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + cameraPosition, 1.0);
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 col; uniform float op; varying float vA; varying vec2 vC;
void main(){
#include <logdepthbuf_fragment>
  gl_FragColor = vec4(col, op * vA * (1.0 - vC.x * vC.x) * sin(3.1416 * vC.y));
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
    this.mesh.userData.onWater = true;                   // pomijany w odbiciu
    scene.add(this.mesh);

    this.tex = null; this.glassScene = new THREE.Scene(); this.glassCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.glassMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { img: { value: null }, asp: { value: 1 }, t: { value: 0 }, amt: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D img; uniform float asp, t, amt; varying vec2 vU;
vec4 hash(vec2 p){ vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
// kropla: xy = kierunek załamania, z = krycie. Kropla działa jak mała soczewka: obraz w niej jest odwrócony.
vec3 lens(vec2 d, float r){ float q = length(d) / r; return q >= 1.0 ? vec3(0.0) : vec3(d / r * (0.35 + 0.65 * q), smoothstep(1.0, 0.82, q)); }
vec3 still(vec2 u, float n, float seed, float share){                                // krople, które osiadają i znikają
  vec2 g = floor(u * n), f = fract(u * n); vec4 h = hash(g + seed);
  if (h.w > share) return vec3(0.0);
  float life = t * (0.05 + 0.07 * h.z) + h.x * 9.0; vec4 k = hash(g + seed + floor(life) * 7.3); life = fract(life);
  float r = mix(0.07, 0.3, k.z * k.z) * smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.8, 1.0, life));
  return r < 0.01 ? vec3(0.0) : lens((f - 0.5 - (k.xy - 0.5) * 0.36) * vec2(1.0, 0.88), r);
}
vec3 runner(vec2 u, float n, float seed, float share){                               // krople spływające zrywami, z mokrym śladem
  float i = floor(u.x * n); vec4 h = hash(vec2(i, seed)); if (h.w > share) return vec3(0.0);
  float a = t * (0.10 + 0.12 * h.y) + h.x * 5.0, y = 1.15 - 1.4 * fract(a + 0.055 * sin(a * 23.0));
  float cx = (i + 0.3 + 0.4 * h.z + 0.07 * sin(u.y * 17.0 + h.x * 40.0) + 0.04 * sin(u.y * 41.0)) / n, r = (0.09 + 0.09 * h.z) / n;
  vec3 o = lens((u - vec2(cx, y)) * vec2(1.0, 0.72), r);
  float up = u.y - y; if (o.z > 0.0 || up < 0.0 || up > 0.5) return o;
  float gy = floor(u.y * n * 5.0); vec4 k = hash(vec2(gy, i + seed));                // ślad: drobne krople, które zostają po przejściu
  return lens(vec2(u.x - cx - (k.x - 0.5) * r, (fract(u.y * n * 5.0) - 0.5) / (n * 5.0)), r * 0.42 * k.y * (1.0 - up / 0.5));
}
void main(){
  vec2 u = vec2(vU.x * asp, vU.y);
  vec3 d = still(u, 13.0, 1.0, amt * 0.75), e = still(u + 0.37, 30.0, 2.0, amt * 0.8); if (d.z < 0.01) d = e;
  e = runner(u, 9.0, 3.0, amt * 0.8); if (e.z > 0.01) d = e;
  e = runner(u + 0.05, 15.0, 4.0, amt * amt * 0.8); if (e.z > 0.01) d = e;
  vec3 c = texture2D(img, vU).rgb;
  if (d.z > 0.0) {
    vec2 q = clamp(vU - d.xy * vec2(0.09 / asp, 0.13), 0.002, 0.998);
    vec3 w = texture2D(img, q).rgb * (1.02 - 0.34 * dot(d.xy, d.xy)) + 0.10 * smoothstep(0.35, 0.9, dot(d.xy, vec2(-0.5, 0.8))) * texture2D(img, vec2(0.5, 0.9)).rgb;
    c = mix(c, w, d.z);
  }
  gl_FragColor = vec4(c, 1.0);
}`,
    });
    this.glassScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.glassMat));
  }

  set(a) { this.amount = a; this.mesh.visible = a > 0; this.mesh.geometry.setDrawRange(0, Math.round(N * Math.min(1, a / 0.8) ** 1.3) * 6); this.glassMat.uniforms.amt.value = Math.min(1, a * 1.2); }
  // kierunek, skąd wieje, i prędkość [w]
  wind(from, kn) { const v = Math.min(18, kn * 0.514 * 0.8), a = (from + 180) * D2R; this.vel.set(Math.sin(a) * v, -8.5, -Math.cos(a) * v); }
  light(fog, tod) { this.mat.uniforms.col.value.copy(fog).lerp(new THREE.Color(0xffffff), { day: 0.45, dusk: 0.25, night: 0.06 }[tod]); this.mat.uniforms.op.value = this.amount > 0.6 ? 0.5 : 0.36; }

  update(time, cam) {
    if (!this.amount) return;
    const dt = Math.min(0.2, time - this.last), m = (x, b) => ((x % b) + b) % b, c = cam.position, o = this.old || c; this.last = time;
    ['x', 'y', 'z'].forEach((k, i) => { this.shift[k] = m(this.shift[k] + this.vel[k] * dt - (c[k] - o[k]), BOX[i]); });   // smugi stoją w świecie, a nie przy kamerze
    this.old = c.clone();
  }

  glass(R, time) {
    if (!this.amount) return;
    const s = R.getDrawingBufferSize(new THREE.Vector2()), u = this.glassMat.uniforms;
    if (!this.tex || this.tex.image.width !== s.x || this.tex.image.height !== s.y) { this.tex?.dispose(); this.tex = new THREE.FramebufferTexture(s.x, s.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; }
    R.copyFramebufferToTexture(this.tex);
    u.img.value = this.tex; u.asp.value = s.x / s.y; u.t.value = time % 3600;
    const ac = R.autoClear; R.autoClear = false; R.render(this.glassScene, this.glassCam); R.autoClear = ac;
  }
}
