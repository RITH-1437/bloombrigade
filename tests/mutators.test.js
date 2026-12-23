/* Bloom Brigade: Loop 1 Mutator Runs & Boss Slam Guard tests. Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEnv() {
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout });
  ctx.window = ctx;
  for (const f of ['config', 'progression', 'util', 'save', 'stages', 'meta', 'challenges', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  ctx.BB.Save.reset();
  ctx.BB.Meta.init();
  return ctx.BB;
}

test('Mutators: applyMutators validates, deduplicates, scales non-bosses, and sets bonus/flags', () => {
  const BB = makeEnv();
  const base = BB.Stages.buildRules('c6', BB.Save.data);
  const baseGloomHp = base.enemies.gloomling.hp;
  const baseGloomSpd = base.enemies.gloomling.speed;
  const baseCapArmor = base.enemies.capped.armor.hp;
  const baseMonarchHp = base.enemies.monarch.hp;
  const baseSkyMin = base.skyDew.min;

  const rules = BB.Stages.buildRules('c6', BB.Save.data);
  BB.Stages.applyMutators(rules, ['ironRoots', 'swiftStride', 'ironRoots', 'unknownMod', 'scarceSky', 'glassHouse', 'overbloom']);

  assert.deepEqual(Array.from(rules.mutators), ['ironRoots', 'swiftStride', 'scarceSky', 'glassHouse', 'overbloom']);
  assert.equal(rules.mutatorBonus, 1.4);
  assert.equal(rules.enemies.gloomling.hp, Math.round(baseGloomHp * 1.3));
  assert.equal(rules.enemies.capped.armor.hp, Math.round(baseCapArmor * 1.3));
  assert.ok(Math.abs(rules.enemies.gloomling.speed - baseGloomSpd * 1.2) < 1e-6);
  assert.equal(rules.enemies.monarch.hp, baseMonarchHp, 'bosses are not scaled by ironRoots');
  assert.ok(Math.abs(rules.skyDew.min - baseSkyMin * 1.5) < 1e-6);
  assert.equal(rules.noGuards, true);
  assert.equal(rules.wildWeather, true);
});

test('Mutators: glassHouse disables all house guards and first breach loses immediately', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start({ stageId: 'c1', mutators: ['glassHouse'] });
  assert.equal(g.guardsLeft(), 0);
  for (let r = 0; r < BB.CFG.ROWS; r++) assert.equal(g.guardState(r), 'LOST');

  const e = g.spawnEnemy('gloomling', 2, { x: BB.CFG.HOUSE_X - 5 });
  g.update(1 / 60);
  assert.equal(g.state, 'LOST');
  assert.equal(g.lostRow, 2);
  assert.ok(e);
});

test('Mutators: overbloom enables faster weather on Stage 1; restart preserves mutators; toMenu clears them', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start({ stageId: 'c1', mutators: ['overbloom', 'ironRoots'] });
  assert.deepEqual(Array.from(g.rules.mutators), ['overbloom', 'ironRoots']);
  assert.equal(g.rules.wildWeather, true);

  let warned = false;
  g.on('weatherWarn', () => { warned = true; });
  g._updateWaves = () => {};
  for (let i = 0; i < 60 * 22; i++) g.update(1 / 60);
  assert.equal(warned, true, 'Wild Weather triggers on Stage 1 within 22s');

  g.restart();
  assert.deepEqual(Array.from(g.rules.mutators), ['overbloom', 'ironRoots'], 'restart preserves active mutators');

  g.toMenu();
  assert.deepEqual(Array.from(g.rules.mutators), [], 'toMenu resets to clean classic rules');
});

test('Mutators: Meta pays stacking coin bonus, tracks mutatorWins/mutatorClears, and grants a-mutator-3', () => {
  const BB = makeEnv();
  const opts = BB.Meta.startOptions('c1', { mutators: ['ironRoots', 'swiftStride', 'glassHouse'] });
  assert.deepEqual(opts.mutators, ['ironRoots', 'swiftStride', 'glassHouse']);

  const res = BB.Meta.applyReport({
    runId: 'mut-run-1', mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 60,
    wavesSurvived: 3, kills: 10, planted: 5, shoveled: 0, dewFromDewbloom: 100, sweepersUsed: 0,
    sproutsLost: 0, bossKills: { monarch: 0, eliteMonarch: 0 },
    mutators: ['ironRoots', 'swiftStride', 'glassHouse'], mutatorBonus: 0.9
  });
  assert.ok(res);
  assert.deepEqual(res.mutators, ['ironRoots', 'swiftStride', 'glassHouse']);
  assert.equal(res.mutatorBonus, 0.9);
  assert.ok(res.breakdown.some((b) => /Mutators \(\+90%\)/.test(b.label) && b.coins > 0), 'breakdown includes mutator bonus');
  assert.equal(BB.Save.data.counters.mutatorWins, 1);
  assert.equal(BB.Save.data.mutatorClears.c1, 3);
  assert.ok(BB.Save.data.achievements['a-mutator-3'], '3+ mutators win unlocks Wild gardener achievement');

  const c1 = BB.Meta.stageList().find((s) => s.id === 'c1');
  assert.equal(c1.mutatorBest, 3);
});

test('Save compatibility: old saves without mutatorClears or mutatorWins load cleanly', () => {
  const BB = makeEnv();
  const clean = BB.Save.sanitize({ version: 1, coins: 250, counters: { monarchKills: 2 } });
  assert.equal(clean.coins, 250);
  assert.equal(clean.counters.monarchKills, 2);
  assert.equal(clean.counters.mutatorWins, 0);
  assert.deepEqual(Object.assign({}, clean.mutatorClears), {});
});

test('Boss audit fix: landSlam skips phased-out/untargetable sprouts and boss kill clears active slam', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start({ stageId: 'c6' });
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  g.dew = 9999;
  g.cards.dewbloom.cooldownLeft = 0;
  assert.ok(g.tryPlace(2, 4, 'dewbloom'));
  const d = g.grid[2][4];

  const boss = g.spawnEnemy('monarch', 2, { x: BB.util.colX(6) });
  boss.phase = 2;
  boss.slam = { row: 2, col: 4, x: d.x, y: d.y, t: 0.05 };
  d.state = 'PHASED_OUT';
  d.phaseLeft = 3;
  d.untargetable = true;

  for (let i = 0; i < 10; i++) g.update(1 / 60);
  assert.equal(d.dead, false, 'phased-out sprout survives boss slam');

  boss.slam = { row: 2, col: 4, x: d.x, y: d.y, t: 0.5 };
  BB.Enemies.kill(boss, g, 'test');
  assert.equal(boss.slam, null, 'boss death clears pending slam state');
});
