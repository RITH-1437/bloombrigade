/* Bloom Brigade: Winter Festival (flag, Gloomlings, gift coins, stages, outfits).
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { validate } = require('../scripts/validate-stages.cjs');

global.window = global;
const ROOT = path.join(__dirname, '..');
const load = (f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });

if (!global.BB || !global.BB.Meta || !global.BB.PROG) {
  ['js/config.js', 'js/progression.js', 'js/util.js', 'js/save.js', 'js/stages.js', 'js/challenges.js', 'js/expeditions.js', 'js/meta.js', 'js/assets.js',
    'js/entities/projectiles.js', 'js/entities/defenders.js', 'js/entities/enemies.js', 'js/game.js'].forEach(load);
}
if (!global.BB.Winter) load('js/winter.js');

const BB = global.BB;
const C = BB.CFG;
const P = BB.PROG;
const EV = P.WINTER_EVENT;
const IDS = ['s-snowbound', 's-giftrun'];

function fresh() {
  const store = {};
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  BB.Meta.setClock(null);
  BB.Save.reset();
  BB.Meta.init();
}

function off(fn) {
  EV.active = false;
  try { fn(); } finally { EV.active = true; }
}

/** A canvas context that only counts what is drawn. */
function pen() {
  const calls = [];
  return new Proxy({ calls }, { get: (t, k) => (k in t ? t[k] : () => { calls.push(k); }), set: () => true });
}

function report(over) {
  return Object.assign({ runId: 'w-' + Math.random().toString(36).slice(2), mode: 'special', stageId: 's-giftrun', level: 4, won: false,
    time: 60, wavesSurvived: 2, kills: 0, planted: 0, shoveled: 0, dewFromDewbloom: 0, sweepersUsed: 0, sproutsLost: 0,
    plantedTypes: {}, popped: {}, bossKills: { monarch: 0, eliteMonarch: 0 } }, over || {});
}

test('winter: the two stages are listed on their own, and are validator-clean on and off', () => {
  fresh();
  assert.deepEqual(BB.Meta.eventStages().map((s) => s.id), IDS);
  assert.ok(!BB.Meta.stageList().some((s) => IDS.includes(s.id)), 'not in the normal stage list');
  assert.ok(!P.SPECIALS.some((s) => IDS.includes(s.id)));
  assert.deepEqual(validate(BB), []);
  off(() => assert.deepEqual(validate(BB), []));
  for (const id of IDS) assert.equal(BB.Stages.buildRules(id, BB.Save.data).stageId, id);
});

test('winter: active = false removes stages, Gloomlings, gift coins and cosmetics', () => {
  fresh();
  BB.Save.data.stageProgress.cleared.c1 = true;
  assert.ok(BB.Meta.isStageUnlocked('s-snowbound'));
  off(() => {
    assert.deepEqual(BB.Meta.eventStages(), []);
    for (const id of IDS) {
      assert.equal(BB.Stages.get(id), null);
      assert.equal(BB.Meta.isStageUnlocked(id), false);
    }
    assert.equal(BB.Meta.startOptions('s-snowbound'), null);
    assert.ok(!BB.Meta.museum().foes.some((f) => f.id === 'treeling' || f.id === 'giftling'));
    assert.equal(BB.Meta.applyReport(report({ popped: { giftling: 3 } })).coinsEarned, 0);
    const ctx = pen();
    assert.equal(BB.Winter.dress(ctx, 'dewbloom'), false);
    assert.equal(BB.Winter.carry(ctx, 'tree'), false);
    assert.equal(BB.Winter.snow(ctx, 1, false), 0);
    assert.equal(BB.Winter.hudTrim(ctx, 0, 0, 400), false);
    assert.deepEqual(ctx.calls, []);
  });
});

test('winter: Tree and Gift Gloomlings exist, and only the event stages send them', () => {
  const E = C.ENEMIES;
  assert.ok(E.treeling.hp > E.gloomling.hp && E.treeling.speed < E.gloomling.speed, 'tree carrier: sturdier and slower');
  assert.equal(E.treeling.carries, 'tree');
  assert.equal(E.giftling.carries, 'gift');
  assert.equal(E.giftling.coinReward, 5);
  const sends = (s) => s.waves.some((w) => w.enemies.includes('treeling') || w.enemies.includes('giftling'));
  assert.ok(EV.STAGES.every(sends));
  assert.ok(!P.CAMPAIGN.concat(P.SPECIALS).some(sends));
  assert.ok(!(P.ENDLESS.pool || []).some((x) => E[x.id].event));
  for (const s of EV.STAGES) {
    const most = s.waves.reduce((n, w) => n + w.enemies.filter((t) => t === 'giftling').length, 0) * E.giftling.coinReward;
    assert.ok(most <= EV.giftCoinCap, s.id + ': every present on the stage is paid');
  }
});

