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
    'js/challenges.js', 'js/expeditions.js',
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

// Star bonuses and achievement payouts sit on top of the base rewards. The base-reward tests below check exact coin
// math, so freshMeta() turns those bonus systems off unless a test passes { bonus: true }. tests/features.test.js
// covers the bonus systems themselves.
const BONUS = { starBonus: P.REWARDS.starBonus, achievements: P.ACHIEVEMENTS };

function freshMeta(initialStorage, opts) {
  const bonus = !!(opts && opts.bonus);
  P.REWARDS.starBonus = bonus ? BONUS.starBonus : 0;
  P.ACHIEVEMENTS = bonus ? BONUS.achievements : [];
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
  const crop = P.GARDEN.CROPS[0], stageMs = crop.growSeconds * 1000 / P.GARDEN.STAGES;
  const pl = BB.Meta.plantGarden(0, crop.id, t0);
  assert.equal(pl.ok, true);
  assert.equal(BB.Meta.garden(t0 + 1000).plots[0].state, 'GROWING');
  // Clock moved back should not crash or yield negative progress
  const back = BB.Meta.garden(t0 - 5000);
  assert.ok(back.plots[0].progress >= 0);
  let tReady = t0 + stageMs;
  for (let s = 1; s < P.GARDEN.STAGES; s++) { assert.equal(BB.Meta.waterGarden(0, tReady).ok, true); tReady += stageMs; }
  assert.equal(BB.Meta.garden(tReady).plots[0].state, 'READY');
  const beforeH = BB.Meta.coins();
  const hv = BB.Meta.harvestGarden(0, tReady);
  assert.equal(hv.ok, true);
  assert.equal(BB.Meta.coins(), beforeH + crop.sell);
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

test('Endgame special (s-conservatory): dusk, center blocked pillars, and two bosses in wave 5', () => {
  const { g } = freshMeta();
  const st = BB.Stages.get('s-conservatory');
  assert.ok(st && st.badge === 'Triple Boss');
  g.start({ stageId: 's-conservatory' });
  assert.equal(g.rules.dusk, true);
  assert.equal(g.rules.blocked.length, 2);
  assert.equal(g.canPlace(1, 4, 'dewbloom').reason, 'blocked');
  assert.equal(g.canPlace(3, 4, 'dewbloom').reason, 'blocked');
  assert.equal(g.rules.waves.length, 5);
  assert.ok(g.rules.waves[4].enemies.includes('monarch'));
  assert.ok(g.rules.waves[4].enemies.includes('eliteMonarch'));
});

/* ------------------------------------------------------------------ extended progression coverage (Lane E, batch 2) */

const DAY = 24 * 3600 * 1000;
// Local noon of a fixed date, so +/- a few hours never crosses midnight.
const NOON = new Date(2026, 5, 10, 12, 0, 0).getTime();

function withClock(ms) {
  let t = ms;
  BB.Meta.setClock(() => t);
  return { set(v) { t = v; }, add(d) { t += d; }, get() { return t; } };
}
function resetClock() { BB.Meta.setClock(null); }

function report(over) {
  return Object.assign({
    runId: 'r-' + Math.random().toString(36).slice(2), mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 60,
    wavesSurvived: 3, kills: 0, planted: 0, shoveled: 0, dewFromDewbloom: 0, sweepersUsed: 1,
    bossKills: { monarch: 0, eliteMonarch: 0 }
  }, over || {});
}

// Records the type and row of every enemy the game spawns.
function recordSpawns(g) {
  const list = [];
  const orig = g.spawnEnemy.bind(g);
  g.spawnEnemy = function (type, row, opts) { const e = orig(type, row, opts); list.push({ type: e.type, row: e.row, req: row }); return e; };
  return list;
}
// Kills every living enemy that walked past x (keeps a run going to the end without a real defence).
function autoKill(g, x) {
  for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < x) BB.Enemies.kill(e, g, 'test');
}
function runToEnd(g, maxSecs, killX) {
  return run(g, maxSecs, () => { autoKill(g, killX == null ? 900 : killX); });
}

test('c1: only Dewbloom + Pip Pod cards, and only Gloomlings ever spawn', () => {
  const { g } = freshMeta();
  g.start({ stageId: 'c1' });
  assert.deepEqual(Object.keys(g.cards), ['dewbloom', 'pipPod']);
  assert.deepEqual(g.rules.cardOrder, ['dewbloom', 'pipPod']);
  assert.equal(g.canPlace(2, 2, 'stonecap').reason, 'unknown');
  const spawns = recordSpawns(g);
  runToEnd(g, 400);
  assert.equal(g.state, 'WON');
  assert.ok(spawns.length >= 7, 'c1 spawns all its waves (got ' + spawns.length + ')');
  assert.ok(spawns.every((s) => s.type === 'gloomling'), 'c1 spawned ' + [...new Set(spawns.map((s) => s.type))]);
});

test('every campaign stage: cardOrder = stage sprouts, spawned roster within stage enemies', () => {
  freshMeta();
  for (const st of P.CAMPAIGN) {
    const g = new BB.Game();
    g.start({ stageId: st.id });
    assert.deepEqual(g.rules.cardOrder, st.sprouts, st.id);
    assert.deepEqual(Object.keys(g.cards), st.sprouts, st.id);
    const spawns = recordSpawns(g);
    runToEnd(g, 600);
    assert.equal(g.state, 'WON', st.id + ' ends');
    const allowed = new Set(st.enemies.concat(st.boss ? ['gloomling'] : []));
    for (const s of spawns) assert.ok(allowed.has(s.type), st.id + ' spawned ' + s.type);
    if (st.boss) assert.ok(spawns.some((s) => s.type === st.boss), st.id + ' spawns its boss');
  }
});

