// Widok 3D z mostka (Three.js): niebo, morze z falowaniem (tylko obraz), ląd z kafelków OSM
// (płaski, z drzewami i zabudową rozstawionymi według klas terenu), pławy z OpenStreetMap,
// własny statek z wymiarów z pliku statku, inne statki ze światłami nawigacyjnymi.
// Kołysanie statku zależy od wybranego stanu morza i nie wpływa na fizykę.

import { T as TC } from './theme.js';
import * as THREE from '../lib/three.module.min.js';
import { toLL, toNE, llToPx, pxToLL, D2R, R2D, hash2, wrap360, fx } from './geo.js';
import { classTile, maskNE, CLS, MASK_Z, onTile } from './tiles.js';
import { marks, onMarks } from './seamarks.js';
import { traffic } from './traffic.js';

const TOD = {
  day:   { zen: 0x3f7fc4, hor: 0xc9dcea, sun: 0xfff4e0, sunI: 2.2, hemi: 1.2, elev: 38, deep: [0.05, 0.16, 0.22], lights: 0.0, sunDisc: 1 },
  dusk:  { zen: 0x1d2a4a, hor: 0xe8a070, sun: 0xffb070, sunI: 0.9, hemi: 0.55, elev: 2, deep: [0.04, 0.07, 0.11], lights: 0.8, sunDisc: 1 },
  night: { zen: 0x02040a, hor: 0x0b1424, sun: 0x8090b0, sunI: 0.05, hemi: 0.06, elev: -20, deep: [0.008, 0.015, 0.025], lights: 1.0, sunDisc: 0 },
};

export class View3D {
  constructor(container, overlay) {
    this.box = container; this.tape = overlay;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.5, 70000);
    this.camera.rotation.order = 'YXZ';
    this.view = 'ahead'; this.yaw = 0; this.pitch = -3 * D2R; this.fov = 55; this.binoc = false;
    this.orbit = { yaw: 220 * D2R, pitch: 18 * D2R, dist: 900 };
    this.tod = 'day'; this.visKm = 15; this.seaState = 2;
    this.t0 = performance.now();
    this.#sky(); this.#water(); this.#lights();
    this.land = { near: null, far: null, cn: 1e9, ce: 1e9, dirty: true, lastBuild: 0 };
    this.buoys = new THREE.Group(); this.scene.add(this.buoys); this.buoyFor = new Map();
    this.others = new Map();
    this.glow = this.#glowTex();
    onTile(() => { this.land.dirty = true; });
    onMarks(() => this.#syncBuoys());
    this.#mouse();
    this.setTimeOfDay('day');
  }

  // ------------------------------------------------------------ otoczenie
  #sky() {
    const g = new THREE.SphereGeometry(60000, 32, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, disc: { value: 1 } },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; }`,
      fragmentShader: `uniform vec3 zen, hor, sunCol, sunDir; uniform float disc; varying vec3 vD;
        void main(){ float h = max(vD.y, 0.0); vec3 c = mix(hor, zen, pow(h, 0.55));
          if (vD.y < 0.0) c = hor;
          float s = max(dot(normalize(vD), sunDir), 0.0);
          c += sunCol * (pow(s, 900.0) * 3.0 * disc + pow(s, 12.0) * 0.25);
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(g, this.skyMat); this.sky.renderOrder = -1; this.scene.add(this.sky);
  }

  #water() {
    const g = new THREE.PlaneGeometry(120000, 120000, 1, 1); g.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        t: { value: 0 }, amp: { value: 0.3 }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
        deep: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
        fogCol: { value: new THREE.Color() }, fogNear: { value: 1000 }, fogFar: { value: 15000 },
      },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <logdepthbuf_pars_fragment>
