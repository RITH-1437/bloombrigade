/* Bloom Brigade: stage types (conveyor belt, last stand, mini-game) and the Puffball / Grumpy / Brute Gloomlings.
 * Run with: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, Math, performance });
ctx.window = ctx;
for (const f of ['util', 'config', 'progression', 'stages', 'challenges', 'entities/defenders', 'entities/enemies', 'entities/projectiles', 'game']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const BB = ctx.BB, C = BB.CFG, P = BB.PROG, STEP = C.SIM_STEP;

function game(stageId, opts) {
  const g = new BB.Game();
  g.start(Object.assign({ stageId }, opts));
  return g;
}
/** A game whose only wave never comes. */
function quiet(stageId) {
  const g = game(stageId);
  g.rules.waves = [{ delay: 1e9, minGap: 0, hpTrigger: 0, stagger: 0, enemies: ['gloomling'] }];
  g._resetWaves();
  return g;
}
function run(g, secs, each) {
  for (let i = 0; i < secs / STEP && g.state === 'PLAYING'; i++) { g.update(STEP); if (each) each(); }
}
const at = (e, col) => { e.x = C.LAWN_X + col * C.TILE_W; return e; };

test('Stage types: every special stage has a known type and every type has a stage', () => {
  const ids = P.STAGE_TYPES.map((t) => t.id);
  for (const s of P.SPECIALS) assert.ok(ids.includes(s.type), s.id);
  for (const id of ids) assert.ok(P.SPECIALS.some((s) => s.type === id), id);
});

test('Conveyor: the belt fills to its limit, costs nothing, and there is no dew or card', () => {
  const g = quiet('s-belt'), cv = g.rules.conveyor;
  assert.equal(g.isConveyor(), true);
  assert.equal(Object.keys(g.cards).length, 0);
  assert.equal(g.canPlace(2, 2, 'pipPod').reason, 'unknown');
  run(g, cv.first + cv.every * 12);
  assert.equal(g.belt.length, cv.max);
  assert.equal(g.belt.slice(0, cv.start.length).map((b) => b.id).join(), cv.start.join());
  g.belt.forEach((b, i) => assert.equal(b.pos, i));
  assert.equal(g.pickups.length, 0, 'no sky dew');

  const dew = g.dew;
  assert.equal(g.tryPlaceBelt(2, 2, 0), true);
  assert.equal(g.grid[2][2].type, cv.start[0]);
  assert.equal(g.dew, dew);
  assert.equal(g.belt.length, cv.max - 1);
  assert.equal(g.canPlaceBelt(2, 2, 0).reason, 'occupied');
  assert.equal(g.tryPlaceBelt(2, 2, 0), false);
  assert.equal(g.belt.length, cv.max - 1, 'a refused packet stays on the belt');
  assert.equal(g.canPlaceBelt(2, 3, 50).reason, 'unknown');
  assert.equal(g.tryShovel(2, 2), true);
  assert.equal(g.dew, dew, 'free packets refund nothing');
});

test('Conveyor: a packet can be picked up, and an empty slot cannot', () => {
  const g = quiet('s-belt');
  run(g, 2);
  g.select({ type: 'belt', slot: 0 });
  assert.equal(g.selected.type, 'belt');
  assert.equal(g.selected.slot, 0);
  g.select({ type: 'belt', slot: 5 });
  assert.equal(g.selected, null);
});

test('Conveyor: packets are deterministic per seed and every bag holds the whole mix', () => {
  const draw = (seed) => {
    const g = game('s-belt', { seed }), out = [];
    for (let i = 0; i < 40; i++) out.push(g._drawBelt());
    return out;
  };
  assert.equal(draw(7).join(), draw(7).join());
  assert.notEqual(draw(7).join(), draw(8).join());
  const cv = game('s-belt').rules.conveyor, size = Object.values(cv.mix).reduce((a, b) => a + b, 0);
  const bag = draw(7).slice(cv.start.length, cv.start.length + size);
  for (const id in cv.mix) assert.equal(bag.filter((x) => x === id).length, cv.mix[id], id);
});

