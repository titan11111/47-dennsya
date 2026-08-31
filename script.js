(function () {
'use strict';

/* =========================================================
   車種定義（＝難易度）
   ========================================================= */
var TRAINS = {
  local: {
    name: 'ローカル線', station: 'みなみ野', gaugeMax: 120,
    vmax: 95, power: 0.95, powerSteps: 4,
    brake: 1.25, brakeSteps: 8, brakeLag: 0.45, powerLag: 0.35,
    target: 900, startSpeed: 0, startNotch: 0,
    targetTime: 84, timeLimit: 120,
    limits: [{ from: 700, to: 900, limit: 45 }],
    catenary: true, sleeperSp: 5, eye: 2.4, sky: 'day', body: '#2f7fd0'
  },
  diesel: {
    name: 'ディーゼル', station: '木ノ内', gaugeMax: 100,
    vmax: 85, power: 0.50, powerSteps: 4,
    brake: 0.95, brakeSteps: 8, brakeLag: 0.70, powerLag: 0.55,
    target: 850, startSpeed: 0, startNotch: 0,
    targetTime: 101, timeLimit: 140,
    limits: [{ from: 720, to: 850, limit: 40 }],
    catenary: false, sleeperSp: 5, eye: 2.5, sky: 'evening', body: '#d06a2f'
  },
  shinkansen: {
    name: '新幹線', station: '中央さくら', gaugeMax: 300,
    vmax: 285, power: 0.72, powerSteps: 5,
    brake: 1.90, brakeSteps: 8, brakeLag: 0.85, powerLag: 0.5,
    target: 3200, startSpeed: 235, startNotch: 3,
    targetTime: 91, timeLimit: 130,
    limits: [{ from: 2500, to: 3000, limit: 130 }, { from: 3000, to: 3200, limit: 70 }],
    catenary: true, sleeperSp: 10, eye: 3.2, sky: 'morning', body: '#e8eef7'
  }
};

var GRADES = [
  { g: 'S', t: '寸止め成功', c: '#ffd166' },
  { g: 'A', t: 'みごとな停止', c: '#39d98a' },
  { g: 'B', t: '許容範囲', c: '#6fa8dc' },
  { g: 'C', t: 'ぎりぎり停止', c: '#c9d4e2' },
  { g: 'D', t: '停止位置不良', c: '#ff7b7b' }
];

/* =========================================================
   DOM
   ========================================================= */
var $ = function (id) { return document.getElementById(id); };
var cv = $('cv'), ctx = cv.getContext('2d');
var gaugeCv = $('gauge'), gctx = gaugeCv.getContext('2d');
var elStation = $('hStation'), elLimit = $('hLimit'), elLimitBox = $('limitBox'), elTime = $('hTime');
var elMsg = $('msg'), elAts = $('atsWarn');
var elDNum = $('dNum'), elDBar = $('distBar');
var elNotchBig = $('notchBig'), elSegs = $('notchSegs');
var titleScreen = $('titleScreen'), resultScreen = $('resultScreen');

var W = 0, H = 0, dpr = 1;
function resize() {
  var host = $('screen-wrap') || cv.parentElement;
  var r = host.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(1, Math.round(r.width));
  H = Math.max(1, Math.round(r.height));
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cv.dataset.logicalWidth = String(W);
  cv.dataset.logicalHeight = String(H);

  var gr = gaugeCv.getBoundingClientRect();
  var gs = Math.max(1, Math.round(Math.min(gr.width || 72, gr.height || 72)));
  gaugeCv.width = gs * dpr; gaugeCv.height = gs * dpr;
  gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  gaugeSize = gs;
}
var gaugeSize = 72;
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
if (window.ResizeObserver) {
  var ro = new ResizeObserver(function () { resize(); });
  var wrap = $('screen-wrap');
  var deck = $('control-deck');
  if (wrap) ro.observe(wrap);
  if (deck) ro.observe(deck);
}

/* =========================================================
   Audio（合成のみ・外部ファイルなし）
   ========================================================= */
var audioCtx = null, master = null, muted = false;
try { muted = localStorage.getItem('dennsya046_mute') === '1'; } catch (e) {}
var motorOsc = null, motorGain = null, motorFilter = null;
var hissSrc = null, hissGain = null;
var noiseBuf = null;

function getCtx() {
  if (!audioCtx) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    master = audioCtx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(audioCtx.destination);
    var len = Math.floor(audioCtx.sampleRate * 2);
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return audioCtx;
}
function unlockAudio() {
  var c = getCtx();
  if (c && c.state === 'suspended') c.resume();
}
document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('keydown', unlockAudio, { once: true });
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') unlockAudio();
});

