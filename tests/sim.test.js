/* Bloom Brigade: headless simulation tests (Lane E). Run with: node --test tests/
 * Loads the DOM-free modules into this Node context (global.window = global) in contract order.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const ROOT = path.join(__dirname, '..');
['js/config.js', 'js/util.js', 'js/entities/projectiles.js', 'js/entities/defenders.js',
  'js/entities/enemies.js', 'js/game.js'].forEach((f) => {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
});

const BB = global.BB;
const C = BB.CFG;
const U = BB.util;
const STEP = C.SIM_STEP;

function newGame() {
  const g = new BB.Game();
  g.start();
  return g;
}
function run(g, secs, each) {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) {
    g.update(STEP);
    if (each && each(g) === false) return i + 1;
    if (g.state !== 'PLAYING') return i + 1;
  }
  return n;
}
function events(g, name) {
  const list = [];
  g.on(name, (d) => list.push(d));
  return list;
}
function noWaves(g) { g._updateWaves = function () {}; }
function readyAll(g) { for (const id in g.cards) g.cards[id].cooldownLeft = 0; }

test('tryPlace is atomic: failed checks spend nothing', () => {
  const g = newGame();
  const denied = events(g, 'denied');
  g.dew = 500;
  readyAll(g);
  assert.equal(g.tryPlace(2, 3, 'pipPod'), true);
  const dewAfter = g.dew;
  // occupied
  g.cards.pipPod.cooldownLeft = 0;
  assert.equal(g.tryPlace(2, 3, 'pipPod'), false);
  assert.equal(g.dew, dewAfter);
  assert.equal(denied.at(-1).reason, 'occupied');
  // bounds
  assert.equal(g.tryPlace(5, 0, 'dewbloom'), false);
  assert.equal(g.tryPlace(0, 9, 'dewbloom'), false);
  assert.equal(g.tryPlace(-1, 0, 'dewbloom'), false);
  assert.equal(denied.at(-1).reason, 'bounds');
  assert.equal(g.dew, dewAfter);
  // cooldown
  g.cards.dewbloom.cooldownLeft = 3;
  assert.equal(g.tryPlace(0, 0, 'dewbloom'), false);
  assert.equal(denied.at(-1).reason, 'cooldown');
  assert.equal(g.dew, dewAfter);
  assert.equal(g.grid[0][0], null);
  // dew
  g.cards.dewbloom.cooldownLeft = 0;
  g.dew = 40;
  assert.equal(g.tryPlace(0, 0, 'dewbloom'), false);
  assert.equal(denied.at(-1).reason, 'dew');
  assert.equal(g.dew, 40);
  assert.equal(g.cards.dewbloom.cooldownLeft, 0);
  assert.equal(g.grid[0][0], null);
  assert.equal(g.defenders.length, 1);
});

test('tryPlace success spends dew, starts cooldown, fills grid', () => {
  const g = newGame();
  assert.equal(g.dew, C.START_DEW);
  assert.equal(g.tryPlace(1, 0, 'dewbloom'), true);
  assert.equal(g.dew, C.START_DEW - C.DEFENDERS.dewbloom.cost);
  assert.equal(g.cards.dewbloom.cooldownLeft, C.DEFENDERS.dewbloom.cooldown);
  assert.equal(g.cards.dewbloom.cooldownTotal, C.DEFENDERS.dewbloom.cooldown);
  const d = g.grid[1][0];
  assert.ok(d && d.type === 'dewbloom' && d.row === 1 && d.col === 0);
  assert.equal(d.x, U.colX(0));
  assert.equal(d.y, U.rowY(1));
  assert.ok(g.defenders.includes(d));
  // Cooldown ticks down with sim time.
  run(g, 1);
  assert.ok(Math.abs(g.cards.dewbloom.cooldownLeft - (C.DEFENDERS.dewbloom.cooldown - 1)) < 1e-6);
});

test('shovel refunds floor(cost*refund/5)*5 and clears the grid', () => {
  const g = newGame();
  g.dew = 1000; readyAll(g);
  assert.ok(g.tryPlace(3, 4, 'frostThistle'));
  const before = g.dew;
  const ev = events(g, 'shovel');
  assert.equal(g.tryShovel(3, 4), true);
  const refund = Math.floor(C.DEFENDERS.frostThistle.cost * C.SHOVEL_REFUND / 5) * 5;
  assert.equal(refund, 85);
  assert.equal(g.dew, before + refund);
  assert.equal(g.grid[3][4], null);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].refund, refund);
  g.update(STEP);
  assert.equal(g.defenders.length, 0);
  assert.equal(g.tryShovel(3, 4), false, 'empty tile cannot be shoveled');
  assert.equal(g.dew, before + refund);
  // Tile is placeable again.
  readyAll(g);
  assert.ok(g.tryPlace(3, 4, 'pipPod'));
});

test('sky dew falls, can be collected and is credited', () => {
  const g = newGame();
  noWaves(g);
  run(g, C.SKY_DEW_FIRST + 0.1);
  const sky = g.pickups.filter((p) => p.source === 'sky');
  assert.equal(sky.length, 1);
  const p = sky[0];
  assert.equal(p.state, 'FALLING');
  const ev = events(g, 'collect');
  const dew0 = g.dew;
  assert.equal(g.tryCollectAt(p.x + 5, p.y - 5), true);
  assert.equal(p.state, 'COLLECTING');
  assert.equal(g.dew, dew0 + C.SKY_DEW_VALUE);
  assert.equal(g.stats.dewCollected, C.SKY_DEW_VALUE);
  assert.equal(ev.length, 1);
  assert.equal(g.tryCollectAt(p.x, p.y), false, 'cannot double-collect');
  run(g, 1.5);
  assert.ok(!g.pickups.includes(p), 'collected pickup removed after flight');
  assert.equal(g.dew, dew0 + C.SKY_DEW_VALUE);
});

test('uncollected dew rests and expires after its TTL', () => {
  const g = newGame();
  noWaves(g);
  run(g, C.SKY_DEW_FIRST + 0.05);
  const p = g.pickups[0];
  run(g, 30, () => p.state !== 'RESTING');
  assert.equal(p.state, 'RESTING');
  assert.equal(p.y, p.targetY);
  run(g, C.PICKUP_TTL + 0.2, () => g.pickups.includes(p));
  assert.ok(!g.pickups.includes(p));
});

function spawnLog(seedSecs) {
  const g = newGame();
  const log = [];
  const orig = g.spawnEnemy.bind(g);
  g.spawnEnemy = (type, row) => { log.push(type + '@' + row + '@' + g.time.toFixed(4)); return orig(type, row); };
  // Idealised defense: anything that walks past x 900 dies, so the director progresses deterministically.
  run(g, seedSecs, (gg) => {
    for (const e of gg.enemies) if (e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, gg, 'test');
  });
  return { log, g };
}

test('wave director is deterministic for the same seed', () => {
  const a = spawnLog(400), b = spawnLog(400);
  const total = C.WAVES.reduce((s, w) => s + w.enemies.length, 0);
  assert.equal(a.log.length, total);
  assert.deepEqual(a.log, b.log);
  assert.equal(a.g.state, 'WON');
  // Flags are telegraphed: each flag wave emits flagWarn before its waveStart.
  const g = newGame();
  const seq = [];
  g.on('flagWarn', (d) => seq.push('warn' + d.index));
  g.on('waveStart', (d) => seq.push('start' + d.index));
  run(g, 400, (gg) => { for (const e of gg.enemies) if (e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, gg, 't'); });
  C.WAVES.forEach((w, i) => {
    if (w.flag) assert.equal(seq.indexOf('warn' + i) + 1, seq.indexOf('start' + i));
  });
  assert.deepEqual(g.wave.flagsAt, C.WAVES.map((w, i) => (w.flag ? i : -1)).filter((i) => i >= 0));
  assert.equal(g.wave.progress, 1);
});

test('armor absorbs then pops (capped, potted metallic)', () => {
  const g = newGame(); noWaves(g);
  const pops = events(g, 'armorPop');
  const hits = events(g, 'hit');
  const cap = g.spawnEnemy('capped', 1);
  BB.Enemies.damage(cap, 369, g, { source: 'projectile' });
  assert.ok(cap.armor);
  assert.equal(cap.hp, 200);
  BB.Enemies.damage(cap, 1, g, { source: 'projectile' });
  assert.equal(cap.armor, null);
  assert.equal(cap.hp, 200);
  assert.equal(pops.length, 1);
  assert.equal(pops[0].kind, 'cap');
  assert.ok(g.fx.some((f) => f.type === 'armorPop' && f.kind === 'cap'));
  assert.equal(hits[0].metallic, false);

  const pot = g.spawnEnemy('potted', 2);
  BB.Enemies.damage(pot, 1110, g, { source: 'projectile' });
  assert.equal(pot.armor, null);
  assert.equal(pot.hp, 190, 'overflow damage carries into the body');
  assert.equal(pops.at(-1).kind, 'pot');
  assert.equal(hits.at(-1).metallic, true);
});

test('slow halves movement speed and bite rate', () => {
  const g = newGame(); noWaves(g);
  const e = g.spawnEnemy('gloomling', 2);
  e.x = 900;
  g.update(STEP);
  const x1 = e.x; g.update(STEP);
  const normal = x1 - e.x;
  e.slowT = C.SLOW_DURATION;
  const x2 = e.x; g.update(STEP);
  const slowed = x2 - e.x;
  assert.ok(normal > 0);
  assert.ok(Math.abs(slowed / normal - C.SLOW_MOVE_MULT) < 1e-6, `ratio ${slowed / normal}`);
  // Frost projectile applies slow.
  const f = g.spawnEnemy('gloomling', 3); f.x = 700;
  g.spawnProjectile('frost', 3, 600, U.rowY(3) - 58, { damage: 20, slow: true });
  run(g, 0.5);
  assert.ok(f.slowT > 0, 'frost hit applies SLOWED');
  assert.equal(f.hp, 180);
  // Bites while slowed take twice as long.
  const g2 = newGame(); noWaves(g2); g2.dew = 999; readyAll(g2);
  g2.tryPlace(0, 5, 'stonecap');
  const z = g2.spawnEnemy('gloomling', 0); z.x = U.colX(5) + 30;
  const bites = events(g2, 'bite');
  run(g2, 10);
  const fast = bites.length;
  bites.length = 0;
  z.slowT = 100;
  run(g2, 10);
  // 10s at biteInterval 0.5 is ~20 bites; slowed (x SLOW_ATTACK_MULT) is ~10 (phase carry-over allows +/-1).
  assert.ok(Math.abs(fast - 10 / C.ENEMIES.gloomling.biteInterval) <= 1, `fast ${fast}`);
  assert.ok(Math.abs(bites.length - fast * C.SLOW_ATTACK_MULT) <= 1.5, `fast ${fast} slow ${bites.length}`);
});

test('hopper leaps exactly once, over the first defender only', () => {
  const g = newGame(); noWaves(g); g.dew = 999; readyAll(g);
  g.tryPlace(1, 6, 'stonecap'); readyAll(g);
  g.tryPlace(1, 3, 'stonecap');
  const front = g.grid[1][6], back = g.grid[1][3];
  const leaps = events(g, 'leap');
  const h = g.spawnEnemy('hopper', 1);
  assert.equal(h.speed, C.ENEMIES.hopper.speed);
  run(g, 60, () => h.state !== 'ATTACKING');
  assert.equal(leaps.length, 1);
  assert.equal(h.hasLeapt, true);
  assert.equal(h.speed, C.ENEMIES.hopper.speedAfterLeap);
  assert.equal(h.target, back, 'bites the second defender instead of leaping again');
  assert.ok(h.x < front.x);
  assert.equal(front.hp, front.maxHp, 'leapt-over defender untouched');
  run(g, 5);
  assert.equal(leaps.length, 1);
});

test('ember gourd: 3x3 AoE, scorch decal, shake, removes itself', () => {
  const g = newGame(); noWaves(g); g.dew = 999; readyAll(g);
  const R = 2, Ccol = 4, cx = U.colX(Ccol);
  const inside = [];
  for (let r = R - 1; r <= R + 1; r++) {
    const e = g.spawnEnemy(r === R ? 'potted' : 'gloomling', r); e.x = cx + (r - R) * 60; inside.push(e);
  }
  const farRow = g.spawnEnemy('gloomling', 0); farRow.x = cx;
  const farRow4 = g.spawnEnemy('gloomling', 4); farRow4.x = cx;
  const farCol = g.spawnEnemy('gloomling', R); farCol.x = cx + C.TILE_W * 1.5 + 60;
  const ex = events(g, 'explode');
  assert.ok(g.tryPlace(R, Ccol, 'emberGourd'));
  const gourd = g.grid[R][Ccol];
  assert.equal(gourd.state, 'ARMING');
  run(g, C.DEFENDERS.emberGourd.fuse + 0.1, () => ex.length === 0);
  assert.equal(ex.length, 1);
  inside.forEach((e) => assert.equal(e.state, 'DYING', e.type + ' row ' + e.row));
  [farRow, farRow4, farCol].forEach((e) => assert.notEqual(e.state, 'DYING'));
  assert.equal(g.decals.length, 1);
  assert.equal(g.decals[0].type, 'scorch');
  assert.ok(g.shake.t > 0 && g.shake.mag > 0);
  assert.ok(g.fx.some((f) => f.type === 'burst'));
  assert.equal(g.grid[R][Ccol], null);
  g.update(STEP);
  assert.ok(!g.defenders.includes(gourd));
});

test('ember gourd survivors get BURNING', () => {
  const g = newGame(); noWaves(g); g.dew = 999; readyAll(g);
  const e = g.spawnEnemy('potted', 2); e.x = U.colX(4); e.hp = 5000; e.maxHp = 5000;
  g.tryPlace(2, 4, 'emberGourd');
  run(g, 1.2);
  assert.notEqual(e.state, 'DYING');
  assert.ok(e.burnT > 0);
});

test('sweeper is single-use per lane; the next leak loses', () => {
  const g = newGame(); noWaves(g);
  const sw = events(g, 'sweeper');
  const a = g.spawnEnemy('gloomling', 2); a.x = 400;
  const b = g.spawnEnemy('gloomling', 2); b.x = 700;
  run(g, 30, () => g.sweepers[2].state !== 'USED');
  assert.equal(sw.length, 1);
  assert.equal(sw[0].row, 2);
  assert.equal(g.sweepers[2].state, 'USED');
  assert.equal(a.state === 'DYING' || a.dead, true);
  assert.equal(b.state === 'DYING' || b.dead, true, 'sweeper clears the whole lane');
  [0, 1, 3, 4].forEach((r) => assert.equal(g.sweepers[r].state, 'READY'));
  assert.equal(g.state, 'PLAYING');
  const lose = events(g, 'lose');
  const c = g.spawnEnemy('gloomling', 2); c.x = 300;
  run(g, 30);
  assert.equal(sw.length, 1, 'used sweeper never re-triggers');
  assert.equal(g.state, 'LOST');
  assert.equal(g.lostRow, 2);
  assert.equal(lose.length, 1);
  assert.ok(c.x < C.HOUSE_X);
  // No more updates once lost.
  const t = g.time; g.update(STEP); assert.equal(g.time, t);
});

test('house guards: five posts, one per lane, and a breach spends only that lane', () => {
  const g = newGame(); noWaves(g);
  assert.equal(g.guardsLeft(), 5);
  for (let r = 0; r < C.ROWS; r++) assert.equal(g.guardState(r), 'READY');
  const lost = events(g, 'guardLost');
  const a = g.spawnEnemy('gloomling', 1); a.x = 400;
  run(g, 30, () => g.sweepers[1].state !== 'USED');
  assert.equal(lost.length, 1);
  assert.equal(lost[0].row, 1);
  assert.equal(lost[0].guardsLeft, 4);
  assert.equal(g.guardState(1), 'LOST');
  assert.equal(g.guardsLeft(), 4);
  for (const r of [0, 2, 3, 4]) assert.equal(g.guardState(r), 'READY');
  assert.equal(g.state, 'PLAYING');
});

test('a second breach in the same lane ends the run; a first breach elsewhere does not', () => {
  const g = newGame(); noWaves(g);
  const lose = events(g, 'lose');
  const guardLost = events(g, 'guardLost');
  const breach = events(g, 'guardBreach');

  // The first breach ever in lane 1: its guard intercepts, the run goes on.
  const a = g.spawnEnemy('gloomling', 1); a.x = C.HOUSE_X - 5;
  g.update(STEP);
  assert.equal(guardLost.length, 1);
  assert.equal(guardLost[0].row, 1);
  assert.equal(g.guardState(1), 'ENGAGED');
  assert.equal(g.state, 'PLAYING');

  // Lane 1's guard is now spent; lane 4 still has its own guard to spend.
  g.sweepers[1].state = 'USED';
  const b = g.spawnEnemy('gloomling', 4); b.x = C.HOUSE_X - 5;
  g.update(STEP);
  assert.equal(g.state, 'PLAYING');
  assert.equal(g.guardState(4), 'ENGAGED');

  // A second breach in lane 1 ends the run.
  const c = g.spawnEnemy('gloomling', 1); c.x = C.HOUSE_X - 5;
  g.update(STEP);
  assert.equal(g.state, 'LOST');
  assert.equal(g.lostRow, 1);
  assert.equal(lose.length, 1);
  assert.equal(breach.length, 1);
  assert.equal(breach[0].row, 1);
});

test('start() fully resets after a loss', () => {
  const g = newGame(); g.dew = 999; readyAll(g);
  g.tryPlace(0, 0, 'dewbloom');
  run(g, 1);
  // Force a loss: burn every sweeper and drop an enemy at the house.
  g.sweepers.forEach((s) => (s.state = 'USED'));
  const e = g.spawnEnemy('gloomling', 3); e.x = C.HOUSE_X - 1;
  g.spawnProjectile('seed', 1, 400, 300, {});
  g.addDecal({ type: 'scorch', x: 1, y: 1 }); g.addFx({ type: 'dust', x: 1, y: 1, life: 5 });
  g.select({ type: 'shovel' });
  g.update(STEP);
  assert.equal(g.state, 'LOST');
  assert.equal(g.lostRow, 3);
  g.start();
  assert.equal(g.state, 'PLAYING');
  assert.equal(g.dew, C.START_DEW);
  assert.equal(g.time, 0);
  assert.equal(g.lostRow, -1);
  for (const k of ['defenders', 'enemies', 'projectiles', 'pickups', 'fx', 'decals']) assert.equal(g[k].length, 0, k);
  assert.ok(g.grid.every((row) => row.every((c) => c === null)));
  assert.ok(g.sweepers.every((s) => s.state === 'READY' && s.x === C.SWEEPER_X));
  assert.equal(g.wave.index, 0);
  assert.equal(g.wave.progress, 0);
  assert.equal(g.wave.spawnedAll, false);
  assert.equal(g.selected, null);
  assert.equal(g.stats.kills, 0);
  assert.equal(g.stats.planted, 0);
  for (const id of C.CARD_ORDER.slice(0, C.LOADOUT_MAX)) assert.equal(g.cards[id].cooldownLeft, C.DEFENDERS[id].initialCooldown || 0);
  // Same deterministic spawns as a fresh game.
  const fresh = spawnLog(120).log;
  const log = [];
  const orig = g.spawnEnemy.bind(g);
  g.spawnEnemy = (type, row) => { log.push(type + '@' + row + '@' + g.time.toFixed(4)); return orig(type, row); };
  run(g, 120, (gg) => { for (const en of gg.enemies) if (en.state !== 'DYING' && en.x < 900) BB.Enemies.kill(en, gg, 't'); });
  assert.deepEqual(log, fresh);
});

test('projectiles never hit other rows; hit the first enemy in their own row', () => {
  const g = newGame(); noWaves(g);
  const other = g.spawnEnemy('gloomling', 1); other.x = 700;
  const near = g.spawnEnemy('gloomling', 2); near.x = 650;
  const far = g.spawnEnemy('gloomling', 2); far.x = 750;
  const p1 = g.spawnProjectile('seed', 2, 400, U.rowY(2) - 58, { damage: 20 });
  const p2 = g.spawnProjectile('frost', 0, 400, U.rowY(0) - 58, { damage: 20 });
  const p3 = g.spawnProjectile('seed', 3, 400, U.rowY(3) - 58, { damage: 20 });
  run(g, 3);
  assert.equal(other.hp, 200);
  assert.equal(other.slowT, 0);
  assert.equal(near.hp, 180);
  assert.equal(far.hp, 200, 'one projectile damages one enemy');
  assert.ok(p1.dead && p2.dead && p3.dead);
  assert.equal(g.projectiles.length, 0, 'misses are cleaned up off-stage');
});

test('fast projectiles do not tunnel through enemies', () => {
  const g = newGame(); noWaves(g);
  const e = g.spawnEnemy('gloomling', 2); e.x = 600;
  g.spawnProjectile('seed', 2, 590 - 21, U.rowY(2) - 58, { damage: 20 });
  g.update(C.MAX_FRAME_DT);
  g.update(C.MAX_FRAME_DT);
  assert.equal(e.hp, 180);
});

test('off-stage entities are cleaned up every tick', () => {
  const g = newGame(); noWaves(g);
  const p = g.spawnProjectile('seed', 0, C.STAGE_W + C.CLEANUP_MARGIN + 5, 200, {});
  const pl = g.spawnProjectile('seed', 0, -C.CLEANUP_MARGIN - 50, 200, {});
  const e = g.spawnEnemy('gloomling', 4); e.x = C.STAGE_W + C.CLEANUP_MARGIN + 400;
  g.update(STEP);
  assert.ok(!g.projectiles.includes(p));
  assert.ok(!g.projectiles.includes(pl));
  assert.ok(!g.enemies.includes(e));
  // fx and decals expire.
  g.addFx({ type: 'dust', x: 0, y: 0, life: 0.1 });
  g.addDecal({ type: 'scorch', x: 0, y: 0, life: 0.1 });
  run(g, 0.2);
  assert.equal(g.fx.length, 0);
  assert.equal(g.decals.length, 0);
});

test('dt is clamped and update is a no-op unless PLAYING', () => {
  const g = new BB.Game();
  assert.equal(g.state, 'MENU');
  g.update(1); assert.equal(g.time, 0);
  g.start();
  g.update(10);
  assert.ok(Math.abs(g.time - C.MAX_FRAME_DT) < 1e-9);
  g.pause(); g.update(STEP);
  assert.ok(Math.abs(g.time - C.MAX_FRAME_DT) < 1e-9);
  assert.equal(g.tryPlace(0, 0, 'dewbloom'), false);
  g.resume(); assert.equal(g.state, 'PLAYING');
});

test('full level with a reasonable board reaches WON; hitboxes stay in-lane', () => {
  const g = newGame();
  g.dew = 100000;
  const plan = [];
  for (let r = 0; r < 5; r++) plan.push([r, 0, 'dewbloom'], [r, 1, 'twinPod'], [r, 2, r % 2 ? 'frostThistle' : 'pipPod'], [r, 6, 'stonecap']);
  for (const [r, c, id] of plan) { readyAll(g); assert.ok(g.tryPlace(r, c, id), `${id}@${r},${c}`); }
  const projRow = new Map();
  let bad = null;
  run(g, 900, (gg) => {
    gg.dew = 100000;
    for (const e of gg.enemies) {
      if (e.y !== U.rowY(e.row)) bad = bad || `enemy ${e.type} y ${e.y} row ${e.row}`;
      if (e.row < 0 || e.row >= C.ROWS) bad = bad || 'enemy row out of range';
    }
    for (const p of gg.projectiles) {
      if (!projRow.has(p.id)) projRow.set(p.id, [p.row, p.y]);
      const [r0, y0] = projRow.get(p.id);
      if (p.row !== r0 || p.y !== y0) bad = bad || `projectile ${p.id} left its lane`;
    }
    // Replace stonecaps that got eaten.
    for (let r = 0; r < 5; r++) if (!gg.grid[r][6]) { gg.cards.stonecap.cooldownLeft = 0; gg.tryPlace(r, 6, 'stonecap'); }
  });
  assert.equal(bad, null);
  assert.equal(g.state, 'WON', `state ${g.state} wave ${g.wave.index}/${g.wave.total} enemies ${g.enemies.length}`);
  assert.ok(g.sweepers.every((s) => s.state === 'READY'));
  assert.equal(g.stats.kills, C.WAVES.reduce((s, w) => s + w.enemies.length, 0));
});

test('sky-sun spawns strictly once every 4s with active cap and decoupled plant dew', () => {
  const g = newGame();
  noWaves(g);
  const skyTimes = [];
  let maxActiveSky = 0;
  g.on('dewSpawn', (ev) => {
    if (ev && ev.sky) skyTimes.push(g.time);
  });
  run(g, 36, (gg) => {
    // Collect sky pickups intermittently so we see >=7 drops over 36s and verify strict 4s spacing
    const activeSky = gg.pickups.filter((p) => !p.dead && p.source === 'sky' && p.state !== 'COLLECTING');
    if (activeSky.length > maxActiveSky) maxActiveSky = activeSky.length;
    if (activeSky.length > 0 && Math.floor(gg.time) % 5 === 0) gg.tryCollectAt(activeSky[0].x, activeSky[0].y);
  });
  assert.ok(skyTimes.length >= 7, `expected >=7 sky drops in 36s, got ${skyTimes.length}`);
  assert.ok(skyTimes[0] >= C.SKY_DEW_MIN - STEP - 1e-6 && skyTimes[0] <= C.SKY_DEW_MAX + STEP + 1e-6, `first drop at ${skyTimes[0]}`);
  for (let i = 1; i < skyTimes.length; i++) {
    const gap = skyTimes[i] - skyTimes[i - 1];
    assert.ok(gap >= C.SKY_DEW_MIN - STEP - 1e-6 && gap <= C.SKY_DEW_MAX + STEP + 1e-6, `sky gap ${gap} out of [${C.SKY_DEW_MIN}, ${C.SKY_DEW_MAX}]s`);
  }
  assert.ok(maxActiveSky <= C.SKY_DEW_MAX_ACTIVE, `active sky ${maxActiveSky} exceeded cap ${C.SKY_DEW_MAX_ACTIVE}`);

  // Verify cap blocks extra sky spawns while plant-produced dew stays decoupled.
  const g2 = newGame();
  noWaves(g2);
  g2.dew = 500; readyAll(g2);
  assert.ok(g2.tryPlace(0, 0, 'dewbloom'));
  for (let i = 0; i < C.SKY_DEW_MAX_ACTIVE; i++) g2.spawnPickup(400 + i * 20, 200, 200, 25, { sky: true });
  let skyAdded = 0, plantAdded = 0;
  g2.on('dewSpawn', (ev) => { if (ev && ev.sky) skyAdded++; else plantAdded++; });
  run(g2, 7.0);
  assert.equal(skyAdded, 0, 'sky spawns must pause while at SKY_DEW_MAX_ACTIVE cap');
  assert.ok(plantAdded >= 1, 'dewbloom production must remain decoupled from sky cap');
});

test('optional dewbloom phase-out (phaseOut: true) lasts 3-4s, reserves tile, releases bite lock, pauses cleanly', () => {
  const g = newGame();
  noWaves(g);
  g.dew = 500; readyAll(g);
  // Off by default since the playtest report; the mechanic stays available behind def.phaseOut.
  g.rules.defenders.dewbloom = Object.assign({}, g._defStats('dewbloom'), { phaseOut: true });
  assert.ok(g.tryPlace(2, 3, 'dewbloom'));
  const d = g.grid[2][3];
  const e = g.spawnEnemy('gloomling', 2);
  e.x = d.x + 12; // immediately in bite range

  let phaseOutAt = null, phaseInAt = null;
  g.on('defenderPhaseOut', (ev) => { if (ev.def === d) phaseOutAt = g.time; });
  g.on('defenderPhaseIn', (ev) => { if (ev.def === d) phaseInAt = g.time; });

  // Advance until just before phase-out: zombie should be biting dewbloom.
  d.phaseT = 0.8;
  run(g, 0.5);
  assert.equal(e.state, 'ATTACKING');
  assert.equal(e.target, d);

  // Advance past phase-out trigger: dewbloom vanishes, tile stays occupied, zombie releases bite lock.
  run(g, 0.5);
  assert.equal(d.state, 'PHASED_OUT');
  assert.ok(phaseOutAt !== null);
  assert.equal(g.grid[2][3], d, 'tile must stay reserved while phased out');
  assert.equal(g.tryPlace(2, 3, 'pipPod'), false, 'cannot stack another plant on phased-out tile');
  const hpBefore = d.hp;
  BB.Defenders.damage(d, 50, g);
  assert.equal(d.hp, hpBefore, 'phased-out dewbloom takes no damage');
  assert.equal(e.target, null, 'zombie must clear bite target immediately on vanish');
  assert.equal(e.state, 'WALKING', 'zombie must resume walking instead of chewing empty air');

  // Pause freezes phaseLeft timer.
  const leftBeforePause = d.phaseLeft;
  g.pause();
  g.update(STEP);
  assert.equal(d.phaseLeft, leftBeforePause);
  g.resume();

  // Wait until dewbloom phases back in; verify total vanish duration is in [3.0, 4.0]s.
  run(g, 5.0, () => phaseInAt === null);
  assert.ok(phaseInAt !== null, 'dewbloom must phase back in');
  const vanishDur = phaseInAt - phaseOutAt;
  assert.ok(vanishDur >= 3.0 - STEP && vanishDur <= 4.0 + STEP, `vanish duration ${vanishDur} out of [3, 4]s`);
  assert.equal(d.state, 'IDLE');
  assert.equal(d.untargetable, false);
});

test('action state machine (REVEAL, ANTICIPATE, ATTACK, HIT, DIE) & zero FX/hitbox leaks', () => {
  const g = newGame();
  noWaves(g);
  g.dew = 1000; readyAll(g);

  // Dewbloom starts in REVEAL -> IDLE, produces with bounce, and triggers REVEAL on phase-in
  assert.ok(g.tryPlace(0, 0, 'dewbloom'));
  const db = g.grid[0][0];
  assert.equal(db.actionState, 'REVEAL');
  run(g, 0.3);
  assert.equal(db.actionState, 'IDLE');

  // Pip Pod transitions REVEAL -> ANTICIPATE -> ATTACK when a Gloomling approaches
  assert.ok(g.tryPlace(1, 0, 'pipPod'));
  const pp = g.grid[1][0];
  assert.equal(pp.actionState, 'REVEAL');
  const gl = g.spawnEnemy('gloomling', 1);
  assert.equal(gl.actionState, 'REVEAL');
  gl.x = 700;
  let sawAntic = false, sawAttack = false;
  run(g, 0.7, () => {
    if (pp.actionState === 'ANTICIPATE') sawAntic = true;
    if (pp.actionState === 'ATTACK') sawAttack = true;
  });
  assert.ok(sawAntic, 'Pip Pod must pass through ANTICIPATE before shooting');
  assert.ok(sawAttack, 'Pip Pod must enter ATTACK on shot');

  // Gloomling HIT -> DIE immediately disables collision and clears FX after lifetime
  BB.Enemies.damage(gl, 20, g);
  assert.equal(gl.actionState, 'HIT');
  assert.ok(gl.hitJitterT > 0);
  BB.Enemies.damage(gl, 500, g);
  assert.equal(gl.actionState, 'DIE');
  assert.equal(gl.state, 'DYING');
  assert.equal(g.firstEnemyAhead(1, 0), null, 'DYING enemy must not be targetable');

  // Ember Gourd transitions cleanly to DIE on detonation and removes itself
  assert.ok(g.tryPlace(2, 2, 'emberGourd'));
  const eg = g.grid[2][2];
  run(g, C.DEFENDERS.emberGourd.fuse + 0.1);
  assert.equal(eg.actionState, 'DIE');
  assert.equal(g.grid[2][2], null);

  // Advance time so all death/burst FX expire cleanly (zero lingering particles)
  run(g, 2.0);
  assert.equal(g.fx.length, 0, 'all FX particles must expire cleanly without leaks');
});

test('economy gating: Sunflower-first start, +10 sky vs +25 Dewbloom, and 0-dew anti-softlock recovery', () => {
  const g = newGame();
  noWaves(g);
  // Start with 50 dew: Dewbloom affordable, attackers blocked atomically
  assert.equal(g.dew, 50);
  assert.equal(g.canPlace(0, 0, 'dewbloom').ok, true);
  assert.equal(g.tryPlace(0, 0, 'pipPod'), false);
  assert.equal(g.tryPlace(0, 0, 'frostThistle'), false);
  assert.equal(g.tryPlace(0, 0, 'twinPod'), false);
  assert.equal(g.dew, 50, 'failed attacker purchases must not spend dew');

  // Plant Dewbloom (50 -> 0); verify rapid double-click cannot go negative
  assert.equal(g.tryPlace(0, 0, 'dewbloom'), true);
  assert.equal(g.dew, 0);
  assert.equal(g.tryPlace(0, 1, 'dewbloom'), false);
  assert.equal(g.dew, 0);

  // Sky drop credits +10, Dewbloom drop credits +25
  run(g, 5.5);
  const sky = g.pickups.find((p) => p.source === 'sky');
  const plant = g.pickups.find((p) => p.source === 'plant');
  assert.ok(sky && plant, 'both sky and Dewbloom pickups should exist by t=5.5s');
  assert.equal(sky.value, C.SKY_DEW_VALUE);
  assert.equal(plant.value, C.DEFENDERS.dewbloom.produceValue);

  // Anti-softlock recovery: 0 dew and 0 Dewblooms recovers to >=50 via 4s sky drops within 22s
  const g2 = newGame();
  noWaves(g2);
  g2.dew = 0;
  run(g2, 22, (gg) => {
    for (const p of gg.pickups) {
      if (!p.dead && (p.state === 'FALLING' || p.state === 'RESTING')) gg.tryCollectAt(p.x, p.y);
    }
    if (gg.dew >= C.DEFENDERS.dewbloom.cost) return false;
  });
  assert.ok(g2.dew >= C.DEFENDERS.dewbloom.cost, `expected sky trickle recovery >=50, got ${g2.dew}`);
});
