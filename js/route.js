// 真實路線：把 routes.js 的資料還原成每 5 公尺一點的中心線。不碰畫面，方便測試。
// 座標單位是公尺：x 向東、z 向南、h 是高度；方位 a 以北為 0、順時針為正。
import { clamp } from './control.js';
import { STEP, LEAD } from './routes.js';

const FINE = 5, EARTH = 6378137;
export const mercator = (lon, lat) => [EARTH * lon * Math.PI / 180, EARTH * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];

function blur(list, n) { // 移動平均，兩端縮小範圍
  return list.map((_, i) => { const r = Math.min(n, i, list.length - 1 - i); let t = 0; for (let k = i - r; k <= i + r; k++) t += list[k]; return t / (2 * r + 1); });
}

export class Route {
  constructor(place) {
    this.place = place; this.length = place.length;
    this.scale = Math.cos(place.origin[1] * Math.PI / 180); // 麥卡托座標 → 實際公尺
    this.origin = mercator(...place.origin);
    const raw = []; let e = 0, n = 0, h = 0;
    for (let i = 0; i < place.path.length; i += 3) { e += place.path[i]; n += place.path[i + 1]; h += place.path[i + 2]; raw.push([e / 10, -n / 10, h / 10]); }
    const pts = [], per = STEP / FINE;
    for (let i = 0; i < raw.length - 1; i++) for (let k = 0; k < per; k++) { // Catmull-Rom 補點
      const [a, b, c, d] = [raw[Math.max(0, i - 1)], raw[i], raw[i + 1], raw[Math.min(raw.length - 1, i + 2)]], t = k / per;
      pts.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
    this.pts = pts;
    let last = 0; const head = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)];
      let a = Math.atan2(q[0] - p[0], p[1] - q[1]); if (i) a += Math.round((last - a) / (2 * Math.PI)) * 2 * Math.PI; head.push(last = a);
    }
    this.head = blur(head, 2);
    this.bend = blur(this.head.map((_, i) => { const p = Math.max(0, i - 1), q = Math.min(head.length - 1, i + 1); return (this.head[q] - this.head[p]) / ((q - p) * FINE); }), 4);
    this.steep = blur(pts.map((_, i) => { const p = Math.max(0, i - 1), q = Math.min(pts.length - 1, i + 1); return (pts[q][2] - pts[p][2]) / ((q - p) * FINE); }), 4);
  }
  #lerp(list, s) { const t = clamp((s + LEAD) / FINE, 0, list.length - 1.001), i = Math.floor(t); return list[i] + (list[i + 1] - list[i]) * (t - i); }
  /** 路線上 s 公尺、往右偏 side 公尺的位置 */
  at(s, side = 0) {
    const t = clamp((s + LEAD) / FINE, 0, this.pts.length - 1.001), i = Math.floor(t), f = t - i, p = this.pts[i], q = this.pts[i + 1], a = this.#lerp(this.head, s);
    return { x: p[0] + (q[0] - p[0]) * f + Math.cos(a) * side, z: p[1] + (q[1] - p[1]) * f + Math.sin(a) * side, h: p[2] + (q[2] - p[2]) * f, a };
  }
  slope(s) { return Math.atan(this.#lerp(this.steep, s)); }
  /** 遊戲用的彎度（曲率的一半）；真實彎道可能很急，離心力設上限才抵得住 */
  curveAt(s) { return clamp(this.#lerp(this.bend, s) / 2, -0.0034, 0.0034); }
  /** 前方一小段最急的彎能安全騎多快；grip 是可承受的側向加速度 */
  safeSpeed(s, grip) { return Math.sqrt(grip / Math.max(1e-4, ...[0, 12, 24, 36].map((d) => Math.abs(this.#lerp(this.bend, s + d))))); }
  onDeck(s, margin = 0) { return (this.place.decks ?? []).some(([a, b]) => s > a - margin && s < b + margin); }
  /** 第 i 個細點的里程 */
  distance(i) { return i * FINE - LEAD; }
}