function startEngine() {
  var c = getCtx(); if (!c || motorOsc) return;
  motorOsc = c.createOscillator();
  motorOsc.type = (train === TRAINS.diesel) ? 'square' : 'sawtooth';
  motorFilter = c.createBiquadFilter();
  motorFilter.type = 'lowpass'; motorFilter.frequency.value = 700;
  motorGain = c.createGain(); motorGain.gain.value = 0;
  motorOsc.connect(motorFilter); motorFilter.connect(motorGain); motorGain.connect(master);
  motorOsc.start();

  hissSrc = c.createBufferSource();
  hissSrc.buffer = noiseBuf; hissSrc.loop = true;
  var bp = c.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = 2600; bp.Q.value = 0.8;
  hissGain = c.createGain(); hissGain.gain.value = 0;
  hissSrc.connect(bp); bp.connect(hissGain); hissGain.connect(master);
  hissSrc.start();
}
function stopEngine() {
  try { if (motorOsc) motorOsc.stop(); } catch (e) {}
  try { if (hissSrc) hissSrc.stop(); } catch (e) {}
  motorOsc = null; hissSrc = null; motorGain = null; hissGain = null;
}
function updateEngine(kmh, pRatio, bRatio) {
  if (!motorGain || !audioCtx) return;
  var t = audioCtx.currentTime;
  var base = (train === TRAINS.diesel) ? 46 : 58;
  var f = base + kmh * (train === TRAINS.shinkansen ? 0.9 : 2.1);
  motorOsc.frequency.setTargetAtTime(Math.min(f, 900), t, 0.08);
  motorFilter.frequency.setTargetAtTime(400 + kmh * 6, t, 0.1);
  var g = 0.015 + pRatio * 0.055 + Math.min(kmh / 300, 1) * 0.02;
  motorGain.gain.setTargetAtTime(g, t, 0.1);
  hissGain.gain.setTargetAtTime(bRatio * 0.05 * Math.min(1, 0.25 + kmh / 60), t, 0.12);
}
function blip(freq, dur, type, vol) {
  var c = getCtx(); if (!c) return;
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime);
  g.gain.linearRampToValueAtTime(vol || 0.14, c.currentTime + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(c.currentTime + dur + 0.02);
}
function joint() {
  var c = getCtx(); if (!c || !noiseBuf) return;
  var s = c.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 1.6;
  var f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.4;
  var g = c.createGain();
  g.gain.setValueAtTime(0.09, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.09);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(); s.stop(c.currentTime + 0.12);
}
function horn() {
  var c = getCtx(); if (!c) return;
  var g = c.createGain();
  g.gain.setValueAtTime(0, c.currentTime);
  g.gain.linearRampToValueAtTime(0.16, c.currentTime + 0.05);
  g.gain.setValueAtTime(0.16, c.currentTime + 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.1);
  g.connect(master);
  [370, 466].forEach(function (fq) {
    var o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fq;
    o.connect(g); o.start(); o.stop(c.currentTime + 1.15);
  });
}
function jingle(ok) {
  var seq = ok ? [523, 659, 784, 1047] : [392, 330, 262];
  seq.forEach(function (f, i) {
    setTimeout(function () { blip(f, 0.28, 'triangle', 0.16); }, i * 130);
  });
}
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').addEventListener('pointerdown', function (e) {
  e.preventDefault();
  muted = !muted;
  $('mute').textContent = muted ? '🔇' : '🔊';
  if (master) master.gain.value = muted ? 0 : 0.5;
  try { localStorage.setItem('dennsya046_mute', muted ? '1' : '0'); } catch (er) {}
});

/* =========================================================
   タッチUX
   ========================================================= */