test('stage scaling: hp/armor/speed per level, speed capped, bosses unscaled, spawned enemies use it', () => {
  freshMeta();
  const S = P.SCALING;
  for (const lvl of [1, 3, 6, 7]) {
    const st = P.CAMPAIGN.find((s) => s.level === lvl) || P.SPECIALS.find((s) => s.level === lvl);
    const rules = BB.Stages.buildRules(st.id, BB.Save.data);
    assert.equal(rules.level, lvl);
    const base = C.ENEMIES.gloomling, cap = C.ENEMIES.capped, hop = C.ENEMIES.hopper;
    assert.equal(rules.enemies.gloomling.hp, Math.round(base.hp * (1 + S.HP_PER_LEVEL * (lvl - 1))), 'hp L' + lvl);
    assert.equal(rules.enemies.capped.armor.hp, Math.round(cap.armor.hp * (1 + S.ARMOR_PER_LEVEL * (lvl - 1))), 'armor L' + lvl);
    const spM = Math.min(S.SPEED_MAX_MULT, 1 + S.SPEED_PER_LEVEL * (lvl - 1));
    assert.ok(Math.abs(rules.enemies.gloomling.speed - base.speed * spM) < 1e-9, 'speed L' + lvl);
    if (hop.speedAfterLeap) assert.ok(Math.abs(rules.enemies.hopper.speedAfterLeap - hop.speedAfterLeap * spM) < 1e-9);
    assert.equal(rules.enemies.monarch.hp, C.ENEMIES.monarch.hp, 'boss unscaled');
    assert.equal(rules.enemies.eliteMonarch.armor.hp, C.ENEMIES.eliteMonarch.armor.hp, 'boss armor unscaled');
  }
  // speed cap: a hypothetical level 20 is clamped at SPEED_MAX_MULT
  const s20 = BB.Stages.scaleEnemy(C.ENEMIES.gloomling, 20);
  assert.ok(Math.abs(s20.speed - C.ENEMIES.gloomling.speed * S.SPEED_MAX_MULT) < 1e-9);
  // rules are deep copies: mutating them never touches CFG
  const r = BB.Stages.buildRules('c5', BB.Save.data);
  r.enemies.capped.armor.hp = 1; r.defenders.pipPod.cost = 1;
  assert.notEqual(C.ENEMIES.capped.armor.hp, 1);
  assert.notEqual(C.DEFENDERS.pipPod.cost, 1);
  // spawned enemies read the scaled stats
  const g = new BB.Game();
  g.start({ stageId: 'c5' });
  const e = g.spawnEnemy('capped', 2);
  assert.equal(e.hp, g.rules.enemies.capped.hp);
  assert.equal(e.armor.hp, g.rules.enemies.capped.armor.hp);
  assert.ok(e.hp > C.ENEMIES.capped.hp);
});

test('s-choke: closed lanes never get an enemy (incl. boss summons) and refuse every tile; blocked tiles refuse', () => {
  const { g } = freshMeta();
  g.start({ stageId: 's-choke' });
  const closed = g.rules.lanesOpen.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
  assert.deepEqual(closed, [0, 4]);
  g.dew = 99999;
  for (const r of closed) for (let c = 0; c < C.COLS; c++) {
    for (const id of Object.keys(g.cards)) {
      g.cards[id].cooldownLeft = 0;
      assert.equal(g.canPlace(r, c, id).reason, 'closed', `r${r}c${c} ${id}`);
      assert.equal(g.tryPlace(r, c, id), false);
    }
  }
  for (const [r, c] of P.SPECIALS.find((s) => s.id === 's-choke').rules.blocked) {
    assert.equal(g.canPlace(r, c, 'dewbloom').reason, 'blocked');
    assert.equal(g.tryPlace(r, c, 'dewbloom'), false);
  }
  assert.equal(g.defenders.length, 0);
  assert.equal(g.dew, 99999, 'refusals spend nothing');
  // direct spawn requests into a closed lane are redirected
  assert.ok(!closed.includes(g.spawnEnemy('gloomling', 0).row));
  assert.ok(!closed.includes(g.spawnEnemy('gloomling', 4).row));
  g.enemies.length = 0;
  const spawns = recordSpawns(g);
  let sawClosed = false;
  // Let the Elite Monarch live a while (kill line further left) so it summons.
  run(g, 600, () => { autoKill(g, 500); if (g.enemies.some((e) => closed.includes(e.row))) sawClosed = true; });
  assert.equal(g.state, 'WON');
  assert.ok(spawns.some((s) => s.type === 'eliteMonarch'));
  assert.equal(sawClosed, false, 'an enemy appeared in a closed lane');
  assert.ok(spawns.every((s) => !closed.includes(s.row)));
});

test('endless: waves deterministic across games, flag every 5th, elite every 10th, hp scales per wave', () => {
  freshMeta();
  const rules = BB.Stages.buildRules('endless', BB.Save.data);
  assert.equal(rules.waves, null);
  for (let n = 1; n <= 30; n++) {
    const a = BB.Stages.endlessWave(n, rules), b = BB.Stages.endlessWave(n, BB.Stages.buildRules('endless', BB.Save.data));
    assert.deepEqual(a, b, 'wave ' + n);
    assert.equal(a.flag, n % 5 === 0, 'flag ' + n);
    assert.equal(a.enemies.includes('eliteMonarch'), n % 10 === 0, 'elite ' + n);
    if (n % 5 === 0) assert.ok(a.enemies.includes('banner'));
    for (const id of a.enemies) {
      const pe = P.ENDLESS.pool.find((p) => p.id === id);
      if (pe) assert.ok(pe.fromWave <= n, id + ' too early at wave ' + n);
    }
  }
  assert.ok(BB.Stages.endlessWave(20, rules).mult.hp > BB.Stages.endlessWave(2, rules).mult.hp);
  // Two real games produce the same spawn sequence
  const seqs = [0, 1].map(() => {
    const g = new BB.Game();
    g.start({ stageId: 'endless' });
    const sp = recordSpawns(g);
    run(g, 400, () => autoKill(g, 900));
    return sp.slice(0, 60).map((s) => s.type + '@' + s.row).join(',');
  });
  assert.equal(seqs[0], seqs[1]);
  // Elite at wave 10 spawns with Endless hp scaling
  const g = new BB.Game();
  g.start({ stageId: 'endless' });
  const sp = recordSpawns(g);
  let elite = null;
  run(g, 3000, () => {
    if (!elite) elite = g.enemies.find((e) => e.type === 'eliteMonarch') || null;
    autoKill(g, 900);
    return !elite;
  });
  assert.ok(elite, 'elite spawned');
  assert.equal(g.wave.index, 10, 'elite first appears in wave 10');
  const w10 = BB.Stages.endlessWave(10, g.rules);
  assert.equal(elite.maxHp, Math.round(C.ENEMIES.eliteMonarch.hp * w10.bossMult.hp));
  assert.ok(sp.filter((s) => s.type === 'eliteMonarch').length === 1);
});

