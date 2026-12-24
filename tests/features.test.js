/* Bloom Brigade: tests for the inspection-report work (docs/INSPECTION_REPORT.md).
 * Bug fixes, Misty Marsh content (fog, Lumen Bulb, Bramble Mat, Shield / Splitter Gloomlings), stars, replay cap,
 * achievements, Daily Challenge, settings, save export / import and cross-tab sync.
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
const P = BB.PROG;
const STEP = C.SIM_STEP;
// Captured at load time, before any test runs (meta.test.js switches the bonus systems off for its own tests).
const ORIGINAL = { starBonus: P.REWARDS.starBonus, achievements: P.ACHIEVEMENTS };

function storage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    _store: store,
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? String(store[k]) : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
}

function fresh() {
  P.REWARDS.starBonus = ORIGINAL.starBonus;
  P.ACHIEVEMENTS = ORIGINAL.achievements;
  global.localStorage = storage();
  BB.Meta.setClock(null);
  BB.Save.reset();
  BB.Meta.init();
  BB.Meta.takeAchievements();
  const g = new BB.Game();
  BB.Meta.attach(g);
  return g;
}

function run(g, secs, each) {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) {
    g.update(STEP);
    if (each && each(g) === false) return;
    if (g.state !== 'PLAYING') return;
  }
}

function quiet(g) {
  // no waves, no sky dew: an empty lawn to stage a scenario on
  g.rules.waves = [];
  g._resetWaves();
  g.wave.spawnedAll = false;
  g.wave.total = 99;
  g.wave.index = 99;
  g._skyT = 1e9;
  for (const id in g.cards) g.cards[id].cooldownLeft = 0;
  g.dew = 5000;
}

function report(over) {
  return Object.assign({
    runId: 'f-' + Math.random().toString(36).slice(2), mode: 'campaign', stageId: 'c1', level: 1, won: true, time: 60,
    wavesSurvived: 3, kills: 0, planted: 0, shoveled: 0, dewFromDewbloom: 0, sweepersUsed: 0, sproutsLost: 0,
    plantedTypes: {}, bossKills: { monarch: 0, eliteMonarch: 0 }
  }, over || {});
}

/* ------------------------------------------------------------------ bug fixes */

test('sky dew value comes from stage rules (night stages tuned), not a global constant', () => {
  fresh();
  const dusk = BB.Stages.buildRules('s-dusk', BB.Save.data);
  assert.equal(dusk.skyDew.value, 25);
  assert.equal(BB.Stages.buildRules('c1', BB.Save.data).skyDew.value, C.SKY_DEW_VALUE);
  const g = new BB.Game();
  g.start({ stageId: 's-dusk' });
  let seen = null;
  g.on('dewSpawn', (e) => { if (e.sky) seen = e.pickup.value; });
  run(g, 12, () => seen == null);
  assert.equal(seen, 25);
});

test('boss slam never targets a phased-out Dewbloom or an arming Ember Gourd', () => {
  const g = fresh();
  g.start({ stageId: 'c6' });
  quiet(g);
  assert.ok(g.tryPlace(2, 5, 'dewbloom'));
  const db = g.grid[2][5];
  db.state = 'PHASED_OUT'; db.untargetable = true; db.phaseLeft = 99;
  assert.ok(g.tryPlace(2, 2, 'pipPod'));
  const boss = g.spawnEnemy('monarch', 2);
  boss.x = 900; boss.phase = 2; boss.slamT = 0.01; boss.speed = 0;
  let warn = null;
  g.on('bossSlamWarn', (e) => { if (!warn) warn = e; });
  run(g, 0.5, () => !warn);
  assert.ok(warn, 'a slam was telegraphed');
  assert.equal(warn.col, 2, 'slam picks the Pip Pod, not the phased-out Dewbloom');
});

test('Enemies.damage returns damage actually dealt; slowed bites use SLOW_ATTACK_MULT', () => {
  const g = fresh();
  g.start({ stageId: 'c2' });
  quiet(g);
  const e = g.spawnEnemy('capped', 1);
  const armor = e.armor.hp, hp = e.hp;
  assert.equal(BB.Enemies.damage(e, armor + hp + 500, g), armor + hp);
  const e2 = g.spawnEnemy('gloomling', 3);
  BB.Enemies.damage(e2, 1, g, { slow: true, slowMult: 0.3 });
  assert.equal(e2.slowMult, 0.3);
  assert.equal(e2.slowAttackMult, C.SLOW_ATTACK_MULT);
});

