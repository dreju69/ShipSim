// Widok 3D z mostka (Three.js): niebo, morze z odbiciami (water.js, tylko obraz), cienie słońca, ląd z kafelków OSM
// (płaski, z drzewami i zabudową rozstawionymi według klas terenu), pławy z OpenStreetMap,
// własny statek (shipmodels.js), inne statki (trafficmodels.js) ze światłami nawigacyjnymi w ich sektorach.
// Kołysanie statku zależy od wybranego stanu morza i nie wpływa na fizykę.

import { T as TC } from './theme.js';
import * as THREE from '../lib/three.module.min.js';
import { KN, toLL, toNE, llToPx, pxToLL, D2R, R2D, hash2, wrap360, fx } from './geo.js';
import { classTile, maskNE, CLS, MASK_Z, onTile } from './tiles.js';
import { marks, onMarks } from './seamarks.js';
import { traffic } from './traffic.js';
import { buildShipModel, disposeModel, mergeModel } from './shipmodels.js';
import { buildTrafficModel } from './trafficmodels.js';
import { Rain } from './rain.js';
import { Water, Wake, hullFoam, anchor, SKY_GLSL } from './water.js';

// day: jasność piany i grzywaczy; deep: barwa światła wychodzącego z wody (liniowo)
const TOD = {
  day:   { zen: 0x4a86c5, hor: 0xc3d7e6, sun: 0xfff1da, sunI: 2.9, hemi: 1.45, elev: 38, deep: [0.010, 0.052, 0.066], day: 0.92, glint: 1, lights: 0.0, sunDisc: 1 },
  dusk:  { zen: 0x34456e, hor: 0xdca384, sun: 0xff9a55, sunI: 1.5, hemi: 0.62, elev: 4, deep: [0.008, 0.018, 0.028], day: 0.34, glint: 0.8, lights: 0.8, sunDisc: 1 },
  night: { zen: 0x060a14, hor: 0x141d2c, sun: 0x8090b0, sunI: 0.05, hemi: 0.06, elev: -20, deep: [0.0006, 0.0014, 0.0022], day: 0.02, glint: 0, lights: 1.0, sunDisc: 0 },
};

// Dwie mapy cienia jednego słońca: dokładna wokół własnego statku i zgrubna dla statków obcych i zabudowy.
// Drugie światło ma zerową jasność, dostarcza tylko mapy, której shader używa poza zasięgiem pierwszej.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;/, m => `
    #if NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 0
    { vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
      if ( all( greaterThan( c0, vec3( 0.0 ) ) ) && all( lessThan( c0, vec3( 1.0 ) ) ) ) { ${m} }
      else if ( receiveShadow ) { directionalLightShadow = directionalLightShadows[ 1 ]; ${m.replace('directionalShadowMap[ i ]', 'directionalShadowMap[ 1 ]').replace('vDirectionalShadowCoord[ i ]', 'vDirectionalShadowCoord[ 1 ]')} } }
    #else
    ${m}
    #endif`);
const FAR_R = 2600;                                      // zasięg zgrubnej mapy cienia [m]

