/* Bloom Brigade — BB.Defenders: the garden sprouts. DOM-free. (Lane B) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var SHOOTERS = { pipPod: true, frostThistle: true, twinPod: true, reedLancer: true, prismLily: true, kettlePoppy: true, phoenixBloom: true, rustNettle: true };
  var PULSE_RAMP = 1.5;      // Dewbloom glow ramps up over the last 1.5s before producing
  var SHOOT_ANIM = 0.14;     // 40ms lunge + 100ms recoil settle
  var ANTIC_WINDOW = 0.05;   // ultra-fast 50ms plant wind-up
  var REVEAL_TIME = 0.22;    // 220ms REVEAL action state
  var DROP_TIME = 0.42;      // drawing only: drop in, squash on landing, settle (never delays an action)
  var HIT_JITTER_TIME = 0.08;// 80ms micro knockback jitter
  var FIRST_SHOT_DELAY = 0.5; // a freshly planted shooter fires this soon after spotting a target

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }
  function rand(game) { return (game && typeof game.rng === 'function') ? game.rng() : 0.5; }
  function hasSyn(d, id) { return !!(d && Array.isArray(d.synergies) && d.synergies.indexOf(id) >= 0); }

  /** Stats for one sprout type: the match rules (with upgrade tiers laid over) first, then CFG. */
  function statsFor(type, game) {
    var r = game && game.rules && game.rules.defenders;
    return (r && r[type]) || BB.CFG.DEFENDERS[type];
  }

  function stageFor(d, def) {
    var s = def.damageStages || [0.66, 0.33];
    var ratio = d.maxHp > 0 ? d.hp / d.maxHp : 0;
    if (ratio < s[1]) return 2;
    if (ratio < s[0]) return 1;
    return 0;
  }

  function fire(d, def, game) {
    if (!game.spawnProjectile) return;
    var C = BB.CFG, frost = def.projectile === 'frost';
    var onWater = false;
    if (d.type === 'reedLancer') {
      onWater = !!(game && typeof game.isWater === 'function' && game.isWater(d.row, d.col));
      d.waterBoosted = onWater;
    }
    var dmg = onWater ? Math.round(def.damage * (def.waterDamageMult || 1.2)) : def.damage;
    if (d.echo) dmg = Math.max(1, Math.round(dmg * d.echo)); // Time Garden: an echo of a sprout from the last loop
    var opts = { damage: dmg, slow: frost, from: d.id, sourceDefId: d.id, sourceDef: d };
    if (hasSyn(d, 'frostShatter')) opts.frostShatter = true;
    if (frost) {
      // Upgrade tiers travel on the projectile so the hit applies this shooter's slow.
      opts.slowMult = def.slowMult != null ? def.slowMult : C.SLOW_MOVE_MULT;
      opts.slowDuration = def.slowDuration != null ? def.slowDuration : C.SLOW_DURATION;
    }
    // Evolved forms travel on the seed: Venom Pod, Gale Pod, Rime Thistle
    if (def.poison) opts.poison = def.poison;
    if (def.pierce) opts.pierce = def.pierce;
    if (def.armorMult) opts.armorMult = def.armorMult; // Rust Nettle
    if (def.forkDamage) opts.fork = { damage: Math.max(1, Math.round(def.forkDamage * (d.echo || 1))), slow: def.forkSlow || null }; // Prism Lily
    if (def.splash) opts.splash = { damage: Math.max(1, Math.round(def.splash.damage * (d.echo || 1))), radius: def.splash.radius }; // Kettle Poppy
    if (def.freezeEvery) { d.shots = (d.shots || 0) + 1; if (d.shots % def.freezeEvery === 0) opts.hold = def.freezeTime; }
    game.spawnProjectile(def.projectile || 'seed', d.row, d.x + 30, d.y - 58, opts);
    var fern = !(d.superT > 0) && game.defenderAt ? game.defenderAt(d.row, d.col + 1) : null;
    if (fern && fern.type === 'mirrorFern' && !fern.dead && !fern.frozen && !(fern.hexT > 0)) queueCopy(fern, def.projectile || 'seed', opts);
    d.shootAnim = SHOOT_ANIM;
    if (game.emit) game.emit('shoot', { type: def.projectile || 'seed', def: d });
  }

  /* ---- Crystal Canopy sprouts */

  /** Mirror Fern: remembers a seed fired by the shooter behind it and fires its own copy a moment later. */
  function queueCopy(fern, type, opts) {
    var st = fern.stats, o = {};
    for (var k in opts) o[k] = opts[k];
    o.damage = Math.max(1, Math.round(opts.damage * st.copyDamage));
    if (opts.fork) o.fork = { damage: Math.max(1, Math.round(opts.fork.damage * st.copyDamage)), slow: opts.fork.slow };
    if (opts.splash) o.splash = { damage: Math.max(1, Math.round(opts.splash.damage * st.copyDamage)), radius: opts.splash.radius };
    if (st.copyPierce) o.pierce = Math.max(o.pierce || 0, st.copyPierce); // Rift Fern
    o.from = o.sourceDefId = fern.id; o.sourceDef = fern;
    fern.copies = fern.copies || [];
    if (fern.copies.length < 8) fern.copies.push({ t: st.copyDelay, type: type, opts: o });
  }
  function updateFern(d, dt, game) {
    d.state = d.copies && d.copies.length ? 'ATTACKING' : 'IDLE';
    for (var i = 0; d.copies && i < d.copies.length; i++) {
      var c = d.copies[i];
      c.t -= dt;
      if (c.t > 0) continue;
      d.copies.splice(i--, 1);
      game.spawnProjectile(c.type, d.row, d.x + 30, d.y - 58, c.opts);
      d.shootAnim = SHOOT_ANIM;
      if (game.emit) game.emit('shoot', { type: c.type, def: d });
    }
  }

  /** Healing Moss: a pulse heals the sprouts around it. A pulse with nothing to heal waits, so help comes at once when it is needed. */
  function updateMoss(d, def, dt, game) {
    d.state = 'IDLE';
    d.healT = (d.healT == null ? def.healEvery : d.healT) - dt * workRate(d, game);
    if (d.healT > 0) return;
    var n = 0;
    around(d, def.healRadius, game, function (o) {
      if (o.hp >= o.maxHp || o.type === 'healingMoss' || o.type === 'emberGourd') return;
      var was = o.hp;
      o.hp = Math.min(o.maxHp, o.hp + def.healAmount * (o.guardian ? 2 : 1));
      if (o.type === 'stonecap') o.stage = stageFor(o, statsFor('stonecap', game));
      d.totalHealed = (d.totalHealed || 0) + o.hp - was;
      if (game.addFx) game.addFx({ type: 'heal', x: o.x, y: o.y - 40, life: 0.7 });
      n++;
    });
    d.healT = n ? def.healEvery : 0.1;
    if (n) { d.shootAnim = SHOOT_ANIM; if (game.emit) game.emit('heal', { def: d, count: n }); }
  }
  function around(d, R, game, fn) {
    for (var r = -R; r <= R; r++) for (var c = -R; c <= R; c++) {
      var o = (r || c) && game.defenderAt ? game.defenderAt(d.row + r, d.col + c) : null;
      if (o && !o.dead && o.state !== 'DYING') fn(o);
    }
  }

  function echoDew(d, v) { return d.echo ? Math.round(v * d.echo / 5) * 5 : v; }

  /** Solar Vine: grows with age, and its dew drops grow with it. */
  function vineStage(d, def) { return d.age >= def.growAt[1] ? 2 : d.age >= def.growAt[0] ? 1 : 0; }
  function updateVine(d, def, dt, game) {
    d.state = 'IDLE';
    var rate = workRate(d, game), was = d.stage;
    d.age = (d.age || 0) + dt * rate * (def.growRate || 1);
    d.stage = vineStage(d, def);
    if (d.stage > was) {
      d.dropT = DROP_TIME * 0.6;
      if (game.addFx) game.addFx({ type: 'heal', x: d.x, y: d.y - 60, life: 0.8, gold: true });
      if (game.emit) game.emit('vineGrow', { def: d, stage: d.stage });
    }
    if (d.genBounceT > 0) d.genBounceT = Math.max(0, d.genBounceT - dt);
    d.produceT -= dt * rate;
    d.pulse = d.produceT <= PULSE_RAMP ? BB.util.clamp(1 - d.produceT / PULSE_RAMP, 0, 1) : Math.max(0, d.pulse - dt * 2.5);
    if (d.produceT > 0) return;
    var v = echoDew(d, def.growValues[d.stage]);
    if (game.spawnPickup) game.spawnPickup(d.x + 10, d.y - 60, d.y - 20, v, { source: 'plant', fromDewbloom: false });
    d.totalDew = (d.totalDew || 0) + v;
    if (game.emit) game.emit('dewSpawn', { def: d, x: d.x + 10, y: d.y - 60 });
    d.produceT += def.produceInterval;
    d.pulse = 1; d.genBounceT = 0.26;
  }

  /** Crystal Thorn: when a Gloomling is close, spikes hit everything on the next tiles, through armor and under the ground. */
  function updateThorn(d, def, dt, game, all) {
    if (d.strikeT > 0) d.strikeT -= dt * workRate(d, game);
    var reach = all ? Infinity : (def.strikeReach + 0.5) * BB.CFG.TILE_W;
    var lane = (game.enemiesInRow ? game.enemiesInRow(d.row) : []).filter(function (e) {
      return e && !e.dead && e.state !== 'DYING' && e.state !== 'LEAPING' && !e.flying && e.x > d.x - 50 && e.x - d.x <= reach;
    });
    d.state = lane.length ? 'ATTACKING' : 'IDLE';
    if (!all && (!lane.length || d.strikeT > 0)) return 0;
    d.strikeT = def.strikeEvery;
    d.strikes = (d.strikes || 0) + 1;
    var hold = def.holdEvery && d.strikes % def.holdEvery === 0 ? def.holdTime : 0; // Clock Thorn
    lane.forEach(function (e) {
      if (e.burrowed) BB.Enemies.surface(e, game);
      var dealt = BB.Enemies.damage(e, def.strikeDamage * (all ? 4 : 1) * (d.echo || 1), game, { source: 'thorns', pierceArmor: true, hold: hold, holdKind: 'thorn' });
      d.totalDamage = (d.totalDamage || 0) + dealt;
      if (game.addFx) game.addFx({ type: 'spike', x: e.x, y: e.y, life: 0.35 });
    });
    d.shootAnim = SHOOT_ANIM; d.actionState = 'ATTACK';
    if (game.emit) game.emit('spike', { def: d, count: lane.length });
    return lane.length;
  }

  /* ---- Ember Hollow sprouts */

  /** Gust Dandelion: blows its lane clear. Bosses do not care, and nobody is blown twice within gustBrace seconds. */
  function updateGust(d, def, dt, game) {
    d.gustT = (d.gustT == null ? 1 : d.gustT) - dt * workRate(d, game);
    if (d.gustT > 0) { d.state = 'IDLE'; return; }
    var reach = d.x + (def.gustReach + 0.5) * BB.CFG.TILE_W;
    var n = blow(d, game, (game.enemiesInRow ? game.enemiesInRow(d.row) : []).filter(function (e) { return e.x > d.x - 50 && e.x <= reach; }), def.gustPush, def);
    d.state = n ? 'ATTACKING' : 'IDLE';
    if (!n) { d.gustT = 0.2; return; }
    d.gustT = def.gustEvery;
    d.shootAnim = SHOOT_ANIM; d.actionState = 'ATTACK';
    if (game.addFx) game.addFx({ type: 'gust', x: d.x + 20, y: d.y - 50, x1: reach, life: 0.7 });
    if (game.emit) game.emit('gust', { def: d, count: n });
    around(d, 1, game, function (o) { if (o.ash > 0) BB.Challenges.brush(game, o, 'gust'); });
  }
  function blow(d, game, list, tiles, def) {
    var C = BB.CFG, n = 0;
    list.slice().forEach(function (e) {
      if (!e || e.dead || e.state === 'DYING' || e.state === 'LEAPING' || e.boss || e.burrowed || (e.braceT != null && game.time < e.braceT)) return;
      e.braceT = game.time + def.gustBrace;
      n++;
      d.totalDamage = (d.totalDamage || 0) + BB.Enemies.damage(e, def.gustDamage * (d.echo || 1), game, { source: 'gust', bypassShield: true });
      if (e.dead || e.state === 'DYING') return;
      e.x = Math.min(C.ENEMY_SPAWN_X, e.x + tiles * C.TILE_W);
      e.target = null; e.biteAnticipate = 0; e.puffW = 0; e.state = 'WALKING';
    });
    return n;
  }

  /* ---- Gloom Citadel sprouts */

  /** Sun Lance: one beam, everybody ahead in the lane. */
  function updateLance(d, def, dt, game) {
    d.lanceT = (d.lanceT == null ? 0.8 : d.lanceT) - dt * (game.weatherStat ? game.weatherStat('fireRate', 1) : 1) * workRate(d, game) * (game.feverFireMult ? game.feverFireMult() : 1);
    var target = game.firstEnemyAhead ? game.firstEnemyAhead(d.row, d.x) : null;
    d.state = target ? 'ATTACKING' : 'IDLE';
    d.pulse = BB.util.clamp(1 - d.lanceT / 1.2, 0, 1); // the bud glows before it fires
    if (d.lanceT > 0) return;
    if (!target) { d.lanceT = 0; return; }
    d.lanceT = def.lanceEvery * boostMult(d, game);
    lance(d, d.row, d.x, def.lanceDamage, game);
  }
  function lance(d, row, x, damage, game) {
    var C = BB.CFG, n = 0;
    game.enemiesInRow(row).slice().forEach(function (e) {
      if (!e || e.dead || e.state === 'DYING' || e.burrowed || e.x < x - 10 || e.x > C.TARGET_MAX_X) return;
      d.totalDamage = (d.totalDamage || 0) + BB.Enemies.damage(e, damage * (d.echo || 1), game, { source: 'lance', bypassShield: true, by: d });
      n++;
    });
    d.shootAnim = SHOOT_ANIM; d.actionState = 'ATTACK';
    if (game.addFx) game.addFx({ type: 'lance', x: x + 26, y: BB.util.rowY(row) - 62, x1: C.LAWN_X + C.COLS * C.TILE_W + 60, life: 0.45 });
    if (game.emit) game.emit('lance', { def: d, row: row, count: n });
  }

  /** Sprouts inside the moonbeam (Moonlight Survival) or on a light well (Crystal Canopy) work faster, sprouts under ash (Ember Hollow) slower. */
  function workRate(d, game) {
    return game && game.hz && game.rules && (game.rules.moon || game.rules.wells || game.rules.ash) && BB.Challenges ? BB.Challenges.workRate(game, d) : 1;
  }

  function updateShooter(d, def, dt, game) {
    var onWater = false;
    if (d.type === 'reedLancer') {
      onWater = !!(game && typeof game.isWater === 'function' && game.isWater(d.row, d.col));
      d.waterBoosted = onWater;
    }
    if (d.superT > 0) { // Super Bloom: a stream of seeds, target or not
      var S = BB.CFG.SUPER, gap = S.RAPID_GAP * (def.rapidMult || 1) / (def.burstCount || 1);
      d.superFireT -= dt;
      while (d.superFireT <= 0) { fire(d, def, game); d.superFireT += gap; }
      d.state = 'ATTACKING'; d.actionState = 'ATTACK'; d.anticT = 0; d.burstLeft = 0;
      return;
    }
    var target = game.firstEnemyAhead ? game.firstEnemyAhead(d.row, d.x) : null;
    if (game.sp && game.sp.worms.length && def.projectile !== 'coal') target = BB.Orbit.aim(game, d); // seeds follow wormholes
    if (!target && game.ex) target = BB.Expeditions.aim(game, d); // a sleeping crystal or a rift

    // Finish an in-progress burst even if the target just died (feels right, wastes at most 1 seed).
    if (d.burstLeft > 0) {
      d.burstT -= dt;
      if (d.burstT <= 0) {
        fire(d, def, game);
        d.burstLeft--;
        d.burstT += def.burstGap || 0.16;
      }
    }

    if (d.fireT > 0) d.fireT -= dt * (game.weatherStat ? game.weatherStat('fireRate', 1) : 1) * workRate(d, game) * (game.feverFireMult ? game.feverFireMult() : 1);
    if (target) {
      d.state = 'ATTACKING';
      d.anticT = (d.fireT > 0 && d.fireT <= ANTIC_WINDOW && d.burstLeft <= 0)
        ? BB.util.clamp(1 - d.fireT / ANTIC_WINDOW, 0, 1) : 0;
      if (d.anticT > 0) d.actionState = 'ANTICIPATE';
      if (d.fireT <= 0 && d.burstLeft <= 0) {
        fire(d, def, game);
        d.anticT = 0;
        d.actionState = 'ATTACK';
        var count = def.burstCount || 1;
        d.burstLeft = count - 1;
        d.burstT = def.burstGap || 0.16;
        var waterMult = onWater ? (def.waterFireMult || 0.8) : 1;
        var synMult = (d.type === 'twinPod' && hasSyn(d, 'twinPrism')) ? 0.85 : 1;
        d.fireT += def.fireInterval * boostMult(d, game) * waterMult * synMult;
        if (d.fireT < 0) d.fireT = 0;
      }
    } else {
      d.state = 'IDLE';
      d.anticT = 0;
      if (d.fireT < 0) d.fireT = 0;
    }
  }

  /** Lumen Bulbs on the 8 neighbouring tiles speed this shooter up (the strongest bulb counts, they do not stack). Beacon Bulbs reach further. */
  function boostMult(d, game) {
    if (!game || !game.defenderAt) return 1;
    var best = 1, R = (statsFor('lumenBulb', game) || {}).boostRadius || 1;
    for (var dr = -R; dr <= R; dr++) {
      for (var dc = -R; dc <= R; dc++) {
        if (!dr && !dc) continue;
        var n = game.defenderAt(d.row + dr, d.col + dc);
        if (!n || n.dead || n.type !== 'lumenBulb') continue;
        var m = statsFor('lumenBulb', game).boostFireMult || 1;
        if (m < best) best = m;
      }
    }
    d.boosted = best < 1;
    return best;
  }

  /** Bramble Mat: every tickInterval, thorns hurt each walking Gloomling standing on the mat (shields do not help). */
  function updateBramble(d, def, dt, game) {
    d.tickT = (d.tickT || 0) - dt;
    if (d.tickT > 0) return;
    d.tickT += (def.tickInterval || 0.5) * (hasSyn(d, 'sunBramble') ? 0.75 : 1);
    var lane = game.enemiesInRow ? game.enemiesInRow(d.row) : [];
    var sup = d.superT > 0;
    var reach = sup ? Infinity : def.reachX || 46, hit = 0;
    for (var i = 0; i < lane.length; i++) {
      var e = lane[i];
      if (!e || e.dead || e.state === 'DYING' || e.state === 'LEAPING' || e.flying) continue;
      if (Math.abs(e.x - d.x) > reach) continue;
      if (e.burrowed) BB.Enemies.surface(e, game); // roots in the way: it has to come up
      var opts = { source: 'bramble', bypassShield: true };
      if (def.snare && !(d.snared || (d.snared = {}))[e.id]) { d.snared[e.id] = true; opts.hold = def.snare; opts.holdKind = 'thorn'; }
      if (def.slows) { opts.slow = true; opts.slowMult = 0.75; opts.slowDuration = 1; opts.slowAttackMult = 0.75; }
      var dealt = BB.Enemies.damage(e, (def.tickDamage || 12) * (sup ? BB.CFG.SUPER.THORN_MULT : 1), game, opts);
      if (dealt > 0) d.totalDamage = (d.totalDamage || 0) + dealt;
      hit++;
    }
    if (hit) { d.shootAnim = SHOOT_ANIM; d.actionState = 'ATTACK'; }
  }

  function updateDewbloom(d, def, dt, game) {
    if (d.phaseInT > 0) d.phaseInT = Math.max(0, d.phaseInT - dt);
    if (d.genBounceT > 0) d.genBounceT = Math.max(0, d.genBounceT - dt);

    if (d.state === 'PHASED_OUT') {
      d.untargetable = true;
      d.actionState = 'PHASED_OUT';
      d.phaseTelegraph = 0;
      d.pulse = Math.max(0, d.pulse - dt * 3);
      d.phaseLeft -= dt;
      if (d.phaseLeft <= 0) {
        d.phaseLeft = 0;
        d.state = 'IDLE';
        d.actionState = 'REVEAL';
        d.untargetable = false;
        d.revealT = REVEAL_TIME;
        d.dropT = DROP_TIME;
        d.phaseInT = 0.35;
        d.phaseT = def.phaseInterval || 11.0;
        if (game && game.addFx) game.addFx({ type: 'dust', x: d.x, y: d.y - 10, life: 0.35 });
        if (game && game.emit) game.emit('defenderPhaseIn', { def: d });
      }
      return;
    }

    d.state = 'IDLE';
    d.untargetable = false;

    // Optional timed phase-out window (3.0-4.0s) with pre-vanish telegraph; only when def.phaseOut is on.
    var telegraphWindow = def.phaseTelegraph || 0.65;
    if (def.phaseOut && d.phaseT > 0) {
      d.phaseT -= dt;
      if (d.phaseT <= telegraphWindow && d.phaseT > 0) {
        d.phaseTelegraph = BB.util.clamp(1 - d.phaseT / telegraphWindow, 0, 1);
      } else if (d.phaseT <= 0) {
        var pMin = def.phaseDurationMin != null ? def.phaseDurationMin : 3.0;
        var pMax = def.phaseDurationMax != null ? def.phaseDurationMax : 4.0;
        var dur = pMin + rand(game) * Math.max(0, pMax - pMin);
        d.state = 'PHASED_OUT';
        d.untargetable = true;
        d.phaseLeft = dur;
        d.phaseDuration = dur;
        d.phaseTelegraph = 0;
        if (game && game.emit) game.emit('defenderPhaseOut', { def: d, duration: dur });
        return;
      } else {
        d.phaseTelegraph = 0;
      }
    }

    d.produceT -= dt * workRate(d, game);
    if (d.produceT <= PULSE_RAMP) {
      d.pulse = BB.util.clamp(1 - d.produceT / PULSE_RAMP, 0, 1);
    } else {
      d.pulse = Math.max(0, d.pulse - dt * 2.5); // fade after producing
    }
    if (d.produceT <= 0) {
      // Marked so the game can credit stats.dewFromDewbloom when it is collected.
      if (game.spawnPickup) game.spawnPickup(d.x + 10, d.y - 60, d.y - 20, echoDew(d, def.produceValue), { source: 'plant', fromDewbloom: true });
      d.totalDew = (d.totalDew || 0) + (def.produceValue || 0);
      if (def.bonusEvery && (d.drops = (d.drops || 0) + 1) % def.bonusEvery === 0 && game.spawnPickup) { // Moonbloom
        game.spawnPickup(d.x - 14, d.y - 66, d.y - 34, def.bonusValue, { source: 'plant', fromDewbloom: true });
        d.totalDew += def.bonusValue;
      }
      if (game.emit) game.emit('dewSpawn', { def: d, x: d.x + 10, y: d.y - 60 });
      d.produceT += def.produceInterval;
      d.pulse = 1;
      d.genBounceT = 0.26;
      d.actionState = 'ATTACK';
    }
  }

  function explode(d, def, game) {
    var C = BB.CFG;
    var rx = def.radiusTilesX * C.TILE_W, ry = def.radiusTilesY * C.TILE_H;
    // Enemy y is its row's ground line, so a rect centred on this ground line covers rows r-1..r+1 exactly.
    var hit = game.enemiesInRect ? game.enemiesInRect(d.x - rx, d.y - ry, d.x + rx, d.y + ry) : [];
    var list = (hit || []).slice(), popped = 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || e.dead || e.state === 'DYING') continue;
      var dealt = BB.Enemies.damage(e, def.damage * (d.echo || 1), game, { source: 'explosion' });
      if (dealt > 0) d.totalDamage = (d.totalDamage || 0) + dealt;
      if (!e.dead && e.state !== 'DYING') e.burnT = C.BURN_DURATION;
      else popped++;
    }
    if (def.blastDew && popped) { // Harvest Gourd
      game.dew += popped * def.blastDew;
      d.totalDew = (d.totalDew || 0) + popped * def.blastDew;
      game.addFx({ type: 'float', x: d.x, y: d.y - 90, life: 1.1, text: '+' + popped * def.blastDew, value: popped * def.blastDew, color: '#ffd85a' });
    }
    if (BB.Challenges && game.hz) BB.Challenges.onBlast(game, d.row, d.col, Math.floor(def.radiusTilesX), Math.floor(def.radiusTilesY));
    if (game.ex) BB.Expeditions.onBlast(game, d.row, d.col, Math.floor(def.radiusTilesX), Math.floor(def.radiusTilesY), def.damage);
    if (game.addShake) game.addShake(def.shakeMag, def.shakeTime);
    if (game.addDecal) game.addDecal({ type: 'scorch', x: d.x, y: d.y, r: 70, t: 0, life: def.decalLife });
    if (game.addFx) game.addFx({ type: 'burst', x: d.x, y: d.y - 30, t: 0, life: 0.7, r: Math.max(rx, ry) });
    if (game.emit) game.emit('explode', { x: d.x, y: d.y, def: d, count: list.length });
    d.fuse = 0;
    d.state = 'DYING';
    d.actionState = 'DIE';
    if (game.removeDefender) game.removeDefender(d);
    d.dead = true;
  }

  /** Super Bloom: supercharges one planted sprout. Returns false for sprouts that cannot use it (an armed Ember Gourd or empty Lily Raft / Planter Pot). */
  function superBloom(d, game) {
    if (!d || d.type === 'lilyRaft' || d.type === 'planterPot') return false;
    if (d.guardian) return BB.Expeditions.superBloom(game);
    var S = BB.CFG.SUPER, def = statsFor(d.type, game), i;
    if (d.frozen && BB.Challenges) BB.Challenges.warm(game, d);
    d.hexT = 0;
    if (def.warmRadius) { // Hearth Lantern: one warm breath over the whole garden
      game.defenders.forEach(function (o) { if (!o.dead && BB.Challenges) BB.Challenges.warm(game, o); });
      d.superT = 1.2;
      game.addFx({ type: 'flash', x: d.x, y: d.y - 54, life: 0.7 });
    } else if (SHOOTERS[d.type]) {
      d.superT = S.RAPID_TIME; d.superFireT = 0;
    } else if (d.type === 'dewbloom') {
      for (i = 0; i < S.DEW_DROPS; i++) {
        var p = game.spawnPickup(d.x, d.y - 60, d.y - 14 - (i % 2) * 26, S.DEW_VALUE, { fromDewbloom: true });
        p.vx = (i - (S.DEW_DROPS - 1) / 2) * 44; // fan out instead of piling up
      }
      d.totalDew = (d.totalDew || 0) + S.DEW_DROPS * S.DEW_VALUE;
      d.superT = 0.8; d.pulse = 1; d.genBounceT = 0.26;
    } else if (d.type === 'stonecap') {
      d.maxHp = d.hp = def.hp * S.SHELL_MULT;
      d.stage = 0; d.shell = true; d.superT = 0.8;
    } else if (d.type === 'lumenBulb') {
      var list = game.enemies.slice();
      for (i = 0; i < list.length; i++) {
        var dealt = BB.Enemies.damage(list[i], S.FLASH_DAMAGE, game, { source: 'super', bypassShield: true, slow: true,
          slowMult: S.FLASH_MULT, slowAttackMult: S.FLASH_MULT, slowDuration: S.FLASH_TIME });
        if (dealt > 0) d.totalDamage = (d.totalDamage || 0) + dealt;
      }
      d.superT = 1.2;
      if (game.addFx) game.addFx({ type: 'flash', x: d.x, y: d.y - 54, life: 0.7 });
    } else if (d.type === 'brambleMat') {
      d.superT = S.THORN_TIME; d.tickT = 0;
    } else if (d.type === 'healingMoss') { // the whole garden is healed to full
      game.defenders.forEach(function (o) {
        if (o.dead || o.untargetable || o.hp >= o.maxHp) return;
        d.totalHealed = (d.totalHealed || 0) + (o.guardian ? o.maxHp * 0.25 : o.maxHp - o.hp);
        o.hp = o.guardian ? Math.min(o.maxHp, o.hp + o.maxHp * 0.25) : o.maxHp;
        if (o.type === 'stonecap') o.stage = 0;
        game.addFx({ type: 'heal', x: o.x, y: o.y - 40, life: 0.9 });
      });
      d.superT = 1.2;
    } else if (d.type === 'solarVine') { // fully grown at once, and a burst of dew
      d.age = Math.max(d.age || 0, def.growAt[1]); d.stage = 2;
      for (i = 0; i < S.DEW_DROPS; i++) game.spawnPickup(d.x, d.y - 60, d.y - 14 - (i % 2) * 26, S.DEW_VALUE, { fromDewbloom: false }).vx = (i - (S.DEW_DROPS - 1) / 2) * 44;
      d.totalDew = (d.totalDew || 0) + S.DEW_DROPS * S.DEW_VALUE;
      d.superT = 0.8; d.pulse = 1; d.genBounceT = 0.26;
    } else if (d.type === 'mirrorFern') { // a volley of light bolts of its own
      for (i = 0; i < 12; i++) (d.copies = d.copies || []).push({ t: i * 0.12, type: 'prism', opts: { damage: 40, from: d.id, sourceDefId: d.id, sourceDef: d } });
      d.superT = 1.5;
    } else if (d.type === 'crystalThorn') { // spikes along the whole lane
      updateThorn(d, def, 0, game, true);
      d.superT = 1;
    } else if (d.type === 'basaltBud') { // a new crust, and a wave of heat around it
      d.maxHp = d.hp = def.hp * S.SHELL_MULT; d.shell = true; d.superT = 0.8;
      var rx = 1.5 * BB.CFG.TILE_W, ry = 1.5 * BB.CFG.TILE_H;
      game.enemiesInRect(d.x - rx, d.y - ry, d.x + rx, d.y + ry).forEach(function (e) {
        d.totalDamage = (d.totalDamage || 0) + BB.Enemies.damage(e, 500, game, { source: 'super', bypassShield: true });
      });
      game.addFx({ type: 'fire', x: d.x, y: d.y - 24, life: 0.7, r: rx });
    } else if (d.type === 'gustDandelion') { // one breath over the whole lawn
      game.enemies.forEach(function (e) { e.braceT = null; });
      blow(d, game, game.enemies, 2.5, def);
      game.defenders.forEach(function (o) { if (o.ash > 0) BB.Challenges.brush(game, o, 'gust'); });
      for (i = 0; i < BB.CFG.ROWS; i++) if (game.laneOpen(i)) game.addFx({ type: 'gust', x: BB.CFG.LAWN_X, y: BB.util.rowY(i) - 50, x1: BB.CFG.LAWN_X + BB.CFG.COLS * BB.CFG.TILE_W, life: 0.9 });
      if (game.emit) game.emit('gust', { def: d, count: game.enemies.length });
      d.superT = 1;
    } else if (d.type === 'sunLance') { // sunrise: a beam down every lane, and the hexes are gone
      for (i = 0; i < BB.CFG.ROWS; i++) if (game.laneOpen(i)) lance(d, i, BB.CFG.LAWN_X, def.lanceDamage * 6, game);
      game.defenders.forEach(function (o) { o.hexT = 0; });
      d.superT = 1.2;
    } else return !!(BB.Orbit && game.sp && BB.Orbit.superBloom(d, def, game));
    return true;
  }

  var Defenders = {
    superBloom: superBloom,

    create: function (type, row, col, game) {
      var def = statsFor(type, game);
      if (!def) throw new Error('Unknown defender type: ' + type);
      var d = {
        id: uid(), kind: 'defender', type: type, row: row, col: col, stats: def,
        x: BB.util.colX(col), y: BB.util.rowY(row),
        hp: def.hp, maxHp: def.hp,
        state: 'IDLE',
        actionState: 'REVEAL',
        animT: rand(game) * 2, flash: 0, shootAnim: 0, pulse: 0,
        revealT: REVEAL_TIME, dropT: DROP_TIME, anticT: 0, hitJitterT: 0, genBounceT: 0,
        fuse: 0, stage: 0, dead: false,
        waterBoosted: !!(type === 'reedLancer' && game && typeof game.isWater === 'function' && game.isWater(row, col)),
        totalDamage: 0, totalDew: 0,
        // internal timers
        fireT: FIRST_SHOT_DELAY, burstLeft: 0, burstT: 0,
        produceT: def.produceFirst || 0,
        phaseT: type === 'dewbloom' && def.phaseOut ? (def.phaseFirst || 7.5) : 0,
        phaseLeft: 0, phaseDuration: 0, phaseTelegraph: 0, phaseInT: 0
      };
      if (type === 'emberGourd') { d.state = 'ARMING'; d.fuse = def.fuse; d.untargetable = true; }
      if (def.ground) { d.untargetable = true; d.tickT = 0.25; } // Bramble Mat: walked over, never bitten
      return d;
    },

    update: function (d, dt, game) {
      if (!d || d.dead) return;
      var def = statsFor(d.type, game);
      d.animT += dt;
      if (d.flash > 0) d.flash = Math.max(0, d.flash - dt);
      if (d.shootAnim > 0) d.shootAnim = Math.max(0, d.shootAnim - dt);
      if (d.revealT > 0) d.revealT = Math.max(0, d.revealT - dt);
      if (d.dropT > 0) d.dropT = Math.max(0, d.dropT - dt);
      if (d.superT > 0) d.superT = Math.max(0, d.superT - dt);
      if (d.hitJitterT > 0) d.hitJitterT = Math.max(0, d.hitJitterT - dt);
      if (d.state === 'DYING') { d.actionState = 'DIE'; return; }

      if (d.revealT > 0) d.actionState = 'REVEAL';
      else if (d.hitJitterT > 0) d.actionState = 'HIT';
      else if (d.shootAnim > 0) d.actionState = 'ATTACK';
      else if (d.state !== 'PHASED_OUT') d.actionState = 'IDLE';

      if (d.guardian) return; // lives in js/expeditions.js
      if (d.frozen) { // iced over (js/challenges.js): stands there and does nothing
        d.state = 'IDLE'; d.pulse = 0;
        if (d.type === 'stonecap') d.stage = stageFor(d, def);
        return;
      }
      if (d.liftBy) { d.state = 'IDLE'; d.pulse = 0; return; } // dangling under a saucer (js/orbit.js)
      if (d.hexT > 0) { d.state = 'IDLE'; d.pulse = 0; return; } // asleep (a Hexer, js/challenges.js)
      if (SHOOTERS[d.type]) updateShooter(d, def, dt, game);
      else if (d.type === 'sunLance') updateLance(d, def, dt, game);
      else if (BB.Orbit && game && game.sp && BB.Orbit.sprout(d, def, dt, game)) return;
      else if (d.type === 'dewbloom') updateDewbloom(d, def, dt, game);
      else if (d.type === 'stonecap') {
        if (!d.dead && d.state !== 'DYING' && d.hp < d.maxHp && hasSyn(d, 'fortressWall')) {
          d.hp = Math.min(d.maxHp, d.hp + 15 * dt);
        }
        d.stage = stageFor(d, def);
      }
      else if (d.type === 'brambleMat') updateBramble(d, def, dt, game);
      else if (d.type === 'healingMoss') updateMoss(d, def, dt, game);
      else if (d.type === 'solarVine') updateVine(d, def, dt, game);
      else if (d.type === 'mirrorFern') updateFern(d, dt, game);
      else if (d.type === 'crystalThorn') updateThorn(d, def, dt, game);
      else if (d.type === 'gustDandelion') updateGust(d, def, dt, game);
      else if (d.type === 'basaltBud') d.state = 'IDLE';
      else if (d.type === 'lilyRaft' || d.type === 'planterPot' || def.warmRadius) d.state = 'IDLE';
      else if (d.type === 'emberGourd') {
        d.state = 'ARMING';
        d.fuse -= dt;
        if (d.fuse <= 0) explode(d, def, game);
      }
    },

    damage: function (d, amount, game) {
      if (!d || d.dead || d.state === 'DYING') return;
      if (d.type === 'emberGourd' || d.state === 'PHASED_OUT' || d.untargetable) return; // untargetable while arming or phased out
      var best = 1;
      d.flash = BB.CFG.HIT_FLASH;
      d.hitJitterT = HIT_JITTER_TIME;
      d.actionState = 'HIT';
      if (game && game.defenderAt) around(d, 1, game, function (o) { // Heart Moss guards its neighbours (the best one counts)
        if (o.type === 'healingMoss' && o.stats.guard) best = Math.min(best, o.stats.guard);
      });
      d.hp -= amount * best;
      if (d.type === 'solarVine') { d.age = Math.max(0, (d.age || 0) - d.stats.biteSetback); d.stage = vineStage(d, d.stats); }
      if (d.type === 'stonecap') {
        d.stage = stageFor(d, statsFor('stonecap', game));
        if (game && game.addFx) game.addFx({ type: 'dust', x: d.x + 14, y: d.y - 36, life: 0.35 });
      }
      if (d.hp <= 0) {
        d.hp = 0;
        d.state = 'DYING';
        d.actionState = 'DIE';
        if (game && game.addFx) game.addFx({ type: 'dust', x: d.x, y: d.y - 24, life: 0.45 });
        if (game && game.removeDefender) game.removeDefender(d);
        d.dead = true;
        if (game && game.stats) game.stats.sproutsLost = (game.stats.sproutsLost || 0) + 1;
        if (game && game.emit) game.emit('defenderDie', { def: d });
        if (d.stats && d.stats.rebirth && !d.echo && BB.Challenges && game && game.hz) BB.Challenges.phoenixFall(game, d);
      }
    }
  };

  BB.Defenders = Defenders;
})();