var lastTouchEnd = 0;
document.addEventListener('touchend', function (e) {
  var now = Date.now();
  if (now - lastTouchEnd <= 300) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('dblclick', function (e) { e.preventDefault(); });
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
document.addEventListener('touchmove', function (e) {
  if (e.target && e.target.closest && e.target.closest('[data-scrollable]')) return;
  e.preventDefault();
}, { passive: false });
document.addEventListener('selectstart', function (e) { e.preventDefault(); });
document.addEventListener('dragstart', function (e) { e.preventDefault(); });

function bindTap(el, handler, repeat) {
  if (!el) return;
  var timer = null, iv = null;
  var release = function () {
    el.classList.remove('is-pressed');
    if (timer) { clearTimeout(timer); timer = null; }
    if (iv) { clearInterval(iv); iv = null; }
  };
  el.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    el.classList.add('is-pressed');
    if (el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (er) {} }
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (er) {} }
    handler(e);
    if (repeat) {
      timer = setTimeout(function () {
        iv = setInterval(handler, 160);
      }, 450);
    }
  });
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
}

/* =========================================================
   状態
   ========================================================= */
var train = TRAINS.local;
var st = null;
var mode = 'title';
var lastT = 0, acc = 0;

function newRun(key) {
  train = TRAINS[key];
  st = {
    key: key,
    pos: 0,
    v: train.startSpeed / 3.6,
    notch: train.startNotch,
    appliedP: train.startNotch > 0 ? train.startNotch : 0,
    appliedB: 0,
    t: 0,
    still: 0,
    over: 0,
    overFlag: false,
    ats: 0,
    lastJoint: 0,
    started: false,
    done: false
  };
  elStation.textContent = train.station;
  buildSegs();
  mode = 'run';
  titleScreen.classList.remove('on');
  resultScreen.classList.remove('on');
  stopEngine();
  startEngine();
  elMsg.textContent = train.startSpeed > 0 ? '停止位置目標に合わせて停車せよ' : '力行ノッチを入れて発車';
}

function buildSegs() {
  elSegs.textContent = '';
  var keys = [-99];
  var b;
  for (b = train.brakeSteps; b >= 1; b--) keys.push(-b);
  keys.push(0);
  var p;
  for (p = 1; p <= train.powerSteps; p++) keys.push(p);
  keys.forEach(function (k) {
    var seg = document.createElement('div');
    seg.className = 'seg' + (k === 0 ? ' n' : '');
    seg.setAttribute('data-k', String(k));
    elSegs.appendChild(seg);
  });
}

function notchLabel(n) {
  if (n === -99) return 'EB';
  if (n < 0) return 'B' + (-n);
  if (n === 0) return 'N';
  return 'P' + n;
}
function setNotch(n) {
  if (mode !== 'run' || st.done || st.ats > 0) return;
  var min = -train.brakeSteps, max = train.powerSteps;
  if (n !== -99) n = Math.max(min, Math.min(max, n));
  if (n === st.notch) return;
  st.notch = n;
  blip(n <= -1 ? 320 : 520, 0.05, 'square', 0.08);
}
function stepNotch(d) {
  if (mode !== 'run' || st.done || st.ats > 0) return;
  var n = (st.notch === -99) ? -train.brakeSteps : st.notch;
  setNotch(n + d);
}

/* =========================================================
   入力
   ========================================================= */
bindTap($('btnBrake'), function () { stepNotch(-1); }, true);
bindTap($('btnRelease'), function () { stepNotch(1); }, true);
bindTap($('btnN'), function () { setNotch(0); });
bindTap($('btnEb'), function () { setNotch(-99); });
bindTap($('btnHorn'), function () { horn(); });
bindTap($('btnRetry'), function () { newRun(st ? st.key : 'local'); });
bindTap($('btnBack'), function () { toTitle(); });

Array.prototype.forEach.call(document.querySelectorAll('.pick'), function (el) {
  bindTap(el, function () { unlockAudio(); newRun(el.getAttribute('data-train')); });
});

document.addEventListener('keydown', function (e) {
  if (mode !== 'run') {
    if (e.code === 'Enter' || e.code === 'Space') {
      if (mode === 'result') { e.preventDefault(); newRun(st.key); }
    }
    return;
  }
  switch (e.code) {
    case 'ArrowDown': case 'KeyS': stepNotch(-1); e.preventDefault(); break;
    case 'ArrowUp':   case 'KeyW': stepNotch(1);  e.preventDefault(); break;
    case 'KeyN': setNotch(0); break;
    case 'Space': setNotch(-99); e.preventDefault(); break;
    case 'KeyH': horn(); break;
  }
});

function toTitle() {
  mode = 'title';
  stopEngine();
  resultScreen.classList.remove('on');
  titleScreen.classList.add('on');
  refreshBest();
}

/* =========================================================
   ベストスコア
   ========================================================= */
