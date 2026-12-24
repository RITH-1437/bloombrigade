/* Bloom Brigade: Ember Hollow (campaign 19-24): four sprouts, four Gloomlings, the Kiln King, fire vents and ash.
 * Run with: node --test tests/ember.test.js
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

/** A match whose only wave never comes, with every sprout on the bar. rules: vents and ash are off unless a test asks for them. */
function quiet(rules = {}, stageId = 'c19') {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
  const g = new BB.Game(), build = BB.Stages.buildRules;
  BB.Stages.buildRules = (...a) => Object.assign(build(...a), { vents: null, ash: null, blocked: [] }, rules);
  try { g.start({ stageId, seed: 5 }); } finally { BB.Stages.buildRules = build; }
  g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
  g._resetWaves();
  C.CARD_ORDER.forEach((id) => { g.cards[id] = g.cards[id] || { cooldownLeft: 0 }; });
  return g;
}
function put(g, row, col, id) { g.dew = 9999; g.cards[id].cooldownLeft = 0; assert.equal(g.tryPlace(row, col, id), true, `${id} at ${row},${col}`); return g.defenderAt(row, col); }
function run(g, s) { for (let i = 0; i < s / STEP; i++) g.update(STEP); }
function foe(g, type, row, col, speed = 0) { const e = g.spawnEnemy(type, row, { x: X(col) }); e.speed = speed; return e; }
const lost = (e) => (e.armor ? e.armor.maxHp - e.armor.hp : 0) + e.maxHp - e.hp;
const count = (g, ev) => { const o = { n: 0, all: [] }; g.on(ev, (d) => { o.n++; o.all.push(d); }); return o; };
const VENT = { tiles: [[2, 4], [0, 4]], first: 2, every: 10, warn: 1, burn: 2, sprout: 50, foe: 100 };

test('Kettle Poppy: coals fly over shields and mirrors, and splash the neighbouring lanes', () => {
  const g = quiet(), hit = foe(g, 'mirrorling', 2, 5), next = foe(g, 'potted', 1, 5), far = foe(g, 'potted', 2, 8), back = count(g, 'reflect');
  put(g, 2, 1, 'kettlePoppy');
  run(g, 4);
  assert.equal(back.n, 0, 'a mirror cannot throw a coal back');
  assert.equal(hit.armor.hp, hit.armor.maxHp, 'the coal lands behind the mirror');
  assert.ok(hit.hp < hit.maxHp && lost(next) > 0 && lost(hit) > lost(next));
  assert.equal(lost(far), 0);
});

test('Kettle Poppy: a coal lands on a walking target, and Mirror Fern copies the splash', () => {
  const g = quiet(), e = foe(g, 'brute', 2, 8, 60), lands = count(g, 'coalLand');
  put(g, 2, 0, 'kettlePoppy'); put(g, 2, 1, 'mirrorFern');
  run(g, 3);
  assert.ok(lands.n >= 2, 'its own and the copy');
  assert.ok(lands.all.every((l) => l.count === 1), 'every coal found the walker');
  assert.ok(e.hp < e.maxHp);
});

test('Kettle Poppy: follows the targeting mode, and Shatter Chill adds to its coals', () => {
  const g = quiet(), near = foe(g, 'gloomling', 2, 4), big = foe(g, 'brute', 2, 7);
  g.targetMode = 'strong';
  put(g, 2, 1, 'kettlePoppy');
  run(g, 2.5);
  assert.ok(lost(big) > 0);
  assert.equal(lost(near), 0, 'it lobs over the weaker one');
  const hit = (frost) => {
    const h = quiet(), e = foe(h, 'brute', 2, 5), d = put(h, 2, 1, 'kettlePoppy');
    if (frost) put(h, 2, 0, 'frostThistle');
    assert.equal(!!(d.synergies || []).includes('frostShatter'), frost);
    e.slowT = 5;
    BB.Projectiles.update(Object.assign(BB.Projectiles.create('coal', 2, X(5) - 1, 0, h, { damage: 100, splash: { damage: 10, radius: 1 }, frostShatter: frost, sourceDef: d }), { landX: X(5) }), STEP, h);
    return lost(e);
  };
  assert.equal(hit(true), Math.round(hit(false) * 1.2));
});

