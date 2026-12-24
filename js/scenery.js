// 海岸公路的路段樣板。每段 SEG 公尺，沿 -z 方向延伸，路面在 y = 0；左邊是海，右邊是山。
import { Builder } from './build.js';

export const SEG = 40;
export const SIGN_FONT = '"WDXL Lubrifont TC", "PingFang TC", "Noto Sans TC", sans-serif';
const TALL = ['海鮮', '衝浪', '民宿', '釣具', '海產粥', '烤魷魚', '刨冰', '咖啡'];
const WIDE = ['阿海海產店', '現撈仔', '海角咖啡', '衝浪教學', '大碗公刨冰', '討海人小吃', '海景民宿', '港邊釣具', '前方彎道', '小心落石', '減速慢行', '觀景台', '花蓮 60 公里', '台東 108 公里', '燈塔 2 公里', '沙灘入口'];
export const SIGN_TEXT = [...TALL, ...WIDE].join('') + '慢';
const PLATE = [['#c8281e', '#fff4d6'], ['#1c4f9c', '#ffffff'], ['#f7f3e6', '#16407f'], ['#ffd21f', '#17211d'], ['#ffffff', '#c8281e'], ['#ef7a1a', '#fffbe8'], ['#2c8fa3', '#ffffff'], ['#f7f3e6', '#1d6b43']];
const GREEN = ['#00754a', '#ffffff'], WARN = ['#ffd21f', '#17211d'];

/** 招牌貼圖：上半 8 個直式，下半 4×4 橫式 */
export function drawSigns(canvas) {
  canvas.width = 2048; canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const plate = (x, y, w, h, [bg, ink]) => {
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    c.strokeStyle = ink; c.lineWidth = 5; c.strokeRect(x + 9, y + 9, w - 18, h - 18); c.fillStyle = ink;
  };
  TALL.forEach((text, i) => {
    plate(i * 128, 0, 128, 512, PLATE[i]);
    const step = 470 / text.length;
    c.font = `${Math.min(108, step * 0.95)}px ${SIGN_FONT}`;
    [...text].forEach((g, k) => c.fillText(g, i * 128 + 64, 21 + step * (k + 0.5), 108));
  });
  WIDE.forEach((text, i) => {
    const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 128;
    plate(x, y, 512, 128, i >= 11 ? GREEN : i >= 8 ? WARN : PLATE[(i * 3) % 8]);
    c.font = `88px ${SIGN_FONT}`; c.fillText(text, x + 256, y + 68, 470);
  });
}
const tallUV = (i) => [i / 16, 0.5, (i + 1) / 16, 1];
const wideUV = (i) => { const x = i % 4, y = Math.floor(i / 4); return [x / 4, 0.5 - (y + 1) / 8, (x + 1) / 4, 0.5 - y / 8]; };

