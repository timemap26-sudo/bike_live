import { Game, autopilot, STAGE } from './game.js';
import { World } from './world.js';
import { PoseCamera } from './pose.js';
import { RiderControl, Calibrator, HandsUp, clamp } from './control.js';
import { Earth } from './earth.js';
import { PLACES } from './routes.js';
import { SIGHTS } from './sights.js';
import { Sound } from './audio.js';
import { SIGN_TEXT, SIGN_FONT } from './scenery.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`bike-live.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`bike-live.${k}`, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};

// 招牌是畫在 canvas 上的，字型要先到
await Promise.race([document.fonts.load(`40px ${SIGN_FONT}`, SIGN_TEXT + Object.values(SIGHTS).flat().map((s) => s[0]).join('')), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});

const world = new World($('view')), camera = new PoseCamera(), sound = new Sound();
let game = new Game(), state = 'boot', input = 'arms', control = new RiderControl('arms');
let calibrator = null, countdown = 0, lostSince = 0, wake = null, flow = 0, handsUp = new HandsUp();
let earth = null, place = 'coast', mapReady = Promise.resolve(), mapProgress = 1; // 真實衛星圖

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

// ---- 選地點 ----
let drive = store.get('drive', 'race'); // race 闖關、cruise 兜風
let traffic = store.get('traffic', true); // 路上有沒有其他車
const newGame = () => new Game(Math.random, earth?.route ?? null, drive === 'cruise', traffic);
function setDrive(d) { drive = d; store.set('drive', d); document.body.dataset.drive = d; showBest(); if (state === 'menu') game = newGame(); }
const bestKey = () => (place === 'coast' ? 'best' : `best.${place}`) + (traffic ? '' : '.empty'); // 沒有車比較好騎，紀錄分開算
/** 換地點。衛星圖載入完才換過去；失敗就留在原地並讓 mapReady 失敗。 */
function choosePlace(id) {
  const data = PLACES.find((p) => p.id === id); place = data ? id : 'coast'; store.set('place', place);
  if (loadingEarth) { loadingEarth.dispose(); loadingEarth = null; }
  showBest(); note('');
  if (earth?.place === data) { mapReady = Promise.resolve(); return mapReady; }
  if (!data) { swapEarth(null); mapReady = Promise.resolve(); return mapReady; }
  const next = loadingEarth = new Earth(data, { road: data.src === 'tw' ? world.mat.road : world.plainRoad, lit: world.mat.lit, anisotropy: 4 });
  mapProgress = 0; note('載入衛星圖…');
  mapReady = next.load((p) => { if (loadingEarth === next) { mapProgress = p; note(`載入衛星圖 ${Math.round(p * 100)}%`); } })
    .then(() => { if (loadingEarth !== next) return; loadingEarth = null; mapProgress = 1; note(''); swapEarth(next); });
  mapReady.catch((e) => {
    next.dispose(); if (loadingEarth !== next) return;
    console.error(e); loadingEarth = null; note('衛星圖載入失敗，請檢查網路，再選一次地點。');
  });
  return mapReady;
}
let loadingEarth = null;
function swapEarth(next) {
  const old = earth; earth = next; world.setEarth(next); showView(); old?.dispose(); if (state === 'menu') game = newGame();
}
/** 衛星圖可以切換空拍／騎士視角；空拍時看不到儀表和後照鏡，改用 HUD 顯示車速與鏡頭畫面 */
function showView() { world.aerial = store.get('aerial', true); $('viewMode').hidden = !earth; $('viewMode').textContent = world.aerial ? '騎士視角' : '空拍視角'; document.body.dataset.aerial = !!earth && world.aerial; }
$('viewMode').addEventListener('click', () => { store.set('aerial', !world.aerial); showView(); });
$('selfView').replaceWith(Object.assign(world.selfCanvas, { id: 'selfView' }));
const note = (t) => { $('placeNote').textContent = t; };
/** 開始前確定地圖好了；回傳 false 表示中途被取消或失敗（畫面上已說明） */
async function waitMap(mine) {
  if (place !== 'coast' && !earth && !loadingEarth) choosePlace(place); // 上次失敗，再試一次
  const tick = setInterval(() => { if (mine === flow && mapProgress < 1) { say('載入衛星圖', `正在抓${PLACES.find((p) => p.id === place)?.name ?? ''}的影像與地形。已完成 ${Math.round(mapProgress * 100)}%`); bar(mapProgress); } }, 150);
  try { await mapReady; } finally { clearInterval(tick); }
  return mine === flow;
}
function mapFailed() { say('衛星圖載入失敗', '請檢查網路連線再試一次，或回主選單改選「海岸公路」。'); bar(0); $('readyRetry').hidden = false; }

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
    try { if (!await waitMap(mine)) return; } catch { if (mine === flow) mapFailed(); return; }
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
async function startTouch() {
  const mine = ++flow; calibrator = null; camera.close(); setInput('touch');
  if (place !== 'coast' && (!earth || loadingEarth)) {
    $('readyRetry').hidden = true; setState('ready');
    try { if (!await waitMap(mine)) return; } catch { if (mine === flow) mapFailed(); return; }
  }
  begin();
}
function begin() { seen.clear(); game = newGame(); shown = {}; control.reset(); count(3); }
function count(n) { countdown = n + 0.4; lastTick = 0; jumpNow = false; setState('count'); }
function pause(title = '暫停', text = '') {
  if (state !== 'ride' && state !== 'count') return;
  $('pausedTitle').textContent = title; $('pausedText').textContent = text; $('recenter').hidden = input === 'touch'; setState('paused');
}
function resume() { lostSince = 0; count(2); }
function menu() { flow++; calibrator = null; camera.close(); game = newGame(); setState('menu'); showBest(); }
function showBest() { if (drive === 'cruise') { $('best').textContent = ''; return; } const b = store.get(bestKey(), 0); $('best').textContent = b ? `最高分 ${b.toLocaleString()}` : ''; }
let recentering = false;
const seen = new Set(); // 這一趟路過的景點
const askHands = () => { handsUp = new HandsUp(); $('handsHint').hidden = !(input === 'arms' || input === 'stand') || !camera.live; };
const listStats = (rows) => $('overStats').replaceChildren(...rows.flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
/** 換到清單上的下一條路線；鏡頭已校正好就不用重來 */
async function rideNext() {
  const i = PLACES.findIndex((p) => p.id === place), id = PLACES[(i + 1) % PLACES.length].id, mine = ++flow;
  $('place').value = id; choosePlace(id).catch(() => {}); calibrator = null; $('readyRetry').hidden = true; setState('ready');
  try { if (!await waitMap(mine)) return; } catch { if (mine === flow) mapFailed(); return; }
  if (input !== 'touch' && !(camera.live && control.neutral)) startCamera(); else begin();
}
function finish() {
  $('next').hidden = !earth; $('overTotal').hidden = drive === 'cruise';
  if (drive === 'cruise') {
    askHands(); $('overTitle').textContent = '兜風完成！';
    listStats([['騎了', `${(game.s / 1000).toFixed(1)} 公里`], ...(earth ? [['路過景點', seen.size ? [...seen].join('、') : '—']] : []), ['珍珠奶茶', `${game.teas} 杯`]]);
    setState('over'); return;
  }
  const best = store.get(bestKey(), 0), record = game.score > best;
  if (record) store.set(bestKey(), game.score);
  askHands();
  $('overTitle').textContent = record ? '新紀錄！' : game.finished ? '騎完了！' : '時間到'; $('overScore').textContent = game.score.toLocaleString();
  listStats([['騎了', `${(game.s / 1000).toFixed(1)} 公里`], ['貼車超越', `${game.near} 次`], ['珍珠奶茶', `${game.teas} 杯`], ['摔車', `${game.crashes} 次`], ['最高分', store.get(bestKey(), 0).toLocaleString()]]);
  setState('over');
}

$('setup').addEventListener('submit', (e) => { e.preventDefault(); sound.start(); recentering = false; startCamera(); });
for (const id of ['touch', 'readyTouch']) $(id).addEventListener('click', () => { sound.start(); startTouch(); });
$('readyRetry').addEventListener('click', () => (input === 'touch' ? startTouch() : startCamera()));
for (const id of ['readyBack', 'quit', 'home']) $(id).addEventListener('click', menu);
$('pause').addEventListener('click', () => pause());
$('resume').addEventListener('click', resume);
$('recenter').addEventListener('click', () => { recentering = true; calibrator = new Calibrator(); bar(0); setState('ready'); });
const again = () => { if (input !== 'touch' && !camera.live) { recentering = false; startCamera(); } else begin(); };
$('again').addEventListener('click', again);
$('next').addEventListener('click', rideNext);
$('mute').addEventListener('click', () => { const m = sound.toggle(); $('mute').textContent = m ? '聲音關' : '聲音開'; $('mute').setAttribute('aria-pressed', m); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.ctx?.suspend(); } else { sound.ctx?.resume(); camera.wakeUp(); } });
addEventListener('resize', () => world.resize());

