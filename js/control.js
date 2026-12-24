// 把 MediaPipe 的身體關鍵點換算成騎車動作。純函式與純狀態，不碰 DOM，方便測試。
//
// 座標一律先轉成「照鏡子」的方向：玩家的右邊 = x 變大；y 向下為正；
// x 乘上畫面長寬比，所以角度與距離不會被拉扁。

const L_EAR = 7, R_EAR = 8, L_SHOULDER = 11, R_SHOULDER = 12, L_ELBOW = 13, R_ELBOW = 14, L_WRIST = 15, R_WRIST = 16;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const slope = (l, r) => Math.atan2(r.y - l.y, r.x - l.x);

// 上臂、整隻手臂（到手腕）大約是肩寬的幾倍
const UPPER_ARM = 0.8, WHOLE_ARM = 1.5;

/**
 * 兩手向兩側抬多高：-1 垂下、0 平舉、1 舉到頭上；看不清楚時回傳 null。
 * 平舉時手腕常常超出畫面，所以以手肘為主，手腕看得到才一起算。
 * 兩手取平均，身體側彎時一高一低會互相抵消，不會影響車速。
 */
function armLift(ls, rs, le, re, lw, rw, width) {
  // 超出畫面的手肘，模型仍會估出可用的位置；在畫面裡卻看不清楚（被擋住）才不採用
  const usable = (p) => p.v > 0.5 || p.edge;
  if (!usable(le) || !usable(re)) return null;
  const height = (l, r, length) => (clamp((ls.y - l.y) / (width * length), -1, 1) + clamp((rs.y - r.y) / (width * length), -1, 1)) / 2;
  const trust = 0.5 * clamp((Math.min(lw.v, rw.v) - 0.5) / 0.3, 0, 1);
  return height(le, re, UPPER_ARM) * (1 - trust) + height(lw, rw, WHOLE_ARM) * trust;
}

/** 從 33 個關鍵點取出需要的特徵；肩膀看不清楚時回傳 null。 */
export function features(landmarks, aspect) {
  if (!landmarks || landmarks.length < 17) return null;
  const at = (i) => ({
    x: (1 - landmarks[i].x) * aspect,
    y: landmarks[i].y,
    v: landmarks[i].visibility ?? 1,
    edge: landmarks[i].x < 0.05 || landmarks[i].x > 0.95 || landmarks[i].y > 0.9,
  });
  const ls = at(L_SHOULDER), rs = at(R_SHOULDER);
  if (ls.v < 0.5 || rs.v < 0.5) return null;
  const width = dist(ls, rs);
  if (width < 0.05) return null;
  const le = at(L_EAR), re = at(R_EAR), lw = at(L_WRIST), rw = at(R_WRIST);
  const shoulder = mid(ls, rs), head = mid(le, re);
  const hands = lw.v > 0.5 && rw.v > 0.5 && lw.y < 1.05 && rw.y < 1.05;
  return {
    x: shoulder.x,
    y: shoulder.y,
    width,
    neck: Math.atan2(head.x - shoulder.x, shoulder.y - head.y),
    roll: slope(ls, rs),
    ears: slope(le, re),
    // 兩手太靠近時角度不可靠，就不採用
    bar: hands && rw.x - lw.x > width * 0.4 ? slope(lw, rw) : null,
    lift: armLift(ls, rs, at(L_ELBOW), at(R_ELBOW), lw, rw, width),
    handsY: hands ? Math.max(lw.y, rw.y) : null, // 較低的那隻手
  };
}