test('matchEnd fires exactly once per run (win, loss, extra ticks); restart/toMenu emit none', () => {
  const { g } = freshMeta();
  const ends = [];
  g.on('matchEnd', (d) => ends.push(d.report));
  g.start({ stageId: 'c1' });
  runToEnd(g, 400);
  assert.equal(g.state, 'WON');
  g._checkEnd(); g._checkEnd(); g.update(STEP);
  assert.equal(ends.length, 1);
  assert.equal(ends[0].won, true);
  assert.equal(ends[0].wavesSurvived, 3);
  assert.equal(ends[0].runId, g.runId);
  // loss
  g.start({ stageId: 'c1' });
  const runB = g.runId;
  assert.notEqual(runB, ends[0].runId);
  g.sweepers.forEach((s) => (s.state = 'USED'));
  g.spawnEnemy('gloomling', 2).x = C.HOUSE_X - 5;
  g.update(STEP);
  assert.equal(g.state, 'LOST');
  g._checkEnd(); g._checkEnd();
  assert.equal(ends.length, 2);
  assert.equal(ends[1].won, false);
  // restart mid-match and toMenu mid-match: nothing
  g.start({ stageId: 'c1' });
  run(g, 5);
  g.restart();
  run(g, 5);
  g.pause();
  g.toMenu();
  assert.equal(ends.length, 2);
});

test('rewards are idempotent per runId (every mode); rewardedRuns keeps the last 50', () => {
  freshMeta();
  const r1 = report({ stageId: 'c1' });
  assert.ok(BB.Meta.applyReport(r1));
  const c = BB.Meta.coins();
  assert.equal(c, P.REWARDS.campaignFirst[1]);
  assert.equal(BB.Meta.applyReport(r1), null);
  assert.equal(BB.Meta.applyReport(Object.assign({}, r1)), null);
  assert.equal(BB.Meta.coins(), c);
  const e1 = report({ mode: 'endless', stageId: 'endless', won: false, wavesSurvived: 6 });
  BB.Meta.applyReport(e1); BB.Meta.applyReport(e1);
  assert.equal(BB.Meta.coins(), c + 30);
  assert.equal(BB.Meta.endlessBest().length, 1);
  // replay pays floor(first*0.3/5)*5
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  assert.equal(BB.Meta.coins(), c + 30 + Math.floor(P.REWARDS.campaignFirst[1] * P.REWARDS.replayFraction / 5) * 5);
  // bad reports ignored
  assert.equal(BB.Meta.applyReport(null), null);
  assert.equal(BB.Meta.applyReport({ runId: '' }), null);
  for (let i = 0; i < 60; i++) BB.Meta.applyReport(report({ mode: 'campaign', won: false, runId: 'x' + i }));
  assert.equal(BB.Save.data.rewardedRuns.length, 50);
  assert.equal(BB.Save.data.rewardedRuns.at(-1), 'x59');
});

test('first-clear unlock chain c1..c6: sprouts in order, next stage + specials open, coins add up', () => {
  const { g } = freshMeta();
  const order = [];
  let expectCoins = 0;
  for (let i = 0; i < P.CAMPAIGN.length; i++) {
    const st = P.CAMPAIGN[i];
    assert.equal(BB.Meta.isStageUnlocked(st.id), true, st.id + ' open');
    if (i + 1 < P.CAMPAIGN.length) assert.equal(BB.Meta.isStageUnlocked(P.CAMPAIGN[i + 1].id), false);
    assert.equal(BB.Meta.nextStageId(), st.id);
    assert.ok(BB.Meta.startOptions(st.id));
    if (i + 1 < P.CAMPAIGN.length) assert.equal(BB.Meta.startOptions(P.CAMPAIGN[i + 1].id), null);
    // play through the real game (auto-kill), so the report comes from matchEnd
    g.start(BB.Meta.startOptions(st.id));
    assert.deepEqual(g.rules.cardOrder, st.sprouts);
    runToEnd(g, 600);
    assert.equal(g.state, 'WON', st.id);
    const lr = BB.Meta.lastResult;
    assert.equal(lr.breakdown.find((b) => b.label === 'First clear').coins, P.REWARDS.campaignFirst[st.level], st.id + ' first clear pay');
    // plus boss kills, star bonuses and any achievements unlocked by this clear
    expectCoins += lr.coinsEarned;
    order.push(lr.newSprout);
    assert.equal(BB.Meta.progress().cleared, i + 1);
  }
  assert.deepEqual(order, ['stonecap', 'frostThistle', 'emberGourd', 'twinPod', null, 'lumenBulb', 'brambleMat', null, null, null, null, 'prismLily', 'healingMoss', 'solarVine', 'mirrorFern', 'crystalThorn', null, 'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom', null, null, 'sunLance',
    null, 'rustNettle', null, null, null, 'satelliteDaisy', null, 'novaBud', null, null, null, null]);
  assert.deepEqual(BB.Save.data.unlockedSprouts.slice().sort(), C.CARD_ORDER.slice().sort());
  assert.equal(BB.Meta.coins(), expectCoins);
  assert.equal(BB.Meta.nextStageId(), P.CAMPAIGN[P.CAMPAIGN.length - 1].id, 'all cleared -> last stage');
  for (const sp of P.SPECIALS) assert.equal(BB.Meta.isStageUnlocked(sp.id), !sp.needs && !sp.price, sp.id); // Boss Rush also needs Challenge clears, priced stages a purchase
  // specials open exactly at their requirement
  freshMeta();
  const opened = {};
  for (const st of P.CAMPAIGN) {
    const lr = BB.Meta.applyReport(report({ stageId: st.id, level: st.level }));
    opened[st.id] = lr.newlyUnlockedStages;
  }
  assert.deepEqual(opened.c1, ['c2']);
  assert.deepEqual(opened.c2.sort(), ['c3', 's-dusk']);
  assert.deepEqual(opened.c3.sort(), ['c4', 's-pool', 's-tiny']);
  assert.deepEqual(opened.c4.sort(), ['c5', 's-belt', 's-choke', 's-city', 's-roof', 's-silly']);
  assert.deepEqual(opened.c5.sort(), ['c6', 's-ambush', 's-clop', 's-eave', 's-eclipse', 's-stand', 's-swamp']);
  assert.deepEqual(opened.c6.sort(), ['c7', 's-chimney', 's-column', 's-conservatory', 's-flood', 's-frozen', 's-gauntlet', 's-monsoon', 's-twin']);
  assert.deepEqual(opened.c10.sort(), ['c11', 's-critical', 's-rift']);
  // a lost campaign report clears nothing
  freshMeta();
  BB.Meta.applyReport(report({ stageId: 'c1', won: false }));
  assert.equal(BB.Meta.isStageUnlocked('c2'), false);
  assert.equal(BB.Meta.coins(), 0);
});

