// 四種場景的路段樣板。每段 SEG 公尺，沿 -z 方向延伸，路面在 y = 0。
import { Builder } from './build.js';
import { addScooter } from './models.js';

export const SEG = 40;
export const SIGN_FONT = '"WDXL Lubrifont TC", "PingFang TC", "Noto Sans TC", sans-serif';
export const SIGNS_TALL = ['牛肉麵', '珍珠奶茶', '機車行', '眼鏡行', '早餐店', '五金行', '滷肉飯', '西藥房', '鹽酥雞', '理髮廳', '豆花', '臭豆腐', '洗衣店', '卡拉OK', '鎖匙刻印', '旅社'];
export const SIGNS_WIDE = ['阿明機車行', '好味小吃部', '老街豆花', '金興五金', '美美早餐店', '大發水果行', '福記茶行', '海景咖啡', '蚵仔煎', '蔥油餅', '地瓜球', '木瓜牛奶', '東海岸公路', '茶山 3 公里', '前方彎道', '安全帽要戴好'];
const PLATE = [['#c8281e', '#fff4d6'], ['#ffd21f', '#b3201a'], ['#f7f3e6', '#c8281e'], ['#00754a', '#ffffff'], ['#1c4f9c', '#ffffff'], ['#f7f3e6', '#16407f'], ['#ef7a1a', '#fffbe8'], ['#ffffff', '#1d6b43']];

/** 招牌貼圖：上半 16 直式，下半 4×4 橫式 */
export function drawSigns(canvas) {
  canvas.width = 2048; canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const plate = (x, y, w, h, [bg, ink]) => {
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    c.strokeStyle = ink; c.lineWidth = 5; c.strokeRect(x + 9, y + 9, w - 18, h - 18); c.fillStyle = ink;
  };
  SIGNS_TALL.forEach((text, i) => {
    plate(i * 128, 0, 128, 512, PLATE[i % 8]);
    const glyphs = text.endsWith('OK') ? ['卡', '拉', 'OK'] : [...text], step = 470 / glyphs.length;
    c.font = `${Math.min(100, step * 0.95)}px ${SIGN_FONT}`;
    glyphs.forEach((g, k) => c.fillText(g, i * 128 + 64, 21 + step * (k + 0.5), 104));
  });
  SIGNS_WIDE.forEach((text, i) => {
    const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 128;
    plate(x, y, 512, 128, i >= 12 ? PLATE[3] : PLATE[(i * 3 + 1) % 8]);
    c.font = `88px ${SIGN_FONT}`; c.fillText(text, x + 256, y + 68, 470);
  });
}
const tallUV = (i) => [i / 16, 0.5, (i + 1) / 16, 1];
const wideUV = (i) => { const x = i % 4, y = Math.floor(i / 4); return [x / 4, 0.5 - (y + 1) / 8, (x + 1) / 4, 0.5 - y / 8]; };