// ---- HUD ----
let shown = {};
const text = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
function toast(msg, bad = false) { const t = $('toast'); t.textContent = msg; t.className = ''; void t.offsetWidth; t.className = bad ? 'show bad' : 'show'; }
function react(e) {
  if ((e.type !== 'over' && e.type !== 'finish') || state === 'ride') sound.play(e);
  if (e.type === 'near') toast(e.combo > 1 ? `貼車 ×${e.combo}  +${e.points}` : `貼車 +${e.points}`);
  if (e.type === 'tea' && e.high) toast('空中珍奶 +150');
  if (e.type === 'crash') { world.shake = 1; toast('撞到了！ 少 3 秒', true); }
  if (e.type === 'finish' && drive === 'cruise') sound.play({ type: 'gate' });
  if (e.type === 'curb') world.shake = Math.max(world.shake, 0.18);
  if (e.type === 'land') world.shake = Math.max(world.shake, 0.25);
  if (e.type === 'gate') toast(`${earth ? `檢查站 ${game.stage}` : e.zone.name}  +${e.gain} 秒`);
  if (e.type === 'over' || e.type === 'finish') finish();
}
function hud() {
  const relaxed = drive === 'cruise', left = Math.max(0, game.length - game.s);
  text('time', relaxed ? (left / 1000).toFixed(1) : String(Math.ceil(game.time))); text('score', game.score.toLocaleString()); text('speed', String(Math.round(game.speed * 3.6))); text('combo', game.combo > 1 ? `連擊 ×${game.combo}` : '');
  text('zone', relaxed ? '公里到終點' : `下一站 ${Math.max(0, Math.ceil(STAGE - (game.s % STAGE)))} m`);
  const low = !relaxed && game.time < 10; if (shown.low !== low) { shown.low = low; document.querySelector('.time').classList.toggle('low', low); }
}

