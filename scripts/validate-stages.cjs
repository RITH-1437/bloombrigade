/* Bloom Brigade: checks the stage tables in js/progression.js. Run: npm run validate (also part of npm test). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Stage ids that saves may hold. Append only: renaming or removing one would lose players' stars and clears.
const SHIPPED = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12',
  'c13', 'c14', 'c15', 'c16', 'c17', 'c18', 'c19', 'c20', 'c21', 'c22', 'c23', 'c24',
  'c25', 'c26', 'c27', 'c28', 'c29', 'c30', 'c31', 'c32', 'c33', 'c34', 'c35', 'c36',
  's-dusk', 's-choke', 's-gauntlet', 's-conservatory', 's-pool', 's-flood', 's-monsoon', 's-roof', 's-chimney', 's-belt', 's-column', 's-stand', 's-tiny',
  's-city', 's-clop', 's-silly', 's-ambush', 's-eave', 's-eclipse', 's-twin', 's-critical',
  's-swamp', 's-frozen', 's-moon', 's-sky', 's-rush',
  's-harvest', 's-crystal', 's-guardian', 's-rift', 's-time',
  's-caldera', 's-potato', 's-forge',
  's-nightfall', 's-gates', 's-cataclysm', 's-kings',
  's-starfall', 's-worms', 's-saucers', 's-shuttle', 's-horizon',
  's-snowbound', 's-giftrun',
  's-vault', 's-bazaar', 's-gallery'];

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
  const events = (P.WINTER_EVENT && P.WINTER_EVENT.STAGES) || []; // checked even while the event is off
  const all = P.CAMPAIGN.concat(P.SPECIALS, events);

  const seen = new Set();
  for (const id of all.map((s) => s.id).concat(P.ENDLESS.id, 'classic')) { need(!seen.has(id), id + ': duplicate stage id'); seen.add(id); }
  for (const id of SHIPPED) need(seen.has(id), id + ': shipped stage id is missing (saves use it)');

  const cats = ids(P.STAGE_CATEGORIES), types = ids(P.STAGE_TYPES), campaign = ids(P.CAMPAIGN);
  for (const t of P.STAGE_TYPES) need(!t.category || cats.has(t.category), t.id + ': unknown category ' + t.category);
  for (const s of P.SPECIALS) {
    need(types.has(s.type), s.id + ': unknown type ' + s.type);
    need(campaign.has(s.requires), s.id + ': requires unknown campaign stage ' + s.requires);
    need(!s.modifierIds, s.id + ': special stages use rules, not modifierIds');
    need(s.price === undefined || (Number.isInteger(s.price) && s.price > 0 && !s.tuning), s.id + ': price is a positive whole number of coins, on Special and Boss stages only');
  }

  for (const s of P.CAMPAIGN.concat(events)) need(s.price === undefined, s.id + ': only special stages have a price');
  for (const s of events) {
    need(campaign.has(s.requires), s.id + ': requires unknown campaign stage ' + s.requires);
    need(s.event && !s.modifierIds && !s.tuning, s.id + ': event stages need an event, and use rules only');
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
    for (const t of (r.vents || { tiles: [] }).tiles) need(t[0] >= 0 && t[0] < BB.CFG.ROWS && t[1] > 0 && t[1] < BB.CFG.COLS && !r.blocked.some((b) => b[0] === t[0] && b[1] === t[1]), s.id + ': vent ' + t + ' is off the lawn or under a stone');
    if (r.wormholes) {
      const ends = r.wormholes.pairs.flat();
      need(new Set(ends.map(String)).size === ends.length, s.id + ': two wormholes share a tile');
      for (const t of ends) need(t[0] >= 0 && t[0] < BB.CFG.ROWS && t[1] >= 4 && t[1] < BB.CFG.COLS && !(((s.rules || {}).blocked || []).some((b) => b[0] === t[0] && b[1] === t[1])), s.id + ': wormhole ' + t + ' is off the lawn, too close to the house or on a stone');
      for (const p of r.wormholes.pairs) need(p.length === 2 && p[0][0] !== p[1][0], s.id + ': a wormhole must join two lanes');
    }
    if (r.conveyor) need(r.conveyor.mix && Object.keys(r.conveyor.mix).concat(r.conveyor.start || []).every((id) => BB.CFG.DEFENDERS[id]), s.id + ': the belt needs a mix of known sprouts');
    for (const id of r.tools || []) need(BB.CFG.TOOLS[id], s.id + ': lends unknown tool ' + id);
    const G = r.gates;
    if (G) {
      for (const t of G.tiles) need(t[0] >= 0 && t[0] < BB.CFG.ROWS && t[1] >= 4 && t[1] < BB.CFG.COLS && !((s.rules || {}).blocked || []).some((b) => b[0] === t[0] && b[1] === t[1]) &&
        !((r.vents || {}).tiles || []).concat(r.wells || []).some((b) => b[0] === t[0] && b[1] === t[1]), s.id + ': gate ' + t + ' is too close to the house, off the lawn or on another special tile');
      for (const t of G.types) need(E[t] && !E[t].boss, s.id + ': gate lets out ' + t);
    }
  }
  // Challenge stages: complete data, a bridge before every gap, and a form to win.
  const forms = P.FORMS || [], inCat = (c) => P.SPECIALS.filter((s) => BB.Stages.categoryOf(s) === c);
  const challenges = inCat('challenge'), expeditions = inCat('expedition'), worlds = challenges.concat(expeditions);
  for (const s of P.SPECIALS) need(!!s.tuning === worlds.includes(s), s.id + ': tuning belongs to Challenge stages and Expeditions, and each one needs it');
  for (const s of expeditions) { // a goal of its own kind, on tiles that exist, and a sprout to try out
    const r = BB.Stages.buildRules(s.id, null), o = r.objective || {};
    need(o.kind === s.type, s.id + ': needs rules.objective of kind ' + s.type);
    need(s.lose, s.id + ': needs lose (how the stage is lost)');
    need((s.rules.give || []).length === 1 && forms.some((f) => f.unlock.stage === s.id && f.sprout === s.rules.give[0]), s.id + ': lends one sprout, and grows a form for it');
    need(o.loops ? o.loops.every((l) => l.waves.every((i) => s.waves[i])) : o.repeat && o.repeat.from < s.waves.length, s.id + ': loops or repeat must point at waves it has');
    for (const t of (o.tiles || []).concat(o.beds || [], o.tile ? [o.tile] : [])) need(t[0] >= 0 && t[0] < BB.CFG.ROWS && t[1] > 0 && t[1] < BB.CFG.COLS, s.id + ': tile ' + t + ' is off the lawn');
    for (const t of (o.foes || []).concat(o.swarm || [], o.boss ? [o.boss.type] : [])) need(E[t], s.id + ': unknown enemy ' + t);
  }
  for (const s of worlds) {
    need(s.win && s.rating >= 1 && s.rating <= 5, s.id + ': needs win and rating 1-5');
    need(s.tuning && s.tuning.gentle && s.tuning.fierce, s.id + ': tuning needs gentle and fierce');
    need(forms.some((f) => f.unlock.stage === s.id), s.id + ': no evolved form to win');
    for (const d of P.DIFFICULTIES) {
      const r = BB.Stages.buildRules(s.id, null, { difficulty: d.id }), gapRows = new Set((r.gaps || []).map((g) => g[0]));
      need(r.difficulty === d.id, s.id + ': difficulty ' + d.id + ' is not applied');
      for (const row of gapRows) {
        const link = (r.links || []).find((l) => l.row === row), right = Math.max(...r.gaps.filter((g) => g[0] === row).map((g) => g[1]));
        need(link && link.col > right, s.id + ': lane ' + row + ' has open sky but no bridge before it');
        need(link && link.to.every((t) => !gapRows.has(t)), s.id + ': the bridge from lane ' + row + ' leads into open sky');
      }
    }
  }
  const sprouts = new Set();
  for (const f of forms) {
    need(BB.CFG.DEFENDERS[f.sprout] && !sprouts.has(f.sprout), f.id + ': unknown sprout, or a second form for it');
    sprouts.add(f.sprout);
    need(f.ranks.length === 2 && f.labels.length === 2, f.id + ': needs two ranks and two labels');
    need(f.unlock.stars > 0 || worlds.some((s) => s.id === f.unlock.stage), f.id + ': unlock needs stars, a Challenge stage or an Expedition');
  }
  const goalOf = (id) => P.MILESTONES.find((m) => m.id === id).goal, others = P.SPECIALS.length - worlds.length;
  need(goalOf('m-specials') === others, 'm-specials: goal ' + goalOf('m-specials') + ' but there are ' + others + ' special stages');
  need(goalOf('m-challenges') === challenges.length, 'm-challenges: goal ' + goalOf('m-challenges') + ' but there are ' + challenges.length + ' Challenge stages');
  need(goalOf('m-expeditions') === expeditions.length, 'm-expeditions: goal ' + goalOf('m-expeditions') + ' but there are ' + expeditions.length + ' Expeditions');
  return errors;
}

module.exports = { load, validate };

if (require.main === module) {
  const BB = load(), errors = validate(BB), count = {};
  for (const s of BB.PROG.CAMPAIGN.concat(BB.PROG.SPECIALS)) { const c = BB.Stages.categoryOf(s); count[c] = (count[c] || 0) + 1; }
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Stage tables OK:', Object.entries(count).map(([k, n]) => n + ' ' + k).join(', '));
}
