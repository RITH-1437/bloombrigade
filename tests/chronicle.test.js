/* Bloom Brigade: Loop 5 Garden Chronicle (Run History & Seed Replay) tests. Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEnv() {
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout });
  ctx.window = ctx;
  for (const f of ['config', 'progression', 'util', 'save', 'stages', 'meta', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  ctx.BB.Save.reset();
  ctx.BB.Meta.init();
  return ctx.BB;
}

test('Garden Chronicle: runHistory records newest-first, caps at RUN_HISTORY_MAX, and exposes replayRunOptions', () => {
  const BB = makeEnv();
  const maxH = BB.PROG.RUN_HISTORY_MAX || 12;

  for (let i = 1; i <= maxH + 3; i++) {
    BB.Meta.applyReport({
      runId: 'hist-' + i, mode: 'campaign', stageId: 'c1', stageName: 'Green Lawn', level: 1,
      won: i % 2 === 0, time: 40 + i, wavesSurvived: 3, kills: 10 + i, planted: 5, shoveled: 0,
      dewFromDewbloom: 50, sweepersUsed: 0, sproutsLost: 0, plantedTypes: {},
      seed: 10000 + i, mutators: i % 3 === 0 ? ['ironRoots'] : [], mutatorBonus: i % 3 === 0 ? 0.25 : 0,
      synergiesTriggered: ['frostShatter'], bossKills: { monarch: 0, eliteMonarch: 0 }
    });
  }

  const list = BB.Meta.runHistory();
  assert.equal(list.length, maxH, 'runHistory is capped at ' + maxH);
  assert.equal(list[0].runId, 'hist-' + (maxH + 3), 'newest run is first');
  assert.equal(list[0].stageName, 'Green Lawn');
  assert.equal(list[0].seed, 10000 + maxH + 3);
  assert.deepEqual(Array.from(list[0].mutators), ['ironRoots']);
  assert.deepEqual(Array.from(list[0].synergies), ['frostShatter']);

  const replay = BB.Meta.replayRunOptions('hist-' + (maxH + 3));
  assert.ok(replay);
  assert.equal(replay.stageId, 'c1');
  assert.equal(replay.seed, 10000 + maxH + 3);
  assert.deepEqual(Array.from(replay.mutators), ['ironRoots']);

  assert.equal(BB.Meta.replayRunOptions('unknown-run'), null);
});

test('Garden Chronicle: Save.sanitize backwards compatibility and Save.merge deduplication', () => {
  const BB = makeEnv();
  const legacy = BB.Save.sanitize({ version: 1, coins: 80 });
  assert.deepEqual(Array.from(legacy.runHistory), []);

  const a = BB.Save.sanitize({
    version: 1,
    runHistory: [
      { runId: 'r1', stageId: 'c1', stageName: 'Green Lawn', won: true, time: 60, kills: 10, waves: 3, stars: 3, seed: 42, mutators: [], synergies: [], date: '2026-12-24' },
      { runId: 'r2', stageId: 'c1', stageName: 'Green Lawn', won: false, time: 30, kills: 4, waves: 1, stars: 0, seed: 99, mutators: [], synergies: [], date: '2026-12-24' }
    ]
  });
  const b = BB.Save.sanitize({
    version: 1,
    runHistory: [
      { runId: 'r1', stageId: 'c1', stageName: 'Green Lawn', won: true, time: 60, kills: 10, waves: 3, stars: 3, seed: 42, mutators: [], synergies: [], date: '2026-12-24' },
      { runId: 'r3', stageId: 'c2', stageName: 'Garden Gate', won: true, time: 90, kills: 20, waves: 4, stars: 2, seed: 77, mutators: ['ironRoots'], synergies: [], date: '2026-12-24' }
    ]
  });
  const merged = BB.Save.merge(a, b);
  assert.deepEqual(Array.from(merged.runHistory, (x) => x.runId), ['r1', 'r2', 'r3']);
});

test('Game: buildReport includes stageName, restart preserves seed & mutators, and win spawns confetti FX', () => {
  const BB = makeEnv();
  const g = new BB.Game();
  g.start({ stageId: 'c1', seed: 987654, mutators: ['ironRoots'] });
  const rep = g.buildReport(true);
  assert.equal(rep.stageName, 'Green Lawn');
  assert.equal(rep.seed, 987654);

  g.restart();
  assert.equal(g.seed, 987654);
  assert.deepEqual(Array.from(g.rules.mutators), ['ironRoots']);

  // Force win condition and confirm confetti FX spawns
  g.wave.index = g.wave.total;
  g.wave.spawnedAll = true;
  g._wd.queue = [];
  g.enemies = [];
  g.update(1 / 60);
  assert.equal(g.state, 'WON');
  assert.ok(g.fx.some((f) => f.type === 'confetti'), 'winning spawns confetti FX');
});