test('Endless wave cache stays small on a long run', () => {
  const g = fresh();
  g.start({ stageId: 'endless' });
  for (let i = 0; i < 200; i++) g._waveAt(i);
  assert.ok(Object.keys(g._endlessCache).length <= 4, 'cache size ' + Object.keys(g._endlessCache).length);
});

test('runs pick a new seed when varySeeds is on; a fixed seed replays exactly; tests default to RNG_SEED', () => {
  const rows = (g) => { const out = []; for (let i = 0; i < 12; i++) out.push(g._pickRow()); return out.join(''); };
  const a = new BB.Game();
  a.start({ stageId: 'c3' });
  assert.equal(a.seed, C.RNG_SEED);
  const b = new BB.Game();
  b.varySeeds = true;
  const seen = new Set();
  for (let i = 0; i < 6; i++) { b.start({ stageId: 'c3' }); seen.add(b.seed); }
  assert.ok(seen.size >= 5, 'seeds vary between runs');
  const c1 = new BB.Game(); c1.start({ stageId: 'c3', seed: 777 });
  const c2 = new BB.Game(); c2.varySeeds = true; c2.start({ stageId: 'c3', seed: 777 });
  assert.equal(rows(c1), rows(c2), 'same seed, same lanes');
});

/* ------------------------------------------------------------------ Misty Marsh content */

test('Misty Marsh: 6 fog stages after Mire Throne; c6 unlocks Lumen Bulb, c7 unlocks Bramble Mat', () => {
  const marsh = P.CAMPAIGN.filter((s) => s.area === 2);
  assert.equal(marsh.length, 6);
  assert.equal(P.CAMPAIGN.find((s) => s.id === 'c6').unlocks, 'lumenBulb');
  assert.equal(P.CAMPAIGN.find((s) => s.id === 'c7').unlocks, 'brambleMat');
  fresh();
  for (const st of marsh) {
    const r = BB.Stages.buildRules(st.id, BB.Save.data);
    assert.ok(r.fog && r.fog.fromCol >= 3, st.id + ' has fog');
  }
  assert.equal(BB.Stages.buildRules('c1', BB.Save.data).fog, null);
});

test('fog hides columns from fromCol; a Lumen Bulb lights the tiles around it', () => {
  const g = fresh();
  g.start({ stageId: 'c7' });
  quiet(g);
  const from = g.rules.fog.fromCol;
  assert.equal(g.isFogged(2, from - 1), false);
  assert.equal(g.isFogged(2, from), true);
  assert.ok(g.tryPlace(2, from, 'lumenBulb'));
  assert.equal(g.isFogged(2, from), false);
  assert.equal(g.isFogged(3, from + 1), false, 'radius 1 lights the diagonal');
  assert.equal(g.isFogged(2, from + 2), true, 'outside the radius stays fogged');
});

test('Lumen Bulb makes neighbouring shooters fire faster', () => {
  const shots = (withBulb) => {
    const g = fresh();
    g.start({ stageId: 'c7' });
    quiet(g);
    g.tryPlace(2, 1, 'pipPod');
    if (withBulb) g.tryPlace(1, 1, 'lumenBulb');
    const e = g.spawnEnemy('gloomling', 2);
    e.hp = e.maxHp = 1e9; e.speed = 0; e.x = 1000;
    let n = 0;
    g.on('shoot', () => { n++; });
    run(g, 30);
    return n;
  };
  const base = shots(false), boosted = shots(true);
  assert.ok(boosted >= base * 1.12, `boosted ${boosted} vs base ${base}`);
});

test('Bramble Mat cannot be bitten, hurts Gloomlings walking over it, and its thorns go around shields', () => {
  const g = fresh();
  g.start({ stageId: 'c8' });
  quiet(g);
  assert.ok(g.tryPlace(2, 4, 'brambleMat'));
  const mat = g.grid[2][4];
  assert.equal(mat.untargetable, true);
  const sh = g.spawnEnemy('shielded', 2);
  sh.x = mat.x + 20;
  const shieldHp = sh.armor.hp, hp = sh.hp;
  run(g, 3);
  assert.equal(mat.dead, false, 'the mat is never eaten');
  assert.equal(sh.armor ? sh.armor.hp : 0, shieldHp, 'thorns skip the shield');
  assert.ok(sh.hp < hp || sh.state === 'DYING', 'thorns hurt the body');
});