/** 柏油路貼圖，寬 15 公尺、長 SEG 公尺 */
export function drawRoad(canvas, slow = true) {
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
  c.font = `${2 * mx}px ${SIGN_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(242,241,234,.9)'; if (slow) c.fillText('慢', 0, 0); c.restore();
  for (const [x, z] of [[-4.6, 31], [2.4, 9]]) { c.save(); c.translate(X(x), z * my); c.scale(1, my / mx); c.beginPath(); c.arc(0, 0, 0.42 * mx, 0, 7); c.fillStyle = '#33363a'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#6b6f73'; c.stroke(); c.restore(); }
}

const rng = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wave = (t, k, p) => Math.sin(2 * Math.PI * (k * t + p));
const ROCK = ['#8f8573', '#9c917d', '#7d7362', '#a89c86'], GRASS = ['#5d8248', '#6d9150', '#4f7541', '#7c9a57'];
const SEA_Y = -4.5;

class Segment {
  constructor(seed) { this.r = rng(seed); this.lit = new Builder(); this.glow = new Builder(); this.sign = new Builder(); this.glint = new Builder(); }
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

  // ---- 靠海的左邊 ----
  sea() {
    const tones = ['#4fb5bd', '#36a0b2', '#2a8fa9', '#2786a4', '#2a82a2', '#3189a6', '#3d93ac', '#4a9db2'];
    tones.forEach((tone, i) => {
      const a = -14 - i * 34, b = a - 34;
      for (let j = 0; j < 4; j++) this.lit.quad([b, SEA_Y, -j * 10], [a, SEA_Y, -j * 10], [a, SEA_Y, -j * 10 - 10], [b, SEA_Y, -j * 10 - 10], tone);
    });
    for (let i = 0; i < 44; i++) this.glint.box(-24 - this.r() ** 1.5 * 200, SEA_Y + 0.05, -this.r() * SEG, 0.8 + this.r() * 4, 0.03, 0.14 + this.r() * 0.22, '#ffffff');
  }
  rocks() { // 岩岸與消波塊
    const { lit, glint } = this;
    this.land([-7, -9, -11, -15, -24], (x) => x > -8 ? 0 : x > -10 ? -0.2 : x > -13 ? -2.6 : x > -20 ? -5 : -7, (y, i) => ['#b5b09f', '#8d8a70', '#8f8573', '#7a7468'][i]);
    for (let i = 0; i < 4; i++) glint.box(-15.4 - this.r() * 1.4, SEA_Y + 0.1, -i * 10 - 5, 1.1, 0.05, 9.6, '#ffffff', 0, this.between(-0.06, 0.06));
    for (let i = 0; i < 7; i++) {
      const x = -13.4 - this.r() * 1.8, z = -i * 5.7 - 2;
      for (let k = 0; k < 4; k++) lit.rod([x, -3.6, z], [x + Math.cos(k * 2.1 + i) * 1.4, -3.6 + (k === 3 ? 1.7 : -0.7), z + Math.sin(k * 2.1 + i) * 1.4], 0.42, k % 2 ? '#a9aaa3' : '#989a93', 6);
    }
  }
  sand() { // 沙灘與一道道白浪
    const ys = { 7: 0, 9: -0.5, 14: -2.6, 24: -3.9, 33: -4.6, 40: -5.6 };
    this.land([-7, -9, -14, -24, -33, -40], (x) => ys[-x], (y, i) => i === 0 ? '#b5b09f' : i > 2 ? '#c9a873' : this.one(['#ecd6a3', '#e7cf9a', '#f0dcae']));
    for (const [x, w] of [[-31.6, 1.1], [-36, 0.8], [-41, 1.3], [-48, 0.9]]) for (let i = 0; i < 8; i++) {
      const at = (t) => x + wave(t, 1, x * 0.13) * 1.1; const t = (i + 0.5) / 8;
      this.glint.box(at(t), SEA_Y + 0.12, -t * SEG, w, 0.12, 5.1, '#ffffff', 0, Math.atan2(at(t - 0.05) - at(t + 0.05), SEG * 0.1) * -1);
    }
    for (let i = 0; i < 3; i++) { // 陽傘與躺椅
      const x = -this.between(15, 25), z = -6 - i * 13 - this.r() * 4, y = -2.75 - (-x - 14) * 0.13, tone = this.one(['#e8472b', '#1c6fb5', '#ffd21f', '#1f9a8a']);
      this.lit.rod([x, y, z], [x + 0.2, y + 2.3, z], 0.04, '#e9e7dd', 6);
      for (let k = 0; k < 8; k++) this.lit.box(x + 0.2 + Math.cos(k * 0.785) * 0.62, y + 2.08, z + Math.sin(k * 0.785) * 0.62, 1.3, 0.06, 0.98, k % 2 ? '#fffaf0' : tone, 0, -k * 0.785, -0.32);
      this.lit.box(x + 1.4, y + 0.3, z, 0.7, 0.08, 1.5, '#fffaf0').box(x + 1.4, y + 0.36, z + 0.85, 0.7, 0.08, 0.7, '#fffaf0', -0.9);
    }
    if (this.r() < 0.7) for (let i = 0; i < 4; i++) this.lit.egg(-11.5 - i * 0.75, -0.7, -30, 0.29, 1.25, 0.05, this.one(['#ffd21f', '#1c6fb5', '#e8472b', '#fffaf0']), -0.15);
  }
  rail() {
    for (let i = 0; i < 10; i++) { this.lit.box(-7.7, 0, -i * 4 - 2, 0.16, 0.95, 0.16, '#e9e7dd'); this.glow.box(-7.6, 0.85, -i * 4 - 2, 0.1, 0.12, 0.1, '#ff5a30'); }
    this.lit.box(-7.62, 0.5, -SEG / 2, 0.08, 0.3, SEG, '#d5d9d6').box(-7.6, 0.28, -SEG / 2, 0.05, 0.08, SEG, '#aeb5b3');
  }

  // ---- 靠山的右邊 ----
  /** back 把山壁往後推出一塊平地；段首段尾一定回到同一個剖面，任何路段都能相接 */
  hill(back = 0, rise = 0) {
    this.height = (x, t) => {
      const w = smooth(0, 0.16, t) * smooth(1, 0.84, t), d = Math.max(0, x - 9 - back * w);
      return Math.min(38, d * 1.4) * (1 + rise * w + 0.14 * wave(t, 1, 0) + 0.07 * wave(t, 2, 0.2)) + (d > 0 ? 0.8 * wave(t, 3, x * 0.07) : 0);
    };
    this.land([7, 9, 10.5, 13, 17, 21, 26, 33, 43, 62], this.height, (y, i) => i === 0 ? '#8b8d78' : y < 0.4 ? this.one(['#a59f8d', '#9d9886']) : this.r() < 0.16 ? '#a89c86' : this.one(y < 7 ? [ROCK[0], ROCK[1], '#7f8a5e'] : GRASS));
    for (let i = 0; i < 4; i++) { const t = this.r(), x = this.between(9.6, 11); this.lit.ball(x, this.height(x, t) + 0.2, -t * SEG, this.between(0.4, 1), this.one(['#567a42', '#6d9150', '#9c917d']), 0.75); }
  }
  bush(x, z) { this.lit.ball(x, 0.5, z, 0.9, '#567a42', 0.8).ball(x + 0.7, 0.35, z + 0.5, 0.65, '#6d9150', 0.8); }
  road(uv, z = -14) { this.lit.cyl(8.2, 0, z, 0.08, 3.6, '#87908f', { n: 7 }).cyl(9.9, 0, z, 0.08, 3.6, '#87908f', { n: 7 }); this.facing(9.05, 2.5, z + 0.2, 4, 1, wideUV(uv)); }
  chevrons() { for (let i = 0; i < 5; i++) { const z = -4 - i * 7.5; this.lit.box(8, 0, z, 0.08, 1, 0.08, '#87908f').box(8, 1, z, 0.75, 0.95, 0.06, '#17191c'); this.glow.box(8 - 0.14, 1.42, z + 0.05, 0.5, 0.15, 0.02, '#ffd21f', 0, 0, -0.75).box(8 - 0.14, 1.38, z + 0.05, 0.5, 0.15, 0.02, '#ffd21f', 0, 0, 0.75); } }
  shop(z, w, uv, floors = 1) {
    const { lit, glow } = this, face = 10.2, H = 3.3, h = H + (floors - 1) * 3, body = this.one(['#f3efe2', '#dfe9e6', '#f0dfc3', '#cfe2ea']), trim = this.one(['#1c6fb5', '#1f8a86', '#c8472f']);
    lit.box(face + 4, 0, z, 8, h, w, body).box(face + 4, h, z, 8.6, 0.18, w + 0.6, trim);
    glow.box(face - 0.02, 0.3, z, 0.08, 2.1, w - 1.4, this.one(['#ffe2a0', '#fff1cf', '#ffd58a']));
    for (let i = 0; i < 4; i++) lit.box(face - 0.06, 0.3, z - w / 2 + 0.7 + i * (w - 1.4) / 3, 0.12, 2.1, 0.12, trim);
    for (let i = 0; i < w / 0.6 - 1; i++) lit.box(face - 0.9, 2.5, z - w / 2 + 0.6 + i * 0.6, 2, 0.08, 0.6, i % 2 ? '#fffaf0' : trim, 0, 0, 0.2);
    if (floors > 1) for (let i = 0; i < 3; i++) (this.r() < 0.6 ? glow : lit).box(face - 0.02, H + 1, z - w / 3 + i * w / 3, 0.1, 1.4, w / 5, this.r() < 0.5 ? '#ffd98f' : '#fff0c8');
    this.wall(1, face - 0.14, h - 0.35, z, w - 1, 1.15, wideUV(uv)); lit.box(face, h - 0.35, z, 0.2, 1.2, w - 0.8, '#3a3d40');
    this.facing(8.9, 1.3, z + w / 2 - 0.3, 0.85, 3.3, tallUV(Math.floor(this.r() * 8))); lit.cyl(8.9, 0, z + w / 2 - 0.3, 0.06, 1.4, '#87908f', { n: 6 });
    for (let i = 0; i < 2; i++) { const tz = z - w / 4 + i * w / 2; lit.cyl(8.8, 0, tz, 0.06, 0.72, '#7e8788', { n: 6 }).cyl(8.8, 0.72, tz, 0.5, 0.06, '#e8472b', { n: 12 }); for (const s of [-1, 1]) lit.box(8.8, 0, tz + s * 0.75, 0.34, 0.45, 0.34, '#2c7fb0'); }
  }
  boat(x, z, paint, ry) {
    const b = this.lit, g = this.glow, y = SEA_Y;
    b.at(x, y, z, ry); g.at(x, y, z, ry);
    b.box(0, 0, 0, 2.6, 1.3, 7, paint).box(0, 0.35, -4, 1.9, 1.25, 2, paint, -0.3).box(0, 1.25, -0.4, 2.8, 0.18, 7.6, '#fffaf0').box(0, 1.4, 1.2, 1.9, 1.7, 2.2, '#fffaf0').box(0, 3.1, 1.2, 2.2, 0.14, 2.7, paint);
    b.box(0, 2.1, 0.08, 1.6, 0.65, 0.06, '#2b3d49').rod([0, 3, 1.6], [0, 6.2, 1.6], 0.07, '#d5d9d6').rod([0, 5.4, 1.6], [0, 2.2, -4], 0.03, '#d5d9d6', 4);
    for (let i = 0; i < 5; i++) g.ball(0, 5 - i * 0.62, 0.8 - i * 1.02, 0.2, '#ffefb0'); // 集魚燈
    b.at(); g.at();
  }
  lighthouse(x, z) {
    const { lit, glow } = this;
    lit.ball(x, -4, z, 9, ROCK[2], 0.75).ball(x + 6, -4.4, z + 5, 5, ROCK[0], 0.8).ball(x - 7, -4.6, z - 3, 4.5, ROCK[1], 0.8).ball(x, 0.8, z, 5.5, GRASS[0], 0.4);
    for (let i = 0; i < 5; i++) lit.cyl(x, 2 + i * 2.8, z, 1.75 - i * 0.17, 2.8, i % 2 ? '#d8432c' : '#fffaf0', { top: 0.9, n: 16 });
    lit.cyl(x, 16, z, 1.7, 0.25, '#30363a', { n: 16 }).cyl(x, 18, z, 1.25, 1.1, '#d8432c', { top: 0.1, n: 14 }); glow.cyl(x, 16.25, z, 0.85, 1.75, '#fff3b0', { n: 12 });
    for (let i = 0; i < 10; i++) lit.cyl(x + Math.cos(i * 0.628) * 1.6, 16.2, z + Math.sin(i * 0.628) * 1.6, 0.04, 0.9, '#e9e7dd', { n: 4 });
    lit.box(x + 3.6, 2, z + 1.4, 3, 2.2, 3.4, '#fffaf0').box(x + 3.6, 4.2, z + 1.4, 3.5, 0.25, 3.9, '#d8432c');
  }
}
const LEAF = (() => { let g; return () => g ??= (() => { const b = new Builder(); b.box(0, -0.5, 0, 1, 1, 1, '#fff'); return b.geometry(); })(); })();

const base = (seed, { shore = 'rocks', back = 0, rise = 0, rail = true, lamp = true } = {}) => {
  const g = new Segment(seed); g.sea(); g[shore](); g.hill(back, rise);
  if (rail) g.rail(); if (lamp) g.lamp(1, -34);
  return g;
};
const VARIANTS = {
  plain: () => base(3),
  cliff: () => { const g = base(4, { rise: 0.45 }); g.road(9); return g; },
  bend: () => { const g = base(6, { rise: 0.2 }); g.chevrons(); return g; },
  sign: () => { const g = base(8); g.road(12); g.palm(9.4, 0, -28, 6); return g; },
  isle: () => { // 海上岩礁
    const g = base(5), x = -58, z = -20;
    g.lit.ball(x, -3, z, 8, ROCK[2], 1.1, 2).ball(x + 6, -4, z + 4, 5, ROCK[0]).ball(x - 1, 4.4, z, 5, GRASS[0], 0.5).ball(x - 9, -4, z - 3, 3.4, ROCK[2], 1.3).ball(x + 13, -4.4, z - 6, 2.6, ROCK[1], 1.5);
    for (let i = 0; i < 10; i++) g.glint.box(x + Math.cos(i * 0.63) * 11, SEA_Y + 0.1, z + Math.sin(i * 0.63) * 9, 5, 0.06, 0.8, '#ffffff', 0, -i * 0.63 + Math.PI / 2);
    return g;
  },
  shed: () => { // 明隧道：靠海側是一排柱子，看得到海
    const g = base(9, { rise: 0.35, lamp: false }), tone = '#b7b2a5';
    g.lit.box(1.6, 6.6, -SEG / 2, 20, 0.8, SEG, tone).box(10.4, 0, -SEG / 2, 1.4, 6.6, SEG, '#a39e91').box(-8.2, 0, -SEG / 2, 0.7, 0.7, SEG, '#c9c4b6').box(-8.3, 6, -SEG / 2, 1.1, 1.7, SEG, '#c9c4b6');
    for (let i = 0; i < 8; i++) { g.lit.box(-8.2, 0.7, -i * 5 - 2.5, 0.75, 5.9, 0.9, '#c9c4b6').box(1.4, 6.2, -i * 5 - 2.5, 18, 0.5, 0.6, '#a39e91'); g.glow.box(4.2, 6.1, -i * 5 - 5, 0.35, 0.1, 2.2, '#ffe9b0'); }
    for (let i = 0; i < 9; i++) g.lit.ball(g.between(-6, 10), 7.5, -g.r() * SEG, g.between(0.8, 1.7), g.one(GRASS), 0.5);
    return g;
  },
  town: (seed = 21) => { const g = base(seed, { back: 13 }); g.shop(-12.5, 9, seed % 4, 2); g.shop(-23, 8, 4 + seed % 4); g.bush(9.6, -31); return g; },
  town2: () => VARIANTS.town(22),
  harbor: () => { // 漁船與防波堤
    const g = base(23, { back: 6 }), paint = ['#1c6fb5', '#c8472f', '#1f8a86', '#e9b52c'];
    [[-27, -8, 0.3], [-35, -21, -0.2], [-26, -31, 0.15], [-47, -12, 0.5]].forEach(([x, z, r], i) => g.boat(x, z, paint[i], r));
    g.lit.box(-66, -5.5, -SEG / 2, 5, 3, SEG, '#aaa79c').box(-68, -2.5, -SEG / 2, 1, 1.2, SEG, '#bdb9ac'); g.palm(9.7, 0, -14, 5.5); g.road(11, -24);
    return g;
  },
  lighthouse: () => { const g = base(24); g.lighthouse(-36, -20); g.road(14, -8); return g; },
  beach: (seed = 31) => { const g = base(seed, { shore: 'sand', back: 5 }); for (const z of [-7, -19, -31]) { g.palm(-10.4 - g.r(), -1.1, z - g.r() * 3, g.between(4.5, 6.5)); if (g.r() < 0.6) g.palm(g.between(10, 13), 0, z, g.between(5, 7)); } return g; },
  beach2: () => VARIANTS.beach(32),
  surf: () => { const g = base(33, { shore: 'sand', back: 13 }); g.shop(-18, 9, 3); g.palm(9.6, 0, -8, 6); g.road(15, -32); return g; },
};
// 岬角：放在每一關的第一段，用大岩石蓋住沙灘與岩岸的接縫
const cape = (shore) => {
  const g = base(shore === 'sand' ? 41 : 42, { shore });
  for (const [x, z, r, sy] of [[-15, 0, 5, 0.75], [-22, -2, 6.5, 0.85], [-30, 1, 6, 0.7], [-38, -1, 5, 0.6], [-44, 2, 3.2, 0.8]]) g.lit.ball(x, -4.6, z, r, g.one(ROCK), sy, 2);
  g.lit.ball(-22, -0.4, -2, 4, GRASS[1], 0.4).ball(-30, -1.2, 1, 3.4, GRASS[0], 0.35);
  return g;
};
VARIANTS.cape = () => cape('rocks'); VARIANTS.capeSand = () => cape('sand');
export const SEGMENTS = VARIANTS;

/** 每一關依序循環的路段；first 是第一段 */
export const ROUTES = {
  cliff: { first: 'cape', loop: ['cliff', 'isle', 'bend', 'shed', 'shed', 'plain', 'sign'] },
  beach: { first: 'capeSand', loop: ['beach', 'surf', 'beach2', 'beach', 'beach2'] },
  harbor: { first: 'cape', loop: ['town', 'harbor', 'lighthouse', 'town2', 'bend', 'harbor'] },
  moon: { first: 'cape', loop: ['lighthouse', 'cliff', 'town', 'harbor', 'shed', 'shed', 'isle'] },
};
/** 天空、霧、燈光。rim 是遠山高度（左邊是海，所以沒有山），glint 是海面反光 */
export const LOOKS = {
  earth: { top: '#2f86c9', mid: '#8fc8ea', low: '#dfeaf0', fog: '#cfdfe8', sky: '#eef7ff', ground: '#8e8a78', hemi: 2.1, sun: '#fff1d6', power: 2.3, dir: [-0.6, 0.8, 0.3], disc: [-0.5, 0.62, -1], rimL: -0.1, rimR: -0.1, rim: '#9fb4bd', sign: 0.95, glint: '#ffffff', beam: 0 },
  cliff: { top: '#1a7cc2', mid: '#7cc9ea', low: '#f4f6df', fog: '#c3e4e6', sky: '#e2f4ff', ground: '#8e8a70', hemi: 2.1, sun: '#fff1cf', power: 2.4, dir: [-0.6, 0.8, 0.3], disc: [-0.5, 0.42, -1], rimL: -0.02, rimR: 0.2, rim: '#7fa9a4', sign: 0.95, glint: '#f2fdf9', beam: 0 },
  beach: { top: '#2b8fc4', mid: '#a4dcea', low: '#ffedc4', fog: '#e6e8d2', sky: '#fff3dc', ground: '#a8946a', hemi: 2.1, sun: '#ffe0a0', power: 2.3, dir: [-0.8, 0.55, 0.2], disc: [-0.62, 0.3, -1], rimL: -0.02, rimR: 0.15, rim: '#8db3a4', sign: 0.95, glint: '#fffdf0', beam: 0 },
  harbor: { top: '#33658c', mid: '#f19a72', low: '#ffd78a', fog: '#eab083', sky: '#ffd2b0', ground: '#86685c', hemi: 1.75, sun: '#ff9a4e', power: 2.3, dir: [-0.8, 0.3, 0.1], disc: [-0.42, 0.075, -1], rimL: -0.02, rimR: 0.16, rim: '#a4685f', sign: 1, glint: '#ffd28a', beam: 0.25 },
  moon: { top: '#081a30', mid: '#174059', low: '#4d7f8a', fog: '#2f5563', sky: '#9fc4dc', ground: '#2f3f49', hemi: 1.15, sun: '#c4e4ff', power: 1.1, dir: [-0.6, 0.8, 0.3], disc: [-0.4, 0.4, -1], rimL: -0.02, rimR: 0.17, rim: '#173443', sign: 1.05, glint: '#bfe6ea', beam: 0.75 },
};
