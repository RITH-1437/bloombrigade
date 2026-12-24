/* Bloom Brigade: Gloom Citadel (campaign 25-30) and the Nightmares: eclipses, shadow gates, two sprouts, four Gloomlings, the Emperor.
 * Run with: node --test tests/citadel.test.js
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
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, H = BB.Challenges, STEP = C.SIM_STEP, X = (c) => BB.util.colX(c);

/** A match whose only wave never comes. rules: eclipses and gates are off unless a test asks for them. */
function quiet(rules = {}, stageId = 'c25') {
  BB.Save.data = Object.assign(BB.Save.defaults(), { unlockedSprouts: [...C.CARD_ORDER] });
  const g = new BB.Game(), build = BB.Stages.buildRules;
  BB.Stages.buildRules = (...a) => Object.assign(build(...a), { eclipse: null, gates: null, blocked: [] }, rules);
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
const DARK = { first: 1, every: 10, time: 5, warn: 0.5, resist: 0.4, speed: 1.25 };
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not about ${b}`);

test('Eclipse: comes and goes; outside the light Gloomlings are tougher and faster, bosses only tougher', () => {
  const g = quiet({ eclipse: DARK }), ev = count(g, 'eclipse'), warn = count(g, 'eclipseWarn');
  put(g, 1, 4, 'lumenBulb');
  const lit = foe(g, 'brute', 1, 5, 20), dark = foe(g, 'brute', 3, 5, 20), boss = foe(g, 'eliteMonarch', 4, 7, 10);
  run(g, 0.8);
  assert.deepEqual([warn.n, ev.n], [1, 0]);
  const before = BB.Enemies.damage(dark, 100, g);
  run(g, 0.4);
  assert.equal(g.hz.dark, true);
  near(before, 100); near(BB.Enemies.damage(dark, 100, g), 60); near(BB.Enemies.damage(lit, 100, g), 100); near(BB.Enemies.damage(boss, 100, g), 60);
  near(BB.Enemies.damage(dark, 100, g, { source: 'lance' }), 100);
  const a = lit.x, b = dark.x, c = boss.x;
  run(g, 1);
  near((b - dark.x) / (a - lit.x), 1.25, 0.01); near(c - boss.x, 10, 0.2);
  run(g, 5);
  assert.equal(g.hz.dark, false);
  near(BB.Enemies.damage(dark, 100, g), 100);
});

test('Shadow gates: nothing grows on them, they warn, take turns, and close with the last wave', () => {
  const G = { tiles: [[1, 5], [3, 5]], first: 4, every: 10, warn: 1, types: ['gloomling', 'capped'] };
  const g = quiet({ gates: G, blocked: [[1, 5], [3, 5]] }), warn = count(g, 'gateWarn'), open = count(g, 'gateOpen');
  assert.equal(g.canPlace(1, 5, 'pipPod').ok, false);
  run(g, 3.5);
  assert.deepEqual([warn.n, open.n], [1, 0]);
  run(g, 1);
  assert.deepEqual(open.all.map((o) => [o.row, o.enemy.type]).join(), '1,gloomling');
  near(open.all[0].enemy.x, X(5), 15);
  run(g, 5);
  assert.equal(open.all[1].row, 3);
  const n = open.n;
  for (let i = 0; i < 1200; i++) { g.wave.spawnedAll = true; H.update(g, STEP); }
  assert.equal(open.n, n);
  assert.ok(g.hz.gates.every((x) => x.shut));
});

test('Shadow gates: an Ember Gourd and a falling Phoenix Bloom jam them, a far blast does not', () => {
  const G = { tiles: [[1, 5], [3, 5]], first: 60, every: 60, warn: 1, types: ['gloomling'] };
  const g = quiet({ gates: G, blocked: [[1, 5], [3, 5]] }), jam = count(g, 'gateJam');
  put(g, 0, 4, 'emberGourd'); run(g, 3);
  assert.deepEqual([jam.n, jam.all[0].row], [1, 1]);
  assert.ok(g.hz.gates[0].jam > 15 && !g.hz.gates[1].jam);
  BB.Defenders.damage(put(g, 3, 4, 'phoenixBloom'), 1e6, g);
  assert.ok(g.hz.gates[1].jam > 0);
});

test('Sun Lance: hits the whole lane at once, around shields, and nobody next door', () => {
  const g = quiet(), S = C.DEFENDERS.sunLance;
  const a = foe(g, 'brute', 2, 4), b = foe(g, 'shielded', 2, 7), c = foe(g, 'brute', 1, 4), behind = foe(g, 'brute', 2, 0);
  put(g, 2, 2, 'sunLance');
  run(g, 1);
  near(lost(a), S.lanceDamage); near(b.maxHp - b.hp, S.lanceDamage);
  assert.equal(b.armor.hp, b.armor.maxHp);
  assert.deepEqual([lost(c), lost(behind)], [0, 0]);
  run(g, S.lanceEvery);
  near(lost(a), S.lanceDamage * 2);
});

test('Gloom Knight: plate softens small hits, rust eats it at triple rate and is not softened', () => {
  const g = quiet(), S = C.ENEMIES.knight.soak, k = foe(g, 'knight', 2, 5);
  near(BB.Enemies.damage(k, 20, g), 20 - S); near(BB.Enemies.damage(k, 4, g), 1); near(BB.Enemies.damage(k, 200, g), 200 - S);
  const at = k.armor.hp;
  BB.Enemies.damage(k, 18, g, { armorMult: 3 });
  near(at - k.armor.hp, 54);
  k.armor.hp = 30; // what is left of the hit after the plate goes on at its plain value
  const hp = k.hp;
  BB.Enemies.damage(k, 18, g, { armorMult: 3 });
  assert.equal(k.armor, null);
  near(hp - k.hp, 8);
  near(BB.Enemies.damage(k, 20, g), 20);
});

test('Rust Nettle: its seeds carry the rust', () => {
  const g = quiet(), S = C.DEFENDERS.rustNettle, e = foe(g, 'potted', 2, 4), plain = foe(g, 'brute', 0, 4);
  put(g, 2, 2, 'rustNettle'); put(g, 0, 2, 'rustNettle');
  run(g, 1.3);
  near(lost(e), S.damage * S.armorMult); near(lost(plain), S.damage);
});

test('Hexer: puts a sprout to sleep for a while, never one in the light, and chill stops it', () => {
  const g = quiet(), X1 = C.ENEMIES.hexer.hex, h = foe(g, 'hexer', 2, 6), hex = count(g, 'hex'), end = count(g, 'hexEnd');
  const d = put(g, 2, 2, 'dewbloom'); put(g, 1, 3, 'stonecap');
  run(g, X1.first + 0.1);
  assert.deepEqual([hex.n, hex.all[0].def.id], [1, d.id]);
  const left = d.produceT;
  run(g, 2);
  assert.equal(d.produceT, left, 'asleep: no work');
  run(g, X1.time);
  assert.deepEqual([end.n, d.hexT], [1, 0]);
  assert.notEqual(d.produceT, left);
  put(g, 3, 2, 'lumenBulb');
  run(g, X1.every * 2);
  assert.equal(hex.n, 1, 'the light keeps it awake');
  g.tryShovel(3, 2); h.slowT = 1e6; h.slowMult = 0.5;
  run(g, X1.every * 2);
  assert.equal(hex.n, 1, 'a chilled Hexer cannot cast');
  h.slowT = 0;
  run(g, X1.every);
  assert.equal(hex.n, 2);
});

test('Phantom: a faded one takes a fifth, except in the light or from a lance', () => {
  const g = quiet(), F = C.ENEMIES.phantom.fade, p = foe(g, 'phantom', 2, 6), mult = (source) => H.gloomMult(g, p, p.stats, source);
  near(mult(), 1);
  run(g, F.off + 0.2);
  near(mult(), 1 - F.resist); near(mult('lance'), 1);
  put(g, 1, 5, 'lumenBulb'); run(g, 0.05);
  near(mult(), 1);
  g.tryShovel(1, 5); run(g, F.on);
  near(mult(), 1);
});

test('Gravecaller: raises a fallen neighbour once, not while chilled and not for a sweeper', () => {
  const g = quiet(), R = C.ENEMIES.gravecaller.raise, c = foe(g, 'gravecaller', 2, 6), up = count(g, 'raise');
  BB.Enemies.kill(foe(g, 'potted', 1, 5), g, 'projectile');
  assert.equal(up.n, 1);
  const r = up.all[0].raised;
  near(r.hp, g.rules.enemies.gloomling.hp * R.hp, 1);
  run(g, R.every + 0.1);
  BB.Enemies.kill(r, g, 'projectile');
  assert.equal(up.n, 1, 'nobody gets up twice');
  BB.Enemies.kill(foe(g, 'potted', 1, 5), g, 'sweeper');
  BB.Enemies.kill(foe(g, 'potted', 4, 5), g, 'projectile');
  c.slowT = 5;
  BB.Enemies.kill(foe(g, 'potted', 2, 5), g, 'projectile');
  assert.equal(up.n, 1);
});

test('Gloom Emperor: borrows four powers in turn, grows his crown back and throws the gates open', () => {
  const g = quiet({ gates: { tiles: [[1, 6], [3, 6]], first: 1e6, every: 1e6, warn: 1, types: ['gloomling'] } }, 'c30'), S = C.ENEMIES.gloomEmperor.special;
  for (let r = 0; r < 5; r++) for (const c of [0, 1, 2]) put(g, r, c, c < 2 ? 'dewbloom' : 'stonecap');
  const e = foe(g, 'gloomEmperor', 2, 8), used = count(g, 'bossDecree'), open = count(g, 'gateOpen'), hits = {};
  for (const ev of ['bossShards', 'bossFire', 'hex', 'bossBreath']) hits[ev] = count(g, ev);
  run(g, S.first + S.every * 4);
  assert.equal(used.all.slice(0, 4).map((d) => d.power).join(), 'shards,erupt,hex,breath');
  for (const ev in hits) assert.ok(hits[ev].n >= 1, ev);
  assert.equal(open.n, 0);
  e.armor = null;
  BB.Enemies.damage(e, e.maxHp * 0.4, g);
  assert.equal(e.phase, 2);
  assert.equal(open.n, 2);
  assert.equal(e.armor.hp, C.ENEMIES.gloomEmperor.regrow);
});

test('Super Bloom works on both sprouts, and a Sun Lance wakes the garden', () => {
  for (const id of ['sunLance', 'rustNettle']) {
    const g = quiet(), e = foe(g, 'brute', 2, 5), far = foe(g, 'brute', 4, 5), d = put(g, 2, 2, id), s = put(g, 0, 0, 'dewbloom');
    run(g, 0.05); s.hexT = 5;
    assert.equal(BB.Defenders.superBloom(d, g), true, id);
    run(g, 1);
    assert.ok(lost(e) > 0, id);
    if (id === 'sunLance') { assert.ok(lost(far) > 0); assert.equal(s.hexT, 0); }
  }
});

test('Campaign 25-30 and the Nightmares: owned sprouts only, winnable, deterministic; Nightmares pay more', () => {
  const area = P.CAMPAIGN.filter((s) => s.area === 5), dark = P.SPECIALS.filter((s) => s.type === 'nightmare');
  assert.equal(area.map((s) => s.id).join(), 'c25,c26,c27,c28,c29,c30');
  assert.equal(dark.length, 4);
  for (const st of area) {
    const have = new Set(['dewbloom', 'pipPod', ...P.CAMPAIGN.slice(0, P.CAMPAIGN.indexOf(st)).map((s) => s.unlocks)]);
    assert.ok(st.sprouts.length === C.LOADOUT_MAX && st.sprouts.every((id) => have.has(id)), st.id);
  }
  for (const st of [...area, ...dark]) {
    const play = () => {
      BB.Save.data = BB.Save.defaults();
      const g = new BB.Game(), log = [];
      g.start({ stageId: st.id, seed: 9 });
      assert.equal(g.rules.theme, 'citadel');
      g.on('gateOpen', (d) => log.push(d.enemy.type + d.row));
      for (let n = 0; n < 700 / STEP && g.state === 'PLAYING'; n++) {
        g.update(STEP);
        for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
      }
      assert.equal(g.state, 'WON', st.id);
      return log.join() + g.time.toFixed(2);
    };
    assert.equal(play(), play(), st.id);
  }
  for (const st of dark) assert.ok(st.firstCoins >= 2 * P.REWARDS.specialFirst, st.id);
});

test('A save that finished stage 24 gets the Sun Lance and goes on with stage 25', () => {
  const cleared = Object.fromEntries(P.CAMPAIGN.slice(0, 24).map((s) => [s.id, true]));
  BB.Save.data = BB.Save.sanitize({ version: 1, coins: 500, stageProgress: { cleared, best: {} } });
  assert.ok(BB.Save.data.unlockedSprouts.includes('sunLance') && !BB.Save.data.unlockedSprouts.includes('rustNettle'));
  assert.equal(BB.Meta.nextStageId(), 'c25');
});
