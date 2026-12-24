// 遊戲規則與物理。不碰畫面，單位是公尺與秒。
import { clamp } from './control.js';

export const LANES = [-5.25, -1.75, 1.75, 5.25];
export const ROAD_HALF = 7;
export const STAGE = 1200; // 每個檢查站（也是每個路段）的長度，要是 40 的倍數
export const ZONES = [
  { id: 'cliff', name: '斷崖公路' },
  { id: 'beach', name: '白浪沙灘' },
  { id: 'harbor', name: '夕陽漁港' },
  { id: 'moon', name: '月光海岸' },
];
export const STROLL = 17; // 兜風時手放下的車速
export const CRUISE = 32, TURBO = 52, BRAKE = 11;

/** 目前檔位（1–6）與轉速比例（0–1），給儀表和引擎聲用 */
const SHIFT = [0, 9, 16, 23.5, 32.5, 42, 54];
export function gearing(speed) {
  let gear = 1; while (gear < 6 && speed >= SHIFT[gear]) gear++;
  const t = clamp((speed - SHIFT[gear - 1]) / (SHIFT[gear] - SHIFT[gear - 1]), 0, 1);
  return { gear, rpm: gear === 1 ? 0.2 + 0.75 * t : 0.52 + 0.43 * t };
}
/** 彎道把人往外甩的速度 */
export const drift = (curve, speed) => 1.35 * curve * speed ** 2;

// 半寬、半長、高
export const KINDS = {
  taxi: { w: 0.92, l: 2.25, h: 1.5, moving: true },
  car: { w: 0.92, l: 2.2, h: 1.5, moving: true },
  truck: { w: 0.98, l: 2.6, h: 2.3, moving: true },
  bus: { w: 1.25, l: 5.2, h: 3.1, moving: true },
  van: { w: 0.98, l: 2.35, h: 2.2, moving: true },
  bike: { w: 0.42, l: 1.1, h: 1.6, moving: true },
  cone: { w: 0.3, l: 0.3, h: 0.75 },
  barrier: { w: 1.5, l: 0.35, h: 0.95 },
  tea: { w: 0.75, l: 0.8, h: 2, pickup: true },
  gate: { w: 0, l: 0, h: 0, marker: true },
};
const TRAFFIC = ['car', 'van', 'truck', 'bike', 'car', 'bike', 'bus', 'van', 'taxi'];
const LANE_SPEED = [21, 18, 15, 12];
const BIKE_W = 0.36, BIKE_L = 0.9;
const VIEW = 330, BEHIND = 70;

export const stageOf = (s) => Math.max(0, Math.floor(s / STAGE));
export const zoneOf = (s) => ZONES[stageOf(s) % ZONES.length];

export class Game {
  /** route：真實路線（見 route.js），彎道照實際道路走，騎到終點就結束；沒給就是無盡的海岸公路 */
  /** relaxed：兜風。不計時、不會撞車，彎道自動抵住離心力，騎到終點為止。traffic：路上有沒有其他車。 */
  constructor(random = Math.random, route = null, relaxed = false, traffic = true) {
    Object.assign(this, { random, route, relaxed, traffic, length: route?.length ?? (relaxed ? STAGE * ZONES.length : Infinity) });
    this.reset();
  }

  reset() {
    Object.assign(this, {
      s: 0, x: LANES[2], y: 0, vy: 0, speed: 14, lean: 0,
      curve: 0, hill: 0, bend: { from: 0, to: 0, hill: 0, until: 160 },
      time: this.route ? 60 : 45, score: 0, bonus: 0, energy: 45, combo: 0, comboTime: 0,
      safe: 0, crashes: 0, teas: 0, near: 0, turbo: false, throttle: null, over: false, finished: false,
      stage: 0, nextGate: this.relaxed ? this.length : STAGE, nextId: 1, entities: [],
      nextTraffic: this.traffic ? 70 : Infinity, nextHazard: this.relaxed ? Infinity : 260, nextTea: 90,
    });
    this.spawn();
  }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  add(kind, x, s, extra = {}) {
    const e = { id: this.nextId++, kind, x, s, v: 0, ...extra };
    this.entities.push(e);
    return e;
  }

