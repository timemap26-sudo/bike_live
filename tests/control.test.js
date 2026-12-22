import test from 'node:test';
import assert from 'node:assert/strict';
import { features, Calibrator, RiderControl } from '../js/control.js';

const ASPECT = 4 / 3, DT = 1 / 24;

// 假人：以臀部為支點往右倒 lean（弧度），scale 是離鏡頭遠近，handLift 是手抬高多少，
// deviceRoll 是整台 iPad 順時針轉了多少。輸出跟 MediaPipe 一樣是未鏡像的 0..1 座標。
function person({ lean = 0, scale = 1, handLift = 0, bar = 0, deviceRoll = 0, hands = true } = {}) {
  const body = {
    7: [-0.07, -0.72], 8: [0.07, -0.72], 11: [-0.18, -0.45], 12: [0.18, -0.45],
    15: [-0.22, -0.2 - handLift], 16: [0.22, -0.2 - handLift],
  };
  const out = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const spin = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  for (const [i, p] of Object.entries(body)) {
    let [x, y] = +i >= 15 ? spin([p[0], 0], bar) : p;
    if (+i >= 15) y += p[1];
    [x, y] = spin([x, y], lean);
    [x, y] = [x * scale, y * scale + 0.4];
    [x, y] = spin([x, y], -deviceRoll);
    out[i] = { x: 1 - (x / ASPECT + 0.5), y: y + 0.5, visibility: +i >= 15 && !hands ? 0.1 : 0.95 };
  }
  return features(out, ASPECT);
}
function rider(mode, base = {}) {
  const c = new RiderControl(mode), cal = new Calibrator();
  while (!cal.done) assert.equal(cal.push(person(base), ASPECT), 'ok');
  c.neutral = cal.result();
  return c;
}
const hold = (c, pose, n = 24) => { let o; const jumps = []; for (let i = 0; i < n; i++) { o = c.update(person(pose), DT); if (o.jump) jumps.push(i); } return { ...o, jumps }; };

test('坐正時不會亂轉', () => {
  const o = hold(rider('stand'), {});
  assert.equal(o.steer, 0); assert.equal(o.pace, 0); assert.equal(o.jumps.length, 0);
});
test('身體往哪邊倒就往哪邊騎，約 17 度到底', () => {
  assert.ok(hold(rider('stand'), { lean: 0.3 }).steer > 0.85);
  assert.ok(hold(rider('stand'), { lean: -0.3 }).steer < -0.85);
  const small = hold(rider('stand'), { lean: 0.1 }).steer;
  assert.ok(small > 0.1 && small < 0.6, `${small}`);
});
test('手沒入鏡也能轉向；只轉把手也有反應', () => {
  assert.ok(hold(rider('stand', { hands: false }), { lean: 0.3, hands: false }).steer > 0.8);
  assert.ok(hold(rider('stand'), { bar: 0.5 }).steer > 0.3);
  assert.ok(hold(rider('stand'), { bar: -0.5 }).steer < -0.3);
});
test('坐姿本來就歪的人，校正後置中', () => {
  const c = rider('stand', { lean: 0.12 });
  assert.equal(hold(c, { lean: 0.12 }).steer, 0);
});
test('前傾衝刺、後仰煞車、回正恢復', () => {
  const c = rider('stand');
  assert.equal(hold(c, { scale: 1.2 }).pace, 1);
  assert.equal(hold(c, {}).pace, 0);
  assert.equal(hold(c, { scale: 0.83 }).pace, -1);
  assert.equal(hold(c, {}).pace, 0);
});
test('抬手只跳一次，放下後可再跳', () => {
  const c = rider('stand');
  assert.equal(hold(c, { handLift: 0.5 }).jumps.length, 1);
  assert.equal(hold(c, {}).jumps.length, 0);
  assert.equal(hold(c, { handLift: 0.5 }).jumps.length, 1);
});
test('手持模式：iPad 往右轉就往右騎', () => {
  assert.ok(hold(rider('held'), { deviceRoll: 0.4 }).steer > 0.7);
  assert.ok(hold(rider('held'), { deviceRoll: -0.4 }).steer < -0.7);
});
test('看不到人或太近太遠時給提示', () => {
  const cal = new Calibrator();
  assert.equal(features([], ASPECT), null);
  assert.equal(cal.push(null, ASPECT), 'missing');
  assert.equal(cal.push(person({ scale: 3 }), ASPECT), 'close');
  assert.equal(cal.push(person({ scale: 0.3 }), ASPECT), 'far');
});
