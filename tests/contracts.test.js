/* Bloom Brigade: Loop 3 Challenge Contracts & Report Flags tests. Run: node --test tests/ */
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

test('Challenge Contracts: losses never complete contracts; wins evaluate all 6 contract rules accurately', () => {
  const BB = makeEnv();
  // A loss should never complete any contract
  const lossRes = BB.Meta.applyReport({
    runId: 'ct-loss-1', mode: 'campaign', stageId: 'c1', level: 1, won: false, time: 45,
    wavesSurvived: 2, kills: 5, planted: 4, shoveled: 0, dewFromDewbloom: 50, sweepersUsed: 0,
    sproutsLost: 0, plantedTypes: { pipPod: 4 }, isWater: true, isRoof: true,
    mutators: ['ironRoots', 'glassHouse'], mutatorBonus: 0.65, bossKills: { monarch: 0, eliteMonarch: 0 }
  });
  assert.equal(lossRes.completedContracts.length, 0);
  assert.equal(BB.Meta.contracts().some((c) => c.done), false);

  // Win a water stage with <=10 sprouts, no Ember Gourd, no guards used, 2+ mutators including glassHouse
  const win1 = BB.Meta.applyReport({
    runId: 'ct-win-1', mode: 'special', stageId: 's-pool', level: 4, won: true, time: 110,
    wavesSurvived: 5, kills: 24, planted: 9, shoveled: 0, dewFromDewbloom: 150, sweepersUsed: 0,
    sproutsLost: 1, plantedTypes: { dewbloom: 3, reedLancer: 6 }, isWater: true, isRoof: false,
    mutators: ['ironRoots', 'glassHouse'], mutatorBonus: 0.65, bossKills: { monarch: 0, eliteMonarch: 1 }
  });
  const doneIds1 = Array.from(win1.completedContracts, (c) => c.id).sort();
  assert.deepEqual(doneIds1, ['ct-minimal', 'ct-mutator-duo', 'ct-no-gourd', 'ct-no-guards', 'ct-water-dry']);

  // Win a rooftop stage without losing a sprout -> completes ct-roof-clean only (others already done)
  const win2 = BB.Meta.applyReport({
    runId: 'ct-win-2', mode: 'special', stageId: 's-roof', level: 5, won: true, time: 120,
    wavesSurvived: 5, kills: 30, planted: 14, shoveled: 0, dewFromDewbloom: 200, sweepersUsed: 0,
    sproutsLost: 0, plantedTypes: { planterPot: 6, pipPod: 6, emberGourd: 2 }, isWater: false, isRoof: true,
    mutators: [], mutatorBonus: 0, bossKills: { monarch: 0, eliteMonarch: 2 }
  });
  assert.deepEqual(Array.from(win2.completedContracts, (c) => c.id), ['ct-roof-clean']);
});

test('Challenge Contracts: claimContract pays coins atomically and refuses unknown/notDone/duplicate claims', () => {
  const BB = makeEnv();
  assert.equal(BB.Meta.claimContract('ct-does-not-exist').reason, 'unknown');
  assert.equal(BB.Meta.claimContract('ct-no-gourd').reason, 'notDone');

  BB.Meta.applyReport({
    runId: 'ct-claim-1', mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 60,
    wavesSurvived: 3, kills: 10, planted: 12, shoveled: 0, dewFromDewbloom: 100, sweepersUsed: 0,
    sproutsLost: 0, plantedTypes: { dewbloom: 4, pipPod: 8 }, isWater: false, isRoof: false,
    mutators: [], mutatorBonus: 0, bossKills: { monarch: 0, eliteMonarch: 0 }
  });

  const before = BB.Meta.coins();
  const claim = BB.Meta.claimContract('ct-no-gourd');
  assert.equal(claim.ok, true);
  assert.equal(claim.coins, 150);
  assert.equal(BB.Meta.coins(), before + 150);

  const dup = BB.Meta.claimContract('ct-no-gourd');
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'claimed');
  assert.equal(BB.Meta.coins(), before + 150, 'duplicate claim pays nothing');
});

test('Challenge Contracts: Save.sanitize backwards compatibility and Save.merge union-merge', () => {
  const BB = makeEnv();
  const oldSave = BB.Save.sanitize({ version: 1, coins: 120 });
  assert.deepEqual(Object.assign({}, oldSave.contracts), {});

  const a = BB.Save.sanitize({ version: 1, contracts: { 'ct-no-gourd': { done: true, claimed: false } } });
  const b = BB.Save.sanitize({ version: 1, contracts: { 'ct-no-gourd': { done: true, claimed: true }, 'ct-minimal': { done: true, claimed: false } } });
  const merged = BB.Save.merge(a, b);
  assert.equal(merged.contracts['ct-no-gourd'].done, true);
  assert.equal(merged.contracts['ct-no-gourd'].claimed, true);
  assert.equal(merged.contracts['ct-minimal'].done, true);
  assert.equal(merged.contracts['ct-minimal'].claimed, false);
});

test('Game.buildReport sets isWater and isRoof accurately for land, water, and rooftop stages', () => {
  const BB = makeEnv();
  const g = new BB.Game();

  g.start({ stageId: 'c1' });
  const rLand = g.buildReport(true);
  assert.equal(rLand.isWater, false);
  assert.equal(rLand.isRoof, false);

  g.start({ stageId: 's-pool' });
  const rWater = g.buildReport(true);
  assert.equal(rWater.isWater, true);
  assert.equal(rWater.isRoof, false);

  g.start({ stageId: 's-roof' });
  const rRoof = g.buildReport(true);
  assert.equal(rRoof.isWater, false);
  assert.equal(rRoof.isRoof, true);
});
