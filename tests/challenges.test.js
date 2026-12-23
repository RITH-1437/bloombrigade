/* Bloom Brigade: Challenge stages (swamp, frost, moon, sky, rush), difficulty, evolved forms and the Garden Collection.
 * Run with: node --test tests/challenges.test.js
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
for (const f of ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'meta', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, H = BB.Challenges, STEP = C.SIM_STEP;
const IDS = ['s-swamp', 's-frozen', 's-moon', 's-sky', 's-rush'];
const X = (col) => BB.util.colX(col);

function freshSave(over) {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] }, over);
  return BB.Save.data;
}
/** A match whose only wave never comes. */
function quiet(stageId, opts) {
  const g = new BB.Game();
  g.start(Object.assign({ stageId, seed: 5 }, opts));
  g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
  g.rules.rush = null;
  g._resetWaves();
  return g;
}
function put(g, row, col, id) {
  g.dew = 9999;
  if (g.cards[id]) g.cards[id].cooldownLeft = 0;
  assert.equal(g.tryPlace(row, col, id), true, `${id} at ${row},${col}`);
  return g.defenderAt(row, col);
}
function run(g, secs, each) { for (let i = 0; i < secs / STEP && g.state === 'PLAYING'; i++) { if (each) each(); g.update(STEP); } }
let runs = 0;
function report(stageId, over) {
  return BB.Meta.applyReport(Object.assign({ runId: 'ch' + runs++, mode: 'special', stageId, level: 5, won: true, time: 200, wavesSurvived: 5,
    sweepersUsed: 0, sproutsLost: 0, bossKills: {}, difficulty: 'standard' }, over));
}

test('Challenges: every stage runs from start to win on every difficulty, bosses in order', () => {
  freshSave();
  for (const id of IDS) for (const difficulty of ['gentle', 'standard', 'fierce']) {
    const g = new BB.Game(), bosses = [];
    let end = null;
    g.on('bossSpawn', (d) => bosses.push(d.enemy.type));
    g.on('matchEnd', (d) => { end = d; });
    g.start({ stageId: id, seed: 9, difficulty });
    run(g, 700, () => g.enemies.forEach((e) => { if (e.x < X(7)) BB.Enemies.kill(e, g); }));
    assert.equal(g.state, 'WON', id + ' ' + difficulty);
    const want = BB.Stages.get(id).waves.flatMap((w) => w.enemies).filter((t) => C.ENEMIES[t].boss);
    if (id !== 's-moon') assert.deepEqual(bosses, [...want], id); // dawn may come before the last boss
    assert.equal((end.report || end).difficulty, difficulty);
  }
});

test('Toxic Swamp: sludge warns, hurts sprouts, spreads up to its limit, and Ember Gourds burn it off', () => {
  freshSave();
  const g = quiet('s-swamp'), start = H.poisonList(g).length;
  assert.equal(start, 3);
  const d = put(g, 0, 5, 'stonecap'), hp = d.hp;
  run(g, 5);
  assert.ok(d.hp < hp - 60, 'sludge damages the sprout in it');
  H.addPoison(g, 1, 1, 4);
  const safe = put(g, 1, 1, 'stonecap');
  run(g, 3);
  assert.equal(safe.hp, safe.maxHp, 'no damage during the warning');
  run(g, 300);
  assert.equal(H.poisonList(g).length, g.rules.poison.max);
  const p = H.poisonList(g).find((t) => !g.defenderAt(t.row, t.col)), before = H.poisonList(g).length;
  H.onBlast(g, p.row, p.col, 1, 1);
  assert.ok(H.poisonList(g).length < before);
  assert.equal(H.poisonAt(g, p.row, p.col), null);
});

test('Toxic Gloomlings leave sludge when popped, but not when burned', () => {
  freshSave();
  const g = quiet('s-swamp');
  BB.Enemies.kill(g.spawnEnemy('toxling', 1, { x: X(7) }), g);
  run(g, 1.5);
  assert.ok(H.poisonAt(g, 1, 7));
  BB.Enemies.kill(g.spawnEnemy('toxling', 3, { x: X(7) }), g, 'explosion');
  run(g, 1.5);
  assert.equal(H.poisonAt(g, 3, 7), null);
});

