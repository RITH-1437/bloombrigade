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
 *   plantGarden() reasons: 'bounds' | 'busy' | 'crop' | 'seeds' (no packet left);  waterGarden(): 'bounds' | 'empty' | 'growing' | 'ready'
 *   harvestGarden() (sells the crop) reasons: 'bounds' | 'empty' | 'growing' | 'thirsty'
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
  var syncing = false;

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
  /** Specials plus the running event's stages: whatever can be opened, played and paid. */
  function playable() { return specials().concat(BB.Stages.events); }
  function foeIds() { return Object.keys(CFG().ENEMIES || {}).filter(BB.Stages.enemyOn); }
  function eventStages() { return BB.Stages.events.map(specialEntry); }
  function mutators() { return (P().MUTATORS || []).slice(); }
  function endlessId() { return (P().ENDLESS && P().ENDLESS.id) || 'endless'; }
  function sandboxId() { return (P().SANDBOX && P().SANDBOX.id) || 'sandbox'; }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function defName(id) { var d = CFG().DEFENDERS && CFG().DEFENDERS[id]; return d ? d.name : id; }
  function enemyName(id) { var e = CFG().ENEMIES && CFG().ENEMIES[id]; return e ? e.name : id; }

  /* ------------------------------------------------------------------ counters */

  function refreshCounters() {
    var d = S(), c = d.counters;
    c.campaignCleared = Math.max(c.campaignCleared, campaign().filter(function (s) { return d.stageProgress.cleared[s.id]; }).length);
    var won = specials().filter(function (s) { return (d.specialClears[s.id] | 0) > 0; });
    c.challengesCleared = Math.max(c.challengesCleared, won.filter(isChallenge).length);
    c.expeditionsCleared = Math.max(c.expeditionsCleared, won.filter(isExpedition).length);
    c.specialsCleared = Math.max(c.specialsCleared, won.filter(function (s) { return !isChallenge(s) && !isExpedition(s); }).length);
    var mt = 0;
    for (var k in d.upgrades) if (d.upgrades[k] > mt) mt = d.upgrades[k];
    c.maxTier = Math.max(c.maxTier, mt);
  }

  /* ------------------------------------------------------------------ stages */

  function isChallenge(st) { return !!st && BB.Stages.categoryOf(st) === 'challenge'; }
  function isExpedition(st) { return !!st && BB.Stages.categoryOf(st) === 'expedition'; }
  function challengesWon() { var d = S(); return specials().filter(function (s) { return isChallenge(s) && d.specialClears[s.id] > 0; }).length; }

  /** Second unlock condition of a special stage (stage.needs): {text, have, goal} or null. */
  function needOf(st) {
    var n = st && st.needs;
    if (!n || !n.challenges) return null;
    return { text: 'Clear ' + n.challenges + ' other Challenges', have: Math.min(n.challenges, challengesWon()), goal: n.challenges };
  }

  function isStageUnlocked(id) {
    if (id === 'sandbox' || id === sandboxId()) return true;
    var d = S();
    var camp = campaign();
    for (var i = 0; i < camp.length; i++) {
      if (camp[i].id === id) return i === 0 || !!d.stageProgress.cleared[camp[i - 1].id];
    }
    var sp = find(playable(), id);
    if (sp) {
      var need = needOf(sp);
      if (sp.price && !d.boughtStages[sp.id]) return false;
      return (!sp.requires || !!d.stageProgress.cleared[sp.requires]) && (!need || need.have >= need.goal || d.specialClears[sp.id] > 0);
    }
    return id === endlessId();
  }

  function unlockedSet() {
    var out = {};
    campaign().concat(specials()).forEach(function (s) { if (isStageUnlocked(s.id)) out[s.id] = true; }); // event stages are not announced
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
    var desc = st.desc, rules = BB.Stages.rulesOf(st);
    if (!desc) {
      var parts = [];
      if (newEnemies.length) parts.push('New foe' + (newEnemies.length > 1 ? 's' : '') + ': ' + newEnemies.map(enemyName).join(', ') + '.');
      if (rules.fog) parts.push('Fog hides the right side of the lawn.');
      if (st.boss) {
        var nb = BB.Stages.bossList(st).length;
        parts.push((nb > 1 ? nb + ' bosses. The last and strongest is the ' : 'Final battle against the ') + enemyName(st.boss) + '.');
      }
      if (st.unlocks) parts.push('Clear it to unlock ' + defName(st.unlocks) + '.');
      desc = parts.join(' ');
    }
    return {
      id: st.id, name: st.name, kind: 'campaign', number: i + 1, level: st.level,
      unlocked: isStageUnlocked(st.id), cleared: !!d.stageProgress.cleared[st.id],
      badge: st.boss ? 'Boss' : (st.badge || ''), desc: desc,
      sprouts: (st.sprouts || []).slice(), picker: !!st.picker, team: BB.Stages.stageSprouts(st, d), newEnemies: newEnemies, boss: st.boss || null, bosses: BB.Stages.bossList(st).length,
      requiresName: prev ? prev.name : null, requiresNumber: prev ? i : null,
      unlocks: st.unlocks || null, best: d.stageProgress.best[st.id] || null,
      stars: d.stars[st.id] | 0, area: st.area || 1, fog: !!rules.fog, category: 'normal', milestone: BB.Stages.milestoneOf(i + 1),
      rating: BB.Stages.ratingOf(st), coins: d.stageProgress.cleared[st.id] ? 0 : ((P().REWARDS || {}).campaignFirst || [])[st.level] || 0,
      mutatorBest: (d.mutatorClears && d.mutatorClears[st.id]) | 0,
      ascensionBest: (d.ascensionClears && d.ascensionClears[st.id]) | 0
    };
  }

  function specialEntry(st) {
    var d = S(), req = find(campaign(), st.requires);
    var reqIdx = req ? campaign().indexOf(req) + 1 : null;
    var seen = {}, roster = [];
    (st.waves || []).forEach(function (w) { (w.enemies || []).forEach(function (t) { if (!seen[t]) { seen[t] = true; roster.push(t); } }); });
    var form = (P().FORMS || []).filter(function (f) { return f.unlock.stage === st.id; })[0] || null;
    return {
      rating: BB.Stages.ratingOf(st), coins: d.specialClears[st.id] ? 0 : st.firstCoins || (P().REWARDS || {}).specialFirst || 0, need: needOf(st), win: st.win || '', lose: st.lose || '', lends: st.lose ? (BB.Stages.rulesOf(st).give || [])[0] || null : null,
      form: form ? form.id : null, bestDifficulty: d.bestDifficulty[st.id] | 0, tuned: !!st.tuning,
      requiresDone: !st.requires || !!d.stageProgress.cleared[st.requires],
      price: st.price || 0, bought: !!d.boughtStages[st.id],
      id: st.id, name: st.name, kind: 'special', category: BB.Stages.categoryOf(st), type: st.type || '', number: null, level: st.level,
      unlocked: isStageUnlocked(st.id), cleared: (d.specialClears[st.id] | 0) > 0, clears: d.specialClears[st.id] | 0,
      badge: st.badge || '', desc: st.desc || '',
      sprouts: orderedUnlocked(), newEnemies: roster, boss: st.boss || null, bosses: BB.Stages.bossList(st).length || (st.boss ? 1 : 0),
      requiresName: req ? req.name : null, requiresNumber: reqIdx, unlocks: null,
      best: d.stageProgress.best[st.id] || null, stars: d.stars[st.id] | 0,
      mutatorBest: (d.mutatorClears && d.mutatorClears[st.id]) | 0,
      ascensionBest: (d.ascensionClears && d.ascensionClears[st.id]) | 0
    };
  }

  /** Buys a priced special stage for good. reasons: 'unknown' | 'bought' | 'locked' (requires not cleared) | 'coins' */
  function buyStage(id) {
    var d = S(), st = find(specials(), id);
    if (!st || !st.price) return refuse('unknown');
    if (d.boughtStages[id]) return refuse('bought');
    if (st.requires && !d.stageProgress.cleared[st.requires]) return refuse('locked');
    if (!(d.coins >= st.price)) return refuse('coins');
    d.coins -= st.price;
    d.boughtStages[id] = true;
    commit('stages');
    return { ok: true, coins: -st.price, reason: '' };
  }

  function endlessEntry() {
    var d = S(), E = P().ENDLESS || {};
    return {
      id: endlessId(), name: E.name || 'Endless Survival', kind: 'endless', category: 'sandbox', number: null, level: 1,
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
    var s = find(campaign(), id) || find(playable(), id);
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
    var defObj = CFG().DEFENDERS[defId];
    var locked;
    var unlockStage = null;
    if (defObj && defObj.aquatic) {
      locked = !isStageUnlocked('s-pool');
      unlockStage = find(campaign(), 'c3');
    } else if (defObj && defObj.roofOnly) {
      var roofStage = find(specials(), 's-roof');
      locked = roofStage ? !isStageUnlocked('s-roof') : !(d.stageProgress.cleared && d.stageProgress.cleared.c4);
      unlockStage = find(campaign(), (roofStage && roofStage.requires) || 'c4');
    } else {
      locked = d.unlockedSprouts.indexOf(defId) < 0;
      campaign().forEach(function (s) { if (!unlockStage && s.unlocks === defId) unlockStage = s; });
    }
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
    grantLooseAchievements();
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

  /* ------------------------------------------------------------------ stage team (campaign picker stages) */

  function pickerStage(id) { var st = find(campaign(), id); return st && st.picker ? st : null; }
  /** The team for a picker stage: {ids, max, custom, options}; null for any other stage. */
  function stageTeam(stageId) {
    var st = pickerStage(stageId), d = S();
    if (!st) return null;
    var ids = BB.Stages.stageSprouts(st, d);
    return {
      ids: ids, max: CFG().LOADOUT_MAX || 8, custom: !!d.stageSprouts[stageId],
      options: (CFG().CARD_ORDER || []).filter(function (x) { return d.unlockedSprouts.indexOf(x) >= 0 || ids.indexOf(x) >= 0 || st.sprouts.indexOf(x) >= 0; })
    };
  }
  /** Put a sprout in a picker stage's team or take it out. reasons: 'stage' | 'locked' | 'full' | 'last' */
  function toggleStageSprout(stageId, id) {
    var d = S(), T = stageTeam(stageId);
    if (!T) return { ok: false, reason: 'stage' };
    var ids = T.ids.slice(), at = ids.indexOf(id);
    var own = pickerStage(stageId).sprouts; // the stage lends its own eight, unlocked or not
    if (at < 0 && d.unlockedSprouts.indexOf(id) < 0 && own.indexOf(id) < 0) return { ok: false, reason: 'locked' };
    if (at < 0 && ids.length >= T.max) return { ok: false, reason: 'full' };
    if (at >= 0 && ids.length < 2) return { ok: false, reason: 'last' };
    if (at < 0) ids.push(id); else ids.splice(at, 1);
    var team = CFG().CARD_ORDER.filter(function (x) { return ids.indexOf(x) >= 0; });
    if (team.length === own.length && own.every(function (x) { return team.indexOf(x) >= 0; })) delete d.stageSprouts[stageId];
    else d.stageSprouts[stageId] = team;
    commit('loadout');
    return { ok: true, reason: '' };
  }
  function resetStageSprouts(stageId) {
    if (!pickerStage(stageId)) return { ok: false, reason: 'stage' };
    delete S().stageSprouts[stageId];
    commit('loadout');
    return { ok: true, reason: '' };
  }

  /* ------------------------------------------------------------------ loadout */

  /** What the player takes into special stages: {ids, max, choice}. choice: there are more sprouts than places. */
  function loadout() {
    var d = S(), max = CFG().LOADOUT_MAX || 8;
    return { ids: BB.Stages.loadout(d), max: max, choice: d.unlockedSprouts.length > max };
  }
  /** Put a sprout in or take it out. reasons: 'locked' | 'full' | 'last' */
  function toggleLoadout(id) {
    var d = S(), L = loadout(), at = L.ids.indexOf(id);
    if (d.unlockedSprouts.indexOf(id) < 0) return { ok: false, reason: 'locked' };
    if (at < 0 && L.ids.length >= L.max) return { ok: false, reason: 'full' };
    if (at >= 0 && L.ids.length < 2) return { ok: false, reason: 'last' };
    if (at < 0) L.ids.push(id); else L.ids.splice(at, 1);
    d.loadout = d.unlockedSprouts.filter(function (x) { return L.ids.indexOf(x) >= 0; });
    commit('loadout');
    return { ok: true, reason: '' };
  }

  /* ------------------------------------------------------------------ evolved forms */

  function formDef(id) { return find(P().FORMS || [], id); }

  /** Every form with its state: rank 0 locked | 1 unlocked | 2 perfected, worn, and what the next rank takes. */
  function forms() {
    var d = S();
    return (P().FORMS || []).map(function (f) {
      var rank = BB.Stages.formRank(f, d), u = f.unlock, stage = u.stage ? stageName(u.stage) : '';
      var stars = BB.Stages.starTotal(d), have = d.unlockedSprouts.indexOf(f.sprout) >= 0;
      var how = u.stage ? 'Clear ' + stage : !have ? 'Unlock ' + defName(f.sprout) + ' first' : 'Earn ' + u.stars + ' stars (' + Math.min(stars, u.stars) + ' / ' + u.stars + ')';
      return {
        id: f.id, sprout: f.sprout, name: f.name, art: f.art, rank: rank, worn: rank > 0 && d.forms[f.sprout] === f.id,
        label: f.labels[Math.max(0, rank - 1)], nextLabel: rank === 1 ? f.labels[1] : '',
        need: rank === 0 ? how : rank === 1 ? (u.stage ? 'Earn 3 stars in ' + stage : 'Raise ' + defName(f.sprout) + ' to Tier 3') : '',
        stageId: u.stage || null
      };
    });
  }

  /** Wear a form, or go back to the base sprout with formId null. reasons: 'unknown' | 'locked' */
  function wearForm(sprout, formId) {
    var d = S();
    if (formId == null) { delete d.forms[sprout]; commit('form'); return { ok: true, reason: '' }; }
    var f = formDef(formId);
    if (!f || f.sprout !== sprout) return { ok: false, reason: 'unknown' };
    if (!BB.Stages.formRank(f, d)) return { ok: false, reason: 'locked' };
    d.forms[sprout] = f.id;
    commit('form');
    return { ok: true, reason: '' };
  }

  function formRanks() { var o = {}; (P().FORMS || []).forEach(function (f) { o[f.id] = BB.Stages.formRank(f, S()); }); return o; }

  /** Garden Collection totals: [{id, name, have, goal}] */
  function collection() {
    var d = S(), F = forms(), all = campaign().concat(specials()), seen = seenEnemies(), foes = foeIds();
    var grown = (CFG().CARD_ORDER || []);
    return [
      { id: 'sprouts', name: 'Sprouts', have: d.unlockedSprouts.length, goal: grown.length },
      { id: 'forms', name: 'Evolved forms', have: F.filter(function (f) { return f.rank > 0; }).length, goal: F.length },
      { id: 'perfect', name: 'Perfected', have: F.filter(function (f) { return f.rank > 1; }).length, goal: F.length },
      { id: 'foes', name: 'Gloomlings met', have: foes.filter(function (id) { return seen[id]; }).length, goal: foes.length },
      { id: 'stars', name: 'Stars', have: BB.Stages.starTotal(d), goal: all.length * 3 },
      { id: 'mastery', name: 'Mastery levels', have: sprouts().reduce(function (n, id) { return n + masteryLevel(d.mastery[id]); }, 0), goal: sprouts().length * M().levels.length },
      { id: 'relics', name: 'Relics', have: relics().filter(function (x) { return x.have; }).length, goal: relics().length },
      { id: 'achievements', name: 'Achievements', have: Object.keys(d.achievements).length, goal: (P().ACHIEVEMENTS || []).length }
    ];
  }

  /* ------------------------------------------------------------------ mastery, museum, boss codex */

  function M() { return P().MASTERY || { levels: [] }; }
  function sprouts() { return CFG().CARD_ORDER || []; }
  function masteryLevel(xp) { var L = M().levels, n = 0; while (n < L.length && (xp | 0) >= L[n].xp) n++; return n; }

  /** The look a sprout wears of one kind ('skin' | 'fx'), or '' for none. Asked for every frame, so it only reads. */
  function lookOf(sprout, kind) {
    var d = S(), l = d && d.looks && d.looks[sprout], id = l && l[kind];
    if (!id) return '';
    for (var L = M().levels, i = 0; i < L.length; i++) if (L[i].kind === kind && L[i].id === id) return (d.mastery[sprout] | 0) >= L[i].xp ? id : '';
    return '';
  }

  /** Every sprout with its experience: [{id, name, open, xp, level, from, goal, levels: [{level, kind, id, name, desc, coins, xp, have, worn}]}] */
  function mastery() {
    var d = S(), L = M().levels;
    return sprouts().map(function (id) {
      var xp = d.mastery[id] | 0, lv = masteryLevel(xp);
      return {
        id: id, name: defName(id), open: d.unlockedSprouts.indexOf(id) >= 0, xp: xp, level: lv,
        from: lv ? L[lv - 1].xp : 0, goal: lv < L.length ? L[lv].xp : 0,
        levels: L.map(function (x, i) {
          return { level: i + 1, kind: x.kind, id: x.id, name: x.name, desc: x.desc, coins: x.coins, xp: x.xp, have: lv > i, worn: lv > i && lookOf(id, x.kind) === x.id };
        })
      };
    });
  }

  /** Wear a look, or take that kind off with id ''. reasons: 'unknown' | 'locked' */
  function setLook(sprout, kind, id) {
    var d = S(), x = M().levels.filter(function (l) { return l.kind === kind && l.id === id; })[0];
    if (sprouts().indexOf(sprout) < 0 || (kind !== 'skin' && kind !== 'fx') || (id && !x)) return { ok: false, reason: 'unknown' };
    if (id && (d.mastery[sprout] | 0) < x.xp) return { ok: false, reason: 'locked' };
    (d.looks[sprout] = d.looks[sprout] || {})[kind] = id || '';
    commit('look');
    return { ok: true, reason: '' };
  }

  /** Adds one match's experience. Returns [{id, gain, xp, from, level, was, names}] for the sprouts that learned something. */
  function learn(r, breakdown) {
    var d = S(), m = M(), L = m.levels, out = [], planted = r.plantedTypes || {};
    if (!L.length || r.mode === 'classic' || !(+r.time >= m.minTime)) return out;
    var extra = r.won ? m.win : Math.min(m.win, m.perWave * Math.max(0, r.wavesSurvived | 0)), top = L[L.length - 1].xp;
    sprouts().forEach(function (id) {
      var n = planted[id] | 0, from = d.mastery[id] | 0;
      if (n <= 0 || from >= top || d.unlockedSprouts.indexOf(id) < 0) return;
      var xp = Math.min(top, from + m.perPlant * Math.min(m.plantCap, n) + extra), was = masteryLevel(from), now = masteryLevel(xp), names = [];
      d.mastery[id] = xp;
      for (var i = was; i < now; i++) {
        names.push(L[i].name);
        breakdown.push({ label: defName(id) + ' mastery ' + (i + 1), coins: L[i].coins || 0, mastery: id });
        var worn = d.looks[id] = d.looks[id] || {};
        if (worn[L[i].kind] === undefined) worn[L[i].kind] = L[i].id; // the first look of a kind goes on by itself
      }
      out.push({ id: id, gain: xp - from, xp: xp, from: from, level: now, was: was, names: names });
    });
    return out.sort(function (a, b) { return (b.level - b.was) - (a.level - a.was) || b.gain - a.gain; });
  }

  /** Adds what this match popped and which bosses it met. `known`: bosses beaten before it. Returns the ones beaten for the first time. */
  function record(r, known) {
    var mu = S().museum, E = CFG().ENEMIES || {}, news = [], beat = r.bossKills || {}, met = r.bossMet || {}, t = r.bossTimes || {};
    Object.keys(E).forEach(function (id) {
      var n = Math.max(0, (r.popped || {})[id] | 0), won = Math.max(0, beat[id] | 0);
      if (n) mu.popped[id] = Math.min(1e9, (mu.popped[id] | 0) + n);
      if (!E[id].boss || !(met[id] || won)) return;
      var b = mu.bosses[id] = mu.bosses[id] || { met: 0, beaten: 0, best: 0 };
      b.met += Math.max(1, won); b.beaten += won;
      if (won && +t[id] > 0) b.best = b.best ? Math.min(b.best, +t[id]) : +t[id];
      if (won && known.indexOf(id) < 0) news.push(id);
    });
    return news;
  }

  /** Beaten in a recorded match, or in a stage cleared before the codex existed. */
  function isBeaten(type) {
    var d = S(), b = d.museum.bosses[type];
    return !!(b && b.beaten) || campaign().concat(specials()).some(function (st) {
      return st.boss === type && (d.stageProgress.cleared[st.id] || (d.specialClears[st.id] | 0) > 0);
    });
  }

  function relics() {
    var d = S();
    return ((P().MUSEUM || {}).relics || []).map(function (x) {
      return { id: x.id, name: x.name, lore: x.lore, stageId: x.stage, stageName: stageName(x.stage), have: (d.specialClears[x.stage] | 0) > 0 };
    });
  }

  /** {foes: [{id, name, boss, met, popped, tier, tierName, next}], relics: [...]} */
  function museum() {
    var d = S(), E = CFG().ENEMIES || {}, seen = seenEnemies(), T = (P().MUSEUM || {}).tiers || [];
    return { relics: relics(), foes: foeIds().map(function (id) {
      var n = d.museum.popped[id] | 0, t = 0;
      while (t < T.length && n >= T[t].pops) t++;
      return { id: id, name: E[id].name, boss: !!E[id].boss, met: n > 0 || !!seen[id], popped: n, tier: t, tierName: t ? T[t - 1].name : '', next: t < T.length ? T[t].pops : 0 };
    }) };
  }

  /** Bosses in codex order: [{type, name, title, lore, abilities, tip, met, beaten, times, best, stages: [names]}] */
  function bossCodex() {
    var d = S();
    return (P().BOSS_CODEX || []).map(function (x) {
      var b = d.museum.bosses[x.type] || { met: 0, beaten: 0, best: 0 }, won = isBeaten(x.type);
      return {
        type: x.type, name: enemyName(x.type), title: x.title, lore: x.lore, abilities: x.abilities, tip: x.tip,
        met: won || b.met > 0, beaten: won, times: b.beaten, best: b.best,
        stages: campaign().concat(specials()).filter(function (st) { return st.boss === x.type; }).map(function (st) { return stageName(st.id); })
      };
    });
  }

  /** A Gloomling counts as met once a stage that sends it is open. */
  function seenEnemies() {
    var seen = {}, E = CFG().ENEMIES || {};
    function add(t) { if (!t || seen[t] || !E[t]) return; seen[t] = true; add(E[t].splitInto); add(E[t].throwType); add(E[t].summonType); }
    campaign().concat(playable()).forEach(function (st) {
      if (!isStageUnlocked(st.id)) return;
      (st.enemies || []).forEach(add);
      (st.waves || []).forEach(function (w) { (w.enemies || []).forEach(add); });
    });
    return seen;
  }

  /* ------------------------------------------------------------------ difficulty */

  /** The difficulties of a Challenge stage: [{id, name, desc, open, done}], or [] for other stages. */
  function difficulties(stageId) {
    var st = find(specials(), stageId), best = st ? S().bestDifficulty[st.id] | 0 : 0;
    if (!st || !st.tuning) return [];
    return (P().DIFFICULTIES || []).map(function (x, i) {
      return { id: x.id, name: x.name, desc: x.desc, coins: x.coins, maxStars: x.maxStars, open: i < 2 || best >= 2, done: best > i };
    });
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
    grantLooseAchievements(now);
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

  /* ------------------------------------------------------------------ stars, replay cap */

  /** 1 = cleared, 2 = no house guard lost, 3 = no guard and no sprout lost. */
  function starsFor(r) {
    if (!r || !r.won) return 0;
    var noGuard = (r.sweepersUsed | 0) === 0, diff = find(P().DIFFICULTIES || [], r.difficulty);
    return Math.min(diff ? diff.maxStars : 3, 1 + (noGuard ? 1 : 0) + (noGuard && (r.sproutsLost | 0) === 0 ? 1 : 0));
  }

  /** Records the stage's best stars; pays REWARDS.starBonus for each star not earned before. */
  function starLine(stageId, r, breakdown) {
    var d = S(), R = P().REWARDS || {};
    var got = starsFor(r), had = d.stars[stageId] | 0;
    if (got <= had) return;
    d.stars[stageId] = got;
    var gained = got - had;
    breakdown.push({ label: 'New star' + (gained > 1 ? 's x' + gained : ''), coins: gained * (R.starBonus || 0), stars: gained });
  }

  /** A replay clear pays until REWARDS.replayDailyCap paid replays today; later ones pay 0 (stops coin farming). */
  function replayLine(coins, now) {
    var d = S(), R = P().REWARDS || {}, today = dayKey(now);
    if (d.replays.day !== today) { d.replays.day = today; d.replays.paid = 0; }
    var cap = R.replayDailyCap != null ? R.replayDailyCap : Infinity;
    if (d.replays.paid >= cap) return { label: 'Replay clear (daily limit reached)', coins: 0 };
    d.replays.paid += 1;
    return { label: 'Replay clear', coins: coins };
  }

  function replaysLeft(now) {
    var d = S(), R = P().REWARDS || {}, cap = R.replayDailyCap != null ? R.replayDailyCap : Infinity;
    var used = d.replays.day === dayKey(now) ? d.replays.paid : 0;
    return { left: Math.max(0, cap - used), cap: cap };
  }

  /* ------------------------------------------------------------------ achievements */

  function achievementMet(rule, r) {
    var d = S(), c = d.counters;
    var m = /^(\w+):(.+)$/.exec(rule), n = m ? +m[2] : 0;
    if (m) {
      var ranks = formRanks(), ids = Object.keys(ranks);
      switch (m[1]) {
        case 'stage': return !!d.stageProgress.cleared[m[2]];
        case 'cleared': return (d.specialClears[m[2]] | 0) > 0;
        case 'challenges': return challengesWon() >= n;
        case 'fierce': return specials().filter(function (s) { return isChallenge(s) && d.bestDifficulty[s.id] >= 3; }).length >= n;
        case 'forms': return ids.filter(function (k) { return ranks[k] > 0; }).length >= n;
        case 'perfect': return ids.filter(function (k) { return ranks[k] > 1; }).length >= n;
        case 'stars': return BB.Stages.starTotal(d) >= n;
        case 'mastery': return sprouts().some(function (id) { return masteryLevel(d.mastery[id]) >= n; });
        case 'relics': return relics().filter(function (x) { return x.have; }).length >= n;
        case 'bosses': return bossCodex().filter(function (x) { return x.beaten; }).length >= n;
        default: return false;
      }
    }
    switch (rule) {
      case 'anyWin': return !!(r && r.won);
      case 'threeStars': return Object.keys(d.stars).some(function (k) { return d.stars[k] >= 3; });
      case 'allStarsArea1': {
        var a1 = campaign().filter(function (st) { return (st.area || 1) === 1; });
        return a1.length > 0 && a1.every(function (st) { return (d.stars[st.id] | 0) >= 3; });
      }
      case 'rockless': return !!(r && r.won && r.stageId === 'c6' && !r.daily && r.plantedTypes &&
        typeof r.plantedTypes === 'object' && !(r.plantedTypes.stonecap > 0));
      case 'twinCrowns': return (d.specialClears['s-conservatory'] | 0) > 0;
      case 'marshFinal': return !!d.stageProgress.cleared.c12;
      case 'endless30': return c.endlessWavesBest >= 30;
      case 'dailyWin': return c.dailyWins >= 1;
      case 'tier3': return c.maxTier >= 3;
      case 'hoard': return d.coins >= 2000;
      case 'mutator3': return !!(r && r.won && Array.isArray(r.mutators) && r.mutators.length >= 3);
      case 'synergy2': return !!(r && r.won && Array.isArray(r.synergiesTriggered) && r.synergiesTriggered.length >= 2);
      case 'ascension5': return !!(r && r.won && (r.ascension | 0) >= 5);
      case 'combo20': return !!((r && (r.maxCombo | 0) >= 20) || (d && d.counters && (d.counters.bestCombo | 0) >= 20));
      default: return false;
    }
  }

  /** Grants every achievement whose rule is now met (once each). Returns the newly granted definitions. */
  function checkAchievements(r, now) {
    var d = S(), out = [];
    (P().ACHIEVEMENTS || []).forEach(function (a) {
      if (d.achievements[a.id]) return;
      if (!achievementMet(a.rule, r)) return;
      d.achievements[a.id] = dayKey(now);
      out.push(a);
    });
    if (out.length) Meta.recentAchievements = Meta.recentAchievements.concat(out.map(function (a) { return a.id; }));
    return out;
  }

  /** Achievements outside a match report (upgrade, harvest, claim): grant + pay, then report them via 'change'. */
  function grantLooseAchievements(now) {
    var list = checkAchievements(null, now);
    list.forEach(function (a) { addCoins(a.reward || 0); });
    return list.length > 0;
  }

  function achievements() {
    var d = S();
    return (P().ACHIEVEMENTS || []).map(function (a) {
      return { id: a.id, title: a.title, desc: a.desc, reward: a.reward || 0, unlocked: !!d.achievements[a.id], date: d.achievements[a.id] || '' };
    });
  }

  /* ------------------------------------------------------------------ contracts */

  function contractMet(rule, report) {
    if (!report || !report.won) return false;
    switch (rule) {
      case 'noGourd': return !((report.plantedTypes && report.plantedTypes.emberGourd) > 0);
      case 'lean10': return (report.planted | 0) <= 10;
      case 'waterClean': return !!report.isWater && (report.sweepersUsed | 0) === 0;
      case 'roofFlawless': return !!report.isRoof && (report.sproutsLost | 0) === 0;
      case 'mutator2': return Array.isArray(report.mutators) && report.mutators.length >= 2;
      case 'noGuardsWin': return Array.isArray(report.mutators) && report.mutators.indexOf('glassHouse') >= 0;
      default: return false;
    }
  }

  function contracts() {
    var d = S(), map = d.contracts || {};
    return (P().CONTRACTS || []).map(function (c) {
      var st = map[c.id];
      return {
        id: c.id, title: c.title, tag: c.tag || '', desc: c.desc || '',
        reward: c.reward || 0, done: !!(st && st.done), claimed: !!(st && st.claimed)
      };
    });
  }

  function claimContract(id, now) {
    var d = S(), c = find(P().CONTRACTS || [], id);
    if (!c) return { ok: false, coins: 0, reason: 'unknown' };
    if (!d.contracts) d.contracts = {};
    var st = d.contracts[id];
    if (st && st.claimed) return { ok: false, coins: 0, reason: 'claimed' };
    if (!st || !st.done) return { ok: false, coins: 0, reason: 'notDone' };
    st.claimed = true;
    var paid = addCoins(c.reward || 0);
    grantLooseAchievements(now);
    commit('contract');
    return { ok: true, coins: paid, reason: '' };
  }

  /* ------------------------------------------------------------------ daily challenge */

  function dailyInfo(now) {
    var DC = P().DAILY_CHALLENGE, d = S();
    if (!DC) return null;
    var today = dayKey(now);
    var open = !DC.requires || !!d.stageProgress.cleared[DC.requires];
    var pool = (DC.pool || []).filter(function (id) { return find(campaign(), id) || find(specials(), id); });
    if (!pool.length) return null;
    // Same pick for everyone on a given day; if that stage is still locked for this player, step back to one that is open.
    var i = hashStr('daily:' + today) % pool.length, tries = 0;
    while (tries < pool.length && !isStageUnlocked(pool[i])) { i = (i + pool.length - 1) % pool.length; tries++; }
    var stageId = pool[i];
    var mods = DC.modifiers || [];
    var mod = mods.length ? mods[hashStr('mod:' + today) % mods.length] : null;
    var won = d.daily.day === today && d.daily.won;
    return {
      day: today, open: open && isStageUnlocked(stageId), requires: DC.requires || null, requiresName: stageName(DC.requires),
      stageId: stageId, stageName: stageName(stageId), modifier: mod, seed: hashStr('seed:' + today),
      reward: DC.reward || 0, won: won, bestTime: d.daily.day === today ? d.daily.bestTime : 0
    };
  }

  function dailyStartOptions(now) {
    var info = dailyInfo(now);
    if (!info || !info.open) return null;
    return { stageId: info.stageId, seed: info.seed, daily: { day: info.day, modifier: info.modifier ? info.modifier.id : null } };
  }

  function sandboxStartOptions() {
    return { stageId: sandboxId() };
  }

  /* ------------------------------------------------------------------ save code (export / import) */

  function b64encode(str) {
    if (typeof Buffer !== 'undefined' && typeof window !== 'undefined' && !window.btoa) return Buffer.from(str, 'utf8').toString('base64');
    if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(str)));
    return Buffer.from(str, 'utf8').toString('base64');
  }
  function b64decode(b64) {
    if (typeof atob === 'function') return decodeURIComponent(escape(atob(b64)));
    return Buffer.from(b64, 'base64').toString('utf8');
  }

  /** A copy-paste code that carries the whole save: 'BB1.<base64 json>.<checksum>'. */
  function exportCode() {
    var json = JSON.stringify(S());
    var body = b64encode(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'BB1.' + body + '.' + hashStr(json).toString(36);
  }

  /** Reverse of exportCode. reasons: 'format' | 'checksum'. Replaces the save only on success. */
  function importCode(code) {
    var m = /^BB1\.([A-Za-z0-9_-]+)\.([a-z0-9]+)$/.exec(String(code || '').replace(/\s+/g, ''));
    if (!m) return { ok: false, reason: 'format' };
    var b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var json, obj;
    try { json = b64decode(b64); obj = JSON.parse(json); } catch (e) { return { ok: false, reason: 'format' }; }
    if (hashStr(json).toString(36) !== m[2]) return { ok: false, reason: 'checksum' };
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, reason: 'format' };
    BB.Save.replace(obj);
    ensureDaily();
    refreshCounters();
    commit('import');
    return { ok: true, reason: '' };
  }

  /* ------------------------------------------------------------------ match reports */

  function applyReport(r, now) {
    if (!r || typeof r !== 'object' || typeof r.runId !== 'string' || !r.runId) return null;
    if (r.mode === 'sandbox') return null;
    var d = S();
    if (d.rewardedRuns.indexOf(r.runId) >= 0) return null;
    var R = P().REWARDS || {};
    var before = unlockedSet(), ranksBefore = formRanks(), beatBefore = Object.keys(CFG().ENEMIES || {}).filter(isBeaten);
    var breakdown = [], newSprout = null, newTool = null, newBest = false;
    var mode = r.mode, st;

    var starsWon = 0;
    if (r.daily) {
      // Daily Challenge: its own reward, once per day; never clears or replays the base stage.
      if (d.daily.day !== r.daily) { d.daily.day = String(r.daily).slice(0, 10); d.daily.won = false; d.daily.bestTime = 0; }
      if (r.won) {
        if (!d.daily.won) {
          d.daily.won = true;
          d.counters.dailyWins += 1;
          breakdown.push({ label: 'Daily Challenge', coins: (P().DAILY_CHALLENGE || {}).reward || 0 });
        }
        if (+r.time > 0 && (!d.daily.bestTime || r.time < d.daily.bestTime)) d.daily.bestTime = +r.time;
      }
    } else if (mode === 'campaign' && r.won && (st = find(campaign(), r.stageId))) {
      var first = (R.campaignFirst || [])[st.level] || 0;
      if (!d.stageProgress.cleared[st.id]) {
        d.stageProgress.cleared[st.id] = true;
        breakdown.push({ label: 'First clear', coins: first });
        Object.keys(CFG().TOOLS || {}).forEach(function (id) { if (CFG().TOOLS[id].after === st.id) newTool = id; }); // Star Tools (js/orbit.js)
        if (st.unlocks && d.unlockedSprouts.indexOf(st.unlocks) < 0) {
          d.unlockedSprouts.push(st.unlocks);
          var order = CFG().CARD_ORDER || d.unlockedSprouts;
          d.unlockedSprouts.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
          newSprout = st.unlocks;
        }
      } else {
        breakdown.push(replayLine(Math.floor(first * (R.replayFraction || 0) / 5) * 5, now));
      }
      starLine(st.id, r, breakdown);
    } else if (mode === 'special' && r.won && (st = find(playable(), r.stageId))) {
      var n = d.specialClears[st.id] | 0;
      var DL = P().DIFFICULTIES || [], diff = st.tuning ? find(DL, r.difficulty) : null, pays = function (c) { return Math.round(c * (diff ? diff.coins : 1) / 5) * 5; };
      breakdown.push(n === 0 ? { label: 'First clear', coins: pays(st.firstCoins || R.specialFirst || 0) } : replayLine(pays(st.replayCoins || R.specialReplay || 0), now));
      d.specialClears[st.id] = n + 1;
      if (diff) d.bestDifficulty[st.id] = Math.max(d.bestDifficulty[st.id] | 0, DL.indexOf(diff) + 1);
      starLine(st.id, r, breakdown);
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

    var baseCoins = 0;
    for (var bi = 0; bi < breakdown.length; bi++) baseCoins += breakdown[bi].coins || 0;

    var muts = Array.isArray(r.mutators) ? r.mutators : [];
    var mutBonus = (typeof r.mutatorBonus === 'number' && r.mutatorBonus > 0) ? r.mutatorBonus : 0;
    if (muts.length > 0 && mutBonus > 0) {
      var isStageWin = !!(r.won && (mode === 'campaign' || mode === 'special'));
      if ((isStageWin || mode === 'endless') && baseCoins > 0) {
        var extra = Math.max(5, Math.floor(baseCoins * mutBonus / 5) * 5);
        breakdown.push({ label: 'Mutators (+' + Math.round(mutBonus * 100) + '%)', coins: extra });
      }
      if (isStageWin) {
        d.counters.mutatorWins = (d.counters.mutatorWins | 0) + 1;
        if (r.stageId && !r.daily) {
          if (!d.mutatorClears) d.mutatorClears = {};
          d.mutatorClears[r.stageId] = Math.max(d.mutatorClears[r.stageId] | 0, muts.length);
        }
      }
    }

    var asc = (r.ascension | 0);
    var ascBonus = (typeof r.ascensionBonus === 'number' && r.ascensionBonus > 0) ? r.ascensionBonus : 0;
    if (asc > 0) {
      if (ascBonus > 0 && (r.won || mode === 'endless') && baseCoins > 0) {
        var ascExtra = Math.max(5, Math.floor(baseCoins * ascBonus / 5) * 5);
        breakdown.push({ label: 'Ascension NG+' + asc + ' (+' + Math.round(ascBonus * 100) + '%)', coins: ascExtra });
      }
      if (r.won) {
        if (r.stageId && !r.daily) {
          if (!d.ascensionClears) d.ascensionClears = {};
          d.ascensionClears[r.stageId] = Math.max(d.ascensionClears[r.stageId] | 0, asc);
        }
        d.counters.maxAscension = Math.max(d.counters.maxAscension | 0, asc);
      }
    }

    if (r.won && Array.isArray(r.synergiesTriggered) && r.synergiesTriggered.length > 0) {
      d.counters.synergyWins = (d.counters.synergyWins | 0) + 1;
    }
    d.counters.bestCombo = Math.max(d.counters.bestCombo | 0, r.maxCombo | 0);

    if (r.won && r.stageId && (mode === 'campaign' || mode === 'special') && +r.time > 0) {
      var b = d.stageProgress.best[r.stageId];
      if (!b || r.time < b.time) d.stageProgress.best[r.stageId] = { time: +r.time };
    }

    // Boss kills pay win or lose (not in the legacy classic mode, which has no coin economy).
    var bk = r.bossKills || {};
    if (mode !== 'classic') {
      Object.keys(R.bossKill || {}).forEach(function (type) {
        var k = Math.max(0, bk[type] | 0);
        if (k > 0) breakdown.push({ label: enemyName(type) + (k > 1 ? ' x' + k : ''), coins: k * ((R.bossKill || {})[type] || 0) });
      });
    }
    d.counters.monarchKills += Math.max(0, bk.monarch | 0);

    // Winter Festival presents: paid like boss kills, win or lose, up to a cap per match.
    if (mode !== 'classic' && BB.Stages.winterOn()) {
      var gifts = 0, giftCoins = 0, popped = r.popped || {};
      Object.keys(popped).forEach(function (type) {
        var each = (CFG().ENEMIES[type] || {}).coinReward, k = Math.max(0, popped[type] | 0);
        if (each) { gifts += k; giftCoins += each * k; }
      });
      if (giftCoins > 0) {
        // Presents share the daily paid-replay cap (one slot per match, none extra if the replay clear already paid): no farming.
        var pay1 = Math.min(P().WINTER_EVENT.giftCoinCap, giftCoins);
        if (!breakdown.some(function (x) { return x.label === 'Replay clear'; })) pay1 = replayLine(pay1, now).coins;
        breakdown.push({ label: 'Presents' + (gifts > 1 ? ' x' + gifts : '') + (pay1 ? '' : ' (daily limit reached)'), coins: pay1 });
      }
    }

    // Seed packets dropped by Gloomlings: kept win or lose.
    var gotSeeds = {};
    if (mode !== 'classic' && r.seeds) {
      G().CROPS.forEach(function (c) {
        var k = c.free ? 0 : Math.max(0, r.seeds[c.id] | 0);
        if (!k) return;
        gotSeeds[c.id] = k;
        d.coinGarden.seeds[c.id] = Math.min(999, (d.coinGarden.seeds[c.id] | 0) + k);
      });
    }

    applyTaskProgress(r, now);
    var firstBeaten = record(r, beatBefore);
    refreshCounters();
    var learned = learn(r, breakdown), gotRelic = relics().filter(function (x) { return x.stageId === r.stageId && r.won && !r.daily && d.specialClears[r.stageId] === 1; })[0];

    // Evolved forms this run unlocked or perfected. A new one is worn at once unless the sprout already wears another.
    var ranksNow = formRanks(), newForms = [];
    (P().FORMS || []).forEach(function (f) {
      if (ranksNow[f.id] <= ranksBefore[f.id]) return;
      newForms.push({ id: f.id, name: f.name, art: f.art, sprout: f.sprout, rank: ranksNow[f.id], label: f.labels[ranksNow[f.id] - 1] });
      if (!ranksBefore[f.id] && !d.forms[f.sprout]) d.forms[f.sprout] = f.id;
    });

    var earned = 0;
    breakdown.forEach(function (x) { earned += addCoins(x.coins); });
    // Achievements unlocked by this run (checked after coins land, so 'Coin hoard' sees the new balance).
    var newAch = checkAchievements(r, now);
    newAch.forEach(function (a) {
      var line = { label: 'Achievement: ' + a.title, coins: a.reward || 0, achievement: a.id };
      breakdown.push(line);
      earned += addCoins(line.coins);
    });

    if (!d.contracts) d.contracts = {};
    var completedContracts = [];
    (P().CONTRACTS || []).forEach(function (c) {
      if (d.contracts[c.id] && d.contracts[c.id].done) return;
      if (!contractMet(c.rule, r)) return;
      d.contracts[c.id] = { done: true, claimed: false };
      completedContracts.push({ id: c.id, title: c.title, reward: c.reward || 0 });
    });

    d.rewardedRuns.push(r.runId);
    if (d.rewardedRuns.length > MAX_RUNS) d.rewardedRuns.splice(0, d.rewardedRuns.length - MAX_RUNS);

    var starsEarned = r.won && r.stageId && !r.daily ? starsFor(r) : 0;
    if (r.stageId) {
      var hist = Array.isArray(d.runHistory) ? d.runHistory : (d.runHistory = []);
      var maxHist = P().RUN_HISTORY_MAX || 12;
      hist.unshift({
        runId: String(r.runId),
        stageId: String(r.stageId || 'classic'),
        stageName: String(r.stageName || stageName(r.stageId)),
        mode: String(mode || 'campaign'),
        won: !!r.won,
        time: Math.max(0, Math.round((r.time || 0) * 10) / 10),
        kills: r.kills | 0,
        waves: r.wavesSurvived | 0,
        stars: starsEarned | 0,
        seed: (r.seed >>> 0) || 0,
        mutators: muts.slice(0, 8),
        synergies: Array.isArray(r.synergiesTriggered) ? r.synergiesTriggered.slice(0, 8) : [],
        date: dayKey(now)
      });
      if (hist.length > maxHist) hist.length = maxHist;
    }

    var after = unlockedSet(), newly = [];
    Object.keys(after).forEach(function (id) { if (!before[id]) newly.push(id); });

    Meta.lastResult = {
      runId: r.runId, seed: (r.seed >>> 0) || 0, mode: mode, stageId: r.stageId, stageName: stageName(r.stageId), won: !!r.won,
      coinsEarned: earned, breakdown: breakdown, seeds: gotSeeds, newSprout: newSprout, newTool: newTool, newlyUnlockedStages: newly, newBest: newBest,
      time: +r.time || 0, waves: r.wavesSurvived | 0, maxCombo: r.maxCombo | 0, nextStageId: nextStageId(),
      stars: starsEarned, bestStars: (r.stageId && d.stars[r.stageId]) || 0,
      achievements: newAch.map(function (a) { return a.id; }), daily: r.daily || null,
      mutators: muts.slice(), mutatorBonus: mutBonus, ascension: asc, ascensionBonus: ascBonus, newForms: newForms, difficulty: r.difficulty || '',
      completedContracts: completedContracts, mastery: learned, relic: gotRelic || null, bossesBeaten: firstBeaten
    };
    commit('report');
    return Meta.lastResult;
  }

  function runHistory() {
    var h = S().runHistory;
    return Array.isArray(h) ? h.slice() : [];
  }

  function replayRunOptions(runId) {
    if (!runId) return null;
    var hist = S().runHistory;
    if (!Array.isArray(hist)) return null;
    var id = String(runId), entry = null;
    for (var i = 0; i < hist.length; i++) {
      if (hist[i] && hist[i].runId === id) { entry = hist[i]; break; }
    }
    if (!entry) return null;
    if (entry.mode !== 'classic' && !isStageUnlocked(entry.stageId)) return null;
    return {
      stageId: entry.stageId,
      seed: (entry.seed >>> 0) || 0,
      mutators: Array.isArray(entry.mutators) ? entry.mutators.slice() : []
    };
  }

  /* ------------------------------------------------------------------ Coin Garden */

  function G() { return P().GARDEN; }
  function cropDef(id) {
    var list = G().CROPS;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /**
   * A plot is { plantedAt, crop, stage }: plantedAt = when the CURRENT stage began (null = empty), stage = 0..STAGES-1.
   * Clock-rollback guard: a plantedAt in the future is reset to now. Returns true when something changed.
   */
  function guardPlots(now) {
    var plots = S().coinGarden.plots, changed = false;
    for (var i = 0; i < plots.length; i++) {
      if (plots[i].plantedAt != null && now < plots[i].plantedAt) { plots[i].plantedAt = now; changed = true; }
    }
    return changed;
  }

  /** state: EMPTY | GROWING | THIRSTY (water it to go on) | READY (sell it). remaining = seconds left in this stage. */
  function plotView(p, now) {
    var n = G().STAGES;
    if (p.plantedAt == null) return { state: 'EMPTY', progress: 0, remaining: 0, crop: null, stage: 0, stages: n, sell: 0 };
    var c = cropDef(p.crop) || G().CROPS[0], stage = p.stage | 0;
    var ms = c.growSeconds * 1000 / n, el = Math.max(0, now - p.plantedAt), done = el >= ms;
    return {
      state: !done ? 'GROWING' : (stage >= n - 1 ? 'READY' : 'THIRSTY'),
      progress: Math.min(1, (stage + Math.min(1, el / ms)) / n),
      remaining: done ? 0 : Math.ceil((ms - el) / 1000),
      crop: c.id, stage: stage, stages: n, sell: c.sell
    };
  }

  function garden(now) {
    now = nowMs(now);
    if (guardPlots(now)) BB.Save.write();
    var d = S();
    return {
      plots: d.coinGarden.plots.map(function (p) { return plotView(p, now); }),
      crops: G().CROPS.map(function (c) {
        var n = d.coinGarden.seeds[c.id] | 0;
        return { id: c.id, free: !!c.free, seeds: n, growSeconds: c.growSeconds, sell: c.sell, canPlant: !!c.free || n > 0,
          seedCost: c.seedCost || 0, canBuy: c.seedCost > 0 && d.coins >= c.seedCost };
      }),
      maxPlots: G().PLOTS + G().PLOT_COSTS.length,
      nextPlotCost: nextPlotCost() // null when every pot is bought
    };
  }

  function nextPlotCost() {
    var cost = G().PLOT_COSTS[S().coinGarden.plots.length - G().PLOTS];
    return cost == null ? null : cost;
  }

  /** Buys one more pot, for good. reasons: 'max' | 'coins' */
  function buyPlot() {
    var d = S(), cost = nextPlotCost();
    if (cost == null) return refuse('max');
    if (!(d.coins >= cost)) return refuse('coins');
    d.coins -= cost;
    d.coinGarden.plots.push({ plantedAt: null, crop: null, stage: 0 });
    commit('garden');
    return { ok: true, coins: -cost, reason: '' };
  }

  /** Buys one seed and plants it right away. Same reasons as plantGarden, plus 'coins'. */
  function buyAndPlant(i, cropId, now) {
    var p = plotAt(i), c = cropDef(cropId), d = S();
    if (!p) return refuse('bounds');
    if (!c || !(c.seedCost > 0)) return refuse('crop');
    if (p.plantedAt != null) return refuse('busy');
    if (!(d.coins >= c.seedCost)) return refuse('coins');
    d.coins -= c.seedCost;
    d.coinGarden.seeds[c.id] = (d.coinGarden.seeds[c.id] | 0) + 1;
    var res = plantGarden(i, cropId, now);
    res.coins = -c.seedCost;
    return res;
  }

  function plotAt(i) {
    var plots = S().coinGarden.plots;
    return Number.isInteger(i) && i >= 0 && i < plots.length ? plots[i] : null;
  }
  function refuse(reason) { return { ok: false, coins: 0, reason: reason }; }

  /** Plants one seed packet. cropId defaults to the free crop, which needs no packet. */
  function plantGarden(i, cropId, now) {
    now = nowMs(now);
    var p = plotAt(i), c = cropId == null ? G().CROPS[0] : cropDef(cropId), d = S();
    if (!p) return refuse('bounds');
    if (!c) return refuse('crop');
    if (p.plantedAt != null) return refuse('busy');
    if (!c.free) {
      var seeds = d.coinGarden.seeds;
      if (!(seeds[c.id] > 0)) return refuse('seeds');
      seeds[c.id] -= 1;
      if (!seeds[c.id]) delete seeds[c.id];
    }
    p.plantedAt = now; p.crop = c.id; p.stage = 0;
    commit('garden');
    return { ok: true, coins: 0, reason: '' };
  }

  /** Waters a thirsty crop: its next growth stage starts now. */
  function waterGarden(i, now) {
    now = nowMs(now);
    var p = plotAt(i);
    if (!p) return refuse('bounds');
    if (guardPlots(now)) BB.Save.write();
    var v = plotView(p, now);
    if (v.state !== 'THIRSTY') return refuse(v.state.toLowerCase());
    p.stage = v.stage + 1; p.plantedAt = now;
    commit('garden');
    return { ok: true, coins: 0, reason: '' };
  }

  /** Sells a full-grown crop and empties the plot. */
  function harvestGarden(i, now) {
    now = nowMs(now);
    var d = S(), p = plotAt(i);
    if (!p) return refuse('bounds');
    if (guardPlots(now)) BB.Save.write();
    var v = plotView(p, now);
    if (v.state !== 'READY') return refuse(v.state.toLowerCase());
    p.plantedAt = null; p.crop = null; p.stage = 0;
    d.counters.gardenHarvests += 1;
    var paid = addCoins(v.sell);
    grantLooseAchievements(now);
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

  function settings() {
    var se = S().settings, o = {};
    for (var k in se) o[k] = se[k];
    return o;
  }

  function setting(k) { var se = S().settings; return se ? se[k] : undefined; }

  /** Validated settings write. Volumes clamp to 0..1; flags are booleans. 'muted' goes through setMuted. */
  function setSetting(k, v) {
    var d = S(), defs = BB.Save.SETTINGS_DEFAULTS || {};
    if (!Object.prototype.hasOwnProperty.call(defs, k)) return false;
    if (k === 'muted') { setMuted(v); return true; }
    if (typeof defs[k] === 'number') {
      v = +v;
      if (!isFinite(v)) return false;
      v = Math.max(0, Math.min(1, v));
    } else v = !!v;
    d.settings[k] = v;
    BB.Save.write();
    applyAudioSettings();
    emitChange('settings');
    return true;
  }

  function applyAudioSettings() {
    var A = BB.Audio, se = S().settings;
    if (!A) return;
    try {
      if (typeof A.setMusicVolume === 'function') A.setMusicVolume(se.musicVol);
      if (typeof A.setSfxVolume === 'function') A.setSfxVolume(se.sfxVol);
    } catch (e) { /* audio is optional */ }
  }

  /** Wipe all progress (Settings > Reset save). The old save is kept in 'bb.save.bak'. */
  function resetSave() {
    try { BB.Save.write(); if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(BB.Save.BACKUP_KEY, JSON.stringify(S())); } catch (e) { /* */ }
    var keepMuted = !!S().settings.muted;
    BB.Save.reset();
    S().settings.muted = keepMuted;
    ensureDaily();
    refreshCounters();
    Meta.lastResult = null;
    commit('reset');
    return true;
  }

  /* ------------------------------------------------------------------ API */

  var Meta = {
    lastResult: null,

    recentAchievements: [], // ids granted since the HUD last called takeAchievements()

    init: function (now) {
      BB.Save.load();
      ensureDaily(now);
      refreshCounters();
      BB.Save.write();
      applyAudioSettings();
      // Another tab wrote the save: reload it here so the two tabs never overwrite each other's coins.
      if (!syncing && typeof BB.Save.watch === 'function') {
        syncing = true;
        BB.Save.watch(function () { refreshCounters(); applyAudioSettings(); emitChange('sync'); });
      }
      emitChange('init');
      return Meta;
    },

    takeAchievements: function () { var l = Meta.recentAchievements; Meta.recentAchievements = []; return l; },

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
    eventStages: eventStages,
    stage: function (id) {
      var l = stageList();
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    isStageUnlocked: isStageUnlocked,
    mutators: mutators,
    synergies: function () { return (P().SYNERGIES || []).slice(); },
    startOptions: function (id, opts) {
      if (!id || !isStageUnlocked(id)) return null;
      var out = { stageId: id };
      if (opts && Array.isArray(opts.mutators) && opts.mutators.length) out.mutators = opts.mutators.slice();
      if (opts && (opts.ascension | 0) > 0) out.ascension = opts.ascension | 0;
      var diff = opts && find(difficulties(id), opts.difficulty);
      if (diff && diff.open) out.difficulty = diff.id;
      if (opts && opts.seed != null) {
        if (typeof opts.seed === 'number' && isFinite(opts.seed)) {
          out.seed = opts.seed >>> 0;
        } else if (typeof opts.seed === 'string') {
          var trimmed = opts.seed.trim();
          if (trimmed.length > 0) out.seed = hashStr(trimmed);
        }
      }
      return out;
    },

    forms: forms,
    loadout: loadout,
    toggleLoadout: toggleLoadout,
    stageTeam: stageTeam,
    toggleStageSprout: toggleStageSprout,
    resetStageSprouts: resetStageSprouts,
    wearForm: wearForm,
    collection: collection,
    seenEnemies: seenEnemies,
    mastery: mastery,
    setLook: setLook,
    lookOf: lookOf,
    museum: museum,
    bossCodex: bossCodex,
    difficulties: difficulties,

    upgradeInfo: upgradeInfo,
    buyUpgrade: buyUpgrade,
    refundAll: refundAll,
    canRefund: canRefund,

    tasks: tasks,
    claimTask: claimTask,

    garden: garden,
    plantGarden: plantGarden,
    buyPlot: buyPlot,
    buyStage: buyStage,
    buyAndPlant: buyAndPlant,
    waterGarden: waterGarden,
    harvestGarden: harvestGarden,

    endlessBest: function () { return S().endlessBest.map(function (x) { return { time: x.time, waves: x.waves, date: x.date }; }); },
    runHistory: runHistory,
    replayRunOptions: replayRunOptions,

    applyReport: applyReport,

    setMuted: setMuted,
    isMuted: isMuted,

    settings: settings,
    setting: setting,
    setSetting: setSetting,
    resetSave: resetSave,

    starsFor: starsFor,
    stars: function (id) { return (S().stars[id] | 0); },
    replaysLeft: replaysLeft,

    achievements: achievements,
    checkAchievements: function (now) { var ch = grantLooseAchievements(now); if (ch) commit('achievement'); return ch; },

    contracts: contracts,
    claimContract: claimContract,

    daily: dailyInfo,
    dailyStartOptions: dailyStartOptions,
    sandboxStartOptions: sandboxStartOptions,

    exportCode: exportCode,
    importCode: importCode
  };

  BB.Meta = Meta;
})();
