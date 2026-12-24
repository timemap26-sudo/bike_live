// three.js 畫面：把 Game 的狀態畫出來。世界不動騎士，路往後流。
import * as THREE from '../vendor/three/three.module.js';
import { Builder } from './build.js';
import { MODELS, hero } from './models.js';
import { SEG, SEGMENTS, ROUTES, LOOKS, drawSigns, drawRoad, SIGN_FONT } from './scenery.js';
import { zoneOf, gearing, STAGE } from './game.js';

// 彎道與坡度用頂點位移做：離騎士越遠偏移越多，所有材質共用同一組 uniform。
const bend = { value: new THREE.Vector2() };
THREE.ShaderChunk.fog_pars_vertex += '\nuniform vec2 uBend;\n';
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace(
  'mvPosition = modelViewMatrix * mvPosition;',
  `mvPosition = modelMatrix * mvPosition;
   mvPosition.xy += uBend * mvPosition.z * mvPosition.z;
   mvPosition = viewMatrix * mvPosition;`,
);
THREE.Material.prototype.onBeforeCompile = (shader) => { shader.uniforms.uBend = bend; };

const AHEAD = 8, BACK = 2;
const mix = (a, b, t) => a + (b - a) * t;

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.ratio);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#ffffff', 40, 300);
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.12, 900);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.hemi = new THREE.HemisphereLight('#fff', '#777', 2);
    this.sun = new THREE.DirectionalLight('#fff', 2);
    this.scene.add(this.hemi, this.sun);

    const shared = { vertexColors: true, side: THREE.DoubleSide };
    this.mat = {
      lit: new THREE.MeshLambertMaterial(shared),
      glow: new THREE.MeshBasicMaterial(shared),
      sign: new THREE.MeshBasicMaterial({ ...shared }),
      glint: new THREE.MeshBasicMaterial(shared),
      road: new THREE.MeshLambertMaterial(),
      shadow: new THREE.MeshBasicMaterial({ color: '#0c1014', transparent: true, opacity: 0.38, depthWrite: false }),
    };
    this.yaw = 0; this.look = null; this.shake = 0; this.frame = 0;
    this.menu = true; this.aerial = true;
    this.makeSky(); this.makeBeam(); this.makeCockpit(); this.makeRoad();
    this.entities = new Map(); this.pools = {}; this.kinds = {};
    for (const [kind, make] of Object.entries(MODELS)) this.kinds[kind] = make().map((p) => this.bake(p));
    this.kinds.gate = [this.bake(this.makeGate())];
    this.heroMesh = this.instance(this.bake(hero())); this.scene.add(this.heroMesh);
    this.resize();
  }

  bake({ lit, glow, sign, glint, shadow }) {
    return { glint: glint && !glint.empty ? glint.geometry() : null, lit: lit && !lit.empty ? lit.geometry() : null, glow: glow && !glow.empty ? glow.geometry() : null, sign: sign && !sign.empty ? sign.geometry() : null, shadow };
  }
  instance(baked, castShadow = true) {
    const group = new THREE.Group();
    for (const key of ['lit', 'glow', 'sign', 'glint']) if (baked[key]) {
      const m = new THREE.Mesh(baked[key], this.mat[key]); m.frustumCulled = false; group.add(m);
      if (key === 'glint') group.userData.glint = m;
    }
    if (baked.shadow && castShadow) {
      const s = new THREE.Mesh(this.plane ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.mat.shadow);
      s.scale.set(baked.shadow[0], 1, baked.shadow[1]); s.position.y = 0.05; s.renderOrder = 1; s.frustumCulled = false;
      group.add(s); group.userData.shadow = s;
    }
    return group;
  }

  makeRoad() {
    const tex = (draw, repeat) => {
      const c = document.createElement('canvas'); draw(c);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      if (repeat) t.wrapT = THREE.RepeatWrapping; return t;
    };
    this.mat.road.map = tex(drawRoad, true);
    this.plainRoad = this.mat.road.clone(); this.plainRoad.map = tex((c) => drawRoad(c, false), true); // 國外路段不寫「慢」
    this.mat.sign.map = tex(drawSigns);
    const road = new THREE.PlaneGeometry(15, SEG, 2, 10).rotateX(-Math.PI / 2).translate(0, 0, -SEG / 2);
    this.templates = Object.fromEntries(Object.entries(SEGMENTS).map(([name, make]) => [name, this.bake(make())]));
    this.segments = [];
    for (let i = 0; i < AHEAD + BACK; i++) {
      const group = new THREE.Group(), r = new THREE.Mesh(road, this.mat.road);
      r.frustumCulled = false; group.add(r);
      this.scene.add(group); this.segments.push({ group, index: null, body: null });
    }
    this.spare = new Map();
  }
  placeSegments(s, time) {
    const first = Math.floor(s / SEG) - BACK;
    for (let i = first; i < first + AHEAD + BACK; i++) {
      const seg = this.segments[((i % this.segments.length) + this.segments.length) % this.segments.length];
      if (seg.index !== i) {
        const at = Math.max(0, i * SEG), route = ROUTES[zoneOf(at).id], step = Math.round((at % STAGE) / SEG);
        const baked = this.templates[step === 0 ? route.first : route.loop[(step - 1) % route.loop.length]];
        if (seg.body) { seg.group.remove(seg.body); const pile = this.spare.get(seg.baked) ?? []; pile.push(seg.body); this.spare.set(seg.baked, pile); }
        seg.body = this.spare.get(baked)?.pop() ?? this.instance(baked);
        seg.baked = baked; seg.group.add(seg.body); seg.index = i;
      }
      seg.group.position.z = -(i * SEG - s);
      const glint = seg.body.userData.glint; // 海面與浪花隨時間進退
      if (glint) glint.position.set(Math.sin(time * 0.9) * 0.9, Math.sin(time * 0.9 + 1) * 0.06, Math.sin(time * 0.37) * 0.6);
    }
  }

  makeBeam() { // 頭燈照在路面上的光
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
    x.translate(64, 235); x.scale(1, 3.6); const g = x.createRadialGradient(0, 0, 4, 0, 0, 60); g.addColorStop(0, 'rgba(255,240,200,.75)'); g.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = g; x.fillRect(-64, -80, 128, 86);
    const geo = new THREE.PlaneGeometry(9, 44, 1, 10).rotateX(-Math.PI / 2).translate(0, 0, -24);
    this.beam = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 2; this.scene.add(this.beam);
  }
  makeGate() { // 檢查站門架
    const lit = new Builder(), glow = new Builder();
    for (const s of [-1, 1]) lit.box(s * 7.9, 0, 0, 0.5, 6.4, 0.5, '#e9ece8').box(s * 7.9, 0, 0, 0.8, 0.6, 0.8, '#26292d');
    lit.box(0, 5.4, 0, 16.4, 1.7, 0.4, '#00754a');
    for (const y of [5.5, 6.9]) glow.box(0, y, 0.22, 15.9, 0.09, 0.02, '#ffffff');
    for (let i = 0; i < 28; i++) for (let j = 0; j < 2; j++) glow.box(-6.95 + i * 0.515, 5.05 + j * 0.17, 0.05, 0.515, 0.17, 0.3, (i + j) % 2 ? '#ffffff' : '#17191c');
    return { lit, glow };
  }

  makeSky() {
    const u = this.sky = {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, rim: { value: new THREE.Color() }, sun: { value: new THREE.Color() },
      disc: { value: new THREE.Vector3(0, 0, -1) }, rims: { value: new THREE.Vector2() }, yaw: { value: 0 },
    };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({
      uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, rim, sun, disc; uniform vec2 rims; uniform float yaw;
        float hash(float n){ return fract(sin(n) * 4375.85); }
        float noise(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(hash(i), hash(i+1.), f); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = i.x + i.y*57.; return mix(mix(hash(a),hash(a+1.),f.x), mix(hash(a+57.),hash(a+58.),f.x), f.y); }
        void main(){
          vec3 v = normalize(d); float a = atan(v.x, -v.z) + yaw, h = v.y;
          vec3 c = mix(low, mid, smoothstep(0., .2, h)); c = mix(c, top, smoothstep(.12, .7, h));
          vec3 sd = normalize(vec3(disc.x, disc.y, disc.z)); float near = max(0., dot(v, sd));
          c += sun * (pow(near, 6.) * .16 + pow(near, 60.) * .22); c = mix(c, vec3(1., .97, .88), smoothstep(.9987, .9992, near));
          vec2 q = vec2(a * 3.5, h * 13.); float cl = n2(q) * .55 + n2(q * 2.3 + 7.) * .3 + n2(q * 5.) * .15;
          c = mix(c, mix(low, vec3(1.), .35), smoothstep(.55, .85, cl) * smoothstep(.04, .2, h) * (1. - smoothstep(.45, .7, h)) * .6);
          float side = smoothstep(-.35, .35, sin(a - yaw)), base = mix(rims.x, rims.y, side);
          float r1 = base * (.75 + .9 * noise(a * 3.1)) + .02 * noise(a * 17.) * step(0., base);
          float r2 = base * .55 * (.6 + .9 * noise(a * 5.3 + 9.)) + .012 * noise(a * 31.) * step(0., base);
          c = mix(c, mix(rim, low, .45), smoothstep(r1 + .003, r1 - .003, h)); c = mix(c, mix(rim, low, .12), smoothstep(r2 + .003, r2 - .003, h));
          c = mix(c, low, smoothstep(.012, -.03, h));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.renderOrder = -10; mesh.frustumCulled = false; this.scene.add(mesh);
  }
  applyLook(id, t) {
    const L = LOOKS[id], S = this.sky, first = !this.look; if (first) t = 1; this.look = id;
    const c = this.tmp ??= new THREE.Color(), v = this.tmpV ??= new THREE.Vector3();
    for (const k of ['top', 'mid', 'low', 'rim', 'sun']) S[k].value.lerp(c.set(L[k]), t);
    S.disc.value.lerp(v.set(...L.disc), t);
    S.rims.value.x = mix(S.rims.value.x, L.rimL, t); S.rims.value.y = mix(S.rims.value.y, L.rimR, t);
    this.scene.fog.color.lerp(c.set(L.fog), t);
    this.hemi.color.lerp(c.set(L.sky), t); this.hemi.groundColor.lerp(c.set(L.ground), t); this.hemi.intensity = mix(this.hemi.intensity, L.hemi, t);
    this.sun.color.lerp(c.set(L.sun), t); this.sun.intensity = mix(this.sun.intensity, L.power, t); this.sun.position.lerp(v.set(...L.dir), t);
    this.mat.glint.color.lerp(c.set(L.glint), t); this.beam.material.opacity = mix(this.beam.material.opacity, L.beam, t);
    this.mat.sign.color.setScalar(mix(this.mat.sign.color.r, L.sign, t));
  }

  makeCockpit() {
    const rig = this.cockpit = new THREE.Group(); this.camera.add(rig);
    const bar = this.bar = new THREE.Group(); bar.position.set(0, -0.37, -0.84); rig.add(bar);
    const b = new Builder(), Y = '#c8281e', K = '#1f2327', J = '#23282d';
    // 三角台、前叉、頭燈罩與油箱
    b.box(0, -0.075, -0.01, 0.4, 0.035, 0.13, '#30363a').cyl(0, -0.045, 0.0, 0.028, 0.022, '#c9d1d4', { n: 6 });
    for (const s of [-1, 1]) b.cyl(s * 0.155, -0.4, -0.02, 0.034, 0.38, '#c9a24a', { n: 14 }).cyl(s * 0.155, -0.045, -0.02, 0.03, 0.022, '#d8b45a', { n: 14 }).box(s * 0.155, -0.024, -0.02, 0.035, 0.006, 0.007, K);
    b.box(0, -0.3, -0.24, 0.42, 0.24, 0.1, Y, -0.25).egg(0, -0.26, 0.24, 0.23, 0.17, 0.27, Y).egg(0, -0.4, 0.4, 0.28, 0.24, 0.3, Y).box(0, -0.1, 0.2, 0.05, 0.012, 0.24, '#fff4e4', 0.12).cyl(0, -0.094, 0.24, 0.05, 0.016, '#c9d1d4', { n: 20 }).cyl(0, -0.082, 0.24, 0.032, 0.012, K, { n: 6 });
    for (const s of [-1, 1]) {
      b.rod([s * 0.16, -0.03, 0], [s * 0.36, 0.0, 0.05], 0.022, K, 10).rod([s * 0.34, 0, 0.045], [s * 0.53, 0.0, 0.09], 0.031, '#101214', 12).cyl(s * 0.535, -0.035, 0.09, 0.038, 0.07, '#b9c2c7', { rz: Math.PI / 2, n: 12 });
      b.rod([s * 0.3, 0.015, -0.03], [s * 0.5, 0.0, -0.015], 0.009, '#c9d1d4');                                  // 煞車拉桿
      b.rod([s * 0.27, 0.0, 0.01], [s * 0.43, 0.225, -0.04], 0.011, K, 8);                                        // 後照鏡桿
      // 手套與袖子
      b.ball(s * 0.43, 0.022, 0.06, 0.062, '#2a2f34', 0.8, 2);
      for (let i = 0; i < 4; i++) b.rod([s * (0.385 + i * 0.03), 0.045, 0.035], [s * (0.385 + i * 0.03), -0.005, -0.005], 0.0165, i % 2 ? '#343a40' : '#2a2f34', 8);
      b.rod([s * 0.4, 0.0, 0.1], [s * 0.36, 0.035, 0.05], 0.02, '#343a40', 8);
      b.rod([s * 0.445, 0.0, 0.1], [s * 0.5, -0.1, 0.24], 0.055, '#2a2f34', 12).rod([s * 0.49, -0.085, 0.22], [s * 0.66, -0.36, 0.62], 0.085, J, 14).rod([s * 0.482, -0.07, 0.2], [s * 0.5, -0.1, 0.24], 0.079, '#fff4e4', 14);
      b.tube(s * 0.46, 0.325, -0.05, 0.118, 0.011, K, 0, 0, 0).cyl(s * 0.46, 0.318, -0.062, 0.118, 0.014, K, { rx: Math.PI / 2, n: 30 });
    }
    const body = new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true })); body.frustumCulled = false; bar.add(body);

    // 左鏡：玩家自己（鏡頭）；右鏡：後方路況
    this.selfCanvas = document.createElement('canvas'); this.selfCanvas.width = this.selfCanvas.height = 320;
    this.selfTexture = new THREE.CanvasTexture(this.selfCanvas); this.selfTexture.colorSpace = THREE.SRGBColorSpace;
    this.rear = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType });
    this.rearCamera = new THREE.PerspectiveCamera(38, 1, 0.5, 900); this.scene.add(this.rearCamera);
    this.rear.texture.wrapS = THREE.RepeatWrapping; this.rear.texture.repeat.x = -1;
    const face = new THREE.CircleGeometry(0.111, 40);
    for (const [s, map] of [[-1, this.selfTexture], [1, this.rear.texture]]) {
      const m = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map, fog: false })); m.position.set(s * 0.46, 0.325, -0.046); m.frustumCulled = false; bar.add(m); if (s < 0) this.selfMirror = m;
    }
    // 儀表板
    this.dash = document.createElement('canvas'); this.dash.width = 640; this.dash.height = 288;
    this.dashTexture = new THREE.CanvasTexture(this.dash); this.dashTexture.colorSpace = THREE.SRGBColorSpace;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.1395), new THREE.MeshBasicMaterial({ map: this.dashTexture, fog: false }));
    d.position.set(0, 0.062, 0.03); d.rotation.x = -0.42; bar.add(d);
    const hood = new Builder(); hood.box(0, 0, -0.012, 0.34, 0.166, 0.018, K); const h = new THREE.Mesh(hood.geometry(), body.material); h.position.set(0, -0.083, -0.004); d.add(h);
    // 速度線
    const lines = []; for (let i = 0; i < 90; i++) { const a = i * 2.399, r = 1.3 + (i % 7) * 0.22, z = -2 - (i % 11) * 0.9; lines.push(Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z - 1.6); }
    this.streaks = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: '#fff', transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.streaks.frustumCulled = false; this.camera.add(this.streaks);
  }
  drawDash(g) {
    const c = this.dash.getContext('2d'), { gear, rpm } = gearing(g.speed);
    c.fillStyle = '#0d1518'; c.fillRect(0, 0, 640, 288);
    for (let i = 0; i < 32; i++) { // 轉速表：末段是紅線區
      const h = 22 + (i / 31) ** 1.6 * 34, on = i / 32 < rpm;
      c.fillStyle = i > 26 ? (on ? '#ff3b26' : '#4a1c17') : on ? '#f4fff7' : '#26343a'; c.fillRect(22 + i * 18.7, 68 - h, 14, h);
    }
    c.fillStyle = '#f4fff7'; c.textBaseline = 'alphabetic'; c.textAlign = 'right'; c.font = `160px ${SIGN_FONT}`; c.fillText(Math.round(g.speed * 3.6), 330, 214);
    c.textAlign = 'left'; c.font = `40px ${SIGN_FONT}`; c.fillStyle = '#9fb7bd'; c.fillText('km/h', 344, 212);
    const arms = g.throttle !== null, level = arms ? g.throttle * 100 : g.energy; // 抬手油門：下排改顯示油門大小
    c.fillText(arms ? '油門' : g.turbo ? '衝刺中' : g.energy > 5 ? '可衝刺' : '沒氮氣', 344, 140);
    c.fillStyle = '#ffd21f'; c.textAlign = 'center'; c.font = `140px ${SIGN_FONT}`; c.fillText(gear, 560, 208);
    for (let i = 0; i < 20; i++) { c.fillStyle = i * 5 < level ? (g.turbo ? '#ff7a3c' : '#38b6e0') : '#1c2c33'; c.fillRect(24 + i * 29.8, 236, 24, 32); }
    this.dashTexture.needsUpdate = true;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 直拿時把垂直視角拉大，讓兩支後照鏡都留在畫面裡
    this.fov = Math.max(66, 2 * Math.atan(0.68 / 0.84 / this.camera.aspect) * 180 / Math.PI);
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
  }
  /** 沒開鏡頭時，左鏡也改映後方路況 */
  showSelf(on) { this.selfMirror.material.map = on ? this.selfTexture : this.rear.texture; }
  /** 太慢就降解析度，換取順暢 */
  tune(fps) { if (fps < 42 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.renderer.setPixelRatio(this.ratio); this.resize(); } }

  syncEntities(g, time) {
    const alive = new Set(), earth = this.earth;
    if (this.shownGame !== g) { // 新的一局編號會重頭算，先收掉上一局的模型，不然會張冠李戴
      for (const m of this.entities.values()) { this.scene.remove(m); this.pools[m.userData.key].push(m); }
      this.entities.clear(); this.shownGame = g;
    }
    for (const e of g.entities) {
      const z = -(e.s - g.s); if (z < -310) continue;
      const at = earth?.locate(e.s, e.x);
      alive.add(e.id);
      let m = this.entities.get(e.id);
      if (!m) {
        const list = this.kinds[e.kind], v = (e.tint ?? 0) % list.length, key = e.kind + v;
        m = (this.pools[key] ??= []).pop() ?? this.instance(list[v]); m.userData.key = key;
        m.rotation.set(0, 0, 0, 'YXZ'); this.scene.add(m); this.entities.set(e.id, m);
      }
      if (at) { m.position.set(at.x, at.y, at.z); m.rotation.set(at.slope, at.turn, 0); } else m.position.set(e.x, 0, z);
      if (e.kind === 'tea') { const y = (e.high ? 1.75 : 0.55) + Math.sin(time * 3 + e.id) * 0.08; m.position.y = y + (at?.y ?? 0); m.rotation.y = time * 1.6 + e.id; if (m.userData.shadow) m.userData.shadow.position.y = 0.05 - y; }
      if (e.hit) m.rotation.y = (at?.turn ?? 0) + Math.sin(time * 9) * 0.06;
    }
    for (const [id, m] of this.entities) if (!alive.has(id)) { this.scene.remove(m); this.pools[m.userData.key].push(m); this.entities.delete(id); }
  }

  /** 換成真實衛星圖（Earth）或換回海岸公路（null） */
  setEarth(earth) {
    if (this.earth) this.earth.group.removeFromParent();
    this.earth = earth; this.look = null;
    if (earth) this.scene.add(earth.group);
    for (const s of this.segments) s.group.visible = !earth;
    [this.scene.fog.near, this.scene.fog.far] = earth ? (earth.wide ? [4000, 42000] : [900, 8000]) : [40, 300];
    this.camera.near = earth ? 0.2 : 0.12; this.camera.far = earth ? (earth.wide ? 45000 : 12000) : 900;
    this.rearCamera.far = earth ? 6000 : 900; this.rearCamera.updateProjectionMatrix();
  }

  render(g, dt, time) {
    this.frame++;
    const earth = this.earth; let slope = 0;
    if (earth) {
      bend.value.set(0, 0); earth.update(g.s); slope = earth.route.slope(g.s);
      this.applyLook('earth', 1);
      const a = earth.pose.a, d = this.sky.disc.value, x = d.x, z = d.z; // 太陽固定在天上，不跟著車頭轉
      this.sky.yaw.value = a; d.set(x * Math.cos(a) + z * Math.sin(a), d.y, -x * Math.sin(a) + z * Math.cos(a));
    } else {
      bend.value.set(g.curve, g.hill);
      this.yaw += g.curve * 2 * g.speed * dt; this.sky.yaw.value = this.yaw;
      this.applyLook(zoneOf(g.s).id, Math.min(1, dt * 1.2));
      this.placeSegments(g.s, time);
    }
    this.syncEntities(g, time);
    const fast = Math.max(0, (g.speed - 35) / 17), cam = this.camera;
    this.shake = Math.max(0, this.shake - dt * 1.8);

    const high = !this.menu && !!earth && this.aerial, blink = g.safe <= 0 || Math.floor(time * 12) % 3 > 0;
    this.cockpit.visible = !this.menu && !high; this.heroMesh.visible = this.menu || (high && blink);
    this.streaks.visible = !this.menu && !high;
    this.beam.visible = this.beam.material.opacity > 0.02; this.beam.position.set(g.x, 0.07, 0); this.beam.rotation.y = -g.lean * 0.06;
    if (this.menu) {
      const a = Math.sin(time * 0.17) * 0.5 - 0.55, narrow = cam.aspect < 1;
      this.heroMesh.position.set(g.x, g.y, 0); this.heroMesh.rotation.set(slope, 0, -g.lean * 0.5);
      const far = narrow ? 5.6 : 3.9; cam.position.set(g.x + Math.sin(a) * far, narrow ? 2 : 1.5, Math.cos(a) * far);
      cam.rotation.set(narrow ? -0.24 : 0.02, a + (narrow ? 0 : -0.03), 0);
      cam.fov += (58 - cam.fov) * Math.min(1, dt * 4);
    } else if (high) { // 空拍視角：從後上方看著騎士，衛星圖看得比較完整
      const jolt = () => (Math.random() - 0.5) * this.shake * 0.5;
      this.heroMesh.position.set(g.x, g.y, 0); this.heroMesh.rotation.set(slope, 0, -g.lean * 0.6);
      cam.position.set(g.x * 0.75 + jolt(), (earth.wide ? 8.5 : 11) + jolt(), 15); cam.rotation.set((earth.wide ? -0.2 : -0.36) + slope, -g.curve * 14, -g.lean * 0.1);
      cam.fov += (Math.max(56, this.fov - 8) + fast * 10 - cam.fov) * Math.min(1, dt * 4);
    } else {
      const bump = Math.sin(time * 31) * 0.0035 * Math.min(1, g.speed / 20);
      cam.position.set(g.x + (Math.random() - 0.5) * this.shake * 0.2, 1.42 + g.y + bump + (Math.random() - 0.5) * this.shake * 0.15, 0);
      cam.rotation.set(-0.06 + slope + g.vy * 0.012, -g.curve * 9 - g.lean * 0.05, -g.lean * 0.36 + Math.sin(time * 40) * this.shake * 0.05);
      cam.fov += (this.fov + fast * 12 - cam.fov) * Math.min(1, dt * 4);
      this.bar.rotation.set(0, -g.lean * 0.1, -g.lean * 0.14);
      this.bar.position.y = -0.37 - g.vy * 0.006 + bump * 0.6;

      this.streaks.material.opacity = fast * 0.5; this.streaks.position.z = (time * 26) % 1.8;
      if (this.frame % 4 === 0) this.drawDash(g);
      this.cockpit.visible = blink;
      if (this.frame % 2 === 0) this.renderRear(g);
    }
    cam.updateProjectionMatrix();
    this.renderer.render(this.scene, cam);
  }
  renderRear(g) {
    const hide = [];
    const off = (o) => { if (o.visible) { o.visible = false; hide.push(o); } };
    if (!this.earth) for (const s of this.segments) if (s.group.position.z < -SEG * 0.9) off(s.group);
    for (const m of this.entities.values()) if (m.position.z < -6) off(m);
    off(this.cockpit); off(this.streaks);
    this.rearCamera.position.set(g.x + 0.4, 1.7 + g.y, 0.6); this.rearCamera.rotation.set(-(this.earth?.route.slope(g.s) ?? 0), Math.PI, g.lean * 0.36);
    off(this.beam);
    this.renderer.setRenderTarget(this.rear); this.renderer.render(this.scene, this.rearCamera); this.renderer.setRenderTarget(null);
    for (const o of hide) o.visible = true;
  }
}
