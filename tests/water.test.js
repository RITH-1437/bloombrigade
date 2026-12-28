/* Bloom Brigade: Water Pool, Floating-Mount (Lily Raft), Amphibious (Reed Lancer),
 * 3 New Special Stages & Challenge Seed tests.
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const ROOT = path.join(__dirname, '..');

if (!global.BB || !global.BB.Meta || !global.BB.PROG) {
  ['js/config.js', 'js/progression.js', 'js/util.js', 'js/save.js', 'js/stages.js', 'js/challenges.js', 'js/expeditions.js', 'js/meta.js', 'js/assets.js',
    'js/entities/projectiles.js', 'js/entities/defenders.js', 'js/entities/enemies.js', 'js/game.js'
  ].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));
}

const BB = global.BB;
const C = BB.CFG;
const P = BB.PROG;
const STEP = C.SIM_STEP;

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    _store: store,
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? String(store[k]) : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
}

function freshWaterGame(stageId) {
  global.localStorage = makeStorage();
  BB.Save.reset();
  BB.Meta.init();
  BB.Save.data.unlockedSprouts = C.CARD_ORDER.slice();
  const g = new BB.Game();
  BB.Meta.attach(g);
  g.start({ stageId: stageId || 's-pool' });
  g.rules.waves = [];
  g._resetWaves();
  g.wave.spawnedAll = false;
  g.wave.total = 99;
  g.wave.index = 99;
  g._skyT = 1e9;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;
  g.dew = 2000;
  return g;
}

function run(g, secs) {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n && g.state === 'PLAYING'; i++) g.update(STEP);
}

test('Water pool: normal plants refuse bare water; Lily Raft refuses land and floats on water with splash', () => {
  const g = freshWaterGame('s-pool');
  // In s-pool, rows 1..3 cols 3..5 are water; (0, 0) is land
  assert.equal(g.isWater(2, 4), true);
  assert.equal(g.isWater(0, 0), false);

  const dew0 = g.dew;
  const badWater = g.canPlace(2, 4, 'pipPod');
  assert.equal(badWater.ok, false);
  assert.equal(badWater.reason, 'water');
  assert.equal(g.tryPlace(2, 4, 'pipPod'), false);
  assert.equal(g.dew, dew0, 'failed water placement spends 0 dew');

  const badLand = g.canPlace(0, 0, 'lilyRaft');
  assert.equal(badLand.ok, false);
  assert.equal(badLand.reason, 'land');
  assert.equal(g.tryPlace(0, 0, 'lilyRaft'), false);

  let splashes = 0;
  g.on('splash', () => { splashes++; });
  assert.equal(g.tryPlace(2, 4, 'lilyRaft'), true);
  assert.ok(g.mountAt(2, 4), 'mount stored on water tile');
  assert.equal(g.grid[2][4], null, 'top grid slot stays free for a ground sprout');
  assert.equal(splashes, 1, 'placing Lily Raft emits splash');

  // Bramble Mat cannot mount on a raft
  assert.equal(g.canPlace(2, 4, 'brambleMat').reason, 'nomount');

  // Normal ground sprout mounts cleanly onto the empty Lily Raft
  assert.equal(g.tryPlace(2, 4, 'pipPod'), true);
  assert.ok(g.grid[2][4], 'mounted plant occupies top grid slot');
  assert.equal(g.grid[2][4].mountedOn, g.mountAt(2, 4), 'mountedOn links to raft');
  assert.equal(g.defenderAt(2, 4), g.grid[2][4], 'defenderAt returns mounted plant first');
});

test('Water mount shovel & damage layering: digging/killing mounted plant preserves Lily Raft for reuse', () => {
  const g = freshWaterGame('s-pool');
  assert.equal(g.tryPlace(2, 4, 'lilyRaft'), true);
  g.superCharge = g.superNeed;
  assert.equal(g.canSuper(2, 4).ok, false, 'cannot Super Bloom an empty Lily Raft');
  assert.equal(g.canSuper(2, 4).reason, 'nosuper');

  assert.equal(g.tryPlace(2, 4, 'pipPod'), true);
  const dewBeforeDig = g.dew;
  // First shovel removes ONLY the Pip Pod, leaving the Lily Raft intact
  assert.equal(g.tryShovel(2, 4), true);
  assert.equal(g.grid[2][4], null, 'top plant removed');
  assert.ok(g.mountAt(2, 4), 'Lily Raft stays floating for reuse');
  assert.equal(g.dew, dewBeforeDig + 50, '50% of Pip Pod refunded');

  // Replant on the reused raft, then kill the top plant via enemy damage
  g.cards.dewbloom.cooldownLeft = 0;
  assert.equal(g.tryPlace(2, 4, 'dewbloom'), true);
  const top = g.grid[2][4];
  const raft = g.mountAt(2, 4);
  BB.Defenders.damage(top, top.hp + 100, g);
  assert.equal(g.grid[2][4], null, 'dead mounted plant cleared from grid');
  assert.equal(g.mountAt(2, 4), raft, 'raft survives intact after top plant dies');
  assert.equal(g.defenderAt(2, 4), raft, 'enemies now target the empty raft next');

  // Second shovel removes the empty Lily Raft and refunds 10 dew
  const dewBeforeRaftDig = g.dew;
  assert.equal(g.tryShovel(2, 4), true);
  assert.equal(g.mountAt(2, 4), null);
  assert.equal(g.dew, dewBeforeRaftDig + 10);
});

test('Amphibious Reed Lancer: plants directly on water or land and gets +20% speed & damage on water', () => {
  const g = freshWaterGame('s-pool');
  assert.equal(g.tryPlace(2, 4, 'reedLancer'), true, 'places directly on bare water without Lily Raft');
  g.cards.reedLancer.cooldownLeft = 0;
  assert.equal(g.tryPlace(0, 1, 'reedLancer'), true, 'also places on dry land');

  const waterReed = g.grid[2][4];
  const landReed = g.grid[0][1];
  const shots = [];
  g.on('shoot', (ev) => {
    const p = g.projectiles[g.projectiles.length - 1];
    if (p) shots.push({ def: ev.def, damage: p.damage });
  });

  // Spawn distant targets in both lanes
  const eW = g.spawnEnemy('shellback', 2); eW.x = 1000; eW.speed = 0;
  const eL = g.spawnEnemy('potted', 0); eL.x = 1000; eL.speed = 0;
  run(g, 1.0);

  const wShot = shots.find((s) => s.def === waterReed);
  const lShot = shots.find((s) => s.def === landReed);
  assert.ok(wShot && lShot, 'both Reed Lancers fired');
  assert.equal(waterReed.waterBoosted, true);
  assert.equal(landReed.waterBoosted, false);
  assert.ok(wShot.damage > lShot.damage, 'water Reed Lancer deals +20% bonus damage');
  assert.equal(wShot.damage, Math.round(lShot.damage * 1.2));
});

test('Water wading & current: walking foes scale with current; leaping Hoppers and bosses ignore current', () => {
  const g = freshWaterGame('s-pool'); // current: 0.85 on rows 1..3 cols 3..5
  const walker = g.spawnEnemy('paddler', 2);
  walker.x = C.LAWN_X + 4.5 * C.TILE_W; // inside water col 4
  const landWalker = g.spawnEnemy('paddler', 0);
  landWalker.x = C.LAWN_X + 4.5 * C.TILE_W; // land lane 0

  const startW = walker.x, startL = landWalker.x;
  run(g, 0.5);
  assert.equal(walker.inWater, true);
  assert.equal(landWalker.inWater, false);
  const distW = startW - walker.x;
  const distL = startL - landWalker.x;
  assert.ok(Math.abs(distW / distL - 0.85) < 0.05, 'water current 0.85 scales wading speed');

  // Hopper in LEAPING state is airborne and ignores water
  const hopper = g.spawnEnemy('hopper', 0);
  hopper.row = 2; // Hoppers cannot spawn in a water lane: force it over the pool
  hopper.x = C.LAWN_X + 4.5 * C.TILE_W;
  hopper.state = 'LEAPING';
  hopper.leapT = 0.4;
  hopper.leapFromX = hopper.x;
  hopper.leapToX = hopper.x - 100;
  g.update(STEP);
  assert.equal(hopper.inWater, false, 'airborne leaping Hopper is not wading in water');
});

test('3 new Water Special Stages & deterministic Challenge Seeds + save reload', () => {
  global.localStorage = makeStorage();
  BB.Save.reset();
  BB.Meta.init();
  // Unlock all campaign stages so all 3 new specials are open
  for (const st of P.CAMPAIGN) BB.Save.data.stageProgress.cleared[st.id] = true;
  BB.Save.write();

  for (const id of ['s-pool', 's-flood', 's-monsoon', 's-ambush']) {
    const r = BB.Stages.buildRules(id, BB.Save.data);
    assert.ok(r.water.length > 0, id + ' has water tiles');
    assert.ok(r.cardOrder.includes('lilyRaft'), id + ' includes Lily Raft');
    assert.ok(r.cardOrder.includes('reedLancer'), id + ' includes Reed Lancer');
  }

  // Deterministic challenge seed via BB.Meta.startOptions
  const opts1 = BB.Meta.startOptions('s-pool', { seed: 'RIVER-2027' });
  const opts2 = BB.Meta.startOptions('s-pool', { seed: 'RIVER-2027' });
  assert.ok(typeof opts1.seed === 'number' && opts1.seed === opts2.seed);
  const g1 = new BB.Game(); g1.varySeeds = true; g1.start(opts1);
  const g2 = new BB.Game(); g2.varySeeds = true; g2.start(opts2);
  assert.equal(g1.seed, g2.seed, 'custom seed overrides varySeeds deterministically');

  // Save reload preserves lilyRaft/reedLancer upgrade tiers cleanly
  BB.Save.data.upgrades.lilyRaft = 2;
  BB.Save.data.upgrades.reedLancer = 3;
  BB.Save.write();
  const reloaded = BB.Save.load();
  assert.equal(reloaded.upgrades.lilyRaft, 2);
  assert.equal(reloaded.upgrades.reedLancer, 3);
});

/* ---------------------------------------------------------------- water permission */

