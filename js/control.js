// 把 MediaPipe 的身體關鍵點換算成騎車動作。純函式與純狀態，不碰 DOM，方便測試。
//
// 座標一律先轉成「照鏡子」的方向：玩家的右邊 = x 變大；y 向下為正；
// x 乘上畫面長寬比，所以角度與距離不會被拉扁。

const L_EAR = 7, R_EAR = 8, L_SHOULDER = 11, R_SHOULDER = 12, L_WRIST = 15, R_WRIST = 16;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const slope = (l, r) => Math.atan2(r.y - l.y, r.x - l.x);

/** 從 33 個關鍵點取出需要的特徵；肩膀看不清楚時回傳 null。 */
export function features(landmarks, aspect) {
  if (!landmarks || landmarks.length < 17) return null;
  const at = (i) => ({
    x: (1 - landmarks[i].x) * aspect,
    y: landmarks[i].y,
    v: landmarks[i].visibility ?? 1,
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

/**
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
    this.reset();
  }
  reset() {
    this.steerFilter.reset(); this.reachFilter.reset();
    this.pace = 0; this.handsUp = false;
    this.output = { steer: 0, pace: 0, jump: false };
  }
  /** 回傳 { steer: -1..1, pace: -1 煞車 | 0 巡航 | 1 衝刺, jump: 只在抬手瞬間為 true } */
  update(f, dt) {
    const n = this.neutral;
    if (!f || !n) return { ...this.output, jump: false };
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
