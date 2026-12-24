/* Bloom Brigade: Expeditions (js/expeditions.js): five goals, how each is won and lost, their rewards and their saves.
 * Run with: node --test tests/expeditions.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = {};
const ctx = vm.createContext({ console, Math, performance, Date, JSON,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } });
ctx.window = ctx;
for (const f of ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'expeditions', 'meta', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, STEP = C.SIM_STEP, X = (c) => BB.util.colX(c);

/** A match whose only wave never comes, with every sprout on the bar. */
const EXP = P.SPECIALS.filter((s) => BB.Stages.categoryOf(s) === 'expedition');

/** An Expedition whose waves never come; opts.waves: keep them. */
function start(kind, opts = {}) {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
  const g = new BB.Game(), log = {};
  const on = (evt) => g.on(evt, (d) => { (log[evt] = log[evt] || []).push(d); });
  ['crystalLit', 'crystalDim', 'crystalAwake', 'guardianBurst', 'riftOpen', 'riftClose', 'riftGreat', 'warp', 'cropRipe', 'cropPick', 'cropEaten', 'timeRewind',
    'win', 'lose', 'matchEnd', 'denied', 'laneShift', 'bossSpawn', 'waveStart'].forEach(on);
  g.start({ stageId: 's-' + kind, seed: opts.seed || 5, difficulty: opts.difficulty });
  if (!opts.waves) {
    g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
    g.rules.objective.repeat = { from: 0, hp: 0 };
    if (g.ex.waves) g.ex.waves.forEach((w) => { w.delay = 1e9; });
  }
  C.CARD_ORDER.forEach((id) => { g.cards[id] = g.cards[id] || { cooldownLeft: 0 }; });
  return { g, log, o: g.rules.objective, ex: g.ex };
}
function put(g, row, col, id) { g.dew = 9999; g.cards[id].cooldownLeft = 0; assert.equal(g.tryPlace(row, col, id), true, `${id} at ${row},${col}`); return g.defenderAt(row, col); }
function run(g, s) { for (let i = 0; i < s / STEP && g.state === 'PLAYING'; i++) g.update(STEP); }
function foe(g, type, row, col, speed = 0) { const e = g.spawnEnemy(type, row, { x: X(col) }); e.speed = speed; return e; }

test('five Expeditions, each with its own kind of goal, a lent sprout and a form to grow', () => {
  assert.deepEqual([...EXP].map((s) => s.type).sort(), [...BB.Expeditions.KINDS].sort());
  for (const s of EXP) {
    const r = BB.Stages.buildRules(s.id, BB.Save.defaults());
    assert.equal(r.objective.kind, s.type);
    assert.equal(r.theme, s.type);
    assert.ok(r.cardOrder.includes(s.rules.give[0]), s.id + ' lends its sprout to a new save');
    const form = P.FORMS.find((f) => f.unlock.stage === s.id);
    assert.equal(form.sprout, s.rules.give[0]);
  }
  assert.equal(BB.Stages.buildRules('c5', null).objective, null, 'other stages have no goal');
});

test('stages without a goal carry no Expedition state', () => {
  const g = new BB.Game();
  g.start({ stageId: 'c5', seed: 1 });
  assert.equal(g.ex, null);
  g.start({ stageId: 's-rift', seed: 1 }); assert.ok(g.ex);
  g.toMenu(); assert.equal(g.ex, null);
});

test('waves go on past the list, tougher each time, and the boss comes only once', () => {
  const { g } = start('guardian', { waves: true }), n = g.rules.waves.length;
  assert.equal(g.wave.total, Infinity);
  assert.ok(g._waveAt(n - 1).enemies.includes('eliteMonarch'));
  const a = g._waveAt(n), b = g._waveAt(n + 1), later = g._waveAt(n + 2);
  assert.ok(a.mult.hp > 1 && b.mult.hp > a.mult.hp);
  assert.ok(![...later.enemies].includes('eliteMonarch'), 'no second boss');
  assert.ok(!later.final);
});

/* ---------------------------------------------------------------- Crystal Garden */

test('Crystal Garden: a shooter wakes the crystal in its lane without any Gloomling around', () => {
  const { g, log, ex } = start('crystal'), c = ex.crystals[0];
  put(g, c.row, 1, 'twinPod');
  run(g, 5);
  assert.ok(c.charge > 0);
  assert.equal(ex.crystals[1].charge, 0, 'other lanes stay dark');
  c.charge = 0.99; run(g, 3);
  assert.equal(c.lit, true); assert.equal(log.crystalLit.length, 1);
});