test('special stages: first clear pays specialFirst, then specialReplay; cardOrder = unlocked sprouts', () => {
  freshMeta();
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  BB.Meta.applyReport(report({ stageId: 'c2', level: 2 }));
  const c0 = BB.Meta.coins();
  const rules = BB.Stages.buildRules('s-dusk', BB.Save.data);
  assert.deepEqual(rules.cardOrder, ['dewbloom', 'pipPod', 'stonecap', 'frostThistle'].filter((id) => BB.Save.data.unlockedSprouts.includes(id)));
  assert.equal(rules.dusk, true);
  assert.equal(rules.skyDew.min, 7);
  BB.Meta.applyReport(report({ mode: 'special', stageId: 's-dusk', level: 3 }));
  assert.equal(BB.Meta.coins(), c0 + P.REWARDS.specialFirst);
  BB.Meta.applyReport(report({ mode: 'special', stageId: 's-dusk', level: 3 }));
  assert.equal(BB.Meta.coins(), c0 + P.REWARDS.specialFirst + P.REWARDS.specialReplay);
  assert.equal(BB.Save.data.specialClears['s-dusk'], 2);
  assert.equal(BB.Save.data.counters.specialsCleared, 1);
  // a locked special cannot be started through Meta
  assert.equal(BB.Meta.startOptions('s-choke'), null);
});

test('claimTask: daily and milestone claim exactly once; notDone / unknown refused', () => {
  freshMeta();
  const notDone = BB.Meta.tasks().find((t) => !t.done);
  assert.equal(BB.Meta.claimTask(notDone.id).reason, 'notDone');
  assert.equal(BB.Meta.claimTask('nope').reason, 'unknown');
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  const m = BB.Meta.tasks().find((t) => t.id === 'm-first');
  assert.equal(m.done, true);
  const c0 = BB.Meta.coins();
  assert.equal(BB.Meta.claimTask('m-first').ok, true);
  assert.equal(BB.Meta.coins(), c0 + m.reward);
  assert.equal(BB.Meta.claimTask('m-first').reason, 'claimed');
  assert.equal(BB.Meta.coins(), c0 + m.reward);
  // persisted: reload from storage keeps claimed
  BB.Save.load();
  assert.equal(BB.Meta.tasks().find((t) => t.id === 'm-first').claimed, true);
  assert.equal(BB.Meta.claimTask('m-first').ok, false);
  // daily via a real report field (planted is summed across matches)
  const daily = BB.Meta.tasks().filter((t) => t.kind === 'daily');
  const pick = daily[0];
  for (let i = 0; i < 3; i++) {
    const over = { won: false };
    over[pick.stat === 'endlessWavesBest' ? 'wavesSurvived' : pick.stat] = pick.goal;
    if (pick.stat === 'endlessWavesBest') { over.mode = 'endless'; over.stageId = 'endless'; }
    if (pick.stat === 'cleanClears') { over.won = true; over.sweepersUsed = 0; }
    BB.Meta.applyReport(report(over));
  }
  const after = BB.Meta.tasks().find((t) => t.id === pick.id);
  assert.equal(after.done, true, pick.id);
  assert.equal(after.progress, pick.goal, 'progress clamps at goal');
  const c1 = BB.Meta.coins();
  assert.equal(BB.Meta.claimTask(pick.id).ok, true);
  assert.equal(BB.Meta.claimTask(pick.id).ok, false);
  assert.equal(BB.Meta.coins(), c1 + pick.reward);
});

