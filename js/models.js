// 車輛、路障、珍奶與騎士。每個模型分成受光的 lit、自體發光的 glow，以及地上的陰影。
import { Builder } from './build.js';

const DARK = '#1d2024', TYRE = '#15171a', GLASS = '#2b3d49', CHROME = '#b9c2c7';
export const CAR_PAINT = ['#e9ecea', '#8d979c', '#b3382c', '#2f5e87', '#d8d2c2', '#3b4146'];

const parts = () => ({ lit: new Builder(), glow: new Builder() });
const wheels = (b, x, zs, r = 0.33) => { for (const z of zs) for (const s of [-1, 1]) { b.cyl(s * x, r - 0.11, z, r, 0.22, TYRE, { rz: Math.PI / 2, n: 12 }); b.cyl(s * (x + 0.02), r - 0.11, z, r * 0.5, 0.22, CHROME, { rz: Math.PI / 2, n: 8 }); } };
const tail = (g, x, y, z, w = 0.36, h = 0.14) => { for (const s of [-1, 1]) g.box(s * x, y, z, w, h, 0.05, '#ff2a1c'); };

function sedan(paint, taxi) {
  const { lit, glow } = parts();
  lit.box(0, 0.32, 0, 1.8, 0.5, 4.4, paint).box(0, 0.72, 0.05, 1.7, 0.16, 4.1, paint);
  lit.box(0, 0.86, 0.25, 1.5, 0.5, 2.1, GLASS).box(0, 1.33, 0.25, 1.42, 0.08, 1.8, paint);
  for (const s of [-1, 1]) { lit.box(s * 0.76, 0.86, 0.25, 0.05, 0.5, 0.1, paint); lit.box(s * 0.98, 0.86, -0.8, 0.2, 0.14, 0.12, paint); }
  lit.box(0, 0.3, 2.2, 1.7, 0.2, 0.12, DARK).box(0, 0.5, 2.22, 0.5, 0.15, 0.04, '#f4f4ee');
  wheels(lit, 0.8, [-1.35, 1.35]);
  tail(glow, 0.68, 0.68, 2.2);
  if (taxi) { lit.box(0, 1.41, 0.2, 0.55, 0.05, 0.2, DARK); glow.box(0, 1.45, 0.2, 0.5, 0.15, 0.16, '#fff3b0'); }
  return { lit, glow, shadow: [2.1, 4.8] };
}
function truck() { // 藍色小發財
  const { lit, glow } = parts(), blue = '#1f63a8';
  lit.box(0, 0.45, -1.75, 1.8, 0.75, 1.5, blue).box(0, 1.2, -1.7, 1.66, 0.62, 1.2, GLASS).box(0, 1.78, -1.7, 1.7, 0.1, 1.3, blue);
  lit.box(0, 0.55, 0.75, 1.92, 0.14, 3.5, DARK);
  for (const s of [-1, 1]) lit.box(s * 0.93, 0.69, 0.75, 0.05, 0.42, 3.5, blue);
  lit.box(0, 0.69, 2.48, 1.9, 0.42, 0.05, blue).box(0, 0.76, 2.52, 1.3, 0.24, 0.02, '#f1f1ea');
  const crates = ['#d9772b', '#3a8f55', '#c9a56b', '#c43d2f', '#e2c24a'];
  for (let i = 0; i < 9; i++) lit.box(-0.58 + (i % 3) * 0.58, 0.69 + (i > 5 ? 0.62 : 0), i > 5 ? 0.6 : -0.3 + Math.floor(i / 3) * 1.3, 0.52, 0.6, 1.05, crates[(i * 2) % 5]);
  wheels(lit, 0.82, [-1.6, 1.5]);
  tail(glow, 0.78, 0.46, 2.52, 0.24, 0.12);
  return { lit, glow, shadow: [2.2, 5.6] };
}
function bus() {
  const { lit, glow } = parts();
  lit.box(0, 0.4, 0, 2.5, 1.1, 10.4, '#2f8a5b').box(0, 1.5, 0, 2.44, 0.95, 10.3, GLASS).box(0, 2.45, 0, 2.5, 0.5, 10.4, '#f0efe6');
  lit.box(0, 1.32, 0, 2.54, 0.16, 10.42, '#f2c53d').box(0, 2.95, -1, 1.7, 0.2, 3.4, '#d5d6cf');
  for (let i = -4; i <= 4; i += 2) for (const s of [-1, 1]) lit.box(s * 1.23, 1.5, i * 1.1, 0.04, 0.95, 0.12, '#f0efe6');
  lit.box(0, 0.6, 5.22, 2.1, 0.6, 0.05, '#256e49').box(0, 0.65, 5.26, 0.6, 0.2, 0.03, '#f4f4ee');
  glow.box(0, 2.52, 5.22, 1.3, 0.32, 0.04, '#ffb238');
  tail(glow, 1.02, 1.0, 5.24, 0.24, 0.4);
  wheels(lit, 1.12, [-3.3, 3.1], 0.48);
  return { lit, glow, shadow: [2.9, 10.9] };
}

