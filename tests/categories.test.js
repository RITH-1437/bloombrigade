/* Bloom Brigade: stage categories, campaign modifiers, the stage validator and the five recommended special stages. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load, validate } = require('../scripts/validate-stages.cjs');

const ctx = vm.createContext({ console, Math, performance });
ctx.window = ctx;
for (const f of ['util', 'config', 'progression', 'stages', 'challenges', 'entities/defenders', 'entities/enemies', 'entities/projectiles', 'game']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, STEP = 1 / 60;
const X = (c) => C.LAWN_X + c * C.TILE_W;
function game(stageId) { const g = new BB.Game(); g.start({ stageId, seed: 4 }); return g; }
function sendWave(g, index, enemies) { // makes wave `index` (1-based) the next one, due now
  g.rules.waves = g.rules.waves.map((w, i) => (i === index - 1 ? Object.assign({}, w, { enemies, stagger: 0 }) : Object.assign({}, w, { delay: 0, minGap: 0, enemies: ['gloomling'], boss: false })));
  g._resetWaves();
  const seen = [];
  for (let i = 0; i < 120 / STEP && g.wave.index < index; i++) { g.update(STEP); if (g.wave.index < index) g.enemies.forEach((e) => { e.dead = true; }); }
  for (const e of g.enemies) if (enemies.includes(e.type)) seen.push(e);
  return seen;
}

test('Validator: the shipped stage tables pass', () => assert.deepEqual(validate(load()), []));

test('Validator: catches duplicate ids, missing wave tiers, special rules in the campaign, gaps and lost ids', () => {
  const broken = (fn) => { const B = load(); fn(B.PROG, B); return validate(B).join('\n'); };
  assert.match(broken((p) => { p.SPECIALS[1].id = 's-dusk'; }), /s-dusk: duplicate stage id[^]*s-choke: shipped stage id is missing/);
  assert.match(broken((p) => { p.CAMPAIGN[4].waves.splice(1, 3); }), /c5: no mid wave/);
  assert.match(broken((p) => { p.CAMPAIGN[4].rules = { water: [[1, 1]] }; }), /c5: campaign stage has its own rules/);
  assert.match(broken((p) => { p.CAMPAIGN[4].modifierIds = ['pool']; }), /c5: modifier pool is not approved/);
  assert.match(broken((p) => { p.CAMPAIGN.splice(4, 1); }), /c6: campaign position 5/);
  assert.match(broken((p) => { p.CAMPAIGN[4].waves[0].enemies = Array(40).fill('potted'); }), /c5: waves must get harder/);
});

test('Categories: every stage is on exactly one page, and the Daily and Endless are sandbox', () => {
  const cat = (id) => BB.Stages.categoryOf(BB.Stages.get(id));
  for (const s of P.CAMPAIGN) assert.equal(cat(s.id), 'normal');
  for (const s of P.SPECIALS) assert.ok(['special', 'boss', 'challenge', 'expedition'].includes(cat(s.id)), s.id);
  for (const id of ['s-ambush', 's-eave', 's-eclipse', 's-twin', 's-critical']) assert.equal(cat(id), 'special', id);
  assert.equal(cat('s-gauntlet'), 'boss');
  assert.equal(cat('endless'), 'sandbox');
  assert.equal(BB.Stages.applyDaily(BB.Stages.buildRules('c3', null), 'fast').category, 'sandbox');
  assert.deepEqual([...P.CAMPAIGN.map((s, i) => i + 1).filter(BB.Stages.milestoneOf)], [1, 5, 10, 15, 20, 25, 30, 35]);
});

test('Campaign modifiers: merged in order into a copy, so the marsh stages play as before', () => {
  const r = BB.Stages.buildRules('c10', null);
  assert.equal(r.fog.fromCol, 4);
  assert.equal(r.lanesOpen.join(), 'true,true,true,true,false');
  assert.equal(BB.Stages.buildRules('c9', null).blocked.length, 3);
  const w = BB.Stages.buildRules('c11', null);
  assert.ok(w.dusk && w.fog.fromCol === 4 && w.skyDew.value === 15 && w.skyDew.min === 4.5);
  BB.Stages.rulesOf(BB.Stages.get('c9')).blocked.push([0, 0]);
  assert.equal(BB.Stages.buildRules('c9', null).blocked.length, 3, 'the table is untouched');
});

test('Pool Ambush: from wave 3 water walkers surface inside the pool; land Gloomlings never do', () => {
  let g = game('s-ambush'), far = X(6.5), alarms = 0;
  for (const e of sendWave(g, 2, ['paddler', 'skimmer'])) assert.ok(e.x > X(9), 'wave 2 still comes from the edge');
  g = game('s-ambush');
  g.on('ambush', () => { alarms++; });
  const got = sendWave(g, 3, ['paddler', 'skimmer', 'capped']);
  assert.equal(got.length, 3);
  for (const e of got) {
    if (e.type === 'capped') assert.ok(e.x > X(9));
    else assert.ok(Math.abs(e.x - far) < 5 && g.isWater(e.row, 6), e.type);
  }
  assert.equal(alarms, 1);
});

test('Eave & Chimney: walkers use the clear lanes, Puffballs and bosses take any lane', () => {
  const g = game('s-eave');
  for (const row of [1, 3]) {
    assert.equal(g.canEnterLane('gloomling', row), false);
    assert.equal(g.canEnterLane('puffer', row), true);
    assert.equal(g.canEnterLane('eliteMonarch', row), true);
    assert.equal(g.canEnterLane('gloomling', row, X(4)), true, 'past the last chimney');
  }
  const e = g.spawnEnemy('hopper', 1);
  assert.equal(e.type, 'hopper');
  assert.ok([0, 2, 4].includes(e.row));
  assert.equal(game('s-roof').canEnterLane('gloomling', 1), true, 'other roof stages are unchanged');
});

test('Eclipse Ration: the sky gives 16 drops and then stops, with one warning', () => {
  const g = game('s-eclipse');
  let sky = 0, dry = 0;
  g.on('dewSpawn', (d) => { if (d.sky) sky++; });
  g.on('skyDry', () => { dry++; });
  g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
  g._resetWaves();
  for (let i = 0; i < 180 / STEP; i++) { g.update(STEP); for (const p of g.pickups) g.tryCollectAt(p.x, p.y); }
  assert.equal(sky, g.rules.skyDew.total);
  assert.equal(sky, 16);
  assert.equal(dry, 1);
  g.start({ stageId: 's-eclipse' });
  assert.equal(g._skyDrops, 0, 'a restart refills the ration');
});

test('Twin Chokepoint and Critical Gauntlet: two lanes with a double boss finale; every kind of foe', () => {
  const twin = BB.Stages.get('s-twin');
  assert.equal(game('s-twin').rules.lanesOpen.filter(Boolean).length, 2);
  assert.equal(BB.Stages.bossList(twin).filter((b) => b.wave === 4).length, 2);
  const foes = new Set(BB.Stages.get('s-critical').waves.flatMap((w) => w.enemies));
  for (const id of ['capped', 'trotter', 'puffer', 'brute', 'monarch']) assert.ok(foes.has(id), id);
});
