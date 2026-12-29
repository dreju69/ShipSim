// Podgląd wybranego statku na ekranie startowym: model 3D w rzucie izometrycznym, powoli obracany
// na półprzezroczystej wodzie, przez którą widać część podwodną. W scenie jest zawsze jeden statek.

import * as THREE from '../lib/three.module.min.js';
import { buildShipModel, disposeModel } from './shipmodels.js';

const TURN_S = 36;                                      // czas pełnego obrotu [s]
const ISO = Math.atan(1 / Math.SQRT2);                  // 35,26° – wzniesienie kamery w rzucie izometrycznym

export class ShipPreview {
  // visible(): czy podgląd jest teraz na ekranie; extend(model, ship): dodatkowe elementy modelu (opcjonalnie)
  constructor(canvas, { visible = () => true, extend } = {}) {
    this.cv = canvas; this.visible = visible; this.extend = extend; this.key = ''; this.angle = 0.6;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    this.scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x56636b, 1.9));
    this.sun = new THREE.DirectionalLight(0xfff3df, 2.6); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.scene.add(this.sun, this.sun.target);
    this.table = new THREE.Group(); this.scene.add(this.table);
    this.#water();
    this.last = performance.now();
    const loop = now => { requestAnimationFrame(loop); this.#frame(now); };
    requestAnimationFrame(loop);
  }

  // Okrągła tafla wody o promieniu 1 (skalowana do statku), krycie maleje przy brzegu.
  #water() {
    const g = new THREE.CircleGeometry(1, 96); g.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float t; varying vec2 p;
        vec2 wv(vec2 q, vec2 d, float k, float s){ return d * cos(dot(q, d) * k + t * s); }
        void main(){
          vec2 q = p + .035 * vec2(sin(p.y * 9. + t * .35), sin(p.x * 11. - t * .3));   // lekko pofalowane grzbiety
          vec2 g = .30 * wv(q, vec2(.94, .34), 31., .9) + .28 * wv(q, vec2(-.45, .89), 39., 1.1) + .26 * wv(q, vec2(.62, -.78), 53., 1.5)
                 + .22 * wv(q, vec2(-.99, .12), 73., 1.9) + .18 * wv(q, vec2(.17, .98), 97., 2.3) + .14 * wv(q, vec2(-.77, -.64), 131., 2.9);
          vec3 n = normalize(vec3(-g.x * .28, 1., -g.y * .28));
          float dif = max(dot(n, normalize(vec3(.45, .8, .35))), 0.);
          float spec = pow(max(dot(n, normalize(vec3(.36, .9, .2))), 0.), 90.);
          vec3 c = mix(vec3(.012, .13, .22), vec3(.07, .40, .54), smoothstep(.62, .98, dif)) + spec * .22;
          float r = length(p);
          gl_FragColor = vec4(c, (.46 + spec * .2) * (1. - smoothstep(.86, 1., r)));
          #include <colorspace_fragment>
        }`,
    }));
    this.water.renderOrder = 1; this.scene.add(this.water);
  }

  show(ship) {
    const key = JSON.stringify([ship.file, ship.name, ship.loa, ship.lpp, ship.b, ship.draught]);
    if (key === this.key) return;
    this.key = key;
    if (this.model) { this.table.remove(this.model); disposeModel(this.model); }
    this.model = buildShipModel(ship);
    this.extend?.(this.model, ship);
    this.table.add(this.model);
    const { L } = this.model.userData;
    this.R = L * 0.6; this.water.scale.setScalar(this.R);
    // kamera izometryczna: jednakowe skróty osi x, y, z
    const D = L * 3, a = Math.PI / 4;
    this.camera.position.set(Math.sin(a) * Math.cos(ISO) * D, Math.sin(ISO) * D, Math.cos(a) * Math.cos(ISO) * D);
    this.camera.near = D - L; this.camera.far = D + L;
    this.lookY = L * 0.035; this.camera.position.y += this.lookY; this.camera.lookAt(0, this.lookY, 0);
    this.sun.position.set(-L * 0.25, L, L * 0.75);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -L * 0.55; sc.right = sc.top = L * 0.55; sc.near = L * 0.3; sc.far = L * 2.2; sc.updateProjectionMatrix();
    this.sun.shadow.normalBias = L * 0.0012;
  }

  #frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    if (!this.model || !W || !H || !this.visible()) return;
    const pr = this.renderer.getPixelRatio();
    if (this.cv.width !== Math.floor(W * pr) || this.cv.height !== Math.floor(H * pr)) this.renderer.setSize(W, H, false);
    // cała tafla mieści się w kadrze: elipsa o półosiach R i R sin(ISO), nad nią miejsce na nadbudówkę
    const hw = Math.max(this.R * 0.99, this.R * 0.66 * W / H), hh = hw * H / W, c = this.camera;
    c.left = -hw; c.right = hw; c.top = hh; c.bottom = -hh; c.updateProjectionMatrix();
    this.angle = (this.angle + dt * 2 * Math.PI / TURN_S) % (2 * Math.PI);
    this.table.rotation.y = this.angle;
    this.water.material.uniforms.t.value = now / 1000;
    this.renderer.render(this.scene, c);
  }
}
