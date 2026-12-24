/* Bloom Brigade — BB.Orbit: Star Tools (every stage) and the space mechanics of Starlight Orbit. DOM-free.
 *
 * Star Tools (CFG.TOOLS): powers the player aims. Clearing a campaign stage (`after`) unlocks one for good; a stage may lend some (rules.tools).
 * A match starts with one charge if you own a tool; CFG.STARS.perCharge caught stars make another, up to CFG.STARS.max. The Daily Challenge
 * is the same for everybody, so there only lent tools work.
 *
 * Stage rules read here (js/progression.js -> BB.Stages.buildRules -> game.rules):
 *   rules.stars     {first, every, warn, damage}   a star falls on a marked tile, hurts Gloomlings there and lies around to be caught
 *   rules.wormholes {pairs: [[[row, col], [row, col]], ...], every, warn}   who walks or flies into one end comes out of the other, seeds too;
 *                                                  with `every`, the ends change partners now and then. A blast shuts a pair for a while
 *   rules.tools     [ids]                          tools lent for this stage
 * Live state: game.sp. It has its own seeded stream, so nothing here ever moves lanes, waves or dew.
 * Events: toolUse, toolLand, starWarn, starLand, starCatch, starStolen, toolCharge, wormhole, wormShift, wormShut, blink, abductWarn, abduct,
 *         abductEnd, holeOpen, holeClose, nova, satellite.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  function C() { return BB.CFG; }
  function living(e) { return e && !e.dead && e.state !== 'DYING'; }
  function colOf(x) { return Math.floor((x - C().LAWN_X) / C().TILE_W); }
  function X(col) { return BB.util.colX(col); }
  function Y(row) { return BB.util.rowY(row); }

  /** Tools the player owns: one per cleared campaign stage named in CFG.TOOLS. */
  function owned(save) {
    var T = C().TOOLS || {}, done = (save && save.stageProgress && save.stageProgress.cleared) || {};
    return Object.keys(T).filter(function (id) { return !!done[T[id].after]; });
  }

  function reset(game, seed) {
    var r = game.rules || {}, lent = r.tools || [];
    var mine = r.mode === 'classic' || r.daily ? [] : owned(BB.Save && BB.Save.data);
    var tools = Object.keys(C().TOOLS || {}).filter(function (id) { return mine.indexOf(id) >= 0 || lent.indexOf(id) >= 0; });
    game.sp = {
      rng: BB.util.makeRng((seed ^ 0x6a09e667) >>> 0), tools: tools, charges: tools.length ? C().STARS.start : 0, dust: 0,
      comets: [], falls: [], starT: r.stars ? r.stars.first : 0, holes: [], worms: [], wormT: 0, wormWarned: false
    };
    if (r.wormholes) {
      game.sp.wormT = r.wormholes.every || 0;
      r.wormholes.pairs.forEach(function (p, i) { game.sp.worms.push({ a: p[0].slice(), b: p[1].slice(), shut: 0, n: i }); });
    }
  }

  function update(game, dt) {
    var sp = game.sp, r = game.rules;
    if (!sp || !r) return;
    if (sp.comets.length) updateComets(game, dt);
    if (r.stars) updateStars(game, dt);
    if (sp.worms.length) updateWorms(game, dt);
    if (sp.holes.length) sp.holes = sp.holes.filter(function (h) {
      h.t -= dt;
      if (h.t <= 0 || !living(h.by)) { game.emit('holeClose', { row: h.row, x: h.x }); return false; }
      return true;
    });
    game.defenders.forEach(function (d) { // a saucer that is gone, chilled or grounded lets go
      if (d.liftBy && (d.dead || !living(d.liftBy) || d.liftBy.beam !== d)) letGo(game, d);
    });
  }

  /* ------------------------------------------------------------------ star tools */

  function canTool(game, id, row, col) {
    var sp = game.sp, T = (C().TOOLS || {})[id];
    if (!sp || !T || sp.tools.indexOf(id) < 0) return { ok: false, reason: 'notool' };
    if (sp.charges < 1) return { ok: false, reason: 'stars' };
    if (!T.aim) return { ok: true, reason: '' };
    if (!(row >= 0 && row < C().ROWS && col >= 0 && col < C().COLS)) return { ok: false, reason: 'bounds' };
    if (id === 'can' && !around(game, row, col, T.radius).length) return { ok: false, reason: 'dry' };
    return { ok: true, reason: '' };
  }
  function around(game, row, col, R) {
    return game.defenders.filter(function (d) { return !d.dead && Math.abs(d.row - row) <= R && Math.abs(d.col - col) <= R; });
  }
  function useTool(game, id, row, col) {
    var chk = canTool(game, id, row, col), T = (C().TOOLS || {})[id], sp = game.sp;
    if (!chk.ok) { game.emit('denied', { reason: chk.reason, tool: id, row: row, col: col }); return false; }
    sp.charges--;
    if (id === 'comet') {
      sp.comets.push({ row: row, col: col, t: T.delay, total: T.delay });
    } else if (id === 'can') {
      around(game, row, col, T.radius).forEach(function (d) {
        d.hp = d.maxHp; d.hexT = 0;
        if (BB.Challenges) { BB.Challenges.brush(game, d, 'can'); BB.Challenges.warm(game, d); }
        if (d.liftBy) { d.liftBy.beam = null; letGo(game, d); }
      });
      game.addFx({ type: 'watering', x: X(col), y: Y(row), life: 1.1 });
    } else {
      game.enemies.forEach(function (e) { if (living(e)) { e.holdT = Math.max(e.holdT || 0, e.boss ? T.bossTime : T.time); e.holdKind = 'time'; } });
      game.addFx({ type: 'timestop', x: C().LAWN_X + C().COLS * C().TILE_W / 2, y: 420, life: 1 });
    }
    game.emit('toolUse', { id: id, row: row, col: col, charges: sp.charges });
    return true;
  }
  function updateComets(game, dt) {
    var T = C().TOOLS.comet;
    game.sp.comets = game.sp.comets.filter(function (c) {
      c.t -= dt;
      if (c.t > 0) return true;
      var n = blast(game, c.row, c.col, T.radius, T.damage, null);
      if (game.addShake) game.addShake(10, 0.4);
      game.emit('toolLand', { id: 'comet', row: c.row, col: c.col, count: n });
      return false;
    });
  }
  /** Comets and Nova Buds: everybody around a tile, like an Ember Gourd. */
  function blast(game, row, col, R, damage, by) {
    var K = C(), x = X(col), y = Y(row), n = 0;
    game.enemiesInRect(x - (R + 0.6) * K.TILE_W, y - (R + 0.1) * K.TILE_H, x + (R + 0.6) * K.TILE_W, y + (R + 0.1) * K.TILE_H).forEach(function (e) {
      if (!living(e) || e.burrowed) return;
      var dealt = BB.Enemies.damage(e, damage, game, { source: 'explosion', by: by });
      if (by) by.totalDamage = (by.totalDamage || 0) + dealt;
      n++;
    });
    game.addFx({ type: 'starburst', x: x, y: y - 40, life: 0.7, r: (R + 0.5) * K.TILE_W });
    if (BB.Challenges && game.hz) BB.Challenges.onBlast(game, row, col, R, R);
    return n;
  }

  /* ------------------------------------------------------------------ falling stars */

  function updateStars(game, dt) {
    var sp = game.sp, S = game.rules.stars;
    sp.starT -= dt;
    if (sp.starT <= 0) {
      sp.starT += S.every;
      var rows = game._openRows, row = rows[Math.floor(sp.rng() * rows.length)], col = 2 + Math.floor(sp.rng() * (C().COLS - 2));
      sp.falls.push({ row: row, col: col, t: S.warn, total: S.warn });
      game.emit('starWarn', { row: row, col: col });
    }
    sp.falls = sp.falls.filter(function (f) {
      f.t -= dt;
      if (f.t > 0) return true;
      game.enemiesInRow(f.row).slice().forEach(function (e) {
        if (living(e) && !e.burrowed && Math.abs(e.x - X(f.col)) <= C().TILE_W * 0.6) BB.Enemies.damage(e, S.damage, game, { source: 'star' });
      });
      dropStar(game, X(f.col), f.row);
      game.addFx({ type: 'starburst', x: X(f.col), y: Y(f.row) - 20, life: 0.5, r: 60 });
      game.emit('starLand', { row: f.row, col: f.col });
      return false;
    });
  }
  function dropStar(game, x, row) {
    var y = Y(row) - 22, p = game.spawnPickup(x, y, y, 0, { sky: true });
    p.source = 'star'; p.state = 'RESTING'; p.row = row; p.ttl = C().STARS.life;
    return p;
  }
  /** game._collect: every few stars make a charge. With a full satchel a star is worth dew. */
  function catchStar(game, p) {
    var sp = game.sp, S = C().STARS;
    if (!sp.tools.length || sp.charges >= S.max) {
      game.dew += S.dew; game.stats.dewCollected += S.dew;
      game.addFx({ type: 'float', x: p.x, y: p.y - 16, life: 0.8, text: '+' + S.dew, color: '#8ce0ff' });
    } else if (++sp.dust >= S.perCharge) {
      sp.dust = 0; sp.charges++;
      game.emit('toolCharge', { charges: sp.charges });
    }
    game.emit('starCatch', { x: p.x, y: p.y, dust: sp.dust, charges: sp.charges });
  }

  /* ------------------------------------------------------------------ wormholes */

  function updateWorms(game, dt) {
    var sp = game.sp, W = game.rules.wormholes;
    sp.worms.forEach(function (w) { if (w.shut > 0) w.shut = Math.max(0, w.shut - dt); });
    if (!W.every || sp.worms.length < 2) return;
    sp.wormT -= dt;
    if (!sp.wormWarned && sp.wormT <= W.warn) { sp.wormWarned = true; game.emit('wormShift', { warn: W.warn }); }
    if (sp.wormT > 0) return;
    sp.wormT += W.every; sp.wormWarned = false;
    var ends = sp.worms.map(function (w) { return w.b; });
    sp.worms.forEach(function (w, i) { w.b = ends[(i + 1) % ends.length]; });
    game.emit('wormShift', { warn: 0 });
  }
  /** The open wormhole end in a lane between two x values: {x, to: [row, col], w}, the nearest one to x0. */
  function wormIn(game, row, x0, x1) {
    var best = null;
    game.sp.worms.forEach(function (w) {
      if (w.shut > 0) return;
      [[w.a, w.b], [w.b, w.a]].forEach(function (s) {
        var x = X(s[0][1]);
        if (s[0][0] === row && x > x0 && x <= x1 && (!best || x < best.x)) best = { x: x, to: s[1], w: w };
      });
    });
    return best;
  }
  function walkThrough(game, e) {
    if (e.boss || e.burrowed || (e.wormAt != null && game.time - e.wormAt < 3)) return false;
    var h = wormIn(game, e.row, e.x - 6, e.x + 6);
    if (!h) return false;
    var from = e.row, x = e.x;
    e.wormAt = game.time; e.row = h.to[0]; e.x = X(h.to[1]); e.y = Y(e.row); e.target = null; e.state = 'WALKING'; e.revealT = 0.4;
    game.addFx({ type: 'warp', x: x, y: Y(from) - 40, life: 0.5 });
    game.addFx({ type: 'warp', x: e.x, y: e.y - 40, life: 0.5 });
    game.emit('wormhole', { enemy: e, from: from, to: e.row });
    return true;
  }
  /** Projectiles.update: black holes swallow a seed, wormholes pass it on. Returns true when this tick is dealt with. */
  function seedMoves(game, p, prevX) {
    var sp = game.sp, i;
    for (i = 0; i < sp.holes.length; i++) if (sp.holes[i].row === p.row && prevX <= sp.holes[i].x && p.x >= sp.holes[i].x - 26) { p.dead = true; sp.holes[i].fed = game.time; return true; }
    if (!sp.worms.length || (p.wormN || 0) >= 3) return false;
    var h = wormIn(game, p.row, prevX, p.x);
    if (!h) return false;
    p.wormN = (p.wormN || 0) + 1;
    p.y += (h.to[0] - p.row) * C().TILE_H; p.row = h.to[0]; p.x = X(h.to[1]) + 1;
    return true;
  }
  /** Whom a shooter's seed would reach, following the wormholes. */
  function aim(game, d) {
    var row = d.row, x = d.x, n, e, h;
    for (n = 0; n < 4; n++) {
      e = game.firstEnemyAhead(row, x);
      h = n < 3 ? wormIn(game, row, x, 1e9) : null;
      if (e && (!h || e.x - C().ENEMY_HALF_W <= h.x)) return e;
      if (!h) return null;
      row = h.to[0]; x = X(h.to[1]) + 11;
    }
    return null;
  }
  /** Challenges.onBlast: a blast next to either end shuts the pair for a while. */
  function onBlast(game, row, col, rx, ry) {
    game.sp.worms.forEach(function (w) {
      if (![w.a, w.b].some(function (t) { return Math.abs(t[0] - row) <= ry && Math.abs(t[1] - col) <= rx; })) return;
      w.shut = C().STARS.wormShut;
      game.emit('wormShut', { row: row, col: col, time: w.shut });
    });
  }

  /* ------------------------------------------------------------------ Gloomlings */

  /** Enemies.update, once a tick while it can act. Returns true when the Gloomling is busy and stands still. */
  function act(game, e, def, dt) {
    if (def.blink) blink(game, e, def.blink, dt);
    if (def.steal && e.state !== 'DYING') steal(game, e, def.steal);
    if (def.abduct && abduct(game, e, def.abduct, dt)) return true;
    return !!game.sp.worms.length && e.state !== 'LEAPING' && walkThrough(game, e);
  }

  /** Blinker and Star Devourer: jump to the neighbouring lane with the fewest shooters. Chill stops it. */
  function blink(game, e, B, dt) {
    if (e.slowT > 0 || e.state === 'LEAPING') return;
    e.blinkT = (e.blinkT == null ? B.first : e.blinkT) - dt;
    if (e.blinkT > 0 || e.x > C().LAWN_X + C().COLS * C().TILE_W || e.slam || e.volley) return;
    e.blinkT = B.every;
    var best = null, low = Infinity;
    [e.row - 1, e.row + 1].forEach(function (r) {
      if (r < 0 || r >= C().ROWS || !game.laneOpen(r) || !game.canEnterLane(e.type, r, e.x)) return;
      var n = game.defenders.filter(function (d) { return !d.dead && d.row === r && d.stats && d.stats.fireInterval; }).length + game.sp.rng() * 0.5;
      if (n < low) { low = n; best = r; }
    });
    if (best == null) return;
    var from = e.row;
    game.addFx({ type: 'warp', x: e.x, y: e.y - 40, life: 0.5 });
    e.row = best; e.x = Math.max(X(0) + 30, e.x - B.step * C().TILE_W); e.y = Y(best); e.target = null; e.state = 'WALKING'; e.revealT = 0.3;
    game.addFx({ type: 'warp', x: e.x, y: e.y - 40, life: 0.5 });
    game.emit('blink', { enemy: e, from: from, to: best });
  }

  /** Magpie: hops over to a star lying near it and runs off with it. It drops what it has when popped. */
  function steal(game, e, S) {
    for (var i = 0; i < game.pickups.length; i++) {
      var p = game.pickups[i];
      if (p.dead || p.source !== 'star' || p.state !== 'RESTING' || Math.abs(p.x - e.x) > S.reach * C().TILE_W) continue;
      if (p.row !== e.row) {
        if (Math.abs(p.row - e.row) === 1 && !(e.slowT > 0) && e.state === 'WALKING' && game.canEnterLane(e.type, p.row, e.x)) { e.shiftFrom = e.row; e.shiftT = 1; e.row = p.row; }
        return;
      }
      if (Math.abs(p.x - e.x) > 34) continue;
      p.dead = true; e.stars = (e.stars || 0) + 1;
      game.emit('starStolen', { enemy: e, x: p.x, y: p.y });
      return;
    }
  }
  function onPop(game, e, source) {
    for (var i = 0; i < (e.stars || 0) && source !== 'dawn'; i++) dropStar(game, BB.util.clamp(e.x + i * 26, X(0), X(C().COLS - 1)), e.row);
    e.stars = 0;
  }

  /** Saucer: stops above a sprout's lane and pulls the sprout up. Chill or a broken dome makes it let go; so does popping it. */
  function abduct(game, e, A, dt) {
    if (!e.flying || e.slowT > 0) { e.beam = null; return false; }
    if (e.beam) {
      var d = e.beam;
      if (d.dead || d.untargetable) { e.beam = null; return false; }
      e.beamT += dt; d.lift = Math.min(1, e.beamT / A.time);
      if (e.beamT < A.time) return true;
      e.beam = null; d.liftBy = null; d.lift = 0; e.abductT = A.every;
      game.emit('abduct', { enemy: e, def: d });
      BB.Defenders.damage(d, 1e6, game);
      return false;
    }
    e.abductT = (e.abductT == null ? A.first : e.abductT) - dt;
    if (e.abductT > 0 || e.x > C().LAWN_X + C().COLS * C().TILE_W) return false;
    var best = null;
    game.defenders.forEach(function (o) {
      if (o.dead || o.row !== e.row || o.untargetable || o.guardian || o.liftBy || o.type === 'emberGourd' || o.type === 'lilyRaft' || o.type === 'planterPot') return;
      if (o.x < e.x + 20 && e.x - o.x <= A.reach * C().TILE_W && (!best || o.x > best.x)) best = o;
    });
    if (!best) return false;
    e.beam = best; e.beamT = 0; best.liftBy = e; best.lift = 0;
    game.emit('abductWarn', { enemy: e, def: best, time: A.time });
    return true;
  }
  function letGo(game, d) {
    d.liftBy = null; d.lift = 0;
    if (!d.dead) game.emit('abductEnd', { def: d });
  }

  /** Star Devourer: a black hole hangs in a lane for a while and swallows seeds. Beams, coals, thorns and blasts still work. */
  function openHoles(game, e, S) {
    var n = S.count + e.phase - 1, rows = game._openRows.filter(function (r) { return r !== e.row && !game.sp.holes.some(function (h) { return h.row === r; }); });
    if (!game.sp.holes.some(function (h) { return h.row === e.row; })) rows.unshift(e.row);
    for (var i = 0; i < n && rows.length; i++) {
      var row = i === 0 ? rows.shift() : rows.splice(Math.floor(game.sp.rng() * rows.length), 1)[0];
      var x = X(BB.util.clamp(colOf(e.x) - 2, 3, 6));
      game.sp.holes.push({ row: row, x: x, t: S.time, total: S.time, by: e, fed: -9 });
      game.emit('holeOpen', { enemy: e, row: row, x: x, time: S.time });
    }
  }

  /* ------------------------------------------------------------------ sprouts */

  function rate(game, d) {
    return (game.weatherStat ? game.weatherStat('fireRate', 1) : 1) * (BB.Challenges && game.hz ? BB.Challenges.workRate(game, d) : 1) * (game.feverFireMult ? game.feverFireMult() : 1);
  }
  /** Satellite Daisy: calls a starbeam down on whoever is closest to the house, in any lane. */
  function satellite(d, def, dt, game) {
    d.satT = (d.satT == null ? 0.8 : d.satT) - dt * rate(game, d);
    var best = null;
    game.enemies.forEach(function (e) { if (living(e) && !e.burrowed && e.x <= C().TARGET_MAX_X && (!best || e.x < best.x)) best = e; });
    d.state = best ? 'ATTACKING' : 'IDLE';
    if (d.satT > 0) return;
    if (!best) { d.satT = 0; return; }
    d.satT = def.satEvery;
    strike(d, best, def.satDamage, game);
    game.emit('satellite', { def: d, enemy: best });
  }
  function strike(d, e, damage, game) {
    game.addFx({ type: 'starbeam', x: e.x, y: e.y - 30, life: 0.4 });
    d.totalDamage = (d.totalDamage || 0) + BB.Enemies.damage(e, damage, game, { source: 'lance', bypassShield: true, by: d });
    d.shootAnim = 0.18; d.actionState = 'ATTACK';
  }
  /** Nova Bud: charges up, then bursts when a Gloomling comes close. It survives and charges again. */
  function nova(d, def, dt, game) {
    d.novaT = Math.max(0, (d.novaT == null ? def.novaEvery * 0.5 : d.novaT) - dt * rate(game, d));
    d.pulse = 1 - d.novaT / def.novaEvery; d.state = 'IDLE';
    if (d.novaT > 0) return;
    var K = C(), near = game.enemies.some(function (e) { return living(e) && !e.burrowed && Math.abs(e.row - d.row) <= 1 && Math.abs(e.x - d.x) <= K.TILE_W * 1.35; });
    if (!near) return;
    d.novaT = def.novaEvery; d.shootAnim = 0.18;
    game.emit('nova', { def: d, count: blast(game, d.row, d.col, 1, def.novaDamage, d) });
  }
  /** Defenders.update: returns true when the sprout is one of ours. */
  function sprout(d, def, dt, game) {
    if (d.type === 'satelliteDaisy') satellite(d, def, dt, game);
    else if (d.type === 'novaBud') nova(d, def, dt, game);
    else return false;
    return true;
  }
  function superBloom(d, def, game) {
    if (d.type === 'satelliteDaisy') game.enemies.slice().forEach(function (e) { if (living(e) && !e.burrowed && e.x <= C().TARGET_MAX_X) strike(d, e, def.satDamage * 6, game); });
    else if (d.type === 'novaBud') { blast(game, d.row, d.col, 2, def.novaDamage * 1.5, d); d.novaT = 0; }
    else return false;
    d.superT = 1.2;
    return true;
  }

  /** For the HUD's hazard pill. */
  function status(game) {
    var sp = game.sp, W = game.rules && game.rules.wormholes;
    if (!sp || !W || !W.every || game.state !== 'PLAYING') return null;
    return { kind: 'worms', label: sp.wormWarned ? 'Wormholes swap!' : 'Wormholes swap in', value: Math.ceil(sp.wormT) + 's', frac: BB.util.clamp(1 - sp.wormT / W.every, 0, 1), alert: sp.wormWarned };
  }

  BB.Orbit = { reset: reset, update: update, owned: owned, canTool: canTool, useTool: useTool, catchStar: catchStar, dropStar: dropStar, seedMoves: seedMoves, aim: aim,
    onBlast: onBlast, act: act, onPop: onPop, openHoles: openHoles, sprout: sprout, superBloom: superBloom, status: status };
})();
