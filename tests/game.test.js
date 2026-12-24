import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONES, gearing, Game, autopilot, KINDS, STAGE, CRUISE, TURBO, LANES } from '../js/game.js';

const seeded = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const DT = 1 / 60, idle = { steer: 0, pace: 0, jump: false };
const empty = () => { const g = new Game(seeded(1)); g.entities = []; g.nextTraffic = g.nextHazard = g.nextTea = g.nextGate = Infinity; g.bend.until = Infinity; return g; };
const run = (g, sec, input = idle) => { const ev = []; for (let i = 0; i < sec * 60; i++) ev.push(...g.update(DT, input)); return ev; };

test('往右壓車會往右移，且不會離開路面', () => {
  const g = empty(), x = g.x; run(g, 0.4, { ...idle, steer: 1 }); assert.ok(g.x > x);
  run(g, 5, { ...idle, steer: 1 }); assert.ok(g.x <= 7);
});
test('右彎會把車往左甩，壓車可以抵住', () => {
  const g = empty(); g.speed = CRUISE; g.curve = g.bend.to = 0.003; const x = g.x; run(g, 0.5);
  assert.ok(g.x < x);
});
test('衝刺會耗能量，用完回到巡航附近', () => {
  const g = empty(); g.energy = 100; run(g, 3, { ...idle, pace: 1 }); assert.ok(g.speed > TURBO - 2);
  run(g, 6, { ...idle, pace: 1 }); assert.equal(g.energy, 0); assert.ok(g.speed < CRUISE + 4);
});
test('圍欄：直撞會摔，跳過去不會，還拿得到珍奶', () => {
  for (const jump of [false, true]) {
    const g = empty(); g.speed = CRUISE; const at = g.s + 40;
    g.add('barrier', g.x, at); g.add('tea', g.x, at, { high: true });
    const ev = [];
    for (let i = 0; i < 180; i++) ev.push(...g.update(DT, { ...idle, jump: jump && at - g.s < 10 && at > g.s }));
    assert.equal(ev.some((e) => e.type === 'crash'), !jump);
    assert.equal(ev.some((e) => e.type === 'tea'), jump);
  }
});
test('低幀率高速也不會穿過圍欄', () => {
  const g = empty(); g.speed = TURBO; g.energy = 100; g.add('barrier', g.x, 31);
  const ev = []; for (let i = 0; i < 40; i++) ev.push(...g.update(0.05, { ...idle, pace: 1 }));
  assert.equal(ev.filter((e) => e.type === 'crash').length, 1);
});
test('貼近超車加分並累積連擊', () => {
  const g = empty(); g.speed = CRUISE;
  g.add('car', g.x + 2, 40, { lane: 3, v: 10 }); g.add('car', g.x + 2, 60, { lane: 3, v: 10 });
  const near = run(g, 8).filter((e) => e.type === 'near');
  assert.deepEqual(near.map((e) => e.combo), [1, 2]);
});
test('通過檢查站加時間並換場景', () => {
  const g = empty(); g.s = STAGE - 10; g.time = 20; g.add('gate', 0, STAGE);
  const gate = run(g, 2).find((e) => e.type === 'gate');
  assert.equal(gate.zone.id, ZONES[1].id); assert.ok(g.time > 35);
});
test('檔位隨車速上升，轉速在範圍內', () => {
  let last = 1;
  for (let v = 0; v <= TURBO; v += 0.5) { const { gear, rpm } = gearing(v); assert.ok(gear >= last && rpm >= 0 && rpm <= 1); last = gear; }
  assert.equal(last, 6);
});
test('時間到就結束', () => { const g = empty(); assert.equal(run(g, 46).at(-1).type, 'over'); assert.ok(g.over); });
test('車流不會互相穿過，自動駕駛能過至少一關', () => {
  let cleared = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const g = new Game(seeded(seed));
    for (let i = 0; i < 60 * 600 && !g.over; i++) {
      g.update(DT, autopilot(g));
      if (i % 30) continue;
      const cars = g.entities.filter((e) => KINDS[e.kind].moving && !e.hit);
      for (const a of cars) for (const b of cars) if (a.id < b.id && a.lane === b.lane) {
        assert.ok(Math.abs(a.s - b.s) > KINDS[a.kind].l + KINDS[b.kind].l - 0.6, `seed ${seed} ${a.kind}/${b.kind} ${Math.abs(a.s - b.s)}`);
      }
      assert.ok(Number.isFinite(g.x + g.s + g.speed));
    }
    assert.ok(g.over);
    if (g.stage >= 1) cleared++;
    if (process.env.VERBOSE) console.log(seed, 'stage', g.stage, 'crash', g.crashes, 'near', g.near, 'tea', g.teas, 'score', g.score);
  }
  assert.ok(cleared >= 18, `${cleared}/20`);
});

test('抬手油門：車速跟著油門走，不耗氮氣', () => {
  const at = (throttle) => { const g = empty(), energy = g.energy; run(g, 6, { ...idle, throttle }); assert.equal(g.energy, energy); return g.speed; };
  const v = [0, 0.25, 0.5, 0.75, 1].map(at);
  for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1] - (TURBO - v[0]) / 4) < 0.01, `${v}`);
  assert.equal(v[4], TURBO);
});

test('兜風：會自動跟車，煞車可以停下來，沒有圍欄', () => {
  const g = new Game(seeded(3), null, true); g.entities = []; g.nextTraffic = g.nextTea = Infinity;
  g.add('car', g.x, g.s + 60, { lane: 2, v: 15 }); run(g, 15, { ...idle, throttle: 1 });
  const car = g.entities.find((e) => e.kind === 'car'); assert.ok(car.s > g.s && Math.abs(g.speed - car.v) < 1.5, `${g.speed} ${car.v}`);
  run(g, 4, { ...idle, pace: -1 }); assert.equal(g.speed, 0); assert.equal(g.time, 45); assert.equal(g.crashes, 0);
  const h = new Game(seeded(4), null, true); run(h, 60); assert.ok(!h.entities.some((e) => e.kind === 'barrier' || e.kind === 'cone'));
});

test('關掉其他車：整趟都沒有車，闖關仍有圍欄或三角錐', () => {
  for (const relaxed of [false, true]) {
    const g = new Game(seeded(5), null, relaxed, false), kinds = new Set();
    for (let i = 0; i < 40 * 60 && !g.over; i++) { g.update(DT, idle); for (const e of g.entities) kinds.add(e.kind); }
    assert.ok(![...kinds].some((k) => KINDS[k].moving), `${[...kinds]}`);
    assert.ok(kinds.has('tea')); assert.equal(kinds.has('cone') || kinds.has('barrier'), !relaxed);
  }
});