function loadBest(k) {
  try {
    var raw = localStorage.getItem('dennsya046_' + k);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function saveBest(k, rec) {
  try { localStorage.setItem('dennsya046_' + k, JSON.stringify(rec)); } catch (e) {}
}
function refreshBest() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-best]'), function (el) {
    var b = loadBest(el.getAttribute('data-best'));
    el.textContent = b ? ('ベスト  誤差 ' + b.err.toFixed(2) + 'm ／ ' + b.grade + ' ／ ' + b.score + '点') : 'ベスト  —';
  });
}
refreshBest();

/* =========================================================
   物理
   ========================================================= */
function currentLimit() {
  if (!st) return null;
  for (var i = 0; i < train.limits.length; i++) {
    var z = train.limits[i];
    if (st.pos >= z.from && st.pos < z.to) return z;
  }
  return null;
}
function nextLimit() {
  if (!st) return null;
  var best = null;
  for (var i = 0; i < train.limits.length; i++) {
    var z = train.limits[i];
    if (st.pos < z.from && (!best || z.from < best.from)) best = z;
  }
  return best;
}

function physics(dt) {
  var tr = train;
  var targetB = 0, targetP = 0;
  if (st.ats > 0) {
    targetB = tr.brakeSteps * 1.35;
    st.ats -= dt;
    if (st.ats <= 0) { st.ats = 0; st.notch = 0; st.appliedB = 0; }
  } else if (st.notch === -99) {
    targetB = tr.brakeSteps * 1.35;
  } else if (st.notch < 0) {
    targetB = -st.notch;
  } else {
    targetP = st.notch;
  }

  var kb = 1 - Math.exp(-dt / tr.brakeLag);
  var kp = 1 - Math.exp(-dt / tr.powerLag);
  st.appliedB += (targetB - st.appliedB) * kb;
  st.appliedP += (targetP - st.appliedP) * kp;

  var vmaxMs = tr.vmax / 3.6;
  var aPow = tr.power * (st.appliedP / tr.powerSteps) * Math.max(0.08, 1 - (st.v / vmaxMs) * 0.85);
  var aBrk = tr.brake * (st.appliedB / tr.brakeSteps);
  var aRes = st.v > 0.01 ? (0.05 + 0.00012 * st.v * st.v) : 0;

  var a = aPow - aBrk - aRes;
  st.v += a * dt;
  if (st.v < 0) st.v = 0;
  if (st.v > 0.004) st.started = true;
  st.pos += st.v * dt;

  var lim = currentLimit();
  var kmh = st.v * 3.6;
  if (lim) {
    if (kmh > lim.limit + 1.5) {
      if (!st.overFlag) { st.over++; st.overFlag = true; }
      if (kmh > lim.limit + 15 && st.ats <= 0) {
        st.ats = 4.0;
        elAts.classList.add('on');
        blip(880, 0.2, 'square', 0.2);
      }
    } else if (kmh < lim.limit - 1) {
      st.overFlag = false;
    }
  } else {
    st.overFlag = false;
  }
  if (st.ats <= 0) elAts.classList.remove('on');

  var jsp = 25;
  if (st.pos - st.lastJoint >= jsp) {
    st.lastJoint = Math.floor(st.pos / jsp) * jsp;
    if (kmh > 5) joint();
  }

  st.t += dt;
  var err = tr.target - st.pos;
  if (st.pos > tr.target + 8) { finish('over', err); return; }
  if (st.t > tr.timeLimit) { finish('time', err); return; }

  if (st.v <= 0.004 && st.started && Math.abs(err) <= 30) {
    st.still += dt;
    if (st.still >= 1.0) finish('stop', err);
  } else {
    st.still = 0;
  }
}

/* =========================================================
   判定・結果
   ========================================================= */
