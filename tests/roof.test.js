/* Bloom Brigade: Above-the-House (Rooftop) Stage, Planter Pot Mount & Chimney tests.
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

function freshRoofGame(stageId) {
  global.localStorage = makeStorage();
  BB.Save.reset();
  BB.Meta.init();
  BB.Save.data.unlockedSprouts = C.CARD_ORDER.slice();
  const g = new BB.Game();
  BB.Meta.attach(g);
  g.start({ stageId: stageId || 's-roof' });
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

test('Rooftop placement: normal sprouts require Planter Pot; Ember Gourd & Bramble Mat plant on bare shingles; Planter Pot refuses non-roof', () => {
  const g = freshRoofGame('s-roof');
  assert.equal(g.isRoof(), true);
  assert.ok(g.rules.cardOrder.includes('planterPot'));

  // Normal sprout on bare roof tile -> refused with 'roof', 0 dew spent
  const dew0 = g.dew;
  const chk = g.canPlace(0, 2, 'pipPod');
  assert.equal(chk.ok, false);
  assert.equal(chk.reason, 'roof');
  assert.equal(g.tryPlace(0, 2, 'pipPod'), false);
  assert.equal(g.dew, dew0);

  // Bramble Mat and Ember Gourd can plant directly on bare shingles
  assert.equal(g.tryPlace(0, 2, 'brambleMat'), true);
  assert.equal(g.tryPlace(2, 2, 'emberGourd'), true);

  // Planter Pot places into mounts and accepts ground sprouts on top
  assert.equal(g.tryPlace(0, 1, 'planterPot'), true);
  assert.ok(g.mountAt(0, 1));
  assert.equal(g.grid[0][1], null);
  assert.equal(g.tryPlace(0, 1, 'pipPod'), true);
  assert.equal(g.grid[0][1].mountedOn, g.mountAt(0, 1));

  // Planter Pot refuses non-roof stages ('notroof')
  const gLand = new BB.Game();
  gLand.start({ stageId: 'c1' });
  gLand.cards.planterPot = { id: 'planterPot', cost: 25, cooldownLeft: 0, cooldownTotal: 5 };
  gLand.dew = 500;
  assert.equal(gLand.canPlace(0, 0, 'planterPot').reason, 'notroof');
});

test('Rooftop chimneys, Hopper vaulting & boss slam safety on empty Planter Pot', () => {
  const g = freshRoofGame('s-roof'); // blocked chimneys: [1, 4], [3, 4], [2, 6]
  assert.equal(g.canPlace(1, 4, 'planterPot').reason, 'blocked');
  assert.equal(g.canPlace(1, 4, 'brambleMat').reason, 'blocked');

  // Boss slam skips empty Planter Pot and targets real sprout
  assert.equal(g.tryPlace(2, 3, 'planterPot'), true);
  g.cards.planterPot.cooldownLeft = 0;
  assert.equal(g.tryPlace(2, 1, 'planterPot'), true);
  assert.equal(g.tryPlace(2, 1, 'pipPod'), true);
  const boss = g.spawnEnemy('monarch', 2);
  boss.x = 900; boss.phase = 2; boss.slamT = 0.01; boss.speed = 0;
  let warn = null;
  g.on('bossSlamWarn', (e) => { if (!warn) warn = e; });
  for (let i = 0; i < 30 && !warn; i++) g.update(STEP);
  assert.ok(warn);
  assert.equal(warn.col, 1, 'boss slams potted Pip Pod, not empty Planter Pot');

  // Hopper vaults cleanly past chimney tile (1, 4)
  const hop = g.spawnEnemy('hopper', 1);
  hop.x = C.LAWN_X + 5.1 * C.TILE_W;
  hop.state = 'LEAPING';
  hop.leapT = 0.35;
  hop.leapFromX = hop.x;
  hop.leapToX = C.LAWN_X + 4.4 * C.TILE_W; // would land inside chimney col 4 without safeLeapLandingX
  for (let i = 0; i < 30; i++) g.update(STEP);
  assert.ok(hop.x < C.LAWN_X + 4 * C.TILE_W, 'Hopper clears chimney col 4 cleanly');
});

test('Rooftop shovel, Super Bloom refusal on empty pot, return-to-menu & save reload', () => {
  const g = freshRoofGame('s-chimney');
  assert.equal(g.rules.roof, true);
  assert.equal(g.rules.dusk, true);

  assert.equal(g.tryPlace(2, 2, 'planterPot'), true);
  g.superCharge = g.superNeed;
  assert.equal(g.canSuper(2, 2).reason, 'nosuper');

  assert.equal(g.tryPlace(2, 2, 'dewbloom'), true);
  assert.equal(g.tryShovel(2, 2), true);
  assert.equal(g.grid[2][2], null, 'potted Dewbloom removed');
  assert.ok(g.mountAt(2, 2), 'empty Planter Pot remains for reuse');
  assert.equal(g.tryShovel(2, 2), true);
  assert.equal(g.mountAt(2, 2), null, 'second shovel removes empty Planter Pot');

  // Return to menu cleans up without soft-lock
  g.toMenu();
  assert.equal(g.state, 'MENU');

  // Save reload preserves planterPot upgrade tier
  BB.Save.data.upgrades.planterPot = 3;
  BB.Save.write();
  assert.equal(BB.Save.load().upgrades.planterPot, 3);
});
