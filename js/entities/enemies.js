/* Bloom Brigade — BB.Enemies: the Gloomlings and their bosses. DOM-free. (Lane B)
 * Stats come from game.rules.enemies[type] (level-scaled for the match), falling back to CFG.ENEMIES.
 * Bosses (stats.boss): see docs/META.md "Boss (Lane B)".
 *   e.boss, e.elite, e.scale, e.phase (1..phases.length), e.enraged, e.slam (pending telegraph or null)
 *   events: bossPhase {enemy, phase}, bossSummon {enemy, type, rows}, bossSlamWarn {enemy, row, col, x, y, warn},
 *           bossSlam {enemy, row, col, x, y, destroyed}, bossKnockback {enemy, dx}, bossDefeated {enemy, type}
 *   fx:     summon {x, y}, slamWarn {row, col, x, y, life}, slam {row, col, x, y}, burst {x, y, r} (big, on death)
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var DYING_TIME = 0.6;
  var BOSS_DYING_TIME = 1.6;
  var REVEAL_TIME = 0.22;
  var BITE_ANTIC_WINDOW = 0.26; // asymmetric enemy telegraph before bite impact
  var BITE_LINGER_TIME = 0.11;  // impact linger frame
  var HIT_JITTER_TIME = 0.08;
  var SLAM_RETRY = 1.0;         // seconds before a boss looks again when there was nothing to slam
  var SLAM_NEIGHBOUR_COLS = 3;  // neighbouring-row slam reach (columns)
  var KNOCK_FALLBACK_CD = 2.5;  // knockback cooldown when the game exposes no sweeper objects

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }
  function rand(game) { return (game && typeof game.rng === 'function') ? game.rng() : 0.5; }

  /** Stats for one enemy type: the match rules first, then CFG. */
  function statsFor(type, game) {
    var r = game && game.rules && game.rules.enemies;
    return (r && r[type]) || BB.CFG.ENEMIES[type];
  }

  function emit(game, evt, data) { if (game && game.emit) game.emit(evt, data); }
  function fx(game, obj) { if (game && game.addFx) { obj.t = obj.t || 0; game.addFx(obj); } }

  function laneOpen(game, r) {
    var lo = game && game.rules && game.rules.lanesOpen;
    return !lo || lo[r] !== false;
  }

  function colOf(x) {
    var C = BB.CFG;
    return Math.floor((x - C.LAWN_X) / C.TILE_W);
  }

  function tileBlocked(game, row, col) {
    if (!game || col < 0 || col >= BB.CFG.COLS) return false;
    if (typeof game.isBlocked === 'function' && game.isBlocked(row, col)) return true;
    var rules = game.rules;
    var i, t;
    if (typeof game.isBlocked !== 'function') {
      var bl = rules && Array.isArray(rules.blocked) ? rules.blocked : null;
      if (bl) {
        for (i = 0; i < bl.length; i++) {
          t = bl[i];
          if (t && t[0] === row && t[1] === col) return true;
        }
      }
    }
    var ch = rules && rules.roof && Array.isArray(rules.roof.chimneys) ? rules.roof.chimneys : null;
    if (ch) {
      for (i = 0; i < ch.length; i++) {
        t = ch[i];
        if (t && t[0] === row && t[1] === col) return true;
      }
    }
    return false;
  }

  /** Advance a Hopper's landing x past any blocked tile / rooftop chimney so it never lands stuck on one. */
  function safeLeapLandingX(game, row, x) {
    var C = BB.CFG;
    var landX = x;
    var landCol = colOf(landX);
    var guard = C.COLS + 1;
    while (landCol >= 0 && guard-- > 0 && tileBlocked(game, row, landCol)) {
      landCol--;
      landX = BB.util.colX(landCol) + C.TILE_W * 0.25;
    }
    return landX;
  }

  function biteable(d, e) {
    return d && !d.dead && d.state !== 'DYING' && d.state !== 'PHASED_OUT' && !d.untargetable &&
      d.type !== 'emberGourd' && d.row === e.row &&
      Math.abs(d.x - e.x) < BB.CFG.DEFENDER_HALF_W + 8;
  }

  function findTarget(e, game) {
    if (biteable(e.target, e)) return e.target;
    var C = BB.CFG;
    if (!game.defenderAt) return null;
    var col = colOf(e.x);
    var best = null, bestD = Infinity;
    for (var c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= C.COLS) continue;
      var d = game.defenderAt(e.row, c);
      if (!biteable(d, e)) continue;
      var dd = Math.abs(d.x - e.x);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  }

  /* ------------------------------------------------------------------ boss */

  /** Phase from body hp / maxHp: phase k+1 once the fraction drops below phases[k]. Phases only rise. */
  function targetPhase(e, def) {
    var ph = def.phases || [1];
    var frac = e.maxHp > 0 ? e.hp / e.maxHp : 0;
    var p = 1;
    for (var i = 1; i < ph.length; i++) if (frac < ph[i]) p = i + 1;
    return p;
  }

  function checkPhase(e, def, game) {
    if (!e.boss || e.state === 'DYING' || e.dead) return;
    var want = targetPhase(e, def);
    while (e.phase < want) {
      e.phase++;
      if (e.phase === 2 && def.slamEvery > 0) e.slamT = def.slamEvery * 0.5; // first slam comes sooner
      if (e.phase >= 3 && !e.enraged && (def.phases || []).length >= 3) {
        e.enraged = true;
        e.speed = def.speed * (def.enrageSpeedMult || 1) * ((e.waveMult && e.waveMult.speed) || 1);
      }
      if (def.regrow) { // Crystal Monarch, Gloom Emperor: a smaller crown grows back
        var am = (e.waveMult && e.waveMult.armor) || 1;
        e.armor = { kind: def.armor.kind, hp: Math.round(def.regrow * am), maxHp: Math.round(def.regrow * am), metallic: !!def.armor.metallic };
        emit(game, 'bossRegrow', { enemy: e });
      }
      if (def.stoke && BB.Challenges && game && game.hz) BB.Challenges.stoke(game); // Kiln King
      if (def.opensGates && BB.Challenges && game && game.hz) BB.Challenges.openAllGates(game); // Gloom Emperor
      emit(game, 'bossPhase', { enemy: e, phase: e.phase });
    }
  }

  /** Own row first, then the nearest open neighbouring rows (up before down at equal distance). */
  function summonRows(e, game) {
    var C = BB.CFG, rows = [e.row];
    for (var k = 1; k < C.ROWS; k++) {
      var up = e.row - k, dn = e.row + k;
      if (up >= 0 && laneOpen(game, up)) rows.push(up);
      if (dn < C.ROWS && laneOpen(game, dn)) rows.push(dn);
    }
    return rows;
  }

  function summon(e, def, game) {
    if (!game.spawnEnemy) return;
    var count = def.summonCount || 0, type = def.summonType || 'gloomling';
    if (count <= 0) return;
    var rows = summonRows(e, game), used = [], x = e.x + 40;
    if (BB.Challenges && game.hz) rows = rows.filter(function (r) { return r === e.row || !BB.Challenges.gapAhead(game, r, x); });
    for (var i = 0; i < count; i++) {
      var r = rows[i % rows.length];
      // land-only help is swapped for a water walker when water still lies ahead in that lane
      var s = game.spawnEnemy(game.typeForLane ? game.typeForLane(type, r, x) : type, r, { x: x });
      if (s) s.x = x;
      used.push(r);
      fx(game, { type: 'summon', x: x, y: BB.util.rowY(r), life: 0.8, row: r });
    }
    emit(game, 'bossSummon', { enemy: e, type: type, rows: used });
  }

  /** A sprout a slam can actually hurt (not arming, not phased out, not an empty raft or planter pot). */
  function slammable(d) {
    return !!(d && !d.dead && d.state !== 'DYING' && d.state !== 'PHASED_OUT' && !d.untargetable &&
      d.type !== 'emberGourd' && d.type !== 'lilyRaft' && d.type !== 'planterPot');
  }

  /** The occupied tile nearest the boss: its own row first, else a neighbouring row within 3 columns. */
  function pickSlamTile(e, game) {
    var C = BB.CFG;
    if (!game.defenderAt) return null;
    var bc = colOf(e.x), best = null, bestD = Infinity, c, d, dd;
    for (c = 0; c < C.COLS; c++) {
      d = game.defenderAt(e.row, c);
      if (!slammable(d)) continue;
      dd = Math.abs(BB.util.colX(c) - e.x);
      if (dd < bestD) { bestD = dd; best = { row: e.row, col: c }; }
    }
    if (best) return best;
    var rs = [e.row - 1, e.row + 1];
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (r < 0 || r >= C.ROWS) continue;
      for (c = Math.max(0, bc - SLAM_NEIGHBOUR_COLS); c <= Math.min(C.COLS - 1, bc + SLAM_NEIGHBOUR_COLS); c++) {
        d = game.defenderAt(r, c);
        if (!slammable(d)) continue;
        dd = Math.abs(BB.util.colX(c) - e.x) + 1; // +1: own row wins ties (already handled), up before down
        if (dd < bestD) { bestD = dd; best = { row: r, col: c }; }
      }
    }
    return best;
  }

  function startSlam(e, def, game) {
    var tile = pickSlamTile(e, game);
    if (!tile) { e.slamT = SLAM_RETRY; return; }
    var p = BB.util.cellCenter(tile.row, tile.col);
    var warn = def.slamWarn != null ? def.slamWarn : 1.0;
    e.slam = { row: tile.row, col: tile.col, x: p.x, y: BB.util.rowY(tile.row), t: warn };
    fx(game, { type: 'slamWarn', row: tile.row, col: tile.col, x: e.slam.x, y: e.slam.y, life: warn });
    emit(game, 'bossSlamWarn', { enemy: e, row: tile.row, col: tile.col, x: e.slam.x, y: e.slam.y, warn: warn });
  }

  function landSlam(e, def, game) {
    var s = e.slam;
    e.slam = null;
    e.slamT = def.slamEvery;
    var d = game.defenderAt ? game.defenderAt(s.row, s.col) : null;
    var destroyed = false;
    if (slammable(d)) {
      BB.Defenders.damage(d, 99999, game);
      destroyed = !!(d.dead || d.state === 'DYING');
    }
    fx(game, { type: 'slam', row: s.row, col: s.col, x: s.x, y: s.y, life: 0.7 });
    if (game.addShake) game.addShake(12, 0.4);
    emit(game, 'bossSlam', { enemy: e, row: s.row, col: s.col, x: s.x, y: s.y, destroyed: destroyed });
  }

  function updateBoss(e, def, dt, game) {
    checkPhase(e, def, game);
    if (def.special && BB.Challenges && game && game.hz) BB.Challenges.bossSpecial(game, e, def, dt);
    if (def.summonEvery > 0) {
      e.summonT -= dt;
      if (e.summonT <= 0) { e.summonT += def.summonEvery; summon(e, def, game); }
    }
    if (e.slam) {
      e.slam.t -= dt;
      if (e.slam.t <= 0) landSlam(e, def, game);
    } else if (e.phase >= 2 && def.slamEvery > 0) {
      e.slamT -= dt;
      if (e.slamT <= 0) startSlam(e, def, game);
    }
  }

  /** Splitter Gloomling: bursts into smaller Droplings when popped (not when a sweeper flattens it). */
  function split(e, game, source) {
    var def = statsFor(e.type, game);
    if (!def || !def.splitInto || source === 'sweeper' || !game || !game.spawnEnemy) return;
    var n = def.splitCount || 2;
    for (var i = 0; i < n; i++) {
      var x = e.x + (i - (n - 1) / 2) * 34 + 10;
      var opts = { x: x };
      if (e.waveMult) opts.mult = e.waveMult;
      var s = game.spawnEnemy(def.splitInto, e.row, opts);
      if (s) { s.x = x; s.revealT = 0.18; }
    }
    fx(game, { type: 'summon', x: e.x, y: e.y, life: 0.5, row: e.row });
    emit(game, 'split', { enemy: e, type: def.splitInto, count: n });
  }

  /** The armor just broke: a Puffball drops to the ground, a Grumpy Gloomling loses its temper. */
  function onArmorLost(e, def, game) {
    e.flying = e.galloping = false;
    if (def.groundSpeed) e.speed = def.groundSpeed * ((e.waveMult && e.waveMult.speed) || 1);
    if (def.rageSpeedMult && !e.raging) {
      e.raging = true;
      e.speed *= def.rageSpeedMult;
      emit(game, 'rage', { enemy: e });
    }
  }

  /** A Puffball whose puff popped cannot swim: over the pool, or once it walks up to it, it goes under (so it never waits at the bank). */
  function sinks(e, def) { return !!def.flyWhileArmored && !e.flying && !e.waterWalk; }
  function sink(e, game) {
    emit(game, 'splash', { row: e.row, x: e.x, y: e.y, enemy: e });
    if (game && game.addFx) game.addFx({ type: 'splash', x: e.x, y: e.y, life: 0.7 });
    Enemies.kill(e, game, 'water');
  }

  /** Burrower: tunnels under everything until it reaches its column, then digs itself out. Roots and spikes bring it up early. */
  function surface(e, game) {
    if (!e || !e.burrowed) return;
    var def = statsFor(e.type, game);
    e.burrowed = false;
    e.digT = def.burrow.dig;
    e.speed = def.groundSpeed * ((e.waveMult && e.waveMult.speed) || 1);
    fx(game, { type: 'dust', x: e.x, y: e.y - 8, life: 0.5 });
    emit(game, 'surface', { enemy: e, row: e.row, x: e.x });
  }

  /** Leech Gloomling: a bite feeds it. It may outgrow its own hp, up to leech.max times. */
  function feed(e, def) {
    var cap = Math.round(e.maxHp * def.leech.max);
    e.hp = Math.min(cap, e.hp + def.leech.heal);
    e.scale = (def.scale || 1) * (1 + 0.45 * Math.max(0, e.hp / e.maxHp - 1));
  }

  /** Magma-Shell Gloomling: the shell closes again when nothing has hit it for a while. Chill keeps it brittle. */
  function mend(e, def, dt, game) {
    if (!def.mend || !e.armor || e.armor.hp >= e.armor.maxHp) { e.mending = false; return; }
    e.mendT = e.slowT > 0 ? 0 : (e.mendT || 0) + dt;
    var on = e.mendT >= def.mend.after;
    if (on && !e.mending) emit(game, 'mend', { enemy: e });
    e.mending = on;
    if (on) e.armor.hp = Math.min(e.armor.maxHp, e.armor.hp + e.armor.maxHp * def.mend.rate * dt);
  }

  /** Venom Pod poison: ticks twice a second, around shields. Returns false when it was fatal. */
  function poisonTick(e, dt, game) {
    e.poisonT -= dt;
    e.poisonTick = (e.poisonTick || 0.5) - dt;
    if (e.poisonTick > 0) return true;
    e.poisonTick += 0.5;
    var dealt = Enemies.damage(e, e.poisonDps * 0.5, game, { source: 'poison', bypassShield: true });
    if (e.poisonBy) e.poisonBy.totalDamage = (e.poisonBy.totalDamage || 0) + dealt;
    return e.state !== 'DYING' && !e.dead;
  }

  /** Toxic Gloomling: leaves sludge on its tile, unless something flattened, burned or dropped it. */
  function leavePoison(e, game, source) {
    if (!BB.Challenges || !game || !game.hz || /^(sweeper|explosion|dawn|fall|water)$/.test(source)) return;
    if (BB.Challenges.addPoison(game, e.row, colOf(e.x), 1.5)) emit(game, 'poisonDrop', { enemy: e });
  }

  /** Clip-Clop Gloomling: gallops in bursts while its hobby-horse holds. Returns the speed multiplier. */
  function gaitMult(e, def, dt, game) {
    var g = def.gait;
    if (!g || !e.armor) return 1;
    var was = e.gaitT;
    e.gaitT = (was + dt) % (g.on + g.off);
    e.galloping = e.gaitT < g.on;
    if (e.galloping && Math.floor(e.gaitT / g.step) !== Math.floor(was / g.step)) emit(game, 'clop', { enemy: e, x: e.x });
    return e.galloping ? g.fast : g.slow;
  }

  /** Boulder Brute: at half HP it throws a small Gloomling over the front sprouts (once). */
  function maybeThrow(e, def, game) {
    if (!def.throwType || e.threw || !game || !game.spawnEnemy || e.hp > e.maxHp * (def.throwAt || 0.5)) return;
    e.threw = true;
    var C = BB.CFG, opts = { x: e.x };
    if (e.waveMult) opts.mult = e.waveMult;
    var s = game.spawnEnemy(def.throwType, e.row, opts);
    if (!s) return;
    s.state = 'LEAPING';
    s.leapT = 0;
    s.leapFromX = e.x;
    s.leapToX = safeLeapLandingX(game, e.row, Math.max(C.LAWN_X + C.TILE_W * 0.5, e.x - C.TILE_W * (def.throwTiles || 3)));
    if (s.leapToX > e.x) s.leapToX = e.x;
    emit(game, 'throw', { enemy: e, thrown: s });
  }

  /* ------------------------------------------------------------------ module */

  var Enemies = {
    surface: surface,

    /** opts.x (optional): spawn x (boss summons). */
    create: function (type, row, game, opts) {
      var C = BB.CFG;
      var def = statsFor(type, game);
      if (!def) throw new Error('Unknown enemy type: ' + type);
      var e = {
        id: uid(), kind: 'enemy', type: type, row: row, stats: def,
        x: (opts && typeof opts.x === 'number') ? opts.x : C.ENEMY_SPAWN_X, y: BB.util.rowY(row),
        hp: def.hp, maxHp: def.hp,
        armor: def.armor ? { kind: def.armor.kind, hp: def.armor.hp, maxHp: def.armor.hp, metallic: !!def.armor.metallic,
                             frontOnly: !!def.armor.frontOnly } : null,
        speed: def.speed,
        state: 'WALKING',
        actionState: 'REVEAL',
        slowT: 0, slowMult: null, slowAttackMult: null, burnT: 0, flash: 0, animT: rand(game) * 2, dyingT: 0,
        revealT: REVEAL_TIME, hitJitterT: 0, biteAnticipate: 0, biteLingerT: 0,
        leapT: 0, leapFromX: 0, leapToX: 0, hasLeapt: false,
        inWater: false, waterWalk: !!def.waterWalk, atBank: false,
        flying: !!(def.flyWhileArmored && def.armor), raging: false, threw: false,
        burrowed: !!def.burrow, digT: 0,
        gaitT: 0, galloping: false,
        torch: !!def.torch, mendT: 0, mending: false, puffW: 0,
        target: null, biteT: 0, dead: false,
        boss: !!def.boss, elite: !!def.elite, scale: def.scale || 1, phase: 1, enraged: false
      };
      if (e.boss) {
        e.summonT = def.summonEvery || 0;
        e.slamT = def.slamEvery || 0;
        e.slam = null;
        e.knockCd = 0;
        e.sweptBy = null;
      }
      return e;
    },

    update: function (e, dt, game) {
      if (!e || e.dead) return;
      var C = BB.CFG;
      var def = statsFor(e.type, game);
      e.animT += dt;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
      if (e.burnT > 0) e.burnT = Math.max(0, e.burnT - dt);
      if (e.revealT > 0) e.revealT = Math.max(0, e.revealT - dt);
      if (e.hitJitterT > 0) e.hitJitterT = Math.max(0, e.hitJitterT - dt);
      if (e.biteLingerT > 0) e.biteLingerT = Math.max(0, e.biteLingerT - dt);
      if (e.knockCd > 0) e.knockCd = Math.max(0, e.knockCd - dt);
      e.y = BB.util.rowY(e.row) + (e.shiftT > 0 && BB.Challenges ? BB.Challenges.shiftY(e, dt) : 0);

      if (e.state === 'DYING') {
        e.actionState = 'DIE';
        e.dyingT += dt;
        if (e.dyingT >= (e.boss ? BOSS_DYING_TIME : DYING_TIME)) e.dead = true;
        return;
      }

      if (e.boss) {
        updateBoss(e, def, dt, game);
        if (e.dead || e.state === 'DYING') return;
      }
      mend(e, def, dt, game);
      if (e.poisonT > 0 && !poisonTick(e, dt, game)) return;
      if (e.holdT > 0 && e.state !== 'LEAPING') { // frozen solid or caught in thorns: no steps, no bites
        e.holdT = Math.max(0, e.holdT - dt);
        e.biteAnticipate = 0;
        e.actionState = e.hitJitterT > 0 ? 'HIT' : 'IDLE';
        return;
      }

      if (e.digT > 0) { e.digT = Math.max(0, e.digT - dt); e.actionState = 'REVEAL'; return; } // shaking off the dirt
      if (game && game.ex && BB.Expeditions.halts(game, e)) { e.state = 'WALKING'; e.actionState = e.hitJitterT > 0 ? 'HIT' : 'ATTACK'; return; } // busy eating a crop
      var slowed = e.slowT > 0;
      var moveMult = slowed ? (e.slowMult != null ? e.slowMult : C.SLOW_MOVE_MULT) : 1;
      if (game && game.weatherStat) moveMult *= game.weatherStat('walkMult', 1);
      if (game && game.hz && game.hz.torches.length) moveMult *= BB.Challenges.heat(game, e);
      if (game && game.hz && game.hz.dark && !e.boss && BB.Challenges.inGloom(game, e)) moveMult *= game.rules.eclipse.speed;
      if (def.fade) e.fadeT = (e.fadeT || 0) + dt;
      if (def.hex && game && game.hz) BB.Challenges.castHex(game, e, def.hex, dt);
      if (BB.Orbit && game && game.sp && (def.blink || def.steal || def.abduct || game.sp.worms.length) && BB.Orbit.act(game, e, def, dt)) { // js/orbit.js
        if (e.beam) { e.state = 'WALKING'; e.actionState = e.hitJitterT > 0 ? 'HIT' : 'ANTICIPATE'; }
        return;
      }
      var col = Math.floor((e.x - C.LAWN_X) / C.TILE_W);
      e.inWater = !!(game && typeof game.isWater === 'function' && e.state !== 'LEAPING' && !e.flying && game.isWater(e.row, col));
      if (e.inWater && sinks(e, def)) { sink(e, game); return; }
      if (game && game.hz && game.hz.gaps && e.state !== 'LEAPING') {
        BB.Challenges.divert(game, e);
        if (!e.flying && !(e.shiftT > 0) && BB.Challenges.isGap(game, e.row, col)) { // nothing underfoot
          emit(game, 'fall', { enemy: e, row: e.row, x: e.x, y: e.y });
          Enemies.kill(e, game, 'fall');
          return;
        }
      }
      if (e.inWater && !e.boss) {
        moveMult *= (game.rules && typeof game.rules.current === 'number' && game.rules.current > 0) ? game.rules.current : 1;
      }
      var biteMult = slowed ? (e.slowAttackMult != null ? e.slowAttackMult : C.SLOW_ATTACK_MULT) : 1;

      if (e.state === 'LEAPING') {
        var leapDur = def && def.leapDuration > 0 ? def.leapDuration : 0.75;
        e.leapT = Math.min(1, e.leapT + dt / leapDur);
        e.x = BB.util.lerp(e.leapFromX, e.leapToX, BB.util.easeOutCubic(e.leapT));
        if (e.leapT >= 1) {
          e.x = safeLeapLandingX(game, e.row, e.leapToX);
          e.leapT = 0;
          e.hasLeapt = true;
          if (def.speedAfterLeap) e.speed = def.speedAfterLeap * ((e.waveMult && e.waveMult.speed) || 1);
          e.state = 'WALKING';
        }
        return;
      }

      var target = e.flying || e.burrowed ? null : findTarget(e, game); // a floating Puffball passes over sprouts
      if (target) {
        if (def.leapDuration && !e.hasLeapt && !e.boss) {
          e.state = 'LEAPING';
          e.inWater = false;
          e.leapT = 0;
          e.leapFromX = e.x;
          e.leapToX = safeLeapLandingX(game, e.row, target.x - C.TILE_W * 0.75);
          e.target = null;
          emit(game, 'leap', { enemy: e, over: target });
          return;
        }
        if (e.target !== target || e.state !== 'ATTACKING') e.biteT = def.biteInterval;
        e.target = target;
        e.state = 'ATTACKING';
        // Slowed bites tick at the slow multiplier: effective interval = biteInterval / mult.
        e.biteT -= dt * biteMult;
        e.biteAnticipate = e.biteT > 0 && e.biteT <= BITE_ANTIC_WINDOW
          ? BB.util.clamp(1 - e.biteT / BITE_ANTIC_WINDOW, 0, 1) : 0;
        if (e.biteT <= 0) {
          e.biteT += def.biteInterval;
          e.biteAnticipate = 0;
          e.biteLingerT = BITE_LINGER_TIME;
          e.actionState = 'ATTACK';
          BB.Defenders.damage(target, def.biteDamage, game);
          emit(game, 'bite', { enemy: e, def: target });
          if (def.biteChill && BB.Challenges && game && game.hz) BB.Challenges.chill(game, target, def.biteChill);
          if (def.leech && !(target.stats && target.stats.noFeed)) { feed(e, def); emit(game, 'leech', { enemy: e, def: target }); }
          var thorns = target.stats && target.stats.thorns; // Crowned Stonecap
          if (thorns) {
            target.totalDamage = (target.totalDamage || 0) + Enemies.damage(e, thorns, game, { source: 'thorns', bypassShield: true });
            if (e.dead || e.state === 'DYING') return;
          }
          if (target.dead || target.state === 'DYING') e.target = null;
        } else if (e.biteLingerT > 0) {
          e.actionState = 'ATTACK';
        } else if (e.biteAnticipate > 0) {
          e.actionState = 'ANTICIPATE';
        } else if (e.hitJitterT > 0) {
          e.actionState = 'HIT';
        } else {
          e.actionState = 'IDLE';
        }
        return;
      }

      if (def.puff && BB.Challenges && game && game.hz && BB.Challenges.puff(game, e, def.puff, dt)) { // stands still to blow
        e.state = 'WALKING'; e.actionState = e.hitJitterT > 0 ? 'HIT' : 'ANTICIPATE';
        return;
      }
      e.target = null;
      e.biteAnticipate = 0;
      // By design a phased-out Dewbloom cannot be bitten, so Gloomlings walk on past it (tests/sim.test.js).
      e.state = 'WALKING';
      e.actionState = e.revealT > 0 ? 'REVEAL' : (e.hitJitterT > 0 ? 'HIT' : 'IDLE');
      moveMult *= gaitMult(e, def, dt, game);
      // Moving walkways (rules.laneSpeed, one multiplier per lane) carry everyone on foot except bosses.
      var walkway = game && game.rules && game.rules.laneSpeed;
      if (walkway && !e.boss && !e.flying) moveMult *= walkway[e.row] || 1;
      var nx = e.x - e.speed * moveMult * dt;
      // Water permission: a land Gloomling stops at the bank. Spawning keeps it out of water lanes, so this is a safety net.
      e.atBank = !e.waterWalk && !e.flying && !!(game && typeof game.isWater === 'function' && game.isWater(e.row, colOf(nx)));
      if (e.atBank && sinks(e, def)) { sink(e, game); return; }
      if (!e.atBank) e.x = nx;
      if (e.burrowed && e.x <= BB.util.colX(def.burrow.toCol)) surface(e, game);
    },

    /** Returns the damage actually dealt (armor + body).
     *  opts {source, slow, slowMult, slowDuration}: slowMult/slowDuration default to CFG.SLOW_MOVE_MULT / SLOW_DURATION. */
    damage: function (e, amount, game, opts) {
      if (!e || e.dead || e.state === 'DYING' || !(amount > 0)) return 0;
      var C = BB.CFG;
      opts = opts || {};
      var def = statsFor(e.type, game) || {};
      if (def.darkResist && BB.Challenges) amount *= BB.Challenges.hitMult(game, e, def);
      if (def.seedResist && e.armor && (opts.source || 'projectile') === 'projectile') amount *= 1 - def.seedResist; // light and seeds glance off crystal
      if (BB.Challenges && BB.Challenges.gloomMult) amount *= BB.Challenges.gloomMult(game, e, def, opts.source);
      var metallic = !!(e.armor && (e.armor.kind === 'pot' || e.armor.metallic));
      var slowBlocked = !!(def.slowImmune || (e.armor && def.slowImmuneWhileArmored));
      // A front shield (Shield Gloomling) stops seeds, but blasts and thorns go around it and hit the body.
      var aroundShield = !!(e.armor && !e.boss && opts.pierceArmor) || !!(e.armor && e.armor.frontOnly && (opts.bypassShield || opts.source === 'explosion'));
      if (def.soak && e.armor && !aroundShield && !opts.armorMult) amount = Math.max(amount * 0.25, amount - def.soak); // Gloom Knight: plate takes the edge off
      var bubble = def.bubble && e.armor ? def.bubble : 0; // Astro Gloomling: the bubble counts hits, not damage
      if (bubble) amount = Math.ceil(e.armor.maxHp / bubble) * (opts.source === 'explosion' ? 3 : opts.armorMult ? 2 : 1);
      e.flash = C.HIT_FLASH;
      e.mendT = 0;
      e.hitJitterT = HIT_JITTER_TIME;
      if (e.state !== 'DYING') e.actionState = 'HIT';
      var rest = amount, dealt = 0;
      if (e.armor && !aroundShield) {
        var rust = bubble ? 1 : opts.armorMult || 1, absorbed = Math.min(e.armor.hp, rest * rust); // Rust Nettle
        e.armor.hp -= absorbed;
        rest = bubble ? 0 : rest - absorbed / rust;
        dealt += absorbed;
        if (e.armor.hp <= 0) {
          var kind = e.armor.kind;
          e.armor = null;
          onArmorLost(e, def, game);
          emit(game, 'armorPop', { enemy: e, kind: kind });
          fx(game, { type: 'armorPop', kind: kind, x: e.x, y: e.y - (e.boss ? 100 * (e.scale || 1) : 100), life: 0.9, vx: 60, vy: -260 });
        }
      }
      dealt += Math.min(Math.max(0, e.hp), rest);
      e.hp -= rest;
      if (opts.slow && !slowBlocked) {
        e.slowT = typeof opts.slowDuration === 'number' ? opts.slowDuration : C.SLOW_DURATION;
        e.slowMult = typeof opts.slowMult === 'number' ? opts.slowMult : C.SLOW_MOVE_MULT;
        e.slowAttackMult = typeof opts.slowAttackMult === 'number' ? opts.slowAttackMult : C.SLOW_ATTACK_MULT;
        fx(game, { type: 'frost', x: e.x, y: e.y - 50, life: 0.5 });
        if (e.torch) { e.torch = false; emit(game, 'torchOut', { enemy: e }); } // Kindler
      }
      if (opts.poison) { e.poisonT = opts.poison.time; e.poisonDps = opts.poison.dps; e.poisonBy = opts.by || null; }
      if (opts.hold && !e.boss && !slowBlocked) { e.holdT = Math.max(e.holdT || 0, opts.hold); e.holdKind = opts.holdKind || 'ice'; }
      emit(game, 'hit', { enemy: e, metallic: metallic, source: opts.source || 'projectile' });
      if (e.hp <= 0) {
        e.hp = 0;
        Enemies.kill(e, game, opts.source || 'projectile');
      } else if (e.boss) {
        checkPhase(e, def, game);
      } else {
        maybeThrow(e, def, game);
      }
      return dealt;
    },

    /** Sweeper vs boss: knock it back instead of dying. Returns true when handled (the boss survives). */
    onSweeper: function (e, game) {
      if (!e || !e.boss) return false;
      if (e.dead || e.state === 'DYING') return true;
      var C = BB.CFG;
      var def = statsFor(e.type, game) || {};
      // One knockback per sweeper pass: the game's sweeper overlap test keeps matching every tick.
      var sw = game && game.sweepers ? game.sweepers[e.row] : null;
      if (sw) { if (e.sweptBy === sw) return true; e.sweptBy = sw; }
      else { if (e.knockCd > 0) return true; e.knockCd = KNOCK_FALLBACK_CD; }
      var kb = def.sweeperKnockback != null ? def.sweeperKnockback : 100;
      var from = e.x;
      e.x = Math.min(C.ENEMY_SPAWN_X, e.x + kb);
      e.flash = C.HIT_FLASH * 2;
      e.hitJitterT = HIT_JITTER_TIME;
      e.target = null;
      e.biteAnticipate = 0;
      e.state = 'WALKING';
      emit(game, 'bossKnockback', { enemy: e, dx: e.x - from });
      return true;
    },

    kill: function (e, game, source) {
      if (!e || e.dead || e.state === 'DYING') return;
      e.hp = 0;
      e.state = 'DYING';
      e.actionState = 'DIE';
      e.dyingT = 0;
      e.target = null;
      e.biteAnticipate = 0;
      e.leapT = 0;
      if (e.boss) {
        e.slam = null; // a pending slam dies with the boss
        fx(game, { type: 'burst', x: e.x, y: e.y - 60 * (e.scale || 1), life: 1.4, r: 160, boss: true });
        if (game && game.addShake) game.addShake(14, 0.6);
      } else {
        fx(game, { type: 'pop', x: e.x, y: e.y - 44 * (e.scale || 1), life: 0.55, scale: e.scale || 1 });
      }
      if (game && game.stats) {
        game.stats.kills = (game.stats.kills || 0) + 1;
        if (source !== 'dawn' && game.stats.popped) game.stats.popped[e.type] = (game.stats.popped[e.type] || 0) + 1;
        if (e.boss && source !== 'dawn' && game.stats.bossTimes && e.metAt != null) {
          var took = Math.max(1, game.time - e.metAt), was = game.stats.bossTimes[e.type];
          game.stats.bossTimes[e.type] = was ? Math.min(was, took) : took;
        }
        if (e.boss && source !== 'dawn') {
          if (!game.stats.bossKills || typeof game.stats.bossKills !== 'object') game.stats.bossKills = {};
          game.stats.bossKills[e.type] = (game.stats.bossKills[e.type] || 0) + 1;
        }
      }
      emit(game, 'enemyDie', { enemy: e, source: source || 'unknown' });
      if (game && typeof game._onEnemyPop === 'function') game._onEnemyPop(e, source);
      if (game && typeof game.dropSeedFor === 'function') game.dropSeedFor(e);
      if (game && typeof game.chargeSuper === 'function') game.chargeSuper();
      if (game && game.ex) BB.Expeditions.onPop(game, e);
      if (game && typeof game.weatherPop === 'function') game.weatherPop(e);
      if (source === 'dawn') return; // driven off by the sunrise: nothing bursts, no boss was beaten
      var gift = (statsFor(e.type, game) || {}).coinReward; // the coins themselves are paid with the match report (js/meta.js)
      if (gift && BB.Stages && BB.Stages.winterOn()) fx(game, { type: 'float', x: e.x, y: e.y - 80, life: 1.1, text: '+' + gift + ' coins', color: '#ffd85a' });
      split(e, game, source);
      if ((statsFor(e.type, game) || {}).leavesPoison) leavePoison(e, game, source);
      var burst = (statsFor(e.type, game) || {}).cinders;
      if (burst && BB.Challenges && game && game.hz) BB.Challenges.cinders(game, e, burst, source || 'unknown');
      if (BB.Challenges && BB.Challenges.raise && game && game.hz) BB.Challenges.raise(game, e, source || 'unknown'); // Gravecaller
      if (e.stars && BB.Orbit && game && game.sp) BB.Orbit.onPop(game, e, source); // Magpie
      if (e.boss) emit(game, 'bossDefeated', { enemy: e, type: e.type, source: source || 'unknown' });
    }
  };

  BB.Enemies = Enemies;
})();
