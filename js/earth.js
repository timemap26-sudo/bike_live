// 真實衛星圖：把衛星影像貼到真實地形上，沿著真實道路騎。
// 影像與高度都是即時向公開圖資網站抓的，只會送出圖磚編號。
import * as THREE from '../vendor/three/three.module.js';
import { Builder } from './build.js';
import { Route, mercator } from './route.js';
import { clamp } from './control.js';
import { SEG, SIGN_FONT } from './scenery.js';
import { SIGHTS } from './sights.js';

const WORLD = 2 * Math.PI * 6378137, HALF = WORLD / 2;
const NEAR = 7000, WIDE = 24000, GRID = 16, CHUNK = 100, ROAD_AHEAD = 9;
const demURL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const SOURCES = {
  nlsc: { max: 19, credit: '內政部國土測繪中心', url: (z, x, y) => `https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/${z}/${y}/${x}` },
  esri: { max: 18, credit: 'Esri, Maxar, Earthstar Geographics', url: (z, x, y) => `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}` },
  usgs: { max: 16, credit: 'USGS The National Map', url: (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}` },
};
const ORDER = { tw: ['nlsc', 'esri'], us: ['esri', 'usgs'], world: ['esri'] };
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

async function bitmap(url, signal) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!res.ok) throw new Error(`圖磚 ${res.status}`);
  return createImageBitmap(await res.blob());
}

export class Earth {
  constructor(place, { road, lit, anisotropy }) {
    this.route = new Route(place); this.place = place; this.anisotropy = anisotropy;
    this.group = new THREE.Group(); this.abort = new AbortController();
    this.mat = { road: road.clone(), lit };
    Object.assign(this.mat.road, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.nodes = new Map(); this.busy = 0; this.arrived = []; this.chunks = new Map(); this.clock = 0; this.missing = 0;
    this.sources = ORDER[place.src].map((id) => ({ ...SOURCES[id], id, bad: 0, good: 0 }));
    const { min, max } = Math; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of this.route.pts) { x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z); }
    this.bounds = [x0, z0, x1, z1];
    this.wide = !!place.wide; this.range = this.wide ? WIDE : NEAR; this.rootZoom = this.wide ? 10 : 12; // 遠景重要的地點看得比較遠
    this.sights = (SIGHTS[place.id] ?? []).map(([name, lat, lon, far]) => this.sight(name, lat, lon, !!far));
  }
  get credit() { return `影像 © ${this.sources.filter((s) => s.good).map((s) => s.credit).join('、') || this.sources[0].credit}｜路線 © OpenStreetMap`; }

  // 圖磚座標 ↔ 公尺
  tileX(x, z) { return (this.route.origin[0] + x / this.route.scale + HALF) / WORLD * 2 ** z; }
  tileY(y, z) { return (HALF - this.route.origin[1] + y / this.route.scale) / WORLD * 2 ** z; }
  metreX(t, z) { return (t / 2 ** z * WORLD - HALF - this.route.origin[0]) * this.route.scale; }
  metreZ(t, z) { return (t / 2 ** z * WORLD - HALF + this.route.origin[1]) * this.route.scale; }

  /** 先抓高度與起點附近的影像；onProgress(0..1) */
  async load(onProgress = () => {}) {
    const layers = [this.loadDem(12, NEAR, (p) => onProgress(p * 0.4))]; if (this.wide) layers.push(this.loadDem(10, WIDE));
    this.dems = await Promise.all(layers);
    for (const s of this.sights) this.group.add(this.label(s));
    if (this.place.towers) this.group.add(this.makeBridge());
    const extra = { taipei: () => [this.makeTaipei101()], vegas: () => this.makeVegas(), paris: () => this.makeParis() }[this.place.id]; if (extra) this.group.add(...extra());
    // 等起點附近的影像到齊；網路慢就先上路，邊騎邊補
    const start = performance.now(); this.boost = true; let most = 1;
    while (!this.gone) {
      this.update(0); await new Promise((r) => setTimeout(r, 40));
      const waited = performance.now() - start, good = this.sources.some((s) => s.good);
      if (!good && (this.sources.every((s) => s.bad >= 4) || waited > 15000)) throw new Error('衛星影像載入失敗');
      most = Math.max(most, this.missing); onProgress(0.4 + 0.6 * (1 - this.missing / most));
      if (good && (this.missing === 0 || waited > 7000)) break;
    }
    this.boost = false;
  }

  async loadDem(zoom, range, onProgress = () => {}) {
    const [x0, z0, x1, z1] = this.bounds, a = Math.floor(this.tileX(x0 - range, zoom)), b = Math.floor(this.tileY(z0 - range, zoom));
    const nx = Math.floor(this.tileX(x1 + range, zoom)) - a + 1, ny = Math.floor(this.tileY(z1 + range, zoom)) - b + 1;
    const dem = { zoom, a, b, w: nx * 256, h: ny * 256, data: new Float32Array(nx * ny * 65536) };
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), c = canvas.getContext('2d', { willReadFrequently: true });
    let done = 0, ok = 0;
    await Promise.all(Array.from({ length: nx * ny }, async (_, i) => {
      const tx = i % nx, ty = Math.floor(i / nx);
      try {
        const img = await bitmap(demURL(zoom, a + tx, b + ty), this.abort.signal); c.drawImage(img, 0, 0); img.close();
        const d = c.getImageData(0, 0, 256, 256).data;
        for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const k = (y * 256 + x) * 4; dem.data[(ty * 256 + y) * dem.w + tx * 256 + x] = Math.max(0, d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768); }
        ok++;
      } catch (e) { if (this.gone) throw e; }
      onProgress(++done / (nx * ny));
    }));
    if (!ok) throw new Error('高度資料載入失敗');
    return dem;
  }

  sampleDem(x, z) {
    const [near, far] = this.dems; if (!far) return this.sampleLayer(near, x, z);
    const u = (this.tileX(x, near.zoom) - near.a) * 256, v = (this.tileY(z, near.zoom) - near.b) * 256, edge = Math.min(u, v, near.w - u, near.h - v);
    if (edge <= 0) return this.sampleLayer(far, x, z);
    const t = Math.min(1, edge / 40), d = this.sampleLayer(near, x, z); // 兩種解析度交界處漸變
    return t === 1 ? d : d * t + this.sampleLayer(far, x, z) * (1 - t);
  }
  sampleLayer({ zoom, a, b, w, h, data }, x, z) {
    const u = clamp((this.tileX(x, zoom) - a) * 256 - 0.5, 0, w - 1.001), v = clamp((this.tileY(z, zoom) - b) * 256 - 0.5, 0, h - 1.001);
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * w + i;
    return (data[k] * (1 - f) + data[k + 1] * f) * (1 - g) + (data[k + w] * (1 - f) + data[k + w + 1] * f) * g;
  }
  /** 地面高度：靠近道路時順到路面高度，橋下維持原本地形。near 是附近的路線點。 */
  ground(x, z, spacing, near) {
    let d = this.sampleDem(x, z); if (!near.length) return d;
    // 三角形的邊長最多約 1.42 個 spacing：只要這個範圍內的頂點都低於附近最低的路面，再粗的地形也不會蓋住路
    let best = Infinity, at = 0, lid = Infinity; const touch = (9 + spacing * 1.5) ** 2;
    for (const i of near) { const p = this.route.pts[i], q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < best) { best = q; at = i; } if (q < touch && p[2] < lid) lid = p[2]; }
    const r = Math.sqrt(best), road = this.route.pts[at][2] - 0.3, flat = this.place.flat, s = this.route.distance(at);
    if (flat) d = road + (d - road) * ease(flat * 0.5, flat, r);
    if (this.route.onDeck(s)) return Math.min(d, lid - 0.3);
    const inner = 9 + Math.min(spacing, 30) * 1.5;
    return Math.min(lid - 0.3, d + (road - d) * (1 - ease(inner, inner + 35 + Math.abs(d - road) * 1.5, r)));
  }

  // ---- 影像圖磚（四元樹，越近越細） ----
  node(z, x, y) {
    const key = `${z}/${x}/${y}`; let n = this.nodes.get(key);
    if (!n) {
      const west = this.metreX(x, z), north = this.metreZ(y, z), size = this.metreX(x + 1, z) - west;
      this.nodes.set(key, n = { key, z, x, y, west, north, size, state: 'new', mesh: null, used: 0, tries: 0, dist: 0 });
    }
    n.used = this.clock; return n;
  }
  distance(n) {
    const gap = (p) => Math.hypot(Math.max(n.west - p.x, 0, p.x - n.west - n.size), Math.max(n.north - p.z, 0, p.z - n.north - n.size));
    return Math.min(gap(this.eye), gap(this.front), gap(this.far) + 60);
  }
  /** 決定要畫哪些圖磚；細的還沒到就先用粗的頂著。回傳這塊能不能完整畫出來。 */
  visit(n, draw) {
    n.dist = this.distance(n);
    const ready = n.state === 'ready';
    if (n.state === 'new') this.wanted.add(n);
    if (n.z < this.maxZoom && n.dist < n.size * 0.95) {
      const kids = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) kids.push(this.node(n.z + 1, n.x * 2 + i, n.y * 2 + j));
      if (kids.map((k) => this.visit(k, false)).every(Boolean)) { if (draw) for (const k of kids) this.visit(k, true); return true; }
    }
    if (draw && ready) this.show.add(n);
    return ready;
  }
  async fetchTile(n) {
    n.state = 'loading'; this.busy++;
    try {
      const list = this.sources.filter((s) => n.z <= s.max && (s.good || s.bad < 4));
      for (const s of list) {
        try { n.image = await bitmap(s.url(n.z, n.x, n.y), this.abort.signal); s.good++; break; } catch (e) { if (this.gone) return; s.bad++; }
      }
      if (n.image) { n.state = 'arrived'; this.arrived.push(n); } else { n.state = ++n.tries < 3 ? 'wait' : 'failed'; if (n.state === 'wait') setTimeout(() => { n.state = 'new'; }, 1500 * n.tries); }
    } finally { this.busy--; }
  }
  build(n) {
    const pts = this.route.pts, reach = Math.max(120, this.place.flat ?? 0, n.size / GRID * 1.5) + 80, near = [], cx = n.west + n.size / 2, cz = n.north + n.size / 2;
    for (let i = 0; i < pts.length; i += n.z > 15 ? 1 : 3) if (Math.abs(pts[i][0] - cx) < n.size / 2 + reach && Math.abs(pts[i][1] - cz) < n.size / 2 + reach) near.push(i);
    const N = GRID, step = n.size / N, pos = [], uv = [], idx = [], push = (i, j, drop) => { const x = n.west + i * step, z = n.north + j * step; pos.push(x - cx, this.ground(x, z, step, near) - drop, z - cz); uv.push(i / N, j / N); };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) push(i, j, 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
    // 四周垂下裙邊，遮住不同細緻度之間的縫
    const drop = 2 + n.size * 0.08, edge = [];
    for (let i = 0; i < N; i++) edge.push([i, 0]); for (let j = 0; j < N; j++) edge.push([N, j]); for (let i = N; i > 0; i--) edge.push([i, N]); for (let j = N; j > 0; j--) edge.push([0, j]);
    const base = pos.length / 3; for (const [i, j] of edge) push(i, j, drop);
    edge.forEach(([i, j], e) => { const f = (e + 1) % edge.length, a = j * (N + 1) + i, b = edge[f][1] * (N + 1) + edge[f][0]; idx.push(a, b, base + e, b, base + f, base + e); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    const map = new THREE.Texture(n.image); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = this.anisotropy; map.needsUpdate = true;
    map.onUpdate = () => { n.image?.close(); n.image = null; map.onUpdate = null; }; // 上傳到 GPU 後就釋放
    n.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })); n.mesh.position.set(cx, 0, cz); n.mesh.visible = false;
    this.group.add(n.mesh); n.state = 'ready';
  }
  drop(n) { if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.map.dispose(); n.mesh.material.dispose(); } n.image?.close(); this.nodes.delete(n.key); }

  update(s) {
    this.clock++;
    const p = this.route.at(s); this.eye = p; this.front = this.route.at(s + 130); this.far = this.route.at(s + 320);
    // 以騎士為原點、車頭朝 -z
    const c = Math.cos(p.a), k = Math.sin(p.a);
    this.group.rotation.y = p.a; this.group.position.set(-(p.x * c + p.z * k), -p.h, -(-p.x * k + p.z * c));
    this.pose = p; this.showSights(p);
    for (let i = 0; i < (this.boost ? 10 : 2) && this.arrived.length; i++) { const n = this.arrived.shift(); if (this.nodes.get(n.key) === n) this.build(n); else n.image?.close(); }
    if (this.boost || this.clock % 6 === 0) this.select(p);
    this.layRoad(s);
  }
  select(p) {
    const root = this.rootZoom, range = this.range;
    this.maxZoom = Math.max(...this.sources.filter((s) => s.good || s.bad < 4).map((s) => s.max), root);
    this.maxZoom = Math.min(this.maxZoom, 18);
    this.wanted = new Set(); this.show = new Set();
    const x0 = Math.floor(this.tileX(p.x - range, root)), x1 = Math.floor(this.tileX(p.x + range, root)), y0 = Math.floor(this.tileY(p.z - range, root)), y1 = Math.floor(this.tileY(p.z + range, root));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.visit(this.node(root, x, y), true);
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = this.show.has(n);
    // 由粗到細、由近到遠
    this.wanted = [...this.wanted].sort((a, b) => a.z - b.z || a.dist - b.dist);
    this.missing = this.wanted.length + this.busy + this.arrived.length;
    for (const n of this.wanted) { if (this.busy >= 12) break; this.fetchTile(n); }
    if (this.nodes.size > 220) for (const n of this.nodes.values()) if (this.clock - n.used > 300 && n.state !== 'loading' && n.state !== 'wait') this.drop(n);
  }

  // ---- 路面、護欄與橋 ----
  layRoad(s) {
    const first = Math.floor(s / CHUNK) - 1;
    for (const [i, g] of this.chunks) if (i < first || i > first + ROAD_AHEAD) { this.group.remove(g); g.children.forEach((m) => m.geometry.dispose()); this.chunks.delete(i); }
    let budget = this.boost ? 20 : 1;
    for (let i = first; i <= first + ROAD_AHEAD && budget; i++) if (!this.chunks.has(i)) { const g = this.makeChunk(i * CHUNK); this.chunks.set(i, g); this.group.add(g); budget--; }
  }
  makeChunk(s0) {
    const R = this.route, o = R.at(s0), pos = [], uv = [], nor = [], idx = [], rail = new Builder(), step = 5;
    const spot = (s, side, up) => { const p = R.at(s, side); return [p.x - o.x, p.h - o.h + up, p.z - o.z]; };
    for (let d = 0; d <= CHUNK; d += step) {
      const s = s0 + d;
      for (const side of [-7.5, 7.5]) { pos.push(...spot(s, side, 0)); uv.push(side < 0 ? 0 : 1, s / SEG); nor.push(0, 1, 0); }
      if (d === CHUNK) break;
      const k = d / step * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      const deck = R.onDeck(s), e = s + step;
      for (const m of [-1, 1]) {
        rail.quad(spot(s, m * 7.5, 0), spot(e, m * 7.5, 0), spot(e, m * (deck ? 7.5 : 8.6), deck ? -2.4 : -1), spot(s, m * (deck ? 7.5 : 8.6), deck ? -2.4 : -1), '#77756b');
        rail.quad(spot(s, m * 7.4, 0.5), spot(e, m * 7.4, 0.5), spot(e, m * 7.4, 0.82), spot(s, m * 7.4, 0.82), '#c3cbcd');
        if (d % 10 === 0) { const p = spot(s, m * 7.45, 0); rail.at(p[0], p[1], p[2], -R.at(s).a).box(0, 0, 0, 0.12, 0.8, 0.14, '#7e888b').box(0, 0.8, 0, 0.14, 0.14, 0.05, m < 0 ? '#ff9a3c' : '#f4f7f7').at(); }
      }
      if (deck && !this.place.towers && s % 50 === 0) { // 一般橋梁的橋墩
        const p = R.at(s), foot = this.sampleDem(p.x, p.z), tall = p.h - 2.4 - foot;
        if (tall > 3) for (const m of [-4.5, 4.5]) { const q = spot(s, m, 0); rail.cyl(q[0], foot - o.h, q[2], 1.1, tall, '#a9a79c', { n: 10 }); }
      }
    }
    const g = new THREE.BufferGeometry(); for (const [name, data, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n)); g.setIndex(idx);
    const group = new THREE.Group(); group.add(new THREE.Mesh(g, this.mat.road), new THREE.Mesh(rail.geometry(), this.mat.lit)); group.position.set(o.x, o.h, o.z);
    return group;
  }
  makeBridge() { // 金門大橋：兩座橋塔、主纜與吊索
    const R = this.route, [t0, t1] = this.place.towers, o = R.at((t0 + t1) / 2), b = new Builder(), C = '#c0452f', W = 13, TOP = 152, SIDE = 343;
    const spot = (s, side, up) => { const p = R.at(s, side); return [p.x - o.x, p.h - o.h + up, p.z - o.z]; };
    for (const t of [t0, t1]) {
      const p = R.at(t); b.at(p.x - o.x, 0, p.z - o.z, -p.a);
      const deck = p.h - o.h;
      for (const m of [-1, 1]) for (const [from, to, w] of [[-p.h, 45, 9.5], [45, 85, 8.2], [85, 120, 7], [120, TOP, 6]]) b.box(m * W, deck + from, 0, w * 0.75, to - from, w, C);
      for (const y of [38, 76, 112, 143]) b.box(0, deck + y, 0, W * 2, 8.5, 4.5, C);
      b.at();
    }
    const cable = (s) => { const mid = (t0 + t1) / 2, half = (t1 - t0) / 2; if (s < t0) return TOP * ((s - t0 + SIDE) / SIDE) ** 1.25; if (s > t1) return TOP * ((t1 + SIDE - s) / SIDE) ** 1.25; return 4 + (TOP - 4) * ((s - mid) / half) ** 2; };
    for (let s = t0 - SIDE; s < t1 + SIDE - 1; s += 15) {
      const e = Math.min(s + 15, t1 + SIDE);
      for (const m of [-1, 1]) {
        const y0 = cable(s), y1 = cable(e), x = m * W;
        b.quad(spot(s, x, y0 - 0.5), spot(e, x, y1 - 0.5), spot(e, x, y1 + 0.5), spot(s, x, y0 + 0.5), C);
        b.quad(spot(s, x, 0), spot(s + 0.25, x, 0), spot(s + 0.25, x, y0), spot(s, x, y0), C);
        b.quad(spot(s, m * 7.5, -0.1), spot(e, m * 7.5, -0.1), spot(e, x, -0.1), spot(s, x, -0.1), '#8c8a84');   // 人行道
        b.quad(spot(s, x, 1.2), spot(e, x, 1.2), spot(e, x, -7.6), spot(s, x, -7.6), C);                          // 桁架
      }
    }
    const mesh = new THREE.Mesh(b.geometry(), this.mat.lit); mesh.position.set(o.x, o.h, o.z); mesh.frustumCulled = false; return mesh;
  }

  // ---- 景點 ----
  locatePoint(lat, lon) { const [mx, my] = mercator(lon, lat), k = this.route.scale; return [(mx - this.route.origin[0]) * k, -(my - this.route.origin[1]) * k]; }
  sight(name, lat, lon, far) {
    const [x, z] = this.locatePoint(lat, lon); let best = Infinity, s = 0;
    this.route.pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < best) { best = d; s = this.route.distance(i); } });
    return { name, x, z, s, off: Math.sqrt(best), reach: far ? this.range * 1.3 : 2500 };
  }
  label(s) { // 藍底白字的牌子，遠近看起來一樣大
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = `56px ${SIGN_FONT}`; g.font = font;
    const w = Math.ceil(g.measureText(s.name).width) + 56, h = 124; c.width = w; c.height = h;
    g.fillStyle = '#1559a8'; g.strokeStyle = '#fdfefb'; g.lineWidth = 5; g.beginPath(); g.roundRect(4, 4, w - 8, 84, 16); g.fill(); g.stroke();
    g.fillStyle = '#fdfefb'; g.beginPath(); g.moveTo(w / 2 - 14, 90); g.lineTo(w / 2 + 14, 90); g.lineTo(w / 2, h - 2); g.fill();
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.name, w / 2, 48);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const m = s.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    m.center.set(0.5, 0); m.renderOrder = 5; s.ratio = w / h;
    const tall = { '台北 101': 508, 'The STRAT 高塔': 350, '巨蛋 Sphere': 112, '艾菲爾鐵塔': 330, '凱旋門': 50, '金門大橋': 230 }[s.name] ?? 25;
    m.position.set(s.x, this.sampleDem(s.x, s.z) + tall, s.z); return m;
  }
  showSights(p) {
    for (const s of this.sights) if (s.sprite) {
      const d = Math.hypot(s.x - p.x, s.z - p.z), size = Math.max(30, d) * 0.055; // 走太近就淡出，不要擋路
      s.sprite.visible = d < s.reach && d > 40; s.sprite.scale.set(size * s.ratio, size, 1); s.sprite.material.opacity = clamp((d - 40) / 80, 0, 1);
    }
  }
  /** 剛經過的景點（離路線不太遠的才算） */
  passed(from, to) { return this.sights.filter((s) => s.off < 2000 && s.s > from && s.s <= to); }

  place3d(b, lat, lon, h, turn = 0) { const [x, z] = this.locatePoint(lat, lon), m = new THREE.Mesh(b.geometry(), this.mat.lit); m.position.set(x, h - 0.5, z); m.rotation.y = turn; return m; }
  makeVegas() {
    const h = this.route.at(3000).h, tower = new Builder(), ball = new Builder(), luxor = new Builder();
    tower.cyl(0, 0, 0, 14, 245, '#e6e2d8', { top: 0.5, n: 16 }).cyl(0, 245, 0, 8, 22, '#cfc9ba', { top: 2.6, n: 20 }).cyl(0, 267, 0, 21, 16, '#4a5a66', { n: 20 }).cyl(0, 283, 0, 21, 14, '#e6e2d8', { top: 0.4, n: 20 }).cyl(0, 297, 0, 3, 53, '#c8281e', { top: 0.2, n: 8 });
    ball.ball(0, 33, 0, 78, '#3a49b8', 1, 4).ball(0, 33, 0, 78.4, '#5f78e8', 0.55, 4);
    luxor.cyl(0, 0, 0, 130, 107, '#23272b', { top: 0.01, n: 4, ry: Math.PI / 4 });
    return [this.place3d(tower, 36.1475, -115.1561, h), this.place3d(ball, 36.1208, -115.1621, h), this.place3d(luxor, 36.0955, -115.1761, h)];
  }
  makeParis() {
    const e = new Builder(), C = '#8a6a4c', arch = new Builder(), S = '#d8cbb0', turn = -this.route.at(1000).a;
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const [a, ha, c, hc, r] of [[56, 0, 33, 57, 7], [33, 57, 17, 115, 5.5], [17, 115, 6, 200, 4.5], [6, 200, 1.5, 276, 3.2]]) e.rod([x * a, ha, z * a], [x * c, hc, z * c], r, C, 6);
    e.box(0, 55, 0, 74, 6, 74, C).box(0, 113, 0, 42, 5, 42, C).box(0, 274, 0, 16, 8, 16, C).cyl(0, 282, 0, 3, 48, C, { top: 0.2, n: 6 });
    for (const m of [-1, 1]) arch.box(m * 15, 0, 0, 15, 30, 22, S);
    arch.box(0, 29, 0, 45, 20, 22, S).box(0, 36, 0, 47, 2.5, 24, '#c4b594');
    return [this.place3d(e, 48.8584, 2.2945, 33, Math.PI / 4), this.place3d(arch, 48.8738, 2.2950, this.route.at(2000).h, turn)];
  }
  makeTaipei101() {
    const [x, z] = this.locatePoint(25.03360, 121.56450);
    const b = new Builder(), G = ['#5f9a94', '#74aca4'], turn = { n: 4, ry: Math.PI / 4 };
    b.cyl(0, 0, 0, 46, 28, '#9fb0ae', { top: 0.95, ...turn }).cyl(0, 28, 0, 40, 85, G[0], { top: 0.76, ...turn });
    for (let i = 0; i < 8; i++) b.cyl(0, 113 + i * 34, 0, 38, 33, G[i % 2], { top: 1, n: 4, ry: Math.PI / 4 }).cyl(0, 113 + i * 34, 0, 30, 34, '#48807b', turn);
    b.cyl(0, 385, 0, 24, 25, G[0], { top: 0.8, ...turn }).cyl(0, 410, 0, 13, 38, G[1], { top: 0.6, ...turn }).cyl(0, 448, 0, 3, 60, '#b9c6c4', { top: 0.2, n: 6 });
    const m = new THREE.Mesh(b.geometry(), this.mat.lit); m.position.set(x, this.route.at(this.route.length).h - 0.5, z); return m;
  }

  /** 路線上某一點，換成以騎士為原點的位置與方向 */
  locate(s, side) {
    const p = this.pose, q = this.route.at(s, side), dx = q.x - p.x, dz = q.z - p.z, c = Math.cos(p.a), k = Math.sin(p.a);
    return { x: dx * c + dz * k, y: q.h - p.h, z: -dx * k + dz * c, turn: p.a - q.a, slope: this.route.slope(s) };
  }
  dispose() {
    this.gone = true; this.abort.abort(); this.group.removeFromParent();
    for (const n of [...this.nodes.values()]) this.drop(n);
    for (const s of this.sights) { s.sprite?.material.map.dispose(); s.sprite?.material.dispose(); }
    this.group.traverse((m) => { if (!m.isSprite) m.geometry?.dispose(); }); this.mat.road.dispose();
  }
}