function van() { // 載衝浪板的廂型車
  const { lit, glow } = parts(), paint = '#2f8f95', cream = '#f6efdc';
  lit.box(0, 0.35, 0, 1.86, 0.8, 4.5, paint).box(0, 1.15, 0.05, 1.8, 0.62, 4.3, GLASS).box(0, 1.77, 0.05, 1.84, 0.22, 4.4, cream).box(0, 1.08, 0, 1.89, 0.1, 4.52, cream);
  for (const s of [-1, 1]) for (const z of [-1.2, 0.2, 1.5, 2.12]) lit.box(s * 0.9, 1.15, z, 0.05, 0.62, 0.14, cream);
  for (const s of [-1, 1]) lit.box(s * 0.84, 1.15, 2.2, 0.16, 0.62, 0.06, cream);
  lit.box(0, 0.3, 2.28, 1.8, 0.18, 0.1, CHROME).box(0, 0.6, 2.27, 0.5, 0.16, 0.03, '#f4f4ee');
  for (const [x, c] of [[-0.42, '#ffd21f'], [0.12, '#fffaf0'], [0.55, '#e8472b']]) lit.egg(x, 2.12, 0, 0.25, 0.05, 1.75, c).box(x, 2.14, 1.4, 0.03, 0.17, 0.22, DARK);
  wheels(lit, 0.82, [-1.4, 1.4]);
  tail(glow, 0.8, 0.72, 2.27, 0.16, 0.3);
  return { lit, glow, shadow: [2.2, 5] };
}