test('Shield Gloomling: seeds hit the shield first; an Ember Gourd blast goes around it', () => {
  const g = fresh();
  g.start({ stageId: 'c8' });
  quiet(g);
  const sh = g.spawnEnemy('shielded', 1);
  const shieldHp = sh.armor.hp, hp = sh.hp;
  BB.Enemies.damage(sh, 30, g, { source: 'projectile' });
  assert.equal(sh.armor.hp, shieldHp - 30);
  assert.equal(sh.hp, hp);
  BB.Enemies.damage(sh, 40, g, { source: 'explosion' });
  assert.equal(sh.armor.hp, shieldHp - 30, 'blast ignores the shield');
  assert.equal(sh.hp, hp - 40);
});

test('Splitter Gloomling splits into Droplings when popped, but not when swept', () => {
  const g = fresh();
  g.start({ stageId: 'c8' });
  quiet(g);
  const sp = g.spawnEnemy('splitter', 2);
  sp.x = 700;
  BB.Enemies.damage(sp, 1e6, g);
  const drops = g.enemies.filter((e) => e.type === 'dropling');
  assert.equal(drops.length, P && C.ENEMIES.splitter.splitCount);
  assert.ok(drops.every((d) => d.row === 2 && Math.abs(d.x - 700) < 60));
  const sp2 = g.spawnEnemy('splitter', 3);
  BB.Enemies.kill(sp2, g, 'sweeper');
  assert.equal(g.enemies.filter((e) => e.type === 'dropling').length, drops.length);
});

test('every Misty Marsh stage can be won by a bot that pops anything past x=900', () => {
  fresh();
  for (const st of P.CAMPAIGN.filter((s) => s.area === 2)) {
    const g = new BB.Game();
    g.start({ stageId: st.id });
    run(g, 900, () => {
      for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.damage(e, 1e6, g);
    });
    assert.equal(g.state, 'WON', st.id);
  }
});

/* ------------------------------------------------------------------ stars, replay cap */

test('stars: 1 for a clear, 2 with no guard lost, 3 with no sprout lost; each new star pays once', () => {
  fresh();
  const bonus = P.REWARDS.starBonus;
  let lr = BB.Meta.applyReport(report({ sweepersUsed: 1 }));
  assert.equal(lr.stars, 1);
  assert.equal(BB.Meta.stars('c1'), 1);
  assert.equal(lr.breakdown.find((b) => /star/i.test(b.label)).coins, bonus);
  lr = BB.Meta.applyReport(report({ sweepersUsed: 0, sproutsLost: 2 }));
  assert.equal(lr.stars, 2);
  assert.equal(lr.breakdown.find((b) => /star/i.test(b.label)).coins, bonus);
  lr = BB.Meta.applyReport(report({ sweepersUsed: 0, sproutsLost: 0 }));
  assert.equal(lr.stars, 3);
  lr = BB.Meta.applyReport(report({ sweepersUsed: 0, sproutsLost: 0 }));
  assert.equal(lr.breakdown.some((b) => /star/i.test(b.label)), false, 'no bonus for stars already held');
  assert.equal(BB.Meta.stars('c1'), 3);
});

test('replay clears pay up to the daily cap, then 0; the cap resets the next day', () => {
  fresh();
  const DAY = 864e5, t0 = new Date(2026, 11, 22, 12).getTime();
  BB.Meta.setClock(() => t0);
  BB.Meta.applyReport(report());
  const cap = P.REWARDS.replayDailyCap;
  let paid = 0;
  for (let i = 0; i < cap + 3; i++) {
    const lr = BB.Meta.applyReport(report());
    if (lr.breakdown.find((b) => b.label === 'Replay clear')) paid++;
  }
  assert.equal(paid, cap);
  assert.equal(BB.Meta.replaysLeft().left, 0);
  BB.Meta.setClock(() => t0 + DAY);
  assert.equal(BB.Meta.replaysLeft().left, cap);
  const lr = BB.Meta.applyReport(report());
  assert.ok(lr.breakdown.find((b) => b.label === 'Replay clear').coins > 0);
  BB.Meta.setClock(null);
});

/* ------------------------------------------------------------------ achievements */

test('achievements are granted once, pay once, and can come from upgrades too', () => {
  fresh();
  let lr = BB.Meta.applyReport(report({ sweepersUsed: 0 }));
  assert.ok(lr.achievements.includes('a-first-win'));
  assert.ok(lr.achievements.includes('a-3star'));
  lr = BB.Meta.applyReport(report());
  assert.equal(lr.achievements.length, 0, 'nothing twice');
  // Tier 3 via buyUpgrade
  BB.Save.data.coins = 10000;
  for (let i = 0; i < 3; i++) assert.ok(BB.Meta.buyUpgrade('pipPod').ok);
  const list = BB.Meta.achievements();
  assert.ok(list.find((a) => a.id === 'a-tier3').unlocked);
  assert.ok(BB.Meta.takeAchievements().includes('a-tier3'));
});