function finish(kind, err) {
  if (st.done) return;
  st.done = true;
  mode = 'result';
  stopEngine();
  elAts.classList.remove('on');

  var ae = Math.abs(err);
  var gi;
  var failText = '';
  if (kind === 'over') { gi = 4; failText = '過走（オーバーラン）。停止位置を行き過ぎた'; }
  else if (kind === 'time') { gi = 4; failText = '延着。制限時間を超過した'; }
  else {
    if (ae <= 0.30) gi = 0;
    else if (ae <= 1.00) gi = 1;
    else if (ae <= 2.50) gi = 2;
    else if (ae <= 5.00) gi = 3;
    else gi = 4;
  }

  var dtime = st.t - train.targetTime;
  var punct = Math.abs(dtime) <= 5 ? '定時' : (dtime > 0 ? ('延着 +' + dtime.toFixed(1) + '秒') : ('早着 ' + dtime.toFixed(1) + '秒'));
  if (kind === 'stop') {
    if (Math.abs(dtime) > 15) gi = Math.min(4, gi + 1);
    if (st.over >= 3) gi = Math.min(4, gi + 1);
  }

  var score = 100
    - Math.min(60, ae * 12)
    - Math.min(20, Math.max(0, Math.abs(dtime) - 5))
    - st.over * 5;
  if (kind !== 'stop') score = 0;
  score = Math.max(0, Math.round(score));

  var g = GRADES[gi];
  $('rGrade').textContent = g.g;
  $('rGrade').style.color = g.c;
  $('rTitle').textContent = failText ? failText : g.t;
  $('rTitle').style.color = g.c;

  var dirTxt = err >= 0 ? '手前' : '行き過ぎ';
  var errEl = $('rErr');
  errEl.textContent = '';
  errEl.appendChild(document.createTextNode(ae.toFixed(2)));
  var sm = document.createElement('small');
  sm.textContent = 'm ' + dirTxt;
  errEl.appendChild(sm);
  $('rErr2').textContent = (Math.round(ae * 100)) + ' cm ' + dirTxt;
  $('rTime').textContent = st.t.toFixed(1) + ' 秒 ／ 目標 ' + train.targetTime + ' 秒';
  $('rPunct').textContent = punct;
  $('rOver').textContent = st.over + ' 回';
  $('rScore').textContent = score + ' 点';

  var cm = Math.round(ae * 100);
  var comment;
  if (kind === 'over') comment = '止まりきれず通過。制動は「早めに強く、最後にゆるめる」が基本。';
  else if (kind === 'time') comment = 'ブレーキが早すぎたか、力行が足りない。手前で速度を落としすぎないこと。';
  else if (gi === 0) comment = '誤差 ' + cm + 'cm。文句なしの寸止め。';
  else if (gi === 1) comment = '誤差 ' + cm + 'cm。実用上は完璧。あと一歩で神業。';
  else if (gi === 2) comment = '誤差 ' + cm + 'cm。最後の詰めでノッチを1段ゆるめると伸びる。';
  else if (gi === 3) comment = '誤差 ' + cm + 'cm。空走を計算に入れて、もう少し手前から込めよう。';
  else comment = '誤差 ' + cm + 'cm。停止位置不良。黄色い線を目印に距離を読む練習を。';
  $('rComment').textContent = comment;

  if (kind === 'stop') {
    var best = loadBest(st.key);
    if (!best || score > best.score) {
      saveBest(st.key, { err: ae, grade: g.g, score: score });
      $('rComment').textContent = comment + '　★自己ベスト更新';
    }
  }

  jingle(gi <= 2);
  resultScreen.classList.add('on');
  refreshBest();
}

/* =========================================================
   描画
   ========================================================= */
var horizon = 0, cx = 0, focal = 0;
function proj(d, x, y) {
  var dd = d < 0.35 ? 0.35 : d;
  return [cx + focal * x / dd, horizon + focal * (train.eye - y) / dd];
}
function quad(d1, x1, y1, d2, x2, y2, d3, x3, y3, d4, x4, y4, color) {
  var a = proj(d1, x1, y1), b = proj(d2, x2, y2), c = proj(d3, x3, y3), e = proj(d4, x4, y4);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(e[0], e[1]);
  ctx.closePath(); ctx.fill();
}
function band(dN, dF, x1, x2, y, color) {
  quad(dN, x1, y, dN, x2, y, dF, x2, y, dF, x1, y, color);
}
function wall(dN, dF, x, y0, y1, color) {
  quad(dN, x, y0, dN, x, y1, dF, x, y1, dF, x, y0, color);
}

var SKY = {
  day:      { top: '#2f6fb5', bot: '#b9d9f2', ground: '#4a6b3d', ballast: '#6b6257', mount: '#4d6f7a', haze: '#b9d9f2' },
  evening:  { top: '#2a2a5e', bot: '#f0a35e', ground: '#4a4a34', ballast: '#5c554b', mount: '#5a4560', haze: '#f0a35e' },
  morning:  { top: '#7fb3e0', bot: '#e8f2fb', ground: '#5b7d49', ballast: '#726a5e', mount: '#8aa8bd', haze: '#e8f2fb' }
};

