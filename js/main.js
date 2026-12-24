import { Game, autopilot, STAGE } from './game.js';
import { World } from './world.js';
import { PoseCamera } from './pose.js';
import { RiderControl, Calibrator, clamp } from './control.js';
import { Sound } from './audio.js';
import { SIGN_TEXT, SIGN_FONT } from './scenery.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`bike-live.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`bike-live.${k}`, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};

// 招牌是畫在 canvas 上的，字型要先到
await Promise.race([document.fonts.load(`40px ${SIGN_FONT}`, SIGN_TEXT), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});

const world = new World($('view')), camera = new PoseCamera(), sound = new Sound();
let game = new Game(), state = 'boot', input = 'arms', control = new RiderControl('arms');
let calibrator = null, countdown = 0, lostSince = 0, wake = null, flow = 0;

const setState = (s) => { state = s; document.body.dataset.state = s; world.menu = s === 'menu'; if (s === 'ride') keepAwake(); };
const setInput = (i) => { input = i; document.body.dataset.input = i; world.showSelf(i !== 'touch'); };
async function keepAwake() { if (wake || !navigator.wakeLock) return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* 省電模式 */ } }

// ---- 鍵盤與手指 ----
const keys = new Set(), touch = { steer: 0, id: null, from: 0 }, pads = { brake: false, turbo: false };
let jumpNow = false;
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && state === 'ride') e.preventDefault();
  if (e.code === 'Escape') state === 'ride' ? pause() : state === 'paused' && resume();
  if (e.code === 'Space' && !e.repeat) jumpNow = true;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const view = $('view');
view.addEventListener('pointerdown', (e) => { if (touch.id === null) { touch.id = e.pointerId; touch.from = e.clientX; view.setPointerCapture(e.pointerId); } });
view.addEventListener('pointermove', (e) => { if (e.pointerId === touch.id) touch.steer = clamp((e.clientX - touch.from) / Math.min(150, innerWidth * 0.2), -1, 1); });
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, (e) => { if (e.pointerId === touch.id) { touch.id = null; touch.steer = 0; } });
for (const [id, name] of [['padBrake', 'brake'], ['padTurbo', 'turbo']]) {
  const el = $(id), set = (on) => { pads[name] = on; el.classList.toggle('on', on); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); set(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => set(false));
}
$('padJump').addEventListener('pointerdown', () => { jumpNow = true; });

function readInput() {
  const held = (...c) => c.some((k) => keys.has(k));
  const left = held('ArrowLeft', 'KeyA'), right = held('ArrowRight', 'KeyD');
  const pose = input === 'touch' ? { steer: touch.steer, pace: 0 } : control.output;
  const out = {
    steer: left || right ? (right ? 1 : 0) - (left ? 1 : 0) : pose.steer,
    pace: held('ArrowUp', 'KeyW') || pads.turbo ? 1 : held('ArrowDown', 'KeyS') || pads.brake ? -1 : pose.pace,
    jump: jumpNow,
  };
  if (out.pace === 0) out.throttle = pose.throttle; // 按鍵優先
  jumpNow = false;
  return out;
}

// ---- 流程 ----
const MESSAGES = {
  missing: ['看不到你', '請坐到鏡頭前，讓頭和兩邊肩膀都進到虛線裡。'],
  close: ['退後一點', '離 iPad 大約一個手臂遠，兩邊肩膀都要入鏡。'],
  far: ['靠近一點', '人在畫面裡太小了。'],
  moving: ['坐好別動', '雙手握拳舉在胸前，像握著重機把手。'],
  ok: ['坐好別動', '雙手握拳舉在胸前，像握著重機把手。'],
  arms: ['坐好別動', '身體坐正，雙手自然放下。開始後雙手向兩側抬起來加速。'],
  held: ['拿正 iPad', '雙手拿好、螢幕打直，看著鏡頭別動。記得鎖定螢幕旋轉。'],
};
function say(title, text) { if ($('readyTitle').textContent !== title) $('readyTitle').textContent = title; if ($('readyText').textContent !== text) $('readyText').textContent = text; }
const bar = (v) => { $('readyBar').style.width = `${Math.round(v * 100)}%`; };

