/* Bloom Brigade: Loop 2 tests (Endless blessings, telemetry, wave preview, save merge, autoCollectDew, PWA audio).
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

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

function makeEnv(initialStorage) {
  const ls = makeMockStorage(initialStorage);
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout, localStorage: ls });
  ctx.window = ctx;
  for (const f of ['config', 'progression', 'util', 'save', 'stages', 'meta', 'challenges', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  ctx.BB.Save.reset();
  ctx.BB.Meta.init();
  return ctx.BB;
}

function unlockAllSprouts(BB) {
  BB.Save.data.unlockedSprouts = BB.CFG.CARD_ORDER.slice();
  BB.Save.write();
}

test('Endless 5-Wave Blessing Draft: offers 3 unique choices at wave 5, pauses sim, validates pick, and resumes', () => {
  const BB = makeEnv();
  const STEP = BB.CFG.SIM_STEP;
  const g = new BB.Game();
  g.autoPauseBlessing = true;
  g.start({ stageId: 'endless' });

  const offers = [];
  const picks = [];
  g.on('blessingOffer', (ev) => offers.push(ev));
  g.on('blessingPicked', (ev) => picks.push(ev));

  // Advance through wave 5 by clearing enemies as they approach.
  const maxSteps = Math.round(600 / STEP);
  for (let i = 0; i < maxSteps && offers.length === 0; i++) {
    for (const e of g.enemies) {
      if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
    }
    g.update(STEP);
  }

  assert.equal(offers.length, 1, 'blessingOffer emitted once at wave 5');
  assert.equal(offers[0].wave, 5);
  assert.ok(g.blessingDraft && Array.isArray(g.blessingDraft.choices), 'blessingDraft populated');
  assert.ok(Array.isArray(g.blessingChoices), 'blessingChoices populated');
  assert.equal(g.blessingChoices.length, 3, 'offers 3 choices');

  const validIds = new Set(BB.PROG.BLESSINGS.map((b) => b.id));
  const offeredIds = g.blessingChoices.map((c) => c.id);
  assert.equal(new Set(offeredIds).size, 3, 'all 3 offered blessings are unique');
  for (const id of offeredIds) assert.ok(validIds.has(id), `offered blessing "${id}" is in BB.PROG.BLESSINGS`);

  // Simulation is paused while blessingDraft is open and autoPauseBlessing is enabled.
  const tPaused = g.time;
  for (let i = 0; i < 15; i++) g.update(STEP);
  assert.equal(g.time, tPaused, 'game.update does not advance time while blessing draft is open');

  // Invalid pick returns false and keeps draft open.
  assert.equal(g.pickBlessing('invalid'), false);
  assert.equal(g.blessingChoices.length, 3);
  assert.equal(picks.length, 0);

  // Valid pick clears draft, records blessing, emits event, and resumes sim.
  const choice = g.blessingChoices[0];
  assert.equal(g.pickBlessing(choice.id), true);
  assert.equal(g.blessingDraft, null);
  assert.equal(g.blessingChoices, null);
  assert.deepEqual(Array.from(g.blessings), [choice.id]);
  assert.equal(picks.length, 1);
  assert.equal(picks[0].id, choice.id);

  g.update(STEP);
  assert.ok(g.time > tPaused, 'simulation resumes after pickBlessing');
});

test('Endless Blessings: all 6 BB.PROG.BLESSINGS effects apply correctly', () => {
  const BB = makeEnv();
  unlockAllSprouts(BB);
  const g = new BB.Game();
  g.start({ stageId: 'endless' });
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  g.dew = 9999;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;

  function offerOne(id) {
    const def = BB.PROG.BLESSINGS.find((b) => b.id === id);
    assert.ok(def, `blessing "${id}" exists in BB.PROG.BLESSINGS`);
    g.blessingDraft = { wave: 5, choices: [def] };
    g.blessingChoices = [def];
  }

  // 1. rapidRoots: shooters fire 12% faster (fireInterval *= 0.88)
  const basePipInterval = g.rules.defenders.pipPod.fireInterval;
  const baseTwinInterval = g.rules.defenders.twinPod.fireInterval;
  offerOne('rapidRoots');
  assert.equal(g.pickBlessing('rapidRoots'), true);
  assert.ok(Math.abs(g.rules.defenders.pipPod.fireInterval - basePipInterval * 0.88) < 1e-6);
  assert.ok(Math.abs(g.rules.defenders.twinPod.fireInterval - baseTwinInterval * 0.88) < 1e-6);

  // 2. deepDew: +125 Dew immediately and Dewblooms produce +10 extra Dew
  const dewBeforeDeep = g.dew;
  const baseDewVal = g.rules.defenders.dewbloom.produceValue;
  offerOne('deepDew');
  assert.equal(g.pickBlessing('deepDew'), true);
  assert.equal(g.dew, dewBeforeDeep + 125);
  assert.equal(g.rules.defenders.dewbloom.produceValue, baseDewVal + 10);

  // 3. ironBark: +25% max HP for rules & existing defenders, heals +25%
  assert.equal(g.tryPlace(2, 2, 'stonecap'), true);
  const wall = g.grid[2][2];
  wall.hp = 1000;
  const baseRuleWallHp = g.rules.defenders.stonecap.hp;
  const baseWallMax = wall.maxHp;
  offerOne('ironBark');
  assert.equal(g.pickBlessing('ironBark'), true);
  assert.equal(g.rules.defenders.stonecap.hp, Math.round(baseRuleWallHp * 1.25));
  assert.equal(wall.maxHp, Math.round(baseWallMax * 1.25));
  assert.equal(wall.hp, Math.min(wall.maxHp, 1000 + Math.round(wall.maxHp * 0.25)));

  // 4. frostBite: Frost slow +2s longer; seed/frost shooters deal +20% damage
  const baseSlowDur = g.rules.defenders.frostThistle.slowDuration;
  const basePipDmg = g.rules.defenders.pipPod.damage;
  const baseFrostDmg = g.rules.defenders.frostThistle.damage;
  offerOne('frostBite');
  assert.equal(g.pickBlessing('frostBite'), true);
  assert.equal(g.rules.defenders.frostThistle.slowDuration, baseSlowDur + 2);
  assert.equal(g.rules.defenders.pipPod.damage, Math.round(basePipDmg * 1.2));
  assert.equal(g.rules.defenders.frostThistle.damage, Math.round(baseFrostDmg * 1.2));

  // 5a. guardRally (all guards intact -> +150 Dew)
  assert.equal(g.guardsLeft(), BB.CFG.ROWS);
  const dewBeforeIntact = g.dew;
  offerOne('guardRally');
  assert.equal(g.pickBlessing('guardRally'), true);
  assert.equal(g.dew, dewBeforeIntact + 150);
  assert.equal(g.guardsLeft(), BB.CFG.ROWS);

  // 5b. guardRally (one guard spent -> restores guard without bonus Dew)
  g.sweepers[1].state = 'USED';
  assert.equal(g.guardState(1), 'LOST');
  assert.equal(g.guardsLeft(), BB.CFG.ROWS - 1);
  const dewBeforeSpent = g.dew;
  offerOne('guardRally');
  assert.equal(g.pickBlessing('guardRally'), true);
  assert.equal(g.guardState(1), 'READY');
  assert.equal(g.guardsLeft(), BB.CFG.ROWS);
  assert.equal(g.dew, dewBeforeSpent);

  // 6. superSurge: fills Super Bloom to 100% and reduces next superNeed by 2 (min 3)
  let superReadyFired = 0;
  g.on('superReady', () => superReadyFired++);
  const needBefore = g.superNeed;
  offerOne('superSurge');
  assert.equal(g.pickBlessing('superSurge'), true);
  assert.equal(g.superCharge, needBefore);
  assert.equal(g.superNeed, Math.max(3, needBefore - 2));
  assert.equal(g.superReady(), true);
  assert.equal(superReadyFired, 1);
});

test('Sprout telemetry: Dewbloom totalDew, Pip Pod totalDamage, and Bramble Mat totalDamage', () => {
  const BB = makeEnv();
  unlockAllSprouts(BB);
  const STEP = BB.CFG.SIM_STEP;
  const g = new BB.Game();
  g.start({ stageId: 'c8' });
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  g.dew = 9999;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;

  assert.equal(g.tryPlace(0, 1, 'dewbloom'), true);
  assert.equal(g.tryPlace(2, 1, 'pipPod'), true);
  assert.equal(g.tryPlace(4, 4, 'brambleMat'), true);

  const bloom = g.grid[0][1];
  const shooter = g.grid[2][1];
  const bramble = g.grid[4][4];
  assert.equal(bloom.totalDew, 0);
  assert.equal(shooter.totalDamage, 0);
  assert.equal(bramble.totalDamage, 0);

  g.spawnEnemy('gloomling', 2, { x: BB.util.colX(4) });
  g.spawnEnemy('gloomling', 4, { x: BB.util.colX(4) });

  for (let i = 0; i < Math.round(15 / STEP); i++) g.update(STEP);

  assert.ok(bloom.totalDew >= g.rules.defenders.dewbloom.produceValue, `Dewbloom totalDew=${bloom.totalDew}`);
  assert.ok(shooter.totalDamage >= g.rules.defenders.pipPod.damage, `Pip Pod totalDamage=${shooter.totalDamage}`);
  assert.ok(bramble.totalDamage >= g.rules.defenders.brambleMat.tickDamage, `Bramble Mat totalDamage=${bramble.totalDamage}`);
});

test('Incoming wave preview: nextWaveEnemies returns unique non-empty IDs for campaign, special, and endless without mutating endless state', () => {
  const BB = makeEnv();
  const g = new BB.Game();

  // Campaign c1
  g.start({ stageId: 'c1' });
  const c1Next = Array.from(g.nextWaveEnemies());
  assert.deepEqual(c1Next, ['gloomling']);

  // Campaign c2 (wave 2 has gloomling + capped)
  g.start({ stageId: 'c2' });
  assert.deepEqual(Array.from(g.nextWaveEnemies()), ['gloomling']);
  g.wave.index = 1;
  const c2w2 = Array.from(g.nextWaveEnemies());
  assert.ok(c2w2.length === 2 && new Set(c2w2).size === 2);
  assert.deepEqual(c2w2, ['gloomling', 'capped']);
  g.wave.index = g.wave.total;
  assert.deepEqual(Array.from(g.nextWaveEnemies()), []);

  // Special s-dusk
  g.start({ stageId: 's-dusk' });
  const duskW1 = Array.from(g.nextWaveEnemies());
  assert.deepEqual(duskW1, ['gloomling']);
  g.wave.index = 4;
  const duskW5 = Array.from(g.nextWaveEnemies());
  assert.ok(duskW5.includes('eliteMonarch'));
  assert.equal(new Set(duskW5).size, duskW5.length);

  // Endless: non-empty unique IDs, repeated calls are idempotent and do not advance wave state
  g.start({ stageId: 'endless' });
  const idxBefore = g.wave.index;
  const survivedBefore = g.stats.wavesSurvived;
  const e1 = Array.from(g.nextWaveEnemies());
  const e2 = Array.from(g.nextWaveEnemies());
  assert.ok(e1.length > 0);
  assert.equal(new Set(e1).size, e1.length);
  assert.deepEqual(e1, e2);
  assert.equal(g.wave.index, idxBefore);
  assert.equal(g.stats.wavesSurvived, survivedBefore);
  assert.equal(g.enemies.length, 0);
});

test('Save merge (BB.Save.merge) performs union/max merge and autoCollectDew setting defaults & persists', () => {
  const BB = makeEnv();

  // autoCollectDew default & persistence
  assert.equal(BB.Meta.setting('autoCollectDew'), false);
  assert.equal(BB.Meta.setSetting('autoCollectDew', true), true);
  assert.equal(BB.Meta.setting('autoCollectDew'), true);
  BB.Save.load();
  assert.equal(BB.Meta.setting('autoCollectDew'), true);

  // BB.Save.merge(local, cloud)
  const local = {
    version: 1,
    coins: 400,
    upgrades: { pipPod: 2, dewbloom: 1 },
    stageProgress: { cleared: { c1: true, c2: true }, best: { c1: { time: 75 }, c2: { time: 90 } } },
    unlockedSprouts: ['dewbloom', 'pipPod', 'stonecap'],
    stars: { c1: 3, c2: 1 },
    mutatorClears: { c1: 2 },
    counters: { monarchKills: 1, mutatorWins: 3 },
    achievements: { 'a-first-win': '2026-01-05', 'a-3star': '2026-01-06' },
    endlessBest: [
      { waves: 12, time: 300, date: '2026-01-05' },
      { waves: 8, time: 200, date: '2026-01-04' },
      { waves: 5, time: 100, date: '2026-01-03' }
    ],
    settings: { autoCollectDew: true, sfxVol: 0.4 }
  };

  const cloud = {
    version: 1,
    coins: 650,
    upgrades: { pipPod: 1, dewbloom: 3 },
    stageProgress: { cleared: { c1: true, c3: true }, best: { c1: { time: 62 }, c3: { time: 110 } } },
    unlockedSprouts: ['dewbloom', 'pipPod', 'frostThistle'],
    stars: { c1: 2, c2: 3, c3: 2 },
    mutatorClears: { c1: 1, c3: 4 },
    counters: { monarchKills: 4, mutatorWins: 1 },
    achievements: { 'a-first-win': '2026-01-02', 'a-daily': '2026-01-07' },
    endlessBest: [
      { waves: 12, time: 300, date: '2026-01-05' }, // duplicate
      { waves: 15, time: 420, date: '2026-01-06' },
      { waves: 10, time: 250, date: '2026-01-05' },
      { waves: 6, time: 140, date: '2026-01-02' },
      { waves: 4, time: 90, date: '2026-01-01' }
    ],
    settings: { autoCollectDew: false, sfxVol: 0.9 }
  };

  const merged = BB.Save.merge(local, cloud);
  assert.equal(merged.coins, 650, 'keeps higher coins');
  assert.deepEqual(Object.keys(merged.stageProgress.cleared).sort(), ['c1', 'c2', 'c3']);
  assert.equal(merged.stageProgress.best.c1.time, 62, 'keeps fastest positive time');
  assert.equal(merged.stageProgress.best.c2.time, 90);
  assert.equal(merged.stageProgress.best.c3.time, 110);
  assert.ok(merged.unlockedSprouts.includes('stonecap'));
  assert.ok(merged.unlockedSprouts.includes('frostThistle'));
  assert.ok(merged.unlockedSprouts.includes('emberGourd'), 'unlocked sprout repaired from cleared c3');
  assert.equal(merged.upgrades.pipPod, 2);
  assert.equal(merged.upgrades.dewbloom, 3);
  assert.equal(merged.stars.c1, 3);
  assert.equal(merged.stars.c2, 3);
  assert.equal(merged.stars.c3, 2);
  assert.equal(merged.mutatorClears.c1, 2);
  assert.equal(merged.mutatorClears.c3, 4);
  assert.equal(merged.counters.monarchKills, 4);
  assert.equal(merged.counters.mutatorWins, 3);
  assert.equal(merged.achievements['a-first-win'], '2026-01-02', 'keeps earliest achievement unlock date');
  assert.equal(merged.achievements['a-3star'], '2026-01-06');
  assert.equal(merged.achievements['a-daily'], '2026-01-07');
  assert.deepEqual(Array.from(merged.endlessBest, (r) => r.waves), [15, 12, 10, 8, 6], 'deduplicated top-5 endlessBest');
  assert.equal(merged.settings.autoCollectDew, true, 'keeps local settings');
  assert.equal(merged.settings.sfxVol, 0.4);
});

test('PWA audio precaching: sw.js SHELL includes match.ogg and sfx/*.wav, and every listed audio file exists', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const ctx = vm.createContext({ self: { addEventListener() {} } });
  vm.runInContext(swSrc, ctx, { filename: 'sw.js' });
  const shell = Array.from(ctx.SHELL || []);
  assert.ok(shell.length > 0, 'SHELL array extracted from sw.js');

  assert.ok(shell.includes('assets/sounds/music/match.ogg'), 'SHELL includes assets/sounds/music/match.ogg');

  const sfxDir = path.join(ROOT, 'assets', 'sounds', 'sfx');
  const diskWavs = fs.readdirSync(sfxDir).filter((f) => f.endsWith('.wav')).sort();
  assert.ok(diskWavs.length > 0, 'sfx wav files exist on disk');
  for (const wav of diskWavs) {
    const rel = 'assets/sounds/sfx/' + wav;
    assert.ok(shell.includes(rel), `SHELL includes ${rel}`);
  }

  const audioEntries = shell.filter((entry) => /\.(?:ogg|wav|mp3)$/i.test(entry));
  assert.ok(audioEntries.length >= diskWavs.length + 1);
  for (const rel of audioEntries) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `missing audio file listed in sw.js: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `empty audio file listed in sw.js: ${rel}`);
  }
});