test('Crystal Garden: a lit crystal splits seeds into the lanes beside it, once per seed', () => {
  const { g, ex } = start('crystal'), c = ex.crystals[1];
  c.charge = 1; c.lit = true;
  const up = foe(g, 'potted', c.row - 1, 8), mid = foe(g, 'potted', c.row, 8), far = foe(g, 'potted', c.row - 2, 8);
  put(g, c.row, 1, 'pipPod');
  run(g, 8);
  const lost = (e) => e.armor.maxHp - e.armor.hp + e.maxHp - e.hp;
  assert.ok(lost(mid) > lost(up) && lost(up) > 0); assert.equal(lost(far), 0);
});

test('Crystal Garden: Gloomlings on the tile drain it, Crystal Gloomlings twice as fast, and it goes dark', () => {
  const { g, ex, log } = start('crystal'), [a, b] = ex.crystals;
  a.charge = b.charge = 1; a.lit = b.lit = true;
  foe(g, 'gloomling', a.row, a.col); foe(g, 'crystalling', b.row, b.col);
  run(g, 4);
  assert.ok(Math.abs((1 - b.charge) - 2 * (1 - a.charge)) < 0.02);
  run(g, 14);
  assert.equal(b.lit, false); assert.ok(log.crystalDim.length >= 1);
});

test('Crystal Garden: won by holding the light, lost at nightfall', () => {
  const { g, ex, o, log } = start('crystal');
  ex.crystals.forEach((c) => { c.charge = 1; c.lit = true; });
  run(g, 1);
  assert.equal(log.crystalAwake.length, 1); assert.ok(g.enemies.length + g._wd.queue.length >= o.swarm.length, 'the last swarm is on its way');
  g._wd.queue.length = 0; g.enemies.length = 0;
  for (let i = 0; i < 40 && g.state === 'PLAYING'; i++) { run(g, 1); g._wd.queue.length = 0; g.enemies.forEach((e) => { e.dead = true; }); }
  assert.equal(g.state, 'WON'); assert.ok(ex.held >= o.hold);
  const s = start('crystal'); s.ex.t = s.o.limit - 1; run(s.g, 2);
  assert.equal(s.g.state, 'LOST'); assert.equal(s.g.loseReason, 'nightfall'); assert.equal(s.log.lose[0].row, -1);
  assert.equal(s.log.matchEnd[0].report.won, false);
});

test('goal tiles take no sprout', () => {
  const { g, log } = start('crystal');
  g.dew = 999;
  assert.equal(g.tryPlace(0, 5, 'pipPod'), false); assert.equal(log.denied[0].reason, 'taken');
});

/* ---------------------------------------------------------------- Guardian Bloom */

test('Guardian Bloom: every pop feeds it, a quarter grown it heals itself and hurts what is near', () => {
  const { g, ex, o, log } = start('guardian'), d = ex.guardian;
  assert.equal(g.defenderAt(d.row, d.col), d);
  d.hp = 500;
  const near = foe(g, 'potted', d.row, d.col + 2), far = foe(g, 'potted', d.row, 8);
  ex.grown = o.need * 0.25 - 1;
  BB.Enemies.kill(foe(g, 'gloomling', 0, 8), g, 'projectile');
  assert.equal(ex.bursts, 1); assert.equal(log.guardianBurst.length, 1);
  assert.ok(d.hp > 500);
  assert.ok(near.hp + near.armor.hp < near.maxHp + near.armor.maxHp); assert.equal(far.armor.hp, far.armor.maxHp);
});

test('Guardian Bloom: cannot be dug up, can be super bloomed, can be bitten, and losing it loses the stage', () => {
  const { g, ex, o, log } = start('guardian'), d = ex.guardian;
  assert.equal(g.tryShovel(d.row, d.col), false); assert.equal(log.denied[0].reason, 'guardian');
  g.superCharge = g.superNeed; assert.equal(g.trySuper(d.row, d.col), true); assert.equal(ex.grown, o.superUnits);
  const e = foe(g, 'gloomling', d.row, d.col); e.x = d.x + 20;
  run(g, 4); assert.ok(d.hp < d.maxHp, 'bitten');
  d.hp = 1; run(g, 4);
  assert.equal(g.state, 'LOST'); assert.equal(g.loseReason, 'guardian');
});