/** One Euro filter：慢動作時壓抖動，快動作時不拖延。 */
export class OneEuro {
  constructor(minCutoff = 1.6, beta = 0.9, dCutoff = 1) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }
  reset() { this.x = null; this.dx = 0; }
  next(value, dt) {
    if (this.x === null) { this.x = value; return value; }
    const alpha = (cutoff) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
    this.dx += alpha(this.dCutoff) * ((value - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}

const median = (list) => {
  const s = list.filter((v) => v !== null).sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : null;
};

/** 開始前請玩家坐好約一秒，記下他的自然姿勢。 */
export class Calibrator {
  constructor(needed = 24) { this.needed = needed; this.samples = []; }
  get progress() { return clamp(this.samples.length / this.needed, 0, 1); }
  /** 回傳提示代碼：'missing' | 'close' | 'far' | 'moving' | 'ok' */
  push(f, aspect) {
    if (!f) { this.samples = []; return 'missing'; }
    if (f.width > 0.66 * aspect) { this.samples = []; return 'close'; }
    if (f.width < 0.13 * aspect) { this.samples = []; return 'far'; }
    const last = this.samples.at(-1);
    if (last && (Math.abs(f.x - last.x) > 0.12 * f.width || Math.abs(f.roll - last.roll) > 0.12)) {
      this.samples = []; return 'moving';
    }
    this.samples.push(f);
    return 'ok';
  }
  get done() { return this.samples.length >= this.needed; }
  result() {
    const n = {};
    for (const key of ['x', 'y', 'width', 'neck', 'roll', 'ears', 'bar', 'handsY']) {
      n[key] = median(this.samples.map((s) => s[key]));
    }
    return n;
  }
}

// 抬手油門：側彎幾度算轉到底（標準靈敏度），以及手抬多高對應油門 0 和 1
const FULL_LEAN = 25 * Math.PI / 180, LIFT_IDLE = -0.8, LIFT_FULL = 0.7;

/** 騎完後「雙手舉高再騎一次」：要先放下過，再舉高並維持一下，才不會因為衝線時手還舉著就直接重來。 */
export class HandsUp {
  constructor(hold = 0.8) { this.hold = hold; this.armed = false; this.held = 0; this.low = 0; }
  get progress() { return clamp(this.held / this.hold, 0, 1); }
  /** 回傳 true 表示這一刻達成 */
  update(f, dt) {
    const lift = f?.lift ?? null;
    if (!f) { this.held = 0; return false; }
    if (lift === null || lift < 0.15) { this.held = 0; if ((this.low += dt) > 0.3) this.armed = true; return false; }
    this.low = 0;
    if (!this.armed || lift < 0.5) { this.held = Math.max(0, this.held - dt * 2); return false; }
    this.held += dt;
    if (this.held < this.hold) return false;
    this.armed = false; return true;
  }
}

/**
 * mode 'arms' ：iPad 架著，身體側彎多少就轉多少；雙手向兩側抬越高，車速越快。
 * mode 'stand'：iPad 架著，身體往哪邊倒就往哪邊騎，轉動手上的「把手」也算。
 * mode 'held' ：雙手拿著 iPad 當把手轉。機身右轉時，鏡頭裡的人會往左倒，所以方向相反。
 */
export class RiderControl {
  constructor(mode = 'stand', sensitivity = 1) {
    this.mode = mode;
    this.sensitivity = sensitivity;
    this.neutral = null;
    this.steerFilter = new OneEuro();
    this.reachFilter = new OneEuro(1.4, 0.6);
    this.liftFilter = new OneEuro(1.4, 0.6);
    this.reset();
  }
  reset() {
    this.steerFilter.reset(); this.reachFilter.reset(); this.liftFilter.reset();
    this.throttle = 0; this.armsLost = 0;
    this.pace = 0; this.handsUp = false;
    this.output = { steer: 0, pace: 0, jump: false };
  }
  /** 側彎角度與手的高度都是連續量，直接等比例換算。 */
  updateArms(f, n, dt) {
    const roll = f.roll - n.roll, neck = f.neck - n.neck;
    // 三種估計取加權平均：肩膀傾斜、頭頸傾斜、上半身橫移（從腰到肩約 1.25 個肩寬）
    const lean = 0.5 * roll + 0.25 * neck + 0.25 * clamp((f.x - n.x) / n.width / 1.25, -0.8, 0.8);
    const raw = this.steerFilter.next(lean / FULL_LEAN * this.sensitivity, dt), dead = 0.05;
    const steer = Math.sign(raw) * clamp((Math.abs(raw) - dead) / (1 - dead), 0, 1);

    if (f.lift !== null) {
      this.armsLost = 0;
      this.throttle = clamp((this.liftFilter.next(f.lift, dt) - LIFT_IDLE) / (LIFT_FULL - LIFT_IDLE), 0, 1);
    } else if ((this.armsLost += dt) > 0.8) {
      this.throttle = Math.max(0, this.throttle - dt); // 看不到手就慢慢收油門
      this.liftFilter.reset();
    }
    this.output = { steer, pace: 0, throttle: this.throttle, jump: false };
    return this.output;
  }
  /**
   * 回傳 { steer: -1..1, pace: -1 煞車 | 0 巡航 | 1 衝刺, jump: 只在抬手瞬間為 true }；
   * 'arms' 模式另外有 throttle: 0..1，車速由它決定。
   */
  update(f, dt) {
    const n = this.neutral;
    if (!f || !n) return { ...this.output, jump: false };
    if (this.mode === 'arms') return this.updateArms(f, n, dt);
    const roll = f.roll - n.roll, neck = f.neck - n.neck;
    let raw;
    if (this.mode === 'held') {
      raw = -2.2 * (roll + neck + (f.ears - n.ears)) / 3;
    } else {
      raw = 0.9 * clamp((f.x - n.x) / n.width, -1, 1) + 1.1 * neck + 1.3 * roll;
      if (f.bar !== null) raw += 0.9 * clamp(f.bar - (n.bar ?? 0), -0.6, 0.6);
    }
    raw = this.steerFilter.next(raw * this.sensitivity, dt);
    const dead = 0.07;
    const steer = Math.sign(raw) * clamp((Math.abs(raw) - dead) / (1 - dead), 0, 1);

    // 離鏡頭近 = 肩膀看起來變寬。進出門檻不同，避免在邊界一直跳動。
    const reach = this.reachFilter.next(f.width / n.width - 1, dt);
    if (reach > 0.1) this.pace = 1;
    else if (reach < -0.11) this.pace = -1;
    else if ((this.pace === 1 && reach < 0.05) || (this.pace === -1 && reach > -0.06)) this.pace = 0;

    // 雙手都抬過肩膀才算跳；放下後才能再跳一次。
    let jump = false;
    if (this.mode === 'stand' && f.handsY !== null) {
      const rest = n.handsY ?? Infinity;
      const lifted = f.handsY < f.y - 0.1 * f.width && f.handsY < rest - 0.35 * f.width;
      if (lifted && !this.handsUp) jump = true;
      if (lifted) this.handsUp = true;
      else if (f.handsY > f.y + 0.1 * f.width || f.handsY > rest - 0.2 * f.width) this.handsUp = false;
    }
    this.output = { steer, pace: this.pace, jump };
    return this.output;
  }
}