test('"Rockless" needs a Mire Throne clear with no Stonecap planted', () => {
  fresh();
  let lr = BB.Meta.applyReport(report({ stageId: 'c6', level: 6, plantedTypes: { stonecap: 1, pipPod: 4 } }));
  assert.equal(lr.achievements.includes('a-rockless'), false);
  lr = BB.Meta.applyReport(report({ stageId: 'c6', level: 6, plantedTypes: { pipPod: 4 } }));
  assert.ok(lr.achievements.includes('a-rockless'));
});

/* ------------------------------------------------------------------ daily challenge */

test('Daily Challenge: same stage, twist and seed all day; opens after c2; pays once; never clears the base stage', () => {
  fresh();
  const t0 = new Date(2026, 11, 22, 9).getTime();
  BB.Meta.setClock(() => t0);
  assert.equal(BB.Meta.daily().open, false, 'locked before c2');
  assert.equal(BB.Meta.dailyStartOptions(), null);
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  BB.Meta.applyReport(report({ stageId: 'c2', level: 2 }));
  const a = BB.Meta.daily(), b = BB.Meta.daily(t0 + 3600e3);
  assert.equal(a.open, true);
  assert.deepEqual([a.stageId, a.modifier.id, a.seed], [b.stageId, b.modifier.id, b.seed]);
  assert.ok(BB.Meta.isStageUnlocked(a.stageId));
  const opts = BB.Meta.dailyStartOptions();
  const g = new BB.Game();
  BB.Meta.attach(g);
  g.varySeeds = true;
  g.start(opts);
  assert.equal(g.seed, a.seed >>> 0, 'the daily seed is fixed even when runs vary');
  assert.equal(g.rules.daily.day, a.day);
  const clearedBefore = Object.keys(BB.Save.data.stageProgress.cleared).length;
  let lr = BB.Meta.applyReport(report({ stageId: a.stageId, daily: a.day }));
  assert.equal(lr.breakdown.find((x) => x.label === 'Daily Challenge').coins, P.DAILY_CHALLENGE.reward);
  assert.equal(Object.keys(BB.Save.data.stageProgress.cleared).length, clearedBefore, 'daily never clears stages');
  assert.equal(BB.Meta.daily().won, true);
  lr = BB.Meta.applyReport(report({ stageId: a.stageId, daily: a.day }));
  assert.equal(lr.breakdown.some((x) => x.label === 'Daily Challenge'), false, 'pays once per day');
  BB.Meta.setClock(null);
});

test('Daily twists change the built rules', () => {
  fresh();
  const base = BB.Stages.buildRules('c3', BB.Save.data);
  const tough = BB.Stages.applyDaily(BB.Stages.buildRules('c3', BB.Save.data), 'tough', '2026-12-22');
  assert.equal(tough.enemies.gloomling.hp, Math.round(base.enemies.gloomling.hp * 1.25));
  const rich = BB.Stages.applyDaily(BB.Stages.buildRules('c3', BB.Save.data), 'rich', '2026-12-22');
  assert.equal(rich.startDew, 200);
  const fog = BB.Stages.applyDaily(BB.Stages.buildRules('c3', BB.Save.data), 'fog', '2026-12-22');
  assert.ok(fog.fog && fog.fog.fromCol >= 3);
  const g = new BB.Game();
  g.start({ stageId: 'c3', seed: 5, daily: { day: '2026-12-22', modifier: 'rich' } });
  assert.equal(g.dew, 200);
});

/* ------------------------------------------------------------------ settings, export / import, sync */

test('settings: defaults, validation, persistence', () => {
  fresh();
  const s = BB.Meta.settings();
  assert.equal(s.shake, true);
  assert.equal(s.colorblind, false);
  assert.ok(BB.Meta.setSetting('musicVol', 7));
  assert.equal(BB.Meta.setting('musicVol'), 1);
  assert.ok(BB.Meta.setSetting('shake', 0));
  assert.equal(BB.Meta.setting('shake'), false);
  assert.equal(BB.Meta.setSetting('hacker', true), false);
  const raw = JSON.parse(global.localStorage.getItem(P.SAVE_KEY));
  assert.equal(raw.settings.shake, false);
  const again = BB.Save.sanitize({ settings: { sfxVol: 'loud', reducedMotion: true } });
  assert.equal(again.settings.sfxVol, 0.8);
  assert.equal(again.settings.reducedMotion, true);
});