test('Vents: warn, then burn whatever stands on them, sprout or Gloomling, in turns', () => {
  const g = quiet({ vents: VENT }), warn = count(g, 'ventWarn'), burst = count(g, 'ventBurst');
  const d = put(g, 2, 4, 'pipPod'), off = put(g, 2, 3, 'pipPod'), e = foe(g, 'brute', 0, 4), away = foe(g, 'brute', 1, 4);
  run(g, 1.5);
  assert.deepEqual([warn.n, burst.n, d.hp], [1, 0, d.maxHp], 'the first vent only warns');
  run(g, 3);
  assert.ok(d.hp < d.maxHp && !d.dead);
  assert.deepEqual([off.hp, e.hp], [off.maxHp, e.maxHp], 'the second vent has not had its turn');
  run(g, 5);
  assert.ok(e.hp < e.maxHp);
  assert.equal(away.hp, away.maxHp);
});

test('Basalt Bud keeps fire off its neighbours, and an eruption heals it', () => {
  const g = quiet({ vents: VENT }), d = put(g, 2, 4, 'pipPod'), bud = put(g, 2, 3, 'basaltBud');
  bud.hp = 500;
  run(g, 5);
  assert.equal(d.hp, d.maxHp);
  assert.equal(bud.hp, 500 + bud.maxHp * C.DEFENDERS.basaltBud.bake);
  g.tryShovel(2, 3);
  run(g, 10);
  assert.ok(d.dead || d.hp < d.maxHp, 'without the bud it burns');
});

test('Gust Dandelion: blows a lane back once, not bosses, and nobody twice while they brace', () => {
  const g = quiet(), e = foe(g, 'gloomling', 2, 4), boss = foe(g, 'eliteMonarch', 2, 5), other = foe(g, 'gloomling', 1, 4), S = C.DEFENDERS.gustDandelion;
  const x = e.x, bx = boss.x;
  const a = put(g, 2, 1, 'gustDandelion'); put(g, 2, 2, 'gustDandelion');
  run(g, 3);
  assert.ok(Math.abs(e.x - x - S.gustPush * C.TILE_W) < 1, 'one push, though two dandelions reach it');
  assert.equal(boss.x, bx);
  assert.equal(other.x, X(4));
  run(g, S.gustBrace + 1);
  assert.ok(e.x > x + S.gustPush * C.TILE_W * 1.5, 'blown again after it stopped bracing');
  assert.ok(!a.dead);
});

test('Phoenix Bloom: falls in a blast, grows back, later every time; not after the shovel, not on a taken tile', () => {
  const g = quiet(), R = C.DEFENDERS.phoenixBloom.rebirth, d = put(g, 2, 2, 'phoenixBloom'), e = foe(g, 'brute', 2, 3), planted = g.stats.planted;
  const fall = count(g, 'phoenixFall'), rise = count(g, 'phoenixRise');
  BB.Defenders.damage(d, 1e6, g);
  assert.equal(e.maxHp - e.hp, R.damage);
  assert.equal(g.defenderAt(2, 2), null);
  run(g, R.time + 0.5);
  const again = g.defenderAt(2, 2);
  assert.equal(again && again.type, 'phoenixBloom');
  assert.deepEqual([fall.n, rise.n, g.stats.planted], [1, 1, planted]);
  BB.Defenders.damage(again, 1e6, g);
  run(g, R.time + 0.5);
  assert.equal(g.defenderAt(2, 2), null, 'the second time takes longer');
  run(g, R.more);
  assert.ok(g.defenderAt(2, 2));
  g.tryShovel(2, 2); run(g, 40);
  assert.equal(g.defenderAt(2, 2), null, 'dug up is dug up');
  const last = put(g, 4, 2, 'phoenixBloom');
  BB.Defenders.damage(last, 1e6, g);
  put(g, 4, 2, 'stonecap'); run(g, 40);
  assert.equal(g.defenderAt(4, 2).type, 'stonecap');
  assert.equal(g.hz.embers.length, 0);
});

