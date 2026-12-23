/* Bloom Brigade: Super Bloom tests. Run: node --test tests/ */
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
const BB = ctx.BB, C = BB.CFG, S = C.SUPER, STEP = 1 / 60;

function lawn() {
  const g = new BB.Game();
  g.start();
  g._updateWaves = () => {};
  g._updateSkyDew = () => {};
  return g;
}
function plant(g, row, col, id) {
  g.dew = 9999;
  g.cards[id].cooldownLeft = 0;
  assert.ok(g.tryPlace(row, col, id), id);
  return g.grid[row][col];
}
const foe = (g, row, x, type = 'gloomling') => Object.assign(g.spawnEnemy(type, row), { x });
const run = (g, secs) => { for (let i = 0; i < Math.round(secs / STEP); i++) g.update(STEP); };
const fill = (g) => { g.superCharge = g.superNeed; };

test('Super Bloom: pops fill the meter, it is spent once, and the next one needs more', () => {
  const g = lawn();
  const d = plant(g, 2, 0, 'pipPod');
  let ready = 0;
  const denied = [];
  g.on('superReady', () => ready++);
  g.on('denied', (e) => denied.push(e.reason));
  assert.equal(g.trySuper(2, 0), false);
  g.select({ type: 'super' });
  assert.equal(g.selected, null, 'cannot be picked before it is full');
  for (let i = 0; i < S.FIRST + 2; i++) BB.Enemies.kill(foe(g, 0, 900), g, 'test');
  assert.equal(ready, 1);
  assert.equal(g.superCharge, S.FIRST, 'extra pops are not banked');
  g.select({ type: 'super' });
  assert.equal(g.selected.type, 'super');
  assert.equal(g.trySuper(4, 4), false, 'needs a sprout');
  assert.equal(g.superCharge, S.FIRST, 'a refused try costs nothing');
  assert.equal(g.trySuper(2, 0), true);
  assert.ok(d.superT > 0);
  assert.equal(g.superCharge, 0);
  assert.equal(g.superNeed, S.FIRST + S.STEP);
  assert.equal(g.trySuper(2, 0), false);
  assert.deepEqual(denied, ['charge', 'nosprout', 'charge']);
  g.start();
  assert.deepEqual([g.superCharge, g.superNeed], [0, S.FIRST], 'a new match starts empty');
});

test('Super Bloom: shooters stream seeds for a while, then go back to normal', () => {
  for (const id of ['pipPod', 'frostThistle', 'twinPod']) {
    const g = lawn();
    const d = plant(g, 2, 0, id);
    run(g, 0.5);
    let shots = 0;
    g.on('shoot', () => shots++);
    fill(g);
    assert.ok(g.trySuper(2, 0));
    run(g, S.RAPID_TIME + 0.1);
    const want = S.RAPID_TIME / S.RAPID_GAP * (C.DEFENDERS[id].burstCount || 1);
    assert.ok(Math.abs(shots - want) <= 2, id + ' fired ' + shots + ', wanted ' + want);
    const after = shots;
    run(g, 3);
    assert.equal(shots, after, id + ' stops with nothing to shoot at');
    assert.equal(d.superT, 0);
  }
});

test('Super Bloom: Dewbloom showers dew, Stonecap doubles its shell', () => {
  const g = lawn();
  plant(g, 1, 4, 'dewbloom');
  const wall = plant(g, 2, 3, 'stonecap');
  fill(g);
  assert.ok(g.trySuper(1, 4));
  assert.equal(g.pickups.reduce((s, p) => s + p.value, 0), S.DEW_DROPS * S.DEW_VALUE);
  run(g, 1.5);
  for (const p of g.pickups) assert.ok(p.x > C.LAWN_X && p.x < C.LAWN_X + C.COLS * C.TILE_W);
  BB.Defenders.damage(wall, 3500, g);
  fill(g);
  assert.ok(g.trySuper(2, 3));
  assert.equal(wall.hp, C.DEFENDERS.stonecap.hp * S.SHELL_MULT);
  fill(g);
  assert.ok(g.trySuper(2, 3));
  assert.equal(wall.hp, C.DEFENDERS.stonecap.hp * S.SHELL_MULT, 'a second one refills but does not stack');
});

test('Super Bloom: Lumen Bulb dazzles every lane, Bramble Mat rakes its whole lane, Ember Gourd refuses', () => {
  let g = lawn();
  plant(g, 2, 2, 'lumenBulb');
  const foes = [0, 2, 4].map((r) => foe(g, r, 900));
  fill(g);
  assert.ok(g.trySuper(2, 2));
  for (const e of foes) { assert.equal(e.slowMult, S.FLASH_MULT); assert.equal(e.hp, C.ENEMIES.gloomling.hp - S.FLASH_DAMAGE); }
  const x0 = foes[0].x;
  run(g, 2);
  assert.ok(x0 - foes[0].x < C.ENEMIES.gloomling.speed * 2 * 0.3, 'almost stopped');

  g = lawn();
  plant(g, 3, 1, 'brambleMat');
  const far = foe(g, 3, 1000), other = foe(g, 2, 1000);
  fill(g);
  assert.ok(g.trySuper(3, 1));
  run(g, 2);
  assert.ok(far.hp < C.ENEMIES.gloomling.hp);
  assert.equal(other.hp, C.ENEMIES.gloomling.hp);

  plant(g, 0, 0, 'emberGourd');
  fill(g);
  assert.equal(g.trySuper(0, 0), false);
  assert.ok(g.superReady(), 'the charge is kept');
});