  spawn() {
    const horizon = this.s + VIEW;
    const level = Math.min(1, this.stage / 8);
    while (this.nextGate < horizon && this.nextGate <= this.length) { this.add('gate', 0, this.nextGate); this.nextGate += STAGE; }
    while (this.nextTraffic < horizon) {
      const lane = Math.floor(this.random() * 4);
      let kind = this.pick(TRAFFIC);
      if (kind === 'bus' && lane === 0) kind = 'car';
      const blocked = this.entities.some((e) => Math.abs(e.x - LANES[lane]) < 1.8 && !KINDS[e.kind].pickup
        && Math.abs(e.s - this.nextTraffic) < KINDS[e.kind].l + KINDS[kind].l + 5);
      if (!blocked) {
        this.add(kind, LANES[lane] + (kind === 'bike' ? (this.random() - 0.5) * 1.6 : 0), this.nextTraffic,
          { lane, v: LANE_SPEED[lane], tint: Math.floor(this.random() * 6) });
      }
      this.nextTraffic += (this.relaxed ? 75 : 36 - 15 * level) * (0.6 + this.random() * 0.8);
    }
    while (this.nextHazard < horizon) {
      const s = this.nextHazard;
      if (s % STAGE > 40 && s % STAGE < STAGE - 40) {
        const lane = Math.floor(this.random() * 4);
        if (this.random() < 0.55) {
          // 施工圍欄：可以跳過去，也可以繞開；上方放珍奶獎勵跳躍
          const wide = this.random() < 0.3 + 0.4 * level;
          const first = Math.min(lane, 2);
          for (const l of wide ? [first, first + 1] : [lane]) this.add('barrier', LANES[l], s, { lane: l });
          this.add('tea', LANES[wide ? first : lane], s, { high: true });
        } else {
          for (let i = 0; i < 4; i++) this.add('cone', LANES[lane] - 1.2 + i * 0.8, s + i * 3, { lane });
        }
      }
      this.nextHazard += (235 - 85 * level) * (0.7 + this.random() * 0.6);
    }
    while (this.nextTea < horizon) {
      const lane = Math.floor(this.random() * 4);
      const side = lane === 3 ? -1 : lane === 0 ? 1 : this.pick([-1, 1]);
      for (let i = 0; i < 5; i++) {
        const x = LANES[lane] + side * i * 0.7, s = this.nextTea + i * 7;
        if (!this.entities.some((e) => (e.kind === 'barrier' || e.kind === 'cone') && Math.abs(e.s - s) < 5 && Math.abs(e.x - x) < 2.2)) {
          this.add('tea', x, s);
        }
      }
      this.nextTea += 130 + this.random() * 130;
    }
  }

