/* Bloom Brigade — BB.Enemies: the Gloomlings. DOM-free. (Lane B) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var DYING_TIME = 0.6;

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }
  function rand(game) { return (game && typeof game.rng === 'function') ? game.rng() : 0.5; }

  function biteable(d, e) {
    return d && !d.dead && d.state !== 'DYING' && d.state !== 'PHASED_OUT' && !d.untargetable &&
      d.type !== 'emberGourd' && d.row === e.row &&
      Math.abs(d.x - e.x) < BB.CFG.DEFENDER_HALF_W + 8;
  }

  function findTarget(e, game) {
    if (biteable(e.target, e)) return e.target;
    var C = BB.CFG;
    if (!game.defenderAt) return null;
    var col = Math.floor((e.x - C.LAWN_X) / C.TILE_W);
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

  var Enemies = {
    create: function (type, row, game) {
      var C = BB.CFG;
      var def = C.ENEMIES[type];
      if (!def) throw new Error('Unknown enemy type: ' + type);
      return {
        id: uid(), kind: 'enemy', type: type, row: row,
        x: C.ENEMY_SPAWN_X, y: BB.util.rowY(row),
        hp: def.hp, maxHp: def.hp,
        armor: def.armor ? { kind: def.armor.kind, hp: def.armor.hp, maxHp: def.armor.hp, metallic: !!def.armor.metallic } : null,
        speed: def.speed,
        state: 'WALKING',
        slowT: 0, burnT: 0, flash: 0, animT: rand(game) * 2, dyingT: 0,
        leapT: 0, leapFromX: 0, leapToX: 0, hasLeapt: false,
        target: null, biteT: 0, dead: false
      };
    },

    update: function (e, dt, game) {
      if (!e || e.dead) return;
      var C = BB.CFG;
      var def = C.ENEMIES[e.type];
      e.animT += dt;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
      if (e.burnT > 0) e.burnT = Math.max(0, e.burnT - dt);
      e.y = BB.util.rowY(e.row);

      if (e.state === 'DYING') {
        e.dyingT += dt;
        if (e.dyingT >= DYING_TIME) e.dead = true;
        return;
      }

      var slowed = e.slowT > 0;

      if (e.state === 'LEAPING') {
        e.leapT = Math.min(1, e.leapT + dt / (def.leapDuration || 0.75));
        e.x = BB.util.lerp(e.leapFromX, e.leapToX, BB.util.easeOutCubic(e.leapT));
        if (e.leapT >= 1) {
          e.x = e.leapToX;
          e.leapT = 0;
          e.hasLeapt = true;
          if (def.speedAfterLeap) e.speed = def.speedAfterLeap;
          e.state = 'WALKING';
        }
        return;
      }

      var target = findTarget(e, game);
      if (target) {
        if (def.leapDuration && !e.hasLeapt) {
          e.state = 'LEAPING';
          e.leapT = 0;
          e.leapFromX = e.x;
          e.leapToX = target.x - C.TILE_W * 0.75;
          e.target = null;
          if (game.emit) game.emit('leap', { enemy: e, over: target });
          return;
        }
        if (e.target !== target || e.state !== 'ATTACKING') e.biteT = def.biteInterval;
        e.target = target;
        e.state = 'ATTACKING';
        // Slowed bites tick at SLOW_ATTACK_MULT speed: effective interval = biteInterval / SLOW_ATTACK_MULT.
        e.biteT -= dt * (slowed ? C.SLOW_ATTACK_MULT : 1);
        if (e.biteT <= 0) {
          e.biteT += def.biteInterval;
          BB.Defenders.damage(target, def.biteDamage, game);
          if (game.emit) game.emit('bite', { enemy: e, def: target });
          if (target.dead || target.state === 'DYING') e.target = null;
        }
        return;
      }

      e.target = null;
      e.state = 'WALKING';
      e.x -= e.speed * (slowed ? C.SLOW_MOVE_MULT : 1) * dt;
    },

    /** Returns the damage actually dealt (armor + body). */
    damage: function (e, amount, game, opts) {
      if (!e || e.dead || e.state === 'DYING' || !(amount > 0)) return 0;
      var C = BB.CFG;
      opts = opts || {};
      var metallic = !!(e.armor && (e.armor.kind === 'pot' || e.armor.metallic));
      e.flash = C.HIT_FLASH;
      var rest = amount;
      if (e.armor) {
        var absorbed = Math.min(e.armor.hp, rest);
        e.armor.hp -= absorbed;
        rest -= absorbed;
        if (e.armor.hp <= 0) {
          var kind = e.armor.kind;
          e.armor = null;
          if (game.emit) game.emit('armorPop', { enemy: e, kind: kind });
          if (game.addFx) game.addFx({ type: 'armorPop', kind: kind, x: e.x, y: e.y - 100, t: 0, life: 0.9, vx: 60, vy: -260 });
        }
      }
      e.hp -= rest;
      if (opts.slow) {
        e.slowT = C.SLOW_DURATION;
        if (game.addFx) game.addFx({ type: 'frost', x: e.x, y: e.y - 50, t: 0, life: 0.5 });
      }
      if (game.emit) game.emit('hit', { enemy: e, metallic: metallic, source: opts.source || 'projectile' });
      if (e.hp <= 0) {
        e.hp = 0;
        Enemies.kill(e, game, opts.source || 'projectile');
      }
      return amount;
    },

    kill: function (e, game, source) {
      if (!e || e.dead || e.state === 'DYING') return;
      e.hp = 0;
      e.state = 'DYING';
      e.dyingT = 0;
      e.target = null;
      e.leapT = 0;
      if (game && game.stats) game.stats.kills = (game.stats.kills || 0) + 1;
      if (game && game.emit) game.emit('enemyDie', { enemy: e, source: source || 'unknown' });
    }
  };

  BB.Enemies = Enemies;
})();