test('winter: popped presents pay coins with the match report, up to the cap', () => {
  fresh();
  const r = BB.Meta.applyReport(report({ popped: { giftling: 3, gloomling: 9 } }));
  assert.equal(r.coinsEarned, 15);
  assert.deepEqual(r.breakdown.filter((x) => /^Presents/.test(x.label)), [{ label: 'Presents x3', coins: 15 }]);
  const capped = BB.Meta.applyReport(report({ popped: { giftling: 1000 } }));
  assert.equal(capped.breakdown.find((x) => /^Presents/.test(x.label)).coins, EV.giftCoinCap);
});

test('winter: presents use up the daily paid-replay cap, then pay nothing', () => {
  fresh();
  const cap = P.REWARDS.replayDailyCap;
  const gifts = () => BB.Meta.applyReport(report({ popped: { giftling: 6 } }));
  for (let i = 0; i < cap; i++) assert.equal(gifts().coinsEarned, 30, 'paid run ' + (i + 1));
  const over = gifts();
  assert.equal(over.coinsEarned, 0);
  assert.deepEqual(over.breakdown, [{ label: 'Presents x6 (daily limit reached)', coins: 0 }]);
  assert.equal(BB.Meta.replaysLeft().left, 0);
});

test('winter: a paid replay clear with presents uses one slot, not two', () => {
  fresh();
  BB.Meta.applyReport(report({ won: true }));
  const before = BB.Meta.replaysLeft().left;
  const r = BB.Meta.applyReport(report({ won: true, popped: { giftling: 6 } }));
  assert.equal(r.breakdown.find((x) => /^Presents/.test(x.label)).coins, 30);
  assert.equal(BB.Meta.replaysLeft().left, before - 1);
});

test('winter: a popped Gift Gloomling reaches the report and shows its coins', () => {
  fresh();
  const g = new BB.Game();
  BB.Meta.attach(g);
  g.start({ stageId: 's-giftrun' });
  const e = g.spawnEnemy('giftling', 2);
  BB.Enemies.kill(e, g, 'test');
  assert.equal(g.buildReport(true).popped.giftling, 1);
  assert.ok(g.fx.some((f) => f.text === '+5 coins'));
});

test('winter: a clear is saved, survives the event being off, and counts towards no task or star total', () => {
  fresh();
  BB.Meta.applyReport(report({ stageId: 's-snowbound', won: true }));
  const saved = JSON.parse(JSON.stringify(BB.Save.data));
  assert.equal(saved.specialClears['s-snowbound'], 1);
  assert.ok(saved.stars['s-snowbound'] >= 1);
  off(() => {
    BB.Save.replace(saved);
    assert.equal(BB.Save.data.specialClears['s-snowbound'], 1);
    assert.equal(BB.Save.data.stars['s-snowbound'], saved.stars['s-snowbound']);
  });
  assert.equal(BB.Save.data.counters.specialsCleared, 0);
  assert.equal(BB.Stages.starTotal(BB.Save.data), 0);
});

test('winter: three sprouts wear an outfit, and no sprout number changed', () => {
  assert.deepEqual(EV.wear, { dewbloom: 'hat', frostThistle: 'hat', stonecap: 'scarf' });
  for (const id of Object.keys(C.DEFENDERS)) {
    const ctx = pen();
    assert.equal(BB.Winter.dress(ctx, id), id in EV.wear, id);
    assert.equal(ctx.calls.length > 0, id in EV.wear, id);
    assert.ok(!('wear' in C.DEFENDERS[id]), 'outfits are not sprout stats');
  }
  const d = C.DEFENDERS;
  assert.deepEqual([d.dewbloom.cost, d.dewbloom.hp, d.dewbloom.produceValue], [50, 300, 25]);
  assert.deepEqual([d.stonecap.cost, d.stonecap.hp, d.stonecap.cooldown], [50, 4000, 8]);
  assert.deepEqual([d.frostThistle.cost, d.frostThistle.hp, d.frostThistle.damage, d.frostThistle.fireInterval], [175, 300, 20, 1.45]);
});

test('winter: snow is capped, and stays still with reduced motion', () => {
  assert.equal(BB.Winter.snow(pen(), 3, false), BB.Winter.FLAKES);
  assert.ok(BB.Winter.FLAKES <= 80);
  assert.equal(BB.Winter.snow(pen(), 3, true), 0);
});

test('winter: the lawn lies under snow only while the event is on, never on roofs or the volcano', () => {
  const ctx = pen();
  assert.equal(BB.Winter.snowGround(ctx, null), C.ROWS * C.COLS);
  assert.ok(ctx.calls.includes('fillRect'));
  const none = pen();
  off(() => assert.equal(BB.Winter.snowGround(none, null), 0));
  assert.equal(BB.Winter.snowGround(none, { roof: true }), 0);
  assert.equal(BB.Winter.snowGround(none, { vents: {} }), 0);
  assert.deepEqual(none.calls, []);
});
