/* Bloom Brigade — BB.Stages: stage definitions -> match rules. Pure functions, DOM-free. (Lane A)
 *
 *   BB.Stages.get(stageId)            -> stage def (campaign | special | synthetic 'endless' | synthetic 'classic') | null
 *   BB.Stages.campaign / .specials    arrays from BB.PROG
 *   BB.Stages.buildRules(stageId, save) -> rules (see docs/META.md). Unknown / missing id -> 'classic' rules.
 *   BB.Stages.endlessWave(n, rules)   -> deterministic Endless wave n (1-based)
 *   BB.Stages.classicRules()          -> the 'classic' rules (old CFG.WAVES level, every sprout, no upgrades)
 *   BB.Stages.scaleEnemy(stats, n)    -> scaled copy of one enemy stat block for stage level n
 *
 * Every rules object is a DEEP COPY: nothing in it aliases BB.CFG or BB.PROG, so entities may not mutate CFG through it.
 *
 * Additions to docs/META.md (extra rules fields): kind ('campaign'|'special'|'endless'|'classic'), number (campaign 1..N),
 * badge, desc, enemyTypes (the stage roster, for HUD/menu), seed (Endless RNG seed).
 * Stage types (PROG.STAGE_TYPES) add: conveyor {every, first, max, start, mix} | null, columnPlant, waveDew, noSkyDew, noWeather.
 * laneSpeed [multiplier per lane] | null (moving walkways) and oddSizes {min, max} | null (random foe size) likewise.
 * ambush {fromWave} | null (water walkers surface inside the pool), chimneysBlock (ground types avoid lanes with a chimney ahead)
 * and skyDew.total (sky drops per match, 0 = no limit). Campaign stages have modifierIds instead of rules: always read rulesOf(def).
 * BB.Stages.categoryOf(def) -> PROG.STAGE_CATEGORIES id; milestoneOf(n) -> stage 1 and every 5th; waveTiers(def) -> ['easy'|'mid'|'final'].
 * Stage data may also set rules.ban [sprout ids], rules.cooldownMult and rules.foeMods {hp, armor, speed, scale} (bosses exempt).
 * Challenge stages (js/challenges.js) add: poison, cold, moon, rush, gaps, links, platform (null when unused), theme ('' or the type id),
 * give [extra cards], summons {boss: enemy type}. buildRules(id, save, {difficulty}) applies stage.tuning; rules.difficulty names the one used.
 * BB.Stages.formRank(form, save) -> 0 locked | 1 unlocked | 2 perfected; ratingOf(def) -> 1..5; starTotal(save).
 * Endless wave entries carry: endless:true, number (1-based), boss (elite wave), mult {hp, armor, speed} (applied to normal
 * enemies at spawn by game.js) and bossMult {hp, armor, speed} (applied to the Elite Monarch).
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  function C() { return BB.CFG; }
  function P() { return BB.PROG || {}; }

  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === 'object') {
      var o = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = clone(v[k]);
      return o;
    }
    return v;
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

  function campaign() { return P().CAMPAIGN || []; }
  function specials() { return P().SPECIALS || []; }
  function winterOn() { var W = P().WINTER_EVENT; return !!(W && W.active === true); }
  /** Event stages, listed apart from the specials; none while the event is off. */
  function events() { return winterOn() ? P().WINTER_EVENT.STAGES || [] : []; }
  function isEventStage(id) { var W = P().WINTER_EVENT; return ((W && W.STAGES) || []).some(function (s) { return s.id === id; }); }
  /** False for a Gloomling of an event that is off (hidden from the almanac and collection). */
  function enemyOn(id) { var e = C().ENEMIES[id]; return !!e && (e.event !== 'winter' || winterOn()); }
  function endlessId() { var E = P().ENDLESS; return (E && E.id) || 'endless'; }
  function sandboxId() { var S = P().SANDBOX; return (S && S.id) || 'sandbox'; }

  function endlessDef() {
    var E = P().ENDLESS || {};
    return { id: endlessId(), name: E.name || 'Endless Survival', kind: 'endless', level: 1, boss: 'eliteMonarch',
      badge: 'Survival', desc: 'Hold out as long as you can. Waves never stop and grow tougher.', rules: {}, waves: null };
  }

  function sandboxDef() {
    var S = P().SANDBOX || {};
    return {
      id: sandboxId(),
      name: S.name || 'Garden Sandbox',
      kind: 'sandbox',
      level: 6,
      boss: 'monarch',
      badge: 'Sandbox',
      desc: S.desc || 'Test builds, synergies, and boss counters freely with 9,999 Dew and on-demand enemy spawners.',
      rules: { startDew: S.startDew || 9999 },
      waves: null
    };
  }

  function classicDef() {
    return { id: 'classic', name: 'Classic Lawn', kind: 'classic', level: 1, boss: null, badge: '', desc: '', rules: {} };
  }

  function get(stageId) {
    if (!stageId) return null;
    var i, list = campaign();
    for (i = 0; i < list.length; i++) if (list[i].id === stageId) return list[i];
    list = specials().concat(events());
    for (i = 0; i < list.length; i++) if (list[i].id === stageId) return list[i];
    if (stageId === endlessId()) return endlessDef();
    if (stageId === sandboxId()) return sandboxDef();
    if (stageId === 'classic') return classicDef();
    return null;
  }

  function kindOf(stageId) {
    var i;
    for (i = 0; i < campaign().length; i++) if (campaign()[i].id === stageId) return 'campaign';
    var sp = specials().concat(events());
    for (i = 0; i < sp.length; i++) if (sp[i].id === stageId) return 'special';
    if (stageId === endlessId()) return 'endless';
    if (stageId === sandboxId()) return 'sandbox';
    return 'classic';
  }

  /** A stage's full rules: its modifiers merged in order, then its own rules. Always a fresh copy. */
  function rulesOf(def) {
    var out = {}, mods = P().MODIFIERS || [];
    function add(r) { r = clone(r || {}); for (var k in r) out[k] = r[k]; }
    ((def && def.modifierIds) || []).forEach(function (id) {
      mods.forEach(function (m) { if (m.id === id) add(m.rules); });
    });
    add(def && def.rules);
    return out;
  }

  function categoryOf(def) {
    if (!def) return 'sandbox';
    var kind = kindOf(def.id);
    if (kind === 'campaign') return 'normal';
    if (kind !== 'special') return 'sandbox';
    if (def.event) return def.event;
    var t = (P().STAGE_TYPES || []).filter(function (x) { return x.id === def.type; })[0];
    return (t && t.category) || 'special';
  }

  function milestoneOf(number) { return number === 1 || (number > 0 && number % 5 === 0); }

  /** Pacing tier of each wave: the first half is easy, then mid, and the last wave is final. */
  function waveTiers(def) {
    var n = ((def && def.waves) || []).length;
    return ((def && def.waves) || []).map(function (w, i) { return i === n - 1 ? 'final' : i < (n - 1) / 2 ? 'easy' : 'mid'; });
  }

  /* ------------------------------------------------------------------ stat building */

  function scaleEnemy(stats, n) {
    var s = clone(stats);
    if (!s || s.boss) return s;
    var S = P().SCALING || { HP_PER_LEVEL: 0.12, ARMOR_PER_LEVEL: 0.10, SPEED_PER_LEVEL: 0.03, SPEED_MAX_MULT: 1.2 };
    n = Math.max(1, n | 0);
    var hpM = 1 + S.HP_PER_LEVEL * (n - 1);
    var arM = 1 + S.ARMOR_PER_LEVEL * (n - 1);
    var spM = Math.min(S.SPEED_MAX_MULT, 1 + S.SPEED_PER_LEVEL * (n - 1));
    if (typeof s.hp === 'number') s.hp = Math.round(s.hp * hpM);
    if (s.armor && typeof s.armor.hp === 'number') s.armor.hp = Math.round(s.armor.hp * arM);
    if (typeof s.speed === 'number') s.speed = s.speed * spM;
    if (typeof s.speedAfterLeap === 'number') s.speedAfterLeap = s.speedAfterLeap * spM;
    if (typeof s.groundSpeed === 'number') s.groundSpeed = s.groundSpeed * spM;
    return s;
  }

  function starTotal(save) {
    var n = 0, st = (save && save.stars) || {};
    for (var k in st) if (!isEventStage(k)) n += st[k] | 0; // event stars unlock nothing and count towards no total
    return n;
  }

  /** 0 = locked, 1 = unlocked, 2 = perfected. Worked out from clears, stars and tiers, so there is nothing extra to save. */
  function formRank(form, save) {
    if (!form || !save) return 0;
    var u = form.unlock || {};
    if (u.stage) return !(save.specialClears && save.specialClears[u.stage] > 0) ? 0 : (save.stars && save.stars[u.stage] >= 3) ? 2 : 1;
    if (!u.stars || starTotal(save) < u.stars || (save.unlockedSprouts || []).indexOf(form.sprout) < 0) return 0;
    return save.upgrades && save.upgrades[form.sprout] >= 3 ? 2 : 1;
  }

  /** Lays the chosen evolved forms (save.forms) over the upgraded stats. */
  function applyForms(defs, save) {
    var worn = (save && save.forms) || {};
    (P().FORMS || []).forEach(function (f) {
      var rank = worn[f.sprout] === f.id ? formRank(f, save) : 0, s = defs[f.sprout];
      if (!rank || !s) return;
      var over = f.ranks[rank - 1];
      for (var k in over) s[k] = clone(over[k]);
      s.form = f.id; s.formRank = rank; s.art = f.art;
    });
  }

  /** Menu difficulty, 1 to 5. */
  function ratingOf(def) {
    if (!def) return 1;
    var bosses = bossList(def).length;
    return def.rating || Math.max(1, Math.min(5, Math.round(((def.level | 0) + (bosses > 1 ? bosses : 0)) / 2.5)));
  }

  function difficultyOf(def, id) {
    if (!def || !def.tuning) return null;
    var list = P().DIFFICULTIES || [], std = null;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; if (list[i].id === 'standard') std = list[i]; }
    return std;
  }

  /** Tuning over rules: objects merge field by field, everything else is replaced. */
  function mergeInto(base, over) {
    for (var k in over) {
      var v = over[k], b = base[k];
      if (v && b && typeof v === 'object' && typeof b === 'object' && !Array.isArray(v)) mergeInto(b, v);
      else base[k] = clone(v);
    }
    return base;
  }

  function buildDefenders(upgrades) {
    var CF = C(), UP = P().UPGRADES || {}, out = {}, tiers = {};
    Object.keys(CF.DEFENDERS).forEach(function (id) {
      var s = clone(CF.DEFENDERS[id]);
      var tier = upgrades ? Math.max(0, Math.min(3, upgrades[id] | 0)) : 0;
      var u = UP[id];
      if (tier > 0 && u && u.tiers && u.tiers[tier - 1]) {
        var over = u.tiers[tier - 1];
        for (var k in over) if (Object.prototype.hasOwnProperty.call(over, k)) s[k] = clone(over[k]);
      } else {
        tier = 0; // no data for that tier: behave as un-upgraded
      }
      if (id === 'frostThistle') {
        if (s.slowMult == null) s.slowMult = CF.SLOW_MOVE_MULT;
        if (s.slowDuration == null) s.slowDuration = CF.SLOW_DURATION;
      }
      s.tier = tier;
      out[id] = s;
      tiers[id] = tier;
    });
    return { defenders: out, tiers: tiers };
  }

  function buildEnemies(level) {
    var CF = C(), out = {};
    Object.keys(CF.ENEMIES).forEach(function (id) { out[id] = scaleEnemy(CF.ENEMIES[id], level); });
    return out;
  }

  function orderedSprouts(list) {
    var CF = C(), have = {};
    (list || []).forEach(function (id) { have[id] = true; });
    return CF.CARD_ORDER.filter(function (id) { return have[id] && CF.DEFENDERS[id]; });
  }

  /** The sprouts taken into special stages, Endless and the like: the player's pick (save.loadout), or the first LOADOUT_MAX unlocked ones. */
  function loadout(save) {
    var max = C().LOADOUT_MAX, have = orderedSprouts((save && save.unlockedSprouts) || ['dewbloom', 'pipPod']);
    var pick = ((save && save.loadout) || []).filter(function (id, i, a) { return have.indexOf(id) >= 0 && a.indexOf(id) === i; }).slice(0, max);
    return pick.length ? orderedSprouts(pick) : have.slice(0, max);
  }

  /** A campaign stage's sprouts: its own list, or on a `picker` stage the player's saved team (save.stageSprouts[id]). */
  function stageSprouts(def, save) {
    var CF = C(), own = ((def && def.sprouts) || []).filter(function (id) { return !!CF.DEFENDERS[id]; });
    var saved = def && def.picker && save && save.stageSprouts && save.stageSprouts[def.id];
    if (!Array.isArray(saved)) return own;
    var have = save.unlockedSprouts || [];
    var pick = orderedSprouts(saved.filter(function (id) { return have.indexOf(id) >= 0 || own.indexOf(id) >= 0; })).slice(0, CF.LOADOUT_MAX);
    return pick.length ? pick : own;
  }

  function lanesFrom(r) {
    var rows = C().ROWS, out = [], i;
    for (i = 0; i < rows; i++) out.push(true);
    if (r && Array.isArray(r.lanesOpen)) {
      for (i = 0; i < rows; i++) out[i] = r.lanesOpen[i] !== false;
    }
    if (out.indexOf(true) < 0) for (i = 0; i < rows; i++) out[i] = true; // never zero open lanes
    return out;
  }

  function blockedFrom(r) {
    var CF = C(), out = [], seen = {};
    if (r && Array.isArray(r.blocked)) {
      r.blocked.forEach(function (t) {
        if (!Array.isArray(t)) return;
        var row = t[0], col = t[1];
        if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row >= CF.ROWS || col < 0 || col >= CF.COLS) return;
        var k = row + ',' + col;
        if (seen[k]) return;
        seen[k] = true;
        out.push([row, col]);
      });
    }
    return out;
  }

  function waterFrom(r) {
    var CF = C(), out = [], seen = {};
    if (!r || !r.water) return out;
    function add(row, col) {
      if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row >= CF.ROWS || col < 0 || col >= CF.COLS) return;
      var k = row + ',' + col;
      if (seen[k]) return;
      seen[k] = true;
      out.push([row, col]);
    }
    if (Array.isArray(r.water)) {
      r.water.forEach(function (t) {
        if (Array.isArray(t)) add(t[0], t[1]);
      });
    } else if (typeof r.water === 'object' && Array.isArray(r.water.rows) && Array.isArray(r.water.cols)) {
      r.water.rows.forEach(function (row) {
        r.water.cols.forEach(function (col) {
          add(row, col);
        });
      });
    }
    return out;
  }

  function normalizeSeed(raw) {
    if (typeof raw === 'number' && isFinite(raw)) return (raw >>> 0);
    if (typeof raw === 'string') {
      var s = raw.trim();
      if (!s) return null;
      return hashStr(s);
    }
    return null;
  }

  function skyFrom(r) {
    var CF = C();
    r = r || {};
    var min = r.skyDewMin != null ? r.skyDewMin : (CF.SKY_DEW_MIN != null ? CF.SKY_DEW_MIN : 3.0);
    var max = r.skyDewMax != null ? r.skyDewMax : (CF.SKY_DEW_MAX != null ? CF.SKY_DEW_MAX : 4.0);
    if (max < min) max = min;
    return {
      first: r.skyDewFirst != null ? r.skyDewFirst : (CF.SKY_DEW_FIRST != null ? CF.SKY_DEW_FIRST : 3.5),
      min: min,
      max: max,
      maxActive: r.skyDewMaxActive != null ? r.skyDewMaxActive : (CF.SKY_DEW_MAX_ACTIVE != null ? CF.SKY_DEW_MAX_ACTIVE : 6),
      value: r.skyDewValue != null ? r.skyDewValue : (CF.SKY_DEW_VALUE != null ? CF.SKY_DEW_VALUE : 10),
      total: r.skyDewTotal | 0
    };
  }

  function conveyorFrom(r) {
    if (!r || !r.conveyor) return null;
    var cv = clone(r.conveyor), DEF = C().DEFENDERS, mix = {};
    for (var id in cv.mix) if (DEF[id] && cv.mix[id] > 0) mix[id] = cv.mix[id];
    return { every: cv.every || 6, first: cv.first != null ? cv.first : 1, max: Math.min(8, cv.max || 8),
      start: (cv.start || []).filter(function (s) { return !!DEF[s]; }), mix: mix };
  }

  function applyFoeMods(enemies, m) {
    if (!m) return enemies;
    Object.keys(enemies).forEach(function (id) {
      var e = enemies[id];
      if (e.boss) return;
      e.hp = Math.round(e.hp * (m.hp || 1));
      if (e.armor) e.armor.hp = Math.round(e.armor.hp * (m.armor || m.hp || 1));
      ['speed', 'speedAfterLeap', 'groundSpeed'].forEach(function (k) { if (e[k]) e[k] *= m.speed || 1; });
      e.scale = (e.scale || 1) * (m.scale || 1);
    });
    return enemies;
  }

  /** rules.fog = {fromCol}: columns >= fromCol are hidden under fog (render only; Lumen Bulbs light it). */
  function fogFrom(r) {
    var CF = C();
    if (!r || !r.fog) return null;
    var c = r.fog.fromCol | 0;
    if (c <= 0 || c >= CF.COLS) return null;
    return { fromCol: c };
  }

  /**
   * Daily Challenge twist, applied to a freshly built rules object (mutates and returns it).
   * mod: one of PROG.DAILY_CHALLENGE.modifiers ids ('tough' | 'fast' | 'dry' | 'rich' | 'fog').
   */
  function applyDaily(rules, mod, day) {
    if (!rules) return rules;
    var CF = C();
    function each(fn) { Object.keys(rules.enemies || {}).forEach(function (id) { if (!rules.enemies[id].boss) fn(rules.enemies[id]); }); }
    if (mod === 'tough') each(function (e) { e.hp = Math.round(e.hp * 1.25); if (e.armor) e.armor.hp = Math.round(e.armor.hp * 1.25); });
    else if (mod === 'fast') each(function (e) { e.speed *= 1.15; if (e.speedAfterLeap) e.speedAfterLeap *= 1.15; if (e.groundSpeed) e.groundSpeed *= 1.15; });
    else if (mod === 'dry') { rules.skyDew.min *= 1.6; rules.skyDew.max *= 1.6; }
    else if (mod === 'rich') { rules.startDew = 200; each(function (e) { e.hp = Math.round(e.hp * 1.15); }); }
    else if (mod === 'fog') rules.fog = { fromCol: Math.max(3, Math.min(CF.COLS - 1, rules.fog ? Math.min(rules.fog.fromCol, 4) : 4)) };
    rules.daily = { day: day || '', modifier: mod || null };
    rules.category = 'sandbox';
    return rules;
  }

  /**
   * Optional stage mutators, applied to a freshly built rules object (mutates and returns it).
   * mutatorIds: array of ids from PROG.MUTATORS (deduplicated; unknown ids ignored).
   */
  function applyMutators(rules, mutatorIds) {
    if (!rules) return rules;
    var defs = P().MUTATORS || [];
    var byId = {};
    defs.forEach(function (m) { if (m && m.id) byId[m.id] = m; });

    var validIds = [], seen = {}, bonus = 0;
    if (Array.isArray(mutatorIds)) {
      mutatorIds.forEach(function (id) {
        if (typeof id !== 'string' || seen[id] || !byId[id]) return;
        seen[id] = true;
        validIds.push(id);
        if (typeof byId[id].coinBonus === 'number') bonus += byId[id].coinBonus;
      });
    }

    rules.mutators = validIds;
    rules.mutatorBonus = Math.round(bonus * 100) / 100;

    function each(fn) {
      Object.keys(rules.enemies || {}).forEach(function (id) {
        if (!rules.enemies[id].boss) fn(rules.enemies[id]);
      });
    }

    validIds.forEach(function (id) {
      if (id === 'ironRoots') {
        each(function (e) {
          e.hp = Math.round(e.hp * 1.3);
          if (e.armor) e.armor.hp = Math.round(e.armor.hp * 1.3);
        });
      } else if (id === 'swiftStride') {
        each(function (e) {
          e.speed *= 1.2;
          if (e.speedAfterLeap) e.speedAfterLeap *= 1.2;
          if (e.groundSpeed) e.groundSpeed *= 1.2;
        });
      } else if (id === 'scarceSky') {
        if (rules.skyDew) {
          rules.skyDew.min *= 1.5;
          rules.skyDew.max *= 1.5;
          rules.skyDew.first *= 1.5;
        }
        // stages without sky dew lose some of their own supply instead, so the bonus is still earned
        if (rules.conveyor) rules.conveyor.every *= 1.25;
        if (rules.waveDew) { rules.startDew = Math.round(rules.startDew * 0.8 / 25) * 25; rules.waveDew = Math.round(rules.waveDew * 0.8 / 25) * 25; }
      } else if (id === 'glassHouse') {
        rules.noGuards = true;
      } else if (id === 'overbloom') {
        rules.wildWeather = true;
      }
    });

    return rules;
  }

  /**
   * Ascension tier (NG+1..NG+5), applied to a freshly built rules object (mutates and returns it).
   */
  function applyAscension(rules, tier) {
    if (!rules) return rules;
    var A = P().ASCENSION || {};
    var t = Math.max(0, Math.min(A.maxTier || 5, tier | 0));
    rules.ascension = t;
    rules.ascensionBonus = Math.round(t * (A.coinBonusPerTier || 0.20) * 100) / 100;
    if (t <= 0) return rules;

    var hpM = 1 + (A.hpPerTier || 0.15) * t;
    var bossHpM = 1 + (A.bossHpPerTier || 0.15) * t;
    var arM = 1 + (A.armorPerTier || 0.12) * t;
    var spM = Math.min(A.speedMaxMult || 1.25, 1 + (A.speedPerTier || 0.04) * t);

    Object.keys(rules.enemies || {}).forEach(function (id) {
      var e = rules.enemies[id];
      if (!e) return;
      if (e.boss) {
        e.hp = Math.round(e.hp * bossHpM);
        if (e.armor) e.armor.hp = Math.round(e.armor.hp * arM);
      } else {
        e.hp = Math.round(e.hp * hpM);
        if (e.armor) e.armor.hp = Math.round(e.armor.hp * arM);
        if (typeof e.speed === 'number') e.speed *= spM;
        if (typeof e.speedAfterLeap === 'number') e.speedAfterLeap *= spM;
        if (typeof e.groundSpeed === 'number') e.groundSpeed *= spM;
      }
    });

    return rules;
  }

  function stageEnemyTypes(def, waves) {
    if (def && Array.isArray(def.enemies)) return def.enemies.slice();
    var seen = {}, out = [];
    (waves || []).forEach(function (w) {
      (w.enemies || []).forEach(function (t) { if (!seen[t]) { seen[t] = true; out.push(t); } });
    });
    return out;
  }

  function classicRules() {
    var CF = C();
    var d = buildDefenders(null);
    var waves = clone(CF.WAVES || []);
    return {
      mode: 'classic', kind: 'classic', stageId: 'classic', stageName: 'Classic Lawn', level: 1, number: 0,
      badge: '', desc: '',
      cardOrder: CF.CARD_ORDER.slice(0, CF.LOADOUT_MAX),
      defenders: d.defenders,
      enemies: buildEnemies(1),
      waves: waves,
      lanesOpen: lanesFrom(null),
      blocked: [],
      water: [],
      roof: false,
      current: 1,
      skyDew: skyFrom(null),
      dusk: false,
      boss: null,
      mutators: [],
      mutatorBonus: 0,
      ascension: 0,
      ascensionBonus: 0,
      noGuards: false,
      wildWeather: false,
      sandbox: false,
      upgrades: d.tiers,
      enemyTypes: stageEnemyTypes(null, waves),
      seed: CF.RNG_SEED
    };
  }

  function buildRules(stageId, save, opts) {
    var kind = stageId ? kindOf(stageId) : 'classic';
    var def = stageId ? get(stageId) : null;
    var customSeed = normalizeSeed((opts && opts.seed != null) ? opts.seed : (save && save.seed != null ? save.seed : null));
    if (kind === 'classic' || !def) {
      var cr = classicRules();
      if (customSeed != null) cr.seed = customSeed;
      return cr;
    }

    var CF = C();
    var upgrades = save && save.upgrades ? save.upgrades : null;
    var d = buildDefenders(upgrades);
    var level = Math.max(1, def.level | 0);
    var r = rulesOf(def);
    var diff = difficultyOf(def, opts && opts.difficulty);
    var tune = (diff && def.tuning[diff.id]) || {};
    mergeInto(r, tune.rules);
    if (tune.foe) r.foeMods = mergeInto({ hp: tune.foe }, r.foeMods);
    applyForms(d.defenders, save);
    var water = waterFrom(r);
    var roof = !!r.roof;
    var current = (r && typeof r.current === 'number') ? r.current : 1;

    var cardOrder;
    if (kind === 'campaign') cardOrder = stageSprouts(def, save);
    else if (kind === 'sandbox') cardOrder = orderedSprouts((save && save.unlockedSprouts) || ['dewbloom', 'pipPod']);
    else cardOrder = loadout(save);
    var conveyor = conveyorFrom(r);
    if (conveyor) cardOrder = CF.CARD_ORDER.filter(function (id) { return !!conveyor.mix[id]; }); // the belt brings its own sprouts
    if (Array.isArray(r.ban)) cardOrder = cardOrder.filter(function (id) { return r.ban.indexOf(id) < 0; });
    if (kind === 'sandbox') {
      Object.keys(d.defenders).forEach(function (id) {
        var s = d.defenders[id];
        s.cooldown = 0.25;
        s.initialCooldown = 0;
      });
    } else if (typeof r.cooldownMult === 'number') Object.keys(d.defenders).forEach(function (id) {
      var s = d.defenders[id];
      s.cooldown *= r.cooldownMult;
      s.initialCooldown = (s.initialCooldown || 0) * r.cooldownMult;
    });
    if (!cardOrder.length) cardOrder = Array.isArray(r.ban) ? ['pipPod'] : ['dewbloom', 'pipPod'];

    if (water.length > 0) {
      ['lilyRaft', 'reedLancer'].forEach(function (id) {
        if (CF.DEFENDERS[id] && cardOrder.indexOf(id) < 0) cardOrder.push(id);
      });
    }
    if (roof && CF.DEFENDERS.planterPot && cardOrder.indexOf('planterPot') < 0) {
      cardOrder.push('planterPot');
    }
    (r.give || []).forEach(function (id) { if (CF.DEFENDERS[id] && cardOrder.indexOf(id) < 0) cardOrder.push(id); });

    var displayTiers = {};
    cardOrder.forEach(function (id) { displayTiers[id] = d.tiers[id] || 0; });

    var waves = (kind === 'endless' || kind === 'sandbox') ? null : clone(def.waves || []);
    if (tune.boss && waves) waves.forEach(function (w) {
      if (!w.boss) return;
      var m = w.bossMult || {};
      w.bossMult = { hp: (m.hp || 1) * tune.boss, armor: (m.armor || 1) * tune.boss };
    });
    var enemies = applyFoeMods(buildEnemies(level), r.foeMods);
    for (var bossId in r.summons) if (enemies[bossId]) enemies[bossId].summonType = r.summons[bossId];
    var category = categoryOf(def);
    var number = kind === 'campaign' ? campaign().indexOf(def) + 1 : 0;

    var E = P().ENDLESS || {};
    var S = P().SANDBOX || {};
    return {
      mode: kind, kind: kind, category: category, type: def.type || '', theme: category === 'challenge' || category === 'expedition' ? def.type : (r.theme || ''), difficulty: diff ? diff.id : '', stageId: def.id, stageName: def.name, level: level, number: number,
      badge: def.badge || (def.boss ? 'Boss' : ''), desc: def.desc || '',
      cardOrder: cardOrder,
      defenders: d.defenders,
      enemies: enemies,
      waves: waves,
      conveyor: conveyor,
      columnPlant: !!(conveyor && r.columnPlant),
      waveDew: r.waveDew | 0,
      noSkyDew: !!(conveyor || r.noSkyDew),
      noWeather: !!r.noWeather,
      laneSpeed: Array.isArray(r.laneSpeed) ? r.laneSpeed.slice() : null,
      oddSizes: r.oddSizes ? { min: r.oddSizes.min, max: r.oddSizes.max } : null,
      ambush: r.ambush ? { fromWave: r.ambush.fromWave | 0 } : null,
      chimneysBlock: !!r.chimneysBlock,
      poison: r.poison || null,
      cold: r.cold || null,
      moon: r.moon || null,
      rush: r.rush || null,
      wells: r.wells || null,
      shardfall: r.shardfall || null,
      vents: r.vents || null,
      ash: r.ash || null,
      eclipse: r.eclipse || null,
      gates: r.gates || null,
      stars: r.stars || null,
      wormholes: r.wormholes || null,
      tools: r.tools || null,
      gaps: r.gaps || null,
      links: r.links || null,
      platform: r.platform || null,
      objective: r.objective || null,
      lanesOpen: lanesFrom(r),
      blocked: blockedFrom(r).concat(r.gates ? r.gates.tiles.map(function (t) { return t.slice(); }) : []).concat(r.wormholes ? r.wormholes.pairs.reduce(function (l, p) { return l.concat([p[0].slice(), p[1].slice()]); }, []) : []), // nothing grows on a gate or a wormhole
      water: water,
      roof: roof,
      current: current,
      skyDew: skyFrom(r),
      dusk: !!r.dusk,
      fog: fogFrom(r),
      startDew: kind === 'sandbox' ? (S.startDew || 9999) : (typeof r.startDew === 'number' ? r.startDew : null),
      boss: def.boss || null,
      mutators: [],
      mutatorBonus: 0,
      ascension: 0,
      ascensionBonus: 0,
      noGuards: false,
      wildWeather: !!r.wildWeather,
      sandbox: kind === 'sandbox',
      upgrades: displayTiers,
      enemyTypes: kind === 'endless'
        ? (E.pool || []).map(function (p) { return p.id; })
            .concat((E.pool || []).some(function (p) { return p.id === 'splitter'; }) ? ['dropling'] : [])
            .concat(['eliteMonarch'])
        : kind === 'sandbox'
          ? (S.spawnPresets || ['gloomling', 'potted', 'hopper', 'shielded', 'monarch']).slice()
          : stageEnemyTypes(def, waves).concat(r.gates ? r.gates.types : []).filter(function (t, i, all) { return all.indexOf(t) === i; }),
      seed: customSeed != null ? customSeed : (kind === 'endless' ? hashStr('bb-endless') : (kind === 'sandbox' ? hashStr('bb-sandbox') : CF.RNG_SEED))
    };
  }

  /* ------------------------------------------------------------------ endless */

  function endlessWave(n, rules) {
    var E = P().ENDLESS || {};
    n = Math.max(1, Math.floor(+n || 1));
    var seed = ((rules && rules.seed) >>> 0) || hashStr('bb-endless');
    var rng = makeRng((seed ^ Math.imul(n, 0x9e3779b1)) >>> 0);
    var known = rules && rules.enemies ? rules.enemies : C().ENEMIES;

    var pool = (E.pool || [{ id: 'gloomling', fromWave: 1, weight: 1 }]).filter(function (p) {
      return p.fromWave <= n && known[p.id] && p.weight > 0;
    });
    if (!pool.length) pool = [{ id: 'gloomling', fromWave: 1, weight: 1 }];
    var totalW = pool.reduce(function (s, p) { return s + p.weight; }, 0);
    function pick() {
      var x = rng() * totalW;
      for (var i = 0; i < pool.length; i++) { x -= pool[i].weight; if (x < 0) return pool[i].id; }
      return pool[pool.length - 1].id;
    }

    // The ramp has two slopes: the usual one up to wave lateFrom, then a gentler one.
    var early = E.lateFrom ? Math.min(n, E.lateFrom) : n, late = n - early;
    var perWave = E.enemiesPerWave != null ? E.enemiesPerWave : 0.8;
    var count = Math.max(1, Math.floor((E.enemiesBase != null ? E.enemiesBase : 2) + perWave * early +
      (E.lateEnemiesPerWave != null ? E.lateEnemiesPerWave : perWave) * late));
    var flag = !!(E.flagEvery && n % E.flagEvery === 0);
    var elite = !!(E.eliteEvery && n % E.eliteEvery === 0 && known.eliteMonarch);
    var enemies = [];
    if (flag && known.banner) { enemies.push('banner'); count = Math.max(1, count - 1); }
    for (var k = 0; k < count; k++) enemies.push(pick());
    if (elite) enemies.unshift('eliteMonarch');

    function ramp(per, latePer) { return 1 + (per || 0) * (early - 1) + (latePer != null ? latePer : per || 0) * late; }
    var hpM = ramp(E.hpPerWave, E.lateHpPerWave);
    var arM = ramp(E.armorPerWave, E.lateArmorPerWave);
    var spM = Math.min(E.speedMaxMult || 1.35, ramp(E.speedPerWave, E.lateSpeedPerWave));
    var pace = early + (E.lateStaggerRate != null ? E.lateStaggerRate : 1) * late; // wave number as far as spawn gaps go
    var first = n === 1;
    return {
      delay: first ? (E.firstDelay != null ? E.firstDelay : 18) : (E.waveDelay != null ? E.waveDelay : 20),
      minGap: first ? 0 : (E.minGap != null ? E.minGap : 8),
      hpTrigger: first ? 0 : (E.hpTrigger != null ? E.hpTrigger : 0.4),
      stagger: flag ? Math.max(0.5, 1.1 - 0.015 * pace) : Math.max(0.6, 2.2 - 0.05 * pace),
      flag: flag,
      final: false,
      boss: elite,
      endless: true,
      number: n,
      enemies: enemies,
      mult: { hp: hpM, armor: arM, speed: spM },
      bossMult: { hp: hpM, armor: 1, speed: 1 }
    };
  }

  /** Every boss a stage sends, in order: [{wave (0-based), type, power (hp + crown)}]. */
  function bossList(def) {
    var E = C().ENEMIES, out = [];
    ((def && def.waves) || []).forEach(function (w, i) {
      (w.enemies || []).forEach(function (t) {
        var s = E[t], m = w.bossMult || {};
        if (s && s.boss) out.push({ wave: i, type: t, power: s.hp * (m.hp || 1) + (s.armor ? s.armor.hp * (m.armor || 1) : 0) });
      });
    });
    return out;
  }

  BB.Stages = {
    bossList: bossList,
    formRank: formRank,
    starTotal: starTotal,
    ratingOf: ratingOf,
    loadout: loadout,
    stageSprouts: stageSprouts,
    difficultyOf: difficultyOf,
    get: get,
    kindOf: kindOf,
    rulesOf: rulesOf,
    categoryOf: categoryOf,
    milestoneOf: milestoneOf,
    waveTiers: waveTiers,
    get campaign() { return campaign(); },
    get specials() { return specials(); },
    get events() { return events(); },
    winterOn: winterOn,
    isEventStage: isEventStage,
    enemyOn: enemyOn,
    buildRules: buildRules,
    applyDaily: applyDaily,
    applyMutators: applyMutators,
    applyAscension: applyAscension,
    classicRules: classicRules,
    endlessWave: endlessWave,
    scaleEnemy: scaleEnemy,
    endlessId: endlessId,
    sandboxId: sandboxId,
    _clone: clone,
    _hash: hashStr
  };
})();