test('Guardian Bloom: its scent draws some Gloomlings from the lanes beside it, never from further away', () => {
  const { g, ex, log } = start('guardian'), d = ex.guardian;
  const near = [], far = [];
  for (let i = 0; i < 16; i++) { near.push(foe(g, 'gloomling', d.row - 1, d.col + 1.4)); far.push(foe(g, 'gloomling', d.row + 2, d.col + 1.4)); }
  run(g, 0.2);
  const came = near.filter((e) => e.row === d.row).length;
  assert.ok(came > 2 && came < 14, came + ' of 16'); assert.ok(far.every((e) => e.row === d.row + 2));
  assert.equal(log.laneShift.length, came);
});

test('Guardian Bloom: full bloom wins and drives the rest off without counting a boss as beaten', () => {
  const { g, ex, o } = start('guardian');
  foe(g, 'eliteMonarch', 0, 8); ex.grown = o.need; run(g, 0.1);
  assert.equal(g.state, 'WON'); assert.equal(g.stats.bossKills.eliteMonarch, 0);
  assert.ok(g.enemies.every((e) => e.state === 'DYING'));
});

/* ---------------------------------------------------------------- Rift Dimension */

test('Rift Dimension: rifts open on free tiles, let Gloomlings out, and seeds close them for dew', () => {
  const { g, ex, o, log } = start('rift');
  run(g, o.first + 0.2);
  const r = ex.rifts[0];
  assert.ok(r && r.col >= o.cols[0] && r.col <= o.cols[1]);
  assert.equal(g._tileCheck(r.row, r.col, 'pipPod', g._defStats('pipPod')).reason, 'taken');
  run(g, o.warm + 0.2); assert.equal(g.enemies.length, 1); assert.equal(g.enemies[0].row, r.row);
  g.enemies.length = 0; put(g, r.row, 1, 'twinPod'); r.hp = 60;
  run(g, 6);
  assert.equal(ex.closed, 1); assert.equal(log.riftClose.length, 1); assert.ok(g.pickups.length + g.stats.dewCollected > 0);
});

test('Rift Dimension: an Ember Gourd closes the rifts in its blast; a Gloomling stepping in comes out of another one', () => {
  const { g, ex, log } = start('rift'), K = (row, col) => ({ row, col, x: X(col), y: BB.util.rowY(row), hp: 300, maxHp: 300, age: 1, hitT: 0, spawnT: 1e9 });
  ex.rifts.push(K(1, 6), K(4, 8)); ex.nextT = 1e9;
  const e = foe(g, 'gloomling', 1, 6, 1); e.x += 2;
  run(g, 0.2);
  assert.equal(e.row, 4); assert.ok(e.x > X(7)); assert.equal(log.warp.length, 1);
  run(g, 1); assert.equal(log.warp.length, 1, 'once per Gloomling');
  put(g, 2, 6, 'emberGourd'); run(g, 3);
  assert.equal(ex.closed, 1); assert.deepEqual([...ex.rifts].map((r) => r.row), [4]);
});

test('Rift Dimension: the last rift is the great one with a boss; sealing it wins; five open rifts tear the garden', () => {
  const { g, ex, o, log } = start('rift');
  ex.closed = o.need - 1; ex.nextT = 0.1; run(g, 0.3);
  assert.equal(log.riftGreat.length, 1); assert.equal(ex.rifts[0].maxHp, o.hp * o.great); assert.equal(log.bossSpawn[0].enemy.type, 'eliteMonarch');
  run(g, o.every * 1.5); assert.equal(ex.rifts.length, 1, 'nothing opens beside it');
  ex.rifts[0].hp = 0.5; BB.Expeditions.onBlast(g, ex.rifts[0].row, ex.rifts[0].col, 1, 1, 100); run(g, 0.1);
  assert.equal(g.state, 'WON');
  const s = start('rift');
  for (let i = 0; i < s.o.max; i++) s.ex.rifts.push({ row: i, col: 8, x: X(8), y: 0, hp: 9, maxHp: 9, age: 1, hitT: 0, spawnT: 1e9 });
  run(s.g, s.o.strain + 0.5);
  assert.equal(s.g.state, 'LOST'); assert.equal(s.g.loseReason, 'rifts');
});

