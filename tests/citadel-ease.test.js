/* Bloom Brigade: tests for the extra easing of stages 28-30.
 * Run with: node --test tests/citadel-ease.test.js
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
const P = BB.PROG;

const stage = (id) => P.CAMPAIGN.find((s) => s.id === id);
const rules = (id) => BB.Stages.buildRules(id, null);
/** The same stage with no easing modifier at all. */
function uneased(id) {
  const s = stage(id), ids = s.modifierIds;
  s.modifierIds = ids.filter((m) => !m.startsWith('citadel-ease'));
  try { return rules(id); } finally { s.modifierIds = ids; }
}

test('stages 28-30: foes that are not bosses have at most 0.7x hp and armor; boss stats are untouched', () => {
  const mod = P.MODIFIERS.find((m) => m.id === 'citadel-ease-late').rules.foeMods;
  assert.ok(mod.hp <= 0.7 && mod.armor <= 0.7);
  for (const id of ['c28', 'c29', 'c30']) {
    assert.ok(stage(id).modifierIds.includes('citadel-ease-late'), id);
    const eased = rules(id), before = uneased(id);
    for (const [foe, e] of Object.entries(eased.enemies)) {
      const b = before.enemies[foe], f = e.boss ? 1 : mod.hp;
      assert.equal(e.hp, Math.round(b.hp * f), id + ' ' + foe);
      if (e.armor) assert.equal(e.armor.hp, Math.round(b.armor.hp * f), id + ' ' + foe + ' armor');
      assert.equal(e.speed, b.speed, id + ' ' + foe + ' speed');
    }
  }
});

test('boss waves: only the Gloom Emperor wave of stage 30 is eased further', () => {
  const mults = (id) => rules(id).waves.filter((w) => w.boss).map((w) => w.bossMult.hp + '/' + w.bossMult.armor);
  assert.deepEqual(mults('c29'), ['1.8/1.8']);
  assert.deepEqual(mults('c30'), ['0.5/0.5', '0.5/0.5']); // the Kiln King wave already was 0.5
});

test('stage 30 has one shadow gate; the other rules of the gates are unchanged', () => {
  const g = rules('c30').gates, was = uneased('c30').gates;
  assert.deepEqual(JSON.parse(JSON.stringify(g.tiles)), [[1, 6]]);
  assert.equal(was.tiles.length, 2);
  assert.equal(g.every, was.every);
  assert.equal(g.first, was.first);
  assert.deepEqual([...g.types], [...was.types]);
});

test('stages 25-27 keep the 0.8x easing', () => {
  // Gloomling hp on origin/main, before stages 28-30 were eased further.
  const hp = { c25: 621, c26: 640, c27: 659 };
  for (const id of Object.keys(hp)) {
    assert.ok(!stage(id).modifierIds.some((m) => m === 'citadel-ease-late' || m === 'citadel-ease-throne'), id);
    assert.equal(rules(id).enemies.gloomling.hp, hp[id], id);
  }
});

test('stage 30: waves 2-5 come later than before the easing', () => {
  const was = [[34, 21], [40, 23], [43, 23], [55, 23]]; // [delay, minGap] before the easing
  rules('c30').waves.slice(1).forEach((w, i) => assert.ok(w.delay > was[i][0] && w.minGap > was[i][1], 'wave ' + (i + 2)));
});
