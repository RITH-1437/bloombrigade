/* Bloom Brigade — BB.Save: versioned local save (meta layer only). (Lane A)
 *
 * DOM-free. Loads in Node with `global.window = global`; when localStorage is missing (or throws) the data lives in memory.
 * Only BB.Meta changes the data (coins, upgrades, tasks, garden ...). game.js and the entities never touch it.
 *
 *   BB.Save.load()   -> data   read + validate + fill defaults. Parse error / bad shape: raw string backed up to 'bb.save.bak'.
 *   BB.Save.data              the live object (null before load)
 *   BB.Save.write()  -> bool  serialize to storage (never throws)
 *   BB.Save.reset()  -> data  fresh defaults + write (QA/dev)
 *   BB.Save.defaults()        a fresh default object
 *   BB.Save.sanitize(obj)     validated copy of any object (used by load)
 *   BB.Save.setStorage(s)     inject a {getItem,setItem,removeItem} store (tests); null = back to localStorage/memory
 *
 * Addition to docs/META.md: the schema has one extra field `stats: { legacyBest: {time,kills,planted,date} | null }`
 * that receives the legacy 'bb.best' value on first creation.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var BAK_KEY = 'bb.save.bak';
  var LEGACY_BEST = 'bb.best';
  var LEGACY_MUTED = 'bb.muted';
  var MAX_RUNS = 50;
  var MAX_COINS = 1e9;
  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  var SPROUTS = ['dewbloom', 'pipPod', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'lumenBulb', 'brambleMat'];
  var COUNTERS = ['monarchKills', 'gardenHarvests', 'endlessWavesBest', 'campaignCleared', 'specialsCleared', 'maxTier', 'dailyWins', 'mutatorWins'];
  // Player settings (Settings panel). Volumes are 0..1.
  var SETTINGS_DEFAULTS = { muted: false, musicVol: 0.5, sfxVol: 0.8, shake: true, reducedMotion: false, colorblind: false };

  function P() { return BB.PROG || {}; }
  function key() { return P().SAVE_KEY || 'bb.save'; }
  function version() { return P().SAVE_VERSION || 1; }
  function plotsCount() { return (P().GARDEN && P().GARDEN.PLOTS) || 3; }
  function sproutIds() {
    var C = BB.CFG;
    return (C && C.CARD_ORDER) ? C.CARD_ORDER.slice() : SPROUTS.slice();
  }
  function startSprouts() { return ['dewbloom', 'pipPod']; }

  /* ------------------------------------------------------------------ storage */

  var memory = {
    _d: {},
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem: function (k, v) { this._d[k] = String(v); },
    removeItem: function (k) { delete this._d[k]; }
  };
  var injected = null;

  function store() {
    if (injected) return injected;
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) { /* blocked storage (privacy mode) */ }
    return memory;
  }
  function getRaw(k) { try { return store().getItem(k); } catch (e) { return null; } }
  function setRaw(k, v) { try { store().setItem(k, v); return true; } catch (e) { return false; } }

  /* ------------------------------------------------------------------ validation helpers */

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function int(v, lo, hi, dflt) {
    if (typeof v !== 'number' || !isFinite(v)) return dflt;
    v = Math.floor(v);
    if (v < lo) return lo;
    if (hi != null && v > hi) return hi;
    return v;
  }
  function num(v, lo, dflt) { return (typeof v === 'number' && isFinite(v) && v >= lo) ? v : dflt; }
  function day(v) { return (typeof v === 'string' && DAY_RE.test(v)) ? v : ''; }
  function idsOf(list) { var o = {}; (list || []).forEach(function (x) { if (x && x.id) o[x.id] = x; }); return o; }

  function defaults() {
    var up = {};
    sproutIds().forEach(function (id) { up[id] = 0; });
    var counters = {};
    COUNTERS.forEach(function (k) { counters[k] = 0; });
    var plots = [];
    for (var i = 0; i < plotsCount(); i++) plots.push({ plantedAt: null, crop: null, stage: 0 });
    return {
      version: version(),
      coins: 0,
      upgrades: up,
      stageProgress: { cleared: {}, best: {} },
      specialClears: {},
      unlockedSprouts: startSprouts(),
      tasks: { day: '', daily: [], milestones: {} },
      counters: counters,
      coinGarden: { plots: plots, seeds: {} }, // seeds: packets waiting to be planted, by crop id
      endlessBest: [],
      refunds: { day: '', used: 0 },
      rewardedRuns: [],
      settings: settingsDefaults(),
      stats: { legacyBest: null },
      stars: {},                              // stageId -> best stars 1..3 (campaign + special)
      replays: { day: '', paid: 0 },          // paid replay clears today (REWARDS.replayDailyCap)
      achievements: {},                       // id -> 'YYYY-MM-DD' unlocked
      daily: { day: '', won: false, bestTime: 0 }, // today's Daily Challenge
      mutatorClears: {}                       // stageId -> max mutator count cleared
    };
  }

  function settingsDefaults() {
    var o = {};
    for (var k in SETTINGS_DEFAULTS) o[k] = SETTINGS_DEFAULTS[k];
    return o;
  }

  function sortBest(list) {
    return list.sort(function (a, b) { return (b.waves - a.waves) || (b.time - a.time); });
  }

  function sanitize(src) {
    var d = defaults();
    if (!isObj(src)) return d;
    var PR = P(), i;

    d.coins = int(src.coins, 0, MAX_COINS, 0);

    if (isObj(src.upgrades)) {
      sproutIds().forEach(function (id) { d.upgrades[id] = int(src.upgrades[id], 0, 3, 0); });
    }

    var campaign = PR.CAMPAIGN || [], specials = PR.SPECIALS || [];
    var campIds = idsOf(campaign), specIds = idsOf(specials);
    var sp = isObj(src.stageProgress) ? src.stageProgress : {};
    if (isObj(sp.cleared)) {
      Object.keys(sp.cleared).forEach(function (k) {
        if (sp.cleared[k] === true && (campIds[k] || !campaign.length)) d.stageProgress.cleared[k] = true;
      });
    }
    if (isObj(sp.best)) {
      Object.keys(sp.best).forEach(function (k) {
        var b = sp.best[k];
        if (isObj(b) && typeof b.time === 'number' && isFinite(b.time) && b.time > 0) d.stageProgress.best[k] = { time: b.time };
      });
    }

    if (isObj(src.specialClears)) {
      Object.keys(src.specialClears).forEach(function (k) {
        var n = int(src.specialClears[k], 0, null, 0);
        if (n > 0 && (specIds[k] || !specials.length)) d.specialClears[k] = n;
      });
    }

    // Unlocked sprouts: valid ids, always the two starters, plus every sprout granted by a cleared campaign stage (repair).
    var valid = {};
    sproutIds().forEach(function (id) { valid[id] = true; });
    var have = {};
    startSprouts().forEach(function (id) { have[id] = true; });
    if (Array.isArray(src.unlockedSprouts)) {
      src.unlockedSprouts.forEach(function (id) { if (valid[id]) have[id] = true; });
    }
    campaign.forEach(function (st) { if (d.stageProgress.cleared[st.id] && st.unlocks && valid[st.unlocks]) have[st.unlocks] = true; });
    d.unlockedSprouts = sproutIds().filter(function (id) { return have[id]; });

    var t = isObj(src.tasks) ? src.tasks : {};
    d.tasks.day = day(t.day);
    var pool = idsOf(PR.DAILY_POOL), seen = {};
    if (Array.isArray(t.daily)) {
      t.daily.forEach(function (x) {
        if (!isObj(x) || !pool[x.id] || seen[x.id]) return;
        seen[x.id] = true;
        d.tasks.daily.push({ id: x.id, progress: num(x.progress, 0, 0), claimed: x.claimed === true });
      });
    }
    if (isObj(t.milestones)) {
      var ms = idsOf(PR.MILESTONES);
      Object.keys(t.milestones).forEach(function (k) {
        var m = t.milestones[k];
        if (ms[k] && isObj(m)) d.tasks.milestones[k] = { claimed: m.claimed === true };
      });
    }

    if (isObj(src.counters)) {
      COUNTERS.forEach(function (k) { d.counters[k] = int(src.counters[k], 0, null, 0); });
    }

    var cg = isObj(src.coinGarden) ? src.coinGarden : {};
    ((P().GARDEN && P().GARDEN.CROPS) || []).forEach(function (c) {
      var have = !c.free && isObj(cg.seeds) ? int(cg.seeds[c.id], 0, 999, 0) : 0;
      if (have > 0) d.coinGarden.seeds[c.id] = have;
    });
    if (Array.isArray(cg.plots)) {
      // pots bought with coins: keep them, up to the most that can be bought
      var most = plotsCount() + ((P().GARDEN && P().GARDEN.PLOT_COSTS) || []).length;
      while (d.coinGarden.plots.length < Math.min(cg.plots.length, most)) d.coinGarden.plots.push({ plantedAt: null, crop: null, stage: 0 });
      for (i = 0; i < d.coinGarden.plots.length; i++) {
        var pl = cg.plots[i];
        if (isObj(pl) && typeof pl.plantedAt === 'number' && isFinite(pl.plantedAt) && pl.plantedAt >= 0) {
          var crops = (P().GARDEN && P().GARDEN.CROPS) || [], last = ((P().GARDEN && P().GARDEN.STAGES) || 1) - 1;
          var known = crops.some(function (c) { return c.id === pl.crop; });
          var dst = d.coinGarden.plots[i];
          dst.plantedAt = pl.plantedAt;
          // Plots saved before crops existed (or with an unknown crop) become the free crop in its last stage: no extra watering.
          dst.crop = known ? pl.crop : (crops[0] ? crops[0].id : null);
          dst.stage = known ? int(pl.stage, 0, last, 0) : last;
        }
      }
    }

    if (Array.isArray(src.endlessBest)) {
      src.endlessBest.forEach(function (r) {
        if (!isObj(r)) return;
        var time = num(r.time, 0, null), waves = int(r.waves, 0, null, null);
        if (time == null || waves == null) return;
        d.endlessBest.push({ time: time, waves: waves, date: typeof r.date === 'string' ? r.date.slice(0, 10) : '' });
      });
      var keep = (PR.ENDLESS && PR.ENDLESS.bestKeep) || 5;
      d.endlessBest = sortBest(d.endlessBest).slice(0, keep);
    }

    if (isObj(src.refunds)) {
      d.refunds.day = day(src.refunds.day);
      d.refunds.used = d.refunds.day ? int(src.refunds.used, 0, null, 0) : 0;
    }

    if (Array.isArray(src.rewardedRuns)) {
      d.rewardedRuns = src.rewardedRuns.filter(function (r) { return typeof r === 'string' && r.length > 0 && r.length < 80; })
        .slice(-MAX_RUNS);
    }

    if (isObj(src.settings)) {
      var se = src.settings;
      d.settings.muted = se.muted === true;
      ['musicVol', 'sfxVol'].forEach(function (k) {
        if (typeof se[k] === 'number' && isFinite(se[k])) d.settings[k] = Math.max(0, Math.min(1, se[k]));
      });
      ['shake', 'reducedMotion', 'colorblind'].forEach(function (k) {
        if (typeof se[k] === 'boolean') d.settings[k] = se[k];
      });
    }

    var stageIds = {};
    campaign.concat(specials).forEach(function (st) { stageIds[st.id] = true; });
    if (isObj(src.stars)) {
      Object.keys(src.stars).forEach(function (k) {
        var n = int(src.stars[k], 0, 3, 0);
        if (n > 0 && stageIds[k]) d.stars[k] = n;
      });
    }
    if (isObj(src.replays)) {
      d.replays.day = day(src.replays.day);
      d.replays.paid = d.replays.day ? int(src.replays.paid, 0, null, 0) : 0;
    }
    if (isObj(src.achievements)) {
      var ach = idsOf(PR.ACHIEVEMENTS);
      Object.keys(src.achievements).forEach(function (k) {
        if (ach[k]) d.achievements[k] = day(src.achievements[k]) || '1970-01-01';
      });
    }
    if (isObj(src.daily)) {
      d.daily.day = day(src.daily.day);
      if (d.daily.day) {
        d.daily.won = src.daily.won === true;
        d.daily.bestTime = num(src.daily.bestTime, 0, 0);
      }
    }
    if (isObj(src.mutatorClears)) {
      var endlessStageId = (PR.ENDLESS && PR.ENDLESS.id) || 'endless';
      Object.keys(src.mutatorClears).forEach(function (k) {
        var n = int(src.mutatorClears[k], 0, null, 0);
        if (n > 0 && (stageIds[k] || k === endlessStageId || !Object.keys(stageIds).length)) {
          d.mutatorClears[k] = n;
        }
      });
    }

    if (isObj(src.stats) && isObj(src.stats.legacyBest)) d.stats.legacyBest = legacyBestOf(src.stats.legacyBest);

    // Lifetime counters can never be below what the progress already proves.
    var clearedCount = campaign.filter(function (st) { return d.stageProgress.cleared[st.id]; }).length;
    d.counters.campaignCleared = Math.max(d.counters.campaignCleared, clearedCount);
    d.counters.specialsCleared = Math.max(d.counters.specialsCleared, Object.keys(d.specialClears).length);
    var maxT = 0;
    Object.keys(d.upgrades).forEach(function (k) { if (d.upgrades[k] > maxT) maxT = d.upgrades[k]; });
    d.counters.maxTier = Math.max(d.counters.maxTier, maxT);
    var eb = d.endlessBest.length ? d.endlessBest[0].waves : 0;
    d.counters.endlessWavesBest = Math.max(d.counters.endlessWavesBest, eb);

    d.version = version();
    return d;
  }

  function legacyBestOf(b) {
    if (!isObj(b) || typeof b.time !== 'number' || !isFinite(b.time) || b.time <= 0) return null;
    return {
      time: b.time,
      kills: int(b.kills, 0, null, 0),
      planted: int(b.planted, 0, null, 0),
      date: typeof b.date === 'string' ? b.date.slice(0, 10) : ''
    };
  }

  function migrateLegacy(d) {
    var rawBest = getRaw(LEGACY_BEST);
    if (rawBest) {
      try { d.stats.legacyBest = legacyBestOf(JSON.parse(rawBest)); } catch (e) { /* ignore a broken legacy value */ }
    }
    var m = getRaw(LEGACY_MUTED);
    if (m === '1') d.settings.muted = true;
  }

  /* ------------------------------------------------------------------ API */

  var Save = {
    data: null,
    lastLoad: null,     // { fresh, recovered, backup } describes the last load() (diagnostics / QA)

    load: function () {
      var raw = getRaw(key());
      var info = { fresh: false, recovered: false, backup: false };
      var d;
      if (raw == null || raw === '') {
        d = defaults();
        migrateLegacy(d);
        info.fresh = true;
      } else {
        var parsed;
        var ok = true;
        try { parsed = JSON.parse(raw); } catch (e) { ok = false; }
        if (!ok || !isObj(parsed) || (parsed.version != null && typeof parsed.version !== 'number')) {
          setRaw(BAK_KEY, raw);
          info.backup = true;
          info.recovered = true;
          d = defaults();
        } else {
          if (typeof parsed.version === 'number' && parsed.version > version()) {
            // A save from a newer build: keep a copy, then read what this build understands.
            setRaw(BAK_KEY, raw);
            info.backup = true;
          }
          d = sanitize(parsed);
        }
      }
      Save.data = d;
      Save.lastLoad = info;
      Save.write();
      return d;
    },

    write: function () {
      if (!Save.data) return false;
      var s;
      try { s = JSON.stringify(Save.data); } catch (e) { return false; }
      return setRaw(key(), s);
    },

    reset: function () {
      Save.data = defaults();
      Save.write();
      return Save.data;
    },

    /** Replace the live data with a validated copy of `obj` (save import) and write it. */
    replace: function (obj) {
      Save.data = sanitize(obj);
      Save.write();
      return Save.data;
    },

    /**
     * Cross-tab sync: when another tab writes the save, reload it here and call onChange().
     * Without this, two open tabs overwrite each other's coins and claims. Returns an unwatch function.
     */
    watch: function (onChange) {
      if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return function () {};
      var h = function (ev) {
        if (!ev || ev.key !== key() || ev.newValue == null) return;
        var parsed;
        try { parsed = JSON.parse(ev.newValue); } catch (e) { return; }
        if (!isObj(parsed)) return;
        Save.data = sanitize(parsed);
        if (typeof onChange === 'function') { try { onChange(); } catch (e) { /* listener errors stay local */ } }
      };
      window.addEventListener('storage', h);
      return function () { window.removeEventListener('storage', h); };
    },

    defaults: defaults,
    sanitize: sanitize,
    SETTINGS_DEFAULTS: SETTINGS_DEFAULTS,
    BACKUP_KEY: BAK_KEY,

    setStorage: function (s) { injected = s || null; },
    _memory: memory
  };

  BB.Save = Save;
})();
