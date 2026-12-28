/* Bloom Brigade — BB.Game: the whole simulation. (Lane A)
 *
 * DOM-free: runs headless in Node with `global.window = global`.
 * Entity behaviour is delegated to BB.Defenders / BB.Enemies / BB.Projectiles (Lane B).
 *
 * Notes for other lanes (decisions where the contract left a choice):
 *  - Dew is credited IMMEDIATELY when a pickup is clicked/hovered (tryCollectAt). The COLLECTING flight to
 *    DEW_COUNTER_POS is purely visual. 'collect' {value, x, y} is emitted at click time.
 *  - game.wave.index = number of waves STARTED so far (0 before the first wave, total after the last).
 *    Event payloads ('flagWarn', 'waveStart', 'finalWave') carry the 0-based wave index.
 *    game.wave.flagsAt holds 0-based indexes of flag waves; wave i starts when progress reaches (i+1)/total,
 *    so its marker belongs at that fraction. game.wave.flagsFrac holds those fractions precomputed.
 *  - Wave rows and sky-dew placement use their own seeded streams (derived from CFG.RNG_SEED) so they are
 *    deterministic regardless of what the player does or what game.rng is used for elsewhere.
 *  - pickups additionally carry: source:'sky'|'plant', alpha (0..1 fade over the last 2s of ttl), dead.
 *  - Sweeper: kills every living enemy in its lane with e.x < s.x + 40 (overlapping or already passed).
 *  - canPlace may also return reason 'unknown' for an unknown defender id, and 'enemy' when a Gloomling stands on the tile.
 *  - Extra event: 'ready' is emitted by main.js after boot (not by Game).
 *
 * Progression (docs/META.md):
 *  - game.rules is ALWAYS set (classic rules before any start). start({stageId}) builds rules with
 *    BB.Stages.buildRules(stageId, BB.Save.data); without BB.Stages (headless tests) a built-in classic copy is used.
 *  - game.runId: new for every start(); null in MENU after toMenu().
 *  - Endless: game.wave.endless = true, total = Infinity, index keeps counting, flagsAt/flagsFrac empty,
 *    wave.progress = progress toward the NEXT wave (0..1, resets every wave). Endless enemies get per-wave multipliers
 *    applied after BB.Enemies.create: e.hp/maxHp, e.armor.hp/maxHp, e.speed are scaled and e.waveMult = {hp, armor, speed}
 *    is set (the roster should multiply any speed it recomputes from stats by e.waveMult.speed).
 *  - 'waveStart' payload gains: boss (bool), endless (bool), number (1-based).
 *  - stats.wavesSurvived: waves started before the current one, plus the current one once it is fully cleared;
 *    = wave total on a win.
 *  - spawnEnemy into a closed lane is redirected to the nearest open lane.
 *  - Water permission: canWalkWater(type) reads the enemy's waterWalk flag, canCrossWater(type) also allows fliers; canEnterLane(type, row, x) is false when water lies
 *    ahead and the type may not cross it. Every spawn goes through it: wave rows, spawnEnemy redirects, boss summons.
 *    If no open lane is allowed, the type is replaced by its waterForm, so a wave never loses an enemy.
 *  - Conveyor stages (rules.conveyor = {every, first, max, start, mix}): no dew and no cards. game.belt = [{id, pos}] fills up by
 *    itself; place with canPlaceBelt / tryPlaceBelt(row, col, slot). rules.columnPlant plants the whole column at once.
 *  - Last Stand stages: rules.waveDew is paid at the start of every wave after the first; there is no other income.
 *  - 'matchEnd' {report} is emitted exactly once per run, just before 'win'/'lose'. 'menu' is emitted by toMenu().
 *  - 'start' payload: {rules, runId}.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var STATES = { MENU: 'MENU', PLAYING: 'PLAYING', PAUSED: 'PAUSED', WON: 'WON', LOST: 'LOST' };
  var PLANT_GRAVITY = 900;
  var FADE_TIME = 2;
  var SWEEP_REACH = 40;

  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === 'object') {
      var o = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = clone(v[k]);
      return o;
    }
    return v;
  }

  /** Classic rules without BB.Stages (headless tests load only game + entities). Mirrors BB.Stages.classicRules(). */
  function fallbackClassicRules() {
    var C = BB.CFG, defs = {}, ups = {}, rows = [], id;
    for (id in C.DEFENDERS) {
      defs[id] = clone(C.DEFENDERS[id]);
      defs[id].tier = 0;
      ups[id] = 0;
    }
    if (defs.frostThistle) {
      if (defs.frostThistle.slowMult == null) defs.frostThistle.slowMult = C.SLOW_MOVE_MULT;
      if (defs.frostThistle.slowDuration == null) defs.frostThistle.slowDuration = C.SLOW_DURATION;
    }
    for (var r = 0; r < C.ROWS; r++) rows.push(true);
    return {
      mode: 'classic', kind: 'classic', stageId: 'classic', stageName: 'Classic Lawn', level: 1, number: 0, badge: '', desc: '',
      cardOrder: C.CARD_ORDER.slice(0, C.LOADOUT_MAX), defenders: defs, enemies: clone(C.ENEMIES), waves: clone(C.WAVES || []),
      lanesOpen: rows, blocked: [], water: [], roof: false, current: 1,
      skyDew: {
        first: C.SKY_DEW_FIRST != null ? C.SKY_DEW_FIRST : 3.5,
        min: C.SKY_DEW_MIN != null ? C.SKY_DEW_MIN : 3.0,
        max: C.SKY_DEW_MAX != null ? C.SKY_DEW_MAX : 4.0,
        maxActive: C.SKY_DEW_MAX_ACTIVE != null ? C.SKY_DEW_MAX_ACTIVE : 6,
        value: C.SKY_DEW_VALUE != null ? C.SKY_DEW_VALUE : 10
      },
      dusk: false, boss: null, mutators: [], mutatorBonus: 0, ascension: 0, ascensionBonus: 0, noGuards: false, wildWeather: false,
      upgrades: ups, enemyTypes: [], seed: C.RNG_SEED
    };
  }

  function buildRules(stageId, difficulty) {
    if (BB.Stages && typeof BB.Stages.buildRules === 'function') {
      try {
        var r = BB.Stages.buildRules(stageId || null, BB.Save ? BB.Save.data : null, { difficulty: difficulty });
        if (r) return r;
      } catch (err) {
        if (typeof console !== 'undefined') console.error('[BB.Game] buildRules failed, using classic rules:', err);
      }
    }
    return fallbackClassicRules();
  }

  function newRunId() {
    return Date.now().toString(36) + Math.floor(Math.random() * 0x7fffffff).toString(36);
  }

  function effHpOfStats(def, mult) {
    if (!def) return 0;
    var hm = mult && mult.hp ? mult.hp : 1, am = mult && mult.armor ? mult.armor : 1;
    return (def.hp || 0) * hm + (def.armor ? (def.armor.hp || 0) * am : 0);
  }

  function effHp(e) {
    return Math.max(0, e.hp || 0) + (e.armor ? Math.max(0, e.armor.hp || 0) : 0);
  }

  function alive(e) {
    return e && !e.dead && e.state !== 'DYING' && !(e.hp <= 0);
  }

  function compact(arr, keep) {
    var w = 0;
    for (var i = 0; i < arr.length; i++) {
      if (keep(arr[i])) arr[w++] = arr[i];
    }
    arr.length = w;
  }

  class Game {
    constructor() {
      this.CFG = BB.CFG;
      this._listeners = {};
      this._errLogged = {};
      this.rules = buildRules(null);
      this.runId = null;
      this._startOpts = null;
      this._matchEnded = true;
      // varySeeds: true in the browser (main.js), so each run picks new lanes and drop spots.
      // Headless tests leave it false and keep CFG.RNG_SEED, so they stay deterministic.
      this.varySeeds = false;
      this.autoPauseBlessing = false;
      this.seed = BB.CFG.RNG_SEED;
      this._reset();
      this.state = STATES.MENU;
    }

    _stats(type) {
      var r = this.rules && this.rules.enemies;
      return (r && r[type]) || BB.CFG.ENEMIES[type] || null;
    }

    _defStats(id) {
      var r = this.rules && this.rules.defenders;
      return (r && r[id]) || BB.CFG.DEFENDERS[id] || null;
    }

    laneOpen(row) {
      var lo = this.rules && this.rules.lanesOpen;
      return !lo || lo[row] !== false;
    }

    isBlocked(row, col) {
      return !!(this._blockedSet && this._blockedSet[row + ',' + col]);
    }

    isWater(row, col) {
      return !!(this._waterSet && this._waterSet[row + ',' + col]);
    }

    /** Permission check: may this enemy type enter water tiles? */
    canWalkWater(type) {
      var st = this._stats(type);
      return !!(st && st.waterWalk);
    }

    /** Can this type get over water at all: on foot, or in the air like a Puffball? */
    canCrossWater(type) {
      var st = this._stats(type);
      return !!(st && (st.waterWalk || st.flyWhileArmored));
    }

    /** Is there water in this row to the left of x (anywhere in the row when x is omitted)? */
    waterAhead(row, x) {
      var C = BB.CFG;
      for (var c = 0; c < C.COLS; c++) {
        if (this.isWater(row, c) && (x == null || C.LAWN_X + c * C.TILE_W < x)) return true;
      }
      return false;
    }

    /** May this enemy type walk this lane from x to the house? */
    canEnterLane(type, row, x) {
      return this.laneOpen(row) && (this.canCrossWater(type) || !this.waterAhead(row, x)) && !this._chimneyAhead(type, row, x) &&
        !this._gapAhead(type, row, x);
    }

    /** Sky stages: open sky ahead stops everyone but fliers, unless a bridge comes first. */
    _gapAhead(type, row, x) {
      var st = this._stats(type);
      return !!(this.hz && this.hz.gaps && !(st && st.flyWhileArmored) && BB.Challenges.gapAhead(this, row, x));
    }

    /** Open sky (sky stages): nothing grows here. False under the floating platform. */
    isGap(row, col) { return !!(this.hz && this.hz.gaps && BB.Challenges.isGap(this, row, col)); }

    /** Stages with rules.chimneysBlock: chimneys wall a lane off for everyone but fliers and bosses. */
    _chimneyAhead(type, row, x) {
      var C = BB.CFG, r = this.rules, st = this._stats(type);
      if (!r || !r.chimneysBlock || !st || st.boss || st.flyWhileArmored) return false;
      return r.blocked.some(function (t) { return t[0] === row && (x == null || C.LAWN_X + t[1] * C.TILE_W < x); });
    }

    /** Ambush stages: where a water walker of the current wave surfaces (the far edge of the pool), or null for the lawn edge. */
    _ambushX(type, row) {
      var C = BB.CFG, r = this.rules, st = this._stats(type);
      if (!r || !r.ambush || this.wave.index < r.ambush.fromWave || !st || !st.waterWalk || st.boss) return null;
      for (var c = C.COLS - 1; c >= 0; c--) if (this.isWater(row, c)) return C.LAWN_X + (c + 0.5) * C.TILE_W;
      return null;
    }

    /** The type itself if it may walk this lane, else the water walker that takes its place. */
    typeForLane(type, row, x) {
      return this.canCrossWater(type) || !this.waterAhead(row, x) ? type : this._waterForm(type);
    }

    _waterForm(type) {
      if (this.canCrossWater(type)) return type;
      var st = this._stats(type);
      return (st && st.waterForm) || 'paddler';
    }

    /** The type a wave really sends: itself if any open lane allows it, else its water form. */
    _waveType(type) {
      for (var i = 0; i < this._openRows.length; i++) if (this.canEnterLane(type, this._openRows[i])) return type;
      return this._waterForm(type);
    }

    isRoof() {
      return !!(this.rules && this.rules.roof);
    }

    mountAt(row, col) {
      if (!this._inBounds(row, col) || !this.mounts) return null;
      return this.mounts[row][col] || null;
    }

    /** Fog (Misty Marsh): is this tile hidden? Columns >= rules.fog.fromCol are, unless a Lumen Bulb lights them. */
    isFogged(row, col) {
      var fog = this.rules && this.rules.fog;
      if (!fog || col < fog.fromCol) return false;
      for (var i = 0; i < this.defenders.length; i++) {
        var d = this.defenders[i];
        if (d.dead || d.type !== 'lumenBulb') continue;
        var st = this._defStats('lumenBulb'), r = st && st.lightRadius != null ? st.lightRadius : 1;
        if (Math.abs(d.row - row) <= r && Math.abs(d.col - col) <= r) return false;
      }
      return true;
    }

    /* ------------------------------------------------------------------ house guards */

    /**
     * House guards: one per lane, posted at the house. A lane's guard IS its Sweeper Beetle.
     *   'READY'   — the guard is posted; this lane still absorbs one breach.
     *   'ENGAGED' — the guard has just been spent and is intercepting the lane (beetle crossing).
     *   'LOST'    — the guard is gone; the NEXT Gloomling reaching the house in this lane ends the run.
     */
    guardState(row) {
      var s = this.sweepers && this.sweepers[row];
      if (!s || s.state === 'USED' || s.state === 'LOST') return 'LOST';
      return s.state === 'ACTIVE' ? 'ENGAGED' : 'READY';
    }

    guardLost(row) { return this.guardState(row) === 'LOST'; }

    /** Open lanes that still have a posted, unused guard (5 at the start of a classic run). */
    guardsLeft() {
      var n = 0;
      for (var r = 0; r < (this.sweepers ? this.sweepers.length : 0); r++) {
        if (!this.laneOpen(r)) continue;
        if (this.guardState(r) === 'READY') n++;
      }
      return n;
    }

    /* ------------------------------------------------------------------ lifecycle */

    _reset() {
      var C = BB.CFG, U = BB.util, r, c;
      this.time = 0;
      this.dew = this.rules && typeof this.rules.startDew === 'number' ? this.rules.startDew : C.START_DEW;
      var seed = (this.seed >>> 0) || C.RNG_SEED;
      this.rng = U.makeRng(seed);
      this._waveRng = U.makeRng((seed ^ 0x5bd1e995) >>> 0);
      this._skyRng = U.makeRng((seed + 0x9e3779b9) >>> 0);

      this.grid = [];
      this.mounts = [];
      for (r = 0; r < C.ROWS; r++) {
        var row = [];
        var mRow = [];
        for (c = 0; c < C.COLS; c++) { row.push(null); mRow.push(null); }
        this.grid.push(row);
        this.mounts.push(mRow);
      }
      this.defenders = [];
      this.enemies = [];
      this.projectiles = [];
      this.pickups = [];
      this.fx = [];
      this.decals = [];

      this.sweepers = [];
      var swState = (this.rules && this.rules.noGuards) ? 'USED' : 'READY';
      for (r = 0; r < C.ROWS; r++) {
        this.sweepers.push({ row: r, x: C.SWEEPER_X, y: U.rowY(r), state: swState });
      }

      var rules = this.rules;
      this._blockedSet = {};
      for (var b = 0; b < (rules.blocked || []).length; b++) {
        var bt = rules.blocked[b];
        if (bt) this._blockedSet[bt[0] + ',' + bt[1]] = true;
      }
      this._waterSet = {};
      for (var wi = 0; wi < (rules.water || []).length; wi++) {
        var wt = rules.water[wi];
        if (wt) this._waterSet[wt[0] + ',' + wt[1]] = true;
      }
      this._openRows = [];
      for (r = 0; r < C.ROWS; r++) if (this.laneOpen(r)) this._openRows.push(r);
      if (!this._openRows.length) for (r = 0; r < C.ROWS; r++) this._openRows.push(r);

      this.cards = {};
      var order = rules.conveyor ? [] : (rules.cardOrder || C.CARD_ORDER);
      for (var i = 0; i < order.length; i++) {
        var id = order[i], d = this._defStats(id);
        if (!d) continue;
        var init = d.initialCooldown || 0;
        this.cards[id] = { id: id, cost: d.cost, cooldownLeft: init, cooldownTotal: init > 0 ? init : d.cooldown };
      }

      this.selected = null;
      this.hover = null;
      this.targetMode = 'front';
      this.shake = { t: 0, mag: 0 };
      this._shakeBase = 0;
      this._shakeDur = 0;
      this.stats = {
        kills: 0, planted: 0, dewCollected: 0, shoveled: 0, time: 0,
        dewFromDewbloom: 0, sweepersUsed: 0, bossKills: { monarch: 0, eliteMonarch: 0 }, wavesSurvived: 0,
        sproutsLost: 0, plantedTypes: {}, seeds: {}, maxCombo: 0,
        popped: {}, bossMet: {}, bossTimes: {} // by type: Gloomlings popped, bosses seen, fastest boss fight in seconds
      };
      this.combo = { count: 0, timer: 0, best: 0, feverT: 0 };
      this._planSeedDrops(seed);
      this._resetWeather(seed);
      this._resetBelt(seed);
      this.hz = null;
      if (BB.Challenges) BB.Challenges.reset(this, seed); // this.hz: live state of the Challenge-stage mechanics
      this.ex = null;
      this.sp = null;
      if (BB.Orbit) BB.Orbit.reset(this, seed); // this.sp: Star Tools and the space mechanics
      if (BB.Expeditions) BB.Expeditions.reset(this, seed); // this.ex: live state of an Expedition's goal, null in other stages
      this._sizeRng = U.makeRng((seed ^ 0x1f83d9ab) >>> 0);
      this._bossNo = 0; // bosses sent so far, of _bossTotal in this stage
      this._bossTotal = BB.Stages && this.rules ? BB.Stages.bossList(this.rules).length : 0;
      this.superCharge = 0;                 // Super Bloom meter: pops so far...
      this.superNeed = C.SUPER.FIRST;       // ...out of this many
      this.blessings = [];
      this.blessingDraft = null;
      this.blessingChoices = null;
      this.activeSynergies = [];
      this._synergiesSeen = {};
      var bEvery = (BB.PROG && BB.PROG.ENDLESS && BB.PROG.ENDLESS.blessingEvery) || 5;
      this._nextBlessingWave = bEvery;
      this._blessingRng = U.makeRng((seed ^ 0x3c6ef372) >>> 0);
      this.lostRow = -1;
      this.loseReason = '';

      this._lanes = [];
      for (r = 0; r < C.ROWS; r++) this._lanes.push([]);

      var sky = rules.skyDew || {};
      this._skyT = sky.first != null ? sky.first : C.SKY_DEW_FIRST;
      this._skyDrops = 0;
      this._ambushed = false;
      this._resetWaves();
    }

    _isEndless() { return !!(this.rules && this.rules.mode === 'endless'); }

    _isSandbox() { return !!(this.rules && (this.rules.mode === 'sandbox' || this.rules.sandbox)); }

    setTargetMode(mode) {
      if (mode !== 'front' && mode !== 'strong' && mode !== 'boss') return this.targetMode;
      this.targetMode = mode;
      this.emit('targetMode', { mode: this.targetMode });
      return this.targetMode;
    }

    cycleTargetMode() {
      var order = ['front', 'strong', 'boss'];
      var idx = order.indexOf(this.targetMode);
      return this.setTargetMode(order[(idx + 1) % order.length]);
    }

    sandboxSpawn(type, row) {
      if (!this._isSandbox() || this.state !== STATES.PLAYING) return null;
      var r = Number.isInteger(row) ? row : this._openRows[Math.floor(this.rng() * this._openRows.length)];
      var e = this.spawnEnemy(type, r);
      this.emit('sandboxSpawn', { type: type, row: r, enemy: e });
      return e;
    }

    sandboxClear() {
      if (!this._isSandbox()) return false;
      this.enemies.length = 0;
      this.projectiles.length = 0;
      var C = BB.CFG;
      for (var r = 0; r < this.sweepers.length; r++) {
        var s = this.sweepers[r];
        if (s && s.state !== 'READY') {
          s.state = 'READY';
          s.x = C.SWEEPER_X;
          delete s._knocked;
        }
      }
      this._rebuildLanes();
      this.emit('sandboxClear', {});
      return true;
    }

    sandboxRefillDew() {
      if (!this._isSandbox()) return false;
      this.dew = Math.max(this.dew, 9999);
      for (var id in this.cards) {
        if (this.cards[id]) this.cards[id].cooldownLeft = 0;
      }
      return true;
    }

    /** Wave entry i (0-based) of this match, or null past the end. */
    _waveAt(i) {
      if (this.ex) return BB.Expeditions.waveAt(this, i);
      if (this._isEndless()) {
        var cache = this._endlessCache || (this._endlessCache = {});
        if (!cache[i]) {
          // Keep only the last few waves: an hour-long Endless run must not grow this without bound.
          for (var k in cache) if (+k < i - 2) delete cache[k];
          cache[i] = BB.Stages && typeof BB.Stages.endlessWave === 'function'
            ? BB.Stages.endlessWave(i + 1, this.rules)
            : { delay: 20, minGap: 8, hpTrigger: 0.4, stagger: 1.5, enemies: ['gloomling', 'gloomling'], endless: true, number: i + 1 };
        }
        return cache[i];
      }
      var W = (this.rules && this.rules.waves) || BB.CFG.WAVES || [];
      return W[i] || null;
    }

    _resetWaves() {
      this._endlessCache = {};
      var flagsAt = [], flagsFrac = [];
      if (this._isSandbox()) {
        this.wave = {
          index: 0, total: Infinity, progress: 0, flagWarnT: 0, isFinal: false, endless: false, sandbox: true,
          flagsAt: flagsAt, flagsFrac: flagsFrac, spawnedAll: false
        };
      } else if (this._isEndless()) {
        this.wave = {
          index: 0, total: Infinity, progress: 0, flagWarnT: 0, isFinal: false, endless: true,
          flagsAt: flagsAt, flagsFrac: flagsFrac, spawnedAll: false
        };
      } else {
        var W = (this.rules && this.rules.waves) || BB.CFG.WAVES || [];
        for (var i = 0; i < W.length; i++) {
          if (W[i].flag) { flagsAt.push(i); flagsFrac.push((i + 1) / W.length); }
        }
        this.wave = {
          index: 0, total: this.ex ? BB.Expeditions.waveTotal(this) : W.length, progress: 0, flagWarnT: 0, isFinal: false, endless: false,
          flagsAt: flagsAt, flagsFrac: flagsFrac, spawnedAll: W.length === 0
        };
      }
      this._wd = { since: 0, lastHp: 0, warnFor: -1, queue: [], lastRow: -1 };
    }

    /** start(opts): opts = {stageId, seed, daily, mutators}. No opts / no stageId -> classic rules. */
    start(opts) {
      var stageId = opts && opts.stageId ? opts.stageId : null;
      var fixedSeed = null;
      if (opts && opts.seed != null) {
        if (typeof opts.seed === 'number' && isFinite(opts.seed)) {
          fixedSeed = opts.seed >>> 0;
        } else if (typeof opts.seed === 'string') {
          var sStr = opts.seed.trim();
          if (sStr.length > 0) {
            if (BB.Stages && typeof BB.Stages._hash === 'function') fixedSeed = BB.Stages._hash(sStr);
            else {
              var sh = 0x811c9dc5;
              for (var si = 0; si < sStr.length; si++) { sh ^= sStr.charCodeAt(si); sh = Math.imul(sh, 0x01000193); }
              fixedSeed = sh >>> 0;
            }
          }
        }
      }
      this._startOpts = stageId ? { stageId: stageId } : (fixedSeed != null ? {} : null);
      if (fixedSeed != null && this._startOpts) this._startOpts.seed = fixedSeed;
      this.rules = buildRules(stageId, opts && opts.difficulty);
      if (this.rules.difficulty && this._startOpts) this._startOpts.difficulty = this.rules.difficulty;
      if (fixedSeed != null && this.rules) this.rules.seed = fixedSeed;
      if (opts && opts.daily && BB.Stages && typeof BB.Stages.applyDaily === 'function') {
        BB.Stages.applyDaily(this.rules, opts.daily.modifier, opts.daily.day);
        if (this._startOpts) this._startOpts.daily = opts.daily;
      }
      if (opts && Array.isArray(opts.mutators) && opts.mutators.length && BB.Stages && typeof BB.Stages.applyMutators === 'function') {
        BB.Stages.applyMutators(this.rules, opts.mutators);
        if (this.rules.mutators && this.rules.mutators.length) {
          if (!this._startOpts) this._startOpts = {};
          this._startOpts.mutators = this.rules.mutators.slice();
        }
      }
      if (opts && opts.ascension > 0 && BB.Stages && typeof BB.Stages.applyAscension === 'function') {
        BB.Stages.applyAscension(this.rules, opts.ascension);
        if (this.rules.ascension > 0) {
          if (!this._startOpts) this._startOpts = {};
          this._startOpts.ascension = this.rules.ascension;
        }
      }
      this.seed = fixedSeed != null ? fixedSeed : this._pickSeed(stageId);
      this.runId = newRunId();
      this._matchEnded = false;
      this._reset();
      this.state = STATES.PLAYING;
      this.emit('start', { rules: this.rules, runId: this.runId });
    }

    /** Seed for a run: fixed (CFG.RNG_SEED) unless varySeeds is on, then mixed from the stage id and a random draw. */
    _pickSeed(stageId) {
      var C = BB.CFG;
      if (!this.varySeeds) return C.RNG_SEED;
      var h = 2166136261, str = String(stageId || 'classic');
      for (var i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
      return ((h ^ Math.floor(Math.random() * 0x100000000)) >>> 0) || C.RNG_SEED;
    }

    /** Same stage again, fresh run. Quitting this way emits no 'matchEnd'. */
    restart() { this.start(this._startOpts); }

    /** Leave the match (no 'matchEnd'): MENU state, classic rules, empty board. */
    toMenu() {
      this._matchEnded = true;
      this._startOpts = null;
      this.rules = buildRules(null);
      this.runId = null;
      this.seed = BB.CFG.RNG_SEED;
      this._reset();
      this.state = STATES.MENU;
      this.emit('menu', {});
    }

    /** The match report handed to BB.Meta (docs/META.md). */
    buildReport(won) {
      var s = this.stats, bk = s.bossKills || {}, bosses = { monarch: 0, eliteMonarch: 0 };
      for (var bt in bk) bosses[bt] = bk[bt] | 0;
      return {
        runId: this.runId, mode: this.rules.mode, stageId: this.rules.stageId,
        stageName: (this.rules && this.rules.stageName) || (this.rules && this.rules.stageId) || 'Classic Lawn',
        level: this.rules.level, won: !!won,
        seed: this.seed >>> 0, daily: this.rules.daily ? this.rules.daily.day : null,
        isWater: !!(this.rules && (Array.isArray(this.rules.water) ? this.rules.water.length > 0 : this.rules.water)),
        isRoof: !!(this.rules && this.rules.roof),
        mutators: (this.rules && Array.isArray(this.rules.mutators)) ? this.rules.mutators.slice() : [],
        mutatorBonus: (this.rules && typeof this.rules.mutatorBonus === 'number') ? this.rules.mutatorBonus : 0,
        ascension: (this.rules && this.rules.ascension) | 0,
        ascensionBonus: (this.rules && typeof this.rules.ascensionBonus === 'number') ? this.rules.ascensionBonus : 0,
        blessings: (this.blessings || []).slice(),
        synergiesTriggered: Object.keys(this._synergiesSeen || {}),
        activeSynergies: (this.activeSynergies || []).slice(),
        sproutsLost: s.sproutsLost | 0, plantedTypes: Object.assign({}, s.plantedTypes || {}),
        seeds: Object.assign({}, s.seeds || {}),
        time: this.time, wavesSurvived: s.wavesSurvived | 0, kills: s.kills | 0, planted: s.planted | 0,
        shoveled: s.shoveled | 0, dewFromDewbloom: s.dewFromDewbloom | 0, sweepersUsed: s.sweepersUsed | 0,
        maxCombo: (s && s.maxCombo) | 0,
        popped: Object.assign({}, s.popped || {}), bossMet: Object.assign({}, s.bossMet || {}), bossTimes: Object.assign({}, s.bossTimes || {}),
        bossKills: bosses, difficulty: this.rules.difficulty || '', reason: this.loseReason
      };
    }

    _emitMatchEnd(won) {
      if (this._matchEnded) return;
      this._matchEnded = true;
      this.emit('matchEnd', { report: this.buildReport(won) });
    }

    pause() {
      if (this.state !== STATES.PLAYING) return false;
      this.state = STATES.PAUSED;
      this.emit('pause', {});
      return true;
    }

    resume() {
      if (this.state !== STATES.PAUSED) return false;
      this.state = STATES.PLAYING;
      this.emit('resume', {});
      return true;
    }

    togglePause() {
      if (this.state === STATES.PLAYING) return this.pause();
      if (this.state === STATES.PAUSED) return this.resume();
      return false;
    }

    /* ------------------------------------------------------------------ events */

    on(evt, fn) {
      (this._listeners[evt] || (this._listeners[evt] = [])).push(fn);
      return fn;
    }

    off(evt, fn) {
      var l = this._listeners[evt];
      if (!l) return;
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    }

    emit(evt, data) {
      var l = this._listeners[evt];
      if (!l || !l.length) return;
      var copy = l.slice();
      for (var i = 0; i < copy.length; i++) {
        try { copy[i](data, this); } catch (err) {
          // A broken listener (audio/HUD) must never break the simulation.
          if (!this._errLogged[evt] && typeof console !== 'undefined') {
            this._errLogged[evt] = true;
            console.error('[BB.Game] listener error on "' + evt + '":', err);
          }
        }
      }
    }

    /* ------------------------------------------------------------------ selection & placement */

    select(sel) {
      if (sel && sel.type === 'card' && !this.cards[sel.id]) sel = null;
      if (sel && sel.type === 'belt' && !this.belt[sel.slot]) sel = null;
      if (sel && sel.type !== 'card' && sel.type !== 'belt' && sel.type !== 'shovel' && sel.type !== 'super' && sel.type !== 'tool') sel = null;
      if (sel && sel.type === 'tool' && !(this.sp && this.sp.charges > 0 && this.sp.tools.indexOf(sel.id) >= 0)) sel = null;
      if (sel && sel.type === 'super' && !this.superReady()) sel = null;
      this.selected = !sel ? null : sel.type === 'card' ? { type: 'card', id: sel.id }
        : sel.type === 'belt' ? { type: 'belt', slot: sel.slot } : sel.type === 'tool' ? { type: 'tool', id: sel.id } : { type: sel.type };
      this.emit('select', { selected: this.selected });
    }

    _inBounds(row, col) {
      var C = BB.CFG;
      return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < C.ROWS && col >= 0 && col < C.COLS;
    }

    canPlace(row, col, defId) {
      if (this.state !== STATES.PLAYING) return { ok: false, reason: 'state' };
      if (!this._inBounds(row, col)) return { ok: false, reason: 'bounds' };
      var def = this._defStats(defId), card = this.cards[defId];
      if (!def || !card) return { ok: false, reason: 'unknown' };
      var tile = this._tileCheck(row, col, defId, def);
      if (!tile.ok) return tile;
      if (this.dew < def.cost) return { ok: false, reason: 'dew' };
      if (card.cooldownLeft > 0) return { ok: false, reason: 'cooldown' };
      return { ok: true, reason: '' };
    }

    /** Does this tile accept this sprout? (terrain, mounts, occupancy; not dew or cooldown) */
    _tileCheck(row, col, defId, def) {
      if (!this.laneOpen(row)) return { ok: false, reason: 'closed' };
      if (this.isBlocked(row, col)) return { ok: false, reason: 'blocked' };
      if (this.isGap(row, col)) return { ok: false, reason: 'gap' };
      if (this.ex && BB.Expeditions.taken(this, row, col)) return { ok: false, reason: 'taken' };
      var onWater = this.isWater(row, col);
      var onRoof = this.isRoof();
      var existing = this.grid[row][col];
      var mount = this.mounts ? this.mounts[row][col] : null;
      if (def.roofOnly) {
        if (!onRoof) return { ok: false, reason: 'notroof' };
        if (onWater) return { ok: false, reason: 'water' };
        if (mount || existing) return { ok: false, reason: 'occupied' };
      } else if (def.mount) {
        if (!onWater) return { ok: false, reason: 'land' };
        if (mount || existing) return { ok: false, reason: 'occupied' };
      } else if (onWater) {
        if (def.amphibious) {
          if (existing) return { ok: false, reason: 'occupied' };
        } else {
          if (def.groundOnly || defId === 'brambleMat') return { ok: false, reason: 'nomount' };
          if (!mount) return { ok: false, reason: 'water' };
          if (existing) return { ok: false, reason: 'occupied' };
        }
      } else if (onRoof) {
        if (defId === 'emberGourd') {
          if (existing) return { ok: false, reason: 'occupied' };
        } else if (def.ground || def.groundOnly || defId === 'brambleMat') {
          if (mount || existing) return { ok: false, reason: 'occupied' };
        } else {
          if (!mount) return { ok: false, reason: 'roof' };
          if (existing) return { ok: false, reason: 'occupied' };
        }
      } else {
        if (existing) return { ok: false, reason: 'occupied' };
      }
      // A Gloomling standing on the tile blocks planting (no dew or cooldown is spent). Sprouts that are meant to go
      // under Gloomlings (Ember Gourd's blast, Bramble Mat's ground thorns) set plantUnderFoes and skip this check.
      if (!def.plantUnderFoes && this.enemyOnTile(row, col)) return { ok: false, reason: 'enemy' };
      return { ok: true, reason: '' };
    }

    /** The first living Gloomling whose position is inside tile (row, col), or null. */
    enemyOnTile(row, col) {
      var C = BB.CFG, x0 = C.LAWN_X + col * C.TILE_W, x1 = x0 + C.TILE_W;
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (!e || e.dead || e.state === 'DYING' || e.row !== row || e.flying || e.burrowed) continue;
        if (e.x >= x0 && e.x < x1) return e;
      }
      return null;
    }

    tryPlace(row, col, defId) {
      var chk = this.canPlace(row, col, defId);
      if (!chk.ok) {
        this.emit('denied', { reason: chk.reason, row: row, col: col, id: defId });
        return false;
      }
      var def = this._defStats(defId), card = this.cards[defId];
      // Commit atomically (all checks passed above, nothing can fail past this point).
      this.dew -= def.cost;
      card.cooldownTotal = def.cooldown;
      card.cooldownLeft = def.cooldown;
      var d = this._plant(row, col, defId, def);
      this._recomputeSynergies(d);
      return true;
    }

    /** Puts a sprout on a tile that passed _tileCheck. */
    _plant(row, col, defId, def) {
      var U = BB.util, d;
      if (BB.Defenders && typeof BB.Defenders.create === 'function') {
        d = BB.Defenders.create(defId, row, col, this);
      }
      if (!d) {
        d = {
          id: U.uid(), kind: 'defender', type: defId, row: row, col: col, x: U.colX(col), y: U.rowY(row),
          hp: def.hp, maxHp: def.hp, state: 'IDLE', animT: 0, flash: 0, shootAnim: 0, pulse: 0, fuse: 0, stage: 0, dead: false,
          totalDamage: 0, totalDew: 0
        };
      }
      if (d.row == null) d.row = row;
      if (d.col == null) d.col = col;
      if (d.x == null) d.x = U.colX(col);
      if (d.y == null) d.y = U.rowY(row);
      var onWater = this.isWater(row, col);
      if (def.roofOnly || def.mount) {
        this.mounts[row][col] = d;
        d.isMount = true;
      } else {
        this.grid[row][col] = d;
        if ((onWater || this.isRoof()) && this.mounts && this.mounts[row][col]) {
          d.mountedOn = this.mounts[row][col];
        }
      }
      this.defenders.push(d);
      if (this.ex) BB.Expeditions.planted(this, d);
      this.stats.planted++;
      this.stats.plantedTypes[defId] = (this.stats.plantedTypes[defId] || 0) + 1;
      if (onWater) this.emit('splash', { row: row, col: col, x: d.x, y: d.y, def: d });
      this.addFx({ type: 'plant', x: d.x, y: d.y, t: -0.14, life: 0.5 });
      this.emit('plant', { def: d, row: row, col: col, id: defId });
      return d;
    }

    /* ---- Conveyor belt (rules.conveyor) */

    isConveyor() { return !!(this.rules && this.rules.conveyor); }

    _resetBelt(seed) {
      var cv = this.rules && this.rules.conveyor;
      this.belt = [];
      this._beltBag = [];
      this._beltNext = cv ? (cv.start || []).slice() : [];
      this._beltT = cv ? cv.first : 0;
      this._beltRng = BB.util.makeRng((seed ^ 0x510e527f) >>> 0); // its own stream: lanes and drops stay as they were
    }

    /** Next packet: the fixed opening first, then a shuffled bag of the mix, so no sprout is ever starved for long. */
    _drawBelt() {
      if (this._beltNext.length) return this._beltNext.shift();
      var bag = this._beltBag, mix = this.rules.conveyor.mix;
      if (!bag.length) for (var id in mix) for (var k = 0; k < mix[id]; k++) bag.push(id);
      return bag.splice(Math.floor(this._beltRng() * bag.length), 1)[0];
    }

    _updateBelt(dt) {
      var cv = this.rules && this.rules.conveyor, belt = this.belt, i;
      if (!cv) return;
      for (i = 0; i < belt.length; i++) belt[i].pos = Math.max(i, belt[i].pos - 2.5 * dt); // slots per second
      if (belt.length >= cv.max) return; // a full belt waits
      this._beltT -= dt;
      if (this._beltT > 0) return;
      this._beltT += cv.every;
      var last = belt.length ? belt[belt.length - 1].pos + 1 : 0;
      belt.push({ id: this._drawBelt(), pos: Math.max(cv.max, last) });
    }

    canPlaceBelt(row, col, slot) {
      if (this.state !== STATES.PLAYING) return { ok: false, reason: 'state' };
      if (!this._inBounds(row, col)) return { ok: false, reason: 'bounds' };
      var item = this.belt[slot], def = item && this._defStats(item.id);
      if (!def) return { ok: false, reason: 'unknown' };
      return this._tileCheck(row, col, item.id, def);
    }

    /** Plants belt packet `slot` for free; with rules.columnPlant also on every other lane of that column that accepts it. */
    tryPlaceBelt(row, col, slot) {
      var chk = this.canPlaceBelt(row, col, slot), item = this.belt[slot];
      if (!chk.ok) {
        this.emit('denied', { reason: chk.reason, row: row, col: col, id: item && item.id });
        return false;
      }
      var def = this._defStats(item.id);
      this.belt.splice(slot, 1);
      var planted = this._plant(row, col, item.id, def);
      this._recomputeSynergies(planted);
      if (this.rules.columnPlant) {
        for (var r = 0; r < BB.CFG.ROWS; r++) {
          if (r !== row && this._tileCheck(r, col, item.id, def).ok) {
            var extra = this._plant(r, col, item.id, def);
            this._recomputeSynergies(extra);
          }
        }
      }
      return true;
    }

    tryShovel(row, col) {
      if (this.state !== STATES.PLAYING) { this.emit('denied', { reason: 'state' }); return false; }
      if (!this._inBounds(row, col)) { this.emit('denied', { reason: 'bounds' }); return false; }
      var d = this.grid[row][col] || (this.mounts ? this.mounts[row][col] : null);
      if (!d) { this.emit('denied', { reason: 'empty', row: row, col: col }); return false; }
      if (d.guardian) { this.emit('denied', { reason: 'guardian', row: row, col: col }); return false; }
      var C = BB.CFG, def = this._defStats(d.type);
      var cost = def ? def.cost : 0;
      var refund = this.isConveyor() ? 0 : Math.floor(cost * C.SHOVEL_REFUND / 5) * 5; // belt packets were free
      this.removeDefender(d);
      this.dew += refund;
      this.stats.shoveled++;
      this.addFx({ type: 'dust', x: d.x, y: d.y, life: 0.5 });
      if (refund > 0) this.addFx({ type: 'float', x: d.x, y: d.y - 70, life: 0.9, text: '+' + refund, value: refund });
      this.emit('shovel', { def: d, refund: refund, row: row, col: col });
      return true;
    }

    /* ---- Weather (CFG.WEATHER). this.weather = { id, state: 'CLEAR'|'WARN'|'ON', t: seconds left in that state } */

    _resetWeather(seed) {
      var W = BB.CFG.WEATHER, r = this.rules || {};
      this._wxRng = BB.util.makeRng((seed ^ 0x6a09e667) >>> 0); // its own RNG: lanes, waves and drops stay as they were
      this._boltT = 0; this._lastWeather = null;
      this.weather = { id: null, state: 'CLEAR', t: Infinity };
      var wild = !!r.wildWeather;
      // The first stage and the classic level stay simple (unless wildWeather mutator is active).
      if (!W || (!wild && r.noWeather) || (!wild && (r.mode === 'classic' || (r.mode === 'campaign' && r.number <= 1)))) return;
      var mult = wild ? 0.5 : 1;
      this.weather.t = (W.FIRST_MIN + this._wxRng() * (W.FIRST_MAX - W.FIRST_MIN)) * mult;
    }

    /** A number from the active weather, or dflt when the sky is clear or this weather does not change it. */
    weatherStat(key, dflt) {
      var w = this.weather;
      if (!w || w.state !== 'ON') return dflt;
      var v = BB.CFG.WEATHER.TYPES[w.id][key];
      return v == null ? dflt : v;
    }

    _pickWeather() {
      var T = BB.CFG.WEATHER.TYPES, last = this._lastWeather, dusk = !!(this.rules && this.rules.dusk);
      var ids = Object.keys(T).filter(function (id) { return id !== last && !(dusk && T[id].notAtDusk); });
      var x = this._wxRng() * ids.reduce(function (s, id) { return s + T[id].weight; }, 0);
      for (var i = 0; i < ids.length - 1; i++) { x -= T[ids[i]].weight; if (x < 0) break; }
      return ids[i];
    }

    _updateWeather(dt) {
      var W = BB.CFG.WEATHER, w = this.weather;
      w.t -= dt;
      if (w.t <= 0) {
        if (w.state === 'CLEAR') {
          w.id = this._lastWeather = this._pickWeather(); w.state = 'WARN'; w.t = W.WARN;
          this.emit('weatherWarn', { id: w.id });
        } else if (w.state === 'WARN') {
          w.state = 'ON'; w.t = W.TIME; this._boltT = 1;
          this.emit('weatherStart', { id: w.id });
        } else {
          var was = w.id;
          var gapMult = (this.rules && this.rules.wildWeather) ? 0.5 : 1;
          w.id = null; w.state = 'CLEAR'; w.t = (W.GAP_MIN + this._wxRng() * (W.GAP_MAX - W.GAP_MIN)) * gapMult;
          this.emit('weatherEnd', { id: was });
        }
      }
      var every = this.weatherStat('boltEvery', 0);
      if (every) {
        this._boltT -= dt;
        if (this._boltT <= 0) { this._boltT += every; this._strike(); }
      }
    }

    /** Lightning hits one random living Gloomling that has reached the lawn. */
    _strike() {
      var C = BB.CFG, right = C.LAWN_X + C.COLS * C.TILE_W;
      var list = this.enemies.filter(function (e) { return alive(e) && e.x < right; });
      if (!list.length) return;
      var e = list[Math.floor(this._wxRng() * list.length)];
      this.addFx({ type: 'bolt', x: e.x, y: e.y, life: 0.45 });
      this.emit('thunder', { enemy: e });
      BB.Enemies.damage(e, this.weatherStat('boltDamage', 0), this, { source: 'lightning', bypassShield: true });
    }

    weatherPop(e) {
      var dew = this.weatherStat('popDew', 0);
      if (!dew) return;
      this.dew += dew;
      this.addFx({ type: 'float', x: e.x, y: e.y - 70, life: 0.9, text: '+' + dew, value: dew, color: '#8ce0ff' });
    }

    /* ---- Pop Combo & Bloom Fever (CFG.COMBO) */

    _onEnemyPop(e, source) {
      var CB = BB.CFG.COMBO || { WINDOW: 4.0, FEVER_AT: 12, FEVER_TIME: 6.0, FEVER_FIRE_MULT: 1.15, FEVER_POP_DEW: 5 };
      if (!this.combo) this.combo = { count: 0, timer: 0, best: 0, feverT: 0 };
      this.combo.count += 1;
      this.combo.timer = CB.WINDOW;
      if (this.combo.count > this.combo.best) this.combo.best = this.combo.count;
      if (this.stats) this.stats.maxCombo = this.combo.best;
      if (this.combo.feverT > 0 && CB.FEVER_POP_DEW > 0) {
        this.dew += CB.FEVER_POP_DEW;
        if (e) this.addFx({ type: 'float', x: e.x, y: e.y - 44, text: '+' + CB.FEVER_POP_DEW, life: 0.7 });
      }
      if (this.combo.count >= CB.FEVER_AT && this.combo.count % CB.FEVER_AT === 0) {
        this.combo.feverT = CB.FEVER_TIME;
        this.addFx({ type: 'comboPop', x: e ? e.x : 640, y: e ? e.y - 52 : 360, text: 'FEVER!', fever: true, life: 1.1 });
        this.emit('feverStart', { count: this.combo.count, duration: CB.FEVER_TIME });
      } else if (this.combo.count >= 5 && this.combo.count % 5 === 0) {
        this.addFx({ type: 'comboPop', x: e ? e.x : 640, y: e ? e.y - 52 : 360, text: this.combo.count + 'x!', fever: false, life: 0.85 });
        this.emit('comboStep', { count: this.combo.count });
      }
    }

    _updateCombo(dt) {
      if (!this.combo) return;
      if (this.combo.feverT > 0) {
        this.combo.feverT = Math.max(0, this.combo.feverT - dt);
      }
      if (this.combo.timer > 0) {
        this.combo.timer -= dt;
        if (this.combo.timer <= 0) {
          this.combo.timer = 0;
          this.combo.count = 0;
        }
      }
    }

    feverFireMult() {
      return (this.combo && this.combo.feverT > 0) ? ((BB.CFG.COMBO && BB.CFG.COMBO.FEVER_FIRE_MULT) || 1.15) : 1;
    }

    /* ---- Star Tools (js/orbit.js) */
    canTool(id, row, col) {
      if (this.state !== STATES.PLAYING) return { ok: false, reason: 'state' };
      return BB.Orbit && this.sp ? BB.Orbit.canTool(this, id, row, col) : { ok: false, reason: 'notool' };
    }
    tryTool(id, row, col) { return this.state === STATES.PLAYING && !!this.sp && BB.Orbit.useTool(this, id, row, col); }

    /* ---- Super Bloom (CFG.SUPER) */

    superReady() { return this.superCharge >= this.superNeed; }

    /** One pop fills the meter by one. A full meter waits; extra pops are not banked. */
    chargeSuper() {
      if (this.superReady()) return;
      this.superCharge++;
      if (this.superReady()) this.emit('superReady', {});
    }

    canSuper(row, col) {
      if (this.state !== STATES.PLAYING) return { ok: false, reason: 'state' };
      if (!this.superReady()) return { ok: false, reason: 'charge' };
      var d = this._inBounds(row, col) ? this.grid[row][col] : null;
      if (!d) {
        if (this.mountAt(row, col)) return { ok: false, reason: 'nosuper' };
        return { ok: false, reason: 'nosprout' };
      }
      if (d.type === 'emberGourd' || d.state === 'PHASED_OUT') return { ok: false, reason: 'nosuper' };
      return { ok: true, reason: '' };
    }

    trySuper(row, col) {
      var chk = this.canSuper(row, col), d = this.defenderAt(row, col);
      if (!chk.ok || !BB.Defenders.superBloom(d, this)) {
        this.emit('denied', { reason: chk.reason || 'nosuper', row: row, col: col });
        return false;
      }
      this.superCharge = 0;
      this.superNeed += BB.CFG.SUPER.STEP;
      this.addFx({ type: 'super', x: d.x, y: d.y, life: 0.9 });
      this.emit('superBloom', { def: d, row: row, col: col });
      return true;
    }

    defenderAt(row, col) {
      if (!this._inBounds(row, col)) return null;
      return this.grid[row][col] || (this.mounts ? this.mounts[row][col] : null) || null;
    }

    removeDefender(d) {
      if (!d) return;
      if (this._inBounds(d.row, d.col)) {
        if (this.grid[d.row][d.col] === d) this.grid[d.row][d.col] = null;
        if (this.mounts && this.mounts[d.row][d.col] === d) this.mounts[d.row][d.col] = null;
      }
      d.dead = true;
      this._recomputeSynergies(null);
    }

    hasSynergy(id) {
      return !!(this.activeSynergies && this.activeSynergies.indexOf(id) >= 0);
    }

    _recomputeSynergies(triggerDef) {
      var live = [], i, j, d, o;
      for (i = 0; i < this.defenders.length; i++) {
        d = this.defenders[i];
        if (!d) continue;
        d.synergies = [];
        if (!d.dead && d.state !== 'DYING') live.push(d);
      }

      function addSyn(defObj, id) {
        if (defObj.synergies.indexOf(id) < 0) defObj.synergies.push(id);
      }

      // 1. frostShatter: frostThistle + shooter (pipPod, twinPod, reedLancer, prismLily, kettlePoppy, phoenixBloom) in the same lane
      var frostShooters = { pipPod: true, twinPod: true, reedLancer: true, prismLily: true, kettlePoppy: true, phoenixBloom: true, rustNettle: true };
      var laneFrosts = {}, laneShooters = {};
      for (i = 0; i < live.length; i++) {
        d = live[i];
        if (d.type === 'frostThistle') (laneFrosts[d.row] || (laneFrosts[d.row] = [])).push(d);
        else if (frostShooters[d.type]) (laneShooters[d.row] || (laneShooters[d.row] = [])).push(d);
      }
      for (var rowKey in laneFrosts) {
        var fs = laneFrosts[rowKey], sh = laneShooters[rowKey];
        if (fs && fs.length && sh && sh.length) {
          for (i = 0; i < fs.length; i++) addSyn(fs[i], 'frostShatter');
          for (i = 0; i < sh.length; i++) addSyn(sh[i], 'frostShatter');
        }
      }

      // 2. sunBramble, 3. fortressWall, 4. twinPrism
      for (i = 0; i < live.length; i++) {
        d = live[i];
        if (d.type === 'brambleMat') {
          for (j = 0; j < live.length; j++) {
            o = live[j];
            if (o === d || (o.type !== 'lumenBulb' && o.type !== 'hearthLamp')) continue;
            if (Math.abs(o.row - d.row) <= 1 && Math.abs(o.col - d.col) <= 1) {
              addSyn(d, 'sunBramble');
              addSyn(o, 'sunBramble');
            }
          }
        } else if (d.type === 'stonecap') {
          for (j = 0; j < live.length; j++) {
            o = live[j];
            if (o === d || o.type !== 'dewbloom') continue;
            if (o.row === d.row && o.col === d.col - 1) {
              addSyn(d, 'fortressWall');
              addSyn(o, 'fortressWall');
            }
          }
        } else if (d.type === 'twinPod') {
          for (j = 0; j < live.length; j++) {
            o = live[j];
            if (o === d || o.type !== 'prismLily') continue;
            if (Math.abs(o.row - d.row) <= 1 && Math.abs(o.col - d.col) <= 1) {
              addSyn(d, 'twinPrism');
              addSyn(o, 'twinPrism');
            }
          }
        }
      }

      var active = [], seenActive = {};
      for (i = 0; i < live.length; i++) {
        var syns = live[i].synergies;
        for (j = 0; j < syns.length; j++) {
          var sid = syns[j];
          if (!seenActive[sid]) {
            seenActive[sid] = true;
            active.push(sid);
          }
        }
      }
      this.activeSynergies = active;

      var metaList = (BB.PROG && BB.PROG.SYNERGIES) || [];
      if (!this._synergiesSeen) this._synergiesSeen = {};
      for (i = 0; i < active.length; i++) {
        var id = active[i];
        if (this._synergiesSeen[id]) continue;
        this._synergiesSeen[id] = true;
        var entry = null;
        for (j = 0; j < metaList.length; j++) {
          if (metaList[j] && metaList[j].id === id) { entry = metaList[j]; break; }
        }
        if (triggerDef && this.addFx) {
          this.addFx({ type: 'synergy', x: triggerDef.x, y: triggerDef.y - 40, life: 0.75, synergy: id });
        }
        this.emit('synergyActive', { id: id, name: entry ? entry.name : id, count: this.activeSynergies.length });
      }
    }

    /* ------------------------------------------------------------------ pickups */

    spawnPickup(x, y, targetY, value, opts) {
      var C = BB.CFG, sky = !!(opts && opts.sky);
      var p = {
        id: BB.util.uid(), kind: 'pickup', source: sky ? 'sky' : 'plant',
        fromDewbloom: !sky && (!opts || opts.fromDewbloom !== false),
        x: x, y: y, targetY: targetY == null ? y : targetY, value: value == null ? C.DEW_VALUE : value,
        state: 'FALLING', ttl: C.PICKUP_TTL, age: 0, fromX: x, fromY: y, t: 0, alpha: 1, dead: false,
        vx: 0, vy: 0, _dur: 0
      };
      if (!sky) {
        // A little hop out of the bloom, then settle at targetY.
        p.vx = (this.rng() - 0.5) * 60;
        p.vy = -240;
      }
      this.pickups.push(p);
      return p;
    }

    /* Seed packets for the Coin Garden: 0-2 per match, carried by random Gloomlings. The plan is rolled at the start from the
     * match seed with its own RNG, so it never disturbs lanes, waves or sky dew. */
    _planSeedDrops(seed) {
      var GD = BB.PROG && BB.PROG.GARDEN, plan = (this._seedPlan = {});
      if (!GD || !GD.DROP_CHANCES || !this.rules || this.rules.mode === 'classic') return;
      var rng = BB.util.makeRng((seed ^ 0x2545f491) >>> 0), i;
      var x = rng(), count = 0;
      while (count < GD.DROP_CHANCES.length - 1 && x >= GD.DROP_CHANCES[count]) { x -= GD.DROP_CHANCES[count]; count++; }
      var kills = 0, waves = this.rules.waves;
      if (waves) for (i = 0; i < waves.length; i++) kills += (waves[i].enemies || []).length;
      else kills = GD.DROP_WITHIN_KILLS;
      var crops = GD.CROPS.filter(function (c) { return c.dropWeight > 0; });
      var total = crops.reduce(function (s, c) { return s + c.dropWeight; }, 0);
      count = Math.min(count, kills);
      while (count > 0 && crops.length) {
        var at = 1 + Math.floor(rng() * kills);
        if (plan[at]) continue; // one packet per Gloomling
        var w = rng() * total, k = 0;
        while (k < crops.length - 1 && w >= crops[k].dropWeight) { w -= crops[k].dropWeight; k++; }
        plan[at] = crops[k].id;
        count--;
      }
    }

    /** Called by the roster after each kill. The packet is the player's from this moment; picking it up is only the flourish. */
    dropSeedFor(e) {
      var id = this._seedPlan && this._seedPlan[this.stats.kills];
      if (!id) return null;
      delete this._seedPlan[this.stats.kills];
      this.stats.seeds[id] = (this.stats.seeds[id] | 0) + 1;
      var C = BB.CFG, x = BB.util.clamp(e.x, C.LAWN_X + 40, C.LAWN_X + C.COLS * C.TILE_W - 40);
      var p = this.spawnPickup(x, e.y - 50, e.y - 26, 0, { fromDewbloom: false });
      p.source = 'seed'; p.seedId = id; p.vx = 0;
      this.emit('seedDrop', { id: id, x: x, y: e.y, pickup: p });
      return p;
    }

    /** hover: true when the pointer only passes by (dew is picked up that way, crops need a tap). */
    tryCollectAt(x, y, hover) {
      if (this.state !== STATES.PLAYING) return false;
      var C = BB.CFG, best = null, bestD = C.PICKUP_RADIUS;
      for (var i = 0; i < this.pickups.length; i++) {
        var p = this.pickups[i];
        if (p.dead || (p.state !== 'FALLING' && p.state !== 'RESTING')) continue;
        var dd = BB.util.dist(x, y, p.x, p.y);
        if (dd <= bestD) { bestD = dd; best = p; }
      }
      if (!best) return !hover && ((!!this.ex && BB.Expeditions.collect(this, x, y)) || (!!this.hz && BB.Challenges.tap(this, x, y)));
      this._collect(best);
      return true;
    }

    _collect(p) {
      var C = BB.CFG, T = C.DEW_COUNTER_POS;
      p.state = 'COLLECTING';
      p.fromX = p.x; p.fromY = p.y; p.t = 0; p.alpha = 1;
      if (p.source === 'star') { p._dur = 0.5; BB.Orbit.catchStar(this, p); return; }
      if (p.source === 'seed') { // already counted in stats.seeds
        p._dur = 0.45;
        var def = C.DEFENDERS[p.seedId];
        this.addFx({ type: 'float', x: p.x, y: p.y - 30, life: 1.4, size: 20, text: '+1 ' + (def ? def.name : 'Garden') + ' seed', color: '#c8ff9a' });
        this.emit('collect', { value: 0, x: p.x, y: p.y, pickup: p, seed: p.seedId });
        return;
      }
      p._dur = Math.max(0.12, BB.util.dist(p.x, p.y, T.x, T.y) / C.PICKUP_MAGNET_SPEED);
      // Credited immediately (responsive economy); the flight is visual only.
      this.dew += p.value;
      this.stats.dewCollected += p.value;
      if (p.source === 'plant' && p.fromDewbloom) this.stats.dewFromDewbloom += p.value;
      this.addFx({
        type: 'float', x: p.x, y: p.y - 16, life: 0.8,
        text: '+' + p.value, value: p.value,
        color: p.source === 'plant' ? '#ffd85a' : '#8ce0ff'
      });
      this.emit('collect', { value: p.value, x: p.x, y: p.y, pickup: p });
    }

    _updatePickups(dt) {
      var C = BB.CFG, U = BB.util, T = C.DEW_COUNTER_POS;
      for (var i = 0; i < this.pickups.length; i++) {
        var p = this.pickups[i];
        if (p.dead) continue;
        p.age += dt;
        if (p.state === 'FALLING') {
          if (p.source === 'sky') {
            p.y += C.SKY_DEW_FALL_SPEED * dt;
            if (p.y >= p.targetY) { p.y = p.targetY; p.state = 'RESTING'; }
          } else {
            p.vy += PLANT_GRAVITY * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.vy > 0 && p.y >= p.targetY) { p.y = p.targetY; p.vx = 0; p.vy = 0; p.state = 'RESTING'; }
          }
        } else if (p.state === 'RESTING') {
          p.ttl -= dt;
          p.alpha = U.clamp(p.ttl / FADE_TIME, 0, 1);
          if (p.ttl <= 0) { if (p.source === 'seed') this._collect(p); else p.dead = true; }
        } else if (p.state === 'COLLECTING') {
          p.t = Math.min(1, p.t + dt / (p._dur || 0.2));
          var k = U.easeOutCubic(p.t);
          if (p.source === 'star') T = { x: 24, y: 180 }; else T = C.DEW_COUNTER_POS; // stars fly to the tool buttons
          var isSeed = p.source === 'seed'; // packets float up and away; dew flies to its counter
          p.x = U.lerp(p.fromX, isSeed ? p.fromX : T.x, k);
          p.y = U.lerp(p.fromY, isSeed ? p.fromY - 90 : T.y, k);
          if (isSeed) p.alpha = 1 - p.t;
          if (p.t >= 1) p.dead = true;
        }
      }
    }

    _updateSkyDew(dt) {
      var C = BB.CFG;
      if (this.rules && this.rules.noSkyDew) return;
      var total = (this.rules && this.rules.skyDew && this.rules.skyDew.total) || 0;
      if (total && this._skyDrops >= total) return;
      this._skyT -= dt * this.weatherStat('skyDewRate', 1);
      if (this._skyT > 0) return;
      var rng = this._skyRng, sky = (this.rules && this.rules.skyDew) || {};
      var minI = sky.min != null ? sky.min : (C.SKY_DEW_MIN != null ? C.SKY_DEW_MIN : 3.0);
      var maxI = sky.max != null ? sky.max : (C.SKY_DEW_MAX != null ? C.SKY_DEW_MAX : 4.0);
      // Strict single-drop reset (never burst-spawns multiple sky drops on one tick).
      this._skyT = minI + rng() * Math.max(0, maxI - minI);
      var maxActive = sky.maxActive != null ? sky.maxActive : (C.SKY_DEW_MAX_ACTIVE != null ? C.SKY_DEW_MAX_ACTIVE : 6);
      var activeSky = 0;
      for (var i = 0; i < this.pickups.length; i++) {
        var pk = this.pickups[i];
        if (!pk.dead && pk.source === 'sky' && pk.state !== 'COLLECTING') activeSky++;
      }
      if (activeSky >= maxActive) return;
      var lawnW = C.COLS * C.TILE_W, lawnH = C.ROWS * C.TILE_H;
      var x = C.LAWN_X + 40 + rng() * (lawnW - 80);
      var targetY = C.LAWN_Y + 50 + rng() * (lawnH - 100);
      var skyVal = sky.value != null ? sky.value : (C.SKY_DEW_VALUE != null ? C.SKY_DEW_VALUE : 10);
      var p = this.spawnPickup(x, C.HUD_H - 30, targetY, skyVal, { sky: true });
      this.emit('dewSpawn', { pickup: p, sky: true });
      this._skyDrops++;
      if (total && this._skyDrops === total) this.emit('skyDry', {});
    }

    /* ------------------------------------------------------------------ fx */

    addFx(obj) {
      if (!obj) return obj;
      if (obj.t == null) obj.t = 0;
      if (obj.life == null) obj.life = 0.5;
      this.fx.push(obj);
      return obj;
    }

    addDecal(obj) {
      if (!obj) return obj;
      if (obj.type == null) obj.type = 'scorch';
      if (obj.t == null) obj.t = 0;
      if (obj.life == null) obj.life = 10;
      if (obj.r == null) obj.r = 70;
      this.decals.push(obj);
      return obj;
    }

    addShake(mag, time) {
      mag = mag || 0; time = time || 0;
      if (mag >= this.shake.mag || time > this.shake.t) {
        this._shakeBase = Math.max(mag, this.shake.mag);
        this._shakeDur = Math.max(time, this.shake.t);
        this.shake.t = this._shakeDur;
        this.shake.mag = this._shakeBase;
      }
    }

    _updateFx(dt) {
      var i;
      for (i = 0; i < this.fx.length; i++) this.fx[i].t += dt;
      for (i = 0; i < this.decals.length; i++) this.decals[i].t += dt;
      compact(this.fx, function (f) { return f.t < f.life; });
      compact(this.decals, function (d) { return d.t < d.life; });
      if (this.shake.t > 0) {
        this.shake.t = Math.max(0, this.shake.t - dt);
        this.shake.mag = this._shakeDur > 0 ? this._shakeBase * (this.shake.t / this._shakeDur) : 0;
        if (this.shake.t <= 0) { this.shake.mag = 0; this._shakeBase = 0; this._shakeDur = 0; }
      }
    }

    /* ------------------------------------------------------------------ spawning */

    spawnProjectile(type, row, x, y, opts) {
      var p = null;
      if (BB.Projectiles && typeof BB.Projectiles.create === 'function') {
        p = BB.Projectiles.create(type, row, x, y, this, opts);
      }
      if (!p) {
        p = {
          id: BB.util.uid(), kind: 'projectile', type: type, row: row, x: x, y: y, vx: BB.CFG.PROJECTILE_SPEED,
          damage: (opts && opts.damage) || 20, slow: type === 'frost',
          sourceDefId: opts && opts.sourceDefId != null ? opts.sourceDefId : (opts && opts.from != null ? opts.from : null),
          sourceDef: (opts && opts.sourceDef) || null,
          dead: false
        };
      }
      if (p.row == null) p.row = row;
      this.projectiles.push(p);
      return p;
    }

    /** opts.x: spawn x (boss summons). opts.mult: {hp, armor, speed} multipliers (Endless waves). */
    spawnEnemy(type, row, opts) {
      var C = BB.CFG, U = BB.util;
      row = U.clamp(row | 0, 0, C.ROWS - 1);
      var atX = opts && typeof opts.x === 'number' ? opts.x : null;
      if (!this.canEnterLane(type, row, atX)) {
        var allowed = this._nearestOpenRow(row, type, atX);
        if (allowed < 0) { type = this._waterForm(type); allowed = this._nearestOpenRow(row); }
        row = allowed;
      }
      var e = null;
      if (BB.Enemies && typeof BB.Enemies.create === 'function') e = BB.Enemies.create(type, row, this, opts);
      if (!e) {
        var def = this._stats(type) || C.ENEMIES.gloomling;
        e = {
          id: U.uid(), kind: 'enemy', type: type, row: row, x: C.ENEMY_SPAWN_X, y: U.rowY(row), hp: def.hp, maxHp: def.hp,
          armor: def.armor ? { kind: def.armor.kind, hp: def.armor.hp, maxHp: def.armor.hp } : null,
          state: 'WALKING', slowT: 0, burnT: 0, flash: 0, animT: 0, dyingT: 0, leapT: 0, leapFromX: 0, leapToX: 0,
          hasLeapt: false, target: null, dead: false, speed: def.speed
        };
      }
      if (e.row == null) e.row = row;
      if (opts && typeof opts.x === 'number') e.x = opts.x;
      if (e.x == null) e.x = C.ENEMY_SPAWN_X;
      if (e.y == null) e.y = U.rowY(row);
      if (opts && opts.mult) this._applyMult(e, opts.mult);
      if (this.rules && this.rules.oddSizes && !this._isBoss(e)) this._oddSize(e, this.rules.oddSizes);
      e.metAt = this.time;
      if (this._isBoss(e) && this.stats) this.stats.bossMet[e.type] = 1;
      this.enemies.push(e);
      return e;
    }

    _applyMult(e, m) {
      var hm = m.hp || 1, am = m.armor || 1, sm = m.speed || 1;
      if (hm !== 1) {
        e.hp = Math.round(e.hp * hm);
        e.maxHp = Math.round((e.maxHp || e.hp / hm) * hm);
      }
      if (am !== 1 && e.armor) {
        e.armor.hp = Math.round(e.armor.hp * am);
        if (e.armor.maxHp != null) e.armor.maxHp = Math.round(e.armor.maxHp * am);
      }
      if (sm !== 1 && typeof e.speed === 'number') e.speed *= sm;
      e.waveMult = { hp: hm, armor: am, speed: sm };
    }

    /** Silly stages: a random size. Big ones are tough and slow, small ones weak and quick. */
    _oddSize(e, r) {
      var k = r.min + this._sizeRng() * (r.max - r.min), was = e.waveMult || { hp: 1, armor: 1, speed: 1 };
      var tough = Math.pow(k, 1.5);
      this._applyMult(e, { hp: tough, armor: tough, speed: 1 / k });
      e.waveMult = { hp: was.hp * tough, armor: was.armor * tough, speed: was.speed / k };
      e.scale = Math.min(2, (e.scale || 1) * k);
    }

    /** Nearest open row; with a type, the nearest one that type may walk (-1 if there is none). */
    _nearestOpenRow(row, type, x) {
      var open = this._openRows, best = type ? -1 : open[0], bd = Infinity;
      for (var i = 0; i < open.length; i++) {
        if (type && !this.canEnterLane(type, open[i], x)) continue;
        var d = Math.abs(open[i] - row);
        if (d < bd) { bd = d; best = open[i]; }
      }
      return best;
    }

    /* ------------------------------------------------------------------ spatial queries */

    _rebuildLanes() {
      var lanes = this._lanes, i;
      for (i = 0; i < lanes.length; i++) lanes[i].length = 0;
      for (i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (!alive(e)) continue;
        var lane = lanes[e.row];
        if (lane) lane.push(e);
      }
      for (i = 0; i < lanes.length; i++) lanes[i].sort(function (a, b) { return a.x - b.x; });
    }

    /** Living enemies in a row, sorted by x ascending. Rebuilt once per tick; do not mutate. */
    enemiesInRow(row) {
      return this._lanes[row] || [];
    }

    firstEnemyAhead(row, x, maxX) {
      if (maxX == null) maxX = BB.CFG.TARGET_MAX_X;
      var lane = this._lanes[row];
      if (!lane) return null;
      for (var i = 0; i < lane.length; i++) {
        var e = lane[i];
        if (!alive(e) || e.burrowed) continue; // may have died earlier this tick; nobody can aim at a tunnel
        if (e.x > maxX) return null;
        if (e.x >= x - 10) return e;
      }
      return null;
    }

    priorityTarget(row, minX, maxX) {
      var raw = this.enemiesInRow(row);
      if (!raw || !raw.length) return null;
      var lo = (minX || 0) - 10;
      var hi = maxX || BB.CFG.TARGET_MAX_X;
      var lane = [];
      for (var i = 0; i < raw.length; i++) {
        var e = raw[i];
        if (!alive(e) || e.burrowed) continue;
        if (e.x >= lo && e.x <= hi) lane.push(e);
      }
      if (!lane.length) return null;
      if (this.targetMode === 'front') return lane[0];
      if (this.targetMode === 'boss') {
        for (var j = 0; j < lane.length; j++) {
          if (lane[j].boss || lane[j].elite || this._isBoss(lane[j]) || (lane[j].stats && lane[j].stats.elite)) {
            return lane[j];
          }
        }
        return lane[0];
      }
      if (this.targetMode === 'strong') {
        var best = lane[0], bestHp = effHp(best);
        for (var k = 1; k < lane.length; k++) {
          var cand = lane[k], hp = effHp(cand);
          if (hp > bestHp || (hp === bestHp && cand.x < best.x)) {
            best = cand;
            bestHp = hp;
          }
        }
        return best;
      }
      return lane[0];
    }

    enemiesInRect(x0, y0, x1, y1) {
      var out = [];
      var ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (alive(e) && e.x >= ax && e.x <= bx && e.y >= ay && e.y <= by) out.push(e);
      }
      return out;
    }

    /* ------------------------------------------------------------------ wave preview & endless blessings */

    /** Up to 5 distinct enemy type IDs in the next unspawned wave, or [] if none remain. */
    nextWavePreview() {
      try {
        if (!this.wave || this.wave.spawnedAll) return [];
        var w = this._waveAt(this.wave.index);
        if (!w || typeof w !== 'object') return [];
        var list = Array.isArray(w.enemies) ? w.enemies : (typeof w.boss === 'string' ? [w.boss] : null);
        if (!list || !list.length) return [];
        var seen = {}, out = [];
        for (var i = 0; i < list.length; i++) {
          var raw = list[i];
          var name = typeof raw === 'string' ? raw : (raw && typeof raw.type === 'string' ? raw.type : null);
          var id = name ? this._waveType(name) : null;
          if (id && !seen[id]) {
            seen[id] = true;
            out.push(id);
            if (out.length >= 5) break;
          }
        }
        return out;
      } catch (err) {
        return [];
      }
    }

    nextWaveEnemies() { return this.nextWavePreview(); }

    _offerBlessing(waveNum) {
      var src = (BB.PROG && Array.isArray(BB.PROG.BLESSINGS)) ? BB.PROG.BLESSINGS : [];
      if (!src.length) return false;
      var pool = src.slice();
      var rng = this._blessingRng || this.rng;
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }
      var picked = pool.slice(0, Math.min(3, pool.length)).map(clone);
      this.blessingDraft = { wave: waveNum, choices: picked };
      this.blessingChoices = picked;
      this.emit('blessingOffer', { wave: waveNum, choices: picked });
      return true;
    }

    pickBlessing(id) {
      if (!this.blessingDraft || !Array.isArray(this.blessingDraft.choices)) return false;
      var blessing = null, i;
      for (i = 0; i < this.blessingDraft.choices.length; i++) {
        if (this.blessingDraft.choices[i] && this.blessingDraft.choices[i].id === id) {
          blessing = this.blessingDraft.choices[i];
          break;
        }
      }
      if (!blessing) return false;

      var defs = (this.rules && this.rules.defenders) || {};
      var C = BB.CFG, k, st, d;

      if (id === 'rapidRoots') {
        for (k in defs) {
          st = defs[k];
          if (st && typeof st.fireInterval === 'number' && st.fireInterval > 0) st.fireInterval *= 0.88;
        }
      } else if (id === 'deepDew') {
        this.dew += 125;
        if (defs.dewbloom) defs.dewbloom.produceValue = (defs.dewbloom.produceValue || C.DEW_VALUE) + 10;
      } else if (id === 'ironBark') {
        for (k in defs) {
          st = defs[k];
          if (st && typeof st.hp === 'number' && st.hp > 0 && st.hp < 9000) st.hp = Math.round(st.hp * 1.25);
        }
        for (i = 0; i < this.defenders.length; i++) {
          d = this.defenders[i];
          if (!d || d.dead || d.state === 'DYING' || d.maxHp >= 9000) continue;
          d.maxHp = Math.round(d.maxHp * 1.25);
          d.hp = Math.min(d.maxHp, d.hp + Math.round(d.maxHp * 0.25));
        }
      } else if (id === 'frostBite') {
        if (defs.frostThistle) {
          defs.frostThistle.slowDuration = (defs.frostThistle.slowDuration || C.SLOW_DURATION) + 2;
        }
        for (k in defs) {
          st = defs[k];
          if (st && (st.projectile === 'seed' || st.projectile === 'frost') && typeof st.damage === 'number') {
            st.damage = Math.round(st.damage * 1.2);
          }
        }
      } else if (id === 'superSurge') {
        this.superCharge = this.superNeed;
        this.superNeed = Math.max(3, this.superNeed - 2);
        this.emit('superReady', { charge: this.superCharge, need: this.superNeed });
      } else if (id === 'guardRally') {
        var restored = false;
        if (!(this.rules && this.rules.noGuards)) {
          for (var r = 0; r < this.sweepers.length; r++) {
            if (!this.laneOpen(r)) continue;
            if (this.sweepers[r] && this.sweepers[r].state === 'USED') {
              this.sweepers[r].state = 'READY';
              this.sweepers[r].x = C.SWEEPER_X;
              delete this.sweepers[r]._knocked;
              restored = true;
              break;
            }
          }
        }
        if (!restored) this.dew += 150;
      }

      this.blessings.push(id);
      this.blessingDraft = null;
      this.blessingChoices = null;
      this.addFx({
        type: 'blessing',
        x: C.LAWN_X + C.COLS * C.TILE_W * 0.5,
        y: C.LAWN_Y + C.ROWS * C.TILE_H * 0.5,
        life: 0.9
      });
      var payload = { id: id, blessing: blessing, count: this.blessings.length };
      this.emit('blessingPick', payload);
      this.emit('blessingPicked', payload);
      return true;
    }

    /* ------------------------------------------------------------------ wave director */

    /** Open rows this type may use. Water walkers (bosses aside) keep to the water lanes when the stage has any. */
    _rowsFor(type) {
      var self = this, st = this._stats(type);
      var rows = this._openRows.filter(function (r) { return self.canEnterLane(type, r); });
      if (st && st.waterWalk && !st.boss) {
        var wet = rows.filter(function (r) { return self.waterAhead(r); });
        if (wet.length) return wet;
      }
      return rows.length ? rows : this._openRows;
    }

    /** Seeded row pick among the OPEN lanes this type may walk, avoiding the same row twice in a row when possible. */
    _pickRow(type) {
      var wd = this._wd, rng = this._waveRng, open = type ? this._rowsFor(type) : this._openRows, n = open.length;
      var k = Math.floor(rng() * n);
      if (n > 1 && open[k] === wd.lastRow) {
        k = (k + 1 + Math.floor(rng() * (n - 1))) % n;
      }
      var r = open[k];
      wd.lastRow = r;
      return r;
    }

    _aliveEffHp() {
      var sum = 0, i;
      for (i = 0; i < this.enemies.length; i++) if (alive(this.enemies[i])) sum += effHp(this.enemies[i]);
      var q = this._wd.queue;
      for (i = 0; i < q.length; i++) sum += effHpOfStats(this._stats(q[i].type), q[i].mult);
      return sum;
    }

    _launchWave(i) {
      var w = this._waveAt(i), wd = this._wd, wave = this.wave;
      if (!w) return;
      var total = 0;
      var list = w.enemies || [];
      for (var k = 0; k < list.length; k++) {
        var type = this._waveType(list[k]), st = this._stats(type);
        var isBoss = !!(st && st.boss);
        var mult = (isBoss ? w.bossMult : w.mult) || null;
        total += effHpOfStats(st, mult);
        var it = { type: type, row: this._pickRow(type), at: k * (w.stagger || 0), mult: mult };
        if (isBoss && !w.endless) {
          it.bossNo = ++this._bossNo;
          it.finalBoss = !!w.final && this._bossNo === this._bossTotal; // the last and strongest one
        }
        wd.queue.push(it);
      }
      wd.lastHp = total;
      wd.since = 0;
      wd.warnFor = -1;
      wave.index = i + 1;
      wave.isFinal = !!w.final;
      if (this.stats.wavesSurvived < i) this.stats.wavesSurvived = i;
      this.emit('waveStart', { index: i, flag: !!w.flag, final: !!w.final, boss: !!w.boss, endless: !!w.endless, number: i + 1 });
      if (w.final) this.emit('finalWave', { index: i });
      if (i > 0 && this.rules.waveDew) {
        this.dew += this.rules.waveDew;
        this.addFx({ type: 'float', x: BB.CFG.LAWN_X + 150, y: BB.CFG.LAWN_Y + 40, life: 1.8, size: 26, text: '+' + this.rules.waveDew + ' dew', color: '#8ce0ff' });
      }
      this._flushSpawnQueue(0);
    }

    _flushSpawnQueue(dt) {
      var q = this._wd.queue, w = 0;
      for (var i = 0; i < q.length; i++) {
        var it = q[i];
        it.at -= dt;
        if (it.at <= 0) {
          var so = it.mult ? { mult: it.mult } : {}, ax = this._ambushX(it.type, it.row);
          if (ax != null) so.x = ax;
          var e = this.spawnEnemy(it.type, it.row, so);
          if (ax != null) {
            this.addFx({ type: 'splash', x: e.x, y: e.y, life: 0.7 });
            this.emit('splash', { enemy: e, row: e.row, x: e.x, y: e.y });
            if (!this._ambushed) { this._ambushed = true; this.emit('ambush', { enemy: e }); }
          }
          if (it.bossNo) {
            e.bossNo = it.bossNo; e.bossTotal = this._bossTotal; e.finalBoss = it.finalBoss;
            if (e.finalBoss && this._bossTotal > 1) e.scale *= 1.12; // looks the part
            this.emit('bossSpawn', { enemy: e, number: e.bossNo, total: e.bossTotal, final: e.finalBoss });
          }
        }
        else q[w++] = it;
      }
      q.length = w;
    }

    _updateWaves(dt) {
      var C = BB.CFG, wd = this._wd, wave = this.wave;
      if (this._isSandbox()) {
        wave.spawnedAll = false;
        return;
      }
      wd.since += dt;
      this._flushSpawnQueue(dt);

      if (wave.flagWarnT > 0) {
        wave.flagWarnT -= dt;
        if (wave.flagWarnT <= 0) {
          wave.flagWarnT = 0;
          this._launchWave(wd.warnFor);
        }
      } else if (wave.index < wave.total) {
        var w = this._waveAt(wave.index);
        var due = wd.since >= w.delay;
        if (!due && w.hpTrigger > 0 && wd.since >= (w.minGap || 0) && wd.lastHp > 0) {
          due = this._aliveEffHp() < w.hpTrigger * wd.lastHp;
        }
        if (this.rules.rush && wave.index > 0 && BB.Challenges) due = BB.Challenges.rushDue(this, dt); // boss rush: when the last boss is down
        if (this.ex) due = BB.Expeditions.waveDue(this, w, due);
        if (due) {
          if (w.flag) {
            wave.flagWarnT = C.FLAG_WARN;
            wd.warnFor = wave.index;
            if (w.final) wave.isFinal = true;
            this.emit('flagWarn', { index: wave.index, final: !!w.final });
          } else {
            this._launchWave(wave.index);
          }
        }
      }

      wave.spawnedAll = !wave.endless && wave.index >= wave.total && wd.queue.length === 0 && wave.flagWarnT <= 0;

      // The current wave counts as survived once it is fully spawned and cleared.
      if (wave.index > 0 && wd.queue.length === 0 && this.stats.wavesSurvived < wave.index && !this._anyAlive()) {
        this.stats.wavesSurvived = wave.index;
      }

      if (wave.endless) {
        var ew = this._waveAt(wave.index);
        wave.progress = wave.flagWarnT > 0 ? 1 : BB.util.clamp(wd.since / (ew.delay || 1), 0, 1);
        return;
      }

      // Smooth, monotonic progress: time within the upcoming wave's delay interpolates toward it.
      var target;
      if (wave.index >= wave.total) target = 1;
      else {
        var nw = this._waveAt(wave.index);
        var frac = wave.flagWarnT > 0 ? 1 - wave.flagWarnT / C.FLAG_WARN : BB.util.clamp(wd.since / (nw.delay || 1), 0, 1);
        target = (wave.index + frac * 0.98) / wave.total;
      }
      var p = wave.progress + (target - wave.progress) * Math.min(1, dt * 4);
      if (Math.abs(target - p) < 0.0005) p = target;
      wave.progress = BB.util.clamp(Math.max(wave.progress, p), 0, 1);
    }

    _anyAlive() {
      for (var i = 0; i < this.enemies.length; i++) if (alive(this.enemies[i])) return true;
      return false;
    }

    _isBoss(e) {
      if (e.boss) return true;
      if (e.stats && e.stats.boss) return true;
      var st = this._stats(e.type);
      return !!(st && st.boss);
    }

    /* ------------------------------------------------------------------ sweepers */

    _updateSweepers(dt) {
      var C = BB.CFG;
      for (var r = 0; r < this.sweepers.length; r++) {
        var s = this.sweepers[r], lane = this._lanes[r], i, e;
        if (s.state === 'READY') {
          for (i = 0; i < lane.length; i++) {
            e = lane[i];
            if (alive(e) && e.x < C.SWEEPER_TRIGGER_X) {
              s.state = 'ACTIVE';
              this.stats.sweepersUsed++;
              this.emit('sweeper', { row: r });
              this._spendGuard(r);
              break;
            }
          }
        }
        if (s.state === 'ACTIVE') {
          s.x += C.SWEEPER_SPEED * dt;
          for (i = 0; i < this.enemies.length; i++) {
            e = this.enemies[i];
            if (e.row !== r || !alive(e)) continue;
            if (e.x >= s.x + SWEEP_REACH) continue;
            if (this._isBoss(e)) {
              // Bosses are knocked back, never swept away; the beetle keeps moving.
              var handled = false;
              if (BB.Enemies && typeof BB.Enemies.onSweeper === 'function') handled = BB.Enemies.onSweeper(e, this);
              if (!handled) {
                s._knocked = s._knocked || {};
                if (!s._knocked[e.id]) {
                  s._knocked[e.id] = true;
                  e.x = Math.min(C.ENEMY_SPAWN_X, e.x + 100);
                  e.flash = C.HIT_FLASH;
                  this.emit('bossKnockback', { enemy: e });
                }
              }
              continue;
            }
            this._killEnemy(e, 'sweeper');
          }
          if (s.x > C.STAGE_W + 60) s.state = 'USED';
        }
      }
    }

    /* ------------------------------------------------------------------ house guards */

    _guardX() {
      var C = BB.CFG;
      return C.HOUSE_GUARD_X != null ? C.HOUSE_GUARD_X : 118;
    }

    /** A Gloomling reached the house: this lane's guard is spent (the beetle intercepts and clears the lane). */
    _spendGuard(row) {
      var U = BB.util, gx = this._guardX(), gy = U ? U.rowY(row) : 0;
      this.addFx({ type: 'guardLost', x: gx, y: gy, row: row, life: 1.2 });
      this.addFx({ type: 'float', text: 'Guard lost!', x: gx + 62, y: gy - 36, life: 1.7, size: 20, color: '#ffd27a' });
      this.addShake(3, 0.18);
      this.emit('guardLost', { row: row, guardsLeft: this.guardsLeft() });
    }

    /** A Gloomling reached a house lane whose guard is already spent: the run is over. */
    _breachHouse(row, enemy) {
      var U = BB.util, gx = this._guardX(), gy = U ? U.rowY(row) : 0;
      this.addFx({ type: 'guardLost', x: gx, y: gy, row: row, life: 1.3, big: true });
      this.addFx({ type: 'float', text: 'Breached!', x: gx + 62, y: gy - 36, life: 2, size: 22, color: '#ff8a6a' });
      this.emit('guardBreach', { row: row, enemy: enemy || null });
    }

    _killEnemy(e, source) {
      if (BB.Enemies && typeof BB.Enemies.kill === 'function') BB.Enemies.kill(e, this, source);
      else {
        e.state = 'DYING'; e.dyingT = 0; e.hp = 0;
        this.stats.kills++;
        this.emit('enemyDie', { enemy: e, source: source });
        this._onEnemyPop(e, source);
      }
    }

    /* ------------------------------------------------------------------ main step */

    update(dt) {
      if (this.state !== STATES.PLAYING) return;
      if (this.blessingDraft && this.autoPauseBlessing) return;
      var C = BB.CFG, i, n;
      dt = BB.util.clamp(+dt || 0, 0, C.MAX_FRAME_DT);
      if (dt <= 0) return;

      // 1. time and cooldowns
      this.time += dt;
      this.stats.time = this.time;
      this._updateCombo(dt);
      for (var id in this.cards) {
        var card = this.cards[id];
        if (card.cooldownLeft > 0) card.cooldownLeft = Math.max(0, card.cooldownLeft - dt);
      }

      // 2. sky dew, 3. waves, 4. lane index
      this._updateSkyDew(dt);
      this._updateBelt(dt);
      this._updateWaves(dt);
      if (this._isEndless() && !this.blessingDraft && this.stats.wavesSurvived >= this._nextBlessingWave) {
        var bEvery = (BB.PROG && BB.PROG.ENDLESS && BB.PROG.ENDLESS.blessingEvery) || 5;
        var bWave = this._nextBlessingWave;
        this._nextBlessingWave += bEvery;
        this._offerBlessing(bWave);
      }
      this._rebuildLanes();

      // 5. defenders
      var D = BB.Defenders, E = BB.Enemies, P = BB.Projectiles;
      if (D && typeof D.update === 'function') {
        for (i = 0, n = this.defenders.length; i < n; i++) {
          if (!this.defenders[i].dead) D.update(this.defenders[i], dt, this);
        }
      }
      // 6. enemies (DYING ones still update so Lane B can count dyingT and flag dead)
      for (i = 0, n = this.enemies.length; i < n; i++) {
        var e = this.enemies[i];
        if (e.dead) continue;
        if (E && typeof E.update === 'function') E.update(e, dt, this);
        else if (e.state === 'DYING') { e.dyingT += dt; if (e.dyingT >= 0.6) e.dead = true; }
      }
      // 7. projectiles
      for (i = 0, n = this.projectiles.length; i < n; i++) {
        var p = this.projectiles[i];
        if (p.dead) continue;
        if (P && typeof P.update === 'function') P.update(p, dt, this);
        else p.x += (p.vx || C.PROJECTILE_SPEED) * dt;
      }

      this._updateWeather(dt);
      if (BB.Challenges) BB.Challenges.update(this, dt);
      if (BB.Orbit && this.sp) BB.Orbit.update(this, dt);
      if (this.ex) BB.Expeditions.update(this, dt);

      // 8. sweepers, 9. pickups, 10. fx
      this._updateSweepers(dt);
      this._updatePickups(dt);
      this._updateFx(dt);

      // 11. cleanup
      this._cleanup();

      // 12. win / loss
      this._checkEnd();
    }

    _cleanup() {
      var C = BB.CFG, M = C.CLEANUP_MARGIN, minX = -M, maxX = C.STAGE_W + M, minY = -M, maxY = C.STAGE_H + M;
      var grid = this.grid, mounts = this.mounts, self = this;
      compact(this.defenders, function (d) {
        if (d.dead) {
          if (self._inBounds(d.row, d.col)) {
            if (grid[d.row][d.col] === d) grid[d.row][d.col] = null;
            if (mounts && mounts[d.row][d.col] === d) mounts[d.row][d.col] = null;
          }
          return false;
        }
        return true;
      });
      compact(this.enemies, function (e) {
        if (e.dead) return false;
        if (e.x < minX || e.x > maxX + 200) { e.dead = true; return false; }
        return true;
      });
      compact(this.projectiles, function (p) {
        if (p.dead) return false;
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) { p.dead = true; return false; }
        return true;
      });
      compact(this.pickups, function (p) { return !p.dead; });
    }

    _checkEnd() {
      var C = BB.CFG;
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (!alive(e) || e.x >= C.HOUSE_X) continue;
        var s = this.sweepers[e.row];
        // A lane whose guard is already spent has nothing left to stop a second breach there.
        if (!s || (s.state !== 'READY' && s.state !== 'ACTIVE')) {
          this._breachHouse(e.row, e);
          this._lose('breach', e.row);
          return;
        }
      }
      var goal = this.ex ? BB.Expeditions.result(this) : null;
      if (goal && goal !== 'won') { this._lose(goal, -1); return; }
      if (goal === 'won') for (i = 0; i < this.enemies.length; i++) this._killEnemy(this.enemies[i], 'dawn'); // the garden drives the rest off
      if (goal === 'won' || (this.wave.spawnedAll && this.enemies.length === 0)) {
        this.state = STATES.WON;
        this.selected = null;
        this.hover = null;
        if (!this.ex && this.wave.total !== Infinity) this.stats.wavesSurvived = this.wave.total;
        if (typeof this.addFx === 'function') {
          this.addFx({ type: 'confetti', x: C.LAWN_X + C.COLS * C.TILE_W * 0.5, y: C.LAWN_Y + 90, life: 1.6 });
        }
        this._emitMatchEnd(true);
        this.emit('win', { stats: this.stats, mode: this.rules.mode });
      }
    }

    /** reason: 'breach' (a Gloomling got into the house) or the Expedition goal that was missed. */
    _lose(reason, row) {
      this.state = STATES.LOST;
      this.lostRow = row;
      this.loseReason = reason;
      this.selected = null;
      this.hover = null;
      this._emitMatchEnd(false);
      this.emit('lose', { row: row, reason: reason, stats: this.stats, mode: this.rules.mode });
    }
  }

  Game.STATES = STATES;
  BB.Game = Game;
})();
