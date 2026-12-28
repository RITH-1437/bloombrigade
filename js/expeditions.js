/* Bloom Brigade — BB.Expeditions: stages won by reaching a goal instead of outlasting a list of waves. DOM-free.
 *
 * rules.objective = {kind, ...} (data: PROG.SPECIALS, category 'expedition'); live state in game.ex, rebuilt by reset().
 *   crystal   light every sleeping crystal with seeds, then keep them lit
 *   guardian  protect a flower that grows with every pop until it is in full bloom
 *   rift      close the rifts that let Gloomlings out on the lawn; the last one is guarded by a boss
 *   harvest   pick crops before Gloomlings eat them, and fill the cart before sunset
 *   time      three time loops: every rewind clears the lawn, and what you planted comes back as an echo
 * A lane breached twice loses in every one of them (game.js). result() adds the goal's own win and loss.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  function key(row, col) { return row + ',' + col; }
  function colOf(x) { return Math.floor((x - BB.CFG.LAWN_X) / BB.CFG.TILE_W); }
  function alive(e) { return e && !e.dead && e.state !== 'DYING'; }
  function grounded(e) { return alive(e) && !e.flying && e.state !== 'LEAPING'; }
  function clock(s) { s = Math.ceil(Math.max(0, s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }
  function pick(ex, list) { return list[Math.floor(ex.rng() * list.length)]; }
  function kindOf(game) { return K[game && game.ex && game.ex.kind] || null; }
  function tile(row, col) { return { row: row, col: col, x: BB.util.colX(col), y: BB.util.rowY(row) }; }

  /** Extra Gloomlings outside the wave list: queued behind each other, on seeded lanes. */
  function swarm(game, types, gap, hp) {
    var ex = game.ex, open = game._openRows;
    types.forEach(function (t, i) {
      game._wd.queue.push({ type: t, row: open[(ex.lane + i * 2) % open.length], at: i * gap, mult: { hp: hp, armor: hp } });
    });
    ex.lane += types.length;
  }

  var K = {};

  /* ------------------------------------------------------------------ Crystal Garden */

  K.crystal = {
    reset: function (game, ex, o) {
      ex.crystals = o.tiles.map(function (t) { var c = tile(t[0], t[1]); c.charge = 0; c.lit = false; c.hitT = 0; return c; });
      ex.awake = false; ex.held = 0; ex.second = false;
    },
    taken: function (ex, row, col) { return ex.crystals.some(function (c) { return c.row === row && c.col === col; }); },
    /** Shooters also work on a crystal in their lane that is not full yet. */
    aim: function (ex, d) { return ex.crystals.some(function (c) { return c.row === d.row && c.x > d.x && c.charge < 1; }); },
    seed: function (game, ex, o, p, prevX) {
      ex.crystals.forEach(function (c) {
        if (c.row !== p.row || c.x < prevX || c.x >= p.x) return;
        if (c.charge < 1) {
          c.charge = Math.min(1, c.charge + p.damage / o.power);
          c.hitT = 0.25;
          if (c.charge >= 1 && !c.lit) { c.lit = true; game.emit('crystalLit', { crystal: c, row: c.row, col: c.col }); }
        }
        if (!c.lit || p.refracted) return;
        p.refracted = true;
        [c.row - 1, c.row + 1].forEach(function (r) { // a lit crystal splits the light into the lanes beside it
          if (r < 0 || r >= BB.CFG.ROWS || !game.laneOpen(r)) return;
          game.spawnProjectile('prism', r, p.x, BB.util.rowY(r) - 58, { damage: Math.max(1, Math.round(p.damage * o.refract)), sourceDef: p.sourceDef, from: p.sourceDefId }).refracted = true;
        });
      });
    },
    update: function (game, ex, o, dt) {
      var lit = 0;
      ex.crystals.forEach(function (c) {
        if (c.hitT > 0) c.hitT -= dt;
        c.drained = false;
        game.enemies.forEach(function (e) {
          if (!grounded(e) || e.burrowed || e.row !== c.row || colOf(e.x) !== c.col) return;
          c.drained = c.charge > 0;
          c.charge = Math.max(0, c.charge - o.drain * (e.type === 'crystalling' ? 2 : 1) * dt);
        });
        if (c.lit && c.charge < o.dimAt) { c.lit = false; game.emit('crystalDim', { crystal: c, row: c.row, col: c.col }); }
        if (c.lit) lit++;
      });
      ex.lit = lit;
      if (lit === ex.crystals.length) {
        if (!ex.awake) { ex.awake = true; swarm(game, o.swarm, 1.3, o.swarmHp || 1); game.emit('crystalAwake', {}); }
        ex.held += dt;
        if (!ex.second && ex.held > o.hold * 0.45) { ex.second = true; swarm(game, o.swarm, 1.1, o.swarmHp || 1); }
      }
    },
    result: function (game, ex, o) {
      if (ex.held >= o.hold) return 'won';
      return ex.t >= o.limit ? 'nightfall' : null;
    },
    status: function (game, ex, o) {
      var n = ex.crystals.length, left = o.limit - ex.t;
      if (ex.awake) return { label: ex.lit === n ? 'Keep them lit' : 'Relight the crystals', value: Math.ceil(o.hold - ex.held) + 's', frac: ex.held / o.hold, alert: ex.lit < n };
      return { label: 'Crystals ' + ex.lit + '/' + n, value: clock(left), alert: left < 45,
        frac: ex.crystals.reduce(function (s, c) { return s + c.charge; }, 0) / n };
    }
  };

  /* ------------------------------------------------------------------ Guardian Bloom */

  K.guardian = {
    reset: function (game, ex, o) {
      var t = tile(o.tile[0], o.tile[1]);
      ex.grown = 0; ex.bursts = 0; ex.burstT = 0; ex.warned = false;
      ex.guardian = {
        id: BB.util.uid(), kind: 'defender', type: 'guardianBloom', guardian: true, row: t.row, col: t.col, x: t.x, y: t.y,
        stats: { name: 'Guardian Bloom', hp: o.hp, cost: 0 }, hp: o.hp, maxHp: o.hp, state: 'IDLE', actionState: 'IDLE', animT: 0,
        flash: 0, shootAnim: 0, pulse: 0, revealT: 0, dropT: 0, hitJitterT: 0, genBounceT: 0, anticT: 0, fuse: 0, stage: 0, dead: false,
        totalDamage: 0, totalDew: 0
      };
      game.grid[t.row][t.col] = ex.guardian;
      game.defenders.push(ex.guardian);
    },
    /** units of growth; at each quarter it opens with a burst of petals that hurts Gloomlings around it and heals it. */
    grow: function (game, ex, o, units) {
      ex.grown = Math.min(o.need, ex.grown + units);
      while (ex.bursts < 3 && ex.grown >= o.need * 0.25 * (ex.bursts + 1)) {
        ex.bursts++;
        ex.burstT = 1;
        var g = ex.guardian, B = o.burst, rx = B.radius * BB.CFG.TILE_W, ry = B.radius * BB.CFG.TILE_H;
        g.hp = Math.min(g.maxHp, g.hp + g.maxHp * B.heal);
        game.enemiesInRect(g.x - rx, g.y - ry, g.x + rx, g.y + ry).forEach(function (e) {
          g.totalDamage += BB.Enemies.damage(e, B.damage, game, { source: 'petals', bypassShield: true });
        });
        game.addFx({ type: 'heal', x: g.x, y: g.y - 60, life: 1 });
        game.emit('guardianBurst', { def: g, stage: ex.bursts });
      }
    },
    pop: function (game, ex, o, e) { if (!ex.guardian.dead) this.grow(game, ex, o, e.boss ? o.bossUnits : 1); },
    superBloom: function (game, ex, o) { this.grow(game, ex, o, o.superUnits); return true; },
    update: function (game, ex, o, dt) {
      var g = ex.guardian, C = BB.CFG;
      if (ex.burstT > 0) ex.burstT = Math.max(0, ex.burstT - dt);
      if (!ex.warned && g.hp < g.maxHp * 0.35) { ex.warned = true; game.emit('guardianHurt', { def: g }); }
      if (g.hp > g.maxHp * 0.6) ex.warned = false;
      // The scent draws Gloomlings from the lanes beside it.
      game.enemies.forEach(function (e) {
        if (!grounded(e) || e.burrowed || e.boss || e.lured || e.target || Math.abs(e.row - g.row) !== 1) return;
        if (e.x > g.x + o.lure * C.TILE_W || e.x < g.x + 30) return;
        e.lured = true; // each one is asked once
        if (ex.rng() >= o.lureShare) return;
        e.shiftFrom = e.row; e.shiftT = 1; e.row = g.row; e.state = 'WALKING';
        game.emit('laneShift', { enemy: e, from: e.shiftFrom, to: e.row, lured: true });
      });
    },
    result: function (game, ex, o) {
      if (ex.guardian.dead) return 'guardian';
      return ex.grown >= o.need ? 'won' : null;
    },
    status: function (game, ex, o) {
      var g = ex.guardian;
      return { label: 'Growth', value: Math.floor(100 * ex.grown / o.need) + '%', frac: ex.grown / o.need, alert: g.hp < g.maxHp * 0.35 };
    }
  };

  /* ------------------------------------------------------------------ Rift Dimension */

  K.rift = {
    reset: function (game, ex, o) { ex.rifts = []; ex.closed = 0; ex.opened = 0; ex.nextT = o.first; ex.strain = 0; ex.strained = false; },
    taken: function (ex, row, col) { return ex.rifts.some(function (r) { return r.row === row && r.col === col; }); },
    aim: function (ex, d) { return ex.rifts.some(function (r) { return r.row === d.row && r.x > d.x; }); },
    open: function (game, ex, o, great) {
      var spots = [], any = [], self = this;
      game._openRows.forEach(function (row) {
        for (var c = o.cols[0]; c <= o.cols[1]; c++) {
          if (self.taken(ex, row, c) || game.isBlocked(row, c)) continue;
          any.push([row, c]);
          if (!game.defenderAt(row, c)) spots.push([row, c]);
        }
      });
      var fresh = spots.filter(function (s) { return !ex.rifts.some(function (r) { return r.row === s[0]; }); });
      var at = pick(ex, fresh.length ? fresh : spots.length ? spots : any), d = game.defenderAt(at[0], at[1]);
      if (d) { game.removeDefender(d); game.stats.sproutsLost++; game.emit('defenderDie', { def: d }); } // no free tile left: it opens under a sprout
      var r = tile(at[0], at[1]);
      r.great = !!great; r.maxHp = r.hp = o.hp * (great ? o.great : 1); r.age = 0; r.hitT = 0; r.spawnT = o.warm;
      ex.rifts.push(r); ex.opened++;
      game.emit(great ? 'riftGreat' : 'riftOpen', { rift: r, row: r.row, col: r.col });
      if (great) {
        var e = game.spawnEnemy(o.boss.type, r.row, { x: r.x + 20, mult: { hp: o.boss.hp, armor: o.boss.hp } });
        e.warped = true; e.bossNo = e.bossTotal = 1; e.finalBoss = true;
        game.emit('bossSpawn', { enemy: e, number: 1, total: 1, final: true });
      }
    },
    hurt: function (game, ex, r, amount) {
      if (r.closed) return;
      r.hp -= amount; r.hitT = 0.15;
      if (r.hp > 0) return;
      r.closed = true; ex.closed++;
      ex.rifts.splice(ex.rifts.indexOf(r), 1);
      game.addFx({ type: 'burst', x: r.x, y: r.y - 40, life: 0.7, r: 110 });
      game.spawnPickup(r.x, r.y - 50, r.y - 20, game.rules.objective.dew, { fromDewbloom: false });
      game.emit('riftClose', { rift: r, row: r.row, col: r.col, closed: ex.closed });
    },
    seed: function (game, ex, o, p, prevX) {
      for (var i = 0; i < ex.rifts.length; i++) {
        var r = ex.rifts[i];
        if (r.row !== p.row || p.x < r.x - 20 || prevX > r.x + 20) continue;
        game.addFx({ type: 'splat', x: r.x - 20, y: p.y, t: 0, life: 0.3, color: '#c9a2ff', projType: p.type });
        p.dead = true;
        this.hurt(game, ex, r, p.damage);
        return;
      }
    },
    blast: function (game, ex, o, row, col, rx, ry, damage) {
      var self = this;
      ex.rifts.slice().forEach(function (r) { if (Math.abs(r.row - row) <= ry && Math.abs(r.col - col) <= rx) self.hurt(game, ex, r, Math.min(damage, o.hp)); });
    },
    update: function (game, ex, o, dt) {
      var left = o.need - ex.closed, i;
      if (left > 0) {
        ex.nextT -= dt;
        if (ex.opened && !ex.rifts.length) ex.nextT = Math.min(ex.nextT, o.calm); // nothing open: the next one does not keep you waiting
        if (ex.nextT <= 0) {
          ex.nextT += o.every;
          if (left === 1) { if (!ex.rifts.length) this.open(game, ex, o, true); }
          else if (ex.rifts.length < left - 1 && ex.rifts.length < o.max) this.open(game, ex, o, false);
        }
      }
      for (i = 0; i < ex.rifts.length; i++) {
        var r = ex.rifts[i];
        r.age += dt;
        if (r.hitT > 0) r.hitT -= dt;
        r.spawnT -= dt;
        if (r.spawnT > 0) continue;
        r.spawnT += o.spawnEvery;
        var hp = 1 + o.harder * ex.closed, e = game.spawnEnemy(pick(ex, o.foes.slice(0, 1 + ex.closed)), r.row, { x: r.x, mult: { hp: hp, armor: hp } });
        e.warped = true;
        game.emit('riftSpawn', { rift: r, enemy: e });
      }
      if (ex.rifts.length > 1) game.enemies.forEach(function (e) { // stepping into one rift means coming out of another
        if (!grounded(e) || e.burrowed || e.boss || e.warped || e.target) return;
        var from = ex.rifts.filter(function (r) { return r.row === e.row && Math.abs(r.x - e.x) < 14; })[0];
        if (!from) return;
        var to = pick(ex, ex.rifts.filter(function (r) { return r !== from; }));
        e.warped = true; e.row = to.row; e.x = to.x - 16; e.y = to.y; e.state = 'WALKING'; e.revealT = 0.4;
        game.emit('warp', { enemy: e, from: from, to: to });
      });
      if (ex.rifts.length >= o.max) {
        if (!ex.strained) { ex.strained = true; game.emit('riftStrain', {}); }
        ex.strain += dt;
      } else { ex.strained = false; ex.strain = Math.max(0, ex.strain - dt); }
    },
    result: function (game, ex, o) {
      if (ex.closed >= o.need) return 'won';
      return ex.strain >= o.strain ? 'rifts' : null;
    },
    status: function (game, ex, o) {
      if (ex.strained) return { label: 'Too many rifts!', value: Math.ceil(o.strain - ex.strain) + 's', frac: ex.strain / o.strain, alert: true };
      return { label: 'Rifts closed', value: ex.closed + ' / ' + o.need, frac: ex.closed / o.need, alert: ex.rifts.length >= o.max - 1 };
    }
  };

  /* ------------------------------------------------------------------ Harvest Defense */

  // A bed: stage 0 sown, 1 leafy, 2 ripe (1 crop), 3 golden (worth o.golden crops). Golden is a bet: it stays on the lawn longer.
  K.harvest = {
    reset: function (game, ex, o) {
      ex.picked = 0; ex.eaten = 0;
      ex.beds = o.beds.map(function (t, i) { var b = tile(t[0], t[1]); b.stage = 0; b.t = -i * o.offset; b.eatT = 0; b.eater = null; b.popT = 0; return b; });
    },
    taken: function (ex, row, col) { return ex.beds.some(function (b) { return b.row === row && b.col === col; }); },
    take: function (game, ex, o, b) {
      var n = b.stage === 3 ? o.golden : 1;
      ex.picked += n;
      game.dew += n * o.dew;
      game.addFx({ type: 'float', x: b.x, y: b.y - 60, life: 1, text: '+' + n + (n > 1 ? ' crops' : ' crop'), color: n > 1 ? '#ffd85a' : '#d6ff9a' });
      game.emit('cropPick', { bed: b, count: n, picked: ex.picked, quota: o.quota, row: b.row, col: b.col });
      b.stage = 0; b.t = 0; b.eatT = 0; b.eater = null; b.popT = 0.3;
    },
    collect: function (game, ex, o, x, y) {
      for (var i = 0; i < ex.beds.length; i++) {
        var b = ex.beds[i];
        if (b.stage < 2 || Math.abs(x - b.x) > BB.CFG.TILE_W * 0.5 || y > b.y + 24 || y < b.y - BB.CFG.TILE_H + 24) continue;
        this.take(game, ex, o, b);
        return true;
      }
      return false;
    },
    /** Auto-collect: golden crops, and ripe ones a Gloomling is about to reach. */
    auto: function (game, ex, o) {
      var self = this;
      ex.beds.forEach(function (b) {
        if (b.stage === 3 || (b.stage === 2 && (b.eater || game.enemies.some(function (e) { return alive(e) && e.row === b.row && e.x > b.x - 50 && e.x < b.x + 130; })))) self.take(game, ex, o, b);
      });
    },
    /** A Gloomling stops on a bed until the crop is gone. */
    halts: function (ex, e) { return !e.boss && !e.burrowed && ex.beds.some(function (b) { return b.eater === e; }); },
    update: function (game, ex, o, dt) {
      ex.beds.forEach(function (b) {
        if (b.popT > 0) b.popT -= dt;
        if (b.stage < 3) {
          b.t += dt;
          if (b.t >= o.grow[b.stage]) {
            b.t = 0; b.stage++;
            if (b.stage >= 2) game.emit('cropRipe', { bed: b, golden: b.stage === 3, row: b.row, col: b.col });
          }
        }
        if (b.eater && (!alive(b.eater) || b.eater.row !== b.row || colOf(b.eater.x) !== b.col)) { b.eater = null; b.eatT = 0; }
        if (!b.eater && b.stage > 0) {
          b.eater = game.enemies.filter(function (e) { return grounded(e) && e.row === b.row && Math.abs(e.x - b.x) < 34 && !e.target; })[0] || null;
          b.eatT = 0;
        }
        if (!b.eater) return;
        b.eatT += dt * (b.eater.boss ? 4 : 1);
        if (b.eatT < o.eatTime) return;
        ex.eaten++;
        game.emit('cropEaten', { bed: b, enemy: b.eater, ripe: b.stage >= 2, row: b.row, col: b.col });
        b.stage = 0; b.t = 0; b.eatT = 0; b.eater = null;
      });
    },
    result: function (game, ex, o) {
      if (ex.picked >= o.quota) return 'won';
      return ex.t >= o.limit ? 'sunset' : null;
    },
    status: function (game, ex, o) {
      var left = o.limit - ex.t;
      return { label: 'Crops ' + ex.picked + '/' + o.quota, value: clock(left), frac: Math.min(1, ex.picked / o.quota), alert: left < 30 };
    }
  };

  /* ------------------------------------------------------------------ Time Garden */

  var SHOOTS = { pipPod: 1, twinPod: 1, frostThistle: 1, reedLancer: 1, prismLily: 1, crystalThorn: 1, emberGourd: 1, kettlePoppy: 1, phoenixBloom: 1, gustDandelion: 1, sunLance: 1, rustNettle: 1, satelliteDaisy: 1, novaBud: 1 };
  var DEWY = { dewbloom: 1, solarVine: 1 };

  K.time = {
    /** o.loops = [{waves: [indexes into the stage's waves], length: seconds, foe: hp multiplier, dew}]; the last loop has no length. */
    reset: function (game, ex, o) {
      ex.loop = 0; ex.loopT = 0; ex.log = []; ex.echoes = []; ex.pending = []; ex.rewindT = 0; ex.warned = false;
      ex.waves = [];
      o.loops.forEach(function (L, k) {
        L.waves.forEach(function (w, j) {
          var c = {}, src = game.rules.waves[w];
          for (var f in src) c[f] = src[f];
          c.loop = k; c.delay = j ? o.gap : o.first; c.minGap = 0; c.hpTrigger = 0;
          c.mult = { hp: L.foe, armor: L.foe };
          c.final = k === o.loops.length - 1 && j === L.waves.length - 1;
          ex.waves.push(c);
        });
      });
    },
    waveAt: function (ex, i) { return ex.waves[i] || null; },
    waveDue: function (ex, w, due) { return due && w.loop === ex.loop; },
    planted: function (game, ex, d) { ex.log.push({ type: d.type, row: d.row, col: d.col, at: ex.loopT, until: Infinity, d: d }); },
    rewind: function (game, ex, o) {
      ex.log.forEach(function (r) { r.d = null; });
      ex.loop++; ex.loopT = 0; ex.warned = false; ex.rewindT = 1.6;
      ex.pending = ex.log.map(function (r) { return r; });
      ex.echoes = [];
      game.defenders.forEach(function (d) { game.removeDefender(d); });
      game.enemies.forEach(function (e) { e.dead = true; });
      game.projectiles.forEach(function (p) { p.dead = true; });
      game.pickups.forEach(function (p) { p.dead = true; });
      game._wd.queue.length = 0; game._wd.since = 0; game._wd.warnFor = -1; game.wave.flagWarnT = 0;
      for (var i = 0; i < ex.waves.length; i++) if (ex.waves[i].loop === ex.loop) { game.wave.index = i; break; }
      for (var id in game.cards) game.cards[id].cooldownLeft = 0;
      if (!game.rules.noGuards) game.sweepers.forEach(function (s, r) {
        if (game.laneOpen(r)) { s.state = 'READY'; s.x = BB.CFG.SWEEPER_X; delete s._knocked; }
      });
      game.dew = o.loops[ex.loop].dew;
      game._rebuildLanes();
      game.addShake(6, 0.4);
      game.emit('timeRewind', { loop: ex.loop, loops: o.loops.length, echoes: ex.pending.length });
    },
    update: function (game, ex, o, dt) {
      var L = o.loops[ex.loop], i;
      ex.loopT += dt;
      if (ex.rewindT > 0) ex.rewindT = Math.max(0, ex.rewindT - dt);
      ex.log.forEach(function (r) { if (r.d && r.d.dead) { r.until = ex.loopT; r.d = null; } });
      if (L.length) {
        if (!ex.warned && ex.loopT > L.length - 6) { ex.warned = true; game.emit('timeWarn', {}); }
        if (ex.loopT >= L.length) { this.rewind(game, ex, o); return; }
      }
      // Echoes: planted when they were planted, gone when they were lost. They take no tile, and nothing can bite them.
      for (i = 0; i < ex.pending.length; i++) {
        if (ex.pending[i].at > ex.loopT) continue;
        var r = ex.pending.splice(i--, 1)[0], d = BB.Defenders.create(r.type, r.row, r.col, game);
        d.echo = o.echo; d.untargetable = true; d.until = r.type === 'emberGourd' ? Infinity : r.until;
        ex.echoes.push(d);
      }
      ex.echoes = ex.echoes.filter(function (d) {
        if (d.dead || d.until <= ex.loopT) return false;
        if (SHOOTS[d.type] || DEWY[d.type]) BB.Defenders.update(d, dt, game);
        else {
          d.animT += dt; d.dropT = Math.max(0, d.dropT - dt); d.revealT = Math.max(0, d.revealT - dt);
          game.enemiesInRow(d.row).forEach(function (e) { // the others hold Gloomlings up as they pass through
            if (!grounded(e) || e.burrowed || colOf(e.x) !== d.col) return;
            e.slowT = Math.max(e.slowT, 0.2); e.slowMult = Math.min(e.slowMult == null ? 1 : e.slowMult, o.drag); e.slowAttackMult = null;
          });
        }
        return !d.dead;
      });
    },
    result: function () { return null; }, // the last loop ends like a normal stage: every wave cleared
    status: function (game, ex, o) {
      var L = o.loops[ex.loop], n = o.loops.length;
      return { label: 'Loop ' + (ex.loop + 1) + ' of ' + n, value: L.length ? clock(L.length - ex.loopT) : 'final', alert: ex.warned,
        frac: L.length ? ex.loopT / L.length : 1 };
    }
  };

  /* ------------------------------------------------------------------ the hooks game.js and the entities call */

  /** Fresh state for a run, or game.ex = null in every other stage. */
  function reset(game, seed) {
    var o = game.rules && game.rules.objective;
    game.ex = null;
    if (!o || !K[o.kind]) return;
    game.ex = { kind: o.kind, t: 0, lane: 0, rng: BB.util.makeRng((seed ^ 0x2545f491) >>> 0) };
    game.ex.lane = Math.floor(game.ex.rng() * BB.CFG.ROWS);
    K[o.kind].reset(game, game.ex, o);
  }

  function update(game, dt) {
    var k = kindOf(game);
    if (!k) return;
    game.ex.t += dt;
    k.update(game, game.ex, game.rules.objective, dt);
  }

  /** Waves never run out before the goal is reached: past the end of the list the last ones come again, tougher each time. */
  function waveAt(game, i) {
    var k = kindOf(game), W = game.rules.waves, L = game.rules.objective.repeat, c = {}, f;
    if (k.waveAt) return k.waveAt(game.ex, i);
    var hit = game.ex.cache;
    if (hit && hit.i === i) return hit.w;
    var src = W[i];
    if (!src) {
      var n = W.length - L.from, over = i - W.length, m = 1 + L.hp * (over + 1);
      src = W[L.from + over % n];
      c.mult = { hp: m, armor: m };
    }
    for (f in src) c[f] = src[f];
    if (i >= W.length) { // the boss came once
      c.enemies = src.enemies.filter(function (t) { return !BB.CFG.ENEMIES[t].boss; });
      c.boss = false;
    }
    c.final = false;
    game.ex.cache = { i: i, w: c };
    return c;
  }
  function waveTotal(game) { return game.ex.waves ? game.ex.waves.length : Infinity; }
  function waveDue(game, w, due) { var k = kindOf(game); return k.waveDue ? k.waveDue(game.ex, w, due) : due; }

  /** null while the goal is open, 'won', or the reason it is lost: 'nightfall' | 'guardian' | 'rifts' | 'sunset'. */
  function result(game) { return kindOf(game).result(game, game.ex, game.rules.objective); }

  function status(game) {
    var k = kindOf(game), s = k && k.status(game, game.ex, game.rules.objective);
    if (s) s.kind = game.ex.kind;
    return s || null;
  }

  function call(name, dflt) {
    return function (game, a, b, c, d, e) {
      var k = kindOf(game);
      return k && k[name] ? k[name](game, game.ex, game.rules.objective, a, b, c, d, e) : dflt;
    };
  }

  BB.Expeditions = {
    KINDS: Object.keys(K),
    reset: reset, update: update, result: result, status: status, waveAt: waveAt, waveTotal: waveTotal, waveDue: waveDue,
    /** Is something of the stage standing on this tile (crystal, rift, crop bed)? */
    taken: function (game, row, col) { var k = kindOf(game); return !!(k && k.taken && k.taken(game.ex, row, col)); },
    aim: function (game, d) { var k = kindOf(game); return !!(k && k.aim && k.aim(game.ex, d)); },
    halts: function (game, e) { var k = kindOf(game); return !!(k && k.halts && k.halts(game.ex, e)); },
    planted: function (game, d) { var k = kindOf(game); if (k && k.planted) k.planted(game, game.ex, d); },
    onSeed: call('seed'), onPop: call('pop'), onBlast: call('blast'), collect: call('collect', false), auto: call('auto'), superBloom: call('superBloom', false),
    slows: function (type) { return !SHOOTS[type] && !DEWY[type]; }
  };
})();
