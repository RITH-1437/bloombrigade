/* Bloom Brigade: sprout picker toggle on fresh saves, and local/cloud merge of coins and seeds.
 * Run with: node --test tests/sync-fixes.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = {};
const ctx = vm.createContext({ console, Math, Date, JSON,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } });
ctx.window = ctx;
for (const f of ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'expeditions', 'meta']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB;
const c26 = BB.PROG.CAMPAIGN.find((s) => s.id === 'c26');
const pot = (crop) => ({ plantedAt: crop ? 1000 : null, crop: crop || null, stage: 0 });
const save = (over) => BB.Save.sanitize(Object.assign(BB.Save.defaults(), over));
const merged = (a, b) => [BB.Save.merge(a, b), BB.Save.merge(b, a)];

test('adding and removing on a fresh save changes only the chosen sprout', () => {
  for (const id of ['twinPod', 'dewbloom']) {
    BB.Save.data = BB.Save.defaults();
    assert.ok(c26.sprouts.includes(id));
    const want = [...c26.sprouts].filter((x) => x !== id).sort();
    assert.equal(BB.Meta.toggleStageSprout('c26', id).ok, true);
    assert.deepEqual([...BB.Meta.stageTeam('c26').ids].sort(), want);
    assert.ok(BB.Meta.stageTeam('c26').options.includes(id), 'can be picked again');
    const loaded = BB.Save.sanitize(JSON.parse(JSON.stringify(BB.Save.data)));
    assert.deepEqual([...BB.Stages.buildRules('c26', loaded).cardOrder].sort(), want);
    assert.equal(BB.Meta.toggleStageSprout('c26', id).ok, true);
    assert.deepEqual([...BB.Meta.stageTeam('c26').ids], [...c26.sprouts]);
    assert.equal(BB.Meta.stageTeam('c26').custom, false);
  }
});

test('merge does not hand back coins spent on an upgrade or a pot', () => {
  for (const spent of [{ coins: 200, upgrades: { pipPod: 1, dewbloom: 1 } }, // 300
    { coins: 200, coinGarden: { plots: [pot(), pot(), pot(), pot()], seeds: {} } }]) { // 300
    for (const m of merged(save(spent), save({ coins: 500 }))) {
      assert.equal(m.coins, 200);
      assert.equal(BB.Save.merge(m, save({ coins: 500 })).coins, 200, 'stable on the next sync');
    }
  }
});

test('merge does not hand back a planted seed', () => {
  const planted = save({ coinGarden: { plots: [pot('pipPod'), pot(), pot()], seeds: {} } });
  const stale = save({ coinGarden: { plots: [pot(), pot(), pot()], seeds: { pipPod: 1 } } });
  for (const m of merged(planted, stale)) {
    assert.equal(m.coinGarden.seeds.pipPod, undefined);
    assert.equal(m.coinGarden.plots[0].crop, 'pipPod');
  }
});

test('on equal purchase counts the larger balance is kept', () => {
  for (const m of merged(save({ coins: 200, upgrades: { pipPod: 1 } }), save({ coins: 500, upgrades: { pipPod: 1 } }))) assert.equal(m.coins, 500);
});
