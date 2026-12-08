/* 来安麻将 · 音效与语音播报
 * 全部用 WebAudio 现场合成，不依赖任何外部音频文件。
 * 语音走浏览器 SpeechSynthesis（中文），不可用时静默降级。
 */
(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var noiseCache = null;
  var unlocked = false;

  var sfxOn = true;
  var voiceOn = true;

  var STORE_KEY = 'laian_mj_sound';

  /* ---------- 偏好存取（file:// 下 localStorage 可能不可用） ---------- */
  function loadPref() {
    try {
      var s = window.localStorage.getItem(STORE_KEY);
      if (!s) return;
      var o = JSON.parse(s);
      if (typeof o.sfx === 'boolean') sfxOn = o.sfx;
      if (typeof o.voice === 'boolean') voiceOn = o.voice;
    } catch (e) { /* 忽略 */ }
  }

  function savePref() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ sfx: sfxOn, voice: voiceOn }));
    } catch (e) { /* 忽略 */ }
  }

  loadPref();

  /* ---------- 音频上下文 ---------- */
  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  // 浏览器要求先有一次用户手势才允许出声
  function unlock() {
    var c = ensureCtx();
    if (!c) return;
    try {
      if (c.state === 'suspended') c.resume();
    } catch (e) { /* 忽略 */ }
    unlocked = true;
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
  }

  function noiseBuffer(c) {
    if (noiseCache) return noiseCache;
    var len = Math.floor(c.sampleRate * 0.15);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    }
    noiseCache = buf;
    return buf;
  }

  /* ---------- 合成积木 ---------- */
  // 一声"啪"：三角波下滑 + 一小段噪声，像牌磕在桌面上
  function clack(c, at, freq, gain, dur) {
    var osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.32), at + dur);

    var g = c.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    osc.connect(g);
    g.connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.02);

    var src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    var ng = c.createGain();
    ng.gain.setValueAtTime(gain * 0.55, at);
    ng.gain.exponentialRampToValueAtTime(0.0001, at + Math.min(0.06, dur));
    src.connect(ng);
    ng.connect(master);
    src.start(at);
    try { src.stop(at + 0.16); } catch (e) { /* 忽略 */ }
  }

  function tone(c, at, freq, gain, dur, type) {
    var osc = c.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, at);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  /* ---------- 各个音效 ---------- */
  var SFX = {
    draw: function (c, t) {
      clack(c, t, 1380, 0.10, 0.05);
    },
    discard: function (c, t) {
      clack(c, t, 1040, 0.17, 0.075);
    },
    peng: function (c, t) {
      clack(c, t, 980, 0.20, 0.07);
      clack(c, t + 0.085, 820, 0.22, 0.08);
    },
    gang: function (c, t) {
      clack(c, t, 760, 0.20, 0.07);
      clack(c, t + 0.07, 700, 0.22, 0.07);
      clack(c, t + 0.14, 620, 0.24, 0.09);
      tone(c, t + 0.05, 150, 0.10, 0.28, 'sine');
    },
    deal: function (c, t) {
      for (var i = 0; i < 6; i++) clack(c, t + i * 0.055, 1250 + i * 40, 0.06, 0.04);
    },
    hu: function (c, t) {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        tone(c, t + i * 0.105, notes[i], 0.16, 0.42, 'sine');
        tone(c, t + i * 0.105, notes[i] * 2, 0.05, 0.30, 'sine');
      }
    },
    huang: function (c, t) {
      var osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, t);
      osc.frequency.exponentialRampToValueAtTime(233, t + 0.55);
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.10, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.7);
    }
  };

  /* ---------- 语音 ---------- */
  var voiceCache = undefined;
  var speechSeq = 0;
  var speechTimer = null;

  // 部分浏览器语音列表是异步加载的，就绪后清一次缓存
  if (window.speechSynthesis && typeof window.speechSynthesis.addEventListener === 'function') {
    try {
      window.speechSynthesis.addEventListener('voiceschanged', function () {
        voiceCache = undefined;
      });
    } catch (e) { /* 忽略 */ }
  }
  // 提前把语音列表拉起来，免得第一声报牌挑不到中文音色
  if (window.speechSynthesis && typeof window.speechSynthesis.getVoices === 'function') {
    try { window.speechSynthesis.getVoices(); } catch (e) { /* 忽略 */ }
  }

  function pickVoice() {
    if (voiceCache !== undefined && voiceCache) return voiceCache;
    var S = window.speechSynthesis;
    if (!S || !S.getVoices) return null;
    var list = [];
    try { list = S.getVoices() || []; } catch (e) { list = []; }
    // 优先中文女声，其次任意中文
    var prefer = ['xiaoxiao', 'tingting', 'huihui', 'yaoyao', 'meijia', 'sinji', 'female'];
    for (var p = 0; p < prefer.length; p++) {
      for (var i = 0; i < list.length; i++) {
        var v = list[i];
        if (!v || !v.lang) continue;
        if (v.lang.toLowerCase().indexOf('zh') !== 0) continue;
        if ((v.name || '').toLowerCase().indexOf(prefer[p]) >= 0) { voiceCache = v; return v; }
      }
    }
    for (var k = 0; k < list.length; k++) {
      if (list[k] && String(list[k].lang || '').toLowerCase().indexOf('zh') === 0) {
        voiceCache = list[k];
        return voiceCache;
      }
    }
    return null; // 没找到就先不缓存，等 voiceschanged 后再试
  }

  function speak(text) {
    if (!voiceOn || !text) return;
    var S = window.speechSynthesis;
    if (!S || typeof window.SpeechSynthesisUtterance !== 'function') return;

    var seq = ++speechSeq;

    function utter() {
      if (seq !== speechSeq) return;   // 已经有更新的一句在等着，这句作废
      try {
        var u = new window.SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN';
        u.rate = 1.02;      // 报牌要听得清，别赶
        u.pitch = 1.0;
        u.volume = 1.0;
        var v = pickVoice();
        if (v) { u.voice = v; u.lang = v.lang || 'zh-CN'; }
        S.speak(u);
      } catch (e) { /* 忽略 */ }
    }

    try {
      // 连续动作（碰完接杠、连着打牌）时，别让旧话堵住新话。
      // 但 cancel 后立刻 speak 在 Chrome 里容易被一起吞掉，隔一帧再念。
      if (S.speaking || S.pending) {
        S.cancel();
        if (speechTimer) clearTimeout(speechTimer);
        speechTimer = setTimeout(utter, 45);
      } else {
        utter();
      }
    } catch (e) { /* 忽略 */ }
  }

  /* ---------- 统一入口 ---------- */
  // 每个动作 = 音效 +（可选）人声
  var CUES = {
    draw:    { sfx: 'draw' },
    discard: { sfx: 'discard' },
    deal:    { sfx: 'deal' },
    peng:    { sfx: 'peng',  voice: '碰' },
    gang:    { sfx: 'gang',  voice: '杠' },
    hu:      { sfx: 'hu',    voice: '胡' },
    zimo:    { sfx: 'hu',    voice: '自摸' },
    duoxiang:{ sfx: 'hu',    voice: '一炮双响' },
    huang:   { sfx: 'huang', voice: '黄庄' }
  };

  // 真正出声：上下文被挂起时先唤醒，醒了再补这一声
  function fire(name) {
    var fn = SFX[name];
    if (!fn) return;
    var c = ensureCtx();
    if (!c) return;
    try {
      if (c.state === 'suspended') {
        var p = c.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            try { fn(c, c.currentTime + 0.01); } catch (e) { /* 忽略 */ }
          }, function () { /* 忽略 */ });
          return;
        }
      }
      fn(c, c.currentTime + 0.01);
    } catch (e) { /* 忽略 */ }
  }

  function cue(name) {
    var def = CUES[name];
    if (!def) return;
    if (sfxOn) fire(def.sfx);
    if (def.voice) speak(def.voice);
  }

  /* ---------- 开关 ---------- */
  function setSfx(on) {
    sfxOn = !!on;
    if (master && sfxOn) { master.gain.value = 0.9; }
    savePref();
  }

  function setVoice(on) {
    voiceOn = !!on;
    if (!voiceOn && window.speechSynthesis) {
      speechSeq++;                                  // 让排队中的那句作废
      if (speechTimer) clearTimeout(speechTimer);
      try { window.speechSynthesis.cancel(); } catch (e) { /* 忽略 */ }
    }
    savePref();
  }

  window.Sound = {
    cue: cue,
    play: function (name) { if (sfxOn) fire(name); },
    say: speak,
    unlock: unlock,
    setSfx: setSfx,
    setVoice: setVoice,
    state: function () { var c = ensureCtx(); return c ? c.state : 'none'; },
    get sfxOn() { return sfxOn; },
    get voiceOn() { return voiceOn; }
  };
})();