const WATER_STAGES = P.SPECIALS.filter((s) => s.rules && s.rules.water).map((s) => s.id);
const WALKERS = ['paddler', 'shellback', 'skimmer', 'monarch', 'eliteMonarch', 'swampQueen', 'rimeKing', 'crystalMonarch', 'kilnKing', 'gloomEmperor', 'starDevourer', 'saucer'];

test('Water permission: only some Gloomlings may cross water', () => {
  const g = freshWaterGame('s-pool'); // water in rows 1..3, cols 3..5; rows 0 and 4 are dry
  for (const id of Object.keys(C.ENEMIES)) {
    assert.equal(g.canWalkWater(id), WALKERS.includes(id), id);
    assert.equal(g.canEnterLane(id, 2), WALKERS.includes(id) || ['puffer', 'kiter'].includes(id), id + ' in a water lane');
    assert.equal(g.canEnterLane(id, 0), true, id + ' in a dry lane');
    if (!g.canWalkWater(id)) assert.equal(g.canWalkWater(C.ENEMIES[id].waterForm || 'paddler'), true, id + ' water form');
  }
  assert.equal(g.canWalkWater('nope'), false);
  assert.equal(g.canEnterLane('gloomling', 2, C.LAWN_X + 3 * C.TILE_W), true, 'past the pool the lane is dry');
  assert.equal(g.canEnterLane('gloomling', 2, C.LAWN_X + 3 * C.TILE_W + 1), false);
});

