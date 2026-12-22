// 前鏡頭 + MediaPipe 姿勢偵測。影像只在這台裝置上處理，不會存檔也不會上傳。
import { features } from './control.js';

const BASE = new URL('../vendor/mediapipe/', import.meta.url).href;
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24]];

async function download(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下載失敗 ${res.status}`);
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onBytes(b.length); return b; }
  const reader = res.body.getReader(), chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); size += value.length; onBytes(value.length); }
  const out = new Uint8Array(size); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } return out;
}

export class PoseCamera {
  constructor() {
    this.video = Object.assign(document.createElement('video'), { playsInline: true, muted: true, autoplay: true });
    // iPad Safari 對沒放進頁面的影片可能停止更新影格
    this.video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;bottom:0;left:0';
    document.body.append(this.video);
    this.landmarks = null; this.features = null; this.seenAt = 0; this.lastTime = -1; this.stream = null; this.stamp = 0;
  }
  get aspect() { return this.video.videoWidth / this.video.videoHeight || 4 / 3; }
  get live() { return !!this.stream?.active; }

  async open() {
    if (this.live) return;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NotSupported' });
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
  }
  close() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; this.landmarks = this.features = null; }

  /** 載入模型；onProgress(0..1) */
  load(onProgress = () => {}) {
    this.onProgress = onProgress;
    this.loading ??= this.#load().catch((e) => { this.loading = null; throw e; });
    return this.loading;
  }
  async #load() {
    const total = 9_574_032 + 5_777_746; let got = 0;
    const tick = (n) => { got += n; this.onProgress(Math.min(0.97, got / total)); };
    const [{ PoseLandmarker }, wasm, model] = await Promise.all([
      import('../vendor/mediapipe/vision_bundle.js'),
      download(`${BASE}vision_wasm_internal.wasm`, tick), download(`${BASE}pose_landmarker_lite.task`, tick),
    ]);
    const wasmBinaryPath = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
    const files = { wasmLoaderPath: `${BASE}vision_wasm_internal.js`, wasmBinaryPath };
    this.make = (delegate) => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.marker = await this.make('GPU'); } catch (e) { console.warn('GPU 偵測無法使用，改用 CPU', e); this.fallback = true; this.marker = await this.make('CPU'); }
    this.onProgress(1);
  }

  /** 從背景切回來時，瀏覽器可能把影片停住 */
  wakeUp() { if (this.live && this.video.paused) this.video.play().catch(() => {}); }

  /** 有新影格才偵測；回傳這次與上次偵測相隔的秒數，沒有新影格則回傳 0 */
  detect(now) {
    if (!this.marker || !this.live || this.video.readyState < 2 || this.video.currentTime === this.lastTime || now - this.stamp < 36) return 0;
    const dt = Math.min(0.2, (now - this.stamp) / 1000);
    this.lastTime = this.video.currentTime; this.stamp = now;
    let result;
    try { result = this.marker.detectForVideo(this.video, now); } catch (e) {
      if (this.fallback) throw e;
      console.warn('GPU 偵測中斷，改用 CPU', e);
      this.fallback = true; this.marker = null; this.landmarks = this.features = null;
      this.make('CPU').then((m) => { this.marker = m; }, (err) => console.error(err));
      return 0;
    }
    this.landmarks = result.landmarks[0] ?? null;
    this.features = features(this.landmarks, this.aspect);
    if (this.features) this.seenAt = now;
    return dt;
  }

  /** 把鏡像畫面與骨架畫進任何大小的 canvas（置中裁切） */
  draw(canvas, { guide = false } = {}) {
    const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height, vw = this.video.videoWidth, vh = this.video.videoHeight;
    c.fillStyle = '#20262a'; c.fillRect(0, 0, W, H);
    if (!vw) return;
    const k = Math.max(W / vw, H / vh), w = vw * k, h = vh * k, ox = (W - w) / 2, oy = (H - h) / 2;
    c.save(); c.translate(W, 0); c.scale(-1, 1); c.drawImage(this.video, (W - w) / 2, oy, w, h); c.restore();
    const unit = W / 320;
    if (guide) {
      c.setLineDash([12 * unit / 2, 9 * unit / 2]); c.lineWidth = 2.5 * unit; c.strokeStyle = this.features ? '#ffd21f' : '#ffffff';
      c.beginPath(); c.arc(W / 2, H * 0.34, H * 0.15, 0, 7); c.moveTo(W * 0.22, H); c.quadraticCurveTo(W * 0.24, H * 0.56, W / 2, H * 0.55); c.quadraticCurveTo(W * 0.76, H * 0.56, W * 0.78, H); c.stroke(); c.setLineDash([]);
    }
    if (!this.landmarks) return;
    const at = (i) => [ox + (1 - this.landmarks[i].x) * w, oy + this.landmarks[i].y * h], ok = (i) => (this.landmarks[i].visibility ?? 1) > 0.5;
    c.lineCap = 'round'; c.lineWidth = 6 * unit; c.strokeStyle = this.features ? '#ffd21f' : '#ff5a3c';
    for (const [a, b] of BONES) if (ok(a) && ok(b)) { c.beginPath(); c.moveTo(...at(a)); c.lineTo(...at(b)); c.stroke(); }
    c.fillStyle = '#fff'; for (const i of [11, 12, 15, 16]) if (ok(i)) { c.beginPath(); c.arc(...at(i), 6 * unit, 0, 7); c.fill(); }
  }
}