uniform float t, amp, fogNear, fogFar; uniform vec3 sunDir, deep, sky, sunCol, fogCol; varying vec3 vW;
        vec2 wv(vec2 p, vec2 d, float k, float s){ float ph = dot(p, d) * k + t * s; return d * k * cos(ph); }
        void main(){
          #include <logdepthbuf_fragment>
          vec2 p = vW.xz; float dist = length(cameraPosition - vW);
          vec2 g = 0.60 * wv(p, normalize(vec2(1.0, 0.3)), 0.07, 1.1) + 0.40 * wv(p, normalize(vec2(-0.4, 1.0)), 0.11, 1.4)
                 + 0.25 * wv(p, normalize(vec2(0.7, -0.6)), 0.23, 2.0) + 0.15 * wv(p, normalize(vec2(-0.9, -0.2)), 0.47, 2.9)
                 + 0.08 * wv(p, normalize(vec2(0.2, 0.9)), 1.10, 4.3) + 0.05 * wv(p, normalize(vec2(-0.6, 0.8)), 2.3, 6.1);
          float a = amp / (1.0 + dist / 1500.0);
          vec3 n = normalize(vec3(-g.x * a, 1.0, -g.y * a));
          vec3 v = normalize(cameraPosition - vW);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
          vec3 r = reflect(-v, n);
          float spec = pow(max(dot(r, sunDir), 0.0), 260.0);
          vec3 c = mix(deep, sky, fres * 0.85) + sunCol * spec * 1.6;
          gl_FragColor = vec4(mix(c, fogCol, smoothstep(fogNear, fogFar, dist)), 1.0);
        }`,
    });
    this.water = new THREE.Mesh(g, this.waterMat); this.scene.add(this.water);
  }

  #lights() {
    this.hemi = new THREE.HemisphereLight(0xdde8ff, 0x4a5a4a, 1); this.scene.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xffffff, 2); this.scene.add(this.sunL); this.scene.add(this.sunL.target);
    this.scene.fog = new THREE.Fog(0xffffff, 1000, 15000);
  }

  setTimeOfDay(tod) {
    this.tod = tod; const T = TOD[tod];
    const az = 200 * D2R, el = T.elev * D2R;
    const sd = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.skyMat.uniforms.zen.value.setHex(T.zen); this.skyMat.uniforms.hor.value.setHex(T.hor);
    this.skyMat.uniforms.sunDir.value.copy(sd); this.skyMat.uniforms.sunCol.value.setHex(T.sun); this.skyMat.uniforms.disc.value = T.sunDisc;
    const wu = this.waterMat.uniforms;
    wu.sunDir.value.copy(sd); wu.sunCol.value.setHex(T.sun).multiplyScalar(tod === 'night' ? 0.05 : 1);
    wu.deep.value.setRGB(...T.deep); wu.sky.value.setHex(T.hor).lerp(new THREE.Color(T.zen), 0.3);
    this.hemi.intensity = T.hemi; this.sunL.color.setHex(T.sun); this.sunL.intensity = T.sunI;
    this.sunL.position.copy(sd).multiplyScalar(1000);
    this.lightsOn = T.lights;
    this.setVisibility(this.visKm);
  }
  setVisibility(km) {
    this.visKm = km;
    const T = TOD[this.tod], fogC = new THREE.Color(T.hor);
    if (km < 4) fogC.lerp(new THREE.Color(this.tod === 'night' ? 0x101418 : 0xb8bec4), 0.7);
    this.scene.fog.color.copy(fogC); this.scene.fog.near = km * 80; this.scene.fog.far = km * 1000;
    const wu = this.waterMat.uniforms; wu.fogCol.value.copy(fogC); wu.fogNear.value = km * 80; wu.fogFar.value = km * 1000;
    if (km < 4) { this.skyMat.uniforms.hor.value.copy(fogC); this.skyMat.uniforms.zen.value.copy(fogC).lerp(new THREE.Color(T.zen), 0.35); }
    else { this.skyMat.uniforms.hor.value.setHex(T.hor); this.skyMat.uniforms.zen.value.setHex(T.zen); }
  }
  setSeaState(s) { this.seaState = s; this.waterMat.uniforms.amp.value = 0.12 + s * 0.18; }

  #glowTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  light(color, size = 10) {
    const m = new THREE.SpriteMaterial({ map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: false, fog: false, transparent: true });
    const s = new THREE.Sprite(m); s.scale.set(size / 1000, size / 1000, 1); s.userData.light = true;
    return s;
  }

  // ------------------------------------------------------------ własny statek
  buildOwnShip(ship) {
    if (this.own) this.scene.remove(this.own);
    const L = ship.lpp, Loa = ship.loa || L * 1.04, B = ship.b, T = ship.draught;
    const fb = Math.max(3, 0.44 * T);                     // wolna burta (oszacowanie)
    const g = new THREE.Group(); g.rotation.order = 'YXZ';
    const hull = hullMesh(Loa, B, fb + 0.5, 0x1d1f22, 0x7a3426, 0.18);
    hull.position.y = -0.5; g.add(hull);
    const aftEnd = Loa / 2;                                // rufa: +z
    // nadbudówka (rufa), mostek
    const decks = 6, dh = 2.9, supH = decks * dh;
    const supL = 0.075 * Loa, supZ = aftEnd - 0.04 * Loa - supL / 2;
    const white = new THREE.MeshLambertMaterial({ color: 0xe9e9e4 });
    const sup = new THREE.Mesh(new THREE.BoxGeometry(B * 0.72, supH, supL), white);
    sup.position.set(0, fb + supH / 2, supZ); g.add(sup);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(B + 2, 2.8, 7), white);
    const bridgeY = fb + supH + 1.4, bridgeZ = supZ - supL / 2 + 3.5;
    bridge.position.set(0, bridgeY, bridgeZ); g.add(bridge);
    const fun = new THREE.Mesh(new THREE.BoxGeometry(B * 0.25, 9, 8), new THREE.MeshLambertMaterial({ color: 0x23272d }));
    fun.position.set(0, fb + supH + 4.5, supZ + supL / 2 - 3); g.add(fun);
    // pokład: rurociągi, kładka, manifold, maszt dziobowy, nadbudówka dziobowa
    const pipeM = new THREE.MeshLambertMaterial({ color: 0x6a7a64 });
    for (const x of [-2.2, -1.1, 0, 1.1, 2.2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, Loa * 0.72, 6), pipeM);
      p.rotation.x = Math.PI / 2; p.position.set(x, fb + 0.9, -0.05 * Loa); g.add(p);
    }
    const walk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, Loa * 0.72), new THREE.MeshLambertMaterial({ color: 0x8b8f86 }));
    walk.position.set(0, fb + 2.6, -0.05 * Loa); g.add(walk);
    const man = new THREE.Mesh(new THREE.BoxGeometry(B * 0.8, 1.6, 3), pipeM); man.position.set(0, fb + 1, 0); g.add(man);
    const fc = new THREE.Mesh(new THREE.BoxGeometry(B * 0.6, 2.5, 0.08 * Loa), new THREE.MeshLambertMaterial({ color: 0x7a3426 }));
    fc.position.set(0, fb + 1.25, -aftEnd + 0.08 * Loa); g.add(fc);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 14, 6), white); mast.position.set(0, fb + 9.5, -aftEnd + 0.11 * Loa); g.add(mast);
    // światła nawigacyjne własne (widoczne z zewnątrz)
    const mh = this.light(0xffffff, 7); mh.position.set(0, fb + 16.5, -aftEnd + 0.11 * Loa); g.add(mh);
    const sp = this.light(0xff3030, 7); sp.position.set(-B / 2 - 1, bridgeY + 1, bridgeZ); g.add(sp);
    const ss = this.light(0x30ff60, 7); ss.position.set(B / 2 + 1, bridgeY + 1, bridgeZ); g.add(ss);
    this.scene.add(g);
    this.own = g;
    this.eye = { y: bridgeY + 0.5, z: bridgeZ - 3.0, wing: B / 2 + 0.8, fb, aftZ: aftEnd };
    this.ownDims = { L: Loa, B };
  }

  // ------------------------------------------------------------ ląd
  // Ląd jako siatka wysokości: woda pod powierzchnią morza, ląd 4–20 m wg klasy terenu
  // (zabudowa i las wyżej), wygładzony – dzięki temu brzeg widać z daleka jako sylwetkę.
  #landPlane(z, cnLat, cnLon, nTiles, segs, colorFn, lift, hole, hts) {
    const [px, py] = llToPx(cnLat, cnLon, z);
    const tx0 = Math.floor(px / 256) - Math.floor(nTiles / 2), ty0 = Math.floor(py / 256) - Math.floor(nTiles / 2);
    const S = nTiles * 256;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d'), id = g.createImageData(S, S), d = id.data;
    const cls = new Uint8Array(S * S).fill(CLS.WATER);
    let missing = 0;
    for (let j = 0; j < nTiles; j++) for (let i = 0; i < nTiles; i++) {
      const c = classTile(z, tx0 + i, ty0 + j);
      if (!c || c === 'err') { if (!c) missing++; continue; }
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const k = c[y * 256 + x], q = (j * 256 + y) * S + i * 256 + x;
        cls[q] = k;
        const col = k === CLS.WATER ? [150, 140, 110] : colorFn(k, hash2(i * 256 + x, j * 256 + y));
        d[q * 4] = col[0]; d[q * 4 + 1] = col[1]; d[q * 4 + 2] = col[2]; d[q * 4 + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const [la0, lo0] = pxToLL(tx0 * 256, ty0 * 256, z), [la1, lo1] = pxToLL((tx0 + nTiles) * 256, (ty0 + nTiles) * 256, z);
    const [n0, e0] = toNE(la0, lo0), [n1, e1] = toNE(la1, lo1);
    // wysokości w węzłach siatki
    const V = segs + 1, H = new Float32Array(V * V), step = S / segs;
    for (let vj = 0; vj < V; vj++) for (let vi = 0; vi < V; vi++) {
      const x = Math.min(S - 1, Math.round(vi * step)), y = Math.min(S - 1, Math.round(vj * step));
      let land = 0, hsum = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {      // mała średnia wokół węzła
        const xx = Math.max(0, Math.min(S - 1, x + ox * 2)), yy = Math.max(0, Math.min(S - 1, y + oy * 2));
        const k = cls[yy * S + xx];
        if (k !== CLS.WATER) { land++; hsum += k === CLS.FOREST ? hts[0] : k === CLS.BUILT ? hts[1] : hts[2]; }
      }
      const r = hash2(vi + tx0 * 7, vj + ty0 * 7);
      H[vj * V + vi] = land ? -4 + (land / 9) * (4 + hsum / land + r * 3) : -4;
    }
    const geo = new THREE.PlaneGeometry(e1 - e0, n0 - n1, segs, segs); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, cx = (e0 + e1) / 2, cz = -(n0 + n1) / 2;
    for (let k = 0; k < pos.count; k++) {
      let h = H[k] + lift;
      if (hole) { const xw = pos.getX(k) + cx, zw = pos.getZ(k) + cz; if (xw > hole[0] && xw < hole[1] && zw > hole[2] && zw < hole[3]) h -= 6; }
      pos.setY(k, h);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    m.position.set(cx, 0, cz);
    m.userData.rect = [Math.min(e0, e1), Math.max(e0, e1), Math.min(-n0, -n1), Math.max(-n0, -n1)];
    // wysokość terenu w punkcie świata (x = wschód, zw = -północ), interpolacja dwuliniowa
    const W = e1 - e0, Hh = n0 - n1;
    const height = (xw, zw) => {
      const u = (xw - e0) / W * segs, v = (zw + n0) / Hh * segs;
      if (u < 0 || v < 0 || u >= segs || v >= segs) return 0;
      const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      const a = H[j * V + i], b = H[j * V + i + 1], c = H[(j + 1) * V + i], dd = H[(j + 1) * V + i + 1];
      return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + dd * fu) * fv + lift;
    };
    return { mesh: m, missing, height };
  }

  #buildLand(n, e) {
    const [lat, lon] = toLL(n, e);
    const near = this.#landPlane(MASK_Z, lat, lon, 7, 360, (k, r) => {
      const v = 0.85 + 0.3 * r;
      if (k === CLS.FOREST) return [52 * v, 78 * v, 42 * v];
      if (k === CLS.BUILT) return [140 * v, 136 * v, 128 * v];
      return [104 * v, 120 * v, 78 * v];
    }, 0, null, [6, 5, 4]);
    this.groundY = near.height;
    const rc = near.mesh.userData.rect, sh = 400;
    const far = this.#landPlane(11, lat, lon, 6, 256, (k, r) => {
      const v = 0.9 + 0.2 * r;
      return k === CLS.FOREST ? [48 * v, 70 * v, 42 * v] : k === CLS.BUILT ? [120 * v, 118 * v, 112 * v] : [92 * v, 108 * v, 72 * v];
    }, -0.5, [rc[0] + sh, rc[1] - sh, rc[2] + sh, rc[3] - sh], [18, 16, 6]);
    for (const k of ['near', 'far']) {
      if (this.land[k]) { this.scene.remove(this.land[k]); this.land[k].geometry.dispose(); this.land[k].material.map.dispose(); this.land[k].material.dispose(); }
    }
    this.land.near = near.mesh; this.land.far = far.mesh;
    this.scene.add(near.mesh); this.scene.add(far.mesh);
    this.land.cn = n; this.land.ce = e; this.land.lastBuild = performance.now();
    this.land.complete = near.missing === 0 && far.missing === 0;
    this.#scatter(n, e);
  }

  // drzewa i zabudowa na lądzie w promieniu 5 km
  #scatter(n0, e0) {
    for (const k of ['trees', 'houses']) if (this[k]) { this.scene.remove(this[k]); this[k].dispose(); }
    const step = 32, R = 5000, maxT = 30000, maxH = 16000;
    const treeG = new THREE.ConeGeometry(4, 14, 6); treeG.translate(0, 7, 0);
    const houseG = new THREE.BoxGeometry(1, 1, 1); houseG.translate(0, 0.5, 0);
    const trees = new THREE.InstancedMesh(treeG, new THREE.MeshLambertMaterial({ color: 0x2f4a2a }), maxT);
    const houses = new THREE.InstancedMesh(houseG, new THREE.MeshLambertMaterial({ color: 0xffffff }), maxH);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();
    let nt = 0, nh = 0;
    const gy = this.groundY || (() => 0);
    const gi0 = Math.floor((n0 - R) / step), gi1 = Math.floor((n0 + R) / step), gj0 = Math.floor((e0 - R) / step), gj1 = Math.floor((e0 + R) / step);
    for (let i = gi0; i <= gi1; i++) for (let j = gj0; j <= gj1; j++) {
      const n = i * step, e = j * step;
      if ((n - n0) ** 2 + (e - e0) ** 2 > R * R) continue;
      const r = hash2(i, j);
      const jn = n + (hash2(i + 7, j) - 0.5) * step, je = e + (hash2(i, j + 7) - 0.5) * step;
      const c = maskNE(jn, je);
      if (c === CLS.FOREST && r < 0.75 && nt < maxT) {
        const s = 0.8 + hash2(j, i) * 0.8;
        M.compose(P.set(je, gy(je, -jn) - 0.5, -jn), Q.identity(), S.set(s, s, s)); trees.setMatrixAt(nt++, M);
      } else if (c === CLS.BUILT && r < 0.45 && nh < maxH) {
        const h = 6 + hash2(j, i) ** 3 * 40, w = 10 + hash2(i + 3, j) * 18, l = 10 + hash2(i, j + 3) * 22;
        Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i + 9, j) * Math.PI);
        M.compose(P.set(je, gy(je, -jn) - 1, -jn), Q, S.set(w, h, l)); houses.setMatrixAt(nh, M);
        const g = 0.7 + hash2(i + 5, j + 5) * 0.3; houses.setColorAt(nh++, C.setRGB(g, g * 0.97, g * 0.92));
      } else if (c === CLS.LAND && r < 0.04 && nt < maxT) {
        M.compose(P.set(je, gy(je, -jn) - 0.5, -jn), Q.identity(), S.set(1, 1, 1)); trees.setMatrixAt(nt++, M);
      }
    }
    trees.count = nt; houses.count = nh;
    if (houses.instanceColor) houses.instanceColor.needsUpdate = true;
    this.trees = trees; this.houses = houses;
    this.scene.add(trees); this.scene.add(houses);
  }

  // ------------------------------------------------------------ pławy
  #syncBuoys() {
    for (const m of marks) {
      if (this.buoyFor.has(m.id) || m.n == null) continue;
      const g = buoyMesh(m, this);
      g.position.set(m.e, 0, -m.n);
      this.buoys.add(g); this.buoyFor.set(m.id, g);
    }
  }
  reprojectBuoys() { for (const m of marks) { const g = this.buoyFor.get(m.id); if (g) g.position.set(m.e, 0, -m.n); } }

  // ------------------------------------------------------------ inne statki
  #syncTraffic(time) {
    const seen = new Set();
    for (const s of traffic.ships) {
      let g = this.others.get(s);
      if (!g) { g = otherShip(s, this); this.scene.add(g); this.others.set(s, g); }
      g.position.set(s.e, Math.sin(time * 0.6 + s.mmsi) * 0.2, -s.n);
      g.rotation.y = -s.hdg * D2R;
      seen.add(s);
    }
    for (const [s, g] of this.others) if (!seen.has(s)) { this.scene.remove(g); this.others.delete(s); }
  }

  // ------------------------------------------------------------ kamera i mysz
  setView(v) {
    this.view = v;
    this.yaw = v === 'astern' ? Math.PI : v === 'port' ? -20 * D2R : v === 'stbd' ? 20 * D2R : 0;
    this.pitch = v === 'outside' ? 0 : -3 * D2R;
  }
  #mouse() {
    const el = this.renderer.domElement;
    let drag = null;
    el.addEventListener('pointerdown', ev => { drag = [ev.clientX, ev.clientY]; el.setPointerCapture(ev.pointerId); });
    el.addEventListener('pointermove', ev => {
      if (!drag) return;
      const dx = ev.clientX - drag[0], dy = ev.clientY - drag[1]; drag = [ev.clientX, ev.clientY];
      const k = (this.fov / 55) * 0.0045;
      if (this.view === 'outside') { this.orbit.yaw -= dx * 0.006; this.orbit.pitch = Math.max(2 * D2R, Math.min(80 * D2R, this.orbit.pitch + dy * 0.005)); }
      else { this.yaw -= dx * k; this.pitch = Math.max(-60 * D2R, Math.min(40 * D2R, this.pitch - dy * k)); }
    });
    el.addEventListener('pointerup', () => { drag = null; });
    el.addEventListener('dblclick', () => this.setView(this.view));
    el.addEventListener('wheel', ev => {
      ev.preventDefault();
      if (this.view === 'outside') this.orbit.dist = Math.max(150, Math.min(6000, this.orbit.dist * (1 + ev.deltaY / 800)));
      else { this.fov = Math.max(8, Math.min(75, this.fov * (1 + ev.deltaY / 1000))); }
    }, { passive: false });
  }
  toggleBinoculars() { this.binoc = !this.binoc; this.fov = this.binoc ? 12 : 55; return this.binoc; }

  // ------------------------------------------------------------ ramka
  frame(own, visible) {
    if (!visible || !this.own || !own) return;
    const W = this.box.clientWidth, H = this.box.clientHeight;
    if (!W || !H) return;
    const sz = this.renderer.getSize(new THREE.Vector2());
    if (sz.x !== W || sz.y !== H) { this.renderer.setSize(W, H, false); this.renderer.domElement.style.width = W + 'px'; this.renderer.domElement.style.height = H + 'px'; }
    const time = (performance.now() - this.t0) / 1000;
    this.waterMat.uniforms.t.value = time;

    // ląd: przebudowa po odejściu o 2,5 km albo po dociągnięciu kafelków (najczęściej co 4 s)
    const far = Math.hypot(own.n - this.land.cn, own.e - this.land.ce) > 2500;
    if (far || (this.land.dirty && !this.land.complete && performance.now() - this.land.lastBuild > 4000)) {
      this.land.dirty = false; this.#buildLand(own.n, own.e);
    }

    // statek: przechył, przegłębienie i nurzanie z modelu 6 DOF (0 dla statków 3 DOF) + kołysanie na fali (tylko obraz)
    const ak = 0.15;                                       // wygładzenie między odczytami stanu (10 na sekundę)
    for (const k of ['roll', 'pitch', 'heave']) this[k + '6'] = (this[k + '6'] || 0) + ak * ((own[k] || 0) - (this[k + '6'] || 0));
    const ss = this.seaState, g = this.own;
    g.position.set(own.e, Math.sin(time * 0.5) * 0.05 * ss - this.heave6, -own.n);
    g.rotation.y = -own.hdg * D2R;
    g.rotation.z = Math.sin(time * 2 * Math.PI / 11) * 0.25 * ss * D2R - this.roll6 * D2R;
    g.rotation.x = Math.sin(time * 2 * Math.PI / 7.5 + 1) * 0.08 * ss * D2R + this.pitch6 * D2R;
    g.updateMatrixWorld();

    this.#syncTraffic(time);
    // światła: pławy błyskają wg okresu, widoczne o zmierzchu i w nocy (w dzień słabo)
    const li = this.lightsOn;
    this.scene.traverse(o => {
      if (!o.userData.light) return;
      let on = li;
      if (o.userData.period) { const ph = (time % o.userData.period) / o.userData.period; on *= o.userData.char === 'Iso' ? (ph < 0.5 ? 1 : 0) : o.userData.char === 'Oc' ? (ph < 0.8 ? 1 : 0) : (ph < 0.18 ? 1 : 0); }
      o.visible = on > 0.05; o.material.opacity = Math.max(0.05, on);
    });

    // kamera
    const cam = this.camera;
    if (this.view === 'outside') {
      const o = this.orbit, a = -own.hdg * D2R + o.yaw;
      cam.position.set(own.e + Math.sin(a) * Math.cos(o.pitch) * o.dist, Math.sin(o.pitch) * o.dist + 10, -own.n + Math.cos(a) * Math.cos(o.pitch) * o.dist);
      cam.lookAt(own.e, 15, -own.n);
      cam.fov = 50;
    } else {
      const x = this.view === 'port' ? -this.eye.wing : (this.view === 'stbd' || this.view === 'astern') ? this.eye.wing : 0;
      const z = this.eye.z;
      const p = new THREE.Vector3(x, this.eye.y, z).applyMatrix4(g.matrixWorld);
      cam.position.copy(p);
      cam.rotation.set(this.pitch + g.rotation.x, g.rotation.y + this.yaw, g.rotation.z * 0.7);
      cam.fov = this.fov;
    }
    cam.aspect = W / H; cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);
    this.water.position.set(cam.position.x, 0, cam.position.z);
    this.renderer.render(this.scene, cam);
    this.#drawTape(own);
  }

  // pasek namiarów nad widokiem
  #drawTape(own) {
    const cv = this.tape; if (!cv) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const look = this.view === 'outside' ? own.hdg : wrap360(own.hdg - this.yaw * R2D);
    const hf = this.camera.fov * D2R / 2, hfH = Math.atan(Math.tan(hf) * this.camera.aspect) * R2D;
    const ppd = W / 2 / hfH;
    ctx.fillStyle = TC.bg; ctx.globalAlpha = 0.55; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    ctx.strokeStyle = TC.text; ctx.fillStyle = TC.text; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 1;
    const step = this.fov < 20 ? 1 : 5;
    for (let d = Math.floor((look - hfH) / step) * step; d <= look + hfH; d += step) {
      const x = W / 2 + (d - look) * ppd, b = wrap360(d), big = b % (step * 2) === 0;
      ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x, H - (big ? 9 : 5)); ctx.stroke();
      if (b % (this.fov < 20 ? 5 : 10) === 0) ctx.fillText(String(Math.round(b)).padStart(3, '0'), x, H - 12);
    }
    const hx = W / 2 + wrap180d(own.hdg - look) * ppd;
    ctx.fillStyle = TC.acc; ctx.beginPath(); ctx.moveTo(hx, H - 1); ctx.lineTo(hx - 6, H - 9); ctx.lineTo(hx + 6, H - 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 11px system-ui';
    ctx.fillText(`${this.view === 'outside' ? 'KURS' : 'NAMIAR'} ${String(Math.round(look) % 360).padStart(3, '0')}°`, W / 2, 11);
  }
}

const wrap180d = a => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };

// kadłub: zarys pokładu wyciągnięty w górę; dziób -z, rufa +z
function hullMesh(L, B, H, hullCol, deckCol, bowFrac) {
  const s = new THREE.Shape(), hb = B / 2, fwd = -L / 2, aft = L / 2, bow = bowFrac * L;
  s.moveTo(0, fwd);
  s.quadraticCurveTo(hb * 0.95, fwd + bow * 0.25, hb, fwd + bow);
  s.lineTo(hb, aft - 0.08 * L); s.quadraticCurveTo(hb, aft, hb * 0.55, aft); s.lineTo(-hb * 0.55, aft);
  s.quadraticCurveTo(-hb, aft, -hb, aft - 0.08 * L); s.lineTo(-hb, fwd + bow);
  s.quadraticCurveTo(-hb * 0.95, fwd + bow * 0.25, 0, fwd);
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(Math.PI / 2); g.translate(0, H, 0);          // kształt w płaszczyźnie x-z, wysokość w górę
  return new THREE.Mesh(g, [new THREE.MeshLambertMaterial({ color: deckCol }), new THREE.MeshLambertMaterial({ color: hullCol })]);
}

function otherShip(s, v) {
  const g = new THREE.Group();
  const fb = Math.max(2, s.L * 0.045), L = s.L, B = s.B;
  const hull = hullMesh(L, B, fb, s.hull, 0x5d4a3a, s.cargo === 'ferry' ? 0.22 : 0.15); g.add(hull);
  const white = new THREE.MeshLambertMaterial({ color: s.sup });
  const supH = s.h * 0.55, supL = Math.max(6, L * (s.cargo === 'ferry' ? 0.7 : 0.1));
  const supZ = s.cargo === 'ferry' ? -L * 0.05 : s.cargo === 'box' ? -L * 0.12 : L / 2 - supL / 2 - L * 0.04;
  const sup = new THREE.Mesh(new THREE.BoxGeometry(B * 0.8, supH, supL), white); sup.position.set(0, fb + supH / 2, supZ); g.add(sup);
  if (s.cargo === 'box') {
    const cols = [0xb03a2e, 0x2e6fb0, 0x3a8f4a, 0xd9a520, 0x777777, 0x8a3fa0];
    for (let k = 0; k < 10; k++) {
      const z = -L * 0.38 + k * L * 0.075; if (Math.abs(z - supZ) < supL) continue;
      const c = new THREE.Mesh(new THREE.BoxGeometry(B * 0.9, 8 + (k % 3) * 2.5, L * 0.065), new THREE.MeshLambertMaterial({ color: cols[(k * 7 + s.mmsi) % cols.length] }));
      c.position.set(0, fb + 4 + (k % 3) * 1.25, z); g.add(c);
    }
  }
  const lz = supZ - supL / 2, ly = fb + supH + 1;
  const mh = v.light(0xffffff, 6); mh.position.set(0, ly + 8, lz - L * 0.15); g.add(mh);
  const p = v.light(0xff2020, 6); p.position.set(-B / 2, ly - 1, lz); g.add(p);
  const st = v.light(0x20ff50, 6); st.position.set(B / 2, ly - 1, lz); g.add(st);
  const sl = v.light(0xffffff, 5); sl.position.set(0, fb + 2, L / 2); g.add(sl);
  return g;
}

function buoyMesh(m, v) {
  const g = new THREE.Group();
  const cols = (m.colour || 'yellow').split(';').map(c => ({ red: 0xc8262c, green: 0x1f8a3c, yellow: 0xe8c21a, black: 0x1a1a1a, white: 0xf2f2f2 })[c] ?? 0xcccccc);
  if (m.kind === 'lighthouse') {
    const h = Math.max(15, m.height || 25);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(2.2 - i * 0.25, 2.5 - i * 0.25, h / 4, 12), new THREE.MeshLambertMaterial({ color: i % 2 ? cols[0] : 0xf2f2f2 }));
      seg.position.y = h / 8 + i * h / 4; g.add(seg);
    }
    addLight(g, m, v, h + 1, 16);
    return g;
  }
  const h = m.kind === 'beacon' ? 6 : 3.2;
  const n = cols.length;
  for (let i = 0; i < n; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(m.kind === 'beacon' ? 0.3 : 0.9, m.kind === 'beacon' ? 0.3 : 1.1, h / n, 10), new THREE.MeshLambertMaterial({ color: cols[n - 1 - i] }));
    seg.position.y = h / n * (i + 0.5); g.add(seg);
  }
  // znak szczytowy
  const top = m.cat === 'starboard' ? new THREE.ConeGeometry(0.6, 1.1, 10) : m.cat === 'port' ? new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10) : new THREE.SphereGeometry(0.45, 10, 8);
  const tm = new THREE.Mesh(top, new THREE.MeshLambertMaterial({ color: cols[0] })); tm.position.y = h + 0.7; g.add(tm);
  addLight(g, m, v, h + 1.4, 9);
  return g;
}
function addLight(g, m, v, y, size) {
  if (!m.light) return;
  const c = { red: 0xff3030, green: 0x30ff60, white: 0xffffff, yellow: 0xffd040 }[m.light.colour.split(';')[0]] ?? 0xffffff;
  const s = v.light(c, size); s.position.y = y;
  s.userData.period = m.light.period; s.userData.char = /Iso/.test(m.light.char) ? 'Iso' : /Oc/.test(m.light.char) ? 'Oc' : 'Fl';
  if (/^Q|VQ/.test(m.light.char)) s.userData.period = /VQ/.test(m.light.char) ? 0.5 : 1;
  g.add(s);
}