test('Water permission: spawns are sent to an allowed lane, or replaced when every lane is flooded', () => {
  const g = freshWaterGame('s-pool');
  assert.equal(g.spawnEnemy('gloomling', 1).row, 0);
  assert.equal(g.spawnEnemy('potted', 3).row, 4);
  assert.equal(g.spawnEnemy('paddler', 2).row, 2);

  const f = freshWaterGame('s-flood');
  for (const [land, wet] of [['gloomling', 'paddler'], ['potted', 'shellback'], ['hopper', 'skimmer']]) {
    const e = f.spawnEnemy(land, 2);
    assert.equal(e.type, wet);
    assert.equal(e.row, 2);
  }
});

test('Water permission: a land Gloomling stops at the bank, a Paddle Gloomling walks across', () => {
  const g = freshWaterGame('s-pool');
  const bank = C.LAWN_X + 6 * C.TILE_W;
  const land = g.spawnEnemy('gloomling', 0); land.row = 2; land.x = bank + 5; // forced: spawning never does this
  const wet = g.spawnEnemy('paddler', 1); wet.x = bank + 5;
  run(g, 4);
  assert.ok(land.x >= bank && land.atBank && !land.inWater);
  assert.ok(wet.x < bank && wet.inWater);
});

test('Water permission: boss help is swapped for water walkers only while water lies ahead', () => {
  const g = freshWaterGame('s-flood');
  const boss = g.spawnEnemy('monarch', 2);
  boss.speed = 0;
  const helpAt = (x) => {
    boss.x = x; boss.summonT = 0.001;
    const before = new Set(g.enemies);
    g.update(STEP);
    return g.enemies.filter((e) => !before.has(e)).map((e) => e.type);
  };
  assert.deepEqual(helpAt(C.LAWN_X + 7 * C.TILE_W), ['paddler', 'paddler']);
  assert.deepEqual(helpAt(C.LAWN_X + 1 * C.TILE_W), ['gloomling', 'gloomling']);
});

