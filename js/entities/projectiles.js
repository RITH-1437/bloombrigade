/* Bloom Brigade — BB.Projectiles: seeds and frost seeds. DOM-free. (Lane B) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var SPLAT_COLORS = { seed: '#8fd14f', frost: '#9fe3ff', prism: '#e2b6ff', shard: '#d9f1ff', coal: '#ff9a3c', flame: '#ffc04a', rust: '#d9843a' };

  function uid() { return (BB.util && BB.util.uid) ? BB.util.uid() : Math.floor(Math.random() * 1e9); }

  /** Prism Lily: where the bolt hits, two weaker ones carry on in the lanes above and below. */
  function fork(p, e, game) {
    var f = p.fork, C = BB.CFG;
    p.fork = null;
    [p.row - 1, p.row + 1].forEach(function (r) {
      if (r < 0 || r >= C.ROWS || !game.spawnProjectile || (game.laneOpen && !game.laneOpen(r))) return;
      game.spawnProjectile('prism', r, p.x, BB.util.rowY(r) - 58, { damage: f.damage, slow: !!f.slow, slowMult: f.slow ? f.slow.mult : undefined,
        slowDuration: f.slow ? f.slow.time : undefined, sourceDef: p.sourceDef, from: p.sourceDefId });
    });
    if (game.emit) game.emit('prismFork', { enemy: e, row: p.row, x: p.x });
  }

  /** Mirror Gloomling: every reflectEvery-th seed bounces off its mirror as a shard that flies back at your sprouts. */
  function reflects(p, e, game) {
    var st = e.armor && e.armor.kind === 'mirror' ? e.stats : null;
    if (!st || !st.reflectEvery || !game.spawnProjectile) return false;
    e.mirrorN = (e.mirrorN || 0) + 1;
    if (e.mirrorN % st.reflectEvery) return false;
    game.spawnProjectile('shard', p.row, e.x - 34, p.y, { damage: st.reflectDamage || 30 });
    if (game.addFx) game.addFx({ type: 'glint', x: e.x - 34, y: p.y, life: 0.35 });
    if (game.emit) game.emit('reflect', { enemy: e, row: p.row });
    return true;
  }

  /** A shard flies left and hits the first sprout in its way. A Mirror Fern throws it back, harder. */
  function flyShard(p, game) {
    var C = BB.CFG, col = Math.floor((p.x - C.LAWN_X) / C.TILE_W);
    if (p.x < C.LAWN_X) { p.dead = true; return; }
    var d = game.defenderAt ? game.defenderAt(p.row, col) : null;
    if (!d || d.dead || d.untargetable || d.state === 'DYING' || p.x > d.x + C.DEFENDER_HALF_W) return;
    p.dead = true;
    var bounce = d.stats && d.stats.bounceMult;
    if (game.addFx) game.addFx({ type: bounce ? 'glint' : 'splat', x: p.x, y: p.y, t: 0, life: 0.35, color: SPLAT_COLORS.shard, projType: 'shard' });
    if (bounce) {
      game.spawnProjectile('prism', p.row, d.x + 30, p.y, { damage: Math.round(p.damage * bounce), sourceDef: d, from: d.id });
      if (game.emit) game.emit('bounce', { def: d, row: p.row });
    } else BB.Defenders.damage(d, p.damage, game);
  }

  /** Kettle Poppy: a coal comes down on one spot and splashes everything around it, whatever it hides behind. */
  function landCoal(p, game) {
    var C = BB.CFG, S = p.splash || { damage: 0, radius: 0 }, x = p.landX, y = BB.util.rowY(p.row);
    var rx = (S.radius + 0.1) * C.TILE_W, ry = (S.radius + 0.1) * C.TILE_H, first = null, total = 0;
    p.dead = true;
    var list = game.enemiesInRect(x - rx, y - ry, x + rx, y + ry).filter(function (e) { return !e.burrowed && e.state !== 'LEAPING'; });
    list.forEach(function (e) { if (e.row === p.row && Math.abs(e.x - x) <= 60 && (!first || Math.abs(e.x - x) < Math.abs(first.x - x))) first = e; });
    list.forEach(function (e) { total += BB.Enemies.damage(e, Math.round((e === first ? p.damage : S.damage) * (p.frostShatter && e.slowT > 0 ? 1.2 : 1)), game, { source: 'coal', bypassShield: true, by: p.sourceDef }); });
    if (p.sourceDef) p.sourceDef.totalDamage = (p.sourceDef.totalDamage || 0) + total;
    if (game.addFx) game.addFx({ type: 'fire', x: x, y: y - 18, life: 0.45, r: 46 });
    if (game.emit) game.emit('coalLand', { row: p.row, x: x, count: list.length });
  }

  var Projectiles = {
    create: function (type, row, x, y, game, opts) {
      var C = BB.CFG;
      opts = opts || {};
      var t = SPLAT_COLORS[type] ? type : 'seed';
      // A coal is thrown at where its target will be. Without one (a crystal or a rift, js/expeditions.js) it flies straight like a seed.
      var goal = t === 'coal' && game && game.firstEnemyAhead ? game.firstEnemyAhead(row, x) : null, vx = C.PROJECTILE_SPEED * 0.8;
      if (goal && game.targetMode && game.targetMode !== 'front' && game.priorityTarget) goal = game.priorityTarget(row, x) || goal; // targeting modes
      if (goal) goal = Math.max(x + 30, goal.x - (goal.state === 'WALKING' ? (goal.speed || 0) * 0.8 * Math.max(0, goal.x - x) / vx : 0));
      return {
        id: uid(), kind: 'projectile', type: t, row: row, x: x, y: y,
        vx: t === 'shard' ? -C.PROJECTILE_SPEED * 0.7 : t === 'coal' ? vx : C.PROJECTILE_SPEED,
        splash: opts.splash || null, fromX: x, landX: goal, // Kettle Poppy
        damage: typeof opts.damage === 'number' ? opts.damage : 20,
        slow: t === 'frost' || !!opts.slow,
        fork: opts.fork || null, // Prism Lily: {damage, slow} of the two bolts it splits into
        // Frost Thistle's (possibly upgraded) slow, applied on hit; null = global CFG values.
        slowMult: typeof opts.slowMult === 'number' ? opts.slowMult : null,
        slowDuration: typeof opts.slowDuration === 'number' ? opts.slowDuration : null,
        sourceDefId: opts.sourceDefId != null ? opts.sourceDefId : (opts.from != null ? opts.from : null),
        sourceDef: opts.sourceDef || null,
        // Evolved forms: poison {dps, time}, hold (seconds frozen solid), pierce (Gloomlings it may still fly through)
        poison: opts.poison || null, hold: opts.hold || 0, pierce: opts.pierce || 0, hits: null,
        armorMult: opts.armorMult || 0, // Rust Nettle
        frostShatter: !!opts.frostShatter,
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
      if (p.type === 'shard') { flyShard(p, game); return; }
      if (p.landX != null) { if (p.x >= p.landX) landCoal(p, game); return; }

      if (game && game.sp && (game.sp.worms.length || game.sp.holes.length) && BB.Orbit.seedMoves(game, p, prevX)) return; // js/orbit.js
      var list = (game && game.enemiesInRow) ? game.enemiesInRow(p.row) : [];
      if (!list) return;
      var focus = (game && game.targetMode && game.targetMode !== 'front' && p.type !== 'shard' && typeof game.priorityTarget === 'function')
        ? game.priorityTarget(p.row, p.x - 10)
        : null;
      var half = C.ENEMY_HALF_W;
      // Swept test (prevX..x) so a fast step can never tunnel through a body. List is sorted by x asc,
      // so the first match is the enemy nearest the projectile's approach side.
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || e.dead || e.state === 'DYING' || e.row !== p.row || e.burrowed) continue;
        if (e.x + half < prevX) continue;
        if (p.hits && p.hits[e.id]) continue;
        if (e.x - half > p.x) break;
        if (focus && focus !== e && focus.x > e.x) continue;
        if (reflects(p, e, game)) { p.dead = true; return; }
        var hitDmg = (p.frostShatter && e.slowT > 0) ? Math.round(p.damage * 1.2) : p.damage;
        var dealt = BB.Enemies.damage(e, hitDmg, game, {
          source: 'projectile', slow: p.slow,
          slowMult: p.slowMult != null ? p.slowMult : undefined,
          slowDuration: p.slowDuration != null ? p.slowDuration : undefined,
          poison: p.poison, hold: p.hold, armorMult: p.armorMult || undefined, by: p.sourceDef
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
        if (p.fork) fork(p, e, game);
        if (p.pierce > 0) { // Gale Pod: on to the next one, weaker
          p.pierce--;
          (p.hits || (p.hits = {}))[e.id] = true;
          p.damage = Math.round(p.damage * C.HAZARDS.PIERCE_FALLOFF);
          continue;
        }
        p.dead = true;
        return;
      }
      if (game && game.ex) BB.Expeditions.onSeed(game, p, prevX); // crystals and rifts
    }
  };

  BB.Projectiles = Projectiles;
})();
