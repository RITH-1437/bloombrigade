/* Garden Mastery, Garden Museum and Boss Codex: long-term goals that must never change a match. node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const FILES = ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'expeditions', 'meta', 'assets', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game'];

function boot(save) {
  const store = save ? { 'bb.save': JSON.stringify(save) } : {};
  const ctx = vm.createContext({ console, Math, JSON, Date, performance });
  ctx.window = ctx;
  ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  FILES.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'), ctx, { filename: f }));
  ctx.BB.Save.load();
  return ctx.BB;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
let n = 0;
const report = (o) => Object.assign({ runId: 'm' + (++n), mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 120, wavesSurvived: 5, sweepersUsed: 0,
  sproutsLost: 0, plantedTypes: { pipPod: 6 }, bossKills: {}, popped: {}, bossMet: {}, bossTimes: {} }, o);

test('a match teaches the sprouts planted in it, up to the cap', () => {
  const BB = boot(), M = BB.PROG.MASTERY, d = BB.Save.data;
  BB.Meta.applyReport(report({ plantedTypes: { pipPod: 6, prismLily: 4 } }));
  assert.equal(d.mastery.pipPod, 6 * M.perPlant + M.win);
  assert.equal(d.mastery.prismLily, undefined, 'a lent sprout you do not own learns nothing');
  BB.Meta.applyReport(report({ plantedTypes: { pipPod: 500 }, won: false, mode: 'endless', stageId: 'endless', wavesSurvived: 4 }));
  assert.equal(d.mastery.pipPod, 6 * M.perPlant + M.win + M.plantCap * M.perPlant + 4 * M.perWave);
  const was = d.mastery.pipPod;
  BB.Meta.applyReport(report({ time: M.minTime - 1 }));
  assert.equal(d.mastery.pipPod, was, 'too short to learn from');
  const r = report({});
  BB.Meta.applyReport(r); const once = d.mastery.pipPod; BB.Meta.applyReport(r);
  assert.equal(d.mastery.pipPod, once, 'the same run counts once');
});

test('five levels, each paid once, and nothing after the last', () => {
  const BB = boot(), M = BB.PROG.MASTERY, d = BB.Save.data;
  assert.equal(M.levels.length, 5);
  M.levels.forEach((l, i) => assert.ok(!i || l.xp > M.levels[i - 1].xp));
  let paid = 0;
  for (let i = 0; i < 80; i++) {
    BB.Meta.applyReport(report({ mode: 'special', stageId: 's-none', plantedTypes: { pipPod: 20 } }));
    paid += BB.Meta.lastResult.breakdown.filter((b) => b.mastery).reduce((s, b) => s + b.coins, 0);
  }
  const top = M.levels[4].xp;
  assert.equal(d.mastery.pipPod, top);
  assert.equal(paid, M.levels.reduce((s, l) => s + l.coins, 0));
  assert.equal(BB.Meta.lastResult.mastery.length, 0);
  assert.deepEqual(plain(d.looks.pipPod), { fx: 'glimmer', skin: 'dawn' }, 'the first look of each kind goes on by itself, later ones wait for the player');
  assert.ok(d.achievements['a-mastery'] && d.achievements['a-gilded']);
});

test('looks: only unlocked ones can be worn, and taking one off is remembered', () => {
  const BB = boot(), d = BB.Save.data;
  d.mastery.pipPod = 200;
  assert.equal(BB.Meta.setLook('pipPod', 'skin', 'gilded').reason, 'locked');
  assert.equal(BB.Meta.setLook('pipPod', 'skin', 'glimmer').reason, 'unknown');
  assert.equal(BB.Meta.setLook('nobody', 'skin', 'dawn').reason, 'unknown');
  assert.ok(BB.Meta.setLook('pipPod', 'skin', 'dawn').ok);
  assert.equal(BB.Meta.lookOf('pipPod', 'skin'), 'dawn');
  assert.ok(BB.Meta.setLook('pipPod', 'skin', '').ok);
  assert.equal(BB.Meta.lookOf('pipPod', 'skin'), '');
  BB.Meta.applyReport(report({}));
  assert.equal(BB.Meta.lookOf('pipPod', 'skin'), '', 'not put back on');
  d.looks.dewbloom = { skin: 'gilded' };
  assert.equal(BB.Meta.lookOf('dewbloom', 'skin'), '', 'a look without its level is not drawn');
});

test('mastery never changes a match: same stats and the same battle at level 0 and level 5', () => {
  const play = (BB) => {
    const g = new BB.Game(), log = [];
    g.start({ stageId: 'c5', seed: 9 });
    for (let i = 0; i < 60 * 90 && g.state === 'PLAYING'; i++) {
      g.update(1 / 60);
      if (i % 30) continue;
      for (const p of g.pickups) g.tryCollectAt(p.x, p.y);
      for (let r = 0; r < 5; r++) { g.tryPlace(r, 0, 'dewbloom'); g.tryPlace(r, 1, 'pipPod'); g.tryPlace(r, 5, 'stonecap'); }
      log.push([g.dew, g.enemies.map((e) => [e.type, +e.x.toFixed(3), +e.hp.toFixed(2)]), g.defenders.map((q) => [q.type, +q.hp.toFixed(2)])]);
    }
    return JSON.stringify([log, BB.CFG.CARD_ORDER.map((id) => g._defStats(id))]);
  };
  const A = boot(), B = boot();
  for (const BB of [A, B]) BB.CFG.CARD_ORDER.forEach((id) => { if (BB.Save.data.unlockedSprouts.indexOf(id) < 0) BB.Save.data.unlockedSprouts.push(id); });
  B.CFG.CARD_ORDER.forEach((id) => { B.Save.data.mastery[id] = 1200; B.Save.data.looks[id] = { skin: 'gilded', fx: 'petals' }; });
  assert.equal(play(A), play(B));
  for (const f of ['game', 'stages', 'challenges', 'expeditions', 'entities/defenders', 'entities/enemies', 'entities/projectiles']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'), /\.mastery|\.looks|lookOf/, f);
  }
});

test('the simulation reports pops by type, bosses met and how long the fight took', () => {
  const BB = boot(), g = new BB.Game();
  let rep = null; g.on('matchEnd', (d) => { rep = d.report; });
  g.start({ stageId: 'c6', seed: 1 });
  const step = (s) => { for (let i = 0; i < s * 60; i++) g.update(1 / 60); };
  step(5);
  const a = g.spawnEnemy('gloomling', 1), b = g.spawnEnemy('capped', 2), m = g.spawnEnemy('monarch', 3);
  step(4);
  BB.Enemies.kill(a, g, 'seed'); BB.Enemies.kill(b, g, 'dawn'); BB.Enemies.kill(m, g, 'seed');
  rep = g.buildReport(true);
  assert.equal(rep.popped.gloomling, 1);
  assert.equal(rep.popped.capped, undefined, 'driven off by the sunrise is not popped');
  assert.equal(rep.popped.monarch, 1);
  assert.equal(rep.bossMet.monarch, 1);
  assert.ok(Math.abs(rep.bossTimes.monarch - 4) < 0.1);
});

test('museum: exhibits improve with pops, relics come from first Expedition clears', () => {
  const BB = boot(), T = BB.PROG.MUSEUM.tiers, foe = (id) => BB.Meta.museum().foes.find((f) => f.id === id);
  assert.equal(foe('gloomling').tier, 0);
  BB.Meta.applyReport(report({ popped: { gloomling: T[1].pops } }));
  assert.deepEqual([foe('gloomling').tier, foe('gloomling').next], [2, T[2].pops]);
  BB.Meta.applyReport(report({ popped: { gloomling: T[2].pops, notAFoe: 9 }, won: false }));
  assert.deepEqual([foe('gloomling').tier, foe('gloomling').next], [3, 0]);
  assert.equal(BB.Save.data.museum.popped.notAFoe, undefined);
  const exp = BB.PROG.SPECIALS.filter((s) => BB.Stages.categoryOf(s) === 'expedition').map((s) => s.id).sort();
  assert.deepEqual(plain(BB.PROG.MUSEUM.relics.map((r) => r.stage)).sort(), plain(exp), 'one relic per Expedition');
  BB.PROG.MUSEUM.relics.forEach((r) => assert.ok(fs.existsSync(path.join(ROOT, 'assets', r.id + '.svg')), r.id));
  const win = () => BB.Meta.applyReport(report({ mode: 'special', stageId: 's-rift', difficulty: 'standard' }));
  win(); assert.equal(BB.Meta.lastResult.relic.id, 'relic-rift');
  win(); assert.equal(BB.Meta.lastResult.relic, null);
});

test('boss codex: a page for every boss, met before beaten, best time kept', () => {
  const BB = boot(), E = BB.CFG.ENEMIES, page = (t) => BB.Meta.bossCodex().find((b) => b.type === t);
  assert.deepEqual(plain(BB.PROG.BOSS_CODEX.map((b) => b.type)).sort(), Object.keys(E).filter((id) => E[id].boss).sort());
  BB.Meta.bossCodex().forEach((b) => assert.ok(b.stages.length && b.abilities.length && b.tip && b.lore, b.type));
  assert.equal(page('monarch').met, false);
  BB.Meta.applyReport(report({ stageId: 'c6', won: false, bossMet: { monarch: 1 } }));
  assert.deepEqual([page('monarch').met, page('monarch').beaten], [true, false]);
  BB.Meta.applyReport(report({ stageId: 'c6', bossMet: { monarch: 1 }, bossKills: { monarch: 1 }, bossTimes: { monarch: 80 } }));
  assert.deepEqual(plain(BB.Meta.lastResult.bossesBeaten), ['monarch']);
  BB.Meta.applyReport(report({ stageId: 'c6', bossMet: { monarch: 1 }, bossKills: { monarch: 1 }, bossTimes: { monarch: 95 } }));
  assert.deepEqual([page('monarch').times, page('monarch').best], [2, 80]);
  assert.equal(BB.Meta.lastResult.bossesBeaten.length, 0);
});

test('an old save loads untouched and keeps its Monarch', () => {
  const BB = boot({ version: 1, coins: 777, stageProgress: { cleared: { c1: true, c2: true }, best: {} }, unlockedSprouts: ['dewbloom', 'pipPod', 'stonecap'],
    counters: { monarchKills: 3 }, stars: { c1: 3 } }), d = BB.Save.data;
  assert.equal(d.coins, 777);
  assert.deepEqual(plain([d.mastery, d.looks, d.museum]), [{}, {}, { popped: {}, bosses: { monarch: { met: 3, beaten: 3, best: 0 } } }]);
  assert.equal(BB.Meta.mastery().length, BB.CFG.CARD_ORDER.length);
});

test('broken mastery and museum data is repaired', () => {
  const BB = boot({ version: 1, mastery: { pipPod: 1e12, dewbloom: -4, stonecap: 'x', nobody: 50 },
    looks: { pipPod: { skin: 'evil', fx: 'petals' }, dewbloom: 'gilded', stonecap: { skin: '' } },
    museum: { popped: { gloomling: 12.7, ghost: 4, capped: null }, bosses: { monarch: { met: 1, beaten: 5, best: -3 }, gloomling: { met: 2 }, rimeKing: 7 } } }), d = BB.Save.data;
  assert.deepEqual(plain(d.mastery), { pipPod: 1200 });
  assert.deepEqual(plain(d.looks), { pipPod: { fx: 'petals' }, stonecap: { skin: '' } });
  assert.deepEqual(plain(d.museum), { popped: { gloomling: 12 }, bosses: { monarch: { met: 5, beaten: 5, best: 0 } } });
});

test('cloud merge keeps the better half of both saves and this device\'s looks', () => {
  const BB = boot(), m = plain(BB.Save.merge(
    { mastery: { pipPod: 300, dewbloom: 10 }, looks: { pipPod: { skin: 'dawn' } }, museum: { popped: { gloomling: 5 }, bosses: { monarch: { met: 4, beaten: 1, best: 70 } } } },
    { mastery: { pipPod: 100, stonecap: 80 }, looks: { pipPod: { skin: 'midnight', fx: 'petals' } }, museum: { popped: { gloomling: 9, capped: 2 }, bosses: { monarch: { met: 2, beaten: 2, best: 60 } } } }));
  assert.deepEqual(m.mastery, { dewbloom: 10, pipPod: 300, stonecap: 80 });
  assert.deepEqual(m.looks, { pipPod: { skin: 'dawn', fx: 'petals' } });
  assert.deepEqual(m.museum, { popped: { gloomling: 9, capped: 2 }, bosses: { monarch: { met: 4, beaten: 2, best: 60 } } });
});