test('Water permission: full runs of every water stage never break it, never stall, and mix lanes', () => {
  assert.deepEqual(WATER_STAGES, ['s-pool', 's-flood', 's-monsoon', 's-ambush']);
  for (const id of WATER_STAGES) {
    for (const seed of [1, 2, 3]) {
      global.localStorage = makeStorage();
      BB.Save.reset();
      const g = new BB.Game();
      g.start({ stageId: id, seed });
      const types = new Set(), wetRows = new Set();
      for (let i = 0; i < 600 / STEP && g.state === 'PLAYING'; i++) {
        g.update(STEP);
        for (const e of g.enemies) {
          if (e.dead || e.state === 'DYING') continue;
          types.add(e.type);
          if (e.inWater) wetRows.add(e.row);
          assert.ok(!e.atBank && (!e.inWater || g.canWalkWater(e.type)), id + ': ' + e.type + ' at the water in row ' + e.row);
          if (e.x < C.LAWN_X + 1.5 * C.TILE_W) BB.Enemies.kill(e, g, 'test');
        }
      }
      assert.equal(g.state, 'WON', id + ' seed ' + seed);
      const land = [...types].filter((t) => !g.canCrossWater(t));
      assert.equal(land.some((t) => t !== 'gloomling'), id !== 's-flood', id + ' land roster: ' + land);
      assert.ok(['paddler', 'shellback', 'skimmer'].every((t) => types.has(t)), id + ' sends every water walker');
      assert.ok(wetRows.size >= 3, id + ' uses its water lanes');
    }
  }
});

test('Fly vs walk: a Puffball flies over the pool dry, sinks if popped there, and never waits at the bank', () => {
  const X = (c) => C.LAWN_X + c * C.TILE_W;
  const g = freshWaterGame('s-pool');
  assert.equal(g.canWalkWater('puffer'), false);
  assert.equal(g.canCrossWater('puffer'), true);
  assert.equal(freshWaterGame('s-flood').spawnEnemy('puffer', 2).type, 'puffer', 'not replaced on a flooded stage');

  const fly = g.spawnEnemy('puffer', 2, { x: X(6.1) });
  let wet = false;
  for (let i = 0; i < 20 / STEP && fly.x > X(2.9); i++) { g.update(STEP); wet = wet || fly.inWater; }
  assert.ok(fly.x <= X(2.9) && !wet && !fly.dead, 'crossed the pool in the air');
  BB.Enemies.damage(fly, fly.armor.hp, g);
  g.update(STEP);
  assert.equal(fly.state, 'WALKING', 'popped past the pool it walks on');

  let splashes = 0;
  g.on('splash', () => { splashes++; });
  const over = g.spawnEnemy('puffer', 2, { x: X(4.5) });
  BB.Enemies.damage(over, over.armor.hp, g);
  g.update(STEP);
  assert.equal(over.state, 'DYING', 'popped over the pool it sinks');
  const bank = g.spawnEnemy('puffer', 2, { x: X(6.3) });
  BB.Enemies.damage(bank, bank.armor.hp, g);
  run(g, 5);
  assert.ok(bank.dead, 'popped before the pool it sinks on reaching it');
  assert.equal(splashes, 2);
});