/* ---------------------------------------------------------------- Harvest Defense */

test('Harvest Defense: crops ripen, turn to gold, and only a tap picks them (passing over does not)', () => {
  const { g, ex, o, log } = start('harvest'), b = ex.beds[0], y = b.y - 40;
  assert.equal(g.tryCollectAt(b.x, y), false, 'nothing to pick yet');
  run(g, o.grow[0] + o.grow[1] + 0.2); assert.equal(b.stage, 2);
  assert.equal(g.tryCollectAt(b.x, y, true), false); assert.equal(b.stage, 2);
  g.pickups.length = 0; const dew = g.dew;
  assert.equal(g.tryCollectAt(b.x, y), true); assert.equal(ex.picked, 1); assert.equal(g.dew, dew + o.dew); assert.equal(b.stage, 0);
  const b2 = ex.beds[1]; b2.stage = 3; g.pickups.length = 0;
  g.tryCollectAt(b2.x, b2.y - 40); assert.equal(ex.picked, 1 + o.golden); assert.equal(log.cropPick.length, 2);
});

test('Harvest Defense: a Gloomling stops to eat the crop, and picking it first saves it', () => {
  const { g, ex, o, log } = start('harvest'), b = ex.beds[1]; b.stage = 2;
  const e = foe(g, 'gloomling', b.row, b.col, 20), x = e.x;
  run(g, 1); assert.equal(b.eater, e); assert.ok(x - e.x < 2, 'it stands still');
  run(g, o.eatTime); assert.equal(b.stage, 0); assert.equal(log.cropEaten.length, 1);
  run(g, 1); assert.ok(e.x < x - 10, 'and walks on');
});

test('Harvest Defense: the quota wins at once, sunset loses; auto-collect takes golden and threatened crops only', () => {
  const { g, ex, o } = start('harvest');
  ex.picked = o.quota - 1; ex.beds[0].stage = 2; BB.Expeditions.auto(g); assert.equal(ex.picked, o.quota - 1, 'left to turn golden');
  ex.beds[0].stage = 3; BB.Expeditions.auto(g); run(g, 0.1); assert.equal(g.state, 'WON');
  const s = start('harvest'); s.ex.t = s.o.limit; run(s.g, 0.1);
  assert.equal(s.g.loseReason, 'sunset');
});

/* ---------------------------------------------------------------- Time Garden */

test('Time Garden: the rewind clears the lawn, gives guards and dew back, and replays plantings as echoes', () => {
  const { g, ex, o, log } = start('time');
  put(g, 0, 1, 'pipPod'); run(g, 5); put(g, 1, 3, 'stonecap'); run(g, 2); g.tryShovel(1, 3);
  g.sweepers[2].state = 'USED'; foe(g, 'gloomling', 3, 8);
  run(g, o.loops[0].length - 7 + 0.1);
  assert.equal(log.timeRewind.length, 1); assert.equal(ex.loop, 1);
  assert.equal(g.defenders.length, 0); assert.equal(g.enemies.length, 0); assert.equal(g.sweepers[2].state, 'READY');
  assert.ok(g.dew >= o.loops[1].dew && g.dew < o.loops[1].dew + 50);
  run(g, 1); assert.deepEqual([...ex.echoes].map((d) => d.type), ['pipPod']);
  assert.equal(g._tileCheck(0, 1, 'pipPod', g._defStats('pipPod')).ok, true, 'an echo leaves its tile free');
  run(g, 5); assert.deepEqual([...ex.echoes].map((d) => d.type), ['pipPod', 'stonecap']);
  run(g, 2.2); assert.deepEqual([...ex.echoes].map((d) => d.type), ['pipPod'], 'dug up at the same moment as last time');
});

