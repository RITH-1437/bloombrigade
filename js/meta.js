/* Bloom Brigade — BB.Meta: every coin rule (rewards, upgrades, tasks, Coin Garden, Endless bests). DOM-free. (Lane A)
 *
 * Coins live in BB.Save.data and change ONLY here. The match never touches coins; the only bridge is the 'matchEnd'
 * report, applied once per report.runId (docs/META.md).
 *
 * Additions to docs/META.md:
 *   BB.Meta.applyReport(report) -> lastResult | null   (what attach() runs on 'matchEnd'; null when ignored/duplicate)
 *   BB.Meta.off('change', fn)
 *   BB.Meta.setClock(fn | null)  inject a () => ms clock (tests); every "now" defaults to it
 *   BB.Meta.today() -> 'YYYY-MM-DD' (local)
 *   BB.Meta.stage(id) -> one stageList() entry
 *   upgradeInfo() also returns: canBuy (bool), reason ('locked'|'max'|'coins'|''), currentLabel, costs [150,400,900]
 *   stageList() entries also carry: number (campaign 1..N), clears (special), best (endless top run | null)
 *   tasks() entries also carry: stat
 *   refundAll() reasons: 'limit' (free refund used today) | 'none' (nothing to refund; the daily refund is not consumed)
 *   claimTask() reasons: 'unknown' | 'claimed' | 'notDone'
 *   plantGarden() reasons: 'bounds' | 'busy';  harvestGarden() reasons: 'bounds' | 'empty' | 'growing'
 *   lastResult.newSprout is the sprout id (string) or null.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var MAX_RUNS = 50;
  var listeners = { change: [] };
  var clock = null;
  var attached = [];
  var muting = false;

  function P() { return BB.PROG || {}; }
  function CFG() { return BB.CFG || {}; }
  function S() { if (!BB.Save.data) BB.Save.load(); return BB.Save.data; }
  function nowMs(n) { return typeof n === 'number' && isFinite(n) ? n : (clock ? clock() : Date.now()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(ms) {
    var d = new Date(nowMs(ms));
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function makeRng(seed) {
    if (BB.util && BB.util.makeRng) return BB.util.makeRng(seed);
    var s = (seed >>> 0) || 0x9e3779b9;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  function emitChange(what) {
    var l = listeners.change.slice();
    for (var i = 0; i < l.length; i++) {
      try { l[i]({ what: what }); } catch (err) { if (typeof console !== 'undefined') console.error('[BB.Meta] change listener:', err); }
    }
  }
  function commit(what) { BB.Save.write(); emitChange(what); }

  function addCoins(n) {
    var d = S();
    n = Math.max(0, Math.floor(n || 0));
    d.coins = Math.min(1e9, d.coins + n);
    return n;
  }

  function campaign() { return P().CAMPAIGN || []; }
  function specials() { return P().SPECIALS || []; }
  function endlessId() { return (P().ENDLESS && P().ENDLESS.id) || 'endless'; }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function defName(id) { var d = CFG().DEFENDERS && CFG().DEFENDERS[id]; return d ? d.name : id; }
  function enemyName(id) { var e = CFG().ENEMIES && CFG().ENEMIES[id]; return e ? e.name : id; }

  /* ------------------------------------------------------------------ counters */

  function refreshCounters() {
    var d = S(), c = d.counters;
    c.campaignCleared = Math.max(c.campaignCleared, campaign().filter(function (s) { return d.stageProgress.cleared[s.id]; }).length);
    c.specialsCleared = Math.max(c.specialsCleared, specials().filter(function (s) { return (d.specialClears[s.id] | 0) > 0; }).length);
    var mt = 0;
    for (var k in d.upgrades) if (d.upgrades[k] > mt) mt = d.upgrades[k];
    c.maxTier = Math.max(c.maxTier, mt);
  }

  /* ------------------------------------------------------------------ stages */

  function isStageUnlocked(id) {
    var d = S();
    var camp = campaign();
    for (var i = 0; i < camp.length; i++) {
      if (camp[i].id === id) return i === 0 || !!d.stageProgress.cleared[camp[i - 1].id];
    }
    var sp = find(specials(), id);
    if (sp) return !sp.requires || !!d.stageProgress.cleared[sp.requires];
    return id === endlessId();
  }

  function unlockedSet() {
    var out = {};
    campaign().concat(specials()).forEach(function (s) { if (isStageUnlocked(s.id)) out[s.id] = true; });
    return out;
  }

  function nextStageId() {
    var d = S(), camp = campaign();
    for (var i = 0; i < camp.length; i++) if (!d.stageProgress.cleared[camp[i].id]) return camp[i].id;
    return camp.length ? camp[camp.length - 1].id : null;
  }

  function orderedUnlocked() {
    var d = S(), have = {};
    d.unlockedSprouts.forEach(function (id) { have[id] = true; });
    return (CFG().CARD_ORDER || d.unlockedSprouts).filter(function (id) { return have[id]; });
  }

  function campaignEntry(st, i) {
    var d = S(), camp = campaign();
    var prev = i > 0 ? camp[i - 1] : null;
    var prevEnemies = {};
    (prev && prev.enemies || []).forEach(function (t) { prevEnemies[t] = true; });
    var newEnemies = (st.enemies || []).filter(function (t) { return !prevEnemies[t]; });
    var desc = st.desc;
    if (!desc) {
      var parts = [];
      if (newEnemies.length) parts.push('New foe' + (newEnemies.length > 1 ? 's' : '') + ': ' + newEnemies.map(enemyName).join(', ') + '.');
      if (st.boss) parts.push('Final battle against the ' + enemyName(st.boss) + '.');
      if (st.unlocks) parts.push('Clear it to unlock ' + defName(st.unlocks) + '.');
      desc = parts.join(' ');
    }
    return {
      id: st.id, name: st.name, kind: 'campaign', number: i + 1, level: st.level,
      unlocked: isStageUnlocked(st.id), cleared: !!d.stageProgress.cleared[st.id],
      badge: st.boss ? 'Boss' : (st.badge || ''), desc: desc,
      sprouts: (st.sprouts || []).slice(), newEnemies: newEnemies, boss: st.boss || null,
      requiresName: prev ? prev.name : null, requiresNumber: prev ? i : null,
      unlocks: st.unlocks || null, best: d.stageProgress.best[st.id] || null
    };
  }

  function specialEntry(st) {
    var d = S(), req = find(campaign(), st.requires);
    var reqIdx = req ? campaign().indexOf(req) + 1 : null;
    var seen = {}, roster = [];
    (st.waves || []).forEach(function (w) { (w.enemies || []).forEach(function (t) { if (!seen[t]) { seen[t] = true; roster.push(t); } }); });
    return {
      id: st.id, name: st.name, kind: 'special', number: null, level: st.level,
      unlocked: isStageUnlocked(st.id), cleared: (d.specialClears[st.id] | 0) > 0, clears: d.specialClears[st.id] | 0,
      badge: st.badge || '', desc: st.desc || '',
      sprouts: orderedUnlocked(), newEnemies: roster, boss: st.boss || null,
      requiresName: req ? req.name : null, requiresNumber: reqIdx, unlocks: null,
      best: d.stageProgress.best[st.id] || null
    };
  }

  function endlessEntry() {
    var d = S(), E = P().ENDLESS || {};
    return {
      id: endlessId(), name: E.name || 'Endless Survival', kind: 'endless', number: null, level: 1,
      unlocked: true, cleared: false, badge: 'Survival',
      desc: 'Waves never stop and keep getting tougher. How long can your garden hold?',
      sprouts: orderedUnlocked(), newEnemies: (E.pool || []).map(function (p) { return p.id; }), boss: 'eliteMonarch',
      requiresName: null, requiresNumber: null, unlocks: null, best: d.endlessBest[0] || null
    };
  }

  function stageList() {
    var out = campaign().map(campaignEntry);
    specials().forEach(function (s) { out.push(specialEntry(s)); });
    out.push(endlessEntry());
    return out;
  }

  function stageName(id) {
    var s = find(campaign(), id) || find(specials(), id);
    if (s) return s.name;
    if (id === endlessId()) return (P().ENDLESS && P().ENDLESS.name) || 'Endless Survival';
    return 'Classic Lawn';
  }

  /* ------------------------------------------------------------------ upgrades */

  function costs() { return (P().UPGRADE_COSTS || [150, 400, 900]).slice(0, 3); }

  function upgradeInfo(defId) {
    var d = S(), U = (P().UPGRADES || {})[defId];
    if (!U || !CFG().DEFENDERS || !CFG().DEFENDERS[defId]) return null;
    var tier = d.upgrades[defId] | 0, c = costs();
    var locked = d.unlockedSprouts.indexOf(defId) < 0;
    var unlockStage = null;
    campaign().forEach(function (s) { if (!unlockStage && s.unlocks === defId) unlockStage = s; });
    var nextCost = tier < 3 ? c[tier] : null;
    var reason = locked ? 'locked' : (tier >= 3 ? 'max' : (d.coins < nextCost ? 'coins' : ''));
    var labels = (U.labels || []).slice();
    return {
      id: defId, name: defName(defId), tier: tier, maxTier: 3, nextCost: nextCost, costs: c,
      locked: locked, unlockStageName: unlockStage ? unlockStage.name : null,
      labels: labels, currentLabel: tier > 0 ? (labels[tier - 1] || null) : null, nextLabel: tier < 3 ? (labels[tier] || null) : null,
      canBuy: reason === '', reason: reason
    };
  }

  function buyUpgrade(defId) {
    var d = S(), info = upgradeInfo(defId);
    if (!info) return { ok: false, reason: 'unknown' };
    if (info.locked) return { ok: false, reason: 'locked' };
    if (info.tier >= 3) return { ok: false, reason: 'max' };
    var cost = info.nextCost;
    if (!(d.coins >= cost)) return { ok: false, reason: 'coins' };
    // Atomic: both fields change together, then one write.
    d.coins -= cost;
    d.upgrades[defId] = info.tier + 1;
    if (d.counters.maxTier < d.upgrades[defId]) d.counters.maxTier = d.upgrades[defId];
    commit('upgrade');
    return { ok: true, reason: '', tier: d.upgrades[defId], cost: cost, coins: d.coins };
  }

  function spentOn(tier) { var c = costs(), s = 0; for (var i = 0; i < tier; i++) s += c[i] || 0; return s; }

  function canRefund(now) {
    var d = S(), today = dayKey(now);
    var used = d.refunds.day === today ? d.refunds.used : 0;
    return used < (P().REFUND_FREE_PER_DAY != null ? P().REFUND_FREE_PER_DAY : 1);
  }

  function refundAll(now) {
    var d = S(), today = dayKey(now);
    if (!canRefund(now)) return { ok: false, refunded: 0, reason: 'limit' };
    var total = 0;
    for (var k in d.upgrades) total += spentOn(d.upgrades[k] | 0);
    if (total <= 0) return { ok: false, refunded: 0, reason: 'none' };
    if (d.refunds.day !== today) { d.refunds.day = today; d.refunds.used = 0; }
    d.refunds.used += 1;
    for (k in d.upgrades) d.upgrades[k] = 0;
    addCoins(total);
    commit('refund');
    return { ok: true, refunded: total, reason: '' };
  }

  /* ------------------------------------------------------------------ tasks */

  function pickDaily(day) {
    var pool = (P().DAILY_POOL || []).slice(), n = Math.min(P().DAILY_COUNT || 3, pool.length);
    var rng = makeRng(hashStr('bb-daily:' + day));
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)), t = pool[i];
      pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, n).map(function (x) { return x.id; });
  }

  /** Re-roll the dailies when the local date changed (unclaimed dailies are lost). Returns true when it rolled. */
  function ensureDaily(now) {
    var d = S(), today = dayKey(now);
    var ids = pickDaily(today);
    if (d.tasks.day === today) {
      // Same day: keep progress, but repair a list damaged by validation.
      var have = {};
      d.tasks.daily.forEach(function (t) { have[t.id] = t; });
      var ok = d.tasks.daily.length === ids.length && ids.every(function (id) { return have[id]; });
      if (ok) return false;
      d.tasks.daily = ids.map(function (id) { return have[id] || { id: id, progress: 0, claimed: false }; });
      return true;
    }
    d.tasks.day = today;
    d.tasks.daily = ids.map(function (id) { return { id: id, progress: 0, claimed: false }; });
    return true;
  }

  function taskDefs() {
    var o = {};
    (P().DAILY_POOL || []).forEach(function (t) { o[t.id] = { def: t, kind: 'daily' }; });
    (P().MILESTONES || []).forEach(function (t) { o[t.id] = { def: t, kind: 'milestone' }; });
    return o;
  }

  function tasks(now) {
    var d = S();
    if (ensureDaily(now)) commit('tasks');
    var out = [], defs = taskDefs();
    d.tasks.daily.forEach(function (t) {
      var x = defs[t.id];
      if (!x) return;
      var g = x.def.goal;
      out.push({ id: t.id, kind: 'daily', title: x.def.title, desc: x.def.desc, stat: x.def.stat,
        progress: Math.min(g, t.progress), goal: g, done: t.progress >= g, claimed: !!t.claimed, reward: x.def.reward });
    });
    (P().MILESTONES || []).forEach(function (m) {
      var v = d.counters[m.stat] | 0, st = d.tasks.milestones[m.id];
      out.push({ id: m.id, kind: 'milestone', title: m.title, desc: m.desc, stat: m.stat,
        progress: Math.min(m.goal, v), goal: m.goal, done: v >= m.goal, claimed: !!(st && st.claimed), reward: m.reward });
    });
    return out;
  }

  function claimTask(id, now) {
    var d = S();
    if (ensureDaily(now)) BB.Save.write();
    var list = tasks(now), t = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) t = list[i];
    if (!t) return { ok: false, coins: 0, reason: 'unknown' };
    if (t.claimed) return { ok: false, coins: 0, reason: 'claimed' };
    if (!t.done) return { ok: false, coins: 0, reason: 'notDone' };
    // Mark claimed and persist BEFORE paying: a crash between the two can lose a reward but never double-pay.
    if (t.kind === 'daily') {
      d.tasks.daily.forEach(function (x) { if (x.id === id) x.claimed = true; });
    } else {
      d.tasks.milestones[id] = { claimed: true };
    }
    BB.Save.write();
    var paid = addCoins(t.reward);
    commit('task');
    return { ok: true, coins: paid, reason: '' };
  }

  function reportValue(stat, r) {
    switch (stat) {
      case 'cleanClears': return r.won && (r.sweepersUsed | 0) === 0 ? 1 : 0;
      case 'endlessWavesBest': return r.mode === 'endless' ? (r.wavesSurvived | 0) : 0;
      default: return Math.max(0, +r[stat] || 0);
    }
  }

  function applyTaskProgress(r, now) {
    var d = S(), defs = taskDefs();
    ensureDaily(now);
    d.tasks.daily.forEach(function (t) {
      var x = defs[t.id];
      if (!x || t.claimed) return;
      var v = reportValue(x.def.stat, r);
      t.progress = x.def.max ? Math.max(t.progress, v) : t.progress + v;
      if (t.progress > x.def.goal) t.progress = x.def.goal;
    });
  }

  /* ------------------------------------------------------------------ match reports */

  function applyReport(r, now) {
    if (!r || typeof r !== 'object' || typeof r.runId !== 'string' || !r.runId) return null;
    var d = S();
    if (d.rewardedRuns.indexOf(r.runId) >= 0) return null;
    var R = P().REWARDS || {};
    var before = unlockedSet();
    var breakdown = [], newSprout = null, newBest = false;
    var mode = r.mode, st;

    if (mode === 'campaign' && r.won && (st = find(campaign(), r.stageId))) {
      var first = (R.campaignFirst || [])[st.level] || 0;
      if (!d.stageProgress.cleared[st.id]) {
        d.stageProgress.cleared[st.id] = true;
        breakdown.push({ label: 'First clear', coins: first });
        if (st.unlocks && d.unlockedSprouts.indexOf(st.unlocks) < 0) {
          d.unlockedSprouts.push(st.unlocks);
          var order = CFG().CARD_ORDER || d.unlockedSprouts;
          d.unlockedSprouts.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
          newSprout = st.unlocks;
        }
      } else {
        breakdown.push({ label: 'Replay clear', coins: Math.floor(first * (R.replayFraction || 0) / 5) * 5 });
      }
    } else if (mode === 'special' && r.won && (st = find(specials(), r.stageId))) {
      var n = d.specialClears[st.id] | 0;
      breakdown.push(n === 0 ? { label: 'First clear', coins: R.specialFirst || 0 } : { label: 'Replay clear', coins: R.specialReplay || 0 });
      d.specialClears[st.id] = n + 1;
    } else if (mode === 'endless') {
      var waves = Math.max(0, r.wavesSurvived | 0);
      var pay = Math.min(R.endlessCap != null ? R.endlessCap : 200, (R.endlessPerWave || 0) * waves);
      breakdown.push({ label: 'Survived ' + waves + ' wave' + (waves === 1 ? '' : 's'), coins: pay });
      var entry = { time: Math.max(0, +r.time || 0), waves: waves, date: dayKey(now) };
      var list = d.endlessBest, at = list.length;
      if (waves > 0) { // a run that never cleared a wave is not a record
        for (var i = 0; i < list.length; i++) {
          if (waves > list[i].waves || (waves === list[i].waves && entry.time > list[i].time)) { at = i; break; }
        }
        list.splice(at, 0, entry);
        var keep = (P().ENDLESS && P().ENDLESS.bestKeep) || 5;
        if (list.length > keep) list.length = keep;
        newBest = at === 0;
      }
      if (waves > d.counters.endlessWavesBest) d.counters.endlessWavesBest = waves;
    }

    if (r.won && r.stageId && (mode === 'campaign' || mode === 'special') && +r.time > 0) {
      var b = d.stageProgress.best[r.stageId];
      if (!b || r.time < b.time) d.stageProgress.best[r.stageId] = { time: +r.time };
    }

    // Boss kills pay win or lose (not in the legacy classic mode, which has no coin economy).
    var bk = r.bossKills || {};
    if (mode !== 'classic') {
      ['monarch', 'eliteMonarch'].forEach(function (type) {
        var k = Math.max(0, bk[type] | 0);
        if (k > 0) breakdown.push({ label: enemyName(type) + (k > 1 ? ' x' + k : ''), coins: k * ((R.bossKill || {})[type] || 0) });
      });
    }
    d.counters.monarchKills += Math.max(0, bk.monarch | 0);

    applyTaskProgress(r, now);
    refreshCounters();

    var earned = 0;
    breakdown.forEach(function (x) { earned += addCoins(x.coins); });

    d.rewardedRuns.push(r.runId);
    if (d.rewardedRuns.length > MAX_RUNS) d.rewardedRuns.splice(0, d.rewardedRuns.length - MAX_RUNS);

    var after = unlockedSet(), newly = [];
    Object.keys(after).forEach(function (id) { if (!before[id]) newly.push(id); });

    Meta.lastResult = {
      runId: r.runId, mode: mode, stageId: r.stageId, stageName: stageName(r.stageId), won: !!r.won,
      coinsEarned: earned, breakdown: breakdown, newSprout: newSprout, newlyUnlockedStages: newly, newBest: newBest,
      time: +r.time || 0, waves: r.wavesSurvived | 0, nextStageId: nextStageId()
    };
    commit('report');
    return Meta.lastResult;
  }

  /* ------------------------------------------------------------------ Coin Garden */

  function G() { return P().GARDEN || { PLOTS: 3, GROW_SECONDS: 600, HARVEST_COINS: 20 }; }

  /** Clock-rollback guard: a plantedAt in the future is reset to now. Returns true when something changed. */
  function guardPlots(now) {
    var plots = S().coinGarden.plots, changed = false;
    for (var i = 0; i < plots.length; i++) {
      if (plots[i].plantedAt != null && now < plots[i].plantedAt) { plots[i].plantedAt = now; changed = true; }
    }
    return changed;
  }

  function plotView(p, now) {
    var growMs = G().GROW_SECONDS * 1000;
    if (p.plantedAt == null) return { state: 'EMPTY', progress: 0, remaining: 0 };
    var el = now - p.plantedAt;
    if (el >= growMs) return { state: 'READY', progress: 1, remaining: 0 };
    return { state: 'GROWING', progress: Math.max(0, el / growMs), remaining: Math.ceil((growMs - el) / 1000) };
  }

  function garden(now) {
    now = nowMs(now);
    if (guardPlots(now)) BB.Save.write();
    var plots = S().coinGarden.plots;
    return {
      plots: plots.map(function (p) { return plotView(p, now); }),
      growSeconds: G().GROW_SECONDS, harvestCoins: G().HARVEST_COINS
    };
  }

  function plantGarden(i, now) {
    now = nowMs(now);
    var plots = S().coinGarden.plots;
    if (!Number.isInteger(i) || i < 0 || i >= plots.length) return { ok: false, coins: 0, reason: 'bounds' };
    guardPlots(now);
    if (plots[i].plantedAt != null) return { ok: false, coins: 0, reason: 'busy' };
    plots[i].plantedAt = now;
    commit('garden');
    return { ok: true, coins: 0, reason: '' };
  }

  function harvestGarden(i, now) {
    now = nowMs(now);
    var d = S(), plots = d.coinGarden.plots;
    if (!Number.isInteger(i) || i < 0 || i >= plots.length) return { ok: false, coins: 0, reason: 'bounds' };
    if (guardPlots(now)) BB.Save.write();
    var v = plotView(plots[i], now);
    if (v.state === 'EMPTY') return { ok: false, coins: 0, reason: 'empty' };
    if (v.state !== 'READY') return { ok: false, coins: 0, reason: 'growing' };
    plots[i].plantedAt = null;
    d.counters.gardenHarvests += 1;
    var paid = addCoins(G().HARVEST_COINS);
    commit('garden');
    return { ok: true, coins: paid, reason: '' };
  }

  /* ------------------------------------------------------------------ settings */

  function readLegacyMuted() {
    try { if (typeof window !== 'undefined' && window.localStorage) return window.localStorage.getItem('bb.muted'); } catch (e) { /* */ }
    return null;
  }

  function setMuted(b) {
    b = !!b;
    var d = S();
    d.settings.muted = b;
    BB.Save.write();
    try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem('bb.muted', b ? '1' : '0'); } catch (e) { /* */ }
    if (!muting && BB.Audio && typeof BB.Audio.setMuted === 'function') {
      var cur = typeof BB.Audio.isMuted === 'function' ? !!BB.Audio.isMuted() : null;
      if (cur !== b) {
        muting = true;
        try { BB.Audio.setMuted(b); } catch (e) { /* audio is optional */ }
        muting = false;
      }
    }
    emitChange('settings');
    return b;
  }

  function isMuted() {
    var d = S(), raw = readLegacyMuted();
    if (raw === '1' || raw === '0') {
      var v = raw === '1';
      if (d.settings.muted !== v) { d.settings.muted = v; BB.Save.write(); }
    }
    return !!d.settings.muted;
  }

  /* ------------------------------------------------------------------ API */

  var Meta = {
    lastResult: null,

    init: function (now) {
      BB.Save.load();
      ensureDaily(now);
      refreshCounters();
      BB.Save.write();
      emitChange('init');
      return Meta;
    },

    attach: function (game) {
      if (!game || typeof game.on !== 'function' || attached.indexOf(game) >= 0) return;
      attached.push(game);
      game.on('matchEnd', function (ev) { applyReport(ev && ev.report); });
      // A new run clears the previous result so the HUD never shows stale rewards.
      game.on('start', function () { Meta.lastResult = null; });
    },

    on: function (evt, fn) { (listeners[evt] || (listeners[evt] = [])).push(fn); return fn; },
    off: function (evt, fn) {
      var l = listeners[evt];
      if (!l) return;
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },

    setClock: function (fn) { clock = typeof fn === 'function' ? fn : null; },
    today: function (now) { return dayKey(now); },

    coins: function () { return S().coins; },
    progress: function () {
      var d = S();
      return { cleared: campaign().filter(function (s) { return d.stageProgress.cleared[s.id]; }).length, total: campaign().length };
    },
    nextStageId: nextStageId,
    stageList: stageList,
    stage: function (id) {
      var l = stageList();
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    isStageUnlocked: isStageUnlocked,
    startOptions: function (id) { return id && isStageUnlocked(id) ? { stageId: id } : null; },

    upgradeInfo: upgradeInfo,
    buyUpgrade: buyUpgrade,
    refundAll: refundAll,
    canRefund: canRefund,

    tasks: tasks,
    claimTask: claimTask,

    garden: garden,
    plantGarden: plantGarden,
    harvestGarden: harvestGarden,

    endlessBest: function () { return S().endlessBest.map(function (x) { return { time: x.time, waves: x.waves, date: x.date }; }); },

    applyReport: applyReport,

    setMuted: setMuted,
    isMuted: isMuted
  };

  BB.Meta = Meta;
})();