function render() {
  var sk = SKY[train.sky];
  horizon = H * 0.44;
  cx = W / 2;
  focal = W * 0.95;

  var g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, sk.top); g.addColorStop(1, sk.bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, horizon + 1);

  ctx.fillStyle = sk.mount;
  var off = -((st ? st.pos : 0) * 0.06) % (W * 0.5);
  ctx.beginPath();
  ctx.moveTo(off - W, horizon);
  for (var m = 0; m < 8; m++) {
    var bx = off - W + m * (W * 0.5);
    ctx.lineTo(bx + W * 0.12, horizon - H * (0.055 + (m % 3) * 0.022));
    ctx.lineTo(bx + W * 0.25, horizon);
    ctx.lineTo(bx + W * 0.36, horizon - H * (0.035 + ((m + 1) % 3) * 0.02));
    ctx.lineTo(bx + W * 0.5, horizon);
  }
  ctx.lineTo(off + W * 4, horizon + 2);
  ctx.lineTo(off - W, horizon + 2);
  ctx.closePath(); ctx.fill();

  ctx.fillStyle = sk.ground;
  ctx.fillRect(0, horizon, W, H - horizon);

  var pos = st ? st.pos : 0;
  var FAR = 300;

  band(1.0, FAR, -3.6, 3.6, -0.28, sk.ballast);
  band(1.0, FAR, -2.4, 2.4, -0.10, '#7a7165');

  var sp = train.sleeperSp;
  var first = sp - (pos % sp);
  ctx.globalAlpha = 1;
  for (var d = first + Math.floor((FAR - first) / sp) * sp; d > 1.2; d -= sp) {
    if (d > 160) continue;
    var shade = d < 40 ? '#3f3a33' : '#4a453d';
    band(d, d + 0.6, -1.35, 1.35, 0, shade);
  }

  var RG = 0.7175, RW = 0.038;
  [-RG, RG].forEach(function (rx) {
    band(1.2, FAR, rx - RW, rx + RW, 0.16, '#b9c2cc');
    band(1.2, FAR, rx - RW * 0.4, rx + RW * 0.4, 0.175, '#e6edf5');
  });

  var pStart = train.target - 160, pEnd = train.target + 45;
  var dA = pStart - pos, dB = pEnd - pos;
  if (dB > 1.0) {
    dA = Math.max(dA, 1.0);
    if (dB > dA) {
      wall(dA, dB, 1.90, 0, 1.15, '#8e8d88');
      band(dA, dB, 1.90, 8.0, 1.15, '#c3c2bd');
      band(dA, dB, 2.45, 2.95, 1.17, '#e8c33a');
      var c0 = Math.ceil((pStart + 8) / 12) * 12;
      for (var cpz = c0; cpz < pEnd - 6; cpz += 12) {
        var cd = cpz - pos;
        if (cd < 1.2 || cd > 200) continue;
        wall(cd, cd + 0.28, 3.4, 1.15, 4.3, '#9aa0a6');
      }
      band(dA, Math.min(dB, dA + 200), 2.2, 7.2, 4.35, 'rgba(90,100,112,0.92)');
    }
  }

  var poleSp = 25;
  var pf = poleSp - (pos % poleSp);
  for (var pd = pf + Math.floor((160 - pf) / poleSp) * poleSp; pd > 1.5; pd -= poleSp) {
    var px = 3.5;
    wall(pd, pd + 0.22, -px, 0, train.catenary ? 6.2 : 5.2, '#6f7783');
    if (train.catenary) {
      band(pd, pd + 0.18, -px, 0.2, 5.9, '#6f7783');
    }
  }
  if (train.catenary) {
    var w1 = proj(3, 0, 5.25), w2 = proj(FAR, 0, 5.25);
    ctx.strokeStyle = 'rgba(60,66,76,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(w1[0], w1[1]); ctx.lineTo(w2[0], w2[1]); ctx.stroke();
  }

  var mkSp = 100;
  var mf = mkSp - (pos % mkSp);
  for (var md = mf + Math.floor((300 - mf) / mkSp) * mkSp; md > 1.5; md -= mkSp) {
    if (md > 220) continue;
    wall(md, md + 0.16, -2.7, 0, 0.9, '#dfe6ee');
  }

  var sd = train.target - pos;
  if (sd > 0.4 && sd < 420) {
    band(sd - 0.2, sd + 0.2, -1.7, 1.7, 0.04, '#ffd400');
    wall(sd, sd + 0.18, 1.78, 0, 2.65, '#d8dee6');
    var cpt = proj(sd, 1.78, 2.25);
    var r = Math.max(1.2, focal * 0.30 / Math.max(sd, 0.4));
    if (r < H) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cpt[0], cpt[1], r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c62828'; ctx.lineWidth = Math.max(1, r * 0.24);
      ctx.beginPath(); ctx.arc(cpt[0], cpt[1], r * 0.66, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c62828';
      ctx.beginPath(); ctx.arc(cpt[0], cpt[1], r * 0.22, 0, Math.PI * 2); ctx.fill();
    }
  }

  var hz = ctx.createLinearGradient(0, horizon - H * 0.03, 0, horizon + H * 0.08);
  hz.addColorStop(0, sk.haze); hz.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = hz;
  ctx.fillRect(0, horizon - H * 0.03, W, H * 0.11);
  ctx.globalAlpha = 1;

  drawCab();
}