test('buyUpgrade: atomic on failure; applied on the NEXT start only, never mid-match', () => {
  const { g } = freshMeta();
  BB.Save.data.coins = P.UPGRADE_COSTS[0] - 1;
  const before = JSON.stringify(BB.Save.data);
  assert.equal(BB.Meta.buyUpgrade('pipPod').reason, 'coins');
  assert.equal(JSON.stringify(BB.Save.data), before, 'failed buy changes nothing');
  assert.equal(BB.Meta.buyUpgrade('stonecap').reason, 'locked');
  assert.equal(BB.Meta.buyUpgrade('bogus').ok, false);
  BB.Save.data.coins = 10000;
  g.start({ stageId: 'c1' });
  g.dew = 1000;
  g.cards.pipPod.cooldownLeft = 0;
  g.tryPlace(2, 1, 'pipPod');
  const baseFire = C.DEFENDERS.pipPod.fireInterval;
  assert.equal(g.rules.defenders.pipPod.fireInterval, baseFire);
  const res = BB.Meta.buyUpgrade('pipPod');
  assert.equal(res.ok, true);
  assert.equal(BB.Meta.coins(), 10000 - P.UPGRADE_COSTS[0]);
  assert.equal(BB.Save.data.upgrades.pipPod, 1);
  // persisted with the coins in one write
  const saved = JSON.parse(global.localStorage.getItem(P.SAVE_KEY));
  assert.equal(saved.upgrades.pipPod, 1);
  assert.equal(saved.coins, 10000 - P.UPGRADE_COSTS[0]);
  // mid-match: unchanged
  assert.equal(g.rules.defenders.pipPod.fireInterval, baseFire);
  assert.equal(g.rules.upgrades.pipPod, 0);
  // shots fired by the planted Pip Pod still use the base interval
  g._updateWaves = function () {};
  g.spawnEnemy('gloomling', 2).hp = 1e9;
  const shots = [];
  g.on('shoot', () => shots.push(g.time));
  run(g, 12);
  const gaps = shots.slice(1).map((t, i) => t - shots[i]);
  assert.ok(gaps.length >= 3);
  assert.ok(gaps.every((d) => Math.abs(d - baseFire) < 0.05), 'mid-match interval ' + gaps.map((d) => d.toFixed(2)));
  // next start: tier applied
  g.start({ stageId: 'c1' });
  assert.equal(g.rules.defenders.pipPod.fireInterval, P.UPGRADES.pipPod.tiers[0].fireInterval);
  assert.equal(g.rules.upgrades.pipPod, 1);
  // max tier
  BB.Meta.buyUpgrade('pipPod'); BB.Meta.buyUpgrade('pipPod');
  assert.equal(BB.Meta.buyUpgrade('pipPod').reason, 'max');
  assert.equal(BB.Meta.upgradeInfo('pipPod').nextCost, null);
  assert.equal(BB.Save.data.counters.maxTier, 3);
  // classic rules ignore upgrades
  g.start();
  assert.equal(g.rules.defenders.pipPod.fireInterval, baseFire);
});

test('refund: once per local day, "none" does not consume it, resets next day', () => {
  freshMeta();
  const clk = withClock(NOON);
  try {
    BB.Save.data.coins = 2000;
    assert.equal(BB.Meta.refundAll().reason, 'none');
    assert.equal(BB.Meta.canRefund(), true);
    BB.Meta.buyUpgrade('pipPod'); BB.Meta.buyUpgrade('pipPod'); BB.Meta.buyUpgrade('dewbloom');
    const spent = P.UPGRADE_COSTS[0] * 2 + P.UPGRADE_COSTS[1];
    assert.equal(BB.Meta.coins(), 2000 - spent);
    const r = BB.Meta.refundAll();
    assert.equal(r.ok, true);
    assert.equal(r.refunded, spent);
    assert.equal(BB.Meta.coins(), 2000);
    assert.equal(BB.Save.data.counters.maxTier, 2, 'lifetime maxTier survives refund');
    BB.Meta.buyUpgrade('pipPod');
    clk.add(6 * 3600 * 1000); // same day, evening
    assert.equal(BB.Meta.canRefund(), false);
    assert.equal(BB.Meta.refundAll().reason, 'limit');
    assert.equal(BB.Save.data.upgrades.pipPod, 1);
    clk.set(NOON + DAY);
    assert.equal(BB.Meta.canRefund(), true);
    assert.equal(BB.Meta.refundAll().ok, true);
    assert.equal(BB.Meta.coins(), 2000);
  } finally { resetClock(); }
});

test('Coin Garden: plant, water every stage, sell once; refusals, clock rollback, counters', () => {
  freshMeta();
  const [free, packet] = P.GARDEN.CROPS, n = P.GARDEN.STAGES;
  const ms = free.growSeconds * 1000 / n;
  const plot = (t, i = 0) => BB.Meta.garden(t).plots[i];
  const t0 = NOON;
  assert.equal(BB.Meta.harvestGarden(0, t0).reason, 'empty');
  assert.equal(BB.Meta.waterGarden(0, t0).reason, 'empty');
  assert.equal(BB.Meta.plantGarden(3, free.id, t0).reason, 'bounds');
  assert.equal(BB.Meta.plantGarden(-1, free.id, t0).reason, 'bounds');
  assert.equal(BB.Meta.plantGarden(0, 'nope', t0).reason, 'crop');
  // other crops need a seed packet from a battle; a report pays its packets once
  assert.equal(BB.Meta.plantGarden(0, packet.id, t0).reason, 'seeds');
  const rep = report({ mode: 'campaign', stageId: 'c1', won: false, seeds: { [packet.id]: 1, bogus: 5, [free.id]: 3 } });
  assert.deepEqual(BB.Meta.applyReport(rep).seeds, { [packet.id]: 1 });
  assert.equal(BB.Meta.applyReport(rep), null);
  assert.deepEqual(BB.Save.data.coinGarden.seeds, { [packet.id]: 1 });
  BB.Save.load();
  assert.equal(BB.Meta.plantGarden(2, packet.id, t0).ok, true);
  assert.equal(BB.Meta.plantGarden(1, packet.id, t0).reason, 'seeds', 'the packet is used up');
  BB.Save.data.coins = 0;
  // the free seed always works
  assert.equal(BB.Meta.plantGarden(0, free.id, t0).ok, true);
  assert.equal(BB.Meta.plantGarden(0, free.id, t0).reason, 'busy');
  let v = plot(t0 + ms - 1);
  assert.equal(v.state, 'GROWING');
  assert.equal(v.remaining, 1);
  assert.equal(BB.Meta.waterGarden(0, t0 + ms - 1).reason, 'growing');
  // unwatered, it waits forever at the end of the stage
  v = plot(t0 + ms * 100);
  assert.equal(v.state, 'THIRSTY');
  assert.ok(Math.abs(v.progress - 1 / n) < 1e-9);
  assert.equal(BB.Meta.harvestGarden(0, t0 + ms * 100).reason, 'thirsty');
  // clock moved back 1h: the stage restarts at the earlier time
  const back = t0 - 3600 * 1000;
  assert.equal(plot(back).progress, 0);
  assert.equal(BB.Save.data.coinGarden.plots[0].plantedAt, back);
  let t = back + ms;
  for (let s = 1; s < n; s++) {
    assert.equal(BB.Meta.waterGarden(0, t).ok, true);
    assert.equal(BB.Meta.waterGarden(0, t).reason, 'growing', 'no double watering');
    assert.equal(BB.Meta.harvestGarden(0, t + ms - 1).reason, 'growing');
    t += ms;
  }
  assert.equal(plot(t).state, 'READY');
  assert.equal(BB.Meta.waterGarden(0, t).reason, 'ready');
  const h = BB.Meta.harvestGarden(0, t);
  assert.equal(h.coins, free.sell);
  assert.equal(BB.Meta.harvestGarden(0, t).reason, 'empty');
  assert.equal(BB.Meta.coins(), free.sell);
  assert.equal(BB.Save.data.counters.gardenHarvests, 1);
  // setClock drives the default "now"; crop and stage survive a reload
  const clk = withClock(t0);
  try {
    assert.equal(BB.Meta.plantGarden(1).ok, true);
    clk.add(ms);
    assert.equal(BB.Meta.waterGarden(1).ok, true);
    BB.Save.load();
    v = BB.Meta.garden().plots[1];
    assert.deepEqual([v.state, v.crop, v.stage], ['GROWING', free.id, 1]);
    assert.equal(BB.Meta.garden().plots[2].crop, packet.id);
  } finally { resetClock(); }
});