test('Time Garden: echoes of shooters hit at half strength, other echoes slow what walks through, nothing bites them', () => {
  const { g, ex, o } = start('time');
  put(g, 0, 1, 'pipPod'); put(g, 1, 4, 'stonecap'); ex.loopT = o.loops[0].length; run(g, 0.5);
  const hit = foe(g, 'gloomling', 0, 6), slow = foe(g, 'gloomling', 1, 4, 20), free = foe(g, 'gloomling', 2, 4, 20);
  run(g, 1.5);
  const seed = g.projectiles.find((p) => p.row === 0) || null, dmg = g._defStats('pipPod').damage;
  assert.ok(hit.hp < hit.maxHp ? (hit.maxHp - hit.hp) % Math.round(dmg * o.echo) === 0 : seed.damage === Math.round(dmg * o.echo));
  assert.ok(X(4) - slow.x < (X(4) - free.x) * 0.75, 'dragged'); assert.notEqual(slow.state, 'ATTACKING');
});

test('Time Garden: three loops of waves, tougher each time, and the last one must be cleared', () => {
  const { g, ex, o } = start('time', { waves: true });
  assert.equal(g.wave.total, o.loops.reduce((n, l) => n + l.waves.length, 0));
  assert.ok(ex.waves[0].mult.hp < ex.waves.at(-1).mult.hp); assert.equal(ex.waves.filter((w) => w.final).length, 1);
  ex.loop = 2; ex.pending = []; g.wave.index = g.wave.total; run(g, 0.1);
  assert.equal(g.state, 'WON');
});

/* ---------------------------------------------------------------- shared */

test('a lane breached twice loses every Expedition', () => {
  for (const s of EXP) {
    const { g } = start(s.type); g.sweepers[0].state = 'USED';
    const e = foe(g, 'gloomling', 0, 0); e.x = C.HOUSE_X - 5; run(g, 0.1);
    assert.equal(g.state, 'LOST', s.id); assert.equal(g.loseReason, 'breach');
  }
});

test('the same seed plays the same Expedition; difficulty changes it', () => {
  const play = (kind, seed) => { const { g, ex } = start(kind, { seed, waves: true }); for (let r = 0; r < 5; r++) put(g, r, 1, 'pipPod'); run(g, 60); return [g.time, g.stats.kills, ex.lane, g.enemies.map((e) => [e.type, e.row, Math.round(e.x)]).join('|')].join(';'); };
  for (const s of EXP) assert.equal(play(s.type, 9), play(s.type, 9), s.id);
  assert.notEqual(play('rift', 9), play('rift', 10));
  const q = (d) => BB.Stages.buildRules('s-harvest', null, { difficulty: d }).objective.quota;
  assert.ok(q('gentle') < q('standard') && q('standard') < q('fierce'));
});

test('clearing one pays, grows the form, counts for Pathfinder and survives save, load and cloud merge', () => {
  BB.Save.data = BB.Save.defaults();
  const res = BB.Meta.applyReport({ runId: 'e1', mode: 'special', stageId: 's-crystal', won: true, time: 200, sweepersUsed: 0, sproutsLost: 1, difficulty: 'standard', bossKills: {} });
  assert.ok(res.coinsEarned > 0); assert.deepEqual([...res.newForms].map((f) => f.id), ['auroraLily']);
  const c = BB.Save.data.counters;
  assert.equal(c.expeditionsCleared, 1); assert.equal(c.challengesCleared, 0); assert.equal(c.specialsCleared, 0);
  const back = BB.Save.sanitize(JSON.parse(JSON.stringify(BB.Save.data)));
  assert.equal(back.specialClears['s-crystal'], 1); assert.equal(back.bestDifficulty['s-crystal'], 2); assert.equal(back.counters.expeditionsCleared, 1);
  const merged = BB.Save.merge(back, BB.Save.defaults());
  assert.equal(merged.specialClears['s-crystal'], 1); assert.equal(merged.counters.expeditionsCleared, 1);
  // a save from before Expeditions existed
  const old = JSON.parse(JSON.stringify(BB.Save.defaults())); delete old.counters.expeditionsCleared; old.specialClears = { 's-pool': 2, 's-swamp': 1 };
  const o = BB.Save.sanitize(old);
  assert.equal(o.counters.expeditionsCleared, 0); assert.equal(o.counters.specialsCleared, 1); assert.equal(o.counters.challengesCleared, 1);
});

test('unlocks: each Expedition opens with its campaign stage', () => {
  BB.Save.data = BB.Save.defaults();
  for (const s of EXP) {
    assert.equal(BB.Meta.isStageUnlocked(s.id), false, s.id);
    BB.Save.data.stageProgress.cleared[s.requires] = true;
    assert.equal(BB.Meta.isStageUnlocked(s.id), true, s.id);
  }
});