function drawCab() {
  var pil = W * 0.045, top = H * 0.045, bot = H * 0.13;
  ctx.fillStyle = '#151b24';
  ctx.fillRect(0, 0, W, top);
  ctx.fillRect(0, 0, pil, H);
  ctx.fillRect(W - pil, 0, pil, H);
  var cg = ctx.createLinearGradient(0, H - bot, 0, H);
  cg.addColorStop(0, '#2b3442'); cg.addColorStop(0.25, '#1b222c'); cg.addColorStop(1, '#10151d');
  ctx.fillStyle = cg;
  ctx.fillRect(0, H - bot, W, bot);
  ctx.fillStyle = 'rgba(160,190,220,0.16)';
  ctx.fillRect(0, H - bot, W, 2);
  var rg = ctx.createLinearGradient(0, top, W * 0.6, H - bot);
  rg.addColorStop(0, 'rgba(255,255,255,0.07)');
  rg.addColorStop(0.5, 'rgba(255,255,255,0.01)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(pil, top, W - pil * 2, H - top - bot);
  ctx.fillStyle = train.body;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(pil, H - bot - 4, W - pil * 2, 4);
  ctx.globalAlpha = 1;
}

/* =========================================================
   計器
   ========================================================= */
function drawGauge(kmh) {
  var s = gaugeSize, r = s / 2;
  gctx.clearRect(0, 0, s, s);
  gctx.save();
  gctx.translate(r, r);

  gctx.fillStyle = '#0b111b';
  gctx.beginPath(); gctx.arc(0, 0, r - 1, 0, Math.PI * 2); gctx.fill();
  gctx.strokeStyle = '#3a4a60'; gctx.lineWidth = 2;
  gctx.beginPath(); gctx.arc(0, 0, r - 2, 0, Math.PI * 2); gctx.stroke();

  var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  var max = train.gaugeMax;

  var lim = currentLimit() || nextLimit();
  if (lim && st) {
    var la = a0 + (Math.min(lim.limit, max) / max) * (a1 - a0);
    gctx.strokeStyle = 'rgba(255,90,90,0.85)';
    gctx.lineWidth = 5;
    gctx.beginPath(); gctx.arc(0, 0, r - 7, la, a1); gctx.stroke();
  }

  gctx.strokeStyle = '#5f7288'; gctx.lineWidth = 1.5;
  for (var i = 0; i <= 10; i++) {
    var a = a0 + (i / 10) * (a1 - a0);
    var big = (i % 5 === 0);
    gctx.beginPath();
    gctx.moveTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6));
    gctx.lineTo(Math.cos(a) * (r - (big ? 15 : 11)), Math.sin(a) * (r - (big ? 15 : 11)));
    gctx.stroke();
  }

  var ratio = Math.max(0, Math.min(1, kmh / max));
  var na = a0 + ratio * (a1 - a0);
  gctx.strokeStyle = '#ff5d5d'; gctx.lineWidth = 2.6; gctx.lineCap = 'round';
  gctx.beginPath(); gctx.moveTo(0, 0); gctx.lineTo(Math.cos(na) * (r - 12), Math.sin(na) * (r - 12)); gctx.stroke();
  gctx.fillStyle = '#c9d4e2';
  gctx.beginPath(); gctx.arc(0, 0, 3, 0, Math.PI * 2); gctx.fill();

  gctx.fillStyle = '#e8eef7';
  gctx.font = '700 ' + Math.round(s * 0.22) + 'px system-ui, sans-serif';
  gctx.textAlign = 'center'; gctx.textBaseline = 'middle';
  gctx.fillText(Math.round(kmh), 0, r * 0.42);
  gctx.fillStyle = '#7f93ad';
  gctx.font = '600 ' + Math.round(s * 0.11) + 'px system-ui, sans-serif';
  gctx.fillText('km/h', 0, r * 0.72);
  gctx.restore();
}