export class View3D {
  constructor(container, overlay) {
    this.box = container; this.tape = overlay;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.quality = 2; this.autoQuality = true; this.slow = { t: 0, n: 0, last: 0 };
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.5, 70000);
    this.camera.rotation.order = 'YXZ';
    this.view = 'ahead'; this.yaw = 0; this.pitch = -3 * D2R; this.fov = 55; this.binoc = false;
    this.orbit = { yaw: 220 * D2R, pitch: 18 * D2R, dist: 900 };
    this.tod = 'day'; this.visKm = 15; this.seaState = 2;
    this.t0 = performance.now();
    this.#sky(); this.water = new Water(this.scene); this.rainFx = new Rain(this.scene); this.rain = 0; this.#lights();
    this.land = { near: null, far: null, cn: 1e9, ce: 1e9, dirty: true, lastBuild: 0 };
    this.buoys = new THREE.Group(); this.scene.add(this.buoys); this.buoyFor = new Map();
    this.others = new Map();
    this.glow = this.#glowTex();
    onTile(() => { this.land.dirty = true; });
    onMarks(() => { this.buoyT = 0; });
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
      fragmentShader: `${SKY_GLSL} uniform float disc; varying vec3 vD;
        void main(){ vec3 d = normalize(vD);
          vec3 c = skyCol(d) + sunCol * smoothstep(0.99990, 0.99997, dot(d, sunDir)) * 4.0 * disc;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(g, this.skyMat); this.sky.renderOrder = -1; this.scene.add(this.sky);
  }

  #lights() {
    this.hemi = new THREE.HemisphereLight(0xdde8ff, 0x4a5a4a, 1); this.scene.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xffffff, 2); this.farL = new THREE.DirectionalLight(0x000000, 0);
    for (const [l, size] of [[this.sunL, 3072], [this.farL, 4096]]) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.autoUpdate = false; this.scene.add(l, l.target); }
    this.farT = 0; this.sunDir = new THREE.Vector3(0, 1, 0);
    this.scene.fog = new THREE.Fog(0xffffff, 1000, 15000);
  }

  setTimeOfDay(tod) {
    this.tod = tod; const T = TOD[tod];
    const az = 200 * D2R, el = T.elev * D2R;
    const sd = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.skyMat.uniforms.zen.value.setHex(T.zen); this.skyMat.uniforms.hor.value.setHex(T.hor);
    this.skyMat.uniforms.sunDir.value.copy(sd); this.skyMat.uniforms.sunCol.value.setHex(T.sun); this.skyMat.uniforms.disc.value = T.sunDisc;
    const wu = this.water.mat.uniforms, night = tod === 'night';
    wu.zen.value.setHex(T.zen); wu.hor.value.setHex(T.hor); wu.sunDir.value.copy(sd);
    this.skyMat.uniforms.sunCol.value.multiplyScalar(night ? 0.02 : 1); wu.sunCol.value.copy(this.skyMat.uniforms.sunCol.value);
    wu.deep.value.setRGB(...T.deep); wu.day.value = T.day; wu.glint.value = T.glint;
    this.hemi.intensity = T.hemi; this.sunL.color.setHex(T.sun); this.sunL.intensity = T.sunI;
    this.sunDir.copy(sd);
    this.lightsOn = T.lights;
    this.setVisibility(this.visKm);
  }
  // Deszcz (0 = brak, 0,4 = deszcz, 0,8 = ulewa): zachmurzenie, gorsza widzialność, smugi i krople na szybie.
  setRain(r) { this.rain = r; this.rainFx.set(r); this.setVisibility(this.visKm); }
  setVisibility(km) {
    this.visKm = km;
    const T = TOD[this.tod], heavy = this.rain > 0.6, wet = this.rain > 0;
    if (wet) km = Math.min(km, heavy ? 1.8 : 5);
    const cloud = wet ? { day: [0x929da6, 0x66717a], dusk: [0x5b5a63, 0x3a3e47], night: [0x0b0f15, 0x07090d] }[this.tod][heavy ? 1 : 0] : this.tod === 'night' ? 0x101418 : 0xb8bec4;
    const over = wet ? (heavy ? 0.97 : 0.85) : km < 4 ? 0.7 : 0;                                    // zakrycie nieba chmurą albo mgłą
    const fogC = new THREE.Color(T.hor).lerp(new THREE.Color(cloud), over), U = this.skyMat.uniforms, wu = this.water.mat.uniforms;
    this.scene.fog.color.copy(fogC); this.scene.fog.near = km * 80; this.scene.fog.far = km * 1000;
    wu.fogCol.value.copy(fogC); wu.fogNear.value = km * 80; wu.fogFar.value = km * 1000;
    if (over) { U.hor.value.copy(fogC); U.zen.value.copy(fogC).lerp(new THREE.Color(T.zen), wet ? 0.06 : 0.35); if (wet) U.zen.value.multiplyScalar(0.72); }
    else { U.hor.value.setHex(T.hor); U.zen.value.setHex(T.zen); }
    wu.hor.value.copy(U.hor.value); wu.zen.value.copy(U.zen.value);
    // we mgle i pod chmurami słońce jest rozproszone: słabsze cienie, brak ostrego odblasku i tarczy
    const clear = wet ? (heavy ? 0.02 : 0.08) : km < 4 ? Math.max(0.1, km / 4) ** 1.5 : 1;
    U.sunCol.value.setHex(T.sun).multiplyScalar((this.tod === 'night' ? 0.02 : 1) * (wet ? 0.05 : 1)); wu.sunCol.value.copy(U.sunCol.value);
    this.sunL.intensity = T.sunI * clear; this.hemi.intensity = T.hemi * (1 + 0.5 * (1 - clear)) * (heavy ? 0.6 : wet ? 0.8 : 1);
    wu.glint.value = T.glint * clear; wu.day.value = T.day * (heavy ? 0.6 : wet ? 0.78 : 1); U.disc.value = over ? 0 : T.sunDisc;
    this.rainFx.light(fogC, this.tod);
  }
  setSeaState(s) { this.seaState = s; this.water.setSeaState(s); }
  setWind(from, kn = 0) { this.water.setWind(from); this.rainFx.wind(from, kn); }                              // kierunek biegu fal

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
    if (this.own) { this.#dropWater(this.own); this.scene.remove(this.own); disposeModel(this.own); }
    const g = mergeModel(buildShipModel(ship)), { L, B, eye, mast, hull } = g.userData;
    g.rotation.order = 'YXZ';
    const ring = g.getObjectByName('piana'); ring.removeFromParent(); disposeModel(ring);     // pas z podglądu, tu piana jest w water.js
    this.#addWater(g, L, B, hull.level(0));
    this.dimLines(g);
    // światła nawigacyjne własne (widoczne z zewnątrz)
    const lamp = (c, x, y, z) => { const l = this.light(c, 7); l.position.set(x, y, z); g.add(l); };
    lamp(0xffffff, 0, mast.y, mast.z);
    lamp(0xff3030, -eye.wing, eye.y, eye.z + 1); lamp(0x30ff60, eye.wing, eye.y, eye.z + 1);
    this.scene.add(g); this.ownV = 0; this.ownP = null;
    this.own = g; this.eye = eye;
    this.orbit.dist = Math.max(200, 1.8 * L);
    this.ownDims = { L, B };
  }

  // Reling (linie) nie reaguje na oświetlenie, więc przyciemnia się je wg pory dnia.
  dimLines(g) { const dim = { day: 1, dusk: 0.35, night: 0.02 }[this.tod]; g.traverse(o => { if (o.isLine) o.material.color.multiplyScalar(dim); }); }

  // Piana przy burtach i kilwater statku g (leżą płasko na wodzie, nie kołyszą się ze statkiem).
  #addWater(g, L, B, wl) {
    const foam = hullFoam(this.water.foamU, { ...wl, L, B }), wake = new Wake(this.water.foamU, L, B);
    foam.position.y = 0.1; g.userData.foam = foam; g.userData.wake = wake; this.scene.add(foam, wake.mesh);
  }
  #dropWater(g) { for (const m of [g.userData.foam, g.userData.wake.mesh]) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } }
  #moveWater(g, n, e, hdg, v) {
    const { foam, wake } = g.userData;
    foam.position.set(e, 0.1, -n); foam.rotation.y = -hdg * D2R; foam.material.uniforms.power.value = Math.min(1, Math.max(0, (v - 0.4) / 6.5)); anchor(foam.material, n, e);
    wake.update(n, e, hdg * D2R, v);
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
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex })); m.receiveShadow = true;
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
    trees.count = nt; houses.count = nh; houses.castShadow = houses.receiveShadow = trees.receiveShadow = true; this.farT = 0;
    if (houses.instanceColor) houses.instanceColor.needsUpdate = true;
    this.trees = trees; this.houses = houses;
    this.scene.add(trees); this.scene.add(houses);
    this.water.noRefl = [this.sky, this.land.far];
  }

  // ------------------------------------------------------------ pławy
  // Bryły mają tylko znaki w promieniu 20 km: plik polskich akwenów zawiera ich tysiące.
  #syncBuoys(own) {
    this.buoyT = performance.now();
    const keep = new Set();
    for (const m of marks) {
      if (m.n == null || Math.hypot(m.n - own.n, m.e - own.e) > 20000) continue;
      keep.add(m.id);
      if (this.buoyFor.has(m.id)) continue;
      const g = buoyMesh(m, this);
      g.position.set(m.e, 0, -m.n); g.userData.floats = m.kind === 'buoy';
      this.buoys.add(g); this.buoyFor.set(m.id, g);
    }
    for (const [id, g] of this.buoyFor) if (!keep.has(id)) { this.buoys.remove(g); disposeModel(g); this.buoyFor.delete(id); }
  }
  #floatBuoys(own) {
    for (const g of this.buoyFor.values()) {
      if (!g.userData.floats || Math.abs(g.position.x - own.e) + Math.abs(g.position.z + own.n) > 4000) continue;
      const [y, sx, sz] = this.water.field.at(g.position.x, g.position.z);
      g.position.y = Math.max(-2, y); g.rotation.z = sx * 0.8; g.rotation.x = -sz * 0.8;
    }
  }
  resetBuoys() { for (const g of this.buoyFor.values()) { this.buoys.remove(g); disposeModel(g); } this.buoyFor.clear(); this.buoyT = 0; }   // nowy początek układu

  // ------------------------------------------------------------ inne statki
  #syncTraffic(dt) {
    const seen = new Set(), cam = this.camera.position;
    for (const s of traffic.ships) {
      let g = this.others.get(s);
      if (!g) { g = otherShip(s, this); this.#addWater(g, s.L, s.B, g.userData.wl); this.scene.add(g); this.others.set(s, g); }
      // kołysanie na fali: małe jednostki mocniej i szybciej (tylko obraz)
      const { body, rise, lamps } = g.userData, m = this.water.field.ship(g.userData.sway ||= {}, s.e, -s.n, s.hdg * D2R, s.L, s.B, s.sog * KN, dt);
      g.position.set(s.e, 0, -s.n); g.rotation.y = -s.hdg * D2R;
      body.position.y = rise + m.heave; body.rotation.z = m.roll + s.rot * 0.03 * D2R; body.rotation.x = m.pitch;
      this.#moveWater(g, s.n, s.e, s.hdg, s.sog * KN);
      // sektory świateł: namiar kamery względem dziobu statku
      const rb = wrap180d(Math.atan2(cam.x - s.e, -cam.z - s.n) * R2D - s.hdg);
      for (const l of lamps) l.userData.out = rb < l.userData.arc[0] || rb > l.userData.arc[1];
      lamps[lamps.length - 1].userData.out = Math.abs(rb) < 112.5;                       // rufowe: 135° wokół rufy
      seen.add(s);
    }
    for (const [s, g] of this.others) if (!seen.has(s)) { this.#dropWater(g); this.scene.remove(g); disposeModel(g); this.others.delete(s); }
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

    // ląd: przebudowa po odejściu o 2,5 km albo po dociągnięciu kafelków (najczęściej co 4 s)
    const far = Math.hypot(own.n - this.land.cn, own.e - this.land.ce) > 2500;
    if (far || (this.land.dirty && !this.land.complete && performance.now() - this.land.lastBuild > 4000)) {
      this.land.dirty = false; this.#buildLand(own.n, own.e);
    }

    // statek: przechył, przegłębienie i nurzanie z modelu 6 DOF (0 dla statków 3 DOF) + kołysanie na fali (tylko obraz)
    const ak = 0.15;                                       // wygładzenie między odczytami stanu (10 na sekundę)
    for (const k of ['roll', 'pitch', 'heave']) this[k + '6'] = (this[k + '6'] || 0) + ak * ((own[k] || 0) - (this[k + '6'] || 0));
    const g = this.own, dt = Math.min(0.2, time - (this.lastTime ?? time)), D = this.ownDims, F = this.water.field; this.lastTime = time;
    F.t = time;
    const sway = F.ship(g.userData.sway ||= {}, own.e, -own.n, own.hdg * D2R, D.L, D.B, this.ownV, dt);
    g.position.set(own.e, sway.heave - this.heave6, -own.n);
    g.rotation.y = -own.hdg * D2R;
    g.rotation.z = sway.roll - this.roll6 * D2R;
    g.rotation.x = sway.pitch + this.pitch6 * D2R;
    g.updateMatrixWorld();
    // prędkość do piany i kilwateru: z przesunięcia w czasie symulacji (w pauzie zostaje ostatnia)
    const q = this.ownP; if (q && own.t < q.t) { g.userData.wake.pts.length = 0; this.ownV = 0; }     // nowy przebieg
    if (!q || own.t < q.t || own.t - q.t > 0.5) { if (q && own.t > q.t && own.t - q.t < 30) this.ownV = Math.hypot(own.n - q.n, own.e - q.e) / (own.t - q.t); this.ownP = { n: own.n, e: own.e, t: own.t }; }
    this.#moveWater(g, own.n, own.e, own.hdg, this.ownV);

    if (performance.now() - (this.buoyT || -1e9) > 5000) this.#syncBuoys(own);
    this.#syncTraffic(dt); this.#floatBuoys(own);
    // światła: pławy błyskają wg okresu, widoczne o zmierzchu i w nocy (w dzień słabo)
    const li = this.lightsOn;
    this.scene.traverse(o => {
      if (!o.userData.light) return;
      let on = li;
      if (o.userData.period) { const ph = (time % o.userData.period) / o.userData.period; on *= o.userData.char === 'Iso' ? (ph < 0.5 ? 1 : 0) : o.userData.char === 'Oc' ? (ph < 0.8 ? 1 : 0) : (ph < 0.18 ? 1 : 0); }
      if (o.userData.out) on = 0;
      o.visible = on > 0.05; o.material.opacity = Math.max(0.05, on);
    });

    this.#placeCamera(own); this.#render(own, W, H, time);
    this.#drawTape(own);
  }

  #placeCamera(own) {
    const cam = this.camera, g = this.own;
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
  }

  // Klatka: mapy cienia, scena odbita w wodzie (do tekstury), właściwy obraz.
  #render(own, W, H, time) {
    const cam = this.camera, R = this.renderer, now = performance.now();
    cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.sky.position.copy(cam.position);
    this.water.update(time, cam); this.water.setHull(cam, own.e, -own.n, own.hdg * D2R, this.ownDims.L, this.ownDims.B, this.own.position.y);
    this.rainFx.update(time, cam);
    const sun = this.quality > 0 && this.sunDir.y > 0 && this.sunL.intensity > 0.1;
    this.#shadowBox(this.sunL, own, Math.max(190, this.ownDims.L * 0.62), 0.28); this.sunL.shadow.intensity = this.farL.shadow.intensity = sun ? 1 : 0;
    this.sunL.shadow.needsUpdate = sun;
    if (sun && (now - this.farT > 250 || this.farL.shadow.map === null)) { this.farT = now; this.#shadowBox(this.farL, own, FAR_R, 1.6); this.farL.shadow.needsUpdate = true; }
    R.shadowMap.needsUpdate = true; R.info.reset();
    this.water.reflect = this.quality > 1;
    const pr = R.getPixelRatio() * 0.5;
    this.water.renderReflection(R, this.scene, cam, Math.max(2, Math.round(W * pr)), Math.max(2, Math.round(H * pr)));
    this.water.shadowFrom(this.sunL, sun);
    R.render(this.scene, cam);
    if (this.view === 'ahead') this.rainFx.glass(R, time);
    this.#watchSpeed(now);
  }

  // Ustawia światło nad statkiem; środek mapy przesuwa się o całe piksele, żeby krawędzie cieni nie drżały.
  #shadowBox(l, own, r, bias) {
    const c = l.shadow.camera, d = this.sunDir, px = 2 * r / l.shadow.mapSize.x, x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x);
    const p = new THREE.Vector3(own.e, 0, -own.n), a = Math.round(p.dot(x) / px) * px, b = Math.round(p.dot(y) / px) * px;
    l.target.position.copy(x).multiplyScalar(a).addScaledVector(y, b).addScaledVector(d, p.dot(d)); l.target.updateMatrixWorld();
    l.position.copy(l.target.position).addScaledVector(d, r * 1.5); l.updateMatrixWorld();
    if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = r * 3; c.updateProjectionMatrix(); l.shadow.normalBias = bias; l.shadow.bias = -0.0007; }
  }

  // Za słaba karta graficzna: po ok. 4 s poniżej 20 klatek/s obraz upraszcza się o stopień
  // (2 = pełny, 1 = bez odbić statków i z rozdzielczością 1:1, 0 = także bez cieni).
  #watchSpeed(now) {
    const s = this.slow, dt = now - s.last; s.last = now;
    if (!this.autoQuality || !this.quality) return;
    s.gaps = dt > 700 ? (s.gaps || 0) + 1 : 0;
    if (s.gaps && s.gaps < 5) { s.t = s.n = 0; return; }                            // pojedyncza przerwa: okno było zasłonięte
    s.t += dt; s.n++;
    if (s.t < 4000 && !s.gaps) return;
    if (s.t / s.n > 50) { this.quality--; this.renderer.setPixelRatio(1); }
    s.t = s.n = s.gaps = 0;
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

// Statek obcy: model z trafficmodels.js i światła wg COLREG (arc = widoczny sektor względem dziobu, w stopniach).
function otherShip(s, v) {
  const g = buildTrafficModel(s), { body, eye, mast, L } = g.userData, lamps = [];
  const lamp = (c, size, x, y, z, a, b) => { const l = v.light(c, size); l.position.set(x, y, z); l.userData.arc = [a, b]; body.add(l); lamps.push(l); };
  lamp(0xffffff, 6, 0, mast.y, mast.z, -112.5, 112.5);
  if (L > 50 && mast.z < 0) lamp(0xffffff, 6, 0, Math.max(eye.y + 9, mast.y + 5), eye.z + 6, -112.5, 112.5);   // drugie masztowe, wyżej i bliżej rufy
  lamp(0xff2020, 6, -eye.wing, eye.y - 0.5, eye.z + 1, -112.5, 0); lamp(0x20ff50, 6, eye.wing, eye.y - 0.5, eye.z + 1, 0, 112.5);
  lamp(0xffffff, 5, 0, Math.max(3, L * 0.035), L / 2 + 0.5, -180, 180);
  g.userData.lamps = lamps; v.dimLines(g);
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
