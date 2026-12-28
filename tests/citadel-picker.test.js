/* Bloom Brigade: stages 25-30 let the player choose their sprouts, and their foes (not their bosses) are eased.
 * Run with: node --test tests/citadel-picker.test.js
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
const BB = ctx.BB, C = BB.CFG, P = BB.PROG;
const picked = P.CAMPAIGN.slice(24, 30), rest = P.CAMPAIGN.slice(0, 24);
const all = () => Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
const BASE = { c1: 200, c12: 464, c24: 752 }; // gloomling hp on origin/main b7917ba
const team = ['pipPod', 'twinPod', 'mirrorFern', 'solarVine', 'crystalThorn', 'gustDandelion', 'phoenixBloom', 'healingMoss'];

test('only stages 25-30 have a picker, and it starts on the authored eight', () => {
  assert.deepEqual([...P.CAMPAIGN.filter((s) => s.picker).map((s) => s.id)], ['c25', 'c26', 'c27', 'c28', 'c29', 'c30']);
  BB.Save.data = all();
  for (const s of picked) {
    assert.equal(s.sprouts.length, 8, s.id);
    assert.deepEqual([...BB.Stages.buildRules(s.id, BB.Save.data).cardOrder], [...s.sprouts], s.id);
    assert.deepEqual([...BB.Meta.stageTeam(s.id).ids], [...s.sprouts], s.id);
  }
  assert.equal(BB.Meta.stageTeam('c24'), null);
});

test('a chosen team is used, survives a reload and resets to the default', () => {
  BB.Save.data = all();
  const save = BB.Save.data;
  assert.equal(BB.Meta.toggleStageSprout('c25', 'pipPod').reason, 'full');
  for (const id of picked[0].sprouts) if (BB.Meta.stageTeam('c25').ids.length > 1) BB.Meta.toggleStageSprout('c25', id);
  assert.equal(BB.Meta.toggleStageSprout('c25', 'sunLance').reason, 'last');
  for (const id of team) assert.equal(BB.Meta.toggleStageSprout('c25', id).ok, id !== 'healingMoss', id);
  BB.Meta.toggleStageSprout('c25', 'sunLance');
  BB.Meta.toggleStageSprout('c25', 'healingMoss');
  const want = [...C.CARD_ORDER.filter((id) => team.includes(id))];
  assert.deepEqual([...BB.Stages.buildRules('c25', save).cardOrder], want);
  assert.deepEqual([...BB.Stages.buildRules('c26', save).cardOrder], [...picked[1].sprouts], 'the pick is per stage');
  assert.deepEqual([...BB.Save.sanitize(JSON.parse(JSON.stringify(save))).stageSprouts.c25], want);
  assert.deepEqual([...BB.Save.merge(BB.Save.defaults(), save).stageSprouts.c25], want);
  BB.Meta.resetStageSprouts('c25');
  assert.deepEqual([...BB.Stages.buildRules('c25', save).cardOrder], [...picked[0].sprouts]);
});

test('normalization drops unknown, locked and repeated sprouts, extra ones and other stages; old saves load', () => {
  const d = BB.Save.sanitize({ version: 1, unlockedSprouts: ['stonecap'], stageSprouts: {
    c25: ['hacked', 'lumenBulb', 'stonecap', 'stonecap'], c26: ['hacked'], c24: ['stonecap'], nope: ['stonecap'] } });
  assert.deepEqual(Object.keys(d.stageSprouts), ['c25']);
  assert.deepEqual([...d.stageSprouts.c25], ['stonecap']);
  assert.equal(BB.Save.sanitize({ version: 1, unlockedSprouts: [...C.CARD_ORDER], stageSprouts: { c30: [...C.CARD_ORDER] } }).stageSprouts.c30.length, 8);
  for (const bad of [undefined, null, 5, 'x', [], { c25: 'x' }]) assert.deepEqual(Object.keys(BB.Save.sanitize({ version: 1, stageSprouts: bad }).stageSprouts), []);
});

test('stages 25-27: foes that are not bosses have 0.8x hp and armor; bosses and waves are untouched', () => { // 28-30: citadel-ease.test.js
  for (const s of picked.slice(0, 3)) {
    const eased = BB.Stages.buildRules(s.id, null), ids = s.modifierIds;
    s.modifierIds = ids.filter((id) => id !== 'citadel-ease');
    const before = BB.Stages.buildRules(s.id, null);
    s.modifierIds = ids;
    assert.ok(ids.includes('citadel-ease'), s.id + ' is eased');
    for (const [id, e] of Object.entries(eased.enemies)) {
      const b = before.enemies[id], f = e.boss ? 1 : 0.8;
      assert.equal(e.hp, Math.round(b.hp * f), s.id + ' ' + id);
      if (e.armor) assert.equal(e.armor.hp, Math.round(b.armor.hp * f), s.id + ' ' + id + ' armor');
      assert.equal(e.speed, b.speed, s.id + ' ' + id + ' speed');
    }
    assert.deepEqual(JSON.parse(JSON.stringify(eased.waves)), JSON.parse(JSON.stringify(s.waves)));
  }
});

test('stages 1-24 keep their sprouts and foe stats, whatever the save holds', () => {
  const save = all();
  for (const s of rest) save.stageSprouts[s.id] = ['pipPod'];
  for (const s of rest) {
    const r = BB.Stages.buildRules(s.id, save);
    assert.deepEqual([...r.cardOrder], [...s.sprouts], s.id);
    assert.ok(!s.picker && !(s.modifierIds || []).includes('citadel-ease'), s.id);
  }
  for (const id of ['c1', 'c12', 'c24']) {
    const e = BB.Stages.buildRules(id, null).enemies.gloomling;
    assert.equal(e.hp, BASE[id], id);
  }
});
