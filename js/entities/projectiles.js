/* Bloom Brigade — BB.Projectiles: seeds and frost seeds. DOM-free. (Lane B) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var SPLAT_COLORS = { seed: '#8fd14f', frost: '#9fe3ff' };

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }

  var Projectiles = {
    create: function (type, row, x, y, game, opts) {
      var C = BB.CFG;
      opts = opts || {};
      var t = type === 'frost' ? 'frost' : 'seed';
      return {
        id: uid(), kind: 'projectile', type: t, row: row, x: x, y: y,
        vx: C.PROJECTILE_SPEED,
        damage: typeof opts.damage === 'number' ? opts.damage : 20,
        slow: t === 'frost' || !!opts.slow,
        // Frost Thistle's (possibly upgraded) slow, applied on hit; null = global CFG values.
        slowMult: typeof opts.slowMult === 'number' ? opts.slowMult : null,
        slowDuration: typeof opts.slowDuration === 'number' ? opts.slowDuration : null,
        sourceDefId: opts.sourceDefId != null ? opts.sourceDefId : (opts.from != null ? opts.from : null),
        sourceDef: opts.sourceDef || null,
        age: 0,
        dead: false
      };
    },

    update: function (p, dt, game) {
      if (!p || p.dead) return;
      var C = BB.CFG;
      var prevX = p.x;
      p.x += p.vx * dt;
      p.age += dt;

      if (p.x > C.STAGE_W + C.CLEANUP_MARGIN || p.x < -C.CLEANUP_MARGIN) { p.dead = true; return; }

      var list = (game && game.enemiesInRow) ? game.enemiesInRow(p.row) : [];
      if (!list) return;
      var half = C.ENEMY_HALF_W;
      // Swept test (prevX..x) so a fast step can never tunnel through a body. List is sorted by x asc,
      // so the first match is the enemy nearest the projectile's approach side.
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || e.dead || e.state === 'DYING' || e.row !== p.row) continue;
        if (e.x + half < prevX) continue;
        if (e.x - half > p.x) break;
        var dealt = BB.Enemies.damage(e, p.damage, game, {
          source: 'projectile', slow: p.slow,
          slowMult: p.slowMult != null ? p.slowMult : undefined,
          slowDuration: p.slowDuration != null ? p.slowDuration : undefined
        });
        if (dealt > 0) {
          var src = p.sourceDef;
          if (!src && p.sourceDefId != null && game && Array.isArray(game.defenders)) {
            for (var k = 0; k < game.defenders.length; k++) {
              if (game.defenders[k] && game.defenders[k].id === p.sourceDefId) { src = game.defenders[k]; break; }
            }
          }
          if (src) src.totalDamage = (src.totalDamage || 0) + dealt;
        }
        if (game.addFx) {
          game.addFx({ type: 'splat', x: p.x, y: p.y, t: 0, life: 0.3, color: SPLAT_COLORS[p.type], projType: p.type });
        }
        p.dead = true;
        return;
      }
    }
  };

  BB.Projectiles = Projectiles;
})();
