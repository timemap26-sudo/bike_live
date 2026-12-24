import test from 'node:test';
import assert from 'node:assert/strict';
import { features, Calibrator, RiderControl, HandsUp } from '../js/control.js';

const ASPECT = 4 / 3, DT = 1 / 24;

// 假人：以臀部為支點往右倒 lean（弧度），scale 是離鏡頭遠近，handLift 是手抬高多少，
// deviceRoll 是整台 iPad 順時針轉了多少。輸出跟 MediaPipe 一樣是未鏡像的 0..1 座標。
function person({ lean = 0, scale = 1, handLift = 0, bar = 0, deviceRoll = 0, hands = true, arms = null, elbows = true } = {}) {
  const body = {
    7: [-0.07, -0.72], 8: [0.07, -0.72], 11: [-0.18, -0.45], 12: [0.18, -0.45],
    15: [-0.22, -0.2 - handLift], 16: [0.22, -0.2 - handLift],
  };
  // arms：兩手向兩側抬的角度，-90 度垂下、0 平舉、90 度舉到頭上
  if (arms !== null) for (const [i, side, r] of [[13, -1, 0.29], [14, 1, 0.29], [15, -1, 0.54], [16, 1, 0.54]]) {
    body[i] = [side * (0.18 + r * Math.cos(arms)), -0.45 - r * Math.sin(arms)];
  }
  const out = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const spin = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  for (const [i, p] of Object.entries(body)) {
    let [x, y] = +i >= 15 && arms === null ? spin([p[0], 0], bar) : p;
    if (+i >= 15 && arms === null) y += p[1];
    [x, y] = spin([x, y], lean);
    [x, y] = [x * scale, y * scale + 0.4];
    [x, y] = spin([x, y], -deviceRoll);
    out[i] = { x: 1 - (x / ASPECT + 0.5), y: y + 0.5, visibility: (+i >= 15 && !hands) || ((i === '13' || i === '14') && !elbows) ? 0.1 : 0.95 };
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

const DEG = Math.PI / 180, armsRider = () => rider('arms', { arms: -80 * DEG });
test('抬手油門：側彎多少就轉多少，左右對稱', () => {
  const at = (deg) => hold(armsRider(), { arms: 0, lean: deg * DEG }).steer;
  assert.equal(at(0), 0);
  const [a, b, c] = [6, 12, 18].map(at);
  assert.ok(Math.abs((b - a) - (c - b)) < 0.04, `${a} ${b} ${c}`);
  assert.ok(c > 0.6 && c < 0.85 && at(28) === 1);
  assert.ok(Math.abs(at(-12) + b) < 0.01);
});
test('抬手油門：手越高油門越大，手腕看不到也行', () => {
  for (const hands of [true, false]) {
    const t = [-85, -45, 0, 30, 60].map((d) => hold(armsRider(), { arms: d * DEG, hands }).throttle);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1], `${t}`);
    assert.ok(t[0] < 0.05 && t[2] > 0.4 && t[2] < 0.65 && t[4] === 1, `${t}`);
  }
});
test('抬手油門：側彎不改變車速，抬手不會轉向也不會跳', () => {
  const flat = hold(armsRider(), { arms: 0 }), bent = hold(armsRider(), { arms: 0, lean: 0.3 });
  assert.ok(Math.abs(flat.throttle - bent.throttle) < 0.06, `${flat.throttle} ${bent.throttle}`);
  const up = hold(armsRider(), { arms: 1 });
  assert.equal(up.steer, 0); assert.equal(up.jumps.length, 0);
});
test('抬手油門：手短暫被擋住維持車速，太久就收油門', () => {
  const c = armsRider(), hidden = { arms: 1, hands: false, elbows: false }, full = hold(c, { arms: 1 }).throttle;
  assert.equal(full, 1);
  assert.equal(hold(c, hidden, 8).throttle, 1);
  assert.equal(hold(c, hidden, 60).throttle, 0);
});

test('雙手舉高再騎一次：衝線時手還舉著不算，要放下再舉', () => {
  const h = new HandsUp(), n = (pose, count) => { let hit = 0; for (let i = 0; i < count; i++) hit += h.update(pose && person(pose), DT); return hit; };
  assert.equal(n({ arms: 1.2 }, 60), 0);
  assert.equal(n({ arms: -1.4 }, 12), 0);
  assert.equal(n({ arms: 0 }, 40), 0);
  assert.equal(n(null, 5), 0);
  assert.equal(n({ arms: 1.2 }, 10), 0);
  assert.equal(n({ arms: 1.2 }, 60), 1);
});
