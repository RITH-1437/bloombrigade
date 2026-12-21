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
 *  - canPlace may also return reason 'unknown' for an unknown defender id.
 *  - Extra event: 'ready' is emitted by main.js after boot (not by Game).
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var STATES = { MENU: 'MENU', PLAYING: 'PLAYING', PAUSED: 'PAUSED', WON: 'WON', LOST: 'LOST' };
  var PLANT_GRAVITY = 900;
  var FADE_TIME = 2;
  var SWEEP_REACH = 40;

  function effHpOfType(C, type) {
    var def = C.ENEMIES[type];
    if (!def) return 0;
    return (def.hp || 0) + (def.armor ? def.armor.hp || 0 : 0);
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
      this._reset();
      this.state = STATES.MENU;
    }

    /* ------------------------------------------------------------------ lifecycle */

    _reset() {
      var C = BB.CFG, U = BB.util, r, c;
      this.time = 0;
      this.dew = C.START_DEW;
      this.rng = U.makeRng(C.RNG_SEED);
      this._waveRng = U.makeRng((C.RNG_SEED ^ 0x5bd1e995) >>> 0);
      this._skyRng = U.makeRng((C.RNG_SEED + 0x9e3779b9) >>> 0);

      this.grid = [];
      for (r = 0; r < C.ROWS; r++) {
        var row = [];
        for (c = 0; c < C.COLS; c++) row.push(null);
        this.grid.push(row);
      }
      this.defenders = [];
      this.enemies = [];
      this.projectiles = [];
      this.pickups = [];
      this.fx = [];
      this.decals = [];

      this.sweepers = [];
      for (r = 0; r < C.ROWS; r++) {
        this.sweepers.push({ row: r, x: C.SWEEPER_X, y: U.rowY(r), state: 'READY' });
      }

      this.cards = {};
      for (var i = 0; i < C.CARD_ORDER.length; i++) {
        var id = C.CARD_ORDER[i], d = C.DEFENDERS[id];
        var init = d.initialCooldown || 0;
        this.cards[id] = { id: id, cost: d.cost, cooldownLeft: init, cooldownTotal: init > 0 ? init : d.cooldown };
      }

      this.selected = null;
      this.hover = null;
      this.shake = { t: 0, mag: 0 };
      this._shakeBase = 0;
      this._shakeDur = 0;
      this.stats = { kills: 0, planted: 0, dewCollected: 0, shoveled: 0, time: 0 };
      this.lostRow = -1;

      this._lanes = [];
      for (r = 0; r < C.ROWS; r++) this._lanes.push([]);

      this._skyT = C.SKY_DEW_FIRST;
      this._resetWaves();
    }

    _resetWaves() {
      var C = BB.CFG, W = C.WAVES || [];
      var flagsAt = [], flagsFrac = [];
      for (var i = 0; i < W.length; i++) {
        if (W[i].flag) { flagsAt.push(i); flagsFrac.push((i + 1) / W.length); }
      }
      this.wave = {
        index: 0, total: W.length, progress: 0, flagWarnT: 0, isFinal: false,
        flagsAt: flagsAt, flagsFrac: flagsFrac, spawnedAll: W.length === 0
      };
      this._wd = { since: 0, lastHp: 0, warnFor: -1, queue: [], lastRow: -1 };
    }

    start() {
      this._reset();
      this.state = STATES.PLAYING;
      this.emit('start', {});
    }

    restart() { this.start(); }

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
      if (sel && sel.type !== 'card' && sel.type !== 'shovel') sel = null;
      this.selected = sel ? (sel.type === 'card' ? { type: 'card', id: sel.id } : { type: 'shovel' }) : null;
      this.emit('select', { selected: this.selected });
    }

    _inBounds(row, col) {
      var C = BB.CFG;
      return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < C.ROWS && col >= 0 && col < C.COLS;
    }

    canPlace(row, col, defId) {
      var C = BB.CFG;
      if (this.state !== STATES.PLAYING) return { ok: false, reason: 'state' };
      if (!this._inBounds(row, col)) return { ok: false, reason: 'bounds' };
      var def = C.DEFENDERS[defId], card = this.cards[defId];
      if (!def || !card) return { ok: false, reason: 'unknown' };
      if (this.grid[row][col]) return { ok: false, reason: 'occupied' };
      if (this.dew < def.cost) return { ok: false, reason: 'dew' };
      if (card.cooldownLeft > 0) return { ok: false, reason: 'cooldown' };
      return { ok: true, reason: '' };
    }

    tryPlace(row, col, defId) {
      var chk = this.canPlace(row, col, defId);
      if (!chk.ok) {
        this.emit('denied', { reason: chk.reason, row: row, col: col, id: defId });
        return false;
      }
      var C = BB.CFG, U = BB.util, def = C.DEFENDERS[defId], card = this.cards[defId];
      var d;
      if (BB.Defenders && typeof BB.Defenders.create === 'function') {
        d = BB.Defenders.create(defId, row, col, this);
      }
      if (!d) {
        d = {
          id: U.uid(), kind: 'defender', type: defId, row: row, col: col, x: U.colX(col), y: U.rowY(row),
          hp: def.hp, maxHp: def.hp, state: 'IDLE', animT: 0, flash: 0, shootAnim: 0, pulse: 0, fuse: 0, stage: 0, dead: false
        };
      }
      if (d.row == null) d.row = row;
      if (d.col == null) d.col = col;
      if (d.x == null) d.x = U.colX(col);
      if (d.y == null) d.y = U.rowY(row);
      // Commit atomically (all checks passed above, nothing can fail past this point).
      this.dew -= def.cost;
      card.cooldownTotal = def.cooldown;
      card.cooldownLeft = def.cooldown;
      this.grid[row][col] = d;
      this.defenders.push(d);
      this.stats.planted++;
      this.emit('plant', { def: d, row: row, col: col, id: defId });
      return true;
    }

    tryShovel(row, col) {
      if (this.state !== STATES.PLAYING) { this.emit('denied', { reason: 'state' }); return false; }
      if (!this._inBounds(row, col)) { this.emit('denied', { reason: 'bounds' }); return false; }
      var d = this.grid[row][col];
      if (!d) { this.emit('denied', { reason: 'empty', row: row, col: col }); return false; }
      var C = BB.CFG, def = C.DEFENDERS[d.type];
      var cost = def ? def.cost : 0;
      var refund = Math.floor(cost * C.SHOVEL_REFUND / 5) * 5;
      this.removeDefender(d);
      this.dew += refund;
      this.stats.shoveled++;
      this.addFx({ type: 'dust', x: d.x, y: d.y, life: 0.5 });
      this.addFx({ type: 'float', x: d.x, y: d.y - 70, life: 0.9, text: '+' + refund, value: refund });
      this.emit('shovel', { def: d, refund: refund, row: row, col: col });
      return true;
    }

    defenderAt(row, col) {
      if (!this._inBounds(row, col)) return null;
      return this.grid[row][col] || null;
    }

    removeDefender(d) {
      if (!d) return;
      if (this._inBounds(d.row, d.col) && this.grid[d.row][d.col] === d) this.grid[d.row][d.col] = null;
      d.dead = true;
    }

    /* ------------------------------------------------------------------ pickups */

    spawnPickup(x, y, targetY, value, opts) {
      var C = BB.CFG, sky = !!(opts && opts.sky);
      var p = {
        id: BB.util.uid(), kind: 'pickup', source: sky ? 'sky' : 'plant',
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

    tryCollectAt(x, y) {
      if (this.state !== STATES.PLAYING) return false;
      var C = BB.CFG, best = null, bestD = C.PICKUP_RADIUS;
      for (var i = 0; i < this.pickups.length; i++) {
        var p = this.pickups[i];
        if (p.dead || (p.state !== 'FALLING' && p.state !== 'RESTING')) continue;
        var dd = BB.util.dist(x, y, p.x, p.y);
        if (dd <= bestD) { bestD = dd; best = p; }
      }
      if (!best) return false;
      this._collect(best);
      return true;
    }

    _collect(p) {
      var C = BB.CFG, T = C.DEW_COUNTER_POS;
      p.state = 'COLLECTING';
      p.fromX = p.x; p.fromY = p.y; p.t = 0; p.alpha = 1;
      p._dur = Math.max(0.12, BB.util.dist(p.x, p.y, T.x, T.y) / C.PICKUP_MAGNET_SPEED);
      // Credited immediately (responsive economy); the flight is visual only.
      this.dew += p.value;
      this.stats.dewCollected += p.value;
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
          if (p.ttl <= 0) p.dead = true;
        } else if (p.state === 'COLLECTING') {
          p.t = Math.min(1, p.t + dt / (p._dur || 0.2));
          var k = U.easeOutCubic(p.t);
          p.x = U.lerp(p.fromX, T.x, k);
          p.y = U.lerp(p.fromY, T.y, k);
          if (p.t >= 1) p.dead = true;
        }
      }
    }

    _updateSkyDew(dt) {
      var C = BB.CFG;
      this._skyT -= dt;
      if (this._skyT > 0) return;
      var rng = this._skyRng;
      var minI = C.SKY_DEW_MIN != null ? C.SKY_DEW_MIN : 3.0;
      var maxI = C.SKY_DEW_MAX != null ? C.SKY_DEW_MAX : 4.0;
      // Strict single-drop reset (never burst-spawns multiple sky drops on one tick).
      this._skyT = minI + rng() * Math.max(0, maxI - minI);
      var maxActive = C.SKY_DEW_MAX_ACTIVE != null ? C.SKY_DEW_MAX_ACTIVE : 6;
      var activeSky = 0;
      for (var i = 0; i < this.pickups.length; i++) {
        var pk = this.pickups[i];
        if (!pk.dead && pk.source === 'sky' && pk.state !== 'COLLECTING') activeSky++;
      }
      if (activeSky >= maxActive) return;
      var lawnW = C.COLS * C.TILE_W, lawnH = C.ROWS * C.TILE_H;
      var x = C.LAWN_X + 40 + rng() * (lawnW - 80);
      var targetY = C.LAWN_Y + 50 + rng() * (lawnH - 100);
      var p = this.spawnPickup(x, C.HUD_H - 30, targetY, C.DEW_VALUE, { sky: true });
      this.emit('dewSpawn', { pickup: p, sky: true });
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
          damage: (opts && opts.damage) || 20, slow: type === 'frost', dead: false
        };
      }
      if (p.row == null) p.row = row;
      this.projectiles.push(p);
      return p;
    }

    spawnEnemy(type, row) {
      var C = BB.CFG, U = BB.util;
      row = U.clamp(row | 0, 0, C.ROWS - 1);
      var e = null;
      if (BB.Enemies && typeof BB.Enemies.create === 'function') e = BB.Enemies.create(type, row, this);
      if (!e) {
        var def = C.ENEMIES[type] || C.ENEMIES.gloomling;
        e = {
          id: U.uid(), kind: 'enemy', type: type, row: row, x: C.ENEMY_SPAWN_X, y: U.rowY(row), hp: def.hp, maxHp: def.hp,
          armor: def.armor ? { kind: def.armor.kind, hp: def.armor.hp, maxHp: def.armor.hp } : null,
          state: 'WALKING', slowT: 0, burnT: 0, flash: 0, animT: 0, dyingT: 0, leapT: 0, leapFromX: 0, leapToX: 0,
          hasLeapt: false, target: null, dead: false, speed: def.speed
        };
      }
      if (e.row == null) e.row = row;
      if (e.x == null) e.x = C.ENEMY_SPAWN_X;
      if (e.y == null) e.y = U.rowY(row);
      this.enemies.push(e);
      return e;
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
        if (!alive(e)) continue; // may have died earlier this tick
        if (e.x > maxX) return null;
        if (e.x >= x - 10) return e;
      }
      return null;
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

    /* ------------------------------------------------------------------ wave director */

    _pickRow() {
      var C = BB.CFG, wd = this._wd, rng = this._waveRng;
      var r = Math.floor(rng() * C.ROWS);
      if (C.ROWS > 1 && r === wd.lastRow) {
        r = (r + 1 + Math.floor(rng() * (C.ROWS - 1))) % C.ROWS;
      }
      wd.lastRow = r;
      return r;
    }

    _aliveEffHp() {
      var sum = 0, i, C = BB.CFG;
      for (i = 0; i < this.enemies.length; i++) if (alive(this.enemies[i])) sum += effHp(this.enemies[i]);
      var q = this._wd.queue;
      for (i = 0; i < q.length; i++) sum += effHpOfType(C, q[i].type);
      return sum;
    }

    _launchWave(i) {
      var C = BB.CFG, w = C.WAVES[i], wd = this._wd, wave = this.wave;
      var total = 0;
      for (var k = 0; k < w.enemies.length; k++) {
        var type = w.enemies[k];
        total += effHpOfType(C, type);
        wd.queue.push({ type: type, row: this._pickRow(), at: k * (w.stagger || 0) });
      }
      wd.lastHp = total;
      wd.since = 0;
      wd.warnFor = -1;
      wave.index = i + 1;
      wave.isFinal = !!w.final;
      this.emit('waveStart', { index: i, flag: !!w.flag, final: !!w.final });
      if (w.final) this.emit('finalWave', { index: i });
      this._flushSpawnQueue(0);
    }

    _flushSpawnQueue(dt) {
      var q = this._wd.queue, w = 0;
      for (var i = 0; i < q.length; i++) {
        var it = q[i];
        it.at -= dt;
        if (it.at <= 0) this.spawnEnemy(it.type, it.row);
        else q[w++] = it;
      }
      q.length = w;
    }

    _updateWaves(dt) {
      var C = BB.CFG, W = C.WAVES, wd = this._wd, wave = this.wave;
      wd.since += dt;
      this._flushSpawnQueue(dt);

      if (wave.flagWarnT > 0) {
        wave.flagWarnT -= dt;
        if (wave.flagWarnT <= 0) {
          wave.flagWarnT = 0;
          this._launchWave(wd.warnFor);
        }
      } else if (wave.index < wave.total) {
        var w = W[wave.index];
        var due = wd.since >= w.delay;
        if (!due && w.hpTrigger > 0 && wd.since >= (w.minGap || 0) && wd.lastHp > 0) {
          due = this._aliveEffHp() < w.hpTrigger * wd.lastHp;
        }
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

      wave.spawnedAll = wave.index >= wave.total && wd.queue.length === 0 && wave.flagWarnT <= 0;

      // Smooth, monotonic progress: time within the upcoming wave's delay interpolates toward it.
      var target;
      if (wave.index >= wave.total) target = 1;
      else {
        var nw = W[wave.index];
        var frac = wave.flagWarnT > 0 ? 1 - wave.flagWarnT / C.FLAG_WARN : BB.util.clamp(wd.since / (nw.delay || 1), 0, 1);
        target = (wave.index + frac * 0.98) / wave.total;
      }
      var p = wave.progress + (target - wave.progress) * Math.min(1, dt * 4);
      if (Math.abs(target - p) < 0.0005) p = target;
      wave.progress = BB.util.clamp(Math.max(wave.progress, p), 0, 1);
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
              this.emit('sweeper', { row: r });
              break;
            }
          }
        }
        if (s.state === 'ACTIVE') {
          s.x += C.SWEEPER_SPEED * dt;
          for (i = 0; i < this.enemies.length; i++) {
            e = this.enemies[i];
            if (e.row !== r || !alive(e)) continue;
            if (e.x < s.x + SWEEP_REACH) this._killEnemy(e, 'sweeper');
          }
          if (s.x > C.STAGE_W + 60) s.state = 'USED';
        }
      }
    }

    _killEnemy(e, source) {
      if (BB.Enemies && typeof BB.Enemies.kill === 'function') BB.Enemies.kill(e, this, source);
      else {
        e.state = 'DYING'; e.dyingT = 0; e.hp = 0;
        this.stats.kills++;
        this.emit('enemyDie', { enemy: e, source: source });
      }
    }

    /* ------------------------------------------------------------------ main step */

    update(dt) {
      if (this.state !== STATES.PLAYING) return;
      var C = BB.CFG, i, n;
      dt = BB.util.clamp(+dt || 0, 0, C.MAX_FRAME_DT);
      if (dt <= 0) return;

      // 1. time and cooldowns
      this.time += dt;
      this.stats.time = this.time;
      for (var id in this.cards) {
        var card = this.cards[id];
        if (card.cooldownLeft > 0) card.cooldownLeft = Math.max(0, card.cooldownLeft - dt);
      }

      // 2. sky dew, 3. waves, 4. lane index
      this._updateSkyDew(dt);
      this._updateWaves(dt);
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
      var grid = this.grid, self = this;
      compact(this.defenders, function (d) {
        if (d.dead) {
          if (self._inBounds(d.row, d.col) && grid[d.row][d.col] === d) grid[d.row][d.col] = null;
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
        if (!s || (s.state !== 'READY' && s.state !== 'ACTIVE')) {
          this.state = STATES.LOST;
          this.lostRow = e.row;
          this.selected = null;
          this.hover = null;
          this.emit('lose', { row: e.row, stats: this.stats });
          return;
        }
      }
      if (this.wave.spawnedAll && this.enemies.length === 0) {
        this.state = STATES.WON;
        this.selected = null;
        this.hover = null;
        this.emit('win', { stats: this.stats });
      }
    }
  }

  Game.STATES = STATES;
  BB.Game = Game;
})();
