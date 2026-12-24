/* Bloom Brigade: Loop 6 NG+ Ascension Tiers & hearthLamp Synergy Fix tests. Run: node --test tests/ */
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

test('Ascension: applyAscension clamps 0..5 and scales non-boss & boss stats + coin bonus', () => {
  const BB = makeEnv();
  const base = BB.Stages.buildRules('c6', BB.Save.data);
  const rules = BB.Stages.buildRules('c6', BB.Save.data);
  BB.Stages.applyAscension(rules, 99); // clamps to 5

  assert.equal(rules.ascension, 5);
  assert.equal(rules.ascensionBonus, 1.0);
  assert.equal(rules.enemies.gloomling.hp, Math.round(base.enemies.gloomling.hp * 1.75));
  assert.equal(rules.enemies.capped.armor.hp, Math.round(base.enemies.capped.armor.hp * 1.6));
  assert.equal(rules.enemies.monarch.hp, Math.round(base.enemies.monarch.hp * 1.75));
});

test('Ascension: game.start & restart preserve ascension; hearthLamp activates sunBramble synergy', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start({ stageId: 'c1', ascension: 3 });
  assert.equal(g.rules.ascension, 3);
  assert.equal(g.buildReport(true).ascension, 3);

  g.restart();
  assert.equal(g.rules.ascension, 3, 'restart preserves Ascension tier');

  // Verify hearthLamp audit fix activates sunBramble with adjacent brambleMat
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  g.dew = 9999;
  g.cards.brambleMat = { id: 'brambleMat', cost: 100, cooldownLeft: 0, cooldownTotal: 7.5 };
  g.cards.hearthLamp = { id: 'hearthLamp', cost: 50, cooldownLeft: 0, cooldownTotal: 7 };
  assert.ok(g.tryPlace(2, 3, 'brambleMat'));
  assert.ok(g.tryPlace(2, 4, 'hearthLamp'));
  assert.equal(g.hasSynergy('sunBramble'), true, 'hearthLamp activates sunBramble on adjacent brambleMat');
});

test('Ascension Meta & Save: bonus coins, ascensionBest, maxAscension, a-ascend-5, and merge', () => {
  const BB = makeEnv();
  const legacy = BB.Save.sanitize({ version: 1, coins: 100 });
  assert.equal(legacy.counters.maxAscension, 0);
  assert.deepEqual(Object.assign({}, legacy.ascensionClears), {});

  const opts = BB.Meta.startOptions('c1', { ascension: 5 });
  assert.equal(opts.ascension, 5);

  const res = BB.Meta.applyReport({
    runId: 'asc-run-1', mode: 'campaign', stageId: 'c1', stageName: 'Green Lawn', level: 1,
    won: true, time: 65, wavesSurvived: 3, kills: 12, planted: 6, shoveled: 0,
    dewFromDewbloom: 100, sweepersUsed: 0, sproutsLost: 0, plantedTypes: {},
    ascension: 5, ascensionBonus: 1.0, bossKills: { monarch: 0, eliteMonarch: 0 }
  });
  assert.ok(res);
  assert.equal(res.ascension, 5);
  assert.ok(res.breakdown.some((b) => /Ascension NG\+5 \(\+100%\)/.test(b.label) && b.coins > 0));
  assert.equal(BB.Save.data.counters.maxAscension, 5);
  assert.equal(BB.Save.data.ascensionClears.c1, 5);
  assert.ok(BB.Save.data.achievements['a-ascend-5'], 'NG+5 win unlocks Apex bloom');
  assert.equal(BB.Meta.stageList().find((s) => s.id === 'c1').ascensionBest, 5);

  const a = BB.Save.sanitize({ version: 1, ascensionClears: { c1: 2, c2: 4 } });
  const b = BB.Save.sanitize({ version: 1, ascensionClears: { c1: 5, c3: 1 } });
  const merged = BB.Save.merge(a, b);
  assert.deepEqual(Object.assign({}, merged.ascensionClears), { c1: 5, c2: 4, c3: 1 });
});