async function startCamera() {
  const mine = ++flow;
  const mode = document.querySelector('[name=mode]:checked').value, sense = +document.querySelector('[name=sense]:checked').value;
  store.set('rideMode', mode); store.set('sense', sense);
  setInput(mode); control = new RiderControl(mode, sense); calibrator = null;
  $('readyRetry').hidden = true; setState('ready'); bar(0);
  say('準備鏡頭', '請允許使用相機。影像只在這台裝置上辨識，不會錄影也不會上傳。');
  try {
    const loading = camera.load((p) => { if (mine === flow && !calibrator) { bar(p); if (camera.live) say('載入動作辨識', `第一次約 15 MB，之後會快很多。已完成 ${Math.round(p * 100)}%`); } });
    loading.catch(() => {});
    await camera.open();
    if (mine !== flow) { if (state === 'menu' || input === 'touch') camera.close(); return; }
    await loading;
    if (mine !== flow) return;
    calibrator = new Calibrator(); bar(0);
  } catch (e) {
    if (mine !== flow) return;
    console.error(e);
    const why = {
      NotAllowedError: ['相機沒有開啟', '請在瀏覽器的網站設定允許使用相機，再按一次。如果是在 Claude App 裡開啟，請改用 Safari。'],
      NotFoundError: ['找不到相機', '這台裝置沒有可用的前鏡頭，可以改用手指玩。'],
      NotReadableError: ['相機被占用', '請關掉其他正在使用相機的 App，再試一次。'],
      NotSupported: ['這裡不能用相機', '請用 Safari 開啟 https 網址。'],
    }[e.name] ?? ['載入失敗', '請檢查網路連線，再試一次。'];
    say(...why); bar(0); $('readyRetry').hidden = false;
  }
}
function startTouch() { flow++; calibrator = null; camera.close(); setInput('touch'); begin(); }
function begin() { game = new Game(); shown = {}; control.reset(); count(3); }
function count(n) { countdown = n + 0.4; lastTick = 0; jumpNow = false; setState('count'); }
function pause(title = '暫停', text = '') {
  if (state !== 'ride' && state !== 'count') return;
  $('pausedTitle').textContent = title; $('pausedText').textContent = text; $('recenter').hidden = input === 'touch'; setState('paused');
}
function resume() { lostSince = 0; count(2); }
function menu() { flow++; calibrator = null; camera.close(); game = new Game(); setState('menu'); showBest(); }
function showBest() { const b = store.get('best', 0); $('best').textContent = b ? `最高分 ${b.toLocaleString()}` : ''; }
let recentering = false;
function finish() {
  const best = store.get('best', 0), record = game.score > best;
  if (record) store.set('best', game.score);
  $('overTitle').textContent = record ? '新紀錄！' : '時間到'; $('overScore').textContent = game.score.toLocaleString();
  $('overStats').replaceChildren(...[['騎了', `${(game.s / 1000).toFixed(1)} 公里`], ['貼車超越', `${game.near} 次`], ['珍珠奶茶', `${game.teas} 杯`], ['摔車', `${game.crashes} 次`], ['最高分', store.get('best', 0).toLocaleString()]]
    .flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
  setState('over');
}

$('setup').addEventListener('submit', (e) => { e.preventDefault(); sound.start(); recentering = false; startCamera(); });
for (const id of ['touch', 'readyTouch']) $(id).addEventListener('click', () => { sound.start(); startTouch(); });
$('readyRetry').addEventListener('click', startCamera);
for (const id of ['readyBack', 'quit', 'home']) $(id).addEventListener('click', menu);
$('pause').addEventListener('click', () => pause());
$('resume').addEventListener('click', resume);
$('recenter').addEventListener('click', () => { recentering = true; calibrator = new Calibrator(); bar(0); setState('ready'); });
$('again').addEventListener('click', () => { if (input !== 'touch' && !camera.live) { recentering = false; startCamera(); } else begin(); });
$('mute').addEventListener('click', () => { const m = sound.toggle(); $('mute').textContent = m ? '聲音關' : '聲音開'; $('mute').setAttribute('aria-pressed', m); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.ctx?.suspend(); } else { sound.ctx?.resume(); camera.wakeUp(); } });
addEventListener('resize', () => world.resize());

