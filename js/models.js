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

/** 速克達。車頭朝 -z；rider 決定要不要有人。 */
export function addScooter(b, g, paint, rider) {
  for (const z of [-0.62, 0.6]) { b.cyl(0, 0.14, z, 0.25, 0.13, TYRE, { rz: Math.PI / 2, n: 12 }); b.cyl(0, 0.13, z, 0.12, 0.15, CHROME, { rz: Math.PI / 2, n: 8 }); }
  b.box(0, 0.28, -0.08, 0.34, 0.1, 0.62, DARK).box(0, 0.3, -0.42, 0.42, 0.62, 0.12, paint, 0.22);
  b.box(0, 0.36, 0.45, 0.36, 0.36, 0.78, paint).box(0, 0.72, 0.36, 0.32, 0.11, 0.84, DARK);
  b.box(0, 0.5, -0.62, 0.2, 0.1, 0.42, paint, -0.15);
  b.rod([0, 0.6, -0.5], [0, 1.0, -0.42], 0.035, CHROME).rod([-0.32, 1.02, -0.36], [0.32, 1.02, -0.36], 0.024, DARK);
  b.box(0, 0.9, -0.46, 0.26, 0.17, 0.16, paint);
  for (const s of [-1, 1]) { b.rod([s * 0.24, 1.02, -0.38], [s * 0.34, 1.2, -0.42], 0.01, DARK); b.box(s * 0.36, 1.18, -0.42, 0.13, 0.09, 0.02, DARK); }
  b.box(0, 0.42, 0.88, 0.17, 0.12, 0.02, '#f4f4ee');
  g?.box(0, 0.6, 0.85, 0.24, 0.08, 0.03, '#ff2a1c');
  if (!rider) return;
  const { jacket, helmet, bag } = rider;
  b.box(0, 0.8, 0.22, 0.4, 0.56, 0.26, jacket, -0.1).box(0, 1.28, 0.2, 0.46, 0.14, 0.26, jacket);
  b.cyl(0, 1.38, 0.19, 0.07, 0.12, '#c99a78');
  b.ball(0, 1.58, 0.17, 0.17, helmet, 1, 2).box(0, 1.52, 0.02, 0.24, 0.13, 0.06, GLASS);
  b.cyl(0, 1.475, 0.17, 0.168, 0.05, DARK, { n: 18 }).box(0, 1.55, 0.17, 0.07, 0.206, 0.31, bag ?? DARK);
  for (const s of [-1, 1]) {
    b.rod([s * 0.23, 1.33, 0.16], [s * 0.33, 1.08, -0.06], 0.055, jacket).rod([s * 0.33, 1.08, -0.06], [s * 0.28, 1.04, -0.34], 0.045, jacket);
    b.ball(s * 0.28, 1.04, -0.36, 0.055, DARK, 1, 0);
    b.rod([s * 0.12, 0.84, 0.2], [s * 0.16, 0.74, -0.2], 0.075, '#33424d').rod([s * 0.16, 0.74, -0.2], [s * 0.14, 0.4, -0.18], 0.06, '#33424d');
    b.box(s * 0.14, 0.36, -0.22, 0.1, 0.08, 0.25, DARK);
  }
  if (bag) b.box(0, 0.9, 0.52, 0.42, 0.42, 0.36, bag);
}
const RIDERS = [
  ['#d7dcda', { jacket: '#3e7a5e', helmet: '#f1efe6' }], ['#c6402f', { jacket: '#e3dfd2', helmet: '#c6402f', bag: '#ec6aa0' }],
  ['#3f6f96', { jacket: '#54483d', helmet: '#e8c33f' }], ['#efe9da', { jacket: '#a9442f', helmet: '#2b2f33' }],
  ['#4d5358', { jacket: '#e08a2e', helmet: '#f1efe6', bag: '#36a876' }], ['#7fb0a5', { jacket: '#4b5b86', helmet: '#d8d8d2' }],
];
function scooter(i) {
  const { lit, glow } = parts(); addScooter(lit, glow, RIDERS[i][0], RIDERS[i][1]); return { lit, glow, shadow: [0.8, 2] };
}
export function hero() {
  const { lit, glow } = parts(); addScooter(lit, glow, '#ffd21f', { jacket: '#d43d2a', helmet: '#1559a8', bag: '#fff4e4' }); return { lit, glow, shadow: [0.8, 2] };
}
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
  scooter: () => RIDERS.map((_, i) => scooter(i)),
  cone: () => [cone()], barrier: () => [barrier()], tea: () => [teaCup()],
};