test('Column belt: one packet plants every free lane of the column', () => {
  const g = quiet('s-column');
  run(g, 2);
  g._plant(3, 1, 'stonecap', g._defStats('stonecap'));
  assert.equal(g.tryPlaceBelt(0, 1, 0), true);
  assert.equal([0, 1, 2, 3, 4].map((r) => g.grid[r][1].type).join(), 'pipPod,pipPod,pipPod,stonecap,pipPod');
  assert.equal(g.belt.length, 0);
});

test('Last Stand: no Dewbloom, no sky dew, fast recharge, and dew only at each new wave', () => {
  const g = game('s-stand'), r = g.rules;
  assert.ok(!r.cardOrder.includes('dewbloom'));
  assert.equal(g.dew, r.startDew);
  assert.equal(r.defenders.pipPod.cooldown, C.DEFENDERS.pipPod.cooldown * 0.25);
  const gains = [];
  let last = g.dew;
  run(g, 600, () => {
    if (g.dew !== last) { gains.push(g.dew - last); last = g.dew; }
    for (const e of g.enemies) if (e.state !== 'DYING' && e.x < 900) BB.Enemies.kill(e, g, 'test');
  });
  assert.equal(g.state, 'WON');
  assert.equal(gains.join(), Array(r.waves.length - 1).fill(r.waveDew).join());
});

test('Dry Skies mutator still bites on stages without sky dew', () => {
  const base = BB.Stages.buildRules('s-belt', null), stand = BB.Stages.buildRules('s-stand', null);
  const every = base.conveyor.every, dew = stand.startDew;
  BB.Stages.applyMutators(base, ['scarceSky']);
  BB.Stages.applyMutators(stand, ['scarceSky']);
  assert.ok(base.conveyor.every > every);
  assert.ok(stand.startDew < dew);
});

test('Tiny Trouble: small, weak and quick, bosses untouched', () => {
  const t = BB.Stages.buildRules('s-tiny', null).enemies, n = BB.Stages.scaleEnemy(C.ENEMIES.gloomling, 3);
  assert.ok(t.gloomling.hp < n.hp && t.gloomling.speed > n.speed && t.gloomling.scale < 1);
  assert.equal(t.eliteMonarch.hp, C.ENEMIES.eliteMonarch.hp);
  assert.equal(C.ENEMIES.gloomling.scale, undefined, 'CFG is not changed');
});

test('Puffball: floats over sprouts and thorns, lands when popped, then bites', () => {
  const g = quiet('c5');
  const wall = g._plant(2, 4, 'stonecap', g._defStats('stonecap'));
  const e = at(g.spawnEnemy('puffer', 2), 5);
  run(g, 5);
  assert.ok(e.x < wall.x - 60 && wall.hp === wall.maxHp, 'passed over the wall');
  assert.equal(g.enemyOnTile(2, Math.floor((e.x - C.LAWN_X) / C.TILE_W)), null, 'a floating foe does not block planting');
  at(e, 5.2);
  BB.Enemies.damage(e, e.armor.hp, g);
  assert.equal(e.flying, false);
  assert.ok(e.speed < g.rules.enemies.puffer.speed);
  run(g, 5);
  assert.equal(e.state, 'ATTACKING');
  assert.ok(wall.hp < wall.maxHp);
});

test('Grumpy Gloomling: charges once the paper breaks', () => {
  const g = quiet('c5'), e = at(g.spawnEnemy('grump', 2), 8), v = e.speed;
  BB.Enemies.damage(e, 10, g);
  assert.equal(e.speed, v);
  BB.Enemies.damage(e, e.armor.hp, g);
  assert.equal(e.raging, true);
  assert.equal(e.speed, v * C.ENEMIES.grump.rageSpeedMult);
});

