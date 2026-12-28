/* Bloom Brigade: Endless late-wave balance and the Endless loadout.
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, Math, performance });
ctx.window = ctx;
for (const f of ['util', 'config', 'progression', 'stages', 'challenges', 'entities/defenders', 'entities/enemies', 'entities/projectiles', 'game', 'save', 'meta']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, S = BB.Stages;
const rules = S.buildRules('endless', { unlockedSprouts: BB.CFG.CARD_ORDER.slice() });
const wave = (n) => S.endlessWave(n, rules);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg + ': ' + a + ' != ' + b);

test('Endless balance: waves 1-20 keep their original size, strength and pace', () => {
  for (let n = 1; n <= 20; n++) {
    const w = wave(n), flag = n % 5 === 0, elite = n % 10 === 0;
    const count = Math.floor(2 + 0.8 * n) + (elite ? 1 : 0); // the banner takes one of the places
    assert.equal(w.enemies.length, count, 'count at wave ' + n);
    near(w.mult.hp, 1 + 0.08 * (n - 1), 'hp at wave ' + n);
    near(w.mult.armor, 1 + 0.06 * (n - 1), 'armor at wave ' + n);
    near(w.mult.speed, 1 + 0.01 * (n - 1), 'speed at wave ' + n);
    near(w.stagger, flag ? Math.max(0.5, 1.1 - 0.015 * n) : Math.max(0.6, 2.2 - 0.05 * n), 'stagger at wave ' + n);
  }
});

test('Endless balance: waves 25-30 are harder than wave 20 but stay under the cap', () => {
  const w20 = wave(20);
  for (let n = 21; n <= 30; n++) {
    const w = wave(n), prev = wave(n - 1);
    assert.ok(w.mult.hp > prev.mult.hp && w.mult.armor > prev.mult.armor, 'still ramping at wave ' + n);
  }
  for (let n = 25; n <= 30; n++) {
    const w = wave(n);
    assert.ok(w.mult.hp > w20.mult.hp && w.mult.hp <= 2.85, 'hp at wave ' + n);
    assert.ok(w.mult.armor > w20.mult.armor && w.mult.armor <= 2.35, 'armor at wave ' + n);
    assert.ok(w.mult.speed <= 1.25, 'speed at wave ' + n);
    assert.ok(w.enemies.length <= 23, 'count at wave ' + n);
  }
  assert.ok(wave(30).boss && wave(30).flag && wave(30).enemies.includes('eliteMonarch'), 'wave 30 keeps its elite and flag');
  assert.ok(wave(25).flag, 'wave 25 keeps its flag');
});

test('Endless loadout: the run takes exactly the sprouts the player picked, including the newest ones', () => {
  const all = BB.CFG.CARD_ORDER.slice();
  const pick = ['dewbloom', 'stonecap', 'twinPod', 'prismLily', 'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom'];
  assert.deepEqual([...S.buildRules('endless', { unlockedSprouts: all, loadout: pick }).cardOrder], pick);

  // and through the picker: with every place taken, take one out and put another in
  BB.Save.load();
  BB.Save.data.unlockedSprouts = all.slice();
  assert.equal(BB.Meta.toggleLoadout('phoenixBloom').reason, 'full');
  assert.ok(BB.Meta.toggleLoadout('pipPod').ok);
  assert.ok(BB.Meta.toggleLoadout('phoenixBloom').ok);
  const g = new BB.Game();
  g.start({ stageId: 'endless' });
  assert.ok(g.rules.cardOrder.includes('phoenixBloom'));
  assert.ok(!g.rules.cardOrder.includes('pipPod'));
  assert.equal(g.rules.cardOrder.length, BB.CFG.LOADOUT_MAX);
});
