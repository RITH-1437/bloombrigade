/* Bloom Brigade: Loop 8 Pop Combo Streak & Bloom Fever tests. Run: node --test tests/ */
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

test('Combo & Bloom Fever: rapid pops build streak, ignite Fever at 12x, boost fire rate & bonus dew, and decay after window', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start();
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  const CB = BB.CFG.COMBO;

  const steps = [];
  let fevers = 0;
  g.on('comboStep', (d) => steps.push(d.count));
  g.on('feverStart', () => { fevers++; });

  // Double-kill idempotency check
  const first = g.spawnEnemy('gloomling', 2, { x: 800 });
  BB.Enemies.kill(first, g, 'test');
  BB.Enemies.kill(first, g, 'test');
  assert.equal(g.combo.count, 1, 'duplicate kill does not double-count combo');

  // Pop 11 more to hit 12x -> ignites Bloom Fever
  for (let i = 0; i < CB.FEVER_AT - 1; i++) {
    BB.Enemies.kill(g.spawnEnemy('gloomling', 2, { x: 800 }), g, 'test');
  }
  assert.equal(g.combo.count, CB.FEVER_AT);
  assert.deepEqual(steps, [5, 10]);
  assert.equal(fevers, 1);
  assert.ok(g.combo.feverT > 0);
  assert.equal(g.feverFireMult(), CB.FEVER_FIRE_MULT);

  // Pop during Fever awards +FEVER_POP_DEW
  const dewBefore = g.dew;
  BB.Enemies.kill(g.spawnEnemy('gloomling', 2, { x: 800 }), g, 'test');
  assert.equal(g.dew, dewBefore + CB.FEVER_POP_DEW);
  assert.equal(g.buildReport(true).maxCombo, CB.FEVER_AT + 1);

  // Idle past WINDOW resets combo count; idle past FEVER_TIME ends Fever
  for (let i = 0; i < Math.ceil((CB.FEVER_TIME + 0.5) * 60); i++) g.update(1 / 60);
  assert.equal(g.combo.count, 0);
  assert.equal(g.combo.feverT, 0);
  assert.equal(g.feverFireMult(), 1);

  // Restart resets best combo
  g.restart();
  assert.equal(g.combo.best, 0);
  assert.equal(g.stats.maxCombo, 0);
});

test('Combo Meta & Save: bestCombo counter, a-combo-20 achievement, and legacy save compatibility', () => {
  const BB = makeEnv();
  const legacy = BB.Save.sanitize({ version: 1, coins: 90 });
  assert.equal(legacy.counters.bestCombo, 0);

  const res = BB.Meta.applyReport({
    runId: 'combo-run-1', mode: 'campaign', stageId: 'c1', stageName: 'Green Lawn', level: 1,
    won: true, time: 60, wavesSurvived: 3, kills: 25, planted: 8, shoveled: 0,
    dewFromDewbloom: 100, sweepersUsed: 0, sproutsLost: 0, plantedTypes: {},
    maxCombo: 22, bossKills: { monarch: 0, eliteMonarch: 0 }
  });
  assert.equal(res.maxCombo, 22);
  assert.equal(BB.Save.data.counters.bestCombo, 22);
  assert.ok(BB.Save.data.achievements['a-combo-20'], '20x+ combo unlocks Chain reaction achievement');
});
