/* Bloom Brigade: tests for the playtest report fixes (docs/bloom-brigade-report.md).
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const ROOT = path.join(__dirname, '..');
if (!global.BB || !global.BB.Meta || !global.BB.PROG) {
  ['js/config.js', 'js/progression.js', 'js/util.js', 'js/save.js', 'js/stages.js', 'js/challenges.js', 'js/expeditions.js', 'js/meta.js', 'js/assets.js',
    'js/entities/projectiles.js', 'js/entities/defenders.js', 'js/entities/enemies.js', 'js/game.js'
  ].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));
}
const BB = global.BB;
const C = BB.CFG;
const STEP = C.SIM_STEP;

function memStorage() {
  const s = {};
  return { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; } };
}
function fresh() {
  global.localStorage = memStorage();
  BB.Meta.setClock(null);
  BB.Save.reset();
  BB.Meta.init();
  const g = new BB.Game();
  BB.Meta.attach(g);
  return g;
}
function quiet(g) {
  // no waves, no sky dew, cards ready: an empty lawn to stage a scenario on
  g._updateWaves = function () {}; // no waves, so the match cannot end on its own
  g._skyT = 1e9;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;
}
function run(g, secs, each) {
  for (let i = 0, n = Math.round(secs / STEP); i < n && g.state === 'PLAYING'; i++) { g.update(STEP); if (each) each(g); }
}

test('fix 1: a Dewbloom stays visible and targetable for a whole minute while it keeps making dew', () => {
  const g = fresh();
  g.start({ stageId: 'c1' });
  quiet(g);
  assert.ok(g.tryPlace(2, 2, 'dewbloom'));
  const d = g.grid[2][2];
  let drops = 0, hidden = 0, bounced = false;
  g.on('dewSpawn', (e) => { if (e.def === d) drops++; });
  g.on('defenderPhaseOut', () => hidden++);
  run(g, 60, () => {
    assert.notEqual(d.state, 'PHASED_OUT', 'never phases out');
    assert.equal(d.untargetable, false, 'always targetable');
    if (d.genBounceT > 0 || d.pulse > 0) bounced = true;
  });
  assert.equal(hidden, 0);
  assert.ok(drops >= 4, 'made dew ' + drops + ' times in 60s');
  assert.ok(bounced, 'shows a bounce / glow when making dew');
  assert.equal(g.grid[2][2], d);
});

test('fix 1: Dewbloom upgrade tiers really drop faster than the base sprout', () => {
  const base = C.DEFENDERS.dewbloom.produceInterval;
  const tiers = BB.PROG.UPGRADES.dewbloom.tiers;
  let prev = base;
  tiers.forEach((t, i) => {
    const iv = t.produceInterval != null ? t.produceInterval : prev;
    assert.ok(iv <= prev, 'tier ' + (i + 1) + ' interval ' + iv + ' is not slower than ' + prev);
    prev = iv;
  });
  assert.ok(prev < base, 'top tier is faster than base');
  assert.ok(!/phase/i.test(BB.PROG.UPGRADES.dewbloom.labels.join(' ')), 'labels no longer promise phase-out changes');
});

test('fix 2: planting on a tile where a Gloomling stands is refused and costs nothing', () => {
  const g = fresh();
  g.start({ stageId: 'c1' });
  quiet(g);
  g.dew = 500;
  const e = g.spawnEnemy('gloomling', 4);
  e.x = BB.util.colX(1) + 10; e.speed = 0;
  const denied = [];
  g.on('denied', (d) => denied.push(d));
  const dew = g.dew, cd = g.cards.pipPod.cooldownLeft;
  assert.deepEqual(g.canPlace(4, 1, 'pipPod'), { ok: false, reason: 'enemy' });
  assert.equal(g.tryPlace(4, 1, 'pipPod'), false);
  assert.equal(g.dew, dew, 'no dew spent');
  assert.equal(g.cards.pipPod.cooldownLeft, cd, 'no cooldown started');
  assert.equal(g.grid[4][1], null);
  assert.equal(denied[0].reason, 'enemy');
  assert.equal(denied[0].row, 4); assert.equal(denied[0].col, 1);
  // neighbouring tiles and other lanes are fine
  assert.ok(g.canPlace(4, 0, 'pipPod').ok);
  assert.ok(g.canPlace(3, 1, 'pipPod').ok);
  // once it walks off the tile, planting works again
  e.x = BB.util.colX(0);
  assert.ok(g.canPlace(4, 1, 'pipPod').ok);
  // a dying Gloomling does not block
  e.x = BB.util.colX(1); e.state = 'DYING';
  assert.ok(g.canPlace(4, 1, 'pipPod').ok);
});

test('fix 2: Ember Gourd and Bramble Mat may still go under a Gloomling', () => {
  const g = fresh();
  g.start({ stageId: 'c1' });
  g.rules.defenders.emberGourd = Object.assign({}, C.DEFENDERS.emberGourd);
  g.rules.defenders.brambleMat = Object.assign({}, C.DEFENDERS.brambleMat);
  g.cards.emberGourd = { cooldownLeft: 0, cooldownTotal: 1 };
  g.cards.brambleMat = { cooldownLeft: 0, cooldownTotal: 1 };
  quiet(g);
  g.dew = 1000;
  const e = g.spawnEnemy('gloomling', 2); e.x = BB.util.colX(4); e.speed = 0;
  const e2 = g.spawnEnemy('gloomling', 3); e2.x = BB.util.colX(4); e2.speed = 0;
  assert.ok(g.canPlace(2, 4, 'emberGourd').ok);
  assert.ok(g.canPlace(3, 4, 'brambleMat').ok);
});

test('fix 4: Stage 1 starts with 100 dew and gives more time before the final swarm (other stages unchanged)', () => {
  const g = fresh();
  g.start({ stageId: 'c1' });
  assert.equal(g.dew, 100);
  const fin = g.rules.waves[g.rules.waves.length - 1];
  assert.ok(fin.final && fin.delay >= 34 && fin.minGap >= 22);
  g.toMenu();
  BB.Meta.applyReport({ runId: 'pt-1', mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 90, wavesSurvived: 3, bossKills: {} });
  g.start({ stageId: 'c2' });
  assert.equal(g.dew, C.START_DEW, 'Stage 2 keeps the normal start');
});

test('saves from before the fixes still load unchanged', () => {
  global.localStorage = memStorage();
  const old = { version: 1, coins: 321, upgrades: { dewbloom: 2, pipPod: 1 },
    stageProgress: { cleared: { c1: true, c2: true }, best: { c1: { time: 99 } } }, unlockedSprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle'],
    settings: { muted: true } };
  localStorage.setItem(BB.PROG.SAVE_KEY, JSON.stringify(old));
  BB.Meta.init();
  assert.equal(BB.Meta.coins(), 321);
  assert.equal(BB.Save.data.upgrades.dewbloom, 2);
  assert.deepEqual(BB.Save.data.stageProgress.cleared, { c1: true, c2: true });
  assert.ok(BB.Meta.isMuted());
  const g = new BB.Game();
  g.start({ stageId: 'c3' });
  assert.equal(g.rules.defenders.dewbloom.produceInterval, 11, 'tier 2 Dewbloom drops every 11s');
});

test('pacing: every campaign and special stage gives time to prepare before and between waves', () => {
  for (const st of BB.PROG.CAMPAIGN.concat(BB.PROG.SPECIALS)) {
    st.waves.forEach((w, i) => {
      const at = st.id + ' wave ' + (i + 1);
      assert.ok(w.delay >= 25, at + ' delay ' + w.delay);
      if (i > 0) assert.ok(w.minGap >= 15 && w.minGap <= w.delay, at + ' minGap ' + w.minGap);
    });
  }
});