test('Seed packets: 0-2 per stage from Gloomlings, sometimes none, all reported even if not picked up', () => {
  const { g } = freshMeta();
  const seen = { 0: 0, 1: 0, 2: 0 };
  let last = null;
  g.on('matchEnd', (d) => { last = d.report; });
  // the plan for many matches
  for (let s = 1; s <= 600; s++) {
    g.start({ stageId: 'c5', seed: s });
    g._planSeedDrops(s * 7919);
    seen[Object.keys(g._seedPlan).length]++;
  }
  P.GARDEN.DROP_CHANCES.forEach((c, i) => assert.ok(Math.abs(seen[i] / 600 - c) < 0.08, i + ' packets: ' + seen[i] + '/600'));
  // a real match: force one packet onto the very last Gloomling, which also ends the match
  g.start({ stageId: 'c1' });
  const total = g.rules.waves.reduce((n, w) => n + w.enemies.length, 0);
  g._seedPlan = { 1: 'pipPod', [total]: 'emberGourd' };
  let drops = 0;
  g.on('seedDrop', () => drops++);
  const dew = g.dew;
  runToEnd(g, 400);
  assert.equal(g.state, 'WON');
  assert.equal(drops, 2);
  assert.deepEqual(last.seeds, { pipPod: 1, emberGourd: 1 });
  assert.equal(g.stats.dewCollected, 0, 'packets are never dew');
  assert.deepEqual(BB.Save.data.coinGarden.seeds, { pipPod: 1, emberGourd: 1 });
  // clicking a packet collects it without counting it twice
  g.start({ stageId: 'c1' });
  g._seedPlan = { 1: 'pipPod' };
  BB.Enemies.kill(g.spawnEnemy('gloomling', 2), g, 'test');
  const p = g.pickups.find((q) => q.source === 'seed');
  assert.ok(g.tryCollectAt(p.x, p.y));
  assert.deepEqual(g.stats.seeds, { pipPod: 1 });
  // classic mode has no garden economy
  g.start();
  assert.deepEqual(g._seedPlan, {});
});

test('Coin Garden: crops are worth raising, and plots from older saves still pay out', () => {
  freshMeta();
  assert.ok(P.GARDEN.CROPS[0].free, 'a player with no packets can always plant');
  P.GARDEN.CROPS.forEach((c, i) => {
    assert.ok(C.DEFENDERS[c.id] && c.sell > 0, c.id);
    if (i) assert.ok(c.dropWeight > 0 && c.sell > P.GARDEN.CROPS[i - 1].sell, c.id + ' sells for more');
  });
  BB.Save.data = BB.Save.sanitize({ version: 1, coins: 7, coinGarden: { plots: [{ plantedAt: 5 }] } });
  assert.equal(BB.Meta.garden(NOON).plots[0].state, 'READY');
  assert.equal(BB.Meta.harvestGarden(0, NOON).ok, true);
  assert.equal(BB.Meta.coins(), 7 + P.GARDEN.CROPS[0].sell);
});

