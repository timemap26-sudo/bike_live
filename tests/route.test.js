import test from 'node:test';
import assert from 'node:assert/strict';
import { Route } from '../js/route.js';
import { PLACES } from '../js/routes.js';
import { SIGHTS } from '../js/sights.js';
import { Game, autopilot, STAGE, drift, CRUISE } from '../js/game.js';

test('每條路線都有景點，而且沒有打錯代號', () => {
  assert.deepEqual(Object.keys(SIGHTS).sort(), PLACES.map((p) => p.id).sort());
});

for (const place of PLACES) test(`路線 ${place.name}：連續、坡度合理、騎得完`, () => {
  const r = new Route(place);
  assert.equal(place.length % STAGE, 0);
  for (let s = -100; s < place.length + 600; s += 5) {
    const a = r.at(s), b = r.at(s + 5), d = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(d > 3.5 && d < 5.8, `${s}: ${d}`);
    assert.ok(Math.abs(b.h - a.h) < 0.75, `${s} 高度 ${a.h} ${b.h}`);
    // 彎再急，半徑也要大過路面的一半（7.5 公尺），路面才不會自己打結
    assert.ok(Math.abs(b.a - a.a) < 0.6, `${s} 方位 ${a.a} ${b.a}`);
    // 方位與實際前進方向一致；右側偏移真的在右邊
    assert.ok(((b.x - a.x) * Math.sin(a.a) - (b.z - a.z) * Math.cos(a.a)) / d > 0.85);
    const side = r.at(s, 1); assert.ok((side.x - a.x) * Math.cos(a.a) + (side.z - a.z) * Math.sin(a.a) > 0.99);
    assert.ok(drift(Math.abs(r.curveAt(s)), CRUISE) < 3 + 0.28 * CRUISE);
  }
  let done = 0;
  for (let seed = 1; seed <= 3 && !done; seed++) {
    let k = seed * 7919; const g = new Game(() => (k = (k * 48271) % 2147483647) / 2147483647, r);
    let last; for (let i = 0; i < 30 * 600 && !g.over; i++) last = g.update(1 / 30, autopilot(g)).at(-1) ?? last;
    if (g.finished) { done++; assert.equal(last.type, 'finish'); assert.ok(g.s >= place.length); }
  }
  assert.ok(done >= 1, '自動駕駛一次都沒騎完');
  // 兜風：手完全不動也騎得完，不會撞車、不會時間到
  const g = new Game(Math.random, r, true); let crash = 0;
  for (let i = 0; i < 30 * 900 && !g.over; i++) crash += g.update(1 / 30, { steer: 0, pace: 0, throttle: 0, jump: false }).filter((e) => e.type === 'crash' || e.type === 'over').length;
  assert.ok(g.finished && crash === 0);
});
