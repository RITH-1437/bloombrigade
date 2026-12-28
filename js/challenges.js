/* Bloom Brigade: BB.Challenges, the live mechanics of the five Challenge stages. DOM-free.
 *
 * Every mechanic is switched on by an optional rules field (built by js/stages.js from the stage tables) and keeps its state in
 * game.hz, which is rebuilt for every match. A stage without these fields never enters this code.
 *   rules.poison  {tiles, every, warn, dps, max}            sludge tiles hurt sprouts and spread; an Ember Gourd blast burns them off
 *   rules.cold    {rise, freezeTime, snap: {every, time, mult}}  sprouts cool down and freeze solid; warmth keeps them going
 *   rules.moon    {dawn, sight, beam, surprise}             dark lawn, a bonus moonbeam, Gloomlings that rise from the ground, win at dawn
 *   rules.rush    {rest, dew}                               the next boss comes `rest` seconds after the last one falls
 *   rules.gaps    [[row, col]]                              open sky: nothing grows there, walkers fall
 *   rules.links   [{row, col, to: [rows]}]                  bridges: a walker reaching (row, col) moves on to one of the `to` lanes
 *   rules.platform {cols, rows, every, warn}                a floating platform that carries its sprouts from lane to lane
 *   rules.wells   [[row, col]]                              light wells: the sprout planted there works faster (CFG.HAZARDS.WELL_RATE)
 *   rules.shardfall {first, every, warn, count, damage, foeDamage}  crystal shards fall on random tiles
 *   rules.vents   {tiles, first, every, warn, burn, sprout, foe}  fire vents erupt in turns and burn whatever stands on them
 *   rules.ash     {first, every, count, time}               ash settles on working sprouts and slows them until it is brushed off (a tap)
 *   rules.eclipse {first, every, time, warn, resist, speed}  the sky goes dark now and then: outside the light Gloomlings are tougher and faster
 *   rules.gates   {tiles, types, first, every, warn}        shadow gates in the lawn let one Gloomling out at a time; a blast jams them
 * Poison and freezing also work on any other stage (the Swamp Queen and Rime King bring them along); there they wear off.
 * Defaults: CFG.HAZARDS. Randomness comes from its own seeded stream, so lanes, waves and drops stay as they were.
 *
 * Events: poisonWarn, poisonSpread, poisonBurn, coldSnap {on}, freeze, thaw, moonbeam {col}, surpriseWarn, surprise, dawn,
 *         rushRest {next, rest}, laneShift, fall, platformWarn, platformMove, bossSpit, bossBreathWarn, bossBreath, bossShardWarn, bossShards,
 *         shardWarn, shardLand, ventWarn, ventBurst, ashFall, ashBrush, cinderBurst, cinderDoused, torchOut, puffWarn, puff, bossFireWarn, bossFire,
 *         phoenixFall, phoenixRise, eclipse, eclipseWarn, gateWarn, gateOpen, gateJam, hex, hexEnd, raise, bossDecree.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var TICK = 0.5; // seconds between poison ticks

  function H() { return BB.CFG.HAZARDS; }
  function key(r, c) { return r + ',' + c; }
  function living(e) { return e && !e.dead && e.state !== 'DYING'; }
  function colOf(x) { var C = BB.CFG; return Math.floor((x - C.LAWN_X) / C.TILE_W); }
  function rows(game) { return game._openRows; }

  /* ------------------------------------------------------------------ state */

  function reset(game, seed) {
    var r = game.rules || {}, hz = (game.hz = {
      rng: BB.util.makeRng((seed ^ 0x3b9aca07) >>> 0),
      poison: {}, poisonT: 0, tickT: TICK,
      snap: false, snapT: 0,
      beam: null, beamT: 0, surpriseT: 0, rising: [], dawnDone: false,
      rest: null,
      shardT: r.shardfall ? r.shardfall.first : 0, falling: [],
      vents: [], ashT: r.ash ? r.ash.first : 0, torches: [], embers: [],
      dark: false, darkT: r.eclipse ? r.eclipse.first : 0, darkWarned: false, light: null, lightAt: -1, gates: [],
      gaps: null, at: 0, platT: 0, platWarned: false,
      lit: null, litAt: -1
    });
    if (r.poison) {
      r.poison.tiles.forEach(function (t) { hz.poison[key(t[0], t[1])] = { row: t[0], col: t[1], warn: 0, t: 0, life: Infinity }; });
      hz.poisonT = r.poison.every;
    }
    if (r.vents) r.vents.tiles.forEach(function (t, i) { // every second vent runs half a turn later, so there is always a next one
      hz.vents.push({ row: t[0], col: t[1], t: r.vents.first + (i % 2) * r.vents.every / 2, on: false, warned: false, tickT: 0 });
    });
    if (r.gates) r.gates.tiles.forEach(function (t, i) { // evenly spread, so they never all open at once
      hz.gates.push({ row: t[0], col: t[1], t: r.gates.first + i * r.gates.every / r.gates.tiles.length, warned: false, jam: 0, n: i });
    });
    if (r.cold && r.cold.snap) hz.snapT = r.cold.snap.every;
    if (r.moon) {
      if (r.moon.beam) { hz.beam = BB.CFG.COLS - r.moon.beam.width - 1; hz.beamT = r.moon.beam.every; }
      if (r.moon.surprise) hz.surpriseT = r.moon.surprise.first;
    }
    if (r.gaps && r.gaps.length) {
      hz.gaps = {};
      r.gaps.forEach(function (t) { hz.gaps[key(t[0], t[1])] = true; });
      if (r.platform) hz.platT = r.platform.every;
    }
  }

  function update(game, dt) {
    var hz = game.hz, r = game.rules;
    if (!hz || !r) return;
    updatePoison(game, dt);
    updateCold(game, dt);
    if (r.moon) updateMoon(game, dt);
    if (r.shardfall) updateShardfall(game, dt);
    if (hz.gaps && r.platform) updatePlatform(game, dt);
    if (r.vents) updateVents(game, dt);
    if (r.ash) updateAsh(game, dt);
    if (hz.embers.length) updateEmbers(game, dt);
    if (r.eclipse) updateEclipse(game, dt);
    if (hz.gates.length) updateGates(game, dt);
    updateHexes(game, dt);
    hz.torches = game.enemies.filter(function (e) { return living(e) && e.torch; });
  }

  /* ------------------------------------------------------------------ poison sludge */

  function poisonAt(game, row, col) { return (game.hz && game.hz.poison[key(row, col)]) || null; }
  function poisonList(game) { var p = game.hz ? game.hz.poison : {}; return Object.keys(p).map(function (k) { return p[k]; }); }

  /** Starts a sludge puddle: it bubbles harmlessly for `warn` seconds first. Returns false when the tile cannot take one. */
  function addPoison(game, row, col, warn) {
    var C = BB.CFG, P = game.rules.poison, D = H().POISON;
    if (row < 0 || col < 0 || row >= C.ROWS || col >= C.COLS || !game.laneOpen(row)) return false;
    if (game.isBlocked(row, col) || game.isWater(row, col) || isGap(game, row, col) || poisonAt(game, row, col)) return false;
    if (poisonList(game).length >= (P ? P.max : D.max)) return false;
    game.hz.poison[key(row, col)] = { row: row, col: col, warn: warn, t: 0, life: P ? Infinity : D.life };
    game.emit('poisonWarn', { row: row, col: col });
    return true;
  }

  /** One new puddle next to an old one, with a warning. Nothing spreads once the garden is clean. */
  function spread(game) {
    var hz = game.hz, spots = [], seen = {};
    poisonList(game).forEach(function (p) {
      if (p.warn > 0) return;
      [[p.row, p.col - 1], [p.row, p.col + 1], [p.row - 1, p.col], [p.row + 1, p.col]].forEach(function (t) {
        var k = key(t[0], t[1]);
        if (!seen[k]) { seen[k] = true; spots.push(t); }
      });
    });
    while (spots.length) {
      var t = spots.splice(Math.floor(hz.rng() * spots.length), 1)[0];
      if (addPoison(game, t[0], t[1], game.rules.poison.warn)) return true;
    }
    return false;
  }

  function updatePoison(game, dt) {
    var hz = game.hz, P = game.rules.poison;
    if (P) {
      hz.poisonT -= dt;
      if (hz.poisonT <= 0) { hz.poisonT += P.every; spread(game); }
    }
    for (var k in hz.poison) {
      var p = hz.poison[k];
      p.t += dt;
      if (p.warn > 0) { p.warn -= dt; if (p.warn <= 0) { p.warn = 0; game.emit('poisonSpread', { row: p.row, col: p.col }); } }
      p.life -= dt;
      if (p.life <= 0) delete hz.poison[k];
    }
    hz.tickT -= dt;
    if (hz.tickT > 0) return;
    hz.tickT += TICK;
    var dps = P ? P.dps : H().POISON.dps;
    poisonList(game).forEach(function (p) {
      var d = p.warn > 0 ? null : game.defenderAt(p.row, p.col);
      if (!d || d.dead || d.untargetable) return;
      BB.Defenders.damage(d, dps * TICK, game);
      d.poisoned = game.time;
    });
  }

  /** An Ember Gourd went off: sludge in its blast burns away, and frozen sprouts around it thaw. */
  function onBlast(game, row, col, rx, ry) {
    var n = 0;
    jamGates(game, row, col, rx, ry);
    if (BB.Orbit && game.sp) BB.Orbit.onBlast(game, row, col, rx, ry);
    poisonList(game).forEach(function (p) {
      if (Math.abs(p.row - row) > ry || Math.abs(p.col - col) > rx) return;
      delete game.hz.poison[key(p.row, p.col)];
      n++;
    });
    if (n) game.emit('poisonBurn', { row: row, col: col, count: n });
    game.defenders.forEach(function (d) {
      if (!d.dead && Math.abs(d.row - row) <= ry && Math.abs(d.col - col) <= rx) warm(game, d);
    });
  }

  /* ------------------------------------------------------------------ cold */

  /** Sprouts the cold cannot stop: frost and fire sprouts, mounts, ground thorns. */
  function coldProof(game, d) {
    var st = game._defStats(d.type) || {};
    return !!(st.coldProof || st.mount || st.ground);
  }

  function chill(game, d, amount) {
    if (!d || d.dead || d.frozen || coldProof(game, d)) return;
    d.cold = Math.min(1, (d.cold || 0) + amount);
    if (d.cold < 1) return;
    d.frozen = true;
    d.frozenT = (game.rules.cold || H().COLD).freezeTime;
    d.anticT = 0; d.burstLeft = 0;
    game.addFx({ type: 'frost', x: d.x, y: d.y - 50, life: 0.6 });
    game.emit('freeze', { def: d });
  }

  function warm(game, d) {
    var was = d.frozen;
    d.cold = 0; d.frozen = false; d.frozenT = 0;
    if (was) game.emit('thaw', { def: d });
  }

  /** Is this tile next to a Hearth Lantern (or under one)? */
  function isWarm(game, row, col) {
    for (var i = 0; i < game.defenders.length; i++) {
      var d = game.defenders[i];
      if (d.dead) continue;
      var st = game._defStats(d.type), r = st && st.warmRadius;
      if (r && Math.abs(d.row - row) <= r && Math.abs(d.col - col) <= r) return true;
    }
    return false;
  }

  function updateCold(game, dt) {
    var hz = game.hz, K = game.rules.cold, D = H().COLD;
    if (K && K.snap) {
      hz.snapT -= dt;
      if (hz.snapT <= 0) {
        hz.snap = !hz.snap;
        hz.snapT += hz.snap ? K.snap.time : K.snap.every;
        game.emit('coldSnap', { on: hz.snap });
      }
    }
    for (var i = 0; i < game.defenders.length; i++) {
      var d = game.defenders[i];
      if (d.dead || (!K && !d.cold)) continue;
      if (isWarm(game, d.row, d.col)) {
        d.cold = Math.max(0, (d.cold || 0) - D.lampCool * dt);
        if (d.frozen && d.cold <= D.thawAt) warm(game, d);
        continue;
      }
      if (d.frozen) {
        d.frozenT -= dt;
        if (d.frozenT <= 0) { warm(game, d); d.cold = K ? D.afterThaw : 0; }
      } else if (K) chill(game, d, K.rise * (hz.snap ? K.snap.mult : 1) * dt);
      else d.cold = Math.max(0, d.cold - D.fade * dt);
    }
  }

  /* ------------------------------------------------------------------ moonlight */

  /** Which tiles can be seen: near a sprout, in the moonbeam, or on the porch. Rebuilt at most once per tick. */
  function litMap(game) {
    var hz = game.hz, M = game.rules.moon, C = BB.CFG;
    if (hz.lit && hz.litAt === game.time) return hz.lit;
    var out = (hz.lit = {});
    hz.litAt = game.time;
    for (var r = 0; r < C.ROWS; r++) for (var c = 0; c < C.COLS; c++) if (inBeam(game, c)) out[key(r, c)] = true;
    game.defenders.forEach(function (d) {
      if (d.dead) return;
      var st = game._defStats(d.type), R = st && st.lightRadius ? st.lightRadius + 1 : M.sight;
      for (var a = -R; a <= R; a++) for (var b = -R; b <= R; b++) out[key(d.row + a, d.col + b)] = true;
    });
    return out;
  }
  function isLit(game, row, col) { return !(game.rules && game.rules.moon) || !!litMap(game)[key(row, col)]; }
  function inBeam(game, col) {
    var hz = game.hz, B = game.rules && game.rules.moon && game.rules.moon.beam;
    return !!(B && hz && hz.beam != null && col >= hz.beam && col < hz.beam + B.width);
  }

  /** Shade Gloomlings shrug off part of every hit while they stand in the dark. */
  function hitMult(game, e, def) {
    return def.darkResist && game && game.rules && game.rules.moon && !isLit(game, e.row, colOf(e.x)) ? 1 - def.darkResist : 1;
  }

  /** How fast a sprout works: the moonbeam speeds up everything inside it. */
  function workRate(game, d) { return (inBeam(game, d.col) ? game.rules.moon.beam.rate : 1) * (isWell(game, d.row, d.col) ? H().WELL_RATE : 1) * (d.ash > 0 ? H().FIRE.ashRate : 1); }

  /* ------------------------------------------------------------------ crystal canopy */

  /** Light wells: tiles whose sprout works faster. */
  function isWell(game, row, col) {
    var W = game.rules && game.rules.wells;
    if (W) for (var i = 0; i < W.length; i++) if (W[i][0] === row && W[i][1] === col) return true;
    return false;
  }

  /** Crystal Storm: shards fall on random tiles after a warning and hurt whatever is there, sprout or Gloomling. */
  function updateShardfall(game, dt) {
    var hz = game.hz, S = game.rules.shardfall, C = BB.CFG, i;
    for (i = hz.falling.length - 1; i >= 0; i--) {
      var f = hz.falling[i];
      f.t -= dt;
      if (f.t > 0) continue;
      hz.falling.splice(i, 1);
      var x = C.LAWN_X + f.col * C.TILE_W, d = game.defenderAt(f.row, f.col);
      game.addFx({ type: 'shardFall', row: f.row, col: f.col, x: BB.util.colX(f.col), y: BB.util.rowY(f.row), life: 0.6 });
      if (d && !d.dead && !d.untargetable) BB.Defenders.damage(d, S.damage, game);
      game.enemies.slice().forEach(function (e) {
        if (living(e) && e.row === f.row && e.x >= x && e.x < x + C.TILE_W) BB.Enemies.damage(e, S.foeDamage, game, { source: 'crystal', bypassShield: true });
      });
      game.emit('shardLand', { row: f.row, col: f.col });
    }
    if (game.wave.spawnedAll && !game.enemies.length) return;
    hz.shardT -= dt;
    if (hz.shardT > 0) return;
    hz.shardT += S.every;
    var tiles = [];
    for (i = 0; i < S.count; i++) {
      var r = rows(game)[Math.floor(hz.rng() * rows(game).length)], c = 1 + Math.floor(hz.rng() * (C.COLS - 1));
      if (tiles.some(function (t) { return t[0] === r && t[1] === c; })) continue;
      tiles.push([r, c]);
      hz.falling.push({ row: r, col: c, t: S.warn });
      game.addFx({ type: 'shardWarn', row: r, col: c, x: BB.util.colX(c), y: BB.util.rowY(r), life: S.warn });
    }
    game.emit('shardWarn', { tiles: tiles });
  }

  /* ------------------------------------------------------------------ ember hollow */

  /** Does fire do nothing on this tile? True next to a Basalt Bud. */
  function isGuarded(game, row, col) {
    return game.defenders.some(function (d) {
      var R = !d.dead && d.stats && d.stats.guardRadius;
      return !!R && Math.abs(d.row - row) <= R && Math.abs(d.col - col) <= R;
    });
  }
  /** Fire of any kind on a sprout. Returns true when it hurt. */
  function burn(game, d, amount) {
    if (!d || d.dead || d.untargetable || (d.stats && d.stats.fireProof)) return false;
    if (isGuarded(game, d.row, d.col)) { d.guardedAt = game.time; return false; }
    BB.Defenders.damage(d, amount, game);
    d.burntAt = game.time;
    return true;
  }

  function erupt(game, v) {
    v.on = true; v.warned = false; v.t = game.rules.vents.burn; v.tickT = 0;
    var R = H().FIRE.bakeRadius;
    game.defenders.forEach(function (d) { // Basalt Buds soak up the heat
      var share = !d.dead && d.stats && d.stats.bake;
      if (!share || d.hp >= d.maxHp || Math.abs(d.row - v.row) > R || Math.abs(d.col - v.col) > R) return;
      d.hp = Math.min(d.maxHp, d.hp + d.maxHp * share);
      game.addFx({ type: 'heal', x: d.x, y: d.y - 40, life: 0.8, gold: true });
    });
    game.emit('ventBurst', { row: v.row, col: v.col });
  }

  function updateVents(game, dt) {
    var V = game.rules.vents, C = BB.CFG, tick = H().FIRE.tick;
    game.hz.vents.forEach(function (v) {
      v.t -= dt;
      if (!v.on) {
        if (!v.warned && v.t <= V.warn) { v.warned = true; game.emit('ventWarn', { row: v.row, col: v.col }); }
        if (v.t <= 0) erupt(game, v);
        return;
      }
      v.tickT -= dt;
      if (v.tickT <= 0) {
        v.tickT += tick;
        var x = C.LAWN_X + v.col * C.TILE_W;
        burn(game, game.defenderAt(v.row, v.col), V.sprout * tick);
        game.enemies.slice().forEach(function (e) {
          if (!living(e) || e.burrowed || e.stats.fireProof || e.row !== v.row || e.x < x || e.x >= x + C.TILE_W) return;
          BB.Enemies.damage(e, V.foe * tick, game, { source: 'vent', bypassShield: true });
          e.burnT = Math.max(e.burnT, 0.6);
        });
      }
      if (v.t <= 0) { v.on = false; v.t += V.every - V.burn; }
    });
  }

  /** Sprouts that ash slows down: everything that shoots, grows or blows. Walls, mounts and mats do not mind it. */
  function ashable(d) {
    var s = d.stats || {};
    return !d.dead && !d.untargetable && !d.guardian && !(d.ash > 0) && !!(s.fireInterval || s.produceInterval || s.healEvery || s.strikeEvery || s.gustEvery || s.lanceEvery || s.satEvery || s.novaEvery);
  }
  function updateAsh(game, dt) {
    var hz = game.hz, A = game.rules.ash, i;
    game.defenders.forEach(function (d) { if (d.ash > 0) d.ash = Math.max(0, d.ash - dt); });
    if (game.wave.spawnedAll && !game.enemies.length) return;
    hz.ashT -= dt;
    if (hz.ashT > 0) return;
    hz.ashT += A.every;
    var spots = game.defenders.filter(ashable), hit = [];
    for (i = 0; i < A.count && spots.length; i++) {
      var d = spots.splice(Math.floor(hz.rng() * spots.length), 1)[0];
      d.ash = A.time;
      hit.push([d.row, d.col]);
      game.addFx({ type: 'ash', x: d.x, y: d.y - 50, life: 0.9 });
    }
    if (hit.length) game.emit('ashFall', { tiles: hit });
  }
  /** Brushes the ash off one sprout. by: 'tap' or 'gust'. */
  function brush(game, d, by) {
    if (!d || d.dead || !(d.ash > 0)) return false;
    d.ash = 0;
    game.addFx({ type: 'dust', x: d.x, y: d.y - 40, life: 0.5 });
    game.emit('ashBrush', { def: d, by: by });
    return true;
  }
  /** A tap on the lawn (game.tryCollectAt, after dew). */
  function tap(game, x, y) {
    var cell = game.rules && game.rules.ash ? BB.util.cellAt(x, y) : null;
    return !!cell && brush(game, game.defenderAt(cell.row, cell.col), 'tap');
  }

  /** Kindlers: how much faster someone walks near a burning torch (the best one counts). */
  function heat(game, e) {
    var list = game.hz ? game.hz.torches : null, best = 1;
    for (var i = 0; list && i < list.length; i++) {
      var k = list[i], T = k.stats.torch;
      if (k !== e && k.torch && Math.abs(k.row - e.row) <= 1 && Math.abs(k.x - e.x) <= T.reach * BB.CFG.TILE_W) best = Math.max(best, T.speed);
    }
    return best;
  }

  /** Cinder Gloomling: goes up in flames when it is popped. Chill or ice puts it out first. */
  function cinders(game, e, S, source) {
    if (/^(sweeper|dawn|fall|water)$/.test(source)) return;
    if (e.slowT > 0 || (e.holdT > 0 && e.holdKind === 'ice')) {
      game.addFx({ type: 'frost', x: e.x, y: e.y - 40, life: 0.5 });
      game.emit('cinderDoused', { enemy: e });
      return;
    }
    var c = colOf(e.x), hit = 0;
    for (var k = c - S.reach; k <= c + S.reach; k++) if (k >= 0 && k < BB.CFG.COLS && burn(game, game.defenderAt(e.row, k), S.damage)) hit++;
    game.addFx({ type: 'fire', x: e.x, y: e.y - 20, life: 0.6, r: (S.reach + 0.5) * BB.CFG.TILE_W });
    game.emit('cinderBurst', { enemy: e, hit: hit });
  }

  /** Bellows Gloomling: breathes fire at the first sprout within reach. Returns true while it stands still to blow. */
  function puff(game, e, P, dt) {
    var C = BB.CFG, c = Math.min(C.COLS - 1, colOf(e.x)), d = null;
    e.puffT = (e.puffT == null ? P.first : e.puffT) - dt;
    if (!(e.puffW > 0) && e.puffT > 0) return false;
    for (; c >= 0 && !d && e.x - BB.util.colX(c) <= P.reach * C.TILE_W; c--) {
      d = game.defenderAt(e.row, c);
      if (d && (d.dead || d.untargetable)) d = null;
    }
    if (!(e.puffW > 0)) {
      if (!d) return false;
      e.puffW = P.warn;
      game.emit('puffWarn', { enemy: e });
      return true;
    }
    e.puffW -= dt;
    if (e.puffW > 0) return true;
    e.puffW = 0; e.puffT = P.every;
    var x1 = d ? d.x : e.x - P.reach * C.TILE_W;
    game.addFx({ type: 'puff', x: e.x - 30, y: e.y - 46, x1: x1, life: 0.55 });
    burn(game, d, P.damage);
    game.emit('puff', { enemy: e, def: d });
    return false;
  }

  /** Phoenix Bloom: falls in a blast and leaves embers that grow back on a free tile. */
  function phoenixFall(game, d) {
    var R = d.stats.rebirth, C = BB.CFG, rx = R.radius * C.TILE_W, ry = R.radius * C.TILE_H, n = (d.lives || 0);
    game.enemiesInRect(d.x - rx, d.y - ry, d.x + rx, d.y + ry).forEach(function (e) {
      if (living(e)) d.totalDamage = (d.totalDamage || 0) + BB.Enemies.damage(e, R.damage, game, { source: 'explosion' });
    });
    game.addFx({ type: 'fire', x: d.x, y: d.y - 24, life: 0.7, r: rx });
    jamGates(game, d.row, d.col, Math.floor(R.radius), Math.floor(R.radius));
    game.hz.embers = game.hz.embers.filter(function (o) { return o.row !== d.row || o.col !== d.col; });
    game.hz.embers.push({ row: d.row, col: d.col, type: d.type, t: R.time + R.more * n, total: R.time + R.more * n, lives: n + 1 });
    game.emit('phoenixFall', { def: d, row: d.row, col: d.col });
  }
  function updateEmbers(game, dt) {
    var hz = game.hz;
    for (var i = hz.embers.length - 1; i >= 0; i--) {
      var o = hz.embers[i];
      if (game.defenderAt(o.row, o.col) && !game.defenderAt(o.row, o.col).isMount) { hz.embers.splice(i, 1); continue; } // something else grows there now
      o.t = Math.max(0, o.t - dt);
      if (o.t > 0 || !game._tileCheck(o.row, o.col, o.type, game._defStats(o.type)).ok) continue; // waits until nobody stands on it
      hz.embers.splice(i, 1);
      var d = game._plant(o.row, o.col, o.type, game._defStats(o.type));
      d.lives = o.lives;
      game.stats.planted--; game.stats.plantedTypes[o.type]--; // nobody planted this one
      game.addFx({ type: 'fire', x: d.x, y: d.y - 30, life: 0.6, r: 60 });
      game.emit('phoenixRise', { def: d, row: o.row, col: o.col });
    }
  }

  /* ------------------------------------------------------------------ gloom citadel */

  /** Is this tile in the light of a sprout (stats.lightRadius: Lumen Bulb, Sun Lance)? Worked out at most once per tick. */
  function inLight(game, row, col) {
    var hz = game.hz;
    if (!hz) return false;
    if (hz.lightAt !== game.time || !hz.light) {
      hz.lightAt = game.time; hz.light = {};
      game.defenders.forEach(function (d) {
        var R = !d.dead && !(d.hexT > 0) && d.stats && d.stats.lightRadius;
        if (R) for (var a = -R; a <= R; a++) for (var b = -R; b <= R; b++) hz.light[key(d.row + a, d.col + b)] = true;
      });
    }
    return !!hz.light[key(row, col)];
  }
  /** Does the gloom cover this Gloomling? */
  function inGloom(game, e) { return !!(game.hz && game.hz.dark && !inLight(game, e.row, colOf(e.x))); }

  /** Share of a hit that gets through: the gloom of an eclipse and a faded Phantom swallow part of it. Light does not care. */
  function gloomMult(game, e, def, source) {
    if (source === 'lance' || !game || !game.hz) return 1;
    var m = 1;
    if (game.hz.dark && inGloom(game, e)) m *= 1 - game.rules.eclipse.resist;
    if (def.fade && isFaded(game, e)) m *= 1 - def.fade.resist;
    return m;
  }
  /** Phantoms fade in and out; in the light everybody can see them. */
  function isFaded(game, e) {
    var F = e.stats && e.stats.fade;
    if (!F) return false;
    return (e.fadeT || 0) % (F.on + F.off) >= F.off && !inLight(game, e.row, colOf(e.x));
  }

  function updateEclipse(game, dt) {
    var hz = game.hz, K = game.rules.eclipse;
    hz.darkT -= dt;
    if (!hz.dark && !hz.darkWarned && hz.darkT <= K.warn) { hz.darkWarned = true; game.emit('eclipseWarn', { warn: K.warn }); }
    if (hz.darkT > 0) return;
    hz.dark = !hz.dark; hz.darkWarned = false;
    hz.darkT += hz.dark ? K.time : K.every;
    game.emit('eclipse', { on: hz.dark });
  }

  /** Shadow gates: one Gloomling steps out after a warning. They close for good once the last swarm is on the lawn. */
  function updateGates(game, dt) {
    var hz = game.hz, G = game.rules.gates;
    if (game.wave.spawnedAll) { hz.gates.forEach(function (g) { g.shut = true; g.warned = false; }); return; }
    hz.gates.forEach(function (g) {
      if (g.jam > 0) { g.jam = Math.max(0, g.jam - dt); return; }
      g.t -= dt;
      if (!g.warned && g.t <= G.warn) { g.warned = true; game.emit('gateWarn', { row: g.row, col: g.col }); }
      if (g.t <= 0) { g.t += G.every; openGate(game, g); }
    });
  }
  function openGate(game, g) {
    var types = game.rules.gates.types, x = BB.util.colX(g.col);
    g.warned = false; g.openT = game.time;
    var e = game.spawnEnemy(types[g.n++ % types.length], g.row, { x: x });
    game.addFx({ type: 'summon', x: x, y: BB.util.rowY(g.row), life: 0.8, row: g.row });
    game.emit('gateOpen', { enemy: e, row: g.row, col: g.col });
  }
  /** An Ember Gourd or a falling Phoenix Bloom next to a gate jams it. */
  function jamGates(game, row, col, rx, ry) {
    game.hz.gates.forEach(function (g) {
      if (g.shut || Math.abs(g.row - row) > ry || Math.abs(g.col - col) > rx) return;
      g.jam = H().GLOOM.gateJam; g.warned = false;
      g.t = Math.max(g.t, game.rules.gates.warn);
      game.emit('gateJam', { row: g.row, col: g.col, time: g.jam });
    });
  }
  function openAllGates(game) { if (!game.wave.spawnedAll || game.enemies.some(function (e) { return living(e) && e.boss; })) game.hz.gates.forEach(function (g) { if (!(g.jam > 0)) openGate(game, g); }); }

  /** Can a hex put this sprout to sleep? Only one that works, is awake and stands in the dark. */
  function hexable(game, d) {
    var s = d.stats || {};
    return !d.dead && !d.untargetable && !d.guardian && !d.frozen && !(d.hexT > 0) && !inLight(game, d.row, d.col) &&
      !!(s.fireInterval || s.produceInterval || s.healEvery || s.strikeEvery || s.gustEvery || s.lanceEvery || s.satEvery || s.novaEvery);
  }
  function hex(game, e, d, time) {
    d.hexT = d.hexTotal = time;
    d.anticT = 0; d.burstLeft = 0;
    game.addFx({ type: 'hex', x: e.x - 20, y: e.y - 60, x1: d.x, y1: d.y - 50, life: 0.7 });
    game.emit('hex', { enemy: e, def: d });
  }
  function updateHexes(game, dt) {
    game.defenders.forEach(function (d) {
      if (!(d.hexT > 0)) return;
      d.hexT = Math.max(0, d.hexT - dt);
      if (!d.hexT) game.emit('hexEnd', { def: d });
    });
  }
  /** Hexer: picks a sprout within reach, in its own lane or next to it. Chill breaks its focus. */
  function castHex(game, e, X, dt) {
    if (e.slowT > 0) return;
    e.hexCd = (e.hexCd == null ? X.first : e.hexCd) - dt;
    if (e.hexCd > 0 || e.x > BB.CFG.LAWN_X + BB.CFG.COLS * BB.CFG.TILE_W) return;
    var spots = game.defenders.filter(function (d) { return Math.abs(d.row - e.row) <= 1 && d.x < e.x && e.x - d.x <= X.reach * BB.CFG.TILE_W && hexable(game, d); });
    if (!spots.length) { e.hexCd = 1; return; }
    e.hexCd = X.every;
    hex(game, e, spots[Math.floor(game.hz.rng() * spots.length)], X.time);
  }

  /** Gravecaller: a Gloomling that was popped near it gets up again as a plain one. Nobody gets up twice. */
  function raise(game, dead, source) {
    if (dead.boss || dead.raised || dead.type === 'gravecaller' || dead.type === 'dropling' || /^(sweeper|dawn|fall|water)$/.test(source)) return;
    for (var i = 0; i < game.enemies.length; i++) {
      var g = game.enemies[i], R = g.stats && g.stats.raise;
      if (!R || !living(g) || g.slowT > 0 || (g.raiseAt != null && game.time < g.raiseAt)) continue;
      if (Math.abs(g.row - dead.row) > 1 || Math.abs(g.x - dead.x) > R.reach * BB.CFG.TILE_W) continue;
      g.raiseAt = game.time + R.every;
      var m = dead.waveMult || { hp: 1, armor: 1, speed: 1 };
      var e = game.spawnEnemy(R.type, dead.row, { x: dead.x, mult: { hp: m.hp * R.hp, armor: m.armor, speed: m.speed } });
      if (!e) return;
      e.raised = true; e.digT = 0.9;
      game.addFx({ type: 'summon', x: dead.x, y: dead.y, life: 0.8, row: dead.row });
      game.emit('raise', { enemy: g, raised: e });
      return;
    }
  }

  function updateMoon(game, dt) {
    var hz = game.hz, M = game.rules.moon, B = M.beam, S = M.surprise, C = BB.CFG;
    if (B) {
      hz.beamT -= dt;
      if (hz.beamT <= 0) {
        hz.beamT += B.every;
        var spots = [];
        for (var c = 0; c <= C.COLS - B.width; c++) if (Math.abs(c - hz.beam) >= 2) spots.push(c);
        hz.beam = spots[Math.floor(hz.rng() * spots.length)];
        hz.litAt = -1;
        game.emit('moonbeam', { col: hz.beam });
      }
    }
    if (S && !hz.dawnDone) {
      if (!game.wave.spawnedAll) hz.surpriseT -= dt;
      if (hz.surpriseT <= 0) { hz.surpriseT += S.every; planSurprise(game, S); }
      for (var i = hz.rising.length - 1; i >= 0; i--) {
        var u = hz.rising[i];
        u.t -= dt;
        if (u.t > 0) continue;
        hz.rising.splice(i, 1);
        var x = BB.util.colX(u.col), e = game.spawnEnemy(S.type, u.row, { x: x });
        game.addFx({ type: 'summon', x: x, y: e.y, life: 0.8, row: e.row });
        game.emit('surprise', { enemy: e, row: e.row, col: u.col });
      }
    }
    if (M.dawn && !hz.dawnDone && game.time >= M.dawn) dawn(game);
  }

  function planSurprise(game, S) {
    var hz = game.hz, spots = [], all = rows(game);
    all.forEach(function (r) {
      for (var c = S.minCol; c <= S.maxCol; c++) if (!game.defenderAt(r, c) && !game.isBlocked(r, c)) spots.push({ row: r, col: c, t: S.warn });
    });
    var picked = [];
    while (picked.length < S.count && spots.length) {
      var s = spots.splice(Math.floor(hz.rng() * spots.length), 1)[0];
      spots = spots.filter(function (o) { return o.row !== s.row; }); // never two in one lane
      picked.push(s);
    }
    if (!picked.length) return;
    hz.rising = hz.rising.concat(picked);
    game.emit('surpriseWarn', { tiles: picked });
  }

  /** Sunrise: nothing more comes, and every Gloomling still out there melts away. Holding on until now wins the stage. */
  function dawn(game) {
    var hz = game.hz, w = game.wave;
    hz.dawnDone = true;
    hz.rising = [];
    game._wd.queue.length = 0;
    w.index = w.total; w.flagWarnT = 0; w.spawnedAll = true;
    game.enemies.slice().forEach(function (e) { if (living(e)) BB.Enemies.kill(e, game, 'dawn'); });
    game.emit('dawn', {});
  }

  /* ------------------------------------------------------------------ boss rush */

  /** The wave director asks this instead of its timers: true when the next boss should come. */
  function rushDue(game, dt) {
    var hz = game.hz, R = game.rules.rush;
    if (game._wd.queue.length || game.enemies.some(function (e) { return living(e) && e.boss; })) { hz.rest = null; return false; }
    if (hz.rest == null) {
      hz.rest = R.rest;
      if (R.dew) {
        game.dew += R.dew;
        game.addFx({ type: 'float', x: BB.CFG.LAWN_X + 150, y: BB.CFG.LAWN_Y + 40, life: 1.8, size: 26, text: '+' + R.dew + ' dew', color: '#8ce0ff' });
      }
      var next = (game._waveAt(game.wave.index) || {}).enemies || [];
      game.emit('rushRest', { rest: R.rest, dew: R.dew, next: next.filter(function (t) { return (game._stats(t) || {}).boss; })[0] || null });
    }
    hz.rest -= dt;
    return hz.rest <= 0;
  }

  /* ------------------------------------------------------------------ sky garden */

  function onPlatform(game, row, col) {
    var P = game.rules.platform;
    return !!(P && P.rows[game.hz.at] === row && P.cols.indexOf(col) >= 0);
  }
  function isGap(game, row, col) {
    var hz = game.hz;
    return !!(hz && hz.gaps && hz.gaps[key(row, col)] && !onPlatform(game, row, col));
  }

  function linkOf(game, row) {
    var L = game.rules && game.rules.links;
    if (L) for (var i = 0; i < L.length; i++) if (L[i].row === row) return L[i];
    return null;
  }

  /** Would someone on foot at x in this row fall? (Open sky to the left with no bridge before it; x omitted = lawn edge.) */
  function gapAhead(game, row, x) {
    var C = BB.CFG, hz = game.hz, L = linkOf(game, row);
    if (!hz || !hz.gaps || (L && (x == null || x > BB.util.colX(L.col)))) return false;
    for (var c = 0; c < C.COLS; c++) if (hz.gaps[key(row, c)] && (x == null || C.LAWN_X + c * C.TILE_W < x)) return true;
    return false;
  }

  /** Walks an enemy over its bridge when it gets there. Each bridge is taken (or passed) once. */
  function divert(game, e) {
    var L = linkOf(game, e.row);
    if (!L || e.linked === L || e.flying) return;
    var x = BB.util.colX(L.col);
    if (e.x > x || e.x < x - BB.CFG.TILE_W) return;
    e.linked = L;
    var to = L.to[Math.floor(game.hz.rng() * L.to.length)];
    if (to === e.row) return;
    e.shiftFrom = e.row; e.shiftT = 1;
    e.row = to;
    e.target = null; e.state = 'WALKING';
    game.emit('laneShift', { enemy: e, from: e.shiftFrom, to: to });
  }

  /** y offset while an enemy crosses a bridge (drawing and blasts). */
  function shiftY(e, dt) {
    if (!(e.shiftT > 0)) return 0;
    e.shiftT = Math.max(0, e.shiftT - dt / H().SKY.bridgeTime);
    return (e.shiftFrom - e.row) * BB.CFG.TILE_H * e.shiftT;
  }

  function updatePlatform(game, dt) {
    var hz = game.hz, P = game.rules.platform;
    game.defenders.forEach(function (d) { if (d.slideT > 0) d.slideT = Math.max(0, d.slideT - dt / H().SKY.slideTime); });
    hz.platT -= dt;
    if (!hz.platWarned && hz.platT <= P.warn) { hz.platWarned = true; game.emit('platformWarn', { from: P.rows[hz.at] }); }
    if (hz.platT > 0) return;
    hz.platT += P.every; hz.platWarned = false;
    var from = P.rows[hz.at], next = (hz.at + 1) % P.rows.length, to = P.rows[next];
    hz.at = next;
    hz.slidAt = game.time; hz.slidFrom = from;
    function carry(o) {
      o.row = to; o.y = BB.util.rowY(to);
      o.slideT = 1; o.slideFrom = from;
    }
    P.cols.forEach(function (c) {
      [game.grid, game.mounts].forEach(function (g) {
        var d = g[from][c];
        g[to][c] = d; g[from][c] = null;
        if (d) carry(d);
      });
    });
    game.enemies.forEach(function (e) { // a walker whose kite broke right above it rides along
      if (living(e) && !e.flying && e.row === from && P.cols.indexOf(colOf(e.x)) >= 0) { e.row = to; e.shiftFrom = from; e.shiftT = 1; }
    });
    game._rebuildLanes();
    game.emit('platformMove', { from: from, to: to });
  }

  /* ------------------------------------------------------------------ boss specials (stats.special) */

  function bossSpecial(game, e, def, dt) {
    var S = def.special;
    if (!S) return;
    if (S.kind === 'decree' && (e.volley || e.pyre || e.breath)) S = S.powers[e.volley ? 'shards' : e.pyre ? 'erupt' : 'breath'];
    if (e.volley) {
      e.volley.t -= dt;
      if (e.volley.t <= 0) landShards(game, e, S);
      return;
    }
    if (e.pyre) {
      e.pyre.t -= dt;
      if (e.pyre.t <= 0) landPyre(game, e, S);
      return;
    }
    if (e.breath) {
      e.breath.t -= dt;
      if (e.breath.t <= 0) landBreath(game, e, S);
      return;
    }
    e.specialT = (e.specialT == null ? S.first || S.every : e.specialT) - dt;
    if (e.specialT > 0) return;
    e.specialT = S.every;
    if (S.kind === 'decree') { decree(game, e, S); return; }
    if (S.kind === 'spit') spit(game, e, S);
    else if (S.kind === 'breath') startBreath(game, e, S);
    else if (S.kind === 'shards') callShards(game, e, S);
    else if (S.kind === 'erupt') callPyre(game, e, S);
  }

  /** Gloom Emperor: calls on the power of one fallen king after another. */
  function decree(game, e, S) {
    var kind = S.order[(e.decrees || 0) % S.order.length], p = S.powers[kind];
    e.decrees = (e.decrees || 0) + 1;
    game.emit('bossDecree', { enemy: e, power: kind });
    if (kind === 'shards') callShards(game, e, p);
    else if (kind === 'erupt') callPyre(game, e, p);
    else if (kind === 'breath') startBreath(game, e, p);
    else if (kind === 'hole') { if (BB.Orbit && game.sp) BB.Orbit.openHoles(game, e, p); }
    else {
      var spots = game.defenders.filter(function (d) { return hexable(game, d); }), n = p.count + e.phase - 1;
      while (n-- > 0 && spots.length) hex(game, e, spots.splice(Math.floor(game.hz.rng() * spots.length), 1)[0], p.time);
    }
  }

  /** Swamp Queen: lobs sludge at planted tiles; it bubbles for `warn` seconds before it bites. */
  function spit(game, e, S) {
    var spots = game.defenders.filter(function (d) { return !d.dead && !d.untargetable && !poisonAt(game, d.row, d.col); });
    var n = S.count + (e.phase >= 3 ? 1 : 0), tiles = [];
    while (n > 0 && spots.length) {
      var d = spots.splice(Math.floor(game.hz.rng() * spots.length), 1)[0];
      if (!addPoison(game, d.row, d.col, S.warn)) continue;
      tiles.push([d.row, d.col]);
      n--;
    }
    if (!tiles.length) { e.specialT = 1.5; return; }
    game.emit('bossSpit', { enemy: e, tiles: tiles });
  }

  /** Crystal Monarch: marks planted tiles; `warn` seconds later a crystal shard falls on each. Whatever still stands there is hit. */
  function callShards(game, e, S) {
    var spots = game.defenders.filter(function (d) { return !d.dead && !d.untargetable; }), n = S.count + e.phase - 1, tiles = [];
    while (n-- > 0 && spots.length) {
      var d = spots.splice(Math.floor(game.hz.rng() * spots.length), 1)[0];
      tiles.push([d.row, d.col]);
      game.addFx({ type: 'shardWarn', row: d.row, col: d.col, x: d.x, y: d.y, life: S.warn });
    }
    if (!tiles.length) { e.specialT = 1.5; return; }
    e.volley = { t: S.warn, tiles: tiles };
    game.emit('bossShardWarn', { enemy: e, tiles: tiles, warn: S.warn });
  }
  function landShards(game, e, S) {
    var tiles = e.volley.tiles, hit = 0;
    e.volley = null;
    tiles.forEach(function (t) {
      var d = game.defenderAt(t[0], t[1]);
      game.addFx({ type: 'shardFall', row: t[0], col: t[1], x: BB.util.colX(t[1]), y: BB.util.rowY(t[0]), life: 0.6 });
      if (!d || d.dead || d.untargetable) return;
      BB.Defenders.damage(d, S.damage, game);
      hit++;
    });
    game.addShake(8, 0.3);
    game.emit('bossShards', { enemy: e, tiles: tiles, hit: hit });
  }

  /** Kiln King: the columns with the most sprouts in them glow, then go up in flames from lane to lane. Basalt Buds keep a tile safe. */
  function callPyre(game, e, S) {
    var C = BB.CFG, cols = [], c;
    for (c = 0; c < C.COLS; c++) cols.push({ c: c, n: game.defenders.filter(function (d) { return !d.dead && !d.untargetable && d.col === c; }).length + game.hz.rng() * 0.9 });
    cols = cols.filter(function (o) { return o.n >= 1; }).sort(function (a, b) { return b.n - a.n; }).slice(0, S.count + (e.phase >= 2 ? 1 : 0)).map(function (o) { return o.c; });
    if (!cols.length) { e.specialT = 1.5; return; }
    e.pyre = { t: S.warn, cols: cols };
    cols.forEach(function (k) { rows(game).forEach(function (r) { game.addFx({ type: 'fireWarn', row: r, col: k, x: BB.util.colX(k), y: BB.util.rowY(r), life: S.warn }); }); });
    game.emit('bossFireWarn', { enemy: e, cols: cols, warn: S.warn });
  }
  function landPyre(game, e, S) {
    var cols = e.pyre.cols, hit = 0;
    e.pyre = null;
    cols.forEach(function (k) {
      rows(game).forEach(function (r) {
        game.addFx({ type: 'fire', x: BB.util.colX(k), y: BB.util.rowY(r) - 16, life: 0.8, r: 62 });
        if (burn(game, game.defenderAt(r, k), S.damage)) hit++;
      });
    });
    game.addShake(9, 0.35);
    game.emit('bossFire', { enemy: e, cols: cols, hit: hit });
  }
  /** A new phase of the Kiln King sets off every vent on the lawn. */
  function stoke(game) { if (game.rules && game.rules.vents) game.hz.vents.forEach(function (v) { if (!v.on) erupt(game, v); }); }

  /** Rime King: breathes frost down its lane (and the next one when enraged). Lantern light protects a tile. */
  function startBreath(game, e, S) {
    var lanes = [e.row];
    if (e.phase >= 2) { var other = e.row + (e.row >= BB.CFG.ROWS - 1 || !game.laneOpen(e.row + 1) ? -1 : 1); if (other >= 0 && game.laneOpen(other)) lanes.push(other); }
    var c1 = Math.min(BB.CFG.COLS - 1, colOf(e.x)), c0 = Math.max(0, c1 - S.reach);
    e.breath = { t: S.warn, rows: lanes, c0: c0, c1: c1 };
    lanes.forEach(function (r) { game.addFx({ type: 'breathWarn', row: r, c0: c0, c1: c1, x: e.x, y: BB.util.rowY(r), life: S.warn }); });
    game.emit('bossBreathWarn', { enemy: e, rows: lanes, warn: S.warn });
  }
  function landBreath(game, e, S) {
    var b = e.breath, hit = 0;
    e.breath = null;
    b.rows.forEach(function (r) {
      game.addFx({ type: 'breath', row: r, c0: b.c0, c1: b.c1, x: e.x, y: BB.util.rowY(r), life: 0.8 });
      for (var c = b.c0; c <= b.c1; c++) {
        var d = game.defenderAt(r, c);
        if (!d || d.dead || d.frozen || isWarm(game, r, c)) continue;
        chill(game, d, 1);
        if (d.frozen) hit++;
      }
    });
    game.emit('bossBreath', { enemy: e, rows: b.rows, frozen: hit });
  }

  /* ------------------------------------------------------------------ HUD */

  /** One line about the running mechanic for the HUD: {kind, icon, label, value, frac, alert} or null. */
  function status(game) {
    var r = game && game.rules, hz = game && game.hz;
    if (!r || !hz) return null;
    if (r.moon) {
      var left = Math.max(0, r.moon.dawn - game.time);
      return { kind: 'moon', label: 'Dawn in', value: clock(left), frac: Math.min(1, game.time / r.moon.dawn), alert: hz.rising.length > 0 };
    }
    if (r.cold) {
      var iced = game.defenders.filter(function (d) { return !d.dead && d.frozen; }).length, sn = r.cold.snap;
      return { kind: 'cold', label: hz.snap ? 'Cold snap!' : 'Cold snap in', value: Math.ceil(hz.snapT) + 's' + (iced ? ' \u00b7 ' + iced + ' frozen' : ''),
        frac: hz.snap ? hz.snapT / sn.time : 1 - hz.snapT / sn.every, alert: hz.snap };
    }
    if (r.poison) {
      var n = poisonList(game).length;
      return { kind: 'poison', label: n ? 'Sludge tiles' : 'Sludge cleared!', value: n ? n + ' / ' + r.poison.max : '', frac: n / r.poison.max, alert: n >= r.poison.max * 0.7 };
    }
    if (r.rush) {
      var total = game.wave.total;
      if (hz.rest != null && game.wave.index < total) return { kind: 'rush', label: 'Next boss in', value: Math.ceil(Math.max(0, hz.rest)) + 's', frac: 1 - hz.rest / r.rush.rest, alert: false };
      return { kind: 'rush', label: 'Bosses', value: Math.min(total, game.wave.index) + ' / ' + total, frac: game.wave.index / total, alert: false };
    }
    if (r.eclipse || hz.gates.length) {
      var opening = hz.gates.filter(function (g) { return g.warned; }).length;
      if (opening) return { kind: 'gates', label: opening > 1 ? 'Gates opening!' : 'A gate is opening!', value: '', frac: 1, alert: true };
      if (r.eclipse) return { kind: 'eclipse', label: hz.dark ? (r.eclipse.time > 9000 ? 'Endless night' : 'Eclipse!') : 'Eclipse in', value: hz.dark && r.eclipse.time > 9000 ? '' : Math.ceil(hz.darkT) + 's',
        frac: clamp01(hz.dark ? hz.darkT / r.eclipse.time : 1 - hz.darkT / r.eclipse.every), alert: hz.dark || hz.darkWarned };
      if (!(r.ash && game.defenders.some(function (d) { return !d.dead && d.ash > 0; }))) {
        var open = hz.gates.filter(function (g) { return !g.shut && !(g.jam > 0); }), soon = Math.min.apply(null, open.map(function (g) { return g.t; }));
        return { kind: 'gates', label: hz.gates[0].shut ? 'Gates are shut' : open.length ? 'Next gate' : 'Gates jammed', value: open.length ? Math.ceil(soon) + 's' : '', frac: open.length ? clamp01(1 - soon / r.gates.every) : 0, alert: false };
      }
    }
    if (r.vents && hz.vents.length) {
      var ashen = game.defenders.filter(function (d) { return !d.dead && d.ash > 0; }).length;
      if (ashen) return { kind: 'ash', label: 'Under ash', value: ashen + ' \u00b7 tap to brush off', frac: 1 - hz.ashT / r.ash.every, alert: true };
      var on = hz.vents.some(function (v) { return v.on; }), next = Math.min.apply(null, hz.vents.map(function (v) { return v.on ? Infinity : v.t; }));
      return { kind: 'vents', label: on ? 'Vents erupting!' : 'Next eruption', value: on ? '' : Math.ceil(next) + 's', frac: on ? 1 : clamp01(1 - next / (r.vents.every / 2)), alert: on || next <= r.vents.warn };
    }
    if (r.platform) return { kind: 'sky', label: 'Platform moves in', value: Math.ceil(hz.platT) + 's', frac: 1 - hz.platT / r.platform.every, alert: hz.platWarned };
    return null;
  }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function clock(s) { s = Math.ceil(s); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }

  BB.Challenges = {
    reset: reset, update: update, status: status,
    addPoison: addPoison, poisonAt: poisonAt, poisonList: poisonList, onBlast: onBlast,
    chill: chill, warm: warm, isWarm: isWarm, coldProof: coldProof,
    isLit: isLit, inBeam: inBeam, hitMult: hitMult, workRate: workRate,
    rushDue: rushDue, isWell: isWell,
    isGuarded: isGuarded, burn: burn, brush: brush, tap: tap, heat: heat, cinders: cinders, puff: puff, phoenixFall: phoenixFall, stoke: stoke,
    inLight: inLight, inGloom: inGloom, gloomMult: gloomMult, isFaded: isFaded, castHex: castHex, raise: raise, openAllGates: openAllGates, jamGates: jamGates,
    isGap: isGap, gapAhead: gapAhead, linkOf: linkOf, divert: divert, shiftY: shiftY, onPlatform: onPlatform,
    bossSpecial: bossSpecial
  };
})();