/** 重機。車頭朝 -z；rider 決定騎士的裝扮。 */
export function addBike(b, g, paint, { jacket, helmet, stripe = '#fff4e4' }) {
  const tyre = (z, w) => { b.cyl(0, 0.33 - w / 2, z, 0.33, w, TYRE, { rz: Math.PI / 2, n: 20 }).cyl(0, 0.33 - (w + 0.02) / 2, z, 0.21, w + 0.02, '#3a3f44', { rz: Math.PI / 2, n: 16 }).cyl(0, 0.33 - (w + 0.05) / 2, z, 0.06, w + 0.05, CHROME, { rz: Math.PI / 2, n: 10 }); };
  tyre(-0.78, 0.13); tyre(0.74, 0.21);
  for (const s of [-1, 1]) {
    b.cyl(s * 0.085, 0.32, -0.78, 0.16, 0.012, CHROME, { rz: Math.PI / 2, n: 18 });                         // 碟盤
    b.rod([s * 0.115, 0.33, -0.78], [s * 0.115, 0.95, -0.5], 0.028, '#c9a24a', 10);                           // 金色前叉
    b.rod([s * 0.13, 0.33, 0.74], [s * 0.11, 0.42, 0.18], 0.035, '#4a5056', 8);                              // 搖臂
    b.box(s * 0.13, 0.52, -0.36, 0.1, 0.36, 0.52, paint, -0.25);                                             // 側殼
    b.rod([s * 0.08, 0.98, -0.42], [s * 0.36, 0.96, -0.32], 0.018, DARK, 8).box(s * 0.36, 1.1, -0.42, 0.15, 0.08, 0.03, DARK).rod([s * 0.2, 1.0, -0.42], [s * 0.34, 1.13, -0.43], 0.009, DARK, 5);
  }
  b.box(0, 0.36, -0.08, 0.32, 0.34, 0.48, '#4a5056').box(0, 0.3, -0.1, 0.24, 0.1, 0.4, '#30363a');            // 引擎
  for (let i = 0; i < 4; i++) b.box(0, 0.44 + i * 0.055, -0.1, 0.35, 0.02, 0.4, '#6d757b');
  b.ball(0, 0.86, -0.14, 0.21, paint, 0.75, 2).box(0, 0.72, -0.1, 0.3, 0.16, 0.5, paint).ball(0, 0.88, -0.27, 0.17, paint, 0.75, 2); // 油箱
  b.box(0, 0.78, 0.26, 0.26, 0.08, 0.42, DARK).box(0, 0.8, 0.62, 0.2, 0.13, 0.42, paint, 0.22).box(0, 0.93, 0.66, 0.17, 0.05, 0.3, DARK, 0.22);
  b.box(0, 0.78, -0.62, 0.26, 0.28, 0.2, paint, 0.3).box(0, 1.03, -0.56, 0.22, 0.16, 0.03, GLASS, 0.6).box(0, 0.6, -0.78, 0.16, 0.05, 0.5, paint);
  b.rod([0.17, 0.32, 0.1], [0.2, 0.62, 0.82], 0.062, '#a9b1b6', 12).rod([0.2, 0.61, 0.8], [0.205, 0.65, 0.9], 0.066, DARK, 12); // 排氣管
  b.box(0, 0.5, 0.98, 0.16, 0.1, 0.02, '#f4f4ee', 0.3).rod([0, 0.8, 0.8], [0, 0.52, 0.98], 0.012, DARK, 5);
  g?.box(0, 0.86, 0.84, 0.19, 0.055, 0.03, '#ff2a1c');
  // 騎士：上身前傾，膝蓋夾著油箱
  b.rod([0, 0.95, 0.24], [0, 1.3, -0.02], 0.185, jacket, 12).ball(0, 1.3, -0.02, 0.2, jacket, 0.85, 2).box(0, 0.86, 0.26, 0.36, 0.16, 0.28, '#23272b');
  b.ball(0, 1.24, 0.12, 0.12, jacket, 1.3, 2).rod([0, 1.0, 0.41], [0, 1.24, 0.24], 0.035, stripe, 8);
  b.ball(0, 1.53, -0.12, 0.165, helmet, 1.05, 2).box(0, 1.47, -0.26, 0.23, 0.12, 0.07, GLASS).box(0, 1.49, -0.12, 0.06, 0.215, 0.29, stripe).cyl(0, 1.38, -0.11, 0.135, 0.05, DARK, { n: 16 });
  for (const s of [-1, 1]) {
    b.ball(s * 0.2, 1.3, -0.03, 0.095, jacket, 1, 1).rod([s * 0.21, 1.3, -0.04], [s * 0.36, 1.1, -0.12], 0.06, jacket, 8).rod([s * 0.36, 1.1, -0.12], [s * 0.32, 1.0, -0.32], 0.05, stripe, 8).ball(s * 0.32, 1.0, -0.33, 0.056, DARK, 1, 1);
    b.rod([s * 0.13, 0.88, 0.22], [s * 0.24, 0.74, -0.18], 0.085, '#23272b', 8).rod([s * 0.24, 0.74, -0.18], [s * 0.2, 0.42, 0.14], 0.065, '#23272b', 8).box(s * 0.2, 0.32, 0.08, 0.1, 0.12, 0.27, DARK);
  }
}
const RIDERS = [
  ['#2458a6', { jacket: '#2b3036', helmet: '#f1efe6', stripe: '#2458a6' }], ['#4f9a3c', { jacket: '#30363a', helmet: '#4f9a3c', stripe: '#17191c' }],
  ['#e9ecea', { jacket: '#7b2f28', helmet: '#e9ecea', stripe: '#c8472f' }], ['#ef7a1a', { jacket: '#3a4148', helmet: '#22262a', stripe: '#ef7a1a' }],
  ['#3b4146', { jacket: '#4a5560', helmet: '#d8d8d2', stripe: '#8d979c' }], ['#e0b23b', { jacket: '#22262a', helmet: '#e0b23b', stripe: '#fffaf0' }],
];
const bike = (paint, rider) => { const { lit, glow } = parts(); addBike(lit, glow, paint, rider); return { lit, glow, shadow: [0.85, 2.3] }; };
export const hero = () => bike('#c8281e', { jacket: '#1f2327', helmet: '#c8281e' });
function cone() {
  const { lit, glow } = parts();
  lit.box(0, 0, 0, 0.46, 0.05, 0.46, DARK).cyl(0, 0.05, 0, 0.17, 0.7, '#ff5a1f', { top: 0.18, n: 12 });
  glow.cyl(0, 0.3, 0, 0.135, 0.16, '#fff8ea', { top: 0.86, n: 12 });
  return { lit, glow, shadow: [0.6, 0.6] };
}
function barrier() {
  const { lit, glow } = parts();
  for (const s of [-1, 1]) lit.box(s * 1.2, 0, 0, 0.1, 0.95, 0.1, DARK).box(s * 1.2, 0, 0, 0.12, 0.06, 0.7, DARK);
  for (const y of [0.32, 0.66]) for (let i = 0; i < 8; i++) lit.box(-1.31 + i * 0.375, y, 0, 0.375, 0.24, 0.07, i % 2 ? '#fff7e3' : '#e8472b');
  for (const s of [-1, 1]) glow.ball(s * 1.2, 1.02, 0, 0.1, '#ffb01f');
  return { lit, glow, shadow: [3, 0.8] };
}
export function teaCup() { // 珍珠奶茶
  const { lit, glow } = parts();
  glow.cyl(0, 0, 0, 0.2, 0.52, '#d9a066', { top: 1.3, n: 14 }).cyl(0, 0.52, 0, 0.27, 0.05, '#fff6e6', { n: 14 });
  glow.cyl(0, 0.5, 0, 0.262, 0.025, '#f3dcb8', { n: 14 });
  glow.rod([0.03, 0.4, 0], [0.13, 0.9, 0], 0.036, '#e8472b');
  for (let i = 0; i < 16; i++) { const a = i * 2.4; lit.ball(Math.cos(a) * 0.205, 0.05 + (i % 3) * 0.055, Math.sin(a) * 0.205, 0.036, '#2a1710', 1, 0); }
  return { lit, glow, shadow: [0.6, 0.6] };
}
export const MODELS = {
  taxi: () => [sedan('#ffc21a', true)],
  car: () => CAR_PAINT.map((c) => sedan(c)),
  truck: () => [truck()], bus: () => [bus()],
  van: () => [van()], bike: () => RIDERS.map((r) => bike(...r)),
  cone: () => [cone()], barrier: () => [barrier()], tea: () => [teaCup()],
};
