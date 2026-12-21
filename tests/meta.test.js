/* Bloom Brigade: Progression, Meta, Save, Stages, Boss, Garden & Endless QA tests (Lane E).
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

function loadAll() {
  const files = [
    'js/config.js',
    'js/progression.js',
    'js/util.js',
    'js/save.js',
    'js/stages.js',
    'js/meta.js',
    'js/assets.js',
    'js/entities/projectiles.js',
    'js/entities/defenders.js',
    'js/entities/enemies.js',
    'js/game.js'
  ];
  files.forEach((f) => {
    vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
  });
}

if (!global.BB || !global.BB.Meta || !global.BB.PROG) {
  loadAll();
}

const BB = global.BB;
const C = BB.CFG;
const P = BB.PROG;
const STEP = C.SIM_STEP;

function makeMockStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    _store: store,
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? String(store[k]) : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    clear() { for (const k of Object.keys(store)) delete store[k]; }
  };
}

function freshMeta(initialStorage) {
  global.localStorage = makeMockStorage(initialStorage);
  BB.Save.reset();
  BB.Meta.init();
  const g = new BB.Game();
  BB.Meta.attach(g);
  return { g, storage: global.localStorage };
}

function run(g, secs, each) {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) {
    g.update(STEP);
    if (each && each(g) === false) return i + 1;
    if (g.state !== 'PLAYING') return i + 1;
  }
  return n;
}

test('assets: every key in BB.Assets.KEYS exists as a non-empty SVG file', () => {
  assert.ok(Array.isArray(BB.Assets.KEYS) && BB.Assets.KEYS.length >= 30);
  for (const key of BB.Assets.KEYS) {
    const file = path.join(ROOT, 'assets', key + '.svg');
    assert.ok(fs.existsSync(file), `missing asset file: assets/${key}.svg`);
    assert.ok(fs.statSync(file).size > 50, `empty asset file: assets/${key}.svg`);
  }
});

test('BB.Save: corrupt JSON backs up to bb.save.bak and recovers cleanly', () => {
  const ls = makeMockStorage({ [P.SAVE_KEY]: '{not valid json!!!' });
  global.localStorage = ls;
  const data = BB.Save.load();
  assert.equal(data.version, 1);
  assert.equal(data.coins, 0);
  assert.deepEqual(data.unlockedSprouts, ['dewbloom', 'pipPod']);
  assert.equal(ls.getItem('bb.save.bak'), '{not valid json!!!');
});

test('BB.Stages: blocked tiles and closed lanes reject placement and enemy spawns', () => {
  const { g } = freshMeta();
  g.start({ stageId: 's-choke' });
  g.dew = 500;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;

  const hasBlocked = g.rules.blocked && g.rules.blocked.length > 0;
  const hasClosed = g.rules.lanesOpen && g.rules.lanesOpen.some((v) => v === false);
  assert.ok(hasBlocked || hasClosed, 's-choke rules must include blocked tiles or closed lanes');

  if (hasBlocked) {
    const [br, bc] = g.rules.blocked[0];
    const chk = g.canPlace(br, bc, 'dewbloom');
    assert.equal(chk.ok, false);
    assert.equal(chk.reason, 'blocked');
    assert.equal(g.tryPlace(br, bc, 'dewbloom'), false);
  }
  if (hasClosed) {
    const closedRow = g.rules.lanesOpen.findIndex((v) => v === false);
    const chk = g.canPlace(closedRow, 0, 'dewbloom');
    assert.equal(chk.ok, false);
    assert.equal(chk.reason, 'closed');
    assert.equal(g.tryPlace(closedRow, 0, 'dewbloom'), false);
    // Run long enough for waves to spawn; no enemy may spawn on closedRow
    run(g, 35);
    assert.ok(g.enemies.every((e) => e.row !== closedRow), 'enemy spawned in closed lane');
  }
});

test('BB.Meta: campaign win rewards coins once per runId, unlocks sprout & next stage, toMenu emits no matchEnd', () => {
  const { g } = freshMeta();
  assert.equal(BB.Meta.coins(), 0);
  assert.equal(BB.Meta.isStageUnlocked('c1'), true);
  assert.equal(BB.Meta.isStageUnlocked('c2'), false);

  // Quitting to menu must not emit matchEnd or award coins
  let matchEnds = 0;
  g.on('matchEnd', () => matchEnds++);
  g.start({ stageId: 'c1' });
  g.toMenu();
  assert.equal(g.state, 'MENU');
  assert.equal(matchEnds, 0);
  assert.equal(BB.Meta.coins(), 0);

  // Simulate winning c1
  g.start({ stageId: 'c1' });
  g.dew = 9999; // dew must never leak into meta coins
  g.wave.spawnedAll = true;
  g.enemies.length = 0;
  g._checkEnd();
  assert.equal(g.state, 'WON');
  assert.equal(matchEnds, 1);

  const c1 = BB.Stages.get('c1');
  const firstReward = P.REWARDS.campaignFirst[c1.level];
  assert.equal(BB.Meta.coins(), firstReward);
  assert.equal(BB.Meta.isStageUnlocked('c2'), true);
  assert.ok(BB.Meta.lastResult && BB.Meta.lastResult.won === true);
  assert.equal(BB.Meta.lastResult.newSprout, c1.unlocks);

  // Re-emitting the exact same report.runId must be idempotent (zero extra coins)
  const dupReport = {
    runId: BB.Meta.lastResult.runId, mode: 'campaign', stageId: 'c1', level: c1.level,
    won: true, time: 30, wavesSurvived: 3, kills: 5, planted: 2, shoveled: 0,
    dewFromDewbloom: 50, sweepersUsed: 0, bossKills: { monarch: 0, eliteMonarch: 0 }
  };
  g.emit('matchEnd', { report: dupReport });
  assert.equal(BB.Meta.coins(), firstReward, 'duplicate runId must not double-reward');
});

test('BB.Meta: upgrades deduct atomically, apply to buildRules, and daily refund restores coins', () => {
  const { g } = freshMeta();
  // Locked sprout fails
  const lockedRes = BB.Meta.buyUpgrade('twinPod');
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedRes.reason, 'locked');

  // Short coins fails
  const shortRes = BB.Meta.buyUpgrade('pipPod');
  assert.equal(shortRes.ok, false);
  assert.equal(shortRes.reason, 'coins');

  // Grant coins via save and buy tier 1 pipPod
  BB.Save.data.coins = 500;
  BB.Save.write();
  const info0 = BB.Meta.upgradeInfo('pipPod');
  const cost1 = info0.nextCost;
  const buy = BB.Meta.buyUpgrade('pipPod');
  assert.equal(buy.ok, true);
  assert.equal(BB.Meta.coins(), 500 - cost1);
  assert.equal(BB.Meta.upgradeInfo('pipPod').tier, 1);

  // buildRules applies tier 1 upgrade over base stats
  const rules = BB.Stages.buildRules('c1', BB.Save.data);
  assert.equal(rules.upgrades.pipPod, 1);

  // Refund returns coins and resets tier to 0
  assert.equal(BB.Meta.canRefund(), true);
  const ref = BB.Meta.refundAll();
  assert.equal(ref.ok, true);
  assert.equal(ref.refunded, cost1);
  assert.equal(BB.Meta.coins(), 500);
  assert.equal(BB.Meta.upgradeInfo('pipPod').tier, 0);
  assert.equal(BB.Meta.canRefund(), false, 'daily refund limit must be enforced');
});

test('BB.Meta: tasks prevent double-claim and Coin Garden plants/harvests safely', () => {
  const { g } = freshMeta();
  const tasks = BB.Meta.tasks();
  assert.ok(tasks.length > 0);
  // Complete first daily task manually in save to test claim idempotency
  const daily = BB.Save.data.tasks.daily[0];
  const taskDef = tasks.find((t) => t.id === daily.id);
  daily.progress = taskDef.goal;
  BB.Save.write();

  const c0 = BB.Meta.coins();
  const claim1 = BB.Meta.claimTask(daily.id);
  assert.equal(claim1.ok, true);
  assert.equal(BB.Meta.coins(), c0 + taskDef.reward);
  const claim2 = BB.Meta.claimTask(daily.id);
  assert.equal(claim2.ok, false, 'cannot double-claim task');
  assert.equal(BB.Meta.coins(), c0 + taskDef.reward);

  // Coin Garden lifecycle + clock-rollback safety
  const t0 = 1_700_000_000_000;
  const pl = BB.Meta.plantGarden(0, t0);
  assert.equal(pl.ok, true);
  assert.equal(BB.Meta.garden(t0 + 1000).plots[0].state, 'GROWING');
  // Clock moved back should not crash or yield negative progress
  const back = BB.Meta.garden(t0 - 5000);
  assert.ok(back.plots[0].progress >= 0);
  const tReady = t0 + P.GARDEN.GROW_SECONDS * 1000 + 100;
  assert.equal(BB.Meta.garden(tReady).plots[0].state, 'READY');
  const beforeH = BB.Meta.coins();
  const hv = BB.Meta.harvestGarden(0, tReady);
  assert.equal(hv.ok, true);
  assert.equal(BB.Meta.coins(), beforeH + P.GARDEN.HARVEST_COINS);
  assert.equal(BB.Meta.garden(tReady).plots[0].state, 'EMPTY');
});

test('Boss (monarch): crown slow-immunity, phase transitions, sweeper knockback, and bossDefeated reward', () => {
  const { g } = freshMeta();
  g.start({ stageId: 'c6' });
  g._updateWaves = function () {};
  const boss = g.spawnEnemy('monarch', 2);
  assert.equal(boss.boss, true);
  assert.equal(boss.phase, 1);
  assert.ok(boss.armor && boss.armor.kind === 'crown');

  // While crown is intact, frost does damage but cannot slow boss
  BB.Enemies.damage(boss, 20, g, { slow: true });
  assert.equal(boss.slowT, 0, 'boss must be immune to slow while crown is intact');

  // Sweeper knocks boss back instead of instant-killing it
  let knocked = 0;
  g.on('bossKnockback', () => knocked++);
  boss.x = C.SWEEPER_TRIGGER_X - 5;
  run(g, 0.25);
  assert.ok(knocked >= 1, 'sweeper must trigger bossKnockback');
  assert.notEqual(boss.state, 'DYING', 'sweeper must not instant-kill boss');

  // Break crown, trigger phases 2 and 3, then kill boss
  const phases = [];
  let defeated = 0;
  g.on('bossPhase', (d) => phases.push(d.phase));
  g.on('bossDefeated', () => defeated++);

  BB.Enemies.damage(boss, boss.armor.hp + 10, g, { slow: true });
  assert.equal(boss.armor, null);
  BB.Enemies.damage(boss, 10, g, { slow: true });
  assert.ok(boss.slowT > 0, 'boss can be slowed after crown pops');

  // Push into phase 2 and phase 3
  BB.Enemies.damage(boss, Math.ceil(boss.maxHp * 0.4), g);
  g.update(STEP);
  BB.Enemies.damage(boss, Math.ceil(boss.maxHp * 0.35), g);
  g.update(STEP);
  assert.ok(phases.includes(2) || boss.phase >= 2);
  assert.equal(boss.phase, 3);
  assert.equal(boss.enraged, true);

  // Kill boss
  BB.Enemies.damage(boss, boss.hp + 100, g);
  assert.equal(boss.state, 'DYING');
  assert.equal(defeated, 1);
  assert.equal(g.stats.bossKills.monarch, 1);
});

test('Endless mode: deterministic endlessWave, loss pays capped coins and updates endlessBest', () => {
  const { g } = freshMeta();
  g.start({ stageId: 'endless' });
  assert.equal(g.rules.mode, 'endless');
  assert.equal(g.wave.endless, true);
  assert.equal(g.wave.total, Infinity);

  const w1a = BB.Stages.endlessWave(1, g.rules);
  const w1b = BB.Stages.endlessWave(1, g.rules);
  assert.deepEqual(w1a.enemies, w1b.enemies, 'endlessWave must be deterministic');

  // Simulate surviving 4 waves then losing lane 0
  g.stats.wavesSurvived = 4;
  g.sweepers[0].state = 'USED';
  const e = g.spawnEnemy('gloomling', 0);
  e.x = C.HOUSE_X - 10;
  g._checkEnd();
  assert.equal(g.state, 'LOST');
  assert.ok(BB.Meta.coins() > 0, 'endless loss should pay wave survival coins');
  const best = BB.Meta.endlessBest();
  assert.equal(best.length, 1);
  assert.equal(best[0].waves, 4);
});