/** 柏油路貼圖，寬 15 公尺、長 SEG 公尺 */
export function drawRoad(canvas) {
  const W = canvas.width = 1024, H = canvas.height = 2048, c = canvas.getContext('2d');
  const mx = W / 15, my = H / SEG, X = (m) => W / 2 + m * mx;
  c.fillStyle = '#4b4e52'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 26000; i++) { const v = 60 + Math.random() * 50; c.fillStyle = `rgba(${v},${v + 2},${v + 5},.35)`; c.fillRect(Math.random() * W, Math.random() * H, 2, 4); }
  for (const l of [-5.25, -1.75, 1.75, 5.25]) for (const s of [-0.75, 0.75]) { // 輪胎痕
    const g = c.createLinearGradient(X(l + s) - 24, 0, X(l + s) + 24, 0); g.addColorStop(0, 'rgba(20,22,25,0)'); g.addColorStop(0.5, 'rgba(20,22,25,.28)'); g.addColorStop(1, 'rgba(20,22,25,0)');
    c.fillStyle = g; c.fillRect(X(l + s) - 24, 0, 48, H);
  }
  c.fillStyle = 'rgba(34,36,40,.75)'; c.fillRect(X(-3.1), 5 * my, 2.6 * mx, 7 * my); c.fillRect(X(3.9), 24 * my, 1.2 * mx, 11 * my); // 補丁
  c.fillStyle = '#f2f1ea';
  for (const x of [-3.5, 0, 3.5]) for (let z = 1; z < SEG; z += 10) c.fillRect(X(x) - 5, z * my, 10, 4 * my);
  c.fillStyle = '#f4c21b'; c.fillRect(X(-6.95), 0, 10, H); c.fillRect(X(-6.7), 0, 10, H);
  c.fillStyle = '#f2f1ea'; c.fillRect(X(6.8), 0, 10, H);
  c.save(); c.translate(X(5.15), 15 * my); c.scale(1, 2.6 * my / mx * 0.9); // 路面「慢」字
  c.font = `${2 * mx}px ${SIGN_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(242,241,234,.9)'; c.fillText('慢', 0, 0); c.restore();
  for (const [x, z] of [[-4.6, 31], [2.4, 9]]) { c.save(); c.translate(X(x), z * my); c.scale(1, my / mx); c.beginPath(); c.arc(0, 0, 0.42 * mx, 0, 7); c.fillStyle = '#33363a'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#6b6f73'; c.stroke(); c.restore(); }
}

const rng = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

class Segment {
  constructor(seed) { this.r = rng(seed); this.lit = new Builder(); this.glow = new Builder(); this.sign = new Builder(); }
  one(list) { return list[Math.floor(this.r() * list.length)]; }
  between(a, b) { return a + this.r() * (b - a); }
  /** 正對騎士（也看得到背面）的招牌 */
  facing(x, y, z, w, h, uv, tone = '#ffffff') {
    this.lit.box(x, y, z, w + 0.1, h + 0.1, 0.16, '#3a3d40');
    this.sign.quad([x - w / 2, y + 0.05, z + 0.1], [x + w / 2, y + 0.05, z + 0.1], [x + w / 2, y + h + 0.05, z + 0.1], [x - w / 2, y + h + 0.05, z + 0.1], tone, uv);
    this.sign.quad([x + w / 2, y + 0.05, z - 0.1], [x - w / 2, y + 0.05, z - 0.1], [x - w / 2, y + h + 0.05, z - 0.1], [x + w / 2, y + h + 0.05, z - 0.1], tone, uv);
  }
  /** 貼在牆上、面向馬路的橫招牌；side = ±1 */
  wall(side, x, y, z, w, h, uv, tone = '#ffffff') {
    const e = z + (side > 0 ? -w / 2 : w / 2), f = z + (side > 0 ? w / 2 : -w / 2);
    this.sign.quad([x, y, e], [x, y, f], [x, y + h, f], [x, y + h, e], tone, uv);
  }
  lamp(side, z, tone = '#fff0c4') {
    const x = side * 7.7;
    this.lit.cyl(x, 0, z, 0.09, 6.6, '#7e8788', { n: 7, top: 0.6 }).rod([x, 6.5, z], [x - side * 1.9, 6.9, z], 0.05, '#7e8788');
    this.glow.box(x - side * 2, 6.82, z, 0.75, 0.1, 0.3, tone);
  }
  pole(side, z) { // 電線桿與電線
    const x = side * 8.9;
    this.lit.cyl(x, 0, z, 0.17, 9.4, '#9a968c', { n: 8, top: 0.7 }).box(x, 8.6, z, 1.9, 0.12, 0.12, '#6d6a62').box(x, 7.9, z, 1.5, 0.12, 0.12, '#6d6a62');
    this.lit.cyl(x - side * 0.42, 6.7, z, 0.28, 0.85, '#8b9494', { n: 10 });
    for (let k = 0; k < 6; k++) this.glow.box(x, 0.5 + k * 0.28, z, 0.38, 0.28, 0.38, k % 2 ? '#26241f' : '#c99e22');
    for (const dx of [-0.85, 0.85, -0.5]) for (let i = 0; i < 8; i++) {
      const sag = (t) => 8.66 - 1.1 * 4 * t * (1 - t);
      this.lit.rod([x + dx, sag(i / 8), z - i * 5], [x + dx, sag((i + 1) / 8), z - (i + 1) * 5], 0.022, '#22262a', 4);
    }
  }
  house(side, z, w, floors, night) {
    const { lit, glow } = this, face = 9.6, X = (d) => side * (face + d), H = 3.05, zc = z - w / 2, top = 3.5 + (floors - 1) * H;
    const wall = this.one(['#cfc6b4', '#b9b2a6', '#d7cdb9', '#a8b3b0', '#c5a78f', '#9fa9ac', '#d9d4c8']);
    const trim = this.one(['#8f8678', '#7d8583', '#a3664b', '#6f7b78']);
    lit.box(X(6), 3.4, zc, 12, top - 3.4, w - 0.12, wall);                      // 二樓以上
    lit.box(X(7.2), 0, zc, 9.6, 3.4, w - 0.12, trim);                            // 退縮的騎樓店面
    for (const e of [0.35, w - 0.35]) lit.box(X(0.35), 0.14, z - e, 0.6, 3.3, 0.55, wall);
    // 店面：亮著的室內或鐵捲門
    if (this.r() < (night ? 0.95 : 0.78)) {
      glow.box(X(2.3), 0.3, zc, 0.1, 2.5, w - 1.3, this.one(['#ffe2a0', '#fff1cf', '#ffd58a', '#e6f2dc']));
      for (let i = 0; i < 4; i++) lit.box(X(1.9), 0.16, z - 1.1 - i * (w - 2) / 3.4, 0.55, this.between(0.5, 1.7), 0.7, this.one(['#a33b2b', '#d6b04a', '#4d7f68', '#e8e2d2', '#39637f', '#5a4636']));
    } else { lit.box(X(2.3), 0.16, zc, 0.1, 2.8, w - 0.9, '#8d9693'); for (let i = 1; i < 6; i++) lit.box(X(2.22), 0.16 + i * 0.45, zc, 0.06, 0.05, w - 0.9, '#6d7674'); }
    this.wall(side, X(-0.12), 3.05, zc, w - 0.5, 1.05, wideUV(Math.floor(this.r() * 12)), night ? '#ffffff' : '#ece4d8');
    lit.box(X(0.02), 3, zc, 0.24, 1.15, w - 0.4, '#4a4d50');
    // 窗戶、鐵窗、冷氣
    const cols = Math.max(2, Math.round(w / 2.3));
    for (let f = 1; f < floors; f++) {
      const y = 3.5 + (f - 1) * H + (f === 1 ? 0.9 : 0.75);
      lit.box(X(-0.05), y - 0.45, zc, 0.35, 0.16, w - 0.12, trim);
      for (let i = 0; i < cols; i++) {
        const wz = z - (i + 0.5) * (w / cols), ww = (w / cols) * 0.68, on = this.r() < (night ? 0.5 : 0.34);
        (on ? glow : lit).box(X(-0.02), y, wz, 0.12, 1.5, ww, on ? this.one(['#ffd98f', '#fff0c8', '#ffc46b', '#d9efe4']) : '#33424c');
        lit.box(X(-0.08), y + 0.72, wz, 0.08, 0.06, ww, trim).box(X(-0.08), y, wz, 0.08, 1.5, 0.06, trim);
        const extra = this.r();
        if (extra < 0.3) { lit.box(X(-0.3), y - 0.38, wz, 0.5, 0.42, 0.8, '#dfe0da'); lit.box(X(-0.56), y - 0.3, wz, 0.03, 0.28, 0.5, '#6d7674'); }
        else if (extra < 0.55) { for (let k = 0; k < 5; k++) lit.box(X(-0.5), y - 0.1, wz - ww / 2 + k * ww / 4, 0.04, 1.6, 0.04, '#7a8685'); lit.box(X(-0.28), y - 0.14, wz, 0.5, 0.06, ww, '#7a8685').box(X(-0.28), y + 1.5, wz, 0.56, 0.06, ww + 0.1, this.one(['#3f8f6b', '#c8553d', '#6f9db0'])); }
      }
    }
    // 頂樓：女兒牆、鐵皮加蓋、水塔
    lit.box(X(0.1), top, zc, 0.22, 0.7, w - 0.12, trim);
    if (this.r() < 0.6) {
      const tin = this.one(['#3f8f6b', '#3b7fa6', '#b5523a', '#8fa5a3']);
      lit.box(X(5), top, zc, 6.5, 2.2, w - 0.8, '#a9b1ae').box(X(5), top + 2.2, zc, 7.6, 0.14, w - 0.2, tin, 0, 0, side * 0.09);
      for (let i = 0; i < w - 1; i++) lit.box(X(5), top + 2.3, z - 0.6 - i, 7.6, 0.07, 0.1, tin, 0, 0, side * 0.09);
    }
    if (this.r() < 0.75) { const tz = z - this.between(1.5, w - 1.5); lit.box(X(1.8), top, tz, 1.3, 1.1, 1.3, '#6d7674').cyl(X(1.8), top + 1.1, tz, 0.68, 1.5, '#d5dcdc', { n: 14 }).ball(X(1.8), top + 2.6, tz, 0.67, '#c3cccc', 0.35); }
    // 伸出來的直招牌
    if (floors > 2 && this.r() < 0.88) {
      const h = Math.min(top - 4.6, this.between(3.4, 5.6)), y = 4.5 + this.r() * Math.max(0, top - 4.6 - h), sw = h / 4;
      this.facing(X(-0.35 - sw / 2), y, z - this.between(0.6, w - 0.6), sw, h, tallUV(Math.floor(this.r() * 16)), night ? '#ffffff' : '#f3ebdf');
    }
  }
  sidewalk() {
    for (const s of [-1, 1]) {
      this.lit.box(s * 7.16, 0, -SEG / 2, 0.22, 0.17, SEG, '#c9c6bb');
      for (let i = 0; i < 10; i++) this.lit.box(s * 9.8, 0, -i * 4 - 2, 5.1, 0.14, 4, i % 2 ? '#8f8a80' : '#99948a');
    }
  }
  parked(side, z, n) {
    for (let i = 0; i < n; i++) { const b = new Builder(); addScooter(b, null, this.one(['#c6402f', '#e6e4da', '#3f6f96', '#5b6165', '#7fb0a5', '#e0b23b'])); this.stamp(b, side * 8.35, 0.14, z - i * 0.95, side * (Math.PI / 2 - 0.3)); }
  }
  /** 把另一個 Builder 的內容搬進 lit */
  stamp(src, x, y, z, ry = 0) {
    const L = this.lit, base = L.pos.length / 3, c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < src.pos.length; i += 3) {
      const [a, b, d] = [src.pos[i], src.pos[i + 1], src.pos[i + 2]], [p, q, r] = [src.nor[i], src.nor[i + 1], src.nor[i + 2]];
      L.pos.push(a * c + d * s + x, b + y, -a * s + d * c + z); L.nor.push(p * c + r * s, q, -p * s + r * c);
    }
    L.col.push(...src.col); L.uv.push(...src.uv); for (const i of src.idx) L.idx.push(base + i);
  }
  tree(x, z, s = 1, tone = ['#3f6b3a', '#4f7d42', '#35603a']) {
    this.lit.cyl(x, 0, z, 0.2 * s, 2.6 * s, '#5d4a39', { n: 6, top: 0.7 });
    for (let i = 0; i < 4; i++) this.lit.ball(x + this.between(-0.9, 0.9) * s, (3 + this.r() * 1.4) * s, z + this.between(-0.9, 0.9) * s, this.between(1, 1.5) * s, this.one(tone), 0.8);
  }
  palm(x, y, z, h) { // 檳榔樹
    this.lit.cyl(x, y, z, 0.13, h, '#a7a38f', { n: 6, top: 0.7 }).cyl(x, y + h, z, 0.12, 0.9, '#6f9a50', { n: 6 });
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + x; this.lit.add(LEAF(), x + Math.cos(a) * 0.95, y + h + 1.02, z + Math.sin(a) * 0.95, 2, 0.05, 0.42, i % 2 ? '#4c7d3c' : '#5d9147', 0, -a, -0.32); }
  }
  /** 起伏地形；f(x, t) 高度，t 沿路 0..1 且前後段必須相接 */
  land(xs, f, tone) {
    const n = 10;
    for (let j = 0; j < n; j++) for (let i = 0; i < xs.length - 1; i++) {
      const p = (a, t) => [xs[a], f(xs[a], t), -t * SEG], t0 = j / n, t1 = (j + 1) / n;
      const y = f(xs[i], t0);
      xs[1] > xs[0] ? this.lit.quad(p(i, t0), p(i + 1, t0), p(i + 1, t1), p(i, t1), tone(y, i, j)) : this.lit.quad(p(i + 1, t0), p(i, t0), p(i, t1), p(i + 1, t1), tone(y, i, j));
    }
  }
}
const LEAF = (() => { let g; return () => g ??= (() => { const b = new Builder(); b.box(0, -0.5, 0, 1, 1, 1, '#fff'); return b.geometry(); })(); })();
const wave = (t, k, p) => Math.sin(2 * Math.PI * (k * t + p));

function city(seed, night) {
  const g = new Segment(seed); g.sidewalk();
  for (const side of [-1, 1]) {
    let z = 0;
    while (z > -SEG + 0.1) {
      let w = Math.min(SEG + z, g.one([6, 7, 8, 9, 10])); if (SEG + z - w < 5) w = SEG + z;
      if (!night && seed % 3 === 1 && side === 1 && z === 0) { temple(g, side, -7); z -= 15; continue; }
      g.house(side, z, w, Math.floor(g.between(3, 6.9)), night); z -= w;
    }
    g.parked(side, -4 - g.r() * 5, 3 + Math.floor(g.r() * 5)); if (g.r() < 0.7) g.parked(side, -22 - g.r() * 6, 4);
  }
  g.pole(seed % 2 ? 1 : -1, 0); g.lamp(1, -12); g.lamp(-1, -32);
  if (night) { // 跨街燈籠與攤車
    for (const z of [-6, -19.5, -33]) for (let i = 0; i <= 12; i++) {
      const x = -9 + i * 1.5, y = 6.9 - 1.1 * (1 - (x / 9) ** 2);
      if (i < 12) { const x2 = x + 1.5; g.lit.rod([x, y + 0.4, z], [x2, 7.3 - 1.1 * (1 - (x2 / 9) ** 2), z], 0.02, '#2a2320', 4); }
      g.glow.ball(x, y, z, 0.32, i % 3 === 1 ? '#ffb340' : '#ff4a2e', 0.85).cyl(x, y - 0.42, z, 0.1, 0.14, '#ffd36b', { n: 6 });
    }
    for (const side of [-1, 1]) for (const z of [-14, -27]) stall(g, side, z);
  } else if (seed % 2) { // 路口綠底路牌
    g.lit.cyl(8.1, 0, -20, 0.14, 7, '#87908f', { n: 8 }).rod([8.1, 6.6, -20], [1, 6.6, -20], 0.09, '#87908f');
    g.facing(3.6, 5.6, -19.8, 4.8, 1.2, wideUV(12 + seed % 4));
  } else for (const z of [-16, -26]) for (const s of [-1, 1]) g.tree(s * 8.6, z, 0.8);
  return g;
}
function temple(g, side, z) {
  const X = (d) => side * (9.8 + d);
  g.lit.box(X(6), 0.1, z, 11, 0.6, 14, '#a9a297').box(X(6.5), 0.7, z, 8, 4.4, 11.6, '#b23a28');
  for (let i = 0; i < 5; i++) { g.lit.cyl(X(1.4), 0.7, z - 5 + i * 2.5, 0.3, 4.4, '#c9402b', { n: 10 }); g.glow.ball(X(1), 4.2, z - 3.75 + i * 2.5, i < 4 ? 0.42 : 0.01, '#ff6a35', 1.15); }
  g.glow.box(X(2.4), 0.8, z, 0.1, 3.3, 3.4, '#ffcf73'); g.wall(side, X(1), 4.5, z, 4.4, 1.05, wideUV(6));
  for (const [y, w, d, dx] of [[5.1, 12, 15, 5], [7.4, 8, 10.5, 6]]) {
    for (const s of [-1, 1]) g.lit.box(X(dx) + s * w * 0.24, y + 0.5, z, w * 0.56, 0.3, d, '#e08a2b', 0, 0, -s * 0.42);
    g.lit.box(X(dx), y + 1.7, z, 0.5, 0.5, d + 0.3, '#3b8f73');
    for (const s of [-1, 1]) g.lit.box(X(dx), y + 1.85, z + s * d * 0.48, 0.35, 0.35, 2.4, '#d8432c', s * 0.55).ball(X(dx), y + 2.5, z + s * (d * 0.48 + 1), 0.36, '#ffd21f');
    g.lit.box(X(dx + 0.4), y - 0.4, z, w * 0.72, 1.1, d * 0.8, '#c65a35');
  }
  g.lit.cyl(X(-0.4), 0.2, z, 0.55, 0.9, '#c79a3b', { n: 12, top: 1.3 });
}
function stall(g, side, z) {
  const x = side * 8.4, top = g.one(['#d8432c', '#ffd21f', '#2f8a5b', '#ef7a1a']);
  g.lit.box(x, 0.2, z, 1.3, 0.9, 2.6, '#c9cfcd'); g.glow.box(x - side * 0.67, 0.3, z, 0.03, 0.65, 2.4, '#ffe6b0').box(x, 2.25, z, 1.3, 0.05, 2.6, '#fff0c8');
  for (const a of [-1.2, 1.2]) for (const b of [-0.6, 0.6]) g.lit.cyl(x + b, 0.2, z + a, 0.03, 2.2, '#7e8788', { n: 5 });
  for (let i = 0; i < 6; i++) g.lit.box(x, 2.4, z - 1.4 + i * 0.56, 1.9, 0.1, 0.56, i % 2 ? '#fff7e3' : top, 0, 0, side * 0.14);
  for (let i = 0; i < 6; i++) g.lit.box(x + (i % 2 ? 0.25 : -0.25), 1.1, z - 1 + i * 0.4, 0.34, 0.22, 0.3, g.one(['#d9772b', '#7fae4b', '#c43d2f', '#e7c55a']));
}
function coast(seed) {
  const g = new Segment(seed), p = 0; // p 固定：讓相鄰路段的山壁接得起來
  const cliff = (x, t) => { const d = Math.max(0, x - 9); return Math.min(38, d * 1.5) * (1 + 0.16 * wave(t, 1, p) + 0.09 * wave(t, 2, 0.2)) + (d > 0 ? 0.9 * wave(t, 3, x * 0.07) : 0); };
  g.land([7, 9, 10.5, 13, 17, 23, 31, 42, 60], cliff, (y, i) => i === 0 ? '#8b8d78' : g.r() < 0.18 ? '#a89c86' : g.one(y < 7 ? ['#8f8573', '#9c917d', '#7f8a5e'] : ['#5d8248', '#6d9150', '#4f7541', '#7c9a57']));
  g.land([-7, -9, -11, -15, -24], (x) => x > -8 ? 0 : x > -10 ? -0.2 : x > -13 ? -2.6 : x > -20 ? -5 : -7, (y, i) => ['#b5b09f', '#8d8a70', '#8f8573', '#7a7468'][i]);
  for (let i = 0; i < 8; i++) g.quadSea(-14 - i * 34, -48 - i * 34, i);
  for (let i = 0; i < 26; i++) { const x = -20 - g.r() ** 1.6 * 190; g.glow.box(x, -4.45, -g.r() * SEG, 0.8 + g.r() * 3.5, 0.03, 0.14 + g.r() * 0.2, i % 3 ? '#e9fbf6' : '#fff3cf'); }
  for (let i = 0; i < 4; i++) g.glow.box(-15.4 - g.r() * 1.4, -4.4, -i * 10 - 5, 1.1, 0.05, 9.6, '#f4fffb', 0, g.between(-0.06, 0.06));
  for (let i = 0; i < 7; i++) { // 消波塊
    const x = -13.4 - g.r() * 1.8, z = -i * 5.7 - 2;
    for (let k = 0; k < 4; k++) g.lit.rod([x, -3.6, z], [x + Math.cos(k * 2.1 + i) * 1.4, -3.6 + (k === 3 ? 1.7 : -0.7), z + Math.sin(k * 2.1 + i) * 1.4], 0.42, k % 2 ? '#a9aaa3' : '#989a93', 6);
  }
  for (let i = 0; i < 10; i++) g.lit.box(-7.7, 0, -i * 4 - 2, 0.16, 0.95, 0.16, '#e9e7dd').box(-7.6, 0.85, -i * 4 - 2, 0.1, 0.12, 0.1, '#e8472b');
  g.lit.box(-7.62, 0.5, -SEG / 2, 0.08, 0.3, SEG, '#d5d9d6');
  for (let i = 0; i < 5; i++) { const z = -g.r() * SEG; g.lit.ball(9.6 + g.r(), 0.35, z, 0.5 + g.r() * 0.6, g.one(['#567a42', '#6d9150', '#9c917d']), 0.75); }
  if (seed % 3 === 0) { g.lit.cyl(8.2, 0, -14, 0.08, 3.6, '#87908f', { n: 7 }).cyl(9.9, 0, -14, 0.08, 3.6, '#87908f', { n: 7 }); g.facing(9, 2.5, -13.8, 4, 1, wideUV(seed % 2 ? 12 : 14)); }
  if (seed % 3 === 1) { // 海上岩礁
    const x = -56, z = -20; g.lit.ball(x, -3, z, 8, '#7d7362', 1.1).ball(x + 6, -4, z + 4, 5, '#8f8573').ball(x - 1, 4.4, z, 5, '#5d8248', 0.5).ball(x - 9, -4, z - 3, 3.4, '#7d7362', 1.3);
    g.palm(8.6, 0, -30, 5.5);
  }
  if (seed % 3 === 2) for (const z of [-8, -24]) { g.lit.cyl(-9.4, -1, z, 0.2, 2.8, '#7a664e', { n: 6 }); for (let k = 0; k < 11; k++) g.lit.box(-9.4 + Math.cos(k * 0.57) * 0.7, 1.9, z + Math.sin(k * 0.57) * 0.7, 1.7, 0.06, 0.16, k % 2 ? '#5f8b4b' : '#76a055', 0, -k * 0.57, k % 2 ? 0.5 : -0.2); }
  g.lamp(1, -34);
  return g;
}
Segment.prototype.quadSea = function (a, b, i) {
  const tone = ['#4fb5bd', '#36a0b2', '#2a8fa9', '#2786a4', '#2a82a2', '#3189a6', '#3d93ac', '#4a9db2'][i];
  for (let j = 0; j < 4; j++) this.lit.quad([b, -4.5, -j * 10], [a, -4.5, -j * 10], [a, -4.5, -j * 10 - 10], [b, -4.5, -j * 10 - 10], tone);
};
function tea(seed) {
  const g = new Segment(seed);
  const up = (x, t) => { const d = Math.max(0, x - 8.4); return Math.min(30, d * 0.52) * (1 + 0.22 * wave(t, 1, 0.1)); };
  const down = (x, t) => { const d = Math.max(0, -x - 9); return -Math.min(16, d * 0.42) * (1 + 0.18 * wave(t, 1, 0.55)); };
  g.land([7, 8.4, 12, 17, 23, 31, 42, 62], up, (y, i) => i === 0 ? '#8f8a6a' : g.one(['#7d8a4c', '#8a8f55', '#748348']));
  g.land([-7, -9, -13, -19, -28, -42, -64], down, (y, i) => i === 0 ? '#8f8a6a' : g.one(['#7d8a4c', '#6f8147', '#86904f']));
  // 一行一行沿著等高線的茶樹
  for (const [f, x0, dir, rows] of [[up, 10, 1, 13], [down, -11, -1, 11]]) for (let r = 0; r < rows; r++) for (let j = 0; j < 8; j++) {
    const x = x0 + dir * r * (1.9 + r * 0.05), t = (j + 0.5) / 8;
    if (Math.abs(x) > 24 && (seed + r) % 5 === 0) continue;
    g.lit.box(x, f(x, t) - 0.25, -t * SEG, 1.15, 1.1, SEG / 8 + 0.15, g.one(['#3f7a3a', '#4a8740', '#5a9446', '#46803c']), Math.atan2(f(x, t + 0.05) - f(x, t - 0.05), SEG * 0.1));
  }
  for (let i = 0; i < 4; i++) { const s = g.r() < 0.5 ? 1 : -1, x = s * g.between(9.2, 26), t = g.r(); g.palm(x, (s > 0 ? up : down)(x, t), -t * SEG, g.between(6, 9)); }
  for (let i = 0; i < 6; i++) { // 柳杉
    const s = g.r() < 0.6 ? 1 : -1, x = s * g.between(28, 46), t = g.r(), y = (s > 0 ? up : down)(x, t), h = g.between(7, 12);
    g.lit.cyl(x, y, -t * SEG, 0.3, h * 0.4, '#5b4836', { n: 6 }); for (let k = 0; k < 3; k++) g.lit.cyl(x, y + h * (0.22 + k * 0.24), -t * SEG, 2.3 - k * 0.55, h * 0.36, ['#2f5a3c', '#376745', '#40734c'][k], { top: 0.05, n: 8 });
  }
  for (const s of [-1, 1]) g.lit.box(s * 7.25, 0, -SEG / 2, 0.35, 0.35, SEG, '#b3ad9b');
  for (let i = 0; i < 10; i++) g.lit.box(-7.25, 0.35, -i * 4 - 2, 0.36, 0.4, 1.2, i % 2 ? '#f3efe0' : '#e8b92c');
  if (seed % 3 === 0) { // 茶行
    g.lit.box(12.6, 0, -18, 6.4, 3.2, 9, '#c9b594').box(12.4, 3.1, -18, 8, 0.2, 10, '#a9472f', 0, 0, 0.14); g.glow.box(9.36, 0.5, -18, 0.06, 2, 6, '#ffe2a0');
    for (let i = 0; i < 5; i++) g.glow.ball(9.0, 2.75, -14.4 - i * 1.8, 0.3, '#ff5a35', 0.9); g.wall(1, 9.2, 3.2, -18, 5, 1.1, wideUV(6)); g.lit.box(9.5, 3.1, -18, 0.3, 1.3, 5.3, '#4a4d50');
  }
  if (seed % 3 === 1) { g.lit.cyl(8.1, 0, -15, 0.08, 3.5, '#87908f', { n: 7 }).cyl(9.8, 0, -15, 0.08, 3.5, '#87908f', { n: 7 }); g.facing(8.95, 2.4, -14.8, 4, 1, wideUV(13)); }
  g.pole(1, 0);
  return g;
}
export const SEGMENTS = {
  city: () => [1, 2, 3, 4, 5].map((s) => city(s, false)), night: () => [11, 12, 13, 14].map((s) => city(s, true)),
  coast: () => [3, 4, 5, 6].map(coast), tea: () => [3, 4, 5, 7].map(tea),
};

/** 天空、霧、燈光。rim 是遠山高度，左右可以不同（海岸只有右邊有山）。 */
export const LOOKS = {
  city: { top: '#2b6f8f', mid: '#f0a07c', low: '#ffd9a3', fog: '#e0a886', sky: '#ffd9c0', ground: '#7a6a68', hemi: 1.9, sun: '#ffb070', power: 1.9, dir: [-0.5, 0.35, 0.5], disc: [0.28, 0.1, -1], rimL: 0.09, rimR: 0.11, rim: '#b9786c', sign: 1 },
  coast: { top: '#1a7cc2', mid: '#7cc9ea', low: '#f4f6df', fog: '#c3e4e6', sky: '#e2f4ff', ground: '#8e8a70', hemi: 2.1, sun: '#fff1cf', power: 2.4, dir: [-0.6, 0.8, 0.3], disc: [-0.5, 0.42, -1], rimL: -0.02, rimR: 0.2, rim: '#7fa9a4', sign: 0.95 },
  tea: { top: '#5fa9b5', mid: '#bfe0d2', low: '#f6f5dc', fog: '#d6e6d3', sky: '#f2fbef', ground: '#7c8558', hemi: 2.1, sun: '#fff3cf', power: 1.8, dir: [0.5, 0.8, 0.2], disc: [0.5, 0.36, -1], rimL: 0.12, rimR: 0.2, rim: '#8fb8a4', sign: 0.95 },
  night: { top: '#0a1a2e', mid: '#1f3a4c', low: '#8a4a3a', fog: '#3a2f36', sky: '#8fa6c4', ground: '#5a3b30', hemi: 1.15, sun: '#ff9a5a', power: 0.9, dir: [0.2, 1, 0.4], disc: [-0.35, 0.5, -1], rimL: 0.07, rimR: 0.08, rim: '#1a2b38', sign: 1.1 },
};