test('Frozen Garden: sprouts freeze and stop, a Hearth Lantern keeps neighbours warm and thaws', () => {
  freshSave();
  const g = quiet('s-frozen');
  assert.ok(g.cards.hearthLamp, 'the stage lends the lantern');
  const cold = put(g, 0, 1, 'pipPod'), warm = put(g, 4, 1, 'pipPod'), rime = put(g, 2, 7, 'frostThistle');
  put(g, 4, 2, 'hearthLamp');
  let froze = 0;
  g.on('freeze', () => froze++);
  for (let i = 0; i < 60 && !cold.frozen; i++) run(g, 1);
  assert.equal(cold.frozen, true);
  assert.equal(froze, 1);
  assert.ok(!warm.frozen && !warm.cold);
  assert.ok(!rime.frozen, 'frost sprouts are cold proof');
  let shots = 0;
  g.spawnEnemy('potted', 0, { x: X(8) });
  g.on('shoot', (d) => { if ((d.def || {}).id === cold.id) shots++; });
  run(g, 3);
  assert.equal(shots, 0, 'a frozen sprout does not shoot');
  put(g, 0, 2, 'hearthLamp');
  run(g, 4);
  assert.equal(cold.frozen, false);
});

test('Moonlight: only tiles near sprouts and in the beam are lit; Shades resist in the dark; the beam speeds sprouts up', () => {
  freshSave();
  const g = quiet('s-moon');
  g.hz.beam = 6; g.hz.beamT = 1e9; g.hz.surpriseT = 1e9; g.hz.litAt = -1;
  put(g, 2, 1, 'pipPod');
  assert.equal(H.isLit(g, 2, 2), true);
  assert.equal(H.isLit(g, 2, 4), false);
  assert.equal(H.isLit(g, 4, 7), true);
  const s = g.spawnEnemy('shade', 4, { x: X(4) });
  assert.equal(H.hitMult(g, s, C.ENEMIES.shade), 0.5);
  s.x = X(7);
  assert.equal(H.hitMult(g, s, C.ENEMIES.shade), 1);
  assert.equal(H.workRate(g, { col: 7 }), 1.5);
  assert.equal(H.workRate(g, { col: 1 }), 1);
});

test('Moonlight: surprises are announced before they rise, and dawn wins the match', () => {
  freshSave();
  const g = quiet('s-moon');
  let warnedAt = null, roseAt = null, dawn = 0;
  g.on('surpriseWarn', () => { if (warnedAt == null) warnedAt = g.time; });
  g.on('surprise', () => { if (roseAt == null) roseAt = g.time; });
  g.on('dawn', () => dawn++);
  run(g, 260, () => g.enemies.forEach((e) => { e.x = Math.max(e.x, X(5)); }));
  assert.ok(roseAt - warnedAt >= 2.4, 'at least 2.4 s of warning');
  assert.equal(dawn, 1);
  assert.equal(g.state, 'WON');
  assert.ok(Math.abs(g.time - 240) < 5);
});

test('Sky Garden: no planting on open sky, bridges move walkers, the platform carries its sprouts', () => {
  freshSave();
  const g = quiet('s-sky');
  assert.equal(g.canPlace(1, 1, 'pipPod').reason, 'gap');
  assert.equal(g.canPlace(3, 2, 'pipPod').reason, 'gap');
  const rider = put(g, 1, 2, 'pipPod');
  let moved = 0;
  g.on('platformMove', () => moved++);
  run(g, 24.5);
  assert.equal(moved, 1);
  assert.equal(rider.row, 3);
  assert.equal(g.defenderAt(3, 2), rider);
  assert.equal(g.defenderAt(1, 2), null);
  const e = g.spawnEnemy('gloomling', 1, { x: X(6) });
  run(g, 25, () => { e.hp = e.maxHp; });
  assert.ok(e.row === 0 || e.row === 2, 'took the bridge out of the broken lane');
});

test('Boss Rush: next boss only after the last one is gone and a rest; dew, sprouts and guards carry over', () => {
  freshSave();
  const g = new BB.Game();
  g.start({ stageId: 's-rush', seed: 2 });
  let alive = 0, most = 0, rests = 0, deaths = [], spawns = [];
  g.on('rushRest', () => rests++);
  g.on('bossSpawn', () => { spawns.push(g.time); });
  g.on('bossDefeated', () => { deaths.push(g.time); });
  const keep = put(g, 0, 0, 'stonecap');
  g.sweepers.find((s) => s.row === 4).state = 'GONE';
  run(g, 700, () => {
    alive = g.enemies.filter((e) => e.boss && !e.dead && e.state !== 'DYING').length; most = Math.max(most, alive);
    g.enemies.forEach((e) => { if (e.x < X(7)) BB.Enemies.kill(e, g); });
  });
  assert.equal(g.state, 'WON');
  assert.equal(spawns.length, 5);
  assert.equal(most, 1, 'one boss at a time');
  for (let i = 1; i < 5; i++) assert.ok(spawns[i] - deaths[i - 1] >= g.rules.rush.rest - 0.1, 'rest before boss ' + (i + 1));
  assert.ok(rests >= 4);
  assert.equal(g.defenderAt(0, 0), keep);
});

