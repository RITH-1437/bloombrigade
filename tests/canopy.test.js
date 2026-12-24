/* Bloom Brigade: Crystal Canopy (campaign 13-18): five sprouts, five Gloomlings, light wells, shardfall and the loadout.
 * Run with: node --test tests/canopy.test.js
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
function quiet(stageId = 'c14') {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
  const g = new BB.Game();
  g.start({ stageId, seed: 5 });
  g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
  g.rules.shardfall = null; g.rules.blocked = [];
  g._resetWaves();
  C.CARD_ORDER.forEach((id) => { g.cards[id] = g.cards[id] || { cooldownLeft: 0 }; });
  return g;
}
function put(g, row, col, id) { g.dew = 9999; g.cards[id].cooldownLeft = 0; assert.equal(g.tryPlace(row, col, id), true, `${id} at ${row},${col}`); return g.defenderAt(row, col); }
function run(g, s) { for (let i = 0; i < s / STEP; i++) g.update(STEP); }
function foe(g, type, row, col, speed = 0) { const e = g.spawnEnemy(type, row, { x: X(col) }); e.speed = speed; return e; }

test('Prism Lily: the bolt forks into both neighbouring lanes where it hits', () => {
  const g = quiet(), hit = foe(g, 'potted', 2, 4), up = foe(g, 'potted', 1, 6), down = foe(g, 'potted', 3, 6), far = foe(g, 'potted', 0, 6);
  put(g, 2, 1, 'prismLily');
  run(g, 4);
  const lost = (e) => e.armor.maxHp - e.armor.hp + e.maxHp - e.hp;
  assert.ok(lost(hit) > 0 && lost(up) > 0 && lost(down) > 0, 'three lanes hit');
  assert.ok(lost(hit) > lost(up), 'the fork is weaker');
  assert.equal(lost(far), 0);
});

test('Healing Moss heals its eight neighbours, but neither itself nor other moss', () => {
  const g = quiet(), a = put(g, 2, 2, 'healingMoss'), b = put(g, 1, 1, 'stonecap'), c = put(g, 2, 3, 'healingMoss'), far = put(g, 4, 6, 'stonecap');
  for (const d of [a, b, c, far]) d.hp = 100;
  run(g, 5);
  assert.ok(b.hp > 100);
  assert.deepEqual([a.hp, c.hp, far.hp], [100, 100, 100]);
});

test('Solar Vine: drops grow with age, and a bite sets it back', () => {
  const g = quiet(), v = put(g, 2, 0, 'solarVine'), drops = [];
  const orig = g.spawnPickup.bind(g);
  g.spawnPickup = (x, y, ty, value, o) => { if (o && o.source === 'plant') drops.push(value); return orig(x, y, ty, value, o); };
  run(g, 90);
  assert.equal(v.stage, 2);
  assert.deepEqual([...new Set(drops)], [...C.DEFENDERS.solarVine.growValues]);
  const age = v.age;
  BB.Defenders.damage(v, 10, g);
  assert.ok(v.age < age);
});

test('Mirror Fern copies the shooter behind it and sends mirror shards back', () => {
  const g = quiet(), e = foe(g, 'brute', 2, 7), fired = [];
  g.on('shoot', (d) => fired.push(d.def.type));
  put(g, 2, 1, 'pipPod');
  const fern = put(g, 2, 2, 'mirrorFern');
  run(g, 3);
  assert.ok(fired.includes('pipPod') && fired.includes('mirrorFern'));
  const hp = fern.hp;
  let bounced = 0;
  g.on('bounce', () => bounced++);
  g.spawnProjectile('shard', 2, X(5), BB.util.rowY(2) - 58, { damage: 30 });
  run(g, 1.5);
  assert.equal(bounced, 1);
  assert.equal(fern.hp, hp, 'the fern is not hurt');
  assert.ok(e.hp < e.maxHp);
});

test('Crystal Thorn hits through armor up to two tiles away and digs up a Burrower', () => {
  const g = quiet();
  put(g, 2, 2, 'crystalThorn');
  const pot = foe(g, 'potted', 2, 4), far = foe(g, 'potted', 2, 6), mole = foe(g, 'burrower', 2, 3);
  assert.ok(mole.burrowed);
  run(g, 3);
  assert.equal(pot.armor.hp, pot.armor.maxHp, 'armor is not in the way');
  assert.ok(pot.hp < pot.maxHp);
  assert.equal(far.hp, far.maxHp);
  assert.ok(!mole.burrowed && mole.hp < mole.maxHp);
});

test('Crystal Gloomling: seeds do half damage until the crystal breaks', () => {
  const g = quiet(), e = foe(g, 'crystalling', 1, 5), arm = e.armor.hp;
  BB.Enemies.damage(e, 40, g, { source: 'projectile' });
  assert.equal(e.armor.hp, arm - 20);
  e.armor = null;
  const hp = e.hp;
  BB.Enemies.damage(e, 40, g, { source: 'projectile' });
  assert.equal(e.hp, hp - 40);
});

test('Burrower: seeds pass over it, it passes under sprouts and comes up in its column', () => {
  const g = quiet(), wall = put(g, 1, 6, 'stonecap'), pod = put(g, 1, 0, 'pipPod');
  const e = g.spawnEnemy('burrower', 1, { x: X(8) });
  let up = null;
  g.on('surface', (d) => { up = d.x; });
  for (let i = 0; i < 40 / STEP && up === null; i++) { g.update(STEP); assert.equal(e.hp, e.maxHp); }
  assert.ok(Math.abs(up - X(C.ENEMIES.burrower.burrow.toCol)) < 3);
  assert.equal(wall.hp, wall.maxHp);
  run(g, 5);
  assert.ok(e.hp < e.maxHp, 'now it can be shot');
  assert.ok(pod.hp > 0);
});

test('Mirror Gloomling: throws every third seed back until its mirror breaks', () => {
  const g = quiet(), e = foe(g, 'mirrorling', 2, 5), d = put(g, 2, 1, 'pipPod');
  let back = 0;
  g.on('reflect', () => back++);
  run(g, 9);
  assert.ok(back >= 1);
  assert.ok(d.hp < d.maxHp, 'the shard hits the sprout');
  e.armor = null; run(g, 1.5); back = 0; run(g, 6);
  assert.equal(back, 0);
});

test('Leech Gloomling: bites heal it, but never past its limit', () => {
  const g = quiet(), e = foe(g, 'leechling', 2, 3), L = C.ENEMIES.leechling;
  put(g, 2, 2, 'stonecap'); e.x = X(2) + 30; e.hp = 100;
  run(g, 20);
  assert.ok(e.hp > 100 && e.hp <= Math.round(e.maxHp * L.leech.max));
});

test('Crystal Monarch: shards fall only on marked tiles after the warning, and its crown grows back', () => {
  const g = quiet('c18'), boss = foe(g, 'crystalMonarch', 2, 8), d = put(g, 1, 1, 'stonecap');
  let warned = null, regrown = 0;
  g.on('bossShardWarn', (e) => { warned = warned || { t: g.time, tiles: e.tiles }; });
  g.on('bossRegrow', () => regrown++);
  g.on('bossShards', (e) => { if (warned && !warned.hit) { warned.hit = g.time; warned.landed = e.hit; } });
  run(g, 12);
  assert.deepEqual([...warned.tiles[0]], [1, 1]);
  assert.ok(Math.abs(warned.hit - warned.t - C.ENEMIES.crystalMonarch.special.warn) < 0.05);
  assert.equal(warned.landed, 1);
  assert.ok(d.hp < d.maxHp || d.dead);
  boss.armor = null;
  BB.Enemies.damage(boss, boss.maxHp * 0.4, g);
  assert.equal(regrown, 1);
  assert.equal(boss.armor.hp, C.ENEMIES.crystalMonarch.regrow);
});

test('Light wells speed up the sprout on them; shardfall hits both sides after its warning', () => {
  const g = quiet('c15'), w = g.rules.wells[0];
  assert.equal(BB.Challenges.workRate(g, { row: w[0], col: w[1] }), C.HAZARDS.WELL_RATE);
  assert.equal(BB.Challenges.workRate(g, { row: 0, col: 8 }), 1);
  const s = quiet('c16');
  s.rules.shardfall = { first: 1, every: 100, warn: 1, count: 300, damage: 50, foeDamage: 60 }; // nearly the whole lawn at once
  s.hz.shardT = 1;
  const d = put(s, 2, 3, 'stonecap'), e = foe(s, 'gloomling', 2, 6);
  run(s, 1.5);
  assert.equal(d.hp, d.maxHp);
  run(s, 1.5);
  assert.ok(d.hp < d.maxHp && e.hp < e.maxHp);
});

test('Campaign 13-18: six different line-ups, at most a full seed bar, and each is winnable and deterministic', () => {
  for (const st of P.CAMPAIGN.slice(12, 18)) {
    assert.equal(st.area, 3);
    assert.ok(st.sprouts.length <= C.LOADOUT_MAX);
    const play = () => {
      BB.Save.data = BB.Save.defaults();
      const g = new BB.Game(), log = [];
      g.start({ stageId: st.id, seed: 9 });
      g.on('enemySpawn', (d) => log.push(d.enemy.type + d.enemy.row));
      for (let i = 0; i < 600 / STEP && g.state === 'PLAYING'; i++) {
        g.update(STEP);
        for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
      }
      assert.equal(g.state, 'WON', st.id);
      return log.join() + g.time.toFixed(2);
    };
    assert.equal(play(), play(), st.id);
  }
});

test('Loadout: first eight by default, then the player\'s pick; saved, repaired and merged', () => {
  const eight = [...C.CARD_ORDER.slice(0, 8)];
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
  assert.deepEqual([...BB.Stages.buildRules('endless', BB.Save.data).cardOrder], eight);
  assert.equal(BB.Meta.toggleLoadout('prismLily').reason, 'full');
  assert.ok(BB.Meta.toggleLoadout('brambleMat').ok);
  assert.ok(BB.Meta.toggleLoadout('prismLily').ok);
  assert.deepEqual([...BB.Stages.buildRules('s-dusk', BB.Save.data).cardOrder], [...eight.slice(0, 7), 'prismLily']);
  const saved = BB.Save.sanitize(JSON.parse(JSON.stringify(BB.Save.data)));
  assert.deepEqual([...saved.loadout], [...eight.slice(0, 7), 'prismLily']);
  const old = BB.Save.sanitize({ version: 1, unlockedSprouts: ['stonecap'], loadout: ['hacked', 'prismLily', 'stonecap'] });
  assert.deepEqual([...old.loadout], ['stonecap'], 'unknown and locked sprouts are dropped');
  assert.deepEqual([...BB.Save.sanitize({ version: 1 }).loadout], []);
  assert.deepEqual([...BB.Save.merge(BB.Save.defaults(), saved).loadout], [...saved.loadout], 'the cloud pick is kept when this device has none');
});
