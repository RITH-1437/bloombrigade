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
  var SPROUTS = ['dewbloom', 'pipPod', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'lumenBulb', 'brambleMat',
    'prismLily', 'healingMoss', 'solarVine', 'mirrorFern', 'crystalThorn',
    'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom',
    'sunLance', 'rustNettle', 'satelliteDaisy', 'novaBud'];
  var COUNTERS = ['monarchKills', 'gardenHarvests', 'endlessWavesBest', 'campaignCleared', 'specialsCleared', 'challengesCleared', 'expeditionsCleared', 'maxTier', 'dailyWins', 'mutatorWins', 'synergyWins', 'maxAscension', 'bestCombo', 'earlyWaveCalls'];
  // Player settings (Settings panel). Volumes are 0..1.
  var SETTINGS_DEFAULTS = { muted: false, musicVol: 0.5, sfxVol: 0.8, shake: true, reducedMotion: false, colorblind: false, autoCollectDew: false };

  function P() { return BB.PROG || {}; }
  function key() { return P().SAVE_KEY || 'bb.save'; }
  function version() { return P().SAVE_VERSION || 1; }
  function plotsCount() { return (P().GARDEN && P().GARDEN.PLOTS) || 3; }
  function presetCount() { return P().LOADOUT_PRESET_COUNT || 3; }
  function sproutIds() {
    var C = BB.CFG;
    return (C && C.CARD_ORDER) ? C.CARD_ORDER.slice() : SPROUTS.slice();
  }
  function extraUpgradeIds() {
    var base = sproutIds(), C = BB.CFG;
    var all = (C && C.DEFENDERS) ? Object.keys(C.DEFENDERS) : ['lilyRaft', 'reedLancer', 'planterPot'];
    return all.filter(function (id) { return base.indexOf(id) < 0; });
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
    var presets = [];
    for (var j = 0; j < presetCount(); j++) presets.push([]);
    return {
      version: version(),
      coins: 0,
      upgrades: up,
      stageProgress: { cleared: {}, best: {} },
      specialClears: {},
      boughtStages: {},                       // priced special stage id -> true once paid for with coins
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
      mutatorClears: {},                      // stageId -> max mutator count cleared
      ascensionClears: {},                    // stageId -> highest Ascension tier cleared (1..5)
      contracts: {},                          // contractId -> { done: bool, claimed: bool }
      forms: {},                              // sprout id -> evolved form it wears (PROG.FORMS); whether it is unlocked is worked out, not saved
      bestDifficulty: {},                     // Challenge stage id -> hardest difficulty cleared: 1 gentle, 2 standard, 3 fierce
      mastery: {},                            // sprout id -> experience (PROG.MASTERY); the level is worked out, not saved
      looks: {},                              // sprout id -> { skin, fx } picked by the player; '' = none on purpose, missing = never chosen
      museum: { popped: {}, bosses: {} },     // popped: Gloomling id -> count; bosses: id -> { met, beaten, best (seconds) }
      loadout: [],                            // sprouts picked for special stages, at most CFG.LOADOUT_MAX; [] = the first ones unlocked
      stageSprouts: {},                       // campaign picker stage id -> sprouts the player chose; missing = the stage's own eight
      loadoutPresets: presets,                // saved loadout presets (PROG.LOADOUT_PRESET_COUNT slots)
      runHistory: []                          // recent completed/ended runs, capped at PROG.RUN_HISTORY_MAX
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
      extraUpgradeIds().forEach(function (id) {
        if (Object.prototype.hasOwnProperty.call(src.upgrades, id)) {
          var v = int(src.upgrades[id], 0, 3, 0);
          if (v > 0) d.upgrades[id] = v;
        }
      });
    }

    var eventStages = (PR.WINTER_EVENT && PR.WINTER_EVENT.STAGES) || []; // kept even while the event is off
    var campaign = PR.CAMPAIGN || [], specials = (PR.SPECIALS || []).concat(eventStages);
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

    if (isObj(src.boughtStages)) {
      Object.keys(src.boughtStages).forEach(function (k) {
        if (src.boughtStages[k] === true && ((specIds[k] && specIds[k].price) || !specials.length)) d.boughtStages[k] = true;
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
      ['shake', 'reducedMotion', 'colorblind', 'autoCollectDew'].forEach(function (k) {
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
    if (isObj(src.ascensionClears)) {
      var maxAsc = (PR.ASCENSION && PR.ASCENSION.maxTier) || 5;
      Object.keys(src.ascensionClears).forEach(function (k) {
        var n = int(src.ascensionClears[k], 0, maxAsc, 0);
        if (n > 0 && (stageIds[k] || !Object.keys(stageIds).length)) {
          d.ascensionClears[k] = n;
        }
      });
    }
    if (isObj(src.contracts)) {
      var contractsList = PR.CONTRACTS || [];
      var ctIds = idsOf(contractsList);
      Object.keys(src.contracts).forEach(function (k) {
        var entry = src.contracts[k];
        if (!isObj(entry)) return;
        if (contractsList.length && !ctIds[k]) return;
        var done = !!entry.done;
        d.contracts[k] = { done: done, claimed: !!(done && entry.claimed) };
      });
    }

    if (isObj(src.forms)) {
      (PR.FORMS || []).forEach(function (f) { if (src.forms[f.sprout] === f.id) d.forms[f.sprout] = f.id; });
    }
    if (isObj(src.bestDifficulty)) {
      specials.forEach(function (st) {
        var n = st.tuning ? int(src.bestDifficulty[st.id], 0, (PR.DIFFICULTIES || []).length, 0) : 0;
        if (n > 0) d.bestDifficulty[st.id] = n;
      });
    }

    var MS = (PR.MASTERY && PR.MASTERY.levels) || [], topXp = MS.length ? MS[MS.length - 1].xp : 0;
    if (isObj(src.mastery)) {
      sproutIds().forEach(function (id) { var n = int(src.mastery[id], 0, topXp, 0); if (n > 0) d.mastery[id] = n; });
    }
    if (isObj(src.looks)) {
      sproutIds().forEach(function (id) {
        var l = src.looks[id], out = {};
        if (!isObj(l)) return;
        ['skin', 'fx'].forEach(function (kind) {
          if (l[kind] === '' || MS.some(function (x) { return x.kind === kind && x.id === l[kind]; })) out[kind] = l[kind];
        });
        if ('skin' in out || 'fx' in out) d.looks[id] = out;
      });
    }
    var foes = (BB.CFG && BB.CFG.ENEMIES) || {};
    if (isObj(src.museum)) {
      Object.keys(foes).forEach(function (id) {
        var n = isObj(src.museum.popped) ? int(src.museum.popped[id], 0, 1e9, 0) : 0, b = isObj(src.museum.bosses) ? src.museum.bosses[id] : null;
        if (n > 0) d.museum.popped[id] = n;
        if (!foes[id].boss || !isObj(b)) return;
        var beaten = int(b.beaten, 0, 1e9, 0), met = Math.max(beaten, int(b.met, 0, 1e9, 0));
        if (met > 0) d.museum.bosses[id] = { met: met, beaten: beaten, best: beaten ? num(b.best, 0, 0) : 0 };
      });
    } else if (d.counters.monarchKills > 0) { // a save from before the Museum: the Monarch was already counted
      d.museum.bosses.monarch = { met: d.counters.monarchKills, beaten: d.counters.monarchKills, best: 0 };
    }

    var most8 = (typeof BB !== 'undefined' && BB.CFG && BB.CFG.LOADOUT_MAX) || 8;
    if (Array.isArray(src.loadout)) {
      d.loadout = d.unlockedSprouts.filter(function (id) { return src.loadout.indexOf(id) >= 0; }).slice(0, most8);
    }
    if (isObj(src.stageSprouts)) {
      campaign.forEach(function (st) {
        var raw = src.stageSprouts[st.id];
        if (!st.picker || !Array.isArray(raw)) return;
        var team = sproutIds().filter(function (id) { return raw.indexOf(id) >= 0 && (have[id] || (st.sprouts || []).indexOf(id) >= 0); }).slice(0, most8);
        if (team.length) d.stageSprouts[st.id] = team;
      });
    }
    var pCount = presetCount();
    d.loadoutPresets = [];
    for (i = 0; i < pCount; i++) {
      var rawSlot = Array.isArray(src.loadoutPresets) && Array.isArray(src.loadoutPresets[i]) ? src.loadoutPresets[i] : [];
      var slotSeen = {};
      var slot = [];
      for (var j = 0; j < rawSlot.length && slot.length < most8; j++) {
        var pid = rawSlot[j];
        if (typeof pid === 'string' && have[pid] && !slotSeen[pid]) {
          slotSeen[pid] = true;
          slot.push(pid);
        }
      }
      d.loadoutPresets.push(slot);
    }

    if (Array.isArray(src.runHistory)) {
      var maxHistory = PR.RUN_HISTORY_MAX || 12;
      var seenHistory = {};
      for (i = 0; i < src.runHistory.length && d.runHistory.length < maxHistory; i++) {
        var x = src.runHistory[i];
        if (!isObj(x)) continue;
        var runId = typeof x.runId === 'string' ? x.runId : '';
        var stageId = typeof x.stageId === 'string' ? x.stageId : '';
        if (!runId || !stageId || seenHistory[runId]) continue;
        seenHistory[runId] = true;
        d.runHistory.push({
          runId: String(x.runId),
          stageId: String(x.stageId),
          stageName: String(x.stageName || x.stageId),
          mode: String(x.mode || 'campaign'),
          won: !!x.won,
          time: num(x.time, 0, 0),
          kills: int(x.kills, 0, null, 0),
          waves: int(x.waves, 0, null, 0),
          stars: int(x.stars, 0, 3, 0),
          seed: int(x.seed, 0, 0xffffffff, 0),
          mutators: Array.isArray(x.mutators) ? x.mutators.filter(function (m) { return typeof m === 'string'; }).slice(0, 8) : [],
          synergies: Array.isArray(x.synergies) ? x.synergies.filter(function (s) { return typeof s === 'string'; }).slice(0, 8) : [],
          date: day(x.date)
        });
      }
    }

    if (isObj(src.stats) && isObj(src.stats.legacyBest)) d.stats.legacyBest = legacyBestOf(src.stats.legacyBest);

    // Lifetime counters can never be below what the progress already proves.
    var clearedCount = campaign.filter(function (st) { return d.stageProgress.cleared[st.id]; }).length;
    d.counters.campaignCleared = Math.max(d.counters.campaignCleared, clearedCount);
    var catOf = {};
    (PR.STAGE_TYPES || []).forEach(function (t) { catOf[t.id] = t.category; });
    var clearedIn = function (cat) { return Object.keys(d.specialClears).filter(function (k) { return specIds[k] && catOf[specIds[k].type] === cat; }).length; };
    var challenges = clearedIn('challenge'), expeditions = clearedIn('expedition');
    var eventClears = eventStages.filter(function (st) { return d.specialClears[st.id]; }).length; // no task counts them
    d.counters.specialsCleared = Math.max(d.counters.specialsCleared, Object.keys(d.specialClears).length - challenges - expeditions - eventClears);
    d.counters.expeditionsCleared = Math.max(d.counters.expeditionsCleared, expeditions);
    d.counters.challengesCleared = Math.max(d.counters.challengesCleared, challenges);
    var maxT = 0;
    Object.keys(d.upgrades).forEach(function (k) { if (d.upgrades[k] > maxT) maxT = d.upgrades[k]; });
    d.counters.maxTier = Math.max(d.counters.maxTier, maxT);
    var eb = d.endlessBest.length ? d.endlessBest[0].waves : 0;
    d.counters.endlessWavesBest = Math.max(d.counters.endlessWavesBest, eb);
    var maxAscCleared = 0;
    Object.keys(d.ascensionClears).forEach(function (k) { if (d.ascensionClears[k] > maxAscCleared) maxAscCleared = d.ascensionClears[k]; });
    d.counters.maxAscension = Math.max(d.counters.maxAscension, maxAscCleared);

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

  function gardenProgressScore(cg) {
    if (!isObj(cg)) return 0;
    var plots = Array.isArray(cg.plots) ? cg.plots : [];
    var score = plots.length * 10000;
    var maxAt = 0;
    for (var i = 0; i < plots.length; i++) {
      var p = plots[i];
      if (isObj(p) && p.plantedAt != null) {
        score += 100 + (p.stage | 0) * 20;
        if (p.plantedAt > maxAt) maxAt = p.plantedAt;
      }
    }
    if (isObj(cg.seeds)) {
      Object.keys(cg.seeds).forEach(function (k) { score += (cg.seeds[k] | 0) * 5; });
    }
    return score + (maxAt > 0 ? Math.min(99, maxAt / 1e12) : 0);
  }

  /** Lasting things coins paid for: bought stages, upgrade tiers and garden pots (seeds are used up, so not counted). */
  function purchaseCount(d) {
    return Object.keys(d.upgrades).reduce(function (n, k) { return n + d.upgrades[k]; },
      Object.keys(d.boughtStages).length + d.coinGarden.plots.length);
  }

  function plantedCount(d, crop) {
    return d.coinGarden.plots.filter(function (p) { return p.plantedAt != null && p.crop === crop; }).length;
  }

  /**
   * True union/max merge of two save objects (local + cloud) so cross-device play never loses progress.
   * Keeps local settings and returns a sanitized save object.
   */
  function merge(localData, cloudData) {
    var a = sanitize(localData);
    var b = sanitize(cloudData);
    var m = defaults();
    var k, i;

    // The side that bought more sets the balance, so a purchase is not refunded (coins earned on the other side can be lost: accepted).
    // Known limit: on equal counts the larger balance wins, so different purchases on each side can still leave one unpaid.
    var pa = purchaseCount(a), pb = purchaseCount(b);
    m.coins = pa > pb ? a.coins : pb > pa ? b.coins : Math.max(a.coins, b.coins);

    sproutIds().forEach(function (id) {
      m.upgrades[id] = Math.max(a.upgrades[id] || 0, b.upgrades[id] || 0);
    });
    extraUpgradeIds().forEach(function (id) {
      var v = Math.max(a.upgrades[id] || 0, b.upgrades[id] || 0);
      if (v > 0) m.upgrades[id] = v;
    });

    // Union of cleared campaign stages
    Object.keys(a.stageProgress.cleared).forEach(function (id) { if (a.stageProgress.cleared[id]) m.stageProgress.cleared[id] = true; });
    Object.keys(b.stageProgress.cleared).forEach(function (id) { if (b.stageProgress.cleared[id]) m.stageProgress.cleared[id] = true; });

    // A stage bought on either device stays bought (its price is settled by the coin rule above)
    [a.boughtStages, b.boughtStages].forEach(function (list) { for (var s in list) m.boughtStages[s] = true; });

    // Min positive clear time per stage
    var bestKeys = {};
    Object.keys(a.stageProgress.best).forEach(function (id) { bestKeys[id] = true; });
    Object.keys(b.stageProgress.best).forEach(function (id) { bestKeys[id] = true; });
    Object.keys(bestKeys).forEach(function (id) {
      var at = a.stageProgress.best[id] ? a.stageProgress.best[id].time : 0;
      var bt = b.stageProgress.best[id] ? b.stageProgress.best[id].time : 0;
      if (at > 0 && bt > 0) m.stageProgress.best[id] = { time: Math.min(at, bt) };
      else if (at > 0) m.stageProgress.best[id] = { time: at };
      else if (bt > 0) m.stageProgress.best[id] = { time: bt };
    });

    // Max per key maps
    function mergeMaxMap(dst, ma, mb) {
      Object.keys(ma).forEach(function (keyName) { dst[keyName] = ma[keyName]; });
      Object.keys(mb).forEach(function (keyName) {
        dst[keyName] = Math.max(dst[keyName] || 0, mb[keyName] || 0);
      });
    }
    mergeMaxMap(m.specialClears, a.specialClears, b.specialClears);
    mergeMaxMap(m.stars, a.stars, b.stars);
    mergeMaxMap(m.mutatorClears, a.mutatorClears, b.mutatorClears);
    mergeMaxMap(m.ascensionClears, a.ascensionClears, b.ascensionClears);
    mergeMaxMap(m.bestDifficulty, a.bestDifficulty, b.bestDifficulty);
    [b.forms, a.forms].forEach(function (f) { for (var s in f) m.forms[s] = f[s]; }); // this device's choice wins
    mergeMaxMap(m.mastery, a.mastery, b.mastery);
    [b.looks, a.looks].forEach(function (l) {
      for (var s in l) { m.looks[s] = m.looks[s] || {}; for (var kind in l[s]) m.looks[s][kind] = l[s][kind]; }
    });
    mergeMaxMap(m.museum.popped, a.museum.popped, b.museum.popped);
    [a.museum.bosses, b.museum.bosses].forEach(function (list) {
      Object.keys(list).forEach(function (id) {
        var x = list[id], y = m.museum.bosses[id];
        m.museum.bosses[id] = !y ? { met: x.met, beaten: x.beaten, best: x.best } :
          { met: Math.max(x.met, y.met), beaten: Math.max(x.beaten, y.beaten), best: x.best && y.best ? Math.min(x.best, y.best) : x.best || y.best };
      });
    });
    m.loadout = (a.loadout.length ? a.loadout : b.loadout).slice();
    [b.stageSprouts, a.stageSprouts].forEach(function (t) { for (var s in t) m.stageSprouts[s] = t[s].slice(); }); // this device's team wins
    var pCount = presetCount();
    m.loadoutPresets = [];
    for (i = 0; i < pCount; i++) {
      var localSlot = a.loadoutPresets[i] || [];
      var cloudSlot = b.loadoutPresets[i] || [];
      m.loadoutPresets.push((localSlot.length ? localSlot : cloudSlot).slice());
    }

    // Union of unlocked sprouts ordered by CFG.CARD_ORDER
    var haveSprout = {};
    a.unlockedSprouts.forEach(function (id) { haveSprout[id] = true; });
    b.unlockedSprouts.forEach(function (id) { haveSprout[id] = true; });
    m.unlockedSprouts = sproutIds().filter(function (id) { return haveSprout[id]; });

    // Tasks: newer daily tasks (or merged on same day), union of claimed milestones
    if (a.tasks.day > b.tasks.day) {
      m.tasks.day = a.tasks.day;
      m.tasks.daily = a.tasks.daily.map(function (x) { return { id: x.id, progress: x.progress, claimed: x.claimed }; });
    } else if (b.tasks.day > a.tasks.day) {
      m.tasks.day = b.tasks.day;
      m.tasks.daily = b.tasks.daily.map(function (x) { return { id: x.id, progress: x.progress, claimed: x.claimed }; });
    } else {
      m.tasks.day = a.tasks.day;
      var dailyById = {};
      var dailyOrder = [];
      a.tasks.daily.concat(b.tasks.daily).forEach(function (x) {
        if (!dailyById[x.id]) {
          dailyById[x.id] = { id: x.id, progress: x.progress, claimed: !!x.claimed };
          dailyOrder.push(x.id);
        } else {
          dailyById[x.id].progress = Math.max(dailyById[x.id].progress, x.progress);
          dailyById[x.id].claimed = dailyById[x.id].claimed || !!x.claimed;
        }
      });
      m.tasks.daily = dailyOrder.map(function (id) { return dailyById[id]; });
    }
    Object.keys(a.tasks.milestones).forEach(function (id) {
      m.tasks.milestones[id] = { claimed: !!(a.tasks.milestones[id] && a.tasks.milestones[id].claimed) };
    });
    Object.keys(b.tasks.milestones).forEach(function (id) {
      var prev = m.tasks.milestones[id] && m.tasks.milestones[id].claimed;
      m.tasks.milestones[id] = { claimed: !!(prev || (b.tasks.milestones[id] && b.tasks.milestones[id].claimed)) };
    });

    // Counters: max per key
    COUNTERS.forEach(function (cn) {
      m.counters[cn] = Math.max(a.counters[cn] || 0, b.counters[cn] || 0);
    });

    // Coin Garden: the whole garden (all plots) comes from the side with the higher progress score.
    // Known limitation: when both devices progressed, plants on the losing device are not kept. Mixing plots per side
    // would let a stale ready plot return after it was harvested and sold. This rule does not close every case:
    // a harvest lowers the score, so a stale garden that scores higher still wins with the plot planted.
    var cgWinner = gardenProgressScore(b.coinGarden) > gardenProgressScore(a.coinGarden) ? b.coinGarden : a.coinGarden;
    m.coinGarden.plots = cgWinner.plots.map(function (p) {
      return { plantedAt: p.plantedAt, crop: p.crop, stage: p.stage };
    });

    // Seeds: take the side with more (held + planted), then subtract what the merged garden has planted, so a planted seed
    // is not handed back by the other side's older bag. Seeds already harvested can't be told apart.
    ((P().GARDEN && P().GARDEN.CROPS) || []).forEach(function (c) {
      if (c.free) return;
      var worth = Math.max((a.coinGarden.seeds[c.id] || 0) + plantedCount(a, c.id), (b.coinGarden.seeds[c.id] || 0) + plantedCount(b, c.id));
      var left = Math.min(999, worth - plantedCount(m, c.id));
      if (left > 0) m.coinGarden.seeds[c.id] = left;
    });

    // Endless best: merged deduplicated top-5 sorted by waves desc, time desc
    var seenRuns = {};
    var combined = [];
    a.endlessBest.concat(b.endlessBest).forEach(function (r) {
      var sig = r.waves + '|' + Math.round(r.time * 10) + '|' + (r.date || '');
      if (seenRuns[sig]) return;
      seenRuns[sig] = true;
      combined.push({ time: r.time, waves: r.waves, date: r.date });
    });
    var keep = (P().ENDLESS && P().ENDLESS.bestKeep) || 5;
    m.endlessBest = sortBest(combined).slice(0, keep);

    // Refunds & replays: newer day, or max used/paid on same day
    if (a.refunds.day > b.refunds.day) m.refunds = { day: a.refunds.day, used: a.refunds.used };
    else if (b.refunds.day > a.refunds.day) m.refunds = { day: b.refunds.day, used: b.refunds.used };
    else m.refunds = { day: a.refunds.day, used: Math.max(a.refunds.used, b.refunds.used) };

    if (a.replays.day > b.replays.day) m.replays = { day: a.replays.day, paid: a.replays.paid };
    else if (b.replays.day > a.replays.day) m.replays = { day: b.replays.day, paid: b.replays.paid };
    else m.replays = { day: a.replays.day, paid: Math.max(a.replays.paid, b.replays.paid) };

    // Rewarded runs: union deduplicated
    var runSeen = {};
    var runs = [];
    a.rewardedRuns.concat(b.rewardedRuns).forEach(function (r) {
      if (!runSeen[r]) { runSeen[r] = true; runs.push(r); }
    });
    m.rewardedRuns = runs.slice(-MAX_RUNS);

    // Run history: combine local and cloud, deduplicate by runId (preferring local order), cap at RUN_HISTORY_MAX
    var histSeen = {};
    var histMax = P().RUN_HISTORY_MAX || 12;
    m.runHistory = [];
    a.runHistory.concat(b.runHistory).forEach(function (entry) {
      if (m.runHistory.length >= histMax || histSeen[entry.runId]) return;
      histSeen[entry.runId] = true;
      m.runHistory.push(entry);
    });

    // Keep local settings
    m.settings = {};
    for (k in a.settings) m.settings[k] = a.settings[k];

    // Legacy best
    if (a.stats.legacyBest && b.stats.legacyBest) {
      m.stats.legacyBest = b.stats.legacyBest.time > a.stats.legacyBest.time ? b.stats.legacyBest : a.stats.legacyBest;
    } else {
      m.stats.legacyBest = a.stats.legacyBest || b.stats.legacyBest || null;
    }

    // Achievements: union (keep earliest unlock date)
    Object.keys(a.achievements).forEach(function (id) { m.achievements[id] = a.achievements[id]; });
    Object.keys(b.achievements).forEach(function (id) {
      if (!m.achievements[id] || (b.achievements[id] && b.achievements[id] < m.achievements[id])) {
        m.achievements[id] = b.achievements[id];
      }
    });

    // Daily challenge: newer day, or merge on same day (won OR, min positive bestTime)
    if (a.daily.day > b.daily.day) {
      m.daily = { day: a.daily.day, won: a.daily.won, bestTime: a.daily.bestTime };
    } else if (b.daily.day > a.daily.day) {
      m.daily = { day: b.daily.day, won: b.daily.won, bestTime: b.daily.bestTime };
    } else {
      var btA = a.daily.bestTime || 0, btB = b.daily.bestTime || 0;
      var bestDailyTime = (btA > 0 && btB > 0) ? Math.min(btA, btB) : (btA || btB);
      m.daily = { day: a.daily.day, won: !!(a.daily.won || b.daily.won), bestTime: bestDailyTime };
    }

    // Contracts: union-merge by id
    var contractKeys = {};
    Object.keys(a.contracts).forEach(function (id) { contractKeys[id] = true; });
    Object.keys(b.contracts).forEach(function (id) { contractKeys[id] = true; });
    Object.keys(contractKeys).forEach(function (id) {
      var ca = a.contracts[id] || {};
      var cb = b.contracts[id] || {};
      var done = !!(ca.done || cb.done);
      m.contracts[id] = { done: done, claimed: !!(done && (ca.claimed || cb.claimed)) };
    });

    return sanitize(m);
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
    merge: merge,
    SETTINGS_DEFAULTS: SETTINGS_DEFAULTS,
    BACKUP_KEY: BAK_KEY,

    setStorage: function (s) { injected = s || null; },
    _memory: memory
  };

  BB.Save = Save;
})();