test('Unlocks: four Challenges open with the campaign; Boss Rush also needs two other Challenge clears', () => {
  const d = freshSave();
  for (const s of P.CAMPAIGN) d.stageProgress.cleared[s.id] = true;
  for (const id of IDS.slice(0, 4)) assert.equal(BB.Meta.isStageUnlocked(id), true, id);
  assert.equal(BB.Meta.isStageUnlocked('s-rush'), false);
  assert.equal(BB.Meta.startOptions('s-rush'), null);
  report('s-swamp');
  assert.equal(BB.Meta.isStageUnlocked('s-rush'), false);
  const lr = report('s-moon');
  assert.ok(lr.newlyUnlockedStages.includes('s-rush'));
  assert.equal(BB.Meta.isStageUnlocked('s-rush'), true);
});

test('Difficulty: Gentle caps stars at 2 and pays less, Fierce opens after Standard and pays more', () => {
  const d = freshSave();
  for (const s of P.CAMPAIGN) d.stageProgress.cleared[s.id] = true;
  const open = () => [...BB.Meta.difficulties('s-swamp')].map((x) => x.open);
  assert.deepEqual(open(), [true, true, false]);
  assert.notEqual((BB.Meta.startOptions('s-swamp', { difficulty: 'fierce' }) || {}).difficulty, 'fierce', 'Fierce cannot be started yet');
  assert.equal(report('s-swamp', { difficulty: 'gentle' }).stars, 2);
  assert.deepEqual(open(), [true, true, false]);
  const std = report('s-swamp');
  assert.equal(std.stars, 3);
  assert.deepEqual(open(), [true, true, true]);
  assert.equal(BB.Meta.startOptions('s-swamp', { difficulty: 'fierce' }).difficulty, 'fierce');
  const hp = (id) => BB.Stages.buildRules('s-swamp', d, { difficulty: id }).enemies.capped.hp;
  assert.ok(hp('gentle') < hp('standard') && hp('standard') < hp('fierce'));
});

test('Evolved forms: grown by clears, perfected by 3 stars, worn at once, switchable, and they survive save and load', () => {
  const d = freshSave();
  for (const s of P.CAMPAIGN) d.stageProgress.cleared[s.id] = true;
  const form = (id) => BB.Meta.forms().find((f) => f.id === id);
  assert.equal(BB.Meta.wearForm('pipPod', 'venomPod').ok, false);
  const lr = report('s-swamp', { sproutsLost: 3 });
  assert.equal(lr.newForms[0].id, 'venomPod');
  assert.deepEqual([form('venomPod').rank, form('venomPod').worn], [1, true]);
  report('s-swamp');
  assert.equal(form('venomPod').rank, 2);
  assert.equal(BB.Stages.buildRules('c3', BB.Save.data).defenders.pipPod.art, 'def-pipPod-venom');
  const back = BB.Save.sanitize(JSON.parse(JSON.stringify(BB.Save.data)));
  assert.equal(back.forms.pipPod, 'venomPod');
  assert.equal(back.bestDifficulty['s-swamp'], 2);
  assert.equal(back.stars['s-swamp'], 3);
  assert.equal(BB.Meta.wearForm('pipPod', null).ok, true);
  assert.equal(BB.Stages.buildRules('c3', BB.Save.data).defenders.pipPod.art, undefined);
});

test('Old saves load without the new fields, and unknown forms are dropped', () => {
  const old = JSON.parse(JSON.stringify(BB.Save.defaults()));
  delete old.forms; delete old.bestDifficulty;
  old.coins = 777;
  let s = BB.Save.sanitize(old);
  assert.equal(s.coins, 777);
  assert.deepEqual([Object.keys(s.forms).length, Object.keys(s.bestDifficulty).length], [0, 0]);
  old.forms = { pipPod: 'nope', stonecap: 'venomPod' };
  s = BB.Save.sanitize(old);
  assert.equal(Object.keys(s.forms).length, 0);
});

test('Garden Collection totals follow the save', () => {
  const d = freshSave();
  const have = (id) => BB.Meta.collection().find((t) => t.id === id).have;
  assert.equal(have('forms'), 0);
  for (const s of P.CAMPAIGN) d.stageProgress.cleared[s.id] = true;
  report('s-sky');
  assert.equal(have('forms'), 1);
  assert.equal(have('perfect'), 1);
  assert.equal(have('stars'), 3);
  assert.ok(have('foes') > 15);
});