  /** input: { steer: -1..1, pace: -1|0|1, jump: bool, throttle?: 0..1 }；有 throttle 時車速跟著它走，不看 pace 也不耗氮氣。
   * 回傳這一格發生的事件。 */
  update(dt, input) {
    const events = [];
    if (this.over) return events;

    // 路線：彎道與起伏慢慢變化
    if (this.route) this.curve = this.route.curveAt(this.s);
    else if (this.s > this.bend.until) {
      const sharp = 0.0012 + 0.0022 * Math.min(1, 0.35 + this.stage / 5);
      const straight = this.random() < 0.25;
      this.bend.to = straight ? 0 : (this.random() < 0.5 ? -1 : 1) * sharp * (0.5 + this.random() * 0.5);
      this.bend.hill = (this.random() - 0.5) * 0.0011;
      this.bend.until = this.s + 110 + this.random() * 170;
    }
    if (!this.route) {
      this.curve += (this.bend.to - this.curve) * Math.min(1, dt * 0.9);
      this.hill += (this.bend.hill - this.hill) * Math.min(1, dt * 0.5);
    }

    // 速度
    this.throttle = input.throttle ?? null;
    if (this.throttle === null) this.paceSpeed(dt, input);
    else {
      const low = this.relaxed ? STROLL : BRAKE, goal = low + (TURBO - low) * clamp(this.throttle, 0, 1);
      this.turbo = goal > 44;
      this.speed += clamp(goal - this.speed, -20 * dt, (11 + 8 * this.throttle) * dt);
    }

    if (this.relaxed) this.follow(dt);
    const cap = this.route?.safeSpeed(this.s, this.relaxed ? 12 : 25) ?? Infinity; // 真實的髮夾彎會自動減速
    if (this.speed > cap) this.speed = Math.max(cap, this.speed - 45 * dt);

    // 壓車：車身傾斜帶出橫移；彎道會把人往外甩
    this.lean += (clamp(input.steer, -1, 1) - this.lean) * Math.min(1, dt * 9);
    const grip = this.y > 0 ? 0.45 : 1;
    const side = this.lean * (3 + 0.28 * this.speed) * grip - (this.relaxed ? 0 : drift(this.curve, this.speed));
    const limit = ROAD_HALF - 0.45;
    this.x += side * dt;
    if (Math.abs(this.x) > limit) {
      this.x = clamp(this.x, -limit, limit);
      if (this.speed > 18 && !this.relaxed) this.speed -= 17 * dt; // 磨到路緣
      if (!this.relaxed) events.push({ type: 'curb' });
    }

    // 跳躍
    if (input.jump && this.y === 0) { this.vy = 6.4; events.push({ type: 'jump' }); }
    if (this.vy !== 0 || this.y > 0) {
      this.y += this.vy * dt; this.vy -= 14 * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; events.push({ type: 'land' }); }
    }

    const before = this.s;
    this.s += this.speed * dt;
    this.safe = Math.max(0, this.safe - dt);
    this.comboTime -= dt;
    if (this.comboTime <= 0) this.combo = 0;

    this.moveTraffic(dt);
    this.touch(before, events);

    this.score = Math.floor(this.s) + this.bonus;
    this.entities = this.entities.filter((e) => !e.gone && e.s > this.s - BEHIND);
    this.spawn();