test('Boulder Brute: flattens a sprout per hit and throws one Dropling ahead at half HP', () => {
  const g = quiet('c5'), pod = g._plant(2, 6, 'pipPod', g._defStats('pipPod'));
  const e = at(g.spawnEnemy('brute', 2), 6.9);
  run(g, 4);
  assert.equal(pod.dead, true);
  BB.Enemies.damage(e, e.hp * 0.4, g);
  assert.equal(g.enemies.length, 1);
  BB.Enemies.damage(e, e.maxHp * 0.2, g);
  BB.Enemies.damage(e, 5, g);
  const small = g.enemies.filter((x) => x.type === 'dropling');
  assert.equal(small.length, 1, 'throws once');
  run(g, 1);
  assert.ok(small[0].x < e.x - 2 * C.TILE_W && small[0].state === 'WALKING');
});

test('Modern City: express lanes carry walkers faster, slow lanes slower, bosses and fliers ignore them', () => {
  const g = quiet('s-city'), ls = g.rules.laneSpeed;
  const dist = (type, row) => { const e = at(g.spawnEnemy(type, row), 8), x = e.x; run(g, 1); e.dead = true; return x - e.x; };
  const fast = ls.findIndex((v) => v > 1), slow = ls.findIndex((v) => v < 1);
  assert.ok(Math.abs(dist('gloomling', fast) / dist('gloomling', slow) - ls[fast] / ls[slow]) < 1e-6);
  for (const t of ['monarch', 'puffer']) assert.ok(Math.abs(dist(t, fast) - dist(t, slow)) < 1e-6, t);
});

test('Clip-Clop: rides in bursts with hoofbeats, and walks once the hobby-horse breaks', () => {
  const g = quiet('s-clop'), e = at(g.spawnEnemy('trotter', 2), 8.5);
  let clops = 0; const steps = new Set();
  g.on('clop', () => { clops++; });
  let x = e.x;
  run(g, 1.6, () => { steps.add(((x - e.x) / STEP / e.speed).toFixed(2)); x = e.x; });
  const gait = C.ENEMIES.trotter.gait;
  assert.deepEqual([...steps].sort(), [gait.slow.toFixed(2), gait.fast.toFixed(2)]);
  assert.ok(clops >= 3);
  BB.Enemies.damage(e, e.armor.hp, g);
  assert.equal(e.speed, g.rules.enemies.trotter.groundSpeed);
  clops = 0; x = e.x;
  run(g, 1);
  assert.equal(clops, 0);
  assert.ok(Math.abs((x - e.x) - e.speed) < 0.01);
});

test('Silly Season: random sizes per seed; bigger means tougher and slower; bosses keep their size', () => {
  const sizes = (seed) => { const g = game('s-silly', { seed }); return Array.from({ length: 30 }, () => g.spawnEnemy('gloomling', 2)); };
  const a = sizes(5).sort((p, q) => p.scale - q.scale), r = BB.PROG.SPECIALS.find((s) => s.id === 's-silly').rules.oddSizes;
  assert.ok(a[0].scale >= r.min && a[29].scale <= r.max && a[29].scale > a[0].scale * 1.5);
  assert.ok(a[29].maxHp > a[0].maxHp && a[29].speed < a[0].speed && a[29].hp === a[29].maxHp);
  assert.equal(sizes(5).map((e) => e.scale).join(), sizes(5).map((e) => e.scale).join());
  const boss = game('s-silly').spawnEnemy('eliteMonarch', 2);
  assert.equal(boss.maxHp, C.ENEMIES.eliteMonarch.hp);
  assert.equal(boss.scale, C.ENEMIES.eliteMonarch.scale);
});

test('Boulder Brute killed in one blow throws nothing', () => {
  const g = quiet('c5'), e = at(g.spawnEnemy('brute', 2), 6);
  BB.Enemies.damage(e, 1e6, g);
  assert.equal(g.enemies.filter((x) => x.type === 'dropling').length, 0);
});