test('Cinder Gloomling: bursts into flame when popped, but not while chilled', () => {
  const g = quiet(), d = put(g, 2, 3, 'stonecap'), burst = count(g, 'cinderBurst'), doused = count(g, 'cinderDoused');
  BB.Enemies.kill(foe(g, 'cinderling', 2, 4), g, 'projectile');
  assert.equal(d.maxHp - d.hp, C.ENEMIES.cinderling.cinders.damage);
  const hp = d.hp, cold = foe(g, 'cinderling', 2, 4);
  BB.Enemies.damage(cold, 1, g, { slow: true });
  BB.Enemies.kill(cold, g, 'projectile');
  assert.equal(d.hp, hp);
  BB.Enemies.kill(foe(g, 'cinderling', 2, 4), g, 'sweeper');
  assert.deepEqual([d.hp, burst.n, doused.n], [hp, 1, 1]);
});

test('Magma shell grows back when left alone; hits and chill stop it, and a broken shell stays broken', () => {
  const g = quiet(), e = foe(g, 'magmaling', 2, 6), M = C.ENEMIES.magmaling.mend;
  const full = e.armor.maxHp;
  BB.Enemies.damage(e, full * 0.6, g);
  const low = e.armor.hp;
  run(g, M.after - 0.3);
  assert.equal(e.armor.hp, low);
  run(g, 2);
  assert.ok(e.armor.hp > low);
  BB.Enemies.damage(e, 1, g, { slow: true });
  const cold = e.armor.hp;
  run(g, M.after + 1);
  assert.equal(e.armor.hp, cold, 'chilled shells stay brittle');
  BB.Enemies.damage(e, full, g);
  run(g, 20);
  assert.equal(e.armor, null);
});

test('Kindler: hurries the Gloomlings around it until chill puts its torch out', () => {
  const g = quiet(), k = foe(g, 'kindler', 2, 7), near = foe(g, 'gloomling', 1, 7, 20), far = foe(g, 'gloomling', 4, 7, 20);
  run(g, 1);
  const walked = (e, from) => from - e.x;
  assert.ok(walked(near, X(7)) > walked(far, X(7)) * 1.25);
  BB.Enemies.damage(k, 1, g, { slow: true });
  run(g, 0.1);
  const n0 = near.x, f0 = far.x;
  run(g, 1);
  assert.ok(Math.abs(walked(near, n0) - walked(far, f0)) < 0.5);
});

test('Bellows Gloomling: breathes fire at the first sprout in reach, and a Basalt Bud keeps it off', () => {
  const g = quiet(), S = C.ENEMIES.bellows.puff, d = put(g, 2, 3, 'pipPod'), behind = put(g, 2, 2, 'dewbloom'), blown = count(g, 'puff');
  foe(g, 'bellows', 2, 5);
  run(g, S.first + S.warn + 0.2);
  assert.equal(blown.n, 1);
  assert.equal(d.maxHp - d.hp, S.damage);
  assert.equal(behind.hp, behind.maxHp);
  put(g, 1, 3, 'basaltBud');
  const hp = d.hp;
  run(g, S.every + S.warn + 0.2);
  assert.equal(d.hp, hp);
});

test('Ash settles on working sprouts and halves their speed until it is tapped, blown or falls off', () => {
  const g = quiet({ ash: { first: 1, every: 100, count: 9, time: 10 } }), d = put(g, 2, 1, 'pipPod'), wall = put(g, 1, 1, 'stonecap'), off = count(g, 'ashBrush');
  run(g, 1.1);
  assert.ok(d.ash > 0 && !wall.ash);
  assert.equal(BB.Challenges.workRate(g, d), C.HAZARDS.FIRE.ashRate);
  assert.equal(g.tryCollectAt(d.x, d.y - 40, true), false, 'passing over it is not enough');
  assert.ok(d.ash > 0);
  assert.equal(g.tryCollectAt(d.x, d.y - 40), true);
  assert.equal(d.ash, 0);
  assert.equal(BB.Challenges.workRate(g, d), 1);
  d.ash = 10; put(g, 2, 2, 'gustDandelion'); foe(g, 'gloomling', 2, 4);
  run(g, 1.5);
  assert.equal(d.ash, 0, 'the dandelion blew it away');
  assert.equal(off.n, 2);
  d.ash = 0.5; run(g, 1);
  assert.equal(d.ash, 0);
});

