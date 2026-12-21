/* Bloom Brigade — BB.Defenders: the garden sprouts. DOM-free. (Lane B) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var SHOOTERS = { pipPod: true, frostThistle: true, twinPod: true };
  var PULSE_RAMP = 1.5;      // Dewbloom glow ramps up over the last 1.5s before producing
  var SHOOT_ANIM = 0.15;     // recoil seconds
  var FIRST_SHOT_DELAY = 0.5; // a freshly planted shooter fires this soon after spotting a target

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }
  function rand(game) { return (game && typeof game.rng === 'function') ? game.rng() : 0.5; }

  function stageFor(d, def) {
    var s = def.damageStages || [0.66, 0.33];
    var ratio = d.maxHp > 0 ? d.hp / d.maxHp : 0;
    if (ratio < s[1]) return 2;
    if (ratio < s[0]) return 1;
    return 0;
  }

  function fire(d, def, game) {
    if (!game.spawnProjectile) return;
    game.spawnProjectile(def.projectile || 'seed', d.row, d.x + 30, d.y - 58,
      { damage: def.damage, slow: def.projectile === 'frost', from: d.id });
    d.shootAnim = SHOOT_ANIM;
    if (game.emit) game.emit('shoot', { type: def.projectile || 'seed', def: d });
  }

  function updateShooter(d, def, dt, game) {
    var target = game.firstEnemyAhead ? game.firstEnemyAhead(d.row, d.x) : null;

    // Finish an in-progress burst even if the target just died (feels right, wastes at most 1 seed).
    if (d.burstLeft > 0) {
      d.burstT -= dt;
      if (d.burstT <= 0) {
        fire(d, def, game);
        d.burstLeft--;
        d.burstT += def.burstGap || 0.16;
      }
    }

    if (d.fireT > 0) d.fireT -= dt;
    if (target) {
      d.state = 'ATTACKING';
      if (d.fireT <= 0 && d.burstLeft <= 0) {
        fire(d, def, game);
        var count = def.burstCount || 1;
        d.burstLeft = count - 1;
        d.burstT = def.burstGap || 0.16;
        d.fireT += def.fireInterval;
        if (d.fireT < 0) d.fireT = 0;
      }
    } else {
      d.state = 'IDLE';
      if (d.fireT < 0) d.fireT = 0;
    }
  }

  function updateDewbloom(d, def, dt, game) {
    if (d.phaseInT > 0) d.phaseInT = Math.max(0, d.phaseInT - dt);

    if (d.state === 'PHASED_OUT') {
      d.untargetable = true;
      d.phaseTelegraph = 0;
      d.pulse = Math.max(0, d.pulse - dt * 3);
      d.phaseLeft -= dt;
      if (d.phaseLeft <= 0) {
        d.phaseLeft = 0;
        d.state = 'IDLE';
        d.untargetable = false;
        d.phaseInT = 0.35;
        d.phaseT = def.phaseInterval || 11.0;
        if (game && game.emit) game.emit('defenderPhaseIn', { def: d });
      }
      return;
    }

    d.state = 'IDLE';
    d.untargetable = false;

    // Timed phase-out window (3.0-4.0s) with pre-vanish telegraph
    var telegraphWindow = def.phaseTelegraph || 0.65;
    if (d.phaseT > 0) {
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

    d.produceT -= dt;
    if (d.produceT <= PULSE_RAMP) {
      d.pulse = BB.util.clamp(1 - d.produceT / PULSE_RAMP, 0, 1);
    } else {
      d.pulse = Math.max(0, d.pulse - dt * 2.5); // fade after producing
    }
    if (d.produceT <= 0) {
      if (game.spawnPickup) game.spawnPickup(d.x + 10, d.y - 60, d.y - 20, def.produceValue);
      if (game.emit) game.emit('dewSpawn', { def: d, x: d.x + 10, y: d.y - 60 });
      d.produceT += def.produceInterval;
      d.pulse = 1;
    }
  }

  function explode(d, def, game) {
    var C = BB.CFG;
    var rx = def.radiusTilesX * C.TILE_W, ry = def.radiusTilesY * C.TILE_H;
    // Enemy y is its row's ground line, so a rect centred on this ground line covers rows r-1..r+1 exactly.
    var hit = game.enemiesInRect ? game.enemiesInRect(d.x - rx, d.y - ry, d.x + rx, d.y + ry) : [];
    var list = (hit || []).slice();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || e.dead || e.state === 'DYING') continue;
      BB.Enemies.damage(e, def.damage, game, { source: 'explosion' });
      if (!e.dead && e.state !== 'DYING') e.burnT = C.BURN_DURATION;
    }
    if (game.addShake) game.addShake(def.shakeMag, def.shakeTime);
    if (game.addDecal) game.addDecal({ type: 'scorch', x: d.x, y: d.y, r: 70, t: 0, life: def.decalLife });
    if (game.addFx) game.addFx({ type: 'burst', x: d.x, y: d.y - 30, t: 0, life: 0.7, r: Math.max(rx, ry) });
    if (game.emit) game.emit('explode', { x: d.x, y: d.y, def: d, count: list.length });
    d.fuse = 0;
    d.state = 'DYING';
    if (game.removeDefender) game.removeDefender(d);
    d.dead = true;
  }

  var Defenders = {
    create: function (type, row, col, game) {
      var C = BB.CFG;
      var def = C.DEFENDERS[type];
      if (!def) throw new Error('Unknown defender type: ' + type);
      var d = {
        id: uid(), kind: 'defender', type: type, row: row, col: col,
        x: BB.util.colX(col), y: BB.util.rowY(row),
        hp: def.hp, maxHp: def.hp,
        state: 'IDLE',
        animT: rand(game) * 2, flash: 0, shootAnim: 0, pulse: 0,
        fuse: 0, stage: 0, dead: false,
        // internal timers
        fireT: FIRST_SHOT_DELAY, burstLeft: 0, burstT: 0,
        produceT: def.produceFirst || 0,
        phaseT: type === 'dewbloom' ? (def.phaseFirst || 7.5) : 0,
        phaseLeft: 0, phaseDuration: 0, phaseTelegraph: 0, phaseInT: 0
      };
      if (type === 'emberGourd') { d.state = 'ARMING'; d.fuse = def.fuse; d.untargetable = true; }
      return d;
    },

    update: function (d, dt, game) {
      if (!d || d.dead) return;
      var def = BB.CFG.DEFENDERS[d.type];
      d.animT += dt;
      if (d.flash > 0) d.flash = Math.max(0, d.flash - dt);
      if (d.shootAnim > 0) d.shootAnim = Math.max(0, d.shootAnim - dt);
      if (d.state === 'DYING') return;

      if (SHOOTERS[d.type]) updateShooter(d, def, dt, game);
      else if (d.type === 'dewbloom') updateDewbloom(d, def, dt, game);
      else if (d.type === 'stonecap') d.stage = stageFor(d, def);
      else if (d.type === 'emberGourd') {
        d.state = 'ARMING';
        d.fuse -= dt;
        if (d.fuse <= 0) explode(d, def, game);
      }
    },

    damage: function (d, amount, game) {
      if (!d || d.dead || d.state === 'DYING') return;
      if (d.type === 'emberGourd' || d.state === 'PHASED_OUT' || d.untargetable) return; // untargetable while arming or phased out
      d.flash = BB.CFG.HIT_FLASH;
      d.hp -= amount;
      if (d.type === 'stonecap') d.stage = stageFor(d, BB.CFG.DEFENDERS.stonecap);
      if (d.hp <= 0) {
        d.hp = 0;
        d.state = 'DYING';
        if (game && game.removeDefender) game.removeDefender(d);
        d.dead = true;
        if (game && game.emit) game.emit('defenderDie', { def: d });
      }
    }
  };

  BB.Defenders = Defenders;
})();