test('corrupt / hostile saves recover without throwing and repair invariants', () => {
  const cases = ['{oops', '[]', '"str"', '42', 'null', JSON.stringify({ version: 'x' })];
  for (const raw of cases) {
    global.localStorage = makeMockStorage({ [P.SAVE_KEY]: raw });
    const d = BB.Save.load();
    assert.equal(d.coins, 0, raw);
    assert.deepEqual(d.unlockedSprouts, ['dewbloom', 'pipPod'], raw);
    if (raw !== 'null') assert.equal(global.localStorage.getItem('bb.save.bak'), raw, 'backup for ' + raw);
    assert.doesNotThrow(() => { BB.Meta.init(); BB.Meta.tasks(); BB.Meta.stageList(); BB.Meta.garden(); });
  }
  // field-level garbage
  global.localStorage = makeMockStorage({ [P.SAVE_KEY]: JSON.stringify({
    version: 1, coins: -50, upgrades: { pipPod: 99, dewbloom: 'x', stonecap: -2 },
    stageProgress: { cleared: { c1: true, c2: true, c3: true, bogus: true, c4: 'yes' }, best: { c1: { time: -1 }, c2: { time: 33 } } },
    unlockedSprouts: ['dewbloom', 'hacked'], specialClears: { 's-dusk': 2.7, nope: 3 },
    tasks: { day: 'garbage', daily: [{ id: 'd-dew', progress: 'NaN' }, { id: 'zzz' }], milestones: { 'm-first': { claimed: 'true' } } },
    counters: { monarchKills: -3, gardenHarvests: 1.9 }, coinGarden: { plots: [{ plantedAt: 'soon' }, { plantedAt: 5 }] },
    endlessBest: [{ waves: 3, time: 10 }, { waves: 9, time: 1 }, { waves: 'x' }, null], rewardedRuns: [1, 'ok', ''],
    refunds: { day: 'bad', used: 5 }, settings: { muted: 'yes' }
  }) });
  const d = BB.Save.load();
  assert.equal(d.coins, 0);
  assert.deepEqual(d.upgrades, Object.assign(Object.fromEntries(C.CARD_ORDER.map((id) => [id, 0])), { pipPod: 3 }));
  assert.deepEqual(Object.keys(d.stageProgress.cleared).sort(), ['c1', 'c2', 'c3']);
  assert.deepEqual(d.stageProgress.best, { c2: { time: 33 } });
  // repair: c1..c3 cleared grants stonecap, frostThistle, emberGourd; bogus ids dropped; CARD_ORDER order
  assert.deepEqual(d.unlockedSprouts, C.CARD_ORDER.filter((id) => ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd'].includes(id)));
  assert.deepEqual(d.specialClears, { 's-dusk': 2 });
  assert.equal(d.tasks.day, '');
  assert.deepEqual(d.tasks.daily, [{ id: 'd-dew', progress: 0, claimed: false }]);
  assert.equal(d.tasks.milestones['m-first'].claimed, false);
  assert.equal(d.counters.monarchKills, 0);
  assert.equal(d.counters.gardenHarvests, 1);
  assert.equal(d.counters.campaignCleared, 3);
  assert.equal(d.counters.maxTier, 3);
  assert.equal(d.coinGarden.plots[0].plantedAt, null);
  assert.equal(d.coinGarden.plots[1].plantedAt, 5);
  assert.equal(d.coinGarden.plots.length, P.GARDEN.PLOTS);
  assert.deepEqual(d.endlessBest.map((x) => x.waves), [9, 3]);
  assert.equal(d.counters.endlessWavesBest, 9);
  assert.deepEqual(d.rewardedRuns, ['ok']);
  assert.deepEqual(d.refunds, { day: '', used: 0 });
  assert.equal(d.settings.muted, false);
  // the repaired save is written back and round-trips
  const again = BB.Save.sanitize(JSON.parse(global.localStorage.getItem(P.SAVE_KEY)));
  assert.deepEqual(again, d);
  // Meta works on it: next stage is c4, s-dusk unlocked
  BB.Meta.init();
  assert.equal(BB.Meta.nextStageId(), 'c4');
  assert.equal(BB.Meta.isStageUnlocked('s-dusk'), true);
  // storage that throws: memory fallback, nothing throws
  global.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  assert.doesNotThrow(() => { BB.Save.load(); BB.Save.write(); BB.Meta.init(); BB.Meta.applyReport(report()); });
  assert.equal(BB.Meta.coins(), P.REWARDS.campaignFirst[1]);
});

test('daily tasks: seeded per date, progress kept same day, re-rolled (unclaimed lost) on rollover', () => {
  freshMeta();
  const clk = withClock(NOON);
  try {
    BB.Meta.init();
    const day1 = BB.Meta.today();
    const ids1 = BB.Meta.tasks().filter((t) => t.kind === 'daily').map((t) => t.id);
    assert.equal(ids1.length, P.DAILY_COUNT);
    assert.equal(new Set(ids1).size, ids1.length);
    // same date in a fresh save picks the same dailies
    freshMeta();
    BB.Meta.init();
    assert.deepEqual(BB.Meta.tasks().filter((t) => t.kind === 'daily').map((t) => t.id), ids1);
    BB.Save.data.tasks.daily.forEach((t) => { t.progress = 1; });
    BB.Save.data.tasks.daily[0].claimed = true;
    BB.Save.write();
    clk.add(10 * 3600 * 1000); // 22:00 same day
    BB.Meta.init();
    assert.equal(BB.Meta.today(), day1);
    assert.ok(BB.Meta.tasks().filter((t) => t.kind === 'daily').every((t) => t.progress >= 1));
    // over the line
    clk.set(NOON + DAY);
    const list = BB.Meta.tasks().filter((t) => t.kind === 'daily');
    assert.notEqual(BB.Meta.today(), day1);
    assert.equal(BB.Save.data.tasks.day, BB.Meta.today());
    assert.ok(list.every((t) => t.progress === 0 && !t.claimed), 'fresh dailies');
    // milestones are not reset
    BB.Meta.applyReport(report({ stageId: 'c1' }));
    BB.Meta.claimTask('m-first');
    clk.add(DAY);
    assert.equal(BB.Meta.tasks().find((t) => t.id === 'm-first').claimed, true);
    // over a week the pick varies at least once
    const seen = new Set();
    for (let k = 0; k < 7; k++) { clk.add(DAY); seen.add(BB.Meta.tasks().filter((t) => t.kind === 'daily').map((t) => t.id).join()); }
    assert.ok(seen.size > 1);
  } finally { resetClock(); }
});

test('endless results: 0-wave run not recorded, top-5 sorted and capped, newBest only at #1', () => {
  freshMeta();
  const lr0 = BB.Meta.applyReport(report({ mode: 'endless', stageId: 'endless', won: false, wavesSurvived: 0, time: 12 }));
  assert.equal(lr0.newBest, false);
  assert.equal(lr0.coinsEarned, 0);
  assert.equal(BB.Meta.endlessBest().length, 0);
  // a real 0-wave endless loss through the game
  const { g } = freshMeta();
  g.start({ stageId: 'endless' });
  run(g, 1);
  g.sweepers[1].state = 'USED';
  g.spawnEnemy('gloomling', 1).x = C.HOUSE_X - 3;
  g.update(STEP);
  assert.equal(g.state, 'LOST');
  assert.equal(BB.Meta.lastResult.waves, 0);
  assert.equal(BB.Meta.endlessBest().length, 0);
  const runs = [[3, 50], [8, 40], [8, 90], [1, 5], [12, 300], [5, 70], [2, 9]];
  const bests = runs.map(([w, t]) => BB.Meta.applyReport(report({ mode: 'endless', stageId: 'endless', won: false, wavesSurvived: w, time: t })).newBest);
  assert.deepEqual(bests, [true, true, true, false, true, false, false]);
  assert.deepEqual(BB.Meta.endlessBest().map((b) => b.waves + '/' + b.time), ['12/300', '8/90', '8/40', '5/70', '3/50']);
  assert.equal(BB.Save.data.counters.endlessWavesBest, 12);
  // pay is capped
  const lr = BB.Meta.applyReport(report({ mode: 'endless', stageId: 'endless', won: false, wavesSurvived: 999, time: 5000 }));
  assert.equal(lr.coinsEarned, P.REWARDS.endlessCap);
});

test('Monarch defeat in a real c6 match: bossDefeated, counters, bossKill paid once (win or lose)', () => {
  const { g } = freshMeta();
  ['c1', 'c2', 'c3', 'c4', 'c5'].forEach((id, i) => BB.Meta.applyReport(report({ stageId: id, level: i + 1 })));
  const c0 = BB.Meta.coins();
  g.start(BB.Meta.startOptions('c6'));
  const defeated = [], phases = [];
  g.on('bossDefeated', () => defeated.push(1));
  g.on('bossPhase', (d) => phases.push(d.phase));
  let boss = null;
  run(g, 800, () => {
    if (!boss) boss = g.enemies.find((e) => e.type === 'monarch') || null;
    // kill everything except the boss; chip the boss down through its phases
    for (const e of g.enemies) {
      if (e.dead || e.state === 'DYING') continue;
      if (e === boss) { if (e.x < 1000) BB.Enemies.damage(e, 60, g, { source: 'projectile' }); }
      else if (e.x < 1000) BB.Enemies.kill(e, g, 'test');
    }
  });
  assert.ok(boss, 'monarch spawned in c6');
  assert.equal(g.state, 'WON');
  assert.equal(defeated.length, 2, 'the Elite Monarch of wave 3 and the Monarch');
  assert.deepEqual(phases, [2, 3]);
  assert.equal(g.stats.bossKills.monarch, 1);
  const lr = BB.Meta.lastResult;
  assert.equal(lr.coinsEarned, P.REWARDS.campaignFirst[6] + P.REWARDS.bossKill.monarch + P.REWARDS.bossKill.eliteMonarch);
  assert.equal(BB.Meta.coins(), c0 + lr.coinsEarned);
  assert.equal(BB.Save.data.counters.monarchKills, 1);
  assert.equal(BB.Meta.tasks().find((t) => t.id === 'm-monarch').done, true);
  // the same report again pays nothing
  g.emit('matchEnd', { report: g.buildReport(true) });
  assert.equal(BB.Meta.coins(), c0 + lr.coinsEarned);
  assert.equal(BB.Save.data.counters.monarchKills, 1);
  // a LOST run that still killed a boss pays the bossKill only
  const c1 = BB.Meta.coins();
  const l = BB.Meta.applyReport(report({ mode: 'special', stageId: 's-gauntlet', won: false, bossKills: { monarch: 1, eliteMonarch: 2 } }));
  assert.equal(l.coinsEarned, P.REWARDS.bossKill.monarch + 2 * P.REWARDS.bossKill.eliteMonarch);
  assert.equal(BB.Meta.coins(), c1 + l.coinsEarned);
  assert.equal(BB.Save.data.counters.monarchKills, 2);
  // classic mode has no coin economy
  const c2 = BB.Meta.coins();
  BB.Meta.applyReport(report({ mode: 'classic', stageId: 'classic', bossKills: { monarch: 1, eliteMonarch: 0 } }));
  assert.equal(BB.Meta.coins(), c2);
});

test('dew never leaks into coins; game never writes the save', () => {
  const { g, storage } = freshMeta();
  g.start({ stageId: 'c1' });
  const raw = storage.getItem(P.SAVE_KEY);
  g.dew = 123456;
  run(g, 30);
  assert.equal(storage.getItem(P.SAVE_KEY), raw, 'no save writes during a match');
  assert.equal(BB.Meta.coins(), 0);
  assert.ok(!('dew' in JSON.parse(raw)));
});

test('Coin Garden: coins buy extra pots (kept after a reload) and seeds, never on credit', () => {
  freshMeta();
  const M = BB.Meta, G = P.GARDEN, max = G.PLOTS + G.PLOT_COSTS.length;
  BB.Save.data.coins = G.PLOT_COSTS[0] - 1;
  assert.equal(M.buyPlot().reason, 'coins');
  assert.equal(M.garden(NOON).plots.length, G.PLOTS);
  BB.Save.data.coins = G.PLOT_COSTS.reduce((a, b) => a + b, 0) + 10;
  G.PLOT_COSTS.forEach((c) => { assert.equal(M.garden(NOON).nextPlotCost, c); assert.equal(M.buyPlot().ok, true); });
  assert.equal(M.coins(), 10);
  assert.equal(M.buyPlot().reason, 'max');
  assert.equal(M.garden(NOON).nextPlotCost, null);
  assert.equal(M.plantGarden(max - 1, G.CROPS[0].id, NOON).ok, true);
  BB.Save.load();
  assert.equal(M.garden(NOON).plots.length, max, 'pots survive a reload');
  assert.equal(M.garden(NOON).plots[max - 1].state, 'GROWING');
  assert.equal(BB.Save.sanitize({ version: 1, coinGarden: { plots: new Array(50).fill({}) } }).coinGarden.plots.length, max);

  const crop = G.CROPS[1];
  assert.equal(M.buyAndPlant(0, crop.id, NOON).reason, 'coins');
  BB.Save.data.coins = crop.seedCost;
  assert.equal(M.buyAndPlant(max - 1, crop.id, NOON).reason, 'busy');
  assert.equal(M.buyAndPlant(0, G.CROPS[0].id, NOON).reason, 'crop', 'the free seed is never charged');
  assert.equal(M.coins(), crop.seedCost, 'refusals cost nothing');
  assert.equal(M.buyAndPlant(0, crop.id, NOON).ok, true);
  assert.equal(M.coins(), 0);
  assert.equal(M.garden(NOON).plots[0].crop, crop.id);
  // a bought seed earns less than a dropped one, but still more than the free crop
  G.CROPS.slice(1).forEach((c) => assert.ok(c.sell - c.seedCost > G.CROPS[0].sell * c.growSeconds / G.CROPS[0].growSeconds, c.id));
});