function updateHud() {
  var kmh = st.v * 3.6;
  drawGauge(kmh);

  var rest = train.target - st.pos;
  if (rest < 0) elDNum.textContent = '+' + (-rest).toFixed(1);
  else if (rest < 50) elDNum.textContent = rest.toFixed(1);
  else elDNum.textContent = Math.floor(rest);
  var ratio = Math.max(0, Math.min(1, rest / train.target));
  elDBar.style.width = (ratio * 100).toFixed(1) + '%';

  var remain = Math.max(0, train.timeLimit - st.t);
  elTime.textContent = Math.floor(remain / 60) + ':' + ('0' + Math.floor(remain % 60)).slice(-2);

  var lim = currentLimit(), nx = nextLimit();
  if (lim) {
    elLimit.textContent = lim.limit;
    elLimitBox.classList.add('on');
    elLimitBox.classList.toggle('over', kmh > lim.limit + 1.5);
  } else if (nx && nx.from - st.pos < 400) {
    elLimit.textContent = nx.limit + ' 予告';
    elLimitBox.classList.remove('on', 'over');
  } else {
    elLimit.textContent = '—';
    elLimitBox.classList.remove('on', 'over');
  }

  var lbl = st.ats > 0 ? 'EB' : notchLabel(st.notch);
  elNotchBig.textContent = lbl;
  elNotchBig.style.color = (lbl === 'EB') ? '#ff4d4d' : (st.notch < 0 ? '#f7c948' : (st.notch > 0 ? '#39d98a' : '#c9d4e2'));

  var cur = st.ats > 0 ? -99 : st.notch;
  Array.prototype.forEach.call(elSegs.children, function (seg) {
    var k = parseInt(seg.getAttribute('data-k'), 10);
    seg.className = 'seg' + (k === 0 ? ' n' : '');
    if (cur === -99) {
      if (k === -99) seg.className += ' on-e';
    } else if (cur < 0 && k < 0 && k !== -99 && k >= cur) {
      seg.className += ' on-b';
    } else if (cur > 0 && k > 0 && k <= cur) {
      seg.className += ' on-p';
    }
  });

  var rest2 = train.target - st.pos;
  if (st.ats > 0) elMsg.textContent = 'ATS 非常ブレーキ作動中';
  else if (st.v <= 0.004 && st.started && Math.abs(rest2) <= 30) elMsg.textContent = '停車　判定まで ' + Math.max(0, 1 - st.still).toFixed(1) + ' 秒';
  else if (!st.started) elMsg.textContent = '「ゆるめ ▲」で力行ノッチを入れて発車';
  else if (st.v <= 0.02 && rest2 > 30) elMsg.textContent = '停止位置まで ' + rest2.toFixed(0) + ' m　「ゆるめ ▲」で再発車';
  else if (rest2 < 0) elMsg.textContent = '行き過ぎ！ 停止位置を戻れない';
  else if (rest2 < 120) elMsg.textContent = '停止位置目標 ◎ まで ' + rest2.toFixed(0) + ' m';
  else elMsg.textContent = '';
}

/* =========================================================
   メインループ
   ========================================================= */
function loop(now) {
  requestAnimationFrame(loop);
  if (!lastT) lastT = now;
  var dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.1) dt = 0.1;

  if (mode === 'run' && st && !st.done) {
    acc += dt;
    var step = 1 / 240;
    var guard = 0;
    while (acc >= step && guard < 120) {
      physics(step);
      acc -= step;
      guard++;
      if (st.done) { acc = 0; break; }
    }
    if (!st.done) {
      updateEngine(st.v * 3.6, st.appliedP / train.powerSteps, st.appliedB / train.brakeSteps);
      updateHud();
    }
  } else if (mode === 'title') {
    drawGauge(0);
  }
  render();
}

resize();
requestAnimationFrame(loop);

})();
