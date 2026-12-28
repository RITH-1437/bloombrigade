/* Bloom Brigade: special stages bought with coins. Run with: node --test tests/coin-stages.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load, validate } = require('../scripts/validate-stages.cjs');

const store = {};
const ctx = vm.createContext({ console, Math, Date, JSON,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } });
ctx.window = ctx;
for (const f of ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'expeditions', 'meta']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, P = BB.PROG;
const PRICES = { 's-vault': 400, 's-bazaar': 600, 's-gallery': 800 };
const priced = P.SPECIALS.filter((s) => s.price);
const fresh = (coins) => {
  const d = BB.Save.defaults();
  d.coins = coins;
  for (const s of P.CAMPAIGN) d.stageProgress.cleared[s.id] = true;
  return (BB.Save.data = d);
};
const copy = (o) => JSON.parse(JSON.stringify(o));

test('a priced stage is locked until bought, then playable, and the purchase survives a reload', () => {
  assert.deepEqual(Object.fromEntries(priced.map((s) => [s.id, s.price])), PRICES);
  const d = fresh(5000);
  for (const s of priced) {
    assert.equal(BB.Meta.isStageUnlocked(s.id), false, s.id);
    assert.equal(BB.Meta.stage(s.id).bought, false);
    assert.equal(BB.Meta.stage(s.id).price, s.price);
    assert.equal(BB.Meta.buyStage(s.id).ok, true, s.id);
    assert.equal(BB.Meta.isStageUnlocked(s.id), true, s.id);
    assert.equal(BB.Meta.stage(s.id).bought, true);
  }
  assert.equal(d.coins, 5000 - 1800);
  assert.equal(BB.Save.sanitize(copy(d)).boughtStages['s-vault'], true);
});

test('a purchase spends exactly the price, or is refused with a reason and spends nothing', () => {
  let d = fresh(399);
  assert.equal(BB.Meta.buyStage('s-vault').reason, 'coins');
  assert.equal(d.coins, 399);
  assert.equal(BB.Meta.isStageUnlocked('s-vault'), false);
  d.coins = 400;
  assert.equal(BB.Meta.buyStage('s-vault').coins, -400);
  assert.equal(d.coins, 0);
  d = fresh(5000);
  delete d.stageProgress.cleared.c20;
  assert.equal(BB.Meta.buyStage('s-vault').reason, 'locked');
  for (const id of ['s-dusk', 'c1', 'nope']) assert.equal(BB.Meta.buyStage(id).reason, 'unknown', id);
  assert.equal(d.coins, 5000);
});

test('a stage cannot be bought twice', () => {
  const d = fresh(2000);
  assert.equal(BB.Meta.buyStage('s-bazaar').ok, true);
  assert.equal(BB.Meta.buyStage('s-bazaar').reason, 'bought');
  assert.equal(d.coins, 1400);
});

test('cloud merge keeps a bought stage bought and does not charge for it again', () => {
  const stale = copy(fresh(1000));
  const d = fresh(1000);
  BB.Meta.buyStage('s-vault');
  const bought = copy(d);
  for (const m of [BB.Save.merge(bought, bought), BB.Save.merge(bought, BB.Save.merge(bought, bought))]) {
    assert.equal(m.boughtStages['s-vault'], true);
    assert.equal(m.coins, 600);
  }
  // an older copy from before the purchase must not refund it
  for (const m of [BB.Save.merge(bought, stale), BB.Save.merge(stale, bought)]) {
    assert.equal(m.boughtStages['s-vault'], true);
    assert.equal(m.coins, 600);
  }
  const bad = BB.Save.sanitize({ version: 1, boughtStages: { 's-vault': 1, 's-dusk': true, nope: true } });
  assert.deepEqual(Object.keys(bad.boughtStages), []);
  for (const v of [undefined, null, 5, 'x']) assert.deepEqual(Object.keys(BB.Save.sanitize({ boughtStages: v }).boughtStages), []);
});

test('cloud merge follows the side with more purchases, even though coins earned on the other side are lost', () => {
  const richer = copy(fresh(1500));
  const d = fresh(1000);
  BB.Meta.buyStage('s-vault');
  const bought = copy(d);
  for (const m of [BB.Save.merge(bought, richer), BB.Save.merge(richer, bought)]) {
    assert.equal(m.boughtStages['s-vault'], true);
    assert.equal(m.coins, 600);
  }
});

test('the three new stages pass the stage checks, and a bad price does not', () => {
  const B = load();
  assert.deepEqual(validate(B), []);
  B.PROG.SPECIALS.find((s) => s.id === 's-vault').price = -1;
  assert.match(validate(B).join('\n'), /s-vault: price/);
});