    if (this.s >= this.length) { // 騎完全程，剩下的時間換成分數
      if (!this.relaxed) this.bonus += Math.ceil(this.time) * 20; this.score = Math.floor(this.s) + this.bonus;
      this.over = this.finished = true; events.push({ type: 'finish' });
      return events;
    }
    if (!this.relaxed) this.time -= dt;
    if (this.time <= 0) { this.time = 0; this.over = true; events.push({ type: 'over' }); }
    return events;
  }

  /** 兜風時前面有車就自動跟車，換車道就能超過去 */
  follow(dt) {
    for (const e of this.entities) {
      const k = KINDS[e.kind], gap = e.s - this.s - k.l - BIKE_L;
      if (!k.moving || gap < -1 || gap > 25 || Math.abs(e.x - this.x) > k.w + BIKE_W + 0.3) continue;
      const goal = e.v + Math.max(0, gap - 3) * 1.2;
      if (this.speed > goal) this.speed = Math.max(goal, this.speed - 60 * dt);
    }
  }

  /** 前趴衝刺、後坐煞車的三段式車速 */
  paceSpeed(dt, input) {
    if (this.relaxed) {
      const goal = input.pace > 0 ? 40 : input.pace < 0 ? 0 : 22;
      this.turbo = false; this.speed += clamp(goal - this.speed, -20 * dt, 9 * dt); return;
    }
    this.turbo = input.pace > 0 && this.energy > 0 && this.y < 0.01 || (this.turbo && this.y > 0);
    if (this.turbo) this.energy = Math.max(0, this.energy - 22 * dt);
    const goal = this.turbo ? TURBO : input.pace > 0 ? CRUISE + 3 : input.pace < 0 ? BRAKE : CRUISE;
    const rate = goal > this.speed ? (this.turbo ? 19 : 11) : (input.pace < 0 ? 28 : 10);
    this.speed += clamp(goal - this.speed, -rate * dt, rate * dt);
  }

  moveTraffic(dt) {
    for (const e of this.entities) {
      if (!KINDS[e.kind].moving) continue;
      // 前面有東西就減速排隊，不會互相穿過
      let goal = LANE_SPEED[e.lane];
      for (const o of this.entities) {
        if (o === e || o.lane !== e.lane || o.s <= e.s) continue;
        const gap = o.s - e.s - KINDS[o.kind].l - KINDS[e.kind].l;
        if (gap < 14) goal = Math.min(goal, o.v * clamp((gap - 1.5) / 4, 0, 1) + Math.max(0, gap - 4) * 0.5);
      }
      e.v += clamp(goal - e.v, -16 * dt, 5 * dt);
      e.s += e.v * dt;
    }
  }

  touch(before, events) {
    for (const e of this.entities) {
      const k = KINDS[e.kind];
      if (k.marker) {
        if (!e.passed && this.s >= e.s) {
          e.passed = true;
          if (e.s >= this.length) continue; // 終點
          this.stage = stageOf(this.s);
          const gain = this.route ? 50 : Math.max(28, 42 - 2 * this.stage); // 真實路線以騎到終點為主，時間給寬一點
          this.time += gain;
          events.push({ type: 'gate', gain, zone: zoneOf(this.s) });
        }
        continue;
      }
      const dx = Math.abs(e.x - this.x);
      // 用這一格掃過的範圍判斷，高速時才不會直接穿過薄的圍欄
      const near = this.s - e.s + k.l + BIKE_L > 0 && before - e.s - k.l - BIKE_L < 0;
      if (near && dx < k.w + BIKE_W) {
        if (k.pickup) {
          if (!e.high || this.y > 0.5) {
            e.gone = true;
            this.teas++; this.energy = Math.min(100, this.energy + (e.high ? 20 : 7));
            this.bonus += e.high ? 150 : 20;
            events.push({ type: 'tea', high: !!e.high });
          }
          continue;
        }
        if (this.safe <= 0 && this.y < k.h * 0.8 && !this.relaxed) {
          this.crashes++; this.safe = 2.2; this.speed = 4; this.combo = 0;
          this.time = Math.max(0.01, this.time - 3);
          e.hit = true; e.passed = true;
          if (k.moving) e.v = Math.max(e.v, 20); else e.gone = true;
          events.push({ type: 'crash', kind: e.kind });
          continue;
        }
      }
      if (k.moving && !e.passed && this.s > e.s + k.l) {
        e.passed = true;
        if (!this.relaxed && dx - k.w - BIKE_W < 0.95 && this.safe <= 0 && this.speed > 22) {
          this.near++; this.combo = Math.min(9, this.combo + 1); this.comboTime = 4;
          const points = 50 * this.combo;
          this.bonus += points; this.energy = Math.min(100, this.energy + 8);
          events.push({ type: 'near', points, combo: this.combo, side: Math.sign(e.x - this.x) });
        }
      }
    }
  }
}

/** 主選單背景用的自動駕駛。 */
export function autopilot(g) {
  const cost = (x) => {
    let c = Math.abs(x - g.x) * 0.5 + (Math.abs(x) > 5.6 ? 2 : 0);
    for (const e of g.entities) {
      const k = KINDS[e.kind], ahead = e.s - g.s;
      if (k.marker || ahead < -k.l - 2 || ahead > 60) continue;
      const time = ahead / Math.max(4, g.speed - e.v);
      if (Math.abs(e.x - x) < k.w + 0.75) c += k.pickup ? (e.high ? 0 : -0.8) : 40 / (0.4 + Math.max(0, time));
    }
    return c;
  };
  let best = g.x, low = Infinity;
  for (let x = -6; x <= 6; x += 0.5) { const c = cost(x); if (c < low) { low = c; best = x; } }
  const hold = drift(g.curve, g.speed) / (3 + 0.28 * g.speed);
  const wall = g.entities.some((e) => (e.kind === 'barrier' || e.kind === 'cone')
    && e.s - g.s > 0 && e.s - g.s < g.speed * 0.42 && Math.abs(e.x - g.x) < 1.9);
  return { steer: clamp((best - g.x) * 0.55 + hold, -1, 1), pace: 0, jump: wall };
}
