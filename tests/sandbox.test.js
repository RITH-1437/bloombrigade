/* Bloom Brigade: Loop 7 Garden Sandbox & Tactical Targeting Mode tests. Run: node --test tests/ */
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

test('Tactical Targeting: cycleTargetMode cycles front -> strong -> boss -> front and projectiles seek priority target', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start();
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};

  assert.equal(g.targetMode, 'front');
  assert.equal(g.cycleTargetMode(), 'strong');
  assert.equal(g.cycleTargetMode(), 'boss');
  assert.equal(g.cycleTargetMode(), 'front');

  // Spawn weak front gloomling at x=500 and tougher potted gloomling behind it at x=620
  const weak = g.spawnEnemy('gloomling', 2, { x: 500 });
  const strong = g.spawnEnemy('potted', 2, { x: 620 });
  const weakHp0 = weak.hp;
  const strongArmor0 = strong.armor.hp;

  // In 'strong' mode, projectile passes weak front foe and strikes strong foe behind it
  g.setTargetMode('strong');
  const p = g.spawnProjectile('seed', 2, 480, weak.y - 58, { damage: 20 });
  for (let i = 0; i < 30 && !p.dead; i++) g.update(1 / 60);
  assert.equal(p.dead, true);
  assert.equal(weak.hp, weakHp0, 'front weak foe was skipped in strong mode');
  assert.ok(strong.armor.hp < strongArmor0, 'strong foe behind was hit');

  // In 'boss' mode, boss is prioritized over non-boss foes in front
  const boss = g.spawnEnemy('monarch', 2, { x: 760 });
  g.setTargetMode('boss');
  g.update(1 / 60); // rebuild lanes
  assert.equal(g.priorityTarget(2, 0), boss, 'boss mode prioritizes Monarch');
});

test('Garden Sandbox: 9999 dew, 0.25s cooldowns, never auto-wins, spawn/clear/refill work', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  const opts = BB.Meta.sandboxStartOptions();
  assert.equal(opts.stageId, 'sandbox');
  assert.equal(BB.Meta.isStageUnlocked('sandbox'), true);

  g.start(opts);
  assert.equal(g.rules.mode, 'sandbox');
  assert.equal(g.dew, 9999);
  assert.equal(g.rules.defenders.pipPod.cooldown, 0.25);

  // Never auto-wins on empty board
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  assert.equal(g.state, 'PLAYING');

  // On-demand spawn
  let spawned = 0;
  g.on('sandboxSpawn', () => { spawned++; });
  const e = g.sandboxSpawn('potted', 2);
  assert.ok(e && e.row === 2);
  assert.equal(spawned, 1);

  // Refill dew & clear
  g.dew = 100;
  g.sandboxRefillDew();
  assert.equal(g.dew, 9999);

  g.sweepers[2].state = 'USED';
  g.sandboxClear();
  assert.equal(g.enemies.length, 0);
  assert.equal(g.sweepers[2].state, 'READY');
});

test('Garden Sandbox: zero-exploit isolation in BB.Meta.applyReport', () => {
  const BB = makeEnv();
  const coinsBefore = BB.Meta.coins();
  const res = BB.Meta.applyReport({
    runId: 'sb-run-1', mode: 'sandbox', stageId: 'sandbox', stageName: 'Garden Sandbox', level: 6,
    won: true, time: 90, wavesSurvived: 5, kills: 50, planted: 5, shoveled: 0,
    dewFromDewbloom: 500, sweepersUsed: 0, sproutsLost: 0, plantedTypes: {},
    bossKills: { monarch: 3, eliteMonarch: 2 }
  });
  assert.equal(res, null, 'sandbox reports are ignored by Meta');
  assert.equal(BB.Meta.coins(), coinsBefore, 'sandbox awards 0 coins');
  assert.equal(BB.Meta.runHistory().length, 0, 'sandbox does not pollute runHistory');
});
