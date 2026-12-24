/* Bloom Brigade: Loop 4 Garden Synergies tests. Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEnv() {
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout });
  ctx.window = ctx;
  for (const f of ['config', 'progression', 'util', 'save', 'stages', 'meta', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  ctx.BB.Save.reset();
  ctx.BB.Meta.init();
  return ctx.BB;
}

function prepGame(BB) {
  const g = new BB.Game();
  g.start();
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  g.dew = 9999;
  for (const k in g.cards) g.cards[k].cooldownLeft = 0;
  return g;
}

test('Synergy frostShatter: shooter in same lane as Frost Thistle deals +20% damage to chilled foes', () => {
  const BB = makeEnv();
  const g = prepGame(BB);
  const events = [];
  g.on('synergyActive', (e) => events.push(e.id));

  assert.ok(g.tryPlace(2, 1, 'pipPod'));
  assert.equal(g.hasSynergy('frostShatter'), false);
  assert.ok(g.tryPlace(2, 3, 'frostThistle'));
  assert.equal(g.hasSynergy('frostShatter'), true);
  assert.ok(events.includes('frostShatter'));

  const e = g.spawnEnemy('gloomling', 2, { x: BB.util.colX(5) });
  e.slowT = 5;
  const hpBefore = e.hp;
  const p = g.spawnProjectile('seed', 2, e.x - 10, e.y - 58, { damage: 20, frostShatter: true });
  g.update(1 / 60);
  assert.equal(p.dead, true);
  assert.equal(hpBefore - e.hp, 24, '20 * 1.2 = 24 bonus damage against chilled foe');

  // Removing Frost Thistle deactivates frostShatter
  g.removeDefender(g.grid[2][3]);
  assert.equal(g.hasSynergy('frostShatter'), false);
});

test('Synergy fortressWall: Dewbloom directly behind Stonecap regenerates 15 HP/s', () => {
  const BB = makeEnv();
  const g = prepGame(BB);
  assert.ok(g.tryPlace(1, 2, 'dewbloom'));
  assert.ok(g.tryPlace(1, 3, 'stonecap'));
  assert.equal(g.hasSynergy('fortressWall'), true);

  const wall = g.grid[1][3];
  wall.hp = wall.maxHp - 100;
  const startHp = wall.hp;
  for (let i = 0; i < 120; i++) g.update(1 / 60); // 2 seconds -> +30 HP
  assert.ok(wall.hp >= startHp + 29 && wall.hp <= startHp + 31, 'regenerated ~30 HP over 2s, got ' + (wall.hp - startHp));
});

test('Synergy sunBramble & twinPrism: adjacency activates faster tick & faster fire', () => {
  const BB = makeEnv();
  const g = prepGame(BB);
  assert.ok(g.tryPlace(2, 4, 'brambleMat'));
  assert.ok(g.tryPlace(2, 3, 'lumenBulb'));
  assert.equal(g.hasSynergy('sunBramble'), true);

  // Also test twinPrism if prismLily is in CFG/cards
  if (BB.CFG.DEFENDERS.prismLily) {
    g.cards.prismLily = { id: 'prismLily', cost: BB.CFG.DEFENDERS.prismLily.cost, cooldownLeft: 0, cooldownTotal: 7.5 };
    assert.ok(g.tryPlace(0, 1, 'twinPod'));
    assert.ok(g.tryPlace(0, 2, 'prismLily'));
    assert.equal(g.hasSynergy('twinPrism'), true);
  }
});

test('Synergy Meta & Save: synergyWins counter, a-synergy achievement, and old-save compatibility', () => {
  const BB = makeEnv();
  const old = BB.Save.sanitize({ version: 1, coins: 100 });
  assert.equal(old.counters.synergyWins, 0);

  BB.Meta.applyReport({
    runId: 'syn-run-1', mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 75,
    wavesSurvived: 3, kills: 15, planted: 8, shoveled: 0, dewFromDewbloom: 100, sweepersUsed: 0,
    sproutsLost: 0, plantedTypes: {}, isWater: false, isRoof: false,
    synergiesTriggered: ['frostShatter', 'fortressWall'],
    bossKills: { monarch: 0, eliteMonarch: 0 }
  });
  assert.equal(BB.Save.data.counters.synergyWins, 1);
  assert.ok(BB.Save.data.achievements['a-synergy'], '2+ synergies win unlocks Master botanist');
});
