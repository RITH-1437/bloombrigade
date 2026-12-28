/* Bloom Brigade: procedural WebAudio sound effects (Lane D).
 * There are no audio files: every sound is synthesised at play time from oscillators and a shared noise buffer.
 *
 *   BB.Audio.init()          create or resume the AudioContext (call from a user gesture; also auto-wired here)
 *   BB.Audio.attach(game)    subscribe to the game's events (safe to call again with another game)
 *   BB.Audio.setMuted(bool)  mute or unmute; persisted to localStorage['bb.muted']
 *   BB.Audio.isMuted()
 *   BB.Audio.toggleMuted() -> bool (new muted state)
 *   BB.Audio.setSfxVolume(v) / setMusicVolume(v)   0..1 (Settings panel; BB.Meta applies the saved values)
 *   BB.Audio.setMusicMode(m)  'menu' | 'match' | 'boss' | 'off': the procedural background loop (attach() drives it)
 *   BB.Audio.play(name, data) play a named sound directly (same names as the game events). Menu-only sounds the HUD
 *                            triggers itself: 'coin' (claim / harvest / refund), 'purchase' (upgrade bought), 'unlock'
 *                            (new sprout or stage). Boss sounds follow the roster events: bossPhase, bossSummon,
 *                            bossSlamWarn, bossSlam, bossKnockback, bossDefeated; a waveStart with a boss plays 'bossArrive'.
 *
 * Nothing here ever throws: without WebAudio every call is a silent no-op.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var MUTE_KEY = 'bb.muted';
  var MASTER_VOL = 0.55;
  var MAX_VOICES = 24;

  // Minimum seconds between two plays of the same sound (keeps rapid events from stacking into noise).
  var THROTTLE = {
    hit: 0.04, shoot: 0.05, bite: 0.14, collect: 0.05, dewSpawn: 0.15, armorPop: 0.06, enemyDie: 0.05,
    plant: 0.05, denied: 0.12, shovel: 0.1, explode: 0.08, leap: 0.1, sweeper: 0.15, defenderDie: 0.08,
    select: 0.04, flagWarn: 0.5, waveStart: 0.3, finalWave: 0.5, win: 1, lose: 1, pause: 0.1, resume: 0.1, start: 0.3,
    bossPhase: 0.6, bossSummon: 0.4, bossSlamWarn: 0.3, bossSlam: 0.3, bossKnockback: 0.3, bossDefeated: 1.5,
    bossArrive: 1, weatherWarn: 1, thunder: 0.4, superReady: 0.5, superBloom: 0.3, coin: 0.06, purchase: 0.15, unlock: 0.8,
    mutatorOn: 0.08, blessingOffer: 0.5, blessingPick: 0.3, splash: 0.08, clop: 0.1,
    contractComplete: 0.3, laneDanger: 1.2, poisonWarn: 1.5, freeze: 0.12, thaw: 0.15, laneShift: 0.4, surprise: 0.2, fall: 0.2,
    prismFork: 0.12, reflect: 0.1, bounce: 0.1, heal: 0.6, vineGrow: 0.2, spike: 0.12, surface: 0.2, leech: 0.2, shardWarn: 0.4, shardLand: 0.08, bossRegrow: 0.6,
    toolUse: 0.1, toolLand: 0.1, starWarn: 0.4, starLand: 0.1, starCatch: 0.05, starStolen: 0.2, toolCharge: 0.2, wormhole: 0.15, wormShift: 0.5, wormShut: 0.3, blink: 0.12, abductWarn: 0.3, abduct: 0.3, abductEnd: 0.3, holeOpen: 0.4, nova: 0.15, satellite: 0.09,
    eclipseWarn: 1, eclipse: 0.5, gateWarn: 0.4, gateOpen: 0.25, gateJam: 0.2, hex: 0.2, hexEnd: 0.2, raise: 0.2, lance: 0.09, bossDecree: 0.5,
    ventWarn: 0.5, ventBurst: 0.3, ashFall: 0.4, ashBrush: 0.08, cinderBurst: 0.12, cinderDoused: 0.15, mend: 0.5, torchOut: 0.2, puffWarn: 0.3, puff: 0.15, gust: 0.3, coalLand: 0.08, phoenixFall: 0.2, phoenixRise: 0.2,
    crystalLit: 0.2, crystalDim: 0.4, crystalAwake: 1, guardianBurst: 0.5, guardianHurt: 2, riftOpen: 0.4, riftGreat: 1, riftClose: 0.2, riftSpawn: 0.4, riftStrain: 2, warp: 0.2,
    cropRipe: 0.25, cropPick: 0.05, cropEaten: 0.3, timeRewind: 1, timeWarn: 1, synergyOn: 0.35,
    seedCopy: 0.12, quickRetry: 0.25, ascendUp: 0.08, targetSwitch: 0.08, sandboxSpawn: 0.08,
    comboTick: 0.08, feverStart: 0.5
  };

  var ctx = null;
  var master = null;
  var sfxBus = null;     // every sound effect goes through here (sfx volume)
  var musicBus = null;   // the background loop (music volume)
  var sfxVol = 0.8, musicVol = 0.5;
  var noiseBuf = null;
  var voices = 0;
  var lastPlay = {};
  var muted = readMuted();
  var attachedGame = null;
  var handlers = null;

  function readMuted() {
    try { return window.localStorage && window.localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
  }
  function writeMuted(v) {
    try { if (window.localStorage) window.localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch (e) { /* private mode */ }
  }

  function init() {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        master = ctx.createGain();
        master.gain.value = muted ? 0 : MASTER_VOL;
        master.connect(comp);
        comp.connect(ctx.destination);
        sfxBus = ctx.createGain();
        sfxBus.gain.value = sfxVol;
        sfxBus.connect(master);
        musicBus = ctx.createGain();
        musicBus.gain.value = musicVol * MUSIC_LEVEL;
        musicBus.connect(master);
        // 1.5 s of white noise shared by every noisy sound.
        var len = Math.floor(ctx.sampleRate * 1.5);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var ch = noiseBuf.getChannelData(0);
        var seed = 1437;
        for (var i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          ch[i] = (seed / 4294967296) * 2 - 1;
        }
      }
      if (ctx.state === 'suspended' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
      preloadSfx();
      syncBgm();
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  // Resume audio on the first gesture even if nobody calls init() (capture phase so stopPropagation can't block it).
  function onGesture() { init(); }
  try {
    if (window.addEventListener) {
      window.addEventListener('pointerdown', onGesture, true);
      window.addEventListener('keydown', onGesture, true);
      window.addEventListener('touchstart', onGesture, true);
    }
  } catch (e) { /* headless */ }

  function ready() { return !!(ctx && master && ctx.state !== 'closed'); }

  function setMuted(v) {
    muted = !!v;
    writeMuted(muted);
    try {
      if (master && ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(muted ? 0 : MASTER_VOL, ctx.currentTime, 0.02);
      }
      syncBgmVolume();
    } catch (e) { /* ignore */ }
    return muted;
  }
  function isMuted() { return muted; }

  function clamp01(v) { v = +v; return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; }
  function setSfxVolume(v) {
    sfxVol = clamp01(v);
    try { if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(sfxVol, ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
    return sfxVol;
  }
  function setMusicVolume(v) {
    musicVol = clamp01(v);
    try { if (musicBus && ctx) musicBus.gain.setTargetAtTime(musicVol * MUSIC_LEVEL, ctx.currentTime, 0.05); } catch (e) { /* ignore */ }
    syncBgmVolume();
    return musicVol;
  }

  // ---------------------------------------------------------------- local CC0 audio samples (assets/sounds/)
  var SFX_FILES = {
    plant: 'assets/sounds/sfx/plant.wav',
    collect: 'assets/sounds/sfx/collect.wav',
    coin: 'assets/sounds/sfx/coin.wav',
    shovel: 'assets/sounds/sfx/shovel.wav',
    denied: 'assets/sounds/sfx/denied.wav',
    select: 'assets/sounds/sfx/select.wav',
    hit: 'assets/sounds/sfx/hit.wav',
    win: 'assets/sounds/sfx/win.wav',
    lose: 'assets/sounds/sfx/lose.wav'
  };
  var MUSIC_FILES = {
    menu: 'assets/sounds/music/menu.mp3',
    match: 'assets/sounds/music/match.ogg'
  };
  var sfxBuffers = {};
  var sfxLoading = false;
  var bgmEl = null;
  var bgmMode = 'off';
  var bgmPlayingFile = false;

  function preloadSfx() {
    if (sfxLoading || !ctx || typeof fetch !== 'function') return;
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') return;
    sfxLoading = true;
    Object.keys(SFX_FILES).forEach(function (name) {
      fetch(SFX_FILES[name])
        .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
        .then(function (buf) { return buf && ctx ? ctx.decodeAudioData(buf) : null; })
        .then(function (decoded) { if (decoded) sfxBuffers[name] = decoded; })
        .catch(function () { /* fallback to procedural synth */ });
    });
  }

  function playSample(name) {
    var buf = sfxBuffers[name];
    if (!buf || !ctx || !sfxBus) return false;
    try {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      // Subtle pitch variation on repetitive actions so they feel organic
      if (name === 'hit' || name === 'plant' || name === 'collect') {
        src.playbackRate.value = 0.94 + Math.random() * 0.12;
      }
      var g = ctx.createGain();
      g.gain.value = name === 'select' ? 0.55 : 0.72;
      src.connect(g);
      g.connect(sfxBus);
      voices++;
      src.onended = function () { voices = Math.max(0, voices - 1); };
      src.start(ctx.currentTime);
      return true;
    } catch (e) {
      return false;
    }
  }

  function syncBgmVolume() {
    if (!bgmEl) return;
    try { bgmEl.volume = muted ? 0 : Math.min(1, musicVol * 0.45); } catch (e) { /* ignore */ }
  }

  function stopBgmFile() {
    bgmPlayingFile = false;
    bgmMode = 'off';
    if (bgmEl) {
      try { bgmEl.pause(); } catch (e) { /* ignore */ }
    }
  }

  function syncBgm() {
    if (typeof Audio === 'undefined') return;
    var mode = music.mode;
    var src = MUSIC_FILES[mode];
    if (!src || mode === 'off') {
      stopBgmFile();
      return;
    }
    try {
      if (!bgmEl) {
        bgmEl = new Audio();
        bgmEl.loop = true;
        bgmEl.preload = 'auto';
      }
      if (bgmMode !== mode) {
        bgmMode = mode;
        bgmEl.src = src;
      }
      syncBgmVolume();
      var p = bgmEl.play();
      if (p && p.then) {
        p.then(function () {
          bgmPlayingFile = true;
          if (music.timer) { clearInterval(music.timer); music.timer = 0; }
        }).catch(function () {
          bgmPlayingFile = false;
        });
      }
    } catch (e) {
      bgmPlayingFile = false;
    }
  }

  // ---------------------------------------------------------------- music: a small procedural loop
  // Four-chord loops (pad + plucked arpeggio + soft bass). A look-ahead scheduler queues notes ~0.3 s ahead.
  var MUSIC_LEVEL = 0.32;
  var SONGS = {
    menu:  { bpm: 84,  chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], arp: [0, 1, 2, 1], pad: 0.05, pluck: 0.035, bass: 0.06 },
    match: { bpm: 104, chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], arp: [0, 2, 1, 2, 0, 1, 2, 1], pad: 0.04, pluck: 0.03, bass: 0.07 },
    boss:  { bpm: 128, chords: [[57, 60, 64], [58, 62, 65], [53, 57, 60], [52, 56, 59]], arp: [0, 1, 2, 1, 0, 2, 1, 2], pad: 0.05, pluck: 0.035, bass: 0.09 },
    // Challenge stages: one loop per theme (rules.theme)
    swamp: { bpm: 88,  chords: [[50, 53, 57], [51, 55, 58], [48, 51, 55], [50, 54, 57]], arp: [0, 2, 0, 1, 2, 0, 1, 0], pad: 0.055, pluck: 0.032, bass: 0.1, wave: 'sawtooth', lp: 900 },
    frost: { bpm: 76,  chords: [[64, 67, 71], [62, 66, 69], [60, 64, 67], [59, 62, 66]], arp: [0, 1, 2, 1, 2, 1], pad: 0.045, pluck: 0.04, bass: 0.045, wave: 'sine', lp: 5200, up: 12 },
    moon:  { bpm: 70,  chords: [[57, 60, 64], [57, 60, 65], [55, 59, 62], [52, 56, 59]], arp: [0, 2, 1, 2], pad: 0.06, pluck: 0.03, bass: 0.07, wave: 'sine', lp: 2400 },
    rush:  { bpm: 142, chords: [[52, 55, 59], [52, 55, 59], [48, 52, 55], [50, 54, 57]], arp: [0, 0, 2, 0, 1, 0, 2, 1], pad: 0.04, pluck: 0.036, bass: 0.11, wave: 'square', lp: 1500 },
    canopy: { bpm: 96, chords: [[57, 61, 64], [59, 62, 66], [54, 57, 61], [56, 59, 64]], arp: [0, 2, 1, 2, 0, 1], pad: 0.05, pluck: 0.036, bass: 0.06, wave: 'sine', lp: 4600, up: 12 },
    orbit: { bpm: 88, chords: [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]], arp: [0, 1, 2, 1, 2, 1, 0, 2], pad: 0.06, pluck: 0.036, bass: 0.085, wave: 'sine', lp: 2400 },
    citadel: { bpm: 96, chords: [[45, 48, 52], [41, 45, 48], [50, 53, 57], [40, 44, 47]], arp: [0, 2, 1, 2, 0, 2, 1, 0], pad: 0.055, pluck: 0.034, bass: 0.1, wave: 'triangle', lp: 1500 },
    ember:  { bpm: 108, chords: [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]], arp: [0, 1, 2, 0, 1, 2, 1, 2], pad: 0.05, pluck: 0.036, bass: 0.095, wave: 'triangle', lp: 1800 },
    crystal:  { bpm: 88,  chords: [[62, 66, 69], [59, 62, 69], [55, 62, 66], [57, 61, 64]], arp: [0, 1, 2, 1], pad: 0.055, pluck: 0.036, bass: 0.055, wave: 'sine', lp: 5200, up: 12 },
    guardian: { bpm: 104, chords: [[60, 64, 67], [65, 69, 72], [57, 60, 64], [55, 59, 62]], arp: [0, 2, 1, 0, 1, 2], pad: 0.05, pluck: 0.034, bass: 0.07, wave: 'triangle', lp: 3400 },
    rift:     { bpm: 126, chords: [[54, 57, 61], [53, 57, 60], [54, 57, 61], [50, 54, 57]], arp: [0, 2, 0, 1, 2, 0, 1, 2], pad: 0.05, pluck: 0.032, bass: 0.09, wave: 'sawtooth', lp: 1300 },
    harvest:  { bpm: 118, chords: [[55, 59, 62], [60, 64, 67], [62, 66, 69], [55, 59, 62]], arp: [0, 1, 2, 1, 0, 2, 1, 2], pad: 0.035, pluck: 0.04, bass: 0.075, wave: 'triangle', lp: 3000 },
    time:     { bpm: 120, chords: [[57, 60, 64], [52, 55, 59], [53, 57, 60], [52, 56, 59]], arp: [0, 0, 1, 0, 2, 0, 1, 0], pad: 0.04, pluck: 0.036, bass: 0.07, wave: 'square', lp: 1900 },
    sky:   { bpm: 112, chords: [[65, 69, 72], [67, 71, 74], [64, 67, 71], [69, 72, 76]], arp: [0, 1, 2, 1, 2, 1, 0, 2], pad: 0.035, pluck: 0.032, bass: 0.055, wave: 'triangle', lp: 4200 }
  };
  var music = { mode: 'off', timer: 0, next: 0, step: 0 };

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  function musicNote(f, t, dur, vol, type, lp) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.08, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var f1 = ctx.createBiquadFilter();
    f1.type = 'lowpass';
    f1.frequency.value = lp || 1800;
    f1.connect(g);
    g.connect(musicBus);
    var o = ctx.createOscillator();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f, t);
    o.connect(f1);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function musicTick() {
    try {
      if (!ready() || music.mode === 'off' || !musicBus) return;
      var song = SONGS[music.mode];
      if (!song) return;
      var spb = 60 / song.bpm, stepLen = spb / 2; // eighth notes
      var steps = song.arp.length;             // one chord per arp cycle
      if (music.next < ctx.currentTime) music.next = ctx.currentTime + 0.05;
      while (music.next < ctx.currentTime + 0.3) {
        var t = music.next;
        var cycle = Math.floor(music.step / steps), inCycle = music.step % steps;
        var chord = song.chords[cycle % song.chords.length];
        if (inCycle === 0) {
          var padDur = stepLen * steps;
          for (var i = 0; i < chord.length; i++) musicNote(midi(chord[i]), t, padDur, song.pad, 'sine', 900);
          musicNote(midi(chord[0] - 24), t, padDur * 0.9, song.bass, 'triangle', 400);
        }
        musicNote(midi(chord[song.arp[inCycle] % chord.length] + (song.up || 12)), t, stepLen * 0.9, song.pluck, song.wave || 'triangle', song.lp || 2400);
        music.step++;
        music.next += stepLen;
      }
    } catch (e) { /* never throw from the scheduler */ }
  }

  function setMusicMode(mode) {
    if (!SONGS[mode]) mode = 'off';
    if (mode === music.mode) return mode;
    music.mode = mode;
    music.step = 0;
    music.next = 0;
    if (mode === 'off') {
      stopBgmFile();
      if (music.timer) { clearInterval(music.timer); music.timer = 0; }
    } else if (MUSIC_FILES[mode] && typeof Audio !== 'undefined') {
      syncBgm();
      if (!bgmPlayingFile && !music.timer && typeof setInterval === 'function') {
        music.timer = setInterval(musicTick, 100);
      }
    } else {
      stopBgmFile();
      if (!music.timer && typeof setInterval === 'function') {
        music.timer = setInterval(musicTick, 100);
      }
    }
    return mode;
  }
  function toggleMuted() { return setMuted(!muted); }

  // ---------------------------------------------------------------- synthesis helpers
  function voiceStart(node, t0, t1, offset) {
    voices++;
    var done = false;
    function end() { if (!done) { done = true; voices = Math.max(0, voices - 1); } }
    node.onended = end;
    if (offset) node.start(t0, offset); else node.start(t0);
    node.stop(t1);
  }

  function envGain(t0, dur, vol, attack, out) {
    var g = ctx.createGain();
    var a = Math.max(0.001, attack == null ? 0.005 : attack);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(a + 0.01, dur));
    g.connect(out || sfxBus || master);
    return g;
  }

  function panNode(pan, out) {
    if (!pan || !ctx.createStereoPanner) return out || sfxBus || master;
    var p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(out || sfxBus || master);
    return p;
  }

  /* tone({type, f0, f1, delay, dur, vol, attack, glide:'exp'|'lin', pan, lp, hp, vib:{rate, depth}}) */
  function tone(o) {
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.2;
    var dest = panNode(o.pan);
    var g = envGain(t0, dur, o.vol == null ? 0.2 : o.vol, o.attack, dest);
    var chainIn = g;
    if (o.lp) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lp;
      lp.Q.value = o.q || 0.7;
      lp.connect(g);
      chainIn = lp;
    }
    if (o.hp) {
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = o.hp;
      hp.connect(chainIn);
      chainIn = hp;
    }
    var osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) {
      if (o.glide === 'lin') osc.frequency.linearRampToValueAtTime(o.f1, t0 + (o.glideT || dur));
      else osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + (o.glideT || dur));
    }
    if (o.detune) osc.detune.value = o.detune;
    osc.connect(chainIn);
    if (o.vib) {
      var lfo = ctx.createOscillator();
      var lg = ctx.createGain();
      lfo.frequency.value = o.vib.rate;
      lg.gain.value = o.vib.depth;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.05);
    }
    voiceStart(osc, t0, t0 + dur + 0.05);
  }

  /* noise({delay, dur, vol, attack, ftype, f0, f1, q, pan}) */
  function noise(o) {
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.2;
    var dest = panNode(o.pan);
    var g = envGain(t0, dur, o.vol == null ? 0.2 : o.vol, o.attack, dest);
    var f = ctx.createBiquadFilter();
    f.type = o.ftype || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 1000, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.glideT || dur));
    f.Q.value = o.q == null ? 1 : o.q;
    f.connect(g);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.connect(f);
    // random offset into the buffer so repeats don't sound identical
    voiceStart(src, t0, t0 + dur + 0.05, Math.random() * 1.2);
  }

  function rnd(a, b) { return a + Math.random() * (b - a); }

  // Pan by stage x (1280 wide) so sounds sit roughly where they happen.
  function panFromX(x) {
    if (typeof x !== 'number' || !isFinite(x)) return 0;
    return Math.max(-0.6, Math.min(0.6, (x / 1280) * 1.2 - 0.6));
  }

  // ---------------------------------------------------------------- sound recipes
  var SOUNDS = {
    plant: function () {
      tone({ type: 'sine', f0: 170, f1: 540, dur: 0.09, vol: 0.28, attack: 0.004 });
      tone({ type: 'triangle', f0: 130, f1: 60, dur: 0.14, vol: 0.22, delay: 0.01 });
      noise({ ftype: 'bandpass', f0: 1400, f1: 500, dur: 0.07, vol: 0.12, q: 1.5 });
    },
    denied: function () {
      tone({ type: 'square', f0: 110, dur: 0.2, vol: 0.09, lp: 700, attack: 0.01 });
      tone({ type: 'square', f0: 117, dur: 0.2, vol: 0.07, lp: 700, attack: 0.01 });
      tone({ type: 'sine', f0: 92, dur: 0.22, vol: 0.12, delay: 0.01 });
    },
    shovel: function () {
      noise({ ftype: 'bandpass', f0: 2600, f1: 700, dur: 0.22, vol: 0.22, q: 2.5, attack: 0.01 });
      noise({ ftype: 'lowpass', f0: 600, f1: 200, dur: 0.16, vol: 0.18, delay: 0.12 });
      tone({ type: 'triangle', f0: 160, f1: 70, dur: 0.14, vol: 0.18, delay: 0.12 });
    },
    collect: function () {
      var base = rnd(0.98, 1.03);
      tone({ type: 'sine', f0: 988 * base, dur: 0.32, vol: 0.14 });
      tone({ type: 'sine', f0: 1319 * base, dur: 0.34, vol: 0.12, delay: 0.035 });
      tone({ type: 'triangle', f0: 1976 * base, dur: 0.3, vol: 0.06, delay: 0.07 });
    },
    dewSpawn: function () {
      tone({ type: 'sine', f0: 1250, f1: 1700, dur: 0.14, vol: 0.045, attack: 0.02 });
      tone({ type: 'sine', f0: 2100, dur: 0.18, vol: 0.025, delay: 0.06 });
    },
    shoot: function (d) {
      var pan = panFromX(d && d.x);
      if (d && d.type === 'frost') {
        tone({ type: 'sine', f0: 1500, f1: 900, dur: 0.09, vol: 0.07, pan: pan });
        noise({ ftype: 'highpass', f0: 4000, dur: 0.12, vol: 0.05, q: 0.5, pan: pan });
      } else {
        tone({ type: 'triangle', f0: rnd(620, 680), f1: 280, dur: 0.06, vol: 0.12, pan: pan });
        noise({ ftype: 'bandpass', f0: 900, dur: 0.03, vol: 0.05, q: 2, pan: pan });
      }
    },
    hit: function (d) {
      var pan = panFromX(d && d.enemy && d.enemy.x);
      if (d && d.metallic) {
        tone({ type: 'square', f0: 1240, dur: 0.26, vol: 0.05, lp: 4000, pan: pan });
        tone({ type: 'triangle', f0: 1873, dur: 0.38, vol: 0.06, pan: pan });
        tone({ type: 'sine', f0: 2711, dur: 0.3, vol: 0.04, pan: pan });
        noise({ ftype: 'highpass', f0: 3000, dur: 0.04, vol: 0.12, pan: pan });
      } else {
        noise({ ftype: 'lowpass', f0: 1100, f1: 260, dur: 0.11, vol: 0.2, q: 3, pan: pan });
        tone({ type: 'sine', f0: rnd(210, 250), f1: 90, dur: 0.09, vol: 0.12, pan: pan });
      }
    },
    armorPop: function (d) {
      var pot = d && (d.kind === 'pot' || (d.enemy && d.enemy.type === 'potted'));
      if (pot) {
        tone({ type: 'square', f0: 820, dur: 0.18, vol: 0.06, lp: 3000 });
        tone({ type: 'triangle', f0: 1310, dur: 0.3, vol: 0.06 });
        noise({ ftype: 'bandpass', f0: 1800, f1: 600, dur: 0.25, vol: 0.18, q: 1.2 });
      } else {
        tone({ type: 'sine', f0: 280, f1: 950, dur: 0.11, vol: 0.18 });
        noise({ ftype: 'bandpass', f0: 2400, dur: 0.05, vol: 0.12, q: 2 });
      }
    },
    enemyDie: function (d) {
      var pan = panFromX(d && d.enemy && d.enemy.x);
      tone({ type: 'sine', f0: 430, f1: 85, dur: 0.45, vol: 0.18, lp: 1200, vib: { rate: 14, depth: 40 }, pan: pan });
      tone({ type: 'sine', f0: 620, f1: 300, dur: 0.07, vol: 0.06, delay: 0.12, pan: pan });
      tone({ type: 'sine', f0: 520, f1: 240, dur: 0.07, vol: 0.05, delay: 0.24, pan: pan });
    },
    bite: function () {
      noise({ ftype: 'bandpass', f0: 450, dur: 0.06, vol: 0.18, q: 3 });
      noise({ ftype: 'bandpass', f0: 380, dur: 0.07, vol: 0.16, q: 3, delay: 0.08 });
      tone({ type: 'square', f0: 95, f1: 70, dur: 0.06, vol: 0.05, lp: 500, delay: 0.08 });
    },
    defenderDie: function () {
      tone({ type: 'triangle', f0: 520, f1: 120, dur: 0.32, vol: 0.14 });
      noise({ ftype: 'lowpass', f0: 1500, f1: 300, dur: 0.22, vol: 0.18 });
    },
    explode: function (d) {
      var pan = panFromX(d && d.x);
      noise({ ftype: 'lowpass', f0: 4200, f1: 160, dur: 0.75, vol: 0.55, q: 0.8, attack: 0.003, pan: pan });
      tone({ type: 'sine', f0: 95, f1: 32, dur: 0.8, vol: 0.55, attack: 0.004 });
      tone({ type: 'triangle', f0: 60, f1: 30, dur: 0.6, vol: 0.3, delay: 0.02 });
    },
    leap: function () {
      tone({ type: 'sine', f0: 170, f1: 640, dur: 0.28, vol: 0.18, glideT: 0.2, vib: { rate: 22, depth: 30 } });
      tone({ type: 'triangle', f0: 340, f1: 1200, dur: 0.18, vol: 0.05 });
    },
    sweeper: function () {
      noise({ ftype: 'bandpass', f0: 260, f1: 2200, dur: 0.95, vol: 0.22, q: 1.4, attack: 0.15, glideT: 0.6 });
      tone({ type: 'triangle', f0: 58, dur: 0.95, vol: 0.2, attack: 0.08, vib: { rate: 16, depth: 8 } });
      tone({ type: 'sine', f0: 660, f1: 990, dur: 0.18, vol: 0.06 });
    },
    flagWarn: function () {
      var lp = 1600;
      tone({ type: 'sawtooth', f0: 196, f1: 294, dur: 0.95, glideT: 0.45, vol: 0.1, lp: lp, attack: 0.08 });
      tone({ type: 'sawtooth', f0: 247, f1: 370, dur: 0.95, glideT: 0.45, vol: 0.08, lp: lp, attack: 0.08 });
      tone({ type: 'sawtooth', f0: 294, f1: 440, dur: 0.95, glideT: 0.45, vol: 0.06, lp: lp, attack: 0.08, detune: 6 });
      tone({ type: 'sine', f0: 98, f1: 147, dur: 0.95, glideT: 0.45, vol: 0.12, attack: 0.08 });
    },
    waveStart: function () {
      tone({ type: 'sine', f0: 140, f1: 70, dur: 0.22, vol: 0.18 });
      noise({ ftype: 'lowpass', f0: 500, dur: 0.12, vol: 0.08 });
    },
    finalWave: function () {
      var lp = 1300;
      tone({ type: 'sawtooth', f0: 147, f1: 220, dur: 1.4, glideT: 0.7, vol: 0.12, lp: lp, attack: 0.1 });
      tone({ type: 'sawtooth', f0: 175, f1: 262, dur: 1.4, glideT: 0.7, vol: 0.1, lp: lp, attack: 0.1, detune: -5 });
      tone({ type: 'sawtooth', f0: 220, f1: 330, dur: 1.4, glideT: 0.7, vol: 0.08, lp: lp, attack: 0.1, detune: 5 });
      tone({ type: 'sine', f0: 55, dur: 1.4, vol: 0.22, attack: 0.05 });
      noise({ ftype: 'lowpass', f0: 300, dur: 0.5, vol: 0.2, delay: 0.7 });
    },
    win: function () {
      var notes = [523, 659, 784, 1047, 1319];
      for (var i = 0; i < notes.length; i++) {
        tone({ type: 'triangle', f0: notes[i], dur: i === notes.length - 1 ? 0.7 : 0.22, vol: 0.16, delay: i * 0.11 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: 0.2, vol: 0.04, delay: i * 0.11 });
      }
      tone({ type: 'sine', f0: 262, dur: 0.9, vol: 0.12, delay: 0.44 });
    },
    lose: function () {
      var notes = [392, 370, 349, 294];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        tone({ type: 'triangle', f0: notes[i], f1: last ? notes[i] * 0.94 : 0, dur: last ? 1.0 : 0.32, vol: 0.16,
          delay: i * 0.3, lp: 2000, vib: last ? { rate: 5, depth: 6 } : null });
      }
      tone({ type: 'sine', f0: 98, dur: 1.4, vol: 0.16, delay: 0.9 });
    },
    select: function () {
      tone({ type: 'sine', f0: 900, f1: 1100, dur: 0.05, vol: 0.06 });
    },
    pause: function () {
      tone({ type: 'sine', f0: 660, f1: 440, dur: 0.12, vol: 0.08 });
    },
    resume: function () {
      tone({ type: 'sine', f0: 440, f1: 660, dur: 0.12, vol: 0.08 });
    },
    start: function () {
      tone({ type: 'triangle', f0: 523, dur: 0.18, vol: 0.1 });
      tone({ type: 'triangle', f0: 784, dur: 0.3, vol: 0.1, delay: 0.09 });
    },

    // ---- boss: low, swampy, regal
    bossArrive: function () {
      // slow two-note fanfare over a rumbling drone
      tone({ type: 'sawtooth', f0: 98, dur: 1.6, vol: 0.12, lp: 600, attack: 0.25, vib: { rate: 3, depth: 3 } });
      tone({ type: 'sawtooth', f0: 147, dur: 0.7, vol: 0.1, lp: 1100, attack: 0.05, delay: 0.1 });
      tone({ type: 'sawtooth', f0: 139, f1: 131, dur: 0.9, vol: 0.1, lp: 1100, attack: 0.05, delay: 0.75 });
      noise({ ftype: 'lowpass', f0: 220, dur: 1.4, vol: 0.18, attack: 0.3 });
    },
    bossPhase: function (d) {
      var enr = d && d.phase >= 3;
      // Deeper resonant bass swell
      tone({ type: 'sine', f0: enr ? 46 : 55, f1: enr ? 74 : 66, dur: 1.15, glideT: 0.65, vol: enr ? 0.3 : 0.22, attack: 0.12 });
      tone({ type: 'triangle', f0: enr ? 68 : 82, f1: enr ? 110 : 98, dur: 0.95, glideT: 0.55, vol: 0.14, lp: 420, attack: 0.08 });
      // Swampy regal growl
      tone({ type: 'sawtooth', f0: enr ? 82 : 110, f1: enr ? 165 : 147, dur: 0.9, glideT: 0.5, vol: 0.14, lp: 900, attack: 0.04,
        vib: { rate: enr ? 9 : 5, depth: enr ? 14 : 6 } });
      tone({ type: 'square', f0: enr ? 123 : 165, f1: enr ? 247 : 220, dur: 0.8, glideT: 0.5, vol: 0.06, lp: 1400, attack: 0.04 });
      noise({ ftype: 'bandpass', f0: 300, f1: 900, dur: 0.7, vol: 0.14, q: 2, attack: 0.1 });
      // Metallic crown ring (inharmonic resonant bell partials)
      tone({ type: 'triangle', f0: enr ? 1175 : 1047, dur: 0.68, vol: 0.09, delay: 0.05, attack: 0.004 });
      tone({ type: 'sine', f0: enr ? 1865 : 1661, dur: 0.74, vol: 0.07, delay: 0.05, attack: 0.004 });
      tone({ type: 'sine', f0: enr ? 2794 : 2489, dur: 0.56, vol: 0.045, delay: 0.07, attack: 0.004 });
    },
    bossSummon: function () {
      // bubbling puddle: a few quick rising blips
      for (var i = 0; i < 4; i++) {
        tone({ type: 'sine', f0: rnd(180, 260), f1: rnd(500, 700), dur: 0.09, vol: 0.12, delay: i * 0.07 });
      }
      noise({ ftype: 'lowpass', f0: 700, f1: 200, dur: 0.45, vol: 0.16, q: 4 });
      tone({ type: 'triangle', f0: 90, f1: 60, dur: 0.4, vol: 0.12 });
    },
    bossSlamWarn: function () {
      // Low warning thrum + rising whoosh
      tone({ type: 'triangle', f0: 92, f1: 138, dur: 0.85, glideT: 0.75, vol: 0.18, lp: 450, attack: 0.04, vib: { rate: 10, depth: 8 } });
      noise({ ftype: 'bandpass', f0: 300, f1: 1800, dur: 0.85, vol: 0.14, q: 2.2, attack: 0.28, glideT: 0.8 });
      // Crisp two-tone rising warning chime/pulse that cuts through chaotic waves
      tone({ type: 'triangle', f0: 880, dur: 0.14, vol: 0.1, attack: 0.004 });
      tone({ type: 'sine', f0: 1320, dur: 0.12, vol: 0.06, attack: 0.004 });
      tone({ type: 'triangle', f0: 1175, dur: 0.18, vol: 0.12, delay: 0.28, attack: 0.004 });
      tone({ type: 'sine', f0: 1760, dur: 0.16, vol: 0.07, delay: 0.28, attack: 0.004 });
      tone({ type: 'square', f0: 1397, dur: 0.09, vol: 0.06, lp: 3200, delay: 0.62, attack: 0.003 });
    },
    bossSlam: function () {
      noise({ ftype: 'lowpass', f0: 2600, f1: 120, dur: 0.6, vol: 0.5, q: 0.9, attack: 0.002 });
      tone({ type: 'sine', f0: 70, f1: 28, dur: 0.7, vol: 0.55, attack: 0.003 });
      tone({ type: 'triangle', f0: 140, f1: 50, dur: 0.3, vol: 0.2 });
      noise({ ftype: 'bandpass', f0: 3200, dur: 0.18, vol: 0.12, q: 1.5, delay: 0.05 });
    },
    bossKnockback: function () {
      tone({ type: 'triangle', f0: 320, f1: 120, dur: 0.3, vol: 0.18 });
      noise({ ftype: 'bandpass', f0: 1200, f1: 400, dur: 0.28, vol: 0.16, q: 1.4 });
      tone({ type: 'sine', f0: 90, f1: 60, dur: 0.3, vol: 0.2, delay: 0.04 });
    },
    bossDefeated: function () {
      // long descending wail, a splash, then a bright little victory peal
      tone({ type: 'sawtooth', f0: 330, f1: 70, dur: 1.4, glideT: 1.3, vol: 0.12, lp: 1300, vib: { rate: 7, depth: 18 } });
      noise({ ftype: 'lowpass', f0: 3000, f1: 150, dur: 1.2, vol: 0.32, attack: 0.01 });
      tone({ type: 'sine', f0: 60, f1: 30, dur: 1.2, vol: 0.4 });
      var notes = [784, 988, 1175, 1568];
      for (var i = 0; i < notes.length; i++) tone({ type: 'triangle', f0: notes[i], dur: 0.35, vol: 0.1, delay: 1.1 + i * 0.09 });
    },

    weatherWarn: function () {
      // a long soft gust
      noise({ ftype: 'bandpass', f0: 400, f1: 1400, dur: 1.1, vol: 0.09 });
      tone({ type: 'sine', f0: 330, f1: 494, dur: 0.7, vol: 0.05, glideT: 0.5 });
    },
    thunder: function () {
      noise({ ftype: 'highpass', f0: 2500, dur: 0.08, vol: 0.12 });
      noise({ ftype: 'lowpass', f0: 420, f1: 80, dur: 0.8, vol: 0.22, delay: 0.03 });
    },
    superReady: function () {
      // two rising bells: the meter is full
      tone({ type: 'triangle', f0: 784, dur: 0.2, vol: 0.09 });
      tone({ type: 'triangle', f0: 1175, dur: 0.45, vol: 0.09, delay: 0.1 });
      tone({ type: 'sine', f0: 2350, dur: 0.4, vol: 0.03, delay: 0.1 });
    },
    superBloom: function () {
      // a big upward sweep into a bright chord
      tone({ type: 'sine', f0: 180, f1: 900, dur: 0.3, vol: 0.16, glideT: 0.26 });
      noise({ ftype: 'highpass', f0: 3000, dur: 0.4, vol: 0.06, delay: 0.1 });
      [523, 659, 784, 1047, 1568].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.6, vol: 0.07, delay: 0.2 + i * 0.025 }); });
    },

    // ---- meta / menu
    coin: function () {
      // two bright metallic pings, a little sparkle on top
      var b = rnd(0.99, 1.02);
      tone({ type: 'square', f0: 1319 * b, dur: 0.08, vol: 0.05, lp: 5000 });
      tone({ type: 'sine', f0: 1319 * b, dur: 0.12, vol: 0.12 });
      tone({ type: 'square', f0: 1976 * b, dur: 0.22, vol: 0.045, lp: 6000, delay: 0.07 });
      tone({ type: 'sine', f0: 1976 * b, dur: 0.32, vol: 0.13, delay: 0.07 });
      tone({ type: 'sine', f0: 3951 * b, dur: 0.2, vol: 0.03, delay: 0.12 });
    },
    purchase: function () {
      // a soft "grow" whoop and a chord: the sprout levels up
      tone({ type: 'sine', f0: 260, f1: 780, dur: 0.22, vol: 0.14, glideT: 0.18 });
      var ch = [523, 659, 784, 1047];
      for (var i = 0; i < ch.length; i++) tone({ type: 'triangle', f0: ch[i], dur: 0.45, vol: 0.07, delay: 0.16 + i * 0.03 });
      noise({ ftype: 'highpass', f0: 5000, dur: 0.25, vol: 0.04, delay: 0.16 });
    },
    unlock: function () {
      // ascending arpeggio with a shimmering tail
      var notes = [392, 523, 659, 784, 1047, 1319];
      for (var i = 0; i < notes.length; i++) {
        tone({ type: 'triangle', f0: notes[i], dur: i === notes.length - 1 ? 0.8 : 0.2, vol: 0.11, delay: i * 0.075 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: 0.18, vol: 0.03, delay: i * 0.075 + 0.02 });
      }
      tone({ type: 'sine', f0: 2637, dur: 0.6, vol: 0.03, delay: 0.45, vib: { rate: 9, depth: 20 } });
    },
    mutatorOn: function () {
      // crisp crystalline harmonic toggle ping
      tone({ type: 'sine', f0: 1047, dur: 0.18, vol: 0.11, attack: 0.003 });
      tone({ type: 'triangle', f0: 1568, dur: 0.22, vol: 0.08, delay: 0.03, attack: 0.003 });
      tone({ type: 'sine', f0: 2637, dur: 0.28, vol: 0.05, delay: 0.055, attack: 0.004 });
    },
    blessingOffer: function () {
      // mystical rising garden harp arpeggio (C5 -> E5 -> G5 -> B5 -> D6, triangle + gentle sine shimmer)
      var notes = [523, 659, 784, 988, 1175];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        tone({ type: 'triangle', f0: notes[i], dur: last ? 0.68 : 0.34, vol: 0.11, delay: i * 0.075, attack: 0.008, lp: 3400 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: last ? 0.58 : 0.26, vol: 0.032, delay: i * 0.075 + 0.015, attack: 0.015 });
      }
      tone({ type: 'sine', f0: 2350, dur: 0.55, vol: 0.025, delay: 0.32, attack: 0.02, vib: { rate: 6, depth: 12 } });
    },
    blessingPick: function () {
      // warm triumphant major-9th chord swell + sparkling bell chime (C5 + E5 + G5 + D6 with crisp chime overtone)
      var chord = [523, 659, 784, 1175];
      for (var i = 0; i < chord.length; i++) {
        tone({ type: 'triangle', f0: chord[i], dur: 0.78, vol: 0.085, delay: i * 0.022, attack: 0.045, lp: 3200 });
        tone({ type: 'sine', f0: chord[i], dur: 0.85, vol: 0.055, delay: i * 0.022, attack: 0.06 });
      }
      tone({ type: 'sine', f0: 262, dur: 0.82, vol: 0.09, attack: 0.05 });
      tone({ type: 'sine', f0: 2350, dur: 0.52, vol: 0.055, delay: 0.07, attack: 0.003 });
      tone({ type: 'triangle', f0: 3136, dur: 0.42, vol: 0.035, delay: 0.11, attack: 0.003 });
      tone({ type: 'sine', f0: 4186, dur: 0.35, vol: 0.022, delay: 0.14, attack: 0.003 });
    },
    splash: function (d) {
      // pleasant water-plop + soft filtered splash
      var pan = panFromX(d && d.x);
      var b = rnd(0.95, 1.07);
      tone({ type: 'sine', f0: 250 * b, f1: 680 * b, dur: 0.095, vol: 0.22, attack: 0.004, glideT: 0.085, pan: pan });
      tone({ type: 'sine', f0: 520 * b, f1: 1020 * b, dur: 0.075, vol: 0.11, delay: 0.045, attack: 0.004, glideT: 0.065, pan: pan });
      noise({ ftype: 'bandpass', f0: 1900, f1: 720, dur: 0.19, vol: 0.16, q: 1.4, attack: 0.008, pan: pan });
      noise({ ftype: 'highpass', f0: 2600, dur: 0.11, vol: 0.06, delay: 0.02, attack: 0.006, pan: pan });
    },
    clop: function (d) {
      // hollow coconut-shell hoofbeat: "clip" then a lower "clop"
      var pan = panFromX(d && d.x), b = rnd(0.94, 1.06);
      tone({ type: 'sine', f0: 920 * b, f1: 640 * b, dur: 0.045, vol: 0.09, attack: 0.002, pan: pan });
      tone({ type: 'sine', f0: 610 * b, f1: 420 * b, dur: 0.06, vol: 0.1, delay: 0.085, attack: 0.002, pan: pan });
    },
    // ---- Challenge stages
    poisonWarn: function () { // two fat bubbles
      [0, 0.12].forEach(function (dl, i) { tone({ type: 'sine', f0: 130 + i * 50, f1: 330 + i * 80, dur: 0.12, vol: 0.13, delay: dl, glideT: 0.1, attack: 0.01 }); });
    },
    poisonBurn: function () { // sizzle
      noise({ ftype: 'highpass', f0: 4200, f1: 1800, dur: 0.5, vol: 0.1 });
      tone({ type: 'triangle', f0: 392, f1: 784, dur: 0.3, vol: 0.07, delay: 0.08, glideT: 0.24 });
    },
    coldSnap: function (d) { // a gust with icy bells, or just the bells when it ends
      if (d.on) noise({ ftype: 'bandpass', f0: 500, f1: 1500, dur: 1.2, vol: 0.2, q: 2.2, attack: 0.35 });
      (d.on ? [2093, 1760, 1480] : [1480, 1760, 2093]).forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.5, vol: 0.05, delay: 0.1 + i * 0.09 }); });
    },
    freeze: function (d) {
      var pan = panFromX(d.def && d.def.x);
      noise({ ftype: 'highpass', f0: 5200, dur: 0.09, vol: 0.12, attack: 0.002, pan: pan });
      tone({ type: 'triangle', f0: 1900, f1: 900, dur: 0.14, vol: 0.08, delay: 0.03, attack: 0.002, pan: pan });
    },
    thaw: function (d) { tone({ type: 'sine', f0: 420, f1: 700, dur: 0.16, vol: 0.09, glideT: 0.12, pan: panFromX(d.def && d.def.x) }); },
    moonbeam: function () { [784, 988, 1319].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.9, vol: 0.05, delay: i * 0.12, attack: 0.06, vib: { rate: 5, depth: 8 } }); }); },
    surpriseWarn: function () { // rustle, rustle
      [0, 0.17, 0.34].forEach(function (dl) { noise({ ftype: 'bandpass', f0: 1700, f1: 900, dur: 0.12, vol: 0.12, q: 1.2, delay: dl, attack: 0.02 }); });
      tone({ type: 'triangle', f0: 174, f1: 146, dur: 0.6, vol: 0.09, delay: 0.1, attack: 0.05 });
    },
    surprise: function (d) { var pan = panFromX(d.enemy && d.enemy.x); tone({ type: 'sawtooth', f0: 110, f1: 330, dur: 0.22, vol: 0.09, lp: 1200, glideT: 0.18, pan: pan }); noise({ ftype: 'lowpass', f0: 900, dur: 0.2, vol: 0.12, pan: pan }); },
    dawn: function () { [262, 392, 523, 659, 784, 1047].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 1.4 - i * 0.1, vol: 0.08, delay: i * 0.11, attack: 0.05 }); }); },
    laneShift: function (d) { var pan = panFromX(d.enemy && d.enemy.x); [0, 0.13, 0.26].forEach(function (dl) { tone({ type: 'sine', f0: 230 * rnd(0.92, 1.08), f1: 150, dur: 0.06, vol: 0.09, delay: dl, attack: 0.002, pan: pan }); }); },
    fall: function (d) { tone({ type: 'sine', f0: 1100, f1: 180, dur: 0.6, vol: 0.09, glideT: 0.58, pan: panFromX(d.x) }); },
    platformWarn: function () { [0, 0.22].forEach(function (dl) { tone({ type: 'sawtooth', f0: 95, f1: 130, dur: 0.18, vol: 0.05, lp: 700, delay: dl, glideT: 0.16 }); }); },
    platformMove: function () { noise({ ftype: 'bandpass', f0: 300, f1: 900, dur: 0.8, vol: 0.14, q: 1.6, attack: 0.2 }); tone({ type: 'sine', f0: 196, f1: 294, dur: 0.8, vol: 0.06, glideT: 0.7, attack: 0.1 }); },
    bossSpit: function (d) { var pan = panFromX(d.enemy && d.enemy.x); noise({ ftype: 'lowpass', f0: 1400, f1: 300, dur: 0.25, vol: 0.2, pan: pan }); tone({ type: 'sine', f0: 300, f1: 90, dur: 0.3, vol: 0.16, glideT: 0.28, pan: pan }); },
    bossBreathWarn: function () { noise({ ftype: 'bandpass', f0: 400, f1: 2200, dur: 1.2, vol: 0.12, q: 3, attack: 0.9 }); },
    bossBreath: function () { noise({ ftype: 'highpass', f0: 1600, f1: 3200, dur: 0.7, vol: 0.22, attack: 0.03 }); tone({ type: 'triangle', f0: 1760, f1: 440, dur: 0.6, vol: 0.06, glideT: 0.5 }); },
    rushRest: function () { [659, 880].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.8, vol: 0.1, delay: i * 0.22, attack: 0.003 }); tone({ type: 'sine', f0: f * 2.76, dur: 0.4, vol: 0.03, delay: i * 0.22 }); }); },
    contractComplete: function () {
      // bright celebratory brass/bell triad fanfare (G5 -> B5 -> D6 -> G6 with crisp harmonic sparkle)
      var notes = [784, 988, 1175, 1568];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        var dly = i * 0.075;
        // warm brassy body
        tone({ type: 'sawtooth', f0: notes[i] * 0.5, dur: last ? 0.52 : 0.18, vol: 0.055, delay: dly, attack: 0.01, lp: 2200 });
        // crisp bell fundamental + octave overtone
        tone({ type: 'triangle', f0: notes[i], dur: last ? 0.65 : 0.22, vol: 0.12, delay: dly, attack: 0.004 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: last ? 0.55 : 0.16, vol: 0.045, delay: dly + 0.008, attack: 0.003 });
      }
      // harmonic sparkle tail on G6 peak
      tone({ type: 'sine', f0: 3136, dur: 0.45, vol: 0.032, delay: 0.25, attack: 0.004 });
      tone({ type: 'sine', f0: 2349, dur: 0.38, vol: 0.024, delay: 0.28, attack: 0.005 });
    },
    // ---- Crystal Canopy
    prismFork: function (d) { tone({ type: 'sine', f0: 1760, f1: 2637, dur: 0.12, vol: 0.05, glideT: 0.08, attack: 0.003, pan: panFromX(d && d.x) }); },
    reflect: function () { tone({ type: 'triangle', f0: 2093, f1: 1568, dur: 0.16, vol: 0.09, glideT: 0.12, attack: 0.002 }); tone({ type: 'sine', f0: 3136, dur: 0.2, vol: 0.04, delay: 0.02, attack: 0.002 }); },
    bounce: function () { tone({ type: 'triangle', f0: 1568, f1: 2349, dur: 0.18, vol: 0.1, glideT: 0.12, attack: 0.002 }); },
    heal: function () { [659, 880].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.16, vol: 0.045, delay: i * 0.06, attack: 0.012 }); }); },
    vineGrow: function () { [523, 659, 784].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.075, delay: i * 0.06, attack: 0.008 }); }); },
    spike: function () { noise({ ftype: 'highpass', f0: 3000, dur: 0.07, vol: 0.07 }); tone({ type: 'triangle', f0: 700, f1: 1500, dur: 0.08, vol: 0.06, glideT: 0.05, attack: 0.002 }); },
    surface: function (d) { noise({ ftype: 'lowpass', f0: 500, f1: 180, dur: 0.32, vol: 0.2, pan: panFromX(d && d.x) }); tone({ type: 'sine', f0: 90, f1: 190, dur: 0.24, vol: 0.14, glideT: 0.18 }); },
    leech: function () { tone({ type: 'sine', f0: 300, f1: 560, dur: 0.11, vol: 0.08, glideT: 0.09, attack: 0.008 }); },
    shardWarn: function () { [0, 0.09, 0.18].forEach(function (dl, i) { tone({ type: 'sine', f0: 2349 - i * 260, dur: 0.14, vol: 0.05, delay: dl, attack: 0.003 }); }); },
    shardLand: function () { noise({ ftype: 'highpass', f0: 2600, f1: 1400, dur: 0.2, vol: 0.12 }); tone({ type: 'triangle', f0: 1318, f1: 660, dur: 0.18, vol: 0.09, glideT: 0.14, attack: 0.002 }); },
    bossShardWarn: function () { [0, 0.13, 0.26].forEach(function (dl) { tone({ type: 'triangle', f0: 1175, f1: 880, dur: 0.12, vol: 0.09, delay: dl, glideT: 0.1 }); }); },
    bossShards: function () { noise({ ftype: 'bandpass', f0: 2400, f1: 700, dur: 0.4, vol: 0.2, q: 0.8 }); tone({ type: 'sine', f0: 150, f1: 50, dur: 0.36, vol: 0.24, glideT: 0.28 }); },
    bossRegrow: function () { [440, 587, 880].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.3, vol: 0.07, delay: i * 0.08, attack: 0.02 }); }); },
    // ---- Star Tools and Starlight Orbit
    toolUse: function (d) {
      if (d && d.id === 'can') { noise({ ftype: 'highpass', f0: 2400, f1: 3600, dur: 0.7, vol: 0.08, attack: 0.05 }); [784, 988, 1175].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.22, vol: 0.07, delay: i * 0.08, attack: 0.01 }); }); }
      else if (d && d.id === 'watch') [0, 0.16, 0.32, 0.48].forEach(function (dl, i) { tone({ type: 'square', f0: i % 2 ? 660 : 880, dur: 0.05, vol: 0.06, delay: dl, lp: 2600, attack: 0.002 }); });
      else tone({ type: 'sawtooth', f0: 1400, f1: 180, dur: 0.85, vol: 0.07, glideT: 0.8, lp: 2200, attack: 0.02 });
    },
    toolLand: function () { noise({ ftype: 'lowpass', f0: 1400, f1: 90, dur: 0.7, vol: 0.3, attack: 0.003 }); tone({ type: 'sine', f0: 130, f1: 42, dur: 0.55, vol: 0.26, glideT: 0.5, attack: 0.003 }); },
    starWarn: function () { tone({ type: 'sine', f0: 1568, f1: 988, dur: 0.5, vol: 0.04, glideT: 0.45, attack: 0.03 }); },
    starLand: function () { noise({ ftype: 'lowpass', f0: 900, f1: 240, dur: 0.18, vol: 0.12 }); [1047, 1319].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.06, delay: i * 0.06, attack: 0.003 }); }); },
    starCatch: function () { [1319, 1568, 2093].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.16, vol: 0.075, delay: i * 0.055, attack: 0.003 }); }); },
    starStolen: function () { [880, 740, 622].forEach(function (f, i) { tone({ type: 'square', f0: f, f1: f * 0.9, dur: 0.1, vol: 0.05, delay: i * 0.09, lp: 1800, attack: 0.004 }); }); },
    toolCharge: function () { [659, 784, 988, 1319].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.24, vol: 0.09, delay: i * 0.07, attack: 0.004 }); }); },
    wormhole: function () { tone({ type: 'sine', f0: 240, f1: 960, dur: 0.24, vol: 0.09, glideT: 0.2, attack: 0.01 }); tone({ type: 'sine', f0: 960, f1: 300, dur: 0.24, vol: 0.07, delay: 0.2, glideT: 0.2, attack: 0.01 }); },
    wormShift: function (d) { (d && d.warn ? [392, 370] : [523, 659, 523, 784]).forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.2, vol: 0.07, delay: i * 0.12, attack: 0.01 }); }); },
    wormShut: function () { tone({ type: 'sine', f0: 700, f1: 90, dur: 0.4, vol: 0.13, glideT: 0.35, attack: 0.005 }); },
    blink: function () { tone({ type: 'square', f0: 500, f1: 1900, dur: 0.1, vol: 0.045, glideT: 0.08, lp: 3000, attack: 0.003 }); },
    abductWarn: function () { [0, 0.18, 0.36].forEach(function (dl) { tone({ type: 'sine', f0: 520, f1: 780, dur: 0.18, vol: 0.085, delay: dl, glideT: 0.16, attack: 0.02 }); }); },
    abduct: function () { tone({ type: 'sine', f0: 400, f1: 1700, dur: 0.5, vol: 0.1, glideT: 0.45, attack: 0.02 }); },
    abductEnd: function () { tone({ type: 'triangle', f0: 880, f1: 392, dur: 0.22, vol: 0.09, glideT: 0.18, attack: 0.005 }); },
    holeOpen: function () { tone({ type: 'sine', f0: 120, f1: 40, dur: 1.2, vol: 0.2, glideT: 1, attack: 0.15 }); noise({ ftype: 'bandpass', f0: 900, f1: 140, dur: 1, vol: 0.09, q: 2, attack: 0.1 }); },
    nova: function () { noise({ ftype: 'lowpass', f0: 1800, f1: 160, dur: 0.4, vol: 0.2 }); [523, 784, 1047].forEach(function (f) { tone({ type: 'triangle', f0: f, f1: f * 0.7, dur: 0.35, vol: 0.06, glideT: 0.3, attack: 0.004 }); }); },
    satellite: function () { tone({ type: 'sine', f0: 1976, f1: 1175, dur: 0.13, vol: 0.045, glideT: 0.1, attack: 0.003 }); },
    // ---- Gloom Citadel
    eclipseWarn: function () { tone({ type: 'sine', f0: 220, f1: 110, dur: 1.4, vol: 0.12, glideT: 1.2, attack: 0.2 }); noise({ ftype: 'lowpass', f0: 700, f1: 160, dur: 1.4, vol: 0.09, attack: 0.3 }); },
    eclipse: function (d) { (d && d.on ? [330, 262, 196, 131] : [262, 330, 392, 523]).forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.075, delay: i * 0.11, attack: 0.02 }); }); },
    gateWarn: function (d) { noise({ ftype: 'bandpass', f0: 260, f1: 620, dur: 0.9, vol: 0.12, q: 3, attack: 0.3 }); tone({ type: 'sawtooth', f0: 82, f1: 98, dur: 0.8, vol: 0.06, lp: 600, attack: 0.2 }); },
    gateOpen: function () { noise({ ftype: 'bandpass', f0: 1400, f1: 260, dur: 0.5, vol: 0.16, q: 1.2 }); tone({ type: 'sine', f0: 196, f1: 65, dur: 0.45, vol: 0.16, glideT: 0.4 }); },
    gateJam: function () { [0, 0.09].forEach(function (dl) { noise({ ftype: 'lowpass', f0: 900, f1: 240, dur: 0.1, vol: 0.18, delay: dl }); }); tone({ type: 'triangle', f0: 392, f1: 523, dur: 0.2, vol: 0.08, delay: 0.18, attack: 0.005 }); },
    hex: function () { [659, 622, 587, 554].forEach(function (f, i) { tone({ type: 'sine', f0: f, f1: f * 0.94, dur: 0.18, vol: 0.075, delay: i * 0.07, glideT: 0.15, attack: 0.01 }); }); },
    hexEnd: function () { tone({ type: 'triangle', f0: 440, f1: 659, dur: 0.16, vol: 0.06, glideT: 0.12, attack: 0.005 }); },
    raise: function () { tone({ type: 'triangle', f0: 1046, dur: 0.6, vol: 0.06, attack: 0.002 }); tone({ type: 'sine', f0: 98, f1: 165, dur: 0.5, vol: 0.12, glideT: 0.45, attack: 0.05 }); },
    lance: function (d) { tone({ type: 'sine', f0: 1318, f1: 880, dur: 0.26, vol: 0.07, glideT: 0.2, attack: 0.004 }); noise({ ftype: 'highpass', f0: 3200, dur: 0.18, vol: 0.05, attack: 0.004 }); },
    bossDecree: function () { [110, 165, 220].forEach(function (f, i) { tone({ type: 'sawtooth', f0: f, dur: 0.5, vol: 0.07, delay: i * 0.1, lp: 1000, attack: 0.03 }); }); },
    // ---- Ember Hollow
    ventWarn: function (d) { noise({ ftype: 'lowpass', f0: 160, f1: 420, dur: 0.9, vol: 0.12, attack: 0.3, pan: panFromX(d && d.x) }); tone({ type: 'sine', f0: 70, f1: 110, dur: 0.8, vol: 0.1, glideT: 0.7, attack: 0.2 }); },
    ventBurst: function () { noise({ ftype: 'bandpass', f0: 500, f1: 1600, dur: 0.7, vol: 0.18, q: 0.7, attack: 0.03 }); tone({ type: 'sine', f0: 130, f1: 52, dur: 0.4, vol: 0.18, glideT: 0.3 }); },
    ashFall: function () { noise({ ftype: 'lowpass', f0: 1300, f1: 300, dur: 0.6, vol: 0.09, attack: 0.12 }); tone({ type: 'sine', f0: 392, f1: 262, dur: 0.4, vol: 0.05, glideT: 0.35, attack: 0.03 }); },
    ashBrush: function () { noise({ ftype: 'highpass', f0: 1800, f1: 4200, dur: 0.14, vol: 0.11 }); tone({ type: 'triangle', f0: 660, f1: 990, dur: 0.12, vol: 0.07, delay: 0.04, glideT: 0.08, attack: 0.004 }); },
    cinderBurst: function () { noise({ ftype: 'bandpass', f0: 1200, f1: 300, dur: 0.36, vol: 0.18, q: 0.8 }); tone({ type: 'sine', f0: 210, f1: 70, dur: 0.24, vol: 0.14, glideT: 0.2 }); },
    cinderDoused: function () { noise({ ftype: 'highpass', f0: 5200, f1: 2400, dur: 0.34, vol: 0.08, attack: 0.01 }); },
    mend: function () { [330, 392, 440].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.055, delay: i * 0.08, attack: 0.01, lp: 1600 }); }); },
    torchOut: function () { noise({ ftype: 'highpass', f0: 4200, f1: 1600, dur: 0.26, vol: 0.09 }); tone({ type: 'sine', f0: 520, f1: 240, dur: 0.18, vol: 0.05, glideT: 0.15 }); },
    puffWarn: function () { noise({ ftype: 'bandpass', f0: 300, f1: 900, dur: 0.6, vol: 0.08, q: 2, attack: 0.3 }); },
    puff: function () { noise({ ftype: 'bandpass', f0: 1000, f1: 360, dur: 0.42, vol: 0.17, q: 0.7, attack: 0.02 }); },
    gust: function () { noise({ ftype: 'bandpass', f0: 500, f1: 2200, dur: 0.6, vol: 0.13, q: 1.4, attack: 0.12 }); },
    coalLand: function (d) { noise({ ftype: 'lowpass', f0: 1100, f1: 260, dur: 0.18, vol: 0.13, pan: panFromX(d && d.x) }); tone({ type: 'sine', f0: 170, f1: 80, dur: 0.13, vol: 0.1, glideT: 0.1 }); },
    phoenixFall: function () { noise({ ftype: 'bandpass', f0: 1500, f1: 300, dur: 0.5, vol: 0.17, q: 0.7 }); [784, 587, 440].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.075, delay: i * 0.08, attack: 0.006 }); }); },
    phoenixRise: function () { [440, 587, 784, 1175].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.26, vol: 0.085, delay: i * 0.07, attack: 0.008 }); }); noise({ ftype: 'highpass', f0: 3600, dur: 0.4, vol: 0.05, delay: 0.1 }); },
    bossFireWarn: function () { [0, 0.16, 0.32].forEach(function (dl) { tone({ type: 'sawtooth', f0: 147, f1: 196, dur: 0.15, vol: 0.09, delay: dl, glideT: 0.12, lp: 900 }); }); },
    bossFire: function () { noise({ ftype: 'bandpass', f0: 900, f1: 220, dur: 0.8, vol: 0.22, q: 0.6 }); tone({ type: 'sine', f0: 120, f1: 40, dur: 0.6, vol: 0.24, glideT: 0.5 }); },
    crystalLit: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.4, vol: 0.075, delay: i * 0.07, attack: 0.006 }); }); },
    crystalDim: function () { [988, 740, 554].forEach(function (f, i) { tone({ type: 'sine', f0: f, dur: 0.28, vol: 0.07, delay: i * 0.09, attack: 0.01 }); }); },
    crystalAwake: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.7, vol: 0.07, delay: i * 0.08, attack: 0.02 }); }); noise({ ftype: 'highpass', f0: 5000, dur: 0.8, vol: 0.05, attack: 0.2 }); },
    guardianBurst: function () { noise({ ftype: 'bandpass', f0: 900, f1: 2800, dur: 0.5, vol: 0.15, q: 0.9 }); [392, 523, 659, 784].forEach(function (f, i) { tone({ type: 'triangle', f0: f, dur: 0.42, vol: 0.085, delay: i * 0.06, attack: 0.012 }); }); },
    guardianHurt: function () { [0, 0.2].forEach(function (dl) { tone({ type: 'triangle', f0: 494, f1: 330, dur: 0.18, vol: 0.12, delay: dl, glideT: 0.15 }); }); },
    riftOpen: function () { tone({ type: 'sawtooth', f0: 70, f1: 260, dur: 0.6, vol: 0.1, glideT: 0.5, attack: 0.06, lp: 900 }); noise({ ftype: 'bandpass', f0: 300, f1: 1800, dur: 0.6, vol: 0.13, q: 3, attack: 0.15 }); },
    riftGreat: function () { tone({ type: 'sawtooth', f0: 48, f1: 150, dur: 1.4, vol: 0.16, glideT: 1.2, attack: 0.1, lp: 700 }); noise({ ftype: 'bandpass', f0: 200, f1: 2400, dur: 1.4, vol: 0.18, q: 2, attack: 0.4 }); },
    riftClose: function () { tone({ type: 'sine', f0: 620, f1: 90, dur: 0.34, vol: 0.17, glideT: 0.3, attack: 0.005 }); tone({ type: 'triangle', f0: 1047, dur: 0.22, vol: 0.07, delay: 0.3 }); },
    riftSpawn: function () { tone({ type: 'sine', f0: 170, f1: 340, dur: 0.18, vol: 0.08, glideT: 0.14 }); },
    riftStrain: function () { [0, 0.25, 0.5].forEach(function (dl) { tone({ type: 'square', f0: 233, f1: 185, dur: 0.2, vol: 0.07, delay: dl, glideT: 0.15, lp: 1200 }); }); },
    warp: function () { tone({ type: 'sine', f0: 900, f1: 240, dur: 0.12, vol: 0.07, glideT: 0.1 }); tone({ type: 'sine', f0: 240, f1: 900, dur: 0.14, vol: 0.07, delay: 0.12, glideT: 0.12 }); },
    cropRipe: function (d) { tone({ type: 'sine', f0: d.golden ? 1319 : 988, dur: 0.18, vol: 0.05, attack: 0.006 }); if (d.golden) tone({ type: 'sine', f0: 1760, dur: 0.22, vol: 0.05, delay: 0.09 }); },
    cropPick: function (d) { tone({ type: 'triangle', f0: 330, f1: 660, dur: 0.1, vol: 0.13, glideT: 0.08, attack: 0.003 }); if (d.count > 1) tone({ type: 'triangle', f0: 880, dur: 0.18, vol: 0.08, delay: 0.08 }); },
    cropEaten: function () { [0, 0.09].forEach(function (dl) { noise({ ftype: 'lowpass', f0: 900, f1: 400, dur: 0.07, vol: 0.16, delay: dl }); }); tone({ type: 'triangle', f0: 300, f1: 180, dur: 0.24, vol: 0.1, delay: 0.16, glideT: 0.2 }); },
    timeRewind: function () { tone({ type: 'sawtooth', f0: 1200, f1: 110, dur: 0.9, vol: 0.08, glideT: 0.85, lp: 2200 }); for (var i = 0; i < 9; i++) noise({ ftype: 'highpass', f0: 3800, dur: 0.025, vol: 0.12, delay: 0.09 * i + 0.01 * i * i }); tone({ type: 'sine', f0: 523, dur: 0.9, vol: 0.1, delay: 0.95, attack: 0.004 }); },
    timeWarn: function () { for (var i = 0; i < 6; i++) noise({ ftype: 'highpass', f0: i % 2 ? 2600 : 3600, dur: 0.03, vol: 0.13, delay: i }); },
    laneDanger: function () {
      // subtle low double-pulse warning heartbeat (110 Hz soft triangle thump x 2)
      tone({ type: 'triangle', f0: 110, f1: 78, dur: 0.15, vol: 0.16, attack: 0.012, lp: 320 });
      tone({ type: 'sine', f0: 55, f1: 44, dur: 0.16, vol: 0.11, attack: 0.01 });
      tone({ type: 'triangle', f0: 110, f1: 74, dur: 0.19, vol: 0.19, delay: 0.19, attack: 0.012, lp: 340 });
      tone({ type: 'sine', f0: 55, f1: 42, dur: 0.2, vol: 0.12, delay: 0.19, attack: 0.01 });
    },
    synergyOn: function () {
      // warm crystalline fifth-interval resonance (E5 -> B5 -> E6 soft sine/triangle harmonic shimmer)
      var notes = [659, 988, 1319];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        var dl = i * 0.065;
        tone({ type: 'triangle', f0: notes[i], dur: last ? 0.52 : 0.28, vol: 0.085, delay: dl, attack: 0.012, lp: 3400 });
        tone({ type: 'sine', f0: notes[i], dur: last ? 0.58 : 0.32, vol: 0.065, delay: dl, attack: 0.018 });
      }
      tone({ type: 'sine', f0: 1976, dur: 0.44, vol: 0.032, delay: 0.14, attack: 0.015 });
      tone({ type: 'sine', f0: 2637, dur: 0.38, vol: 0.022, delay: 0.18, attack: 0.02, vib: { rate: 6, depth: 10 } });
    },
    seedCopy: function () {
      // crisp two-note bright chime (A5 -> E6, sine + soft harmonic)
      tone({ type: 'sine', f0: 880, dur: 0.16, vol: 0.12, attack: 0.003 });
      tone({ type: 'sine', f0: 1760, dur: 0.13, vol: 0.04, attack: 0.003 });
      tone({ type: 'sine', f0: 1319, dur: 0.26, vol: 0.13, delay: 0.065, attack: 0.003 });
      tone({ type: 'sine', f0: 2637, dur: 0.22, vol: 0.042, delay: 0.068, attack: 0.003 });
    },
    quickRetry: function () {
      // snappy upbeat reset whoosh + bright pluck (C5 -> G5 with brief filtered noise sweep)
      noise({ ftype: 'bandpass', f0: 550, f1: 2400, dur: 0.16, vol: 0.11, q: 1.8, attack: 0.006, glideT: 0.14 });
      tone({ type: 'triangle', f0: 523, dur: 0.14, vol: 0.13, delay: 0.02, attack: 0.003, lp: 3400 });
      tone({ type: 'sine', f0: 1047, dur: 0.1, vol: 0.04, delay: 0.02, attack: 0.003 });
      tone({ type: 'triangle', f0: 784, dur: 0.22, vol: 0.14, delay: 0.085, attack: 0.003, lp: 3800 });
      tone({ type: 'sine', f0: 1568, dur: 0.18, vol: 0.045, delay: 0.088, attack: 0.003 });
    },
    ascendUp: function () {
      // deep resonant ascending minor-to-major power chord (D4 -> A4 -> D5 -> F#5, warm triangle + shimmer sine)
      tone({ type: 'sine', f0: 146.83, dur: 0.62, vol: 0.14, attack: 0.015 });
      tone({ type: 'triangle', f0: 349.23, f1: 369.99, dur: 0.18, glideT: 0.14, vol: 0.045, delay: 0.04, attack: 0.01, lp: 2000 });
      var notes = [293.66, 440, 587.33, 739.99];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        var dl = i * 0.055;
        tone({ type: 'triangle', f0: notes[i], dur: last ? 0.58 : 0.34, vol: last ? 0.13 : 0.105, delay: dl, attack: 0.008, lp: 3200 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: last ? 0.52 : 0.24, vol: last ? 0.045 : 0.03, delay: dl + 0.012, attack: 0.01 });
      }
      tone({ type: 'sine', f0: 1479.98, dur: 0.45, vol: 0.03, delay: 0.18, attack: 0.015, vib: { rate: 6, depth: 8 } });
    },
    targetSwitch: function () {
      // crisp tactical click-chirp (880 -> 1175 Hz, short tight sine/triangle blip)
      tone({ type: 'triangle', f0: 880, f1: 1175, dur: 0.065, glideT: 0.055, vol: 0.11, attack: 0.002, lp: 4200 });
      tone({ type: 'sine', f0: 1175, dur: 0.055, vol: 0.075, delay: 0.032, attack: 0.002 });
    },
    sandboxSpawn: function (d) {
      // playful bouncy pop (360 -> 540 Hz, quick sine pitch-up)
      var pan = panFromX(d && d.x);
      tone({ type: 'sine', f0: 360, f1: 540, dur: 0.085, glideT: 0.07, vol: 0.16, attack: 0.003, pan: pan });
      tone({ type: 'triangle', f0: 540, f1: 720, dur: 0.06, glideT: 0.05, vol: 0.07, delay: 0.03, attack: 0.002, pan: pan });
    },
    comboTick: function (d) {
      // bright ascending chime scaling smoothly with combo count (triangle + octave sine sparkle)
      var pan = panFromX(d && d.x);
      var cnt = Math.min(24, Math.max(0, Number(d && d.count) || 5));
      var base = 523 * Math.pow(1.045, cnt);
      tone({ type: 'triangle', f0: base, dur: 0.15, vol: 0.12, attack: 0.003, lp: 4600, pan: pan });
      tone({ type: 'sine', f0: base * 2, dur: 0.18, vol: 0.055, delay: 0.012, attack: 0.003, pan: pan });
      tone({ type: 'sine', f0: base * 1.5, dur: 0.13, vol: 0.035, delay: 0.025, attack: 0.003, pan: pan });
    },
    feverStart: function () {
      // exhilarating rising major-add9 fanfare (C5 -> E5 -> G5 -> D6 -> G6 with warm chord shimmer)
      var notes = [523, 659, 784, 1175, 1568];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        var dl = i * 0.065;
        tone({ type: 'triangle', f0: notes[i], dur: last ? 0.72 : 0.28, vol: last ? 0.13 : 0.105, delay: dl, attack: 0.005, lp: 4200 });
        tone({ type: 'sine', f0: notes[i] * 2, dur: last ? 0.62 : 0.2, vol: last ? 0.048 : 0.032, delay: dl + 0.01, attack: 0.004 });
      }
      var shimmer = [523, 659, 784, 1175];
      for (var j = 0; j < shimmer.length; j++) {
        tone({ type: 'sine', f0: shimmer[j], dur: 0.78, vol: 0.048, delay: 0.22 + j * 0.015, attack: 0.05, vib: { rate: 6, depth: 8 } });
      }
      tone({ type: 'sine', f0: 262, dur: 0.75, vol: 0.09, delay: 0.2, attack: 0.03 });
    }
  };

  function play(name, data) {
    try {
      if (muted || !ready()) return false;
      var fn = SOUNDS[name];
      if (!fn) return false;
      if (ctx.state !== 'running') return false;
      var now = ctx.currentTime;
      var gap = THROTTLE[name] || 0.03;
      if (lastPlay[name] != null && now - lastPlay[name] < gap) return false;
      if (voices >= MAX_VOICES) return false;
      lastPlay[name] = now;
      if (SFX_FILES[name] && playSample(name)) return true;
      fn(data || {});
      return true;
    } catch (e) {
      return false;
    }
  }

  var EVENTS = ['plant', 'denied', 'shovel', 'select', 'collect', 'dewSpawn', 'shoot', 'hit', 'armorPop', 'enemyDie',
    'bite', 'defenderDie', 'explode', 'leap', 'sweeper', 'flagWarn', 'waveStart', 'finalWave', 'win', 'lose',
    'pause', 'resume', 'start', 'superReady', 'superBloom', 'weatherWarn', 'thunder',
    'bossPhase', 'bossSummon', 'bossSlamWarn', 'bossSlam', 'bossKnockback', 'bossDefeated',
    'blessingOffer', 'blessingPick', 'splash', 'clop',
    'poisonWarn', 'poisonBurn', 'coldSnap', 'freeze', 'thaw', 'moonbeam', 'surpriseWarn', 'surprise', 'dawn', 'laneShift', 'fall',
    'platformWarn', 'platformMove', 'bossSpit', 'bossBreathWarn', 'bossBreath', 'rushRest',
    'prismFork', 'reflect', 'bounce', 'heal', 'vineGrow', 'spike', 'surface', 'leech', 'shardWarn', 'shardLand', 'bossShardWarn', 'bossShards', 'bossRegrow',
    'toolUse', 'toolLand', 'starWarn', 'starLand', 'starCatch', 'starStolen', 'toolCharge', 'wormhole', 'wormShift', 'wormShut', 'blink', 'abductWarn', 'abduct', 'abductEnd', 'holeOpen', 'nova', 'satellite',
    'eclipseWarn', 'eclipse', 'gateWarn', 'gateOpen', 'gateJam', 'hex', 'hexEnd', 'raise', 'lance', 'bossDecree',
    'ventWarn', 'ventBurst', 'ashFall', 'ashBrush', 'cinderBurst', 'cinderDoused', 'mend', 'torchOut', 'puffWarn', 'puff', 'gust', 'coalLand', 'phoenixFall', 'phoenixRise', 'bossFireWarn', 'bossFire',
    'crystalLit', 'crystalDim', 'crystalAwake', 'guardianBurst', 'guardianHurt', 'riftOpen', 'riftGreat', 'riftClose', 'riftSpawn', 'riftStrain', 'warp',
    'cropRipe', 'cropPick', 'cropEaten', 'timeRewind', 'timeWarn'];

  function detach() {
    if (!attachedGame || !handlers) return;
    try {
      for (var k in handlers) {
        if (Object.prototype.hasOwnProperty.call(handlers, k) && attachedGame.off) attachedGame.off(k.replace(/^music:/, ''), handlers[k]);
      }
    } catch (e) { /* ignore */ }
    attachedGame = null;
    handlers = null;
  }

  function attach(game) {
    try {
      if (!game || typeof game.on !== 'function') return;
      if (attachedGame === game) return;
      detach();
      attachedGame = game;
      handlers = {};
      EVENTS.forEach(function (evt) {
        var h = function (data) {
          // Only the flag horn is played for flag waves; a plain wave start gets the soft drum.
          if (evt === 'waveStart' && data && data.boss) { play('bossArrive', data); return; }
          if (evt === 'waveStart' && data && (data.final || data.flag)) return;
          if (evt === 'select' && (!data || data === null)) return;
          play(evt, data);
        };
        handlers[evt] = h;
        game.on(evt, h);
      });
      var synH = function (data) { play('synergyOn', data); };
      handlers.synergyActive = synH;
      game.on('synergyActive', synH);
      var tgtH = function (data) { play('targetSwitch', data); };
      handlers.targetMode = tgtH;
      game.on('targetMode', tgtH);
      var sbH = function (data) { play('sandboxSpawn', data); };
      handlers.sandboxSpawn = sbH;
      game.on('sandboxSpawn', sbH);
      var csH = function (data) { play('comboTick', data); };
      handlers.comboStep = csH;
      game.on('comboStep', csH);
      var fsH = function (data) { play('feverStart', data); };
      handlers.feverStart = fsH;
      game.on('feverStart', fsH);
      // Background loop follows the match: calm in the menu, upbeat in a match, tense once a boss wave starts.
      var musicFor = {
        start: function (d) { var th = d && d.rules && d.rules.theme; setMusicMode(SONGS[th] ? th : 'match'); },
        waveStart: function (d) { if (d && d.boss && music.mode !== 'rush') setMusicMode('boss'); }, // Boss Rush keeps its own loop throughout
        win: function () { setMusicMode('menu'); },
        lose: function () { setMusicMode('menu'); },
        menu: function () { setMusicMode('menu'); },
        ready: function () { setMusicMode('menu'); }
      };
      Object.keys(musicFor).forEach(function (evt) {
        var h2 = function (d) { try { musicFor[evt](d); } catch (e) { /* ignore */ } };
        handlers['music:' + evt] = h2;
        game.on(evt, h2);
      });
    } catch (e) { /* never throw */ }
  }

  BB.Audio = {
    init: init,
    attach: attach,
    detach: detach,
    setMuted: setMuted,
    isMuted: isMuted,
    toggleMuted: toggleMuted,
    setSfxVolume: setSfxVolume,
    setMusicVolume: setMusicVolume,
    getVolumes: function () { return { sfx: sfxVol, music: musicVol }; },
    setMusicMode: setMusicMode,
    getMusicMode: function () { return music.mode; },
    play: play,
    SOUNDS: Object.keys(SOUNDS)
  };
})();
