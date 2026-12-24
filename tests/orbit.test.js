/* Bloom Brigade: Star Tools and Starlight Orbit (campaign 31-36, Deep Space): falling stars, wormholes, black holes, two sprouts, four Gloomlings.
 * Run with: node --test tests/orbit.test.js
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
for (const f of ['config', 'progression', 'util', 'save', 'stages', 'challenges', 'orbit', 'expeditions', 'meta', 'entities/projectiles', 'entities/defenders', 'entities/enemies', 'game']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, STEP = C.SIM_STEP, X = (c) => BB.util.colX(c), T = C.TOOLS;
const cleared = (...ids) => ({ cleared: Object.fromEntries(ids.map((id) => [id, true])), best: {} });

/** A match whose only wave never comes; space rules are off unless a test asks for them. */
function quiet(rules = {}, stageId = 'c31', opts = {}) {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER], stageProgress: cleared('c30', 'c31', 'c33') });
  const g = new BB.Game(), build = BB.Stages.buildRules;
  BB.Stages.buildRules = (...a) => Object.assign(build(...a), { stars: null, wormholes: null, eclipse: null, blocked: [] }, rules);
  try { g.start({ stageId, seed: 5, ...opts }); } finally { BB.Stages.buildRules = build; }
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
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not about ${b}`);
const star = (g, x, row) => BB.Orbit.dropStar(g, x, row);

test('Star Tools: unlocked by campaign clears, one charge a match, none in the Daily or the first matches', () => {
  assert.equal(BB.Orbit.owned(BB.Save.defaults()).length, 0);
  assert.equal(BB.Orbit.owned({ stageProgress: cleared('c30') }).join(), 'comet');
  const g = quiet({}, 'c3');
  assert.equal(g.sp.tools.join(), 'comet,can,watch');
  assert.equal(g.sp.charges, 1);
  const day = quiet({}, 'c3', { daily: { modifier: 'x', day: '2026-12-25' } });
  if (day.rules.daily) assert.equal(day.sp.tools.length, 0);
  BB.Save.data = BB.Save.defaults();
  const fresh = new BB.Game(); fresh.start({ stageId: 'c1', seed: 1 });
  assert.deepEqual([fresh.sp.tools.length, fresh.sp.charges, fresh.tryTool('comet', 2, 2)], [0, 0, false]);
  const lent = new BB.Game(); lent.start({ stageId: 's-starfall', seed: 1 });
  assert.equal(lent.sp.tools.length, 3, 'a stage can lend them');
});

test('Star Tools: owning them changes nothing in a match until one is used', () => {
  const play = (sp) => {
    BB.Save.data = Object.assign(BB.Save.defaults(), { stageProgress: sp });
    const g = new BB.Game(), log = []; g.start({ stageId: 'c8', seed: 4 });
    for (let n = 0; n < 60 * 60; n++) { g.update(STEP); if (n % 60 === 0) log.push(g.enemies.map((e) => e.type + e.row + e.x.toFixed(1)).join(), g.pickups.length); }
    return log.join('|');
  };
  assert.equal(play(cleared()), play(cleared('c30', 'c31', 'c33')));
});

test('Comet Call: lands after a moment, hits 3x3, and costs a charge; a second one is refused', () => {
  const g = quiet(), a = foe(g, 'brute', 2, 5), b = foe(g, 'brute', 1, 6), far = foe(g, 'brute', 4, 5), no = count(g, 'denied');
  assert.equal(g.tryTool('comet', 2, 5), true);
  assert.equal(lost(a), 0);
  run(g, T.comet.delay + 0.1);
  assert.ok(lost(a) >= Math.min(T.comet.damage, a.maxHp) && lost(b) > 0);
  assert.equal(lost(far), 0);
  assert.equal(g.tryTool('comet', 2, 5), false);
  assert.equal(no.all[0].reason, 'stars');
});

test('Watering Can: heals and frees the sprouts around a tile, refuses an empty spot without using the charge', () => {
  const g = quiet(), d = put(g, 2, 2, 'stonecap'), o = put(g, 2, 6, 'stonecap');
  d.hp = 10; o.hp = 10; d.hexT = 5; d.ash = 9; d.frozen = true;
  assert.equal(g.tryTool('can', 4, 8), false);
  assert.equal(g.tryTool('can', 1, 3), true);
  assert.deepEqual([d.hp, d.hexT, d.ash, d.frozen, o.hp], [d.maxHp, 0, 0, false, 10]);
});

test('Pocket Watch: stops everybody, bosses for less time', () => {
  const g = quiet(), e = foe(g, 'brute', 1, 7, 20), b = foe(g, 'eliteMonarch', 3, 7, 10), x = e.x, bx = b.x;
  g.tryTool('watch'); run(g, T.watch.bossTime - 0.1);
  assert.deepEqual([e.x, b.x], [x, bx]);
  run(g, 1);
  assert.equal(e.x, x); assert.ok(b.x < bx);
  run(g, T.watch.time);
  assert.ok(e.x < x);
});

test('Falling stars: hurt who they land on, three make a charge, a full satchel turns them into dew', () => {
  const g = quiet({ stars: { first: 1, every: 1e6, warn: 1, damage: 250 } }), warn = count(g, 'starWarn'), land = count(g, 'starLand');
  run(g, 1.1);
  const f = warn.all[0], e = foe(g, 'brute', f.row, f.col);
  run(g, 1.1);
  assert.equal(land.n, 1); near(lost(e), 250);
  assert.equal(g.pickups.filter((p) => p.source === 'star').length, 1);
  for (let i = 0; i < C.STARS.perCharge; i++) { const p = i ? star(g, X(3), 0) : g.pickups.find((q) => q.source === 'star'); assert.equal(g.tryCollectAt(p.x, p.y), true); }
  assert.deepEqual([g.sp.charges, g.sp.dust], [2, 0]);
  g.sp.charges = C.STARS.max; const dew = g.dew, p = star(g, X(3), 0);
  g.tryCollectAt(p.x, p.y);
  assert.deepEqual([g.sp.charges, g.dew - dew], [C.STARS.max, C.STARS.dew]);
});

test('Magpie: takes a star, also from the next lane, and drops it when popped', () => {
  const g = quiet(), m = foe(g, 'magpie', 2, 6, 32), took = count(g, 'starStolen');
  star(g, X(5), 1); star(g, X(5), 4);
  run(g, 4);
  assert.deepEqual([took.n, m.row, m.stars], [1, 1, 1]);
  BB.Enemies.kill(m, g, 'projectile');
  assert.equal(g.pickups.filter((p) => p.source === 'star' && !p.dead && p.row === 1).length, 1);
});

const WORM = { pairs: [[[1, 5], [3, 6]]], every: 0, warn: 3 };
test('Wormholes: Gloomlings and seeds change lanes, shooters know, bosses do not fit, a blast shuts them', () => {
  const g = quiet({ wormholes: WORM }), a = foe(g, 'gloomling', 1, 5, 20), boss = foe(g, 'eliteMonarch', 1, 5, 20);
  a.x += 10; boss.x += 10;
  run(g, 1);
  assert.deepEqual([a.row, boss.row], [3, 1]);
  assert.ok(a.x > X(5));
  g.enemies.length = 0; run(g, 0.05);
  put(g, 1, 2, 'pipPod');
  const behind = foe(g, 'brute', 3, 8), before = foe(g, 'brute', 3, 4);
  run(g, 4);
  assert.ok(lost(behind) > 0, 'the seed came out in lane 4'); assert.equal(lost(before), 0);
  BB.Orbit.onBlast(g, 1, 5, 1, 1);
  const was = lost(behind); run(g, 1); const settled = lost(behind); run(g, 3);
  assert.ok(settled >= was); assert.equal(lost(behind), settled, 'shut');
});

test('Wormholes swap partners when the stage says so', () => {
  const g = quiet({ wormholes: { pairs: [[[0, 5], [2, 5]], [[1, 6], [4, 6]]], every: 5, warn: 1 } });
  run(g, 5.1);
  assert.equal(g.sp.worms.map((w) => [...w.a, ...w.b].join()).join(' '), '0,5,4,6 1,6,2,5');
});

test('Astro Gloomling: the bubble takes twelve hits, whatever their size', () => {
  const g = quiet(), e = foe(g, 'astro', 2, 5), n = e.stats.bubble;
  for (let i = 0; i < n - 1; i++) BB.Enemies.damage(e, i % 2 ? 5 : 5000, g);
  assert.ok(e.armor && e.hp === e.maxHp);
  BB.Enemies.damage(e, 5000, g);
  assert.deepEqual([e.armor, e.hp], [null, e.maxHp]);
  const f = foe(g, 'astro', 2, 5), per = Math.ceil(f.armor.maxHp / n);
  BB.Enemies.damage(f, 9000, g, { source: 'explosion' }); near(f.armor.maxHp - f.armor.hp, per * 3);
  BB.Enemies.damage(f, 9, g, { armorMult: 3 }); near(f.armor.maxHp - f.armor.hp, per * 5);
});

test('Blinker: jumps to the emptier neighbouring lane; chill stops it', () => {
  const g = quiet(), e = foe(g, 'blinker', 2, 6), j = count(g, 'blink');
  put(g, 1, 1, 'pipPod');
  run(g, e.stats.blink.first + 0.1);
  assert.deepEqual([j.n, e.row], [1, 3]);
  e.slowT = 1e6; e.slowMult = 0.5;
  run(g, 12);
  assert.equal(j.n, 1);
});

test('Saucer: pulls a sprout up; chill, a broken dome or a pop lets it go', () => {
  const free = { chill: (e) => { e.slowT = 5; e.slowMult = 0.5; }, dome: (e, g) => BB.Enemies.damage(e, e.armor.hp, g), pop: (e, g) => BB.Enemies.kill(e, g, 'projectile'), none: null };
  for (const how in free) {
    const g = quiet(), d = put(g, 2, 4, 'stonecap'), e = foe(g, 'saucer', 2, 5), warn = count(g, 'abductWarn'), A = e.stats.abduct;
    run(g, A.first + 1);
    assert.equal(warn.n, 1, how); assert.equal(d.liftBy, e);
    if (free[how]) free[how](e, g);
    run(g, A.time - 0.5);
    assert.equal(!!d.dead || g.defenderAt(2, 4) !== d, how === 'none', how);
    if (how !== 'none') assert.equal(d.liftBy, null, how);
  }
});

test('Satellite Daisy shoots across lanes; a Nova Bud bursts, stays and charges again', () => {
  const g = quiet(), S = C.DEFENDERS.satelliteDaisy, N = C.DEFENDERS.novaBud, close = foe(g, 'brute', 0, 4), far = foe(g, 'brute', 4, 7);
  put(g, 2, 1, 'satelliteDaisy'); run(g, 1);
  assert.deepEqual([lost(close), lost(far)], [S.satDamage, 0]);
  const h = quiet(), n = put(h, 2, 3, 'novaBud'), a = foe(h, 'brute', 1, 4), b = foe(h, 'brute', 2, 8), ev = count(h, 'nova');
  run(h, N.novaEvery * 0.5 - 0.5); assert.equal(ev.n, 0);
  run(h, 1);
  assert.equal(ev.n, 1); near(lost(a), N.novaDamage); assert.equal(lost(b), 0); assert.ok(!n.dead);
  run(h, N.novaEvery);
  assert.equal(ev.n, 2);
});

test('Star Devourer: black holes swallow seeds but not beams, stars fall on sprouts, and he changes lanes', () => {
  const g = quiet({}, 'c36'), S = C.ENEMIES.starDevourer.special, e = foe(g, 'starDevourer', 2, 8), hole = count(g, 'holeOpen'), jump = count(g, 'blink'), shards = count(g, 'bossShards');
  for (let r = 0; r < 5; r++) put(g, r, 0, 'dewbloom');
  run(g, S.first + 0.1);
  assert.deepEqual([hole.n, hole.all[0].row], [1, 2]);
  put(g, 2, 1, 'twinPod'); const was = lost(e);
  run(g, 3);
  assert.equal(lost(e), was, 'every seed is swallowed');
  put(g, 2, 2, 'sunLance'); run(g, 1);
  assert.ok(lost(e) > was, 'a beam gets through');
  run(g, 10);
  assert.ok(jump.n >= 1 && shards.n >= 1);
  e.armor = null; BB.Enemies.damage(e, e.maxHp * 0.4, g);
  assert.deepEqual([e.phase, e.armor.hp], [2, C.ENEMIES.starDevourer.regrow]);
});

test('The first clear of Stage 30 brings Comet Call, once', () => {
  BB.Save.data = Object.assign(BB.Save.defaults(), { stageProgress: cleared(...P.CAMPAIGN.slice(0, 29).map((s) => s.id)) });
  const report = (id) => BB.Meta.applyReport({ runId: id, mode: 'campaign', stageId: 'c30', level: 30, won: true, time: 200, wavesSurvived: 5, sweepersUsed: 0, sproutsLost: 0, bossKills: {} });
  report('one');
  assert.deepEqual([BB.Meta.lastResult.newTool, BB.Meta.lastResult.newSprout, BB.Orbit.owned(BB.Save.data).join()], ['comet', 'satelliteDaisy', 'comet']);
  report('two');
  assert.equal(BB.Meta.lastResult.newTool, null);
});

test('Super Bloom works on both sprouts', () => {
  for (const id of ['satelliteDaisy', 'novaBud']) {
    const g = quiet(), e = foe(g, 'brute', 2, 4), d = put(g, 2, 2, id);
    assert.equal(BB.Defenders.superBloom(d, g), true, id);
    assert.ok(lost(e) > 0 || e.state === 'DYING', id);
  }
});

test('Campaign 31-36 and Deep Space: owned sprouts only, winnable and deterministic', () => {
  const area = P.CAMPAIGN.filter((s) => s.area === 6), deep = P.SPECIALS.filter((s) => s.type === 'space');
  assert.equal(area.map((s) => s.id).join(), 'c31,c32,c33,c34,c35,c36');
  assert.equal(deep.length, 5);
  for (const st of area) {
    const have = new Set(['dewbloom', 'pipPod', ...P.CAMPAIGN.slice(0, P.CAMPAIGN.indexOf(st)).map((s) => s.unlocks)]);
    assert.ok(st.sprouts.length === C.LOADOUT_MAX && st.sprouts.every((id) => have.has(id)), st.id);
  }
  for (const st of [...area, ...deep]) {
    const play = () => {
      BB.Save.data = BB.Save.defaults();
      const g = new BB.Game(), log = [];
      g.start({ stageId: st.id, seed: 9 });
      assert.equal(g.rules.theme, 'orbit', st.id);
      g.on('starLand', (d) => log.push(d.row + ':' + d.col));
      for (let n = 0; n < 700 / STEP && g.state === 'PLAYING'; n++) {
        g.update(STEP);
        for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
      }
      assert.equal(g.state, 'WON', st.id);
      return log.join() + g.time.toFixed(2);
    };
    assert.equal(play(), play(), st.id);
  }
});