test('save code: export then import restores progress; tampering and garbage are refused', () => {
  fresh();
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  BB.Save.data.coins = 1234;
  BB.Save.write();
  const code = BB.Meta.exportCode();
  assert.match(code, /^BB1\.[A-Za-z0-9_-]+\.[a-z0-9]+$/);
  fresh();
  assert.equal(BB.Meta.coins(), 0);
  assert.deepEqual(BB.Meta.importCode(code), { ok: true, reason: '' });
  assert.equal(BB.Meta.coins(), 1234);
  assert.equal(BB.Meta.isStageUnlocked('c2'), true);
  const parts = code.split('.');
  const bad = parts[0] + '.' + parts[1].slice(0, -2) + 'AA.' + parts[2];
  assert.equal(BB.Meta.importCode(bad).ok, false);
  assert.equal(BB.Meta.importCode('hello').reason, 'format');
  assert.equal(BB.Meta.coins(), 1234, 'a failed import changes nothing');
});

test('cross-tab sync: a storage event from another tab reloads the save and notifies listeners', () => {
  const handlers = [];
  global.addEventListener = (type, fn) => { if (type === 'storage') handlers.push(fn); };
  global.removeEventListener = () => {};
  try {
    fresh();
    let unwatch = BB.Save.watch(() => {});
    let changed = 0;
    const fn = BB.Meta.on('change', (e) => { if (e.what === 'sync') changed++; });
    BB.Save.watch(() => { BB.Meta.on && changed++; });
    const other = BB.Save.defaults();
    other.coins = 777;
    handlers.forEach((h) => h({ key: P.SAVE_KEY, newValue: JSON.stringify(other) }));
    assert.equal(BB.Save.data.coins, 777);
    assert.ok(changed >= 1);
    handlers.forEach((h) => h({ key: 'unrelated', newValue: '{}' }));
    assert.equal(BB.Save.data.coins, 777);
    BB.Meta.off('change', fn);
    unwatch();
  } finally {
    delete global.addEventListener;
    delete global.removeEventListener;
  }
});

test('reset save wipes progress but keeps a backup', () => {
  fresh();
  BB.Meta.applyReport(report({ stageId: 'c1' }));
  BB.Meta.resetSave();
  assert.equal(BB.Meta.coins(), 0);
  assert.equal(BB.Meta.isStageUnlocked('c2'), false);
  assert.ok(global.localStorage.getItem(BB.Save.BACKUP_KEY));
});

test('milestones count every special stage, every Challenge and every Expedition', () => {
  const inCat = (c) => P.SPECIALS.filter((s) => BB.Stages.categoryOf(s) === c).length, challenges = inCat('challenge');
  assert.equal(P.MILESTONES.find((m) => m.id === 'm-specials').goal, P.SPECIALS.length - challenges - inCat('expedition'));
  assert.equal(P.MILESTONES.find((m) => m.id === 'm-expeditions').goal, inCat('expedition'));
  assert.equal(P.MILESTONES.find((m) => m.id === 'm-challenges').goal, challenges);
});

test('PWA: sw.js precaches every script in index.html and every sprite in js/assets.js; manifest is valid JSON', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const shell = new Set(Array.from(sw.matchAll(/'([^']+\.(?:js|css|svg|html|webmanifest))'/g), (m) => m[1]));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1]);
  assert.ok(scripts.length >= 15, 'index.html scripts found');
  for (const s of scripts) assert.ok(shell.has(s), 'sw.js precaches ' + s);
  for (const f of shell) assert.ok(fs.existsSync(path.join(ROOT, f)), 'precached file exists: ' + f);
  const keysSrc = fs.readFileSync(path.join(ROOT, 'js/assets.js'), 'utf8').match(/var KEYS = \[([\s\S]*?)\]/)[1];
  for (const m of keysSrc.matchAll(/'([\w-]+)'/g)) assert.ok(shell.has('assets/' + m[1] + '.svg'), 'sw.js precaches sprite ' + m[1]);
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(man.name, 'Bloom Brigade');
  assert.ok(man.icons.every((i) => fs.existsSync(path.join(ROOT, i.src))), 'manifest icons exist');
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
});

test('split scripts: hud-menu.js loads after hud.js, render layers after render.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const order = Array.from(html.matchAll(/<script src="js\/([^"]+)"/g), (m) => m[1]);
  const at = (f) => order.indexOf(f);
  assert.ok(at('hud.js') >= 0 && at('hud-menu.js') === at('hud.js') + 1);
  assert.ok(at('render.js') < at('render-lawn.js') && at('render.js') < at('render-actors.js'));
  assert.ok(at('render-actors.js') < at('main.js') && at('hud-menu.js') < at('main.js'));
});
