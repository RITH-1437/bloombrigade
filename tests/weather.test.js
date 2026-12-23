/* Bloom Brigade: weather tests. Run: node --test tests/ */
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
const BB = ctx.BB, C = BB.CFG, W = C.WEATHER, STEP = 1 / 60;


function match(stageId, seed) {
  const g = new BB.Game();
  g.start({ stageId, seed: seed || 1 });
  g._updateWaves = () => {};
  g.clear = () => { g.weather.t = Infinity; }; // no weather of its own during a comparison
  return g;
}
const run = (g, secs) => { for (let i = 0; i < Math.round(secs / STEP); i++) g.update(STEP); };
const force = (g, id, t = W.TIME) => { g.weather = { id, state: 'ON', t }; g._boltT = 0; };
const foe = (g, row, x, type = 'gloomling') => Object.assign(g.spawnEnemy(type, row), { x });

test('Weather: warns, lasts its time, clears, never repeats at once; none on Stage 1 or classic', () => {
  for (const id of ['c1', null]) {
    const g = new BB.Game();
    g.start(id ? { stageId: id } : undefined);
    g._updateWaves = () => {};
    run(g, 120);
    assert.equal(g.weather.state, 'CLEAR', String(id));
  }
  const g = match('c5');
  const log = [];
  for (const n of ['weatherWarn', 'weatherStart', 'weatherEnd']) g.on(n, (d) => log.push([n, d.id, g.time]));
  run(g, 400);
  assert.ok(log.length >= 12, 'several weathers in 400s: ' + log.length);
  assert.ok(log[0][2] >= W.FIRST_MIN - 0.1 && log[0][2] <= W.FIRST_MAX + 0.1);
  for (let i = 0; i + 2 < log.length; i += 3) {
    assert.deepEqual(log.slice(i, i + 3).map((e) => e[0]), ['weatherWarn', 'weatherStart', 'weatherEnd']);
    assert.ok(Math.abs(log[i + 1][2] - log[i][2] - W.WARN) < 0.1);
    assert.ok(Math.abs(log[i + 2][2] - log[i + 1][2] - W.TIME) < 0.1);
    if (i) assert.notEqual(log[i][1], log[i - 3][1]);
  }
});

test('Weather: every type turns up, and Golden Sun never at dusk', () => {
  const seen = {}, dusk = {};
  for (let s = 1; s <= 200; s++) {
    const a = match('c5', s); a._lastWeather = null; seen[a._pickWeather()] = 1;
    const b = match('s-dusk', s); b._lastWeather = null; dusk[b._pickWeather()] = 1;
  }
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(W.TYPES).sort());
  assert.ok(!dusk.sun && Object.keys(dusk).length === Object.keys(W.TYPES).length - 1);
});

test('Weather: each type does what it says and stops when it ends', () => {
  const walked = (id) => { const g = match('c5'); if (id) force(g, id); const e = foe(g, 2, 900); run(g, 2); return 900 - e.x; };
  const base = walked(null);
  assert.ok(Math.abs(walked('wind') / base - W.TYPES.wind.walkMult) < 0.02);
  assert.ok(Math.abs(walked('gloom') / base - W.TYPES.gloom.walkMult) < 0.02);

  const drops = (id) => { const g = match('c5'); let n = 0; g.on('dewSpawn', () => n++); if (id) force(g, id, 60); else g.clear(); for (let i = 0; i < 40; i++) { run(g, 1); g.pickups.length = 0; } return n; };
  assert.ok(drops('rain') >= drops(null) * 2);

  const shots = (id) => {
    const g = match('c5'); g._updateSkyDew = () => {};
    g.dew = 999; g.cards.pipPod.cooldownLeft = 0; assert.ok(g.tryPlace(2, 0, 'pipPod'));
    let n = 0; g.on('shoot', () => n++);
    if (id) force(g, id, 60); else g.clear();
    const e = foe(g, 2, 1000); for (let i = 0; i < 30; i++) { e.hp = 9999; e.x = 1000; run(g, 1); }
    return n;
  };
  assert.ok(Math.abs(shots('sun') / shots(null) - W.TYPES.sun.fireRate) < 0.1);

  let g = match('c5');
  const e = foe(g, 1, 800), away = foe(g, 3, 1200), hp = e.hp;
  force(g, 'storm');
  run(g, 0.1);
  assert.equal(e.hp, hp - W.TYPES.storm.boltDamage);
  assert.equal(away.hp, away.maxHp, 'only Gloomlings on the lawn are struck');

  g = match('c5');
  const dew = g.dew;
  force(g, 'gloom');
  BB.Enemies.kill(foe(g, 1, 800), g, 'test');
  assert.equal(g.dew, dew + W.TYPES.gloom.popDew);
  g.weather.t = 0.01; run(g, 0.1);
  assert.equal(g.weather.state, 'CLEAR');
  BB.Enemies.kill(foe(g, 1, 800), g, 'test');
  assert.equal(g.dew, dew + W.TYPES.gloom.popDew);
});