// ---- 主迴圈 ----
let last = performance.now(), lastTick = 0, frames = 0, since = last;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  let poseDt = 0;
  if (input !== 'touch' && (calibrator || state === 'ride' || state === 'count' || state === 'paused' || state === 'over')) {
    try { poseDt = camera.detect(now); } catch (e) { console.error(e); }
    if (poseDt) {
      const o = control.update(camera.features, poseDt); if (o.jump) jumpNow = true;
      if (state === 'over' && !$('handsHint').hidden) {
        const go = handsUp.update(camera.features, poseDt); $('handsBar').style.width = `${handsUp.progress * 100}%`;
        text('handsText', handsUp.armed || handsUp.held ? '雙手舉高，再騎一次' : '先把雙手放下，再舉高就能再騎一次');
        if (go) again();
      }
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

  if (state === 'menu') { if (game.over) game = newGame(); game.time = 45; for (const e of game.update(dt, autopilot(game))) if (e.type === 'crash') game.speed = 24; }
  if (state === 'count') {
    countdown -= dt; const n = Math.ceil(countdown);
    if (n !== lastTick) { lastTick = n; if (n > 0) { $('count').textContent = n; sound.play({ type: 'tick' }); } }
    if (countdown <= 0) { setState('ride'); sound.play({ type: 'go' }); jumpNow = false; camera.seenAt = now; }
  }
  if (state === 'ride') {
    const before = game.s;
    for (const e of game.update(dt, readInput())) react(e);
    for (const s of earth?.passed(before, game.s) ?? []) { seen.add(s.name); if (drive === 'cruise') { toast(s.name); sound.play({ type: 'tea' }); } }
  }
  if (state !== 'menu' && state !== 'boot') hud();
  if (earth && shown.credit !== earth.credit) text('credit', earth.credit); else if (!earth) text('credit', '');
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
  pick('drive', drive); document.body.dataset.drive = drive;
  for (const el of document.querySelectorAll('[name=drive]')) el.addEventListener('change', () => setDrive(el.value));
  $('traffic').checked = traffic;
  $('traffic').addEventListener('change', (e) => { traffic = e.target.checked; store.set('traffic', traffic); showBest(); if (state === 'menu') game = newGame(); });
  const select = $('place');
  for (const group of new Set(PLACES.map((p) => p.group))) {
    const g = document.createElement('optgroup'); g.label = `真實衛星圖・${group}`; select.append(g);
    for (const p of PLACES.filter((q) => q.group === group)) g.append(new Option(`${p.name}（${p.road}，${p.length / 1000} 公里）`, p.id));
  }
  select.addEventListener('change', () => { choosePlace(select.value).catch(() => {}); });
}
setInput('arms'); showBest(); setState('menu'); game = newGame();
{ const saved = store.get('place', 'coast'); if (PLACES.some((p) => p.id === saved)) { $('place').value = saved; choosePlace(saved).catch(() => {}); } }
 requestAnimationFrame(frame);
if ('serviceWorker' in navigator && self === top && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// 測試與除錯用
window.bikeLive = { get game() { return game; }, get state() { return state; }, get control() { return control; }, get earth() { return earth; }, camera, world };