// ---- HUD ----
let shown = {};
const text = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
function toast(msg, bad = false) { const t = $('toast'); t.textContent = msg; t.className = ''; void t.offsetWidth; t.className = bad ? 'show bad' : 'show'; }
function react(e) {
  if (e.type !== 'over' || state === 'ride') sound.play(e);
  if (e.type === 'near') toast(e.combo > 1 ? `貼車 ×${e.combo}  +${e.points}` : `貼車 +${e.points}`);
  if (e.type === 'tea' && e.high) toast('空中珍奶 +150');
  if (e.type === 'crash') { world.shake = 1; toast('撞到了！ 少 3 秒', true); }
  if (e.type === 'curb') world.shake = Math.max(world.shake, 0.18);
  if (e.type === 'land') world.shake = Math.max(world.shake, 0.25);
  if (e.type === 'gate') toast(`${e.zone.name}  +${e.gain} 秒`);
  if (e.type === 'over') finish();
}
function hud() {
  text('time', String(Math.ceil(game.time))); text('score', game.score.toLocaleString()); text('combo', game.combo > 1 ? `連擊 ×${game.combo}` : '');
  text('zone', `下一站 ${Math.max(0, Math.ceil(STAGE - (game.s % STAGE)))} m`);
  const low = game.time < 10; if (shown.low !== low) { shown.low = low; document.querySelector('.time').classList.toggle('low', low); }
}

// ---- 主迴圈 ----
let last = performance.now(), lastTick = 0, frames = 0, since = last;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  let poseDt = 0;
  if (input !== 'touch' && (calibrator || state === 'ride' || state === 'count' || state === 'paused')) {
    try { poseDt = camera.detect(now); } catch (e) { console.error(e); }
    if (poseDt) {
      const o = control.update(camera.features, poseDt); if (o.jump) jumpNow = true;
      if (state !== 'ready') { camera.draw(world.selfCanvas); world.selfTexture.needsUpdate = true; }
    }
  }
  if (state === 'ready' && camera.live) {
    camera.draw($('preview'), { guide: true });
    if (calibrator && poseDt) {
      const hint = calibrator.push(camera.features, camera.aspect);
      say(...(MESSAGES[(hint === 'ok' || hint === 'moving') && input !== 'stand' ? input : hint])); bar(calibrator.progress);
      if (calibrator.done) { control.neutral = calibrator.result(); control.reset(); calibrator = null; recentering ? (recentering = false, resume()) : begin(); }
    }
  }
  if (state === 'ride' && input !== 'touch') {
    if (!camera.live) pause('鏡頭中斷了', '回主選單重新開啟鏡頭，就能再上路。');
    else if (now - camera.seenAt > 1500) pause('看不到你', '坐回鏡頭前，會自動繼續。'), lostSince = now;
  } else if (state === 'paused' && lostSince && camera.features && now - lostSince > 700) resume();

  if (state === 'menu') { game.time = 45; for (const e of game.update(dt, autopilot(game))) if (e.type === 'crash') game.speed = 24; }
  if (state === 'count') {
    countdown -= dt; const n = Math.ceil(countdown);
    if (n !== lastTick) { lastTick = n; if (n > 0) { $('count').textContent = n; sound.play({ type: 'tick' }); } }
    if (countdown <= 0) { setState('ride'); sound.play({ type: 'go' }); jumpNow = false; camera.seenAt = now; }
  }
  if (state === 'ride') for (const e of game.update(dt, readInput())) react(e);
  if (state !== 'menu' && state !== 'boot') hud();
  sound.ride(game.speed, game.turbo, state === 'ride');
  if (state !== 'ready' || frames % 3 === 0) world.render(game, state === 'ride' || state === 'menu' ? dt : 0.0001, now / 1000);
  frames++;
  if (now - since > 2500) { if (state === 'ride' || state === 'menu') world.tune(frames * 1000 / (now - since)); frames = 0; since = now; }
}

{
  const pick = (name, v) => { const el = [...document.querySelectorAll(`[name=${name}]`)].find((i) => i.value === String(v)); if (el) el.checked = true; };
  pick('mode', store.get('rideMode', 'arms')); pick('sense', store.get('sense', 1));
  // 選單的操作說明跟著選擇的模式換
  const show = () => { const arms = document.querySelector('[name=mode]:checked').value === 'arms'; for (const el of document.querySelectorAll('.moves')) el.hidden = (el.id === 'movesArms') !== arms; };
  for (const el of document.querySelectorAll('[name=mode]')) el.addEventListener('change', show);
  show();
}
setInput('arms'); showBest(); setState('menu'); requestAnimationFrame(frame);
if ('serviceWorker' in navigator && self === top && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// 測試與除錯用
window.bikeLive = { get game() { return game; }, get state() { return state; }, get control() { return control; }, camera, world };
