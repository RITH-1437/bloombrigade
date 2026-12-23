/* Bloom Brigade: checks the stage tables in js/progression.js. Run: npm run validate (also part of npm test). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Stage ids that saves may hold. Append only: renaming or removing one would lose players' stars and clears.
const SHIPPED = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12',
  's-dusk', 's-choke', 's-gauntlet', 's-conservatory', 's-pool', 's-flood', 's-monsoon', 's-roof', 's-chimney', 's-belt', 's-column', 's-stand', 's-tiny',
  's-city', 's-clop', 's-silly', 's-ambush', 's-eave', 's-eclipse', 's-twin', 's-critical'];

function load() {
  const ctx = vm.createContext({ console, Math });
  ctx.window = ctx;
  for (const f of ['util', 'config', 'progression', 'stages']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  return ctx.BB;
}

/** Every problem found in BB.PROG, as readable strings. */
function validate(BB) {
  const P = BB.PROG, E = BB.CFG.ENEMIES, errors = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  const ids = (list) => new Set(list.map((o) => o.id));
  const all = P.CAMPAIGN.concat(P.SPECIALS);

  const seen = new Set();
  for (const id of all.map((s) => s.id).concat(P.ENDLESS.id, 'classic')) { need(!seen.has(id), id + ': duplicate stage id'); seen.add(id); }
  for (const id of SHIPPED) need(seen.has(id), id + ': shipped stage id is missing (saves use it)');

  const cats = ids(P.STAGE_CATEGORIES), types = ids(P.STAGE_TYPES), campaign = ids(P.CAMPAIGN);
  for (const t of P.STAGE_TYPES) need(!t.category || cats.has(t.category), t.id + ': unknown category ' + t.category);
  for (const s of P.SPECIALS) {
    need(types.has(s.type), s.id + ': unknown type ' + s.type);
    need(campaign.has(s.requires), s.id + ': requires unknown campaign stage ' + s.requires);
    need(!s.modifierIds, s.id + ': special stages use rules, not modifierIds');
  }

  const mods = new Map(P.MODIFIERS.map((m) => [m.id, m]));
  need(mods.size === P.MODIFIERS.length, 'duplicate modifier id');
  P.CAMPAIGN.forEach((s, i) => {
    need(s.id === 'c' + (i + 1) && s.level === i + 1, s.id + ': campaign position ' + (i + 1) + ' needs id c' + (i + 1) + ' and level ' + (i + 1));
    need(!s.rules, s.id + ': campaign stage has its own rules; use an approved modifier');
    for (const id of s.modifierIds || []) need(mods.has(id) && mods.get(id).campaign, s.id + ': modifier ' + id + ' is not approved for the campaign');
  });

  const power = (w) => w.enemies.reduce((sum, t) => {
    const e = E[t] || { hp: 0 }, m = (e.boss && w.bossMult) || {};
    return sum + e.hp * (m.hp || 1) + (e.armor ? e.armor.hp * (m.armor || 1) : 0);
  }, 0);
  for (const s of all) {
    const tiers = BB.Stages.waveTiers(s), avg = (tier) => {
      const mine = s.waves.filter((w, i) => tiers[i] === tier);
      return mine.reduce((sum, w) => sum + power(w), 0) / mine.length;
    };
    for (const t of ['easy', 'mid', 'final']) need(tiers.includes(t), s.id + ': no ' + t + ' wave');
    if (new Set(tiers).size === 3) need(avg('easy') < avg('mid') && avg('mid') < avg('final'), s.id + ': waves must get harder from easy to mid to final');
    s.waves.forEach((w, i) => {
      need(!!w.final === (i === s.waves.length - 1), s.id + ' wave ' + (i + 1) + ': only the last wave is final');
      for (const t of w.enemies) need(E[t], s.id + ' wave ' + (i + 1) + ': unknown enemy ' + t);
    });
    const r = BB.Stages.buildRules(s.id, null);
    need(!r.chimneysBlock || r.lanesOpen.some((open, row) => open && !r.blocked.some((b) => b[0] === row)), s.id + ': chimneys wall off every lane');
    need(!r.ambush || r.water.length, s.id + ': ambush needs water');
  }
  const goal = P.MILESTONES.find((m) => m.id === 'm-specials').goal;
  need(goal === P.SPECIALS.length, 'm-specials: goal ' + goal + ' but there are ' + P.SPECIALS.length + ' special stages');
  return errors;
}

module.exports = { load, validate };

if (require.main === module) {
  const BB = load(), errors = validate(BB), count = {};
  for (const s of BB.PROG.CAMPAIGN.concat(BB.PROG.SPECIALS)) { const c = BB.Stages.categoryOf(s); count[c] = (count[c] || 0) + 1; }
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Stage tables OK:', Object.entries(count).map(([k, n]) => n + ' ' + k).join(', '));
}
