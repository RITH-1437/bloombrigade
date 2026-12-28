/* Bloom Brigade: boss line-up tests. Run: node --test tests/ */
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
const BB = ctx.BB, C = BB.CFG, STEP = 1 / 60;



const stages = () => BB.PROG.CAMPAIGN.concat(BB.PROG.SPECIALS);

test('Bosses: the last boss of the last wave is the strongest in every stage that has one', () => {
  const counts = {};
  for (const st of stages()) {
    const list = BB.Stages.bossList(st);
    const goal = (st.rules && st.rules.objective) || {}; // Rift Dimension: its boss steps out of the last rift, not out of a wave
    if (goal.boss) assert.equal(goal.boss.type, st.boss, st.id);
    else assert.equal(!!st.boss, list.length > 0, st.id + ' declares its boss');
    if (!list.length) continue;
    counts[st.id] = list.length;
    const last = list[list.length - 1];
    assert.equal(last.wave, st.waves.length - 1, st.id + ' ends on a boss');
    assert.equal(last.type, st.boss, st.id);
    for (const b of list.slice(0, -1)) assert.ok(b.power < last.power, st.id + ': wave ' + (b.wave + 1) + ' boss is weaker than the last');
    if (st.rules && st.rules.rush) assert.equal(list.map((b) => b.wave).join(), st.waves.map((w, i) => i).join(), st.id + ': one boss in every wave');
    else if (list.length > 1) {
      const mid = Math.floor((st.waves.length - 1) / 2);
      const waves = [...new Set(list.map((b) => b.wave))];
      assert.equal(waves.join(), [mid, st.waves.length - 1].join(), st.id + ': bosses mid-game and in the last wave, normal waves elsewhere');
    }
    st.waves.forEach((w, i) => assert.equal(!!w.boss, list.some((b) => b.wave === i), st.id + ' wave ' + (i + 1) + ' boss flag'));
  }
  assert.deepEqual(counts, { c6: 2, c10: 2, c12: 3, c16: 1, c18: 2, c22: 1, c24: 2, 's-caldera': 2, 's-potato': 1, 's-forge': 3, c27: 1, c29: 1, c30: 2, 's-nightfall': 2, 's-gates': 2, 's-cataclysm': 2, 's-kings': 3, c33: 1, c35: 1, c36: 2, 's-starfall': 1, 's-worms': 1, 's-saucers': 2, 's-shuttle': 1, 's-horizon': 2, 's-dusk': 1, 's-choke': 2, 's-gauntlet': 3, 's-conservatory': 3, 's-pool': 1, 's-flood': 2, 's-monsoon': 3, 's-roof': 2, 's-chimney': 3, 's-belt': 1, 's-column': 2, 's-stand': 1, 's-city': 1, 's-clop': 1, 's-silly': 1, 's-tiny': 1,
    's-vault': 1, 's-bazaar': 1, 's-gallery': 2, 's-ambush': 1, 's-eave': 2, 's-eclipse': 1, 's-twin': 3, 's-critical': 3, 's-swamp': 1, 's-frozen': 1, 's-moon': 1, 's-sky': 1, 's-rush': 5, 's-guardian': 1, 's-time': 1 });
});

test('Bosses: in play they arrive in order with their own strength, and only the last is the final boss', () => {
  for (const st of stages().filter((s) => s.boss)) {
    const list = BB.Stages.bossList(st), g = new BB.Game(), seen = [];
    g.start({ stageId: st.id });
    g.on('bossSpawn', (d) => seen.push({ type: d.enemy.type, power: d.enemy.maxHp + d.enemy.armor.maxHp, final: d.final, n: d.number }));
    for (let i = 0; i < 600 / STEP && g.state === 'PLAYING'; i++) {
      g.update(STEP);
      for (const e of g.enemies) if (!e.dead && e.state !== 'DYING' && e.x < 1000) BB.Enemies.kill(e, g, 'test');
    }
    assert.equal(g.state, 'WON', st.id);
    assert.equal(seen.map((s) => s.type).join(), list.map((b) => b.type).join(), st.id);
    seen.forEach((s, i) => {
      assert.ok(Math.abs(s.power - list[i].power) <= 2, st.id + ' power');
      assert.equal(s.n, i + 1);
      assert.equal(s.final, i === seen.length - 1, st.id);
    });
  }
});