test('Kiln King: a marked column burns after the warning, a Basalt Bud saves its neighbours, a new phase sets off the vents', () => {
  const g = quiet({ vents: Object.assign({}, VENT, { first: 1e6 }) }, 'c24'), S = C.ENEMIES.kilnKing.special, boss = foe(g, 'kilnKing', 2, 8);
  const open = put(g, 0, 1, 'stonecap'), safe = put(g, 4, 1, 'stonecap'), bud = put(g, 4, 0, 'basaltBud'), other = put(g, 2, 3, 'stonecap');
  let warned = null, fired = null;
  g.on('bossFireWarn', (e) => { warned = warned || { t: g.time, cols: [...e.cols] }; });
  g.on('bossFire', (e) => { fired = fired || { t: g.time, hit: e.hit }; });
  run(g, S.first + S.warn + 0.2);
  assert.deepEqual(warned.cols, [1], 'the fullest column');
  assert.ok(Math.abs(fired.t - warned.t - S.warn) < 0.05);
  assert.deepEqual([open.maxHp - open.hp, safe.hp, bud.hp, other.hp, fired.hit], [S.damage, safe.maxHp, bud.maxHp, other.maxHp, 1]);
  boss.armor = null;
  assert.ok(g.hz.vents.every((v) => !v.on));
  BB.Enemies.damage(boss, boss.maxHp * 0.4, g);
  assert.ok(g.hz.vents.every((v) => v.on));
});

test('Super Bloom works on every Ember Hollow sprout', () => {
  for (const id of ['kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom']) {
    const g = quiet(), e = foe(g, 'brute', 2, 3), d = put(g, 2, 2, id), x = e.x, hp = e.hp;
    assert.equal(BB.Defenders.superBloom(d, g), true, id);
    run(g, 2);
    assert.ok(e.hp < hp || e.x > x || e.dead, id);
  }
});

test('Campaign 19-24: six different line-ups, at most a full seed bar, and each is winnable and deterministic', () => {
  const area = P.CAMPAIGN.filter((s) => s.area === 4);
  assert.equal(area.map((s) => s.id).join(), 'c19,c20,c21,c22,c23,c24');
  assert.equal(new Set(area.map((s) => s.sprouts.join())).size, 6);
  for (const st of area) {
    assert.ok(st.sprouts.length <= C.LOADOUT_MAX);
    const i = P.CAMPAIGN.indexOf(st), have = new Set(['dewbloom', 'pipPod', ...P.CAMPAIGN.slice(0, i).map((s) => s.unlocks)]);
    assert.ok(st.sprouts.every((id) => have.has(id)), st.id + ' only uses sprouts the player owns');
    const play = () => {
      BB.Save.data = BB.Save.defaults();
      const g = new BB.Game(), log = [];
      g.start({ stageId: st.id, seed: 9 });
      assert.ok(g.rules.vents && g.rules.theme === 'ember');
      g.on('enemySpawn', (d) => log.push(d.enemy.type + d.enemy.row));
      for (let n = 0; n < 600 / STEP && g.state === 'PLAYING'; n++) {
        g.update(STEP);
        for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
      }
      assert.equal(g.state, 'WON', st.id);
      return log.join() + g.time.toFixed(2);
    };
    assert.equal(play(), play(), st.id);
  }
});

test('A save that cleared the old last stage gets the Kettle Poppy at once and goes on with stage 19', () => {
  const cleared = Object.fromEntries(P.CAMPAIGN.slice(0, 18).map((s) => [s.id, true]));
  BB.Save.data = BB.Save.sanitize({ version: 1, coins: 500, stageProgress: { cleared, best: {} } });
  assert.ok(BB.Save.data.unlockedSprouts.includes('kettlePoppy'));
  assert.ok(!BB.Save.data.unlockedSprouts.includes('basaltBud'));
  assert.equal(BB.Meta.nextStageId(), 'c19');
  assert.equal(BB.Save.data.coins, 500);
});
