/* Bloom Brigade: progression data (stages, unlocks, upgrades, tasks, garden, rewards, endless).
 * Owned by the lead. DATA ONLY: no logic, no DOM. Logic lives in js/stages.js, js/meta.js, js/game.js.
 * Wave entries use the same format as CFG.WAVES (see config.js). Enemy ids refer to CFG.ENEMIES.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var G = 'gloomling', CAP = 'capped', POT = 'potted', HOP = 'hopper', BAN = 'banner',
      SHD = 'shielded', SPL = 'splitter', DROP = 'dropling',
      PAD = 'paddler', SHB = 'shellback', SKM = 'skimmer', // water walkers
      PUF = 'puffer', GRU = 'grump', BRU = 'brute', TRO = 'trotter',
      TOX = 'toxling', FRO = 'frostling', ICE = 'iceclad', SHA = 'shade', KIT = 'kiter',
      CRY = 'crystalling', BUR = 'burrower', MIR = 'mirrorling', LEE = 'leechling',
      CIN = 'cinderling', MAG = 'magmaling', KIN = 'kindler', BEL = 'bellows',
      KNI = 'knight', HEX = 'hexer', PHA = 'phantom', GRA = 'gravecaller', EMP = 'gloomEmperor',
      AST = 'astro', BLI = 'blinker', SAU = 'saucer', MGP = 'magpie', DEV = 'starDevourer',
      MON = 'monarch', CMON = 'crystalMonarch', KILN = 'kilnKing', ELITE = 'eliteMonarch', QUEEN = 'swampQueen', RIME = 'rimeKing',
      TREE = 'treeling', GIFT = 'giftling'; // Winter Festival
  var AREA1 = ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd', 'twinPod'];
  // World 3 brings more sprouts than the seed bar holds (CFG.LOADOUT_MAX), so each stage names its own eight.
  var CORE3 = ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod'];

  /** Fire vents on these tiles, in turns. sprout and foe: damage per second while one erupts. */
  function ventsAt(tiles) { return { tiles: tiles, first: 16, every: 14, warn: 2.5, burn: 2.5, sprout: 90, foe: 240 }; }

  /** An eclipse: outside the light of a sprout, Gloomlings take `resist` less damage and walk faster. */
  function eclipseOf(first, every, time) { return { first: first, every: every, time: time, warn: 4, resist: 0.4, speed: 1.25 }; }
  /** Shadow gates on these tiles; each one lets a Gloomling out every `every` seconds, taking turns through `types`. */
  function gatesAt(tiles, every, types) { return { tiles: tiles, first: 40, every: every, warn: 3, types: types }; }

  /** Falling stars: one every `every` seconds; it hurts the Gloomlings it lands on and can be caught for the Star Tools. */
  function starsOf(first, every) { return { first: first, every: every, warn: 1.8, damage: 250 }; }
  /** Wormholes: pairs of tiles. With `every`, the ends change partners that often. */
  function wormsAt(pairs, every) { return { pairs: pairs, every: every || 0, warn: 3 }; }

  // Difficulty pacing for every campaign and special stage: multiplies the times written in the W(...) entries below.
  // Higher = more time to plant. (Endless has its own timings in ENDLESS.)
  var PACING = {
    first: 1.75,   // wait before wave 1 (20s -> 30s, after trim)
    delay: 1.5,    // longest wait between waves (22s -> 28s, after trim)
    minGap: 2,     // shortest wait when a wave is popped early (10s -> 15s, after trim)
    stagger: 1.5,  // time between Gloomlings inside one wave
    trim: 5        // seconds taken off each of the three waits above, after multiplying
  };

  /** One wave entry (same format as CFG.WAVES): W(delay, minGap, hpTrigger, stagger, enemies, {flag, final, boss, bossMult}).
   *  boss: true on every wave that brings a boss. bossMult {hp, armor} makes that wave's bosses weaker or stronger.
   *  Stages with several bosses: one in the middle wave, normal waves around it, the rest in the last wave.
   *  Rule for every stage: the last boss of the last wave is the strongest one (checked in tests/bosses.test.js). */
  function W(delay, minGap, hpTrigger, stagger, enemies, flags) {
    var first = minGap === 0; // only the opening wave has no minGap
    var w = { delay: delay * (first ? PACING.first : PACING.delay) - PACING.trim,
      minGap: first ? 0 : minGap * PACING.minGap - PACING.trim,
      hpTrigger: hpTrigger, stagger: stagger * PACING.stagger };
    if (flags) for (var k in flags) if (flags[k]) w[k] = flags[k];
    w.enemies = enemies;
    return w;
  }

  BB.PROG = {
    SAVE_KEY: 'bb.save',
    SAVE_VERSION: 1,
    RUN_HISTORY_MAX: 12,
    LOADOUT_PRESET_COUNT: 3,

    // Enemy scaling per stage level n (1-based): hp *= 1 + HP_PER_LEVEL*(n-1), etc.
    SCALING: { HP_PER_LEVEL: 0.12, ARMOR_PER_LEVEL: 0.10, SPEED_PER_LEVEL: 0.03, SPEED_MAX_MULT: 1.2 },

    // Ascension (NG+1..NG+5): optional post-clear difficulty tiers scaling foes and coin rewards.
    ASCENSION: {
      maxTier: 5,
      hpPerTier: 0.15,
      armorPerTier: 0.12,
      speedPerTier: 0.04,
      speedMaxMult: 1.25,
      bossHpPerTier: 0.15,
      coinBonusPerTier: 0.20
    },

    // Campaign: cleared in order. `sprouts` = sprouts available in this stage.
    // `unlocks` = sprout granted when this stage is cleared the first time (it becomes available from the next stage on).
    CAMPAIGN: [
      { id: 'c1', name: 'Green Lawn', level: 1, sprouts: ['dewbloom', 'pipPod'], unlocks: 'stonecap',
        enemies: [G],
        // Beginner-friendly (playtest report): 100 starting dew, and the final swarm comes ~10s later and a bit more spread out.
        modifierIds: ['first-steps'],
        waves: [
          W(20, 0, 0, 0, [G]),
          W(24, 12, 0.4, 3.0, [G, G]),
          W(34, 22, 0.3, 2.2, [G, G, G, G], { flag: true, final: true })
        ] },
      { id: 'c2', name: 'Garden Gate', level: 2, sprouts: ['dewbloom', 'pipPod', 'stonecap'], unlocks: 'frostThistle',
        enemies: [G, CAP],
        waves: [
          W(20, 0, 0, 0, [G]),
          W(22, 10, 0.4, 2.5, [G, CAP]),
          W(22, 10, 0.4, 2.0, [G, G, CAP]),
          W(24, 12, 0.3, 1.2, [G, CAP, G, CAP, G], { flag: true, final: true })
        ] },
      { id: 'c3', name: 'Mossy Rows', level: 3, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle'], unlocks: 'emberGourd',
        enemies: [G, CAP, BAN],
        waves: [
          W(20, 0, 0, 2.0, [G, G]),
          W(22, 10, 0.4, 2.0, [CAP, G]),
          W(22, 10, 0.4, 1.8, [G, CAP, G]),
          W(22, 10, 0.4, 1.6, [CAP, CAP, G]),
          W(26, 12, 0.3, 0.9, [BAN, G, CAP, G, CAP, G], { flag: true, final: true })
        ] },
      { id: 'c4', name: 'Puddle Path', level: 4, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd'], unlocks: 'twinPod',
        enemies: [G, CAP, BAN, HOP],
        waves: [
          W(20, 0, 0, 2.0, [G, HOP]),
          W(22, 10, 0.4, 1.8, [CAP, G, G]),
          W(22, 10, 0.4, 1.6, [HOP, CAP, G]),
          W(22, 10, 0.4, 1.5, [G, CAP, HOP, G]),
          W(26, 12, 0.3, 0.8, [BAN, CAP, HOP, G, CAP, G, HOP], { flag: true, final: true })
        ] },
      { id: 'c5', name: 'Thorny Hedge', level: 5, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd', 'twinPod'], unlocks: null,
        enemies: [G, CAP, BAN, HOP, POT],
        waves: [
          W(20, 0, 0, 2.0, [G, CAP]),
          W(22, 10, 0.4, 2.0, [POT, G]),
          W(22, 10, 0.4, 1.6, [HOP, CAP, G]),
          W(22, 10, 0.4, 1.4, [POT, CAP, G, HOP]),
          W(26, 12, 0.3, 0.8, [BAN, POT, CAP, HOP, G, CAP, G, POT], { flag: true, final: true })
        ] },
      { id: 'c6', name: 'Mire Throne', level: 6, final: true, boss: MON,
        sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd', 'twinPod'], unlocks: 'lumenBulb',
        enemies: [G, CAP, BAN, HOP, POT, ELITE, MON],
        waves: [
          W(20, 0, 0, 1.8, [CAP, G, HOP]),
          W(22, 10, 0.4, 1.6, [POT, G, CAP]),
          W(24, 12, 0.35, 0.9, [BAN, G, CAP, HOP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(22, 10, 0.4, 1.4, [CAP, POT, HOP, G, CAP]),
          W(30, 14, 0.3, 1.2, [MON, BAN, G, CAP, POT, HOP, G], { flag: true, final: true, boss: true })
        ] },

      // ---- Area 2: Misty Marsh. Fog hides the right side of the lawn (rules.fog.fromCol); Lumen Bulbs light it up.
      { id: 'c7', area: 2, name: 'Foggy Ferns', level: 7, sprouts: AREA1.concat(['lumenBulb']), unlocks: 'brambleMat',
        modifierIds: ['mist-light'],
        enemies: [G, CAP, HOP, SHD],
        waves: [
          W(20, 0, 0, 1.8, [G, G]),
          W(22, 10, 0.4, 1.8, [SHD, G]),
          W(22, 10, 0.4, 1.6, [CAP, SHD, HOP]),
          W(22, 10, 0.4, 1.5, [G, SHD, CAP, G]),
          W(26, 12, 0.3, 0.9, [G, SHD, CAP, HOP, SHD, G], { flag: true, final: true })
        ] },
      { id: 'c8', area: 2, name: 'Reed Maze', level: 8, sprouts: AREA1.concat(['lumenBulb', 'brambleMat']), unlocks: null,
        modifierIds: ['mist'],
        enemies: [G, CAP, BAN, SHD, SPL, DROP],
        waves: [
          W(20, 0, 0, 1.8, [G, SPL]),
          W(22, 10, 0.4, 1.8, [SHD, G, CAP]),
          W(22, 10, 0.4, 1.6, [SPL, SHD, G]),
          W(22, 10, 0.4, 1.5, [CAP, SPL, SHD, G]),
          W(26, 12, 0.3, 0.9, [BAN, SPL, SHD, G, CAP, SPL, G], { flag: true, final: true })
        ] },
      { id: 'c9', area: 2, name: 'Sunken Steps', level: 9, sprouts: AREA1.concat(['lumenBulb', 'brambleMat']), unlocks: null,
        modifierIds: ['mist', 'sunken-stones'],
        enemies: [G, CAP, BAN, HOP, POT, SHD, SPL, DROP],
        waves: [
          W(20, 0, 0, 1.8, [SHD, G]),
          W(22, 10, 0.4, 1.6, [HOP, SPL, G]),
          W(22, 10, 0.4, 1.5, [POT, SHD, CAP]),
          W(22, 10, 0.4, 1.4, [SPL, HOP, SHD, G]),
          W(22, 10, 0.4, 1.3, [CAP, POT, SPL, G]),
          W(26, 12, 0.3, 0.8, [BAN, SHD, SPL, POT, HOP, CAP, G], { flag: true, final: true })
        ] },
      { id: 'c10', area: 2, name: 'Lily Narrows', level: 10, boss: ELITE, sprouts: AREA1.concat(['lumenBulb', 'brambleMat']), unlocks: null,
        modifierIds: ['mist-thick', 'narrows'],
        enemies: [G, CAP, BAN, HOP, POT, SHD, SPL, DROP, ELITE],
        waves: [
          W(20, 0, 0, 1.6, [G, SHD, G]),
          W(22, 10, 0.4, 1.5, [SPL, CAP, HOP]),
          W(24, 12, 0.35, 0.9, [BAN, SHD, SPL, G, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(22, 10, 0.4, 1.3, [POT, SPL, SHD, HOP]),
          W(22, 10, 0.4, 1.2, [SHD, SHD, CAP, SPL, G]),
          W(26, 12, 0.3, 0.8, [BAN, SPL, SHD, HOP, CAP, G, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.4, armor: 1.4 } })
        ] },
      { id: 'c11', area: 2, name: "Wisp Hollow", level: 11, sprouts: AREA1.concat(['lumenBulb', 'brambleMat']), unlocks: null,
        modifierIds: ['mist-thick', 'wisp-dusk'],
        enemies: [G, CAP, BAN, HOP, POT, SHD, SPL, DROP],
        waves: [
          W(20, 0, 0, 1.6, [SPL, G, SHD]),
          W(22, 10, 0.4, 1.4, [POT, HOP, SPL]),
          W(24, 12, 0.35, 0.9, [BAN, SHD, SPL, CAP, HOP, G], { flag: true }),
          W(22, 10, 0.4, 1.2, [POT, SHD, SPL, HOP, G]),
          W(22, 10, 0.4, 1.1, [SPL, SPL, SHD, CAP, POT]),
          W(26, 12, 0.3, 0.8, [BAN, POT, SHD, SPL, HOP, CAP, SPL, SHD, G], { flag: true, final: true })
        ] },
      { id: 'c12', area: 2, name: 'Heart of the Mire', level: 12, final: true, boss: MON,
        sprouts: AREA1.concat(['lumenBulb', 'brambleMat']), unlocks: 'prismLily',
        modifierIds: ['mist'],
        enemies: [G, CAP, BAN, HOP, POT, SHD, SPL, DROP, ELITE, MON],
        waves: [
          W(20, 0, 0, 1.6, [SHD, SPL, G]),
          W(22, 10, 0.4, 1.4, [POT, HOP, SPL, CAP]),
          W(24, 12, 0.35, 0.9, [BAN, SHD, SPL, HOP, G, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.2, [POT, SHD, SPL, CAP, G]),
          W(30, 14, 0.3, 1.1, [ELITE, BAN, SHD, SPL, HOP, MON], { flag: true, final: true, boss: true })
        ] },

      // ---- Area 3: Crystal Canopy. Light wells speed up the sprout planted on them (rules.wells). One new Gloomling per stage.
      { id: 'c13', area: 3, name: 'Crystal Roots', level: 13, sprouts: CORE3.concat(['pipPod', 'brambleMat', 'prismLily']), unlocks: 'healingMoss',
        modifierIds: ['canopy', 'wells-roots'],
        enemies: [G, CAP, BAN, HOP, SHD, CRY],
        waves: [
          W(20, 0, 0, 1.8, [G, CRY]),
          W(22, 10, 0.4, 1.6, [CAP, G, CRY]),
          W(22, 10, 0.4, 1.5, [CRY, HOP, CRY, G]),
          W(24, 12, 0.35, 1.3, [SHD, CRY, CAP, G, CRY]),
          W(26, 12, 0.3, 1.0, [BAN, CRY, CAP, HOP, CRY, G, CRY], { flag: true, final: true })
        ] },
      { id: 'c14', area: 3, name: 'Shattered Path', level: 14, sprouts: CORE3.concat(['brambleMat', 'prismLily', 'healingMoss']), unlocks: 'solarVine',
        modifierIds: ['canopy', 'wells-path', 'shattered'],
        enemies: [G, CAP, BAN, SPL, DROP, CRY, BUR],
        waves: [
          W(20, 0, 0, 1.8, [G, BUR]),
          W(22, 10, 0.4, 1.6, [CRY, G, BUR]),
          W(22, 10, 0.4, 1.5, [BUR, CAP, SPL, G]),
          W(24, 12, 0.35, 1.3, [CRY, BUR, SPL, BUR, G]),
          W(26, 12, 0.3, 1.0, [BAN, BUR, CRY, SPL, BUR, CAP, CRY], { flag: true, final: true })
        ] },
      { id: 'c15', area: 3, name: 'Blooming Ruins', level: 15, sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'brambleMat', 'prismLily', 'healingMoss', 'solarVine'],
        unlocks: 'mirrorFern',
        modifierIds: ['canopy', 'wells-ruins', 'ruins'],
        enemies: [G, CAP, BAN, HOP, CRY, BUR, MIR],
        waves: [
          W(20, 0, 0, 1.8, [G, MIR]),
          W(22, 10, 0.4, 1.6, [CRY, MIR, G]),
          W(22, 10, 0.4, 1.5, [MIR, HOP, BUR, CAP, G]),
          W(24, 12, 0.35, 1.3, [CRY, MIR, BUR, CAP, MIR, CRY]),
          W(26, 12, 0.3, 1.0, [BAN, MIR, CRY, HOP, MIR, BUR, CRY, CAP, MIR], { flag: true, final: true })
        ] },
      { id: 'c16', area: 3, name: 'Crystal Storm', level: 16, boss: ELITE,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'prismLily', 'healingMoss', 'mirrorFern'], unlocks: 'crystalThorn',
        modifierIds: ['canopy', 'wells-storm', 'shardfall'],
        enemies: [G, CAP, BAN, SHD, CRY, MIR, LEE, ELITE],
        waves: [
          W(20, 0, 0, 1.8, [G, LEE]),
          W(22, 10, 0.4, 1.6, [LEE, CRY, G, CAP]),
          W(22, 10, 0.4, 1.5, [LEE, MIR, CAP, CRY, LEE]),
          W(24, 12, 0.35, 1.3, [LEE, SHD, CRY, LEE, MIR, CAP]),
          W(26, 12, 0.3, 1.1, [BAN, LEE, CRY, MIR, LEE, SHD, CRY, LEE, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.6, armor: 1.6 } })
        ] },
      { id: 'c17', area: 3, name: 'Forgotten Sanctuary', level: 17,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'twinPod', 'prismLily', 'healingMoss', 'mirrorFern', 'crystalThorn'], unlocks: null,
        modifierIds: ['canopy', 'wells-sanctuary', 'sanctuary-dusk'],
        enemies: [G, CAP, BAN, POT, CRY, BUR, MIR, LEE],
        waves: [
          W(20, 0, 0, 1.8, [CRY, G]),
          W(22, 10, 0.4, 1.6, [BUR, LEE, G, CRY]),
          W(22, 10, 0.4, 1.5, [MIR, CRY, BUR, LEE, G]),
          W(24, 12, 0.35, 1.4, [LEE, POT, CRY, BUR, MIR, CAP]),
          W(24, 12, 0.35, 1.2, [MIR, LEE, CRY, BUR, POT, LEE, CAP]),
          W(28, 14, 0.3, 1.0, [BAN, CRY, LEE, BUR, MIR, POT, CRY, LEE, BUR, MIR, POT], { flag: true, final: true })
        ] },
      { id: 'c18', area: 3, name: 'Heart of Eternity', level: 18, final: true, boss: CMON,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'twinPod', 'prismLily', 'healingMoss', 'mirrorFern', 'crystalThorn'], unlocks: 'kettlePoppy',
        modifierIds: ['canopy', 'wells-heart'],
        enemies: [G, CAP, BAN, CRY, BUR, MIR, LEE, ELITE, CMON],
        waves: [
          W(20, 0, 0, 1.8, [CRY, G]),
          W(22, 10, 0.4, 1.6, [BUR, CRY, LEE, G]),
          W(24, 12, 0.35, 1.3, [BAN, MIR, CRY, LEE, BUR, CRY, ELITE], { flag: true, boss: true }),
          W(24, 12, 0.35, 1.4, [LEE, BUR, MIR, CRY, LEE, CAP]),
          W(30, 14, 0.3, 1.4, [BAN, CRY, LEE, MIR, BUR, CRY, LEE, CMON], { flag: true, final: true, boss: true })
        ] },

      // ---- Area 4: Ember Hollow. Fire vents erupt in turns and burn both sides (rules.vents); from stage 21 ash settles on sprouts (rules.ash).
      { id: 'c19', area: 4, name: 'Cinder Gate', level: 19, unlocks: 'basaltBud',
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'prismLily', 'crystalThorn', 'kettlePoppy'],
        modifierIds: ['ember', 'vents-gate'],
        enemies: [G, CAP, BAN, HOP, CRY, CIN],
        waves: [
          W(20, 0, 0, 1.8, [G, CIN]),
          W(22, 10, 0.4, 1.6, [CIN, CAP, G]),
          W(22, 10, 0.4, 1.5, [CIN, HOP, CAP, CIN]),
          W(24, 12, 0.35, 1.3, [CRY, CIN, CAP, HOP, CIN]),
          W(26, 12, 0.3, 1.0, [BAN, CIN, CRY, CAP, CIN, HOP, CIN], { flag: true, final: true })
        ] },
      { id: 'c20', area: 4, name: 'Basalt Steps', level: 20, unlocks: 'gustDandelion',
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'twinPod', 'crystalThorn', 'healingMoss', 'kettlePoppy', 'basaltBud'],
        modifierIds: ['ember', 'vents-steps', 'basalt-steps'],
        enemies: [G, CAP, BAN, SHD, CIN, MAG],
        waves: [
          W(20, 0, 0, 1.8, [G, MAG]),
          W(22, 10, 0.4, 1.6, [MAG, CIN, G]),
          W(22, 10, 0.4, 1.5, [CAP, MAG, CIN, G]),
          W(24, 12, 0.35, 1.3, [MAG, SHD, CIN, CAP, MAG]),
          W(26, 12, 0.3, 1.0, [BAN, MAG, CIN, SHD, CIN, MAG, CAP], { flag: true, final: true })
        ] },
      { id: 'c21', area: 4, name: 'Falling Ash', level: 21, unlocks: 'phoenixBloom',
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'twinPod', 'prismLily', 'kettlePoppy', 'basaltBud', 'gustDandelion'],
        modifierIds: ['ember', 'vents-ash', 'ashfall'],
        enemies: [G, CAP, BAN, LEE, CIN, MAG, KIN],
        waves: [
          W(20, 0, 0, 1.8, [G, KIN]),
          W(22, 10, 0.4, 1.6, [KIN, CIN, CAP]),
          W(22, 10, 0.4, 1.5, [CIN, KIN, MAG, G]),
          W(24, 12, 0.35, 1.3, [KIN, CIN, LEE, MAG, CIN]),
          W(26, 12, 0.3, 1.0, [BAN, KIN, CIN, MAG, LEE, KIN, CIN, CAP], { flag: true, final: true })
        ] },
      { id: 'c22', area: 4, name: 'Bellows Forge', level: 22, unlocks: null, boss: ELITE,
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'prismLily', 'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom'],
        modifierIds: ['ember', 'vents-forge'],
        enemies: [G, CAP, BAN, SHD, CIN, MAG, KIN, BEL, ELITE],
        waves: [
          W(20, 0, 0, 1.8, [G, BEL]),
          W(22, 10, 0.4, 1.6, [BEL, CIN, G]),
          W(22, 10, 0.4, 1.5, [CAP, BEL, MAG, CIN]),
          W(24, 12, 0.35, 1.3, [BEL, KIN, SHD, CIN, BEL]),
          W(26, 12, 0.3, 1.1, [BAN, BEL, CIN, MAG, KIN, BEL, CAP, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.45, armor: 1.45 } })
        ] },
      { id: 'c23', area: 4, name: 'Caldera Rim', level: 23, unlocks: null,
        sprouts: ['dewbloom', 'emberGourd', 'frostThistle', 'mirrorFern', 'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom'],
        modifierIds: ['ember', 'vents-rim', 'rim', 'ashfall'],
        enemies: [G, CAP, BAN, HOP, CIN, MAG, KIN, BEL],
        waves: [
          W(20, 0, 0, 1.8, [CIN, G]),
          W(22, 10, 0.4, 1.6, [KIN, CIN, MAG]),
          W(22, 10, 0.4, 1.5, [BEL, CIN, HOP, KIN]),
          W(24, 12, 0.35, 1.4, [MAG, KIN, CIN, BEL, CAP]),
          W(26, 13, 0.35, 1.3, [BEL, MAG, HOP, CIN, KIN]),
          W(30, 14, 0.3, 1.2, [BAN, CIN, MAG, KIN, BEL, HOP, CIN, MAG], { flag: true, final: true })
        ] },
      { id: 'c24', area: 4, name: 'Throne of Embers', level: 24, final: true, boss: KILN, unlocks: 'sunLance',
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'kettlePoppy', 'basaltBud', 'phoenixBloom'],
        modifierIds: ['ember', 'vents-throne'],
        enemies: [G, CAP, BAN, CIN, MAG, KIN, BEL, ELITE, KILN],
        waves: [
          W(20, 0, 0, 1.8, [CIN, G]),
          W(22, 10, 0.4, 1.6, [MAG, CIN, G]),
          W(24, 12, 0.35, 1.3, [BAN, CIN, KIN, MAG, CIN, ELITE], { flag: true, boss: true }),
          W(24, 12, 0.35, 1.4, [BEL, KIN, CIN, MAG, CAP]),
          W(32, 14, 0.3, 1.6, [BAN, CIN, MAG, KIN, CIN, KILN], { flag: true, final: true, boss: true })
        ] },

      // ---- Area 5: Gloom Citadel, the last and hardest world. Eclipses (rules.eclipse), shadow gates (rules.gates), and the dangers of the worlds
      // before it. Tuned for a garden with second and third tier upgrades.
      // picker: the player may swap the listed eight (the default) for any unlocked sprouts (save.stageSprouts).
      { id: 'c25', area: 5, name: 'Gatehouse', level: 25, unlocks: null,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'crystalThorn', 'kettlePoppy', 'sunLance'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'gates-house'],
        enemies: [G, CAP, BAN, POT, HOP, KNI],
        waves: [
          W(20, 0, 0, 1.8, [G, CAP]),
          W(22, 10, 0.4, 1.6, [KNI, G, CAP]),
          W(22, 10, 0.4, 1.5, [KNI, HOP, CAP, G]),
          W(24, 12, 0.35, 1.3, [KNI, POT, HOP, KNI, CAP]),
          W(28, 13, 0.3, 1.1, [BAN, KNI, POT, HOP, KNI, CAP, KNI, G], { flag: true, final: true })
        ] },
      { id: 'c26', area: 5, name: 'Blackout Court', level: 26, unlocks: 'rustNettle',
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'twinPod', 'lumenBulb', 'prismLily', 'kettlePoppy', 'sunLance'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'eclipse'],
        enemies: [G, CAP, BAN, SHD, KNI, HEX],
        waves: [
          W(20, 0, 0, 1.8, [G, HEX]),
          W(22, 10, 0.4, 1.6, [HEX, CAP, G]),
          W(22, 10, 0.45, 1.4, [HEX, KNI, SHD, KNI, CAP]),
          W(24, 11, 0.4, 1.1, [HEX, SHD, KNI, SHD, KNI, HEX, KNI]),
          W(26, 12, 0.4, 0.8, [BAN, KNI, HEX, KNI, SHD, KNI, HEX, KNI, SHD, KNI, HEX, KNI, KNI], { flag: true, final: true })
        ] },
      { id: 'c27', area: 5, name: 'Hall of Knights', level: 27, unlocks: null, boss: ELITE,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'healingMoss', 'kettlePoppy', 'sunLance', 'rustNettle'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'gates-hall', 'wells-hall'],
        enemies: [G, CAP, BAN, POT, MIR, LEE, KNI, HEX, ELITE],
        waves: [
          W(20, 0, 0, 1.8, [KNI, G]),
          W(22, 10, 0.4, 1.6, [KNI, MIR, G, CAP]),
          W(22, 10, 0.4, 1.5, [KNI, POT, HEX, KNI]),
          W(24, 12, 0.35, 1.3, [KNI, MIR, LEE, KNI, POT]),
          W(30, 14, 0.3, 1.2, [BAN, KNI, KNI, POT, HEX, KNI, MIR, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.8, armor: 1.8 } })
        ] },
      { id: 'c28', area: 5, name: 'Broken Observatory', level: 28, unlocks: null,
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'lumenBulb', 'healingMoss', 'kettlePoppy', 'sunLance', 'rustNettle'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'eclipse-long', 'shardfall', 'observatory', 'citadel-ease-late'],
        enemies: [G, CAP, BAN, HOP, CRY, KNI, HEX, PHA],
        waves: [
          W(20, 0, 0, 1.8, [PHA, G]),
          W(22, 10, 0.4, 1.6, [PHA, CAP, HEX]),
          W(22, 10, 0.4, 1.5, [PHA, KNI, PHA, CAP]),
          W(24, 12, 0.35, 1.3, [PHA, HEX, KNI, CRY, KNI, PHA]),
          W(28, 14, 0.3, 1.1, [BAN, PHA, KNI, HEX, PHA, KNI, CRY, HOP, PHA, KNI], { flag: true, final: true })
        ] },
      { id: 'c29', area: 5, name: 'Ember Crypt', level: 29, unlocks: null, boss: CMON,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'kettlePoppy', 'basaltBud', 'sunLance', 'rustNettle'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'gates-crypt', 'vents-crypt', 'ashfall', 'citadel-ease-late'],
        enemies: [G, CAP, BAN, CIN, MAG, KIN, CRY, KNI, PHA, GRA, CMON],
        waves: [
          W(20, 0, 0, 1.8, [GRA, G]),
          W(22, 10, 0.4, 1.6, [GRA, CIN, CAP, G]),
          W(22, 10, 0.4, 1.4, [KIN, GRA, KNI, CIN, KNI]),
          W(24, 12, 0.35, 1.2, [GRA, KIN, MAG, KNI, CIN, PHA, KNI, KNI]),
          W(32, 14, 0.3, 1.1, [BAN, GRA, KNI, CIN, KIN, KNI, PHA, KNI, GRA, MAG, KNI, CMON], { flag: true, final: true, boss: true, bossMult: { hp: 1.8, armor: 1.8 } })
        ] },
      { id: 'c30', area: 5, name: 'The Last Throne', level: 30, final: true, boss: EMP, unlocks: 'satelliteDaisy',
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'kettlePoppy', 'basaltBud', 'sunLance', 'rustNettle'],
        picker: true,
        modifierIds: ['citadel', 'citadel-ease', 'eclipse-throne', 'gates-throne', 'citadel-ease-late', 'citadel-ease-throne'],
        enemies: [G, CAP, BAN, CIN, KNI, HEX, PHA, GRA, KILN, EMP],
        waves: [
          W(24, 0, 0, 1.8, [G, CAP]),
          W(30, 15, 0.35, 1.6, [HEX, KNI, G]),
          W(34, 16, 0.35, 1.5, [BAN, KNI, PHA, CAP, KILN], { flag: true, boss: true, bossMult: { hp: 0.5, armor: 0.5 } }),
          W(36, 16, 0.3, 1.6, [GRA, KNI, HEX, PHA, KNI]),
          W(44, 16, 0.3, 2.0, [BAN, KNI, GRA, HEX, PHA, EMP], { flag: true, final: true, boss: true, bossMult: { hp: 0.5, armor: 0.5 } })
        ] },

      // ---- Area 6: Starlight Orbit (js/orbit.js). Falling stars charge the Star Tools (rules.stars), wormholes join lanes (rules.wormholes).
      { id: 'c31', area: 6, name: 'Moon Meadow', level: 31, unlocks: null,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'kettlePoppy', 'sunLance', 'satelliteDaisy'],
        modifierIds: ['orbit', 'stars'],
        enemies: [G, CAP, BAN, HOP, BRU, KNI, HEX, AST],
        waves: [
          W(22, 0, 0, 1, [G, AST, CAP]),
          W(20, 10, 0.8, 0.8, [AST, BRU, KNI, AST]),
          W(20, 10, 0.77, 0.8, [AST, HEX, BRU, KNI, AST, BRU]),
          W(20, 10, 0.68, 0.6, [AST, BRU, HEX, KNI, BRU, AST, HEX, BRU, KNI]),
          W(20, 10, 0.8, 0.3, [BAN, AST, KNI, HEX, AST, HOP, KNI, AST, HEX, KNI, AST, KNI, AST, HEX, BAN, BRU, BRU, KNI, BRU, AST, BRU], { flag: true, final: true })
        ] },
      { id: 'c32', area: 6, name: 'Wormhole Way', level: 32, unlocks: 'novaBud',
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'kettlePoppy', 'sunLance', 'satelliteDaisy'],
        modifierIds: ['orbit', 'stars', 'worms-way'],
        enemies: [G, CAP, BAN, BRU, KNI, HEX, GRA, AST, BLI],
        waves: [
          W(22, 0, 0, 1.2, [G, BLI, CAP]),
          W(20, 10, 0.8, 0.9, [BLI, BRU, AST, BLI]),
          W(20, 10, 0.72, 0.8, [BLI, GRA, BRU, AST, BLI, KNI]),
          W(20, 10, 0.72, 0.7, [BLI, AST, GRA, KNI, HEX, BRU, BLI, AST, BRU, KNI]),
          W(20, 10, 0.8, 0.4, [BAN, BLI, KNI, AST, GRA, BLI, KNI, HEX, BLI, KNI, BLI, AST, KNI, GRA, KNI, BAN, HEX, BRU, BLI, BRU, KNI, BRU], { flag: true, final: true })
        ] },
      { id: 'c33', area: 6, name: 'Crater Field', level: 33, unlocks: null, boss: ELITE,
        sprouts: ['dewbloom', 'stonecap', 'frostThistle', 'prismLily', 'kettlePoppy', 'sunLance', 'satelliteDaisy', 'novaBud'],
        modifierIds: ['orbit', 'stars', 'craters'],
        enemies: [G, CAP, BAN, KNI, AST, BLI, SAU, ELITE],
        waves: [
          W(22, 0, 0, 1.8, [G, SAU]),
          W(22, 10, 0.4, 1.6, [SAU, CAP, AST]),
          W(22, 10, 0.4, 1.5, [SAU, KNI, BLI, G]),
          W(24, 12, 0.35, 1.3, [SAU, AST, KNI, SAU, CAP]),
          W(30, 14, 0.3, 1.2, [BAN, SAU, AST, KNI, BLI, SAU, KNI, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 2.2, armor: 2.2 } })
        ] },
      { id: 'c34', area: 6, name: 'Magpie Station', level: 34, unlocks: null,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'kettlePoppy', 'sunLance', 'rustNettle', 'satelliteDaisy'],
        modifierIds: ['orbit', 'stars-many', 'worms-station'],
        enemies: [G, CAP, BAN, POT, KNI, AST, BLI, SAU, MGP],
        waves: [
          W(20, 0, 0, 1.7, [MGP, G, CAP]),
          W(21, 10, 0.45, 1.4, [MGP, AST, KNI, BLI]),
          W(22, 10, 0.45, 1.3, [MGP, BLI, KNI, SAU, KNI]),
          W(22, 11, 0.4, 1.0, [MGP, KNI, AST, BLI, KNI, SAU, MGP, KNI]),
          W(26, 13, 0.4, 0.9, [BAN, MGP, KNI, SAU, AST, BLI, KNI, SAU, KNI, MGP, AST, KNI, BLI, KNI, SAU, KNI], { flag: true, final: true })
        ] },
      { id: 'c35', area: 6, name: 'Dark Side Dock', level: 35, unlocks: null, boss: MON,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'lumenBulb', 'sunLance', 'rustNettle', 'satelliteDaisy'],
        modifierIds: ['orbit', 'stars', 'worms-dock', 'eclipse-dock'],
        enemies: [G, CAP, BAN, KNI, PHA, AST, BLI, SAU, MGP, MON],
        waves: [
          W(22, 0, 0, 1.8, [PHA, G, CAP]),
          W(22, 10, 0.4, 1.6, [SAU, AST, KNI]),
          W(23, 10, 0.45, 1.3, [BLI, PHA, KNI, SAU, KNI]),
          W(24, 11, 0.4, 1.1, [AST, MGP, KNI, BLI, SAU, PHA, KNI]),
          W(30, 13, 0.35, 1.0, [BAN, KNI, SAU, PHA, AST, BLI, KNI, PHA, KNI, SAU, MON], { flag: true, final: true, boss: true, bossMult: { hp: 1.6, armor: 1.6 } })
        ] },
      { id: 'c36', area: 6, name: 'The Last Star', level: 36, final: true, boss: DEV, unlocks: null,
        sprouts: ['dewbloom', 'stonecap', 'emberGourd', 'frostThistle', 'kettlePoppy', 'sunLance', 'rustNettle', 'satelliteDaisy'],
        modifierIds: ['orbit', 'stars-many', 'worms-edge'],
        enemies: [G, CAP, BAN, KNI, AST, BLI, SAU, MGP, ELITE, DEV],
        waves: [
          W(24, 0, 0, 1.8, [G, AST]),
          W(26, 12, 0.35, 1.6, [BLI, KNI, CAP]),
          W(30, 14, 0.35, 1.5, [BAN, AST, SAU, KNI, KNI, ELITE], { flag: true, boss: true, bossMult: { hp: 2, armor: 2 } }),
          W(28, 13, 0.35, 1.3, [MGP, KNI, BLI, SAU, AST, KNI, BLI]),
          W(36, 14, 0.3, 1.4, [BAN, KNI, SAU, AST, MGP, KNI, BLI, KNI, SAU, KNI, DEV], { flag: true, final: true, boss: true, bossMult: { hp: 1.8, armor: 1.8 } })
        ] }
    ],

    // Campaign areas (menu grouping). Stages without `area` belong to area 1.
    AREAS: [
      { id: 1, name: 'Sunny Garden', desc: 'Six stages from the first lawn to the Mire Throne.' },
      { id: 2, name: 'Misty Marsh', desc: 'Fog hides the far side of the lawn. Light it with Lumen Bulbs.' },
      { id: 3, name: 'Crystal Canopy', desc: 'Light wells speed up the sprout on them. The Gloomlings here tunnel, reflect and feed.' },
      { id: 4, name: 'Ember Hollow', desc: 'Vents erupt in turns and burn whatever stands on them. Chill puts fires out, Basalt Buds keep them away.' },
      { id: 5, name: 'Gloom Citadel', desc: 'The hardest world. Eclipses make Gloomlings tougher outside the light; shadow gates open behind your front line.' },
      { id: 6, name: 'Starlight Orbit', desc: 'Stars fall and charge your Star Tools. Wormholes join the lanes, for Gloomlings and seeds alike.' }
    ],

    // Rule changes a campaign stage may use, by id (stage.modifierIds, merged in order by BB.Stages.rulesOf).
    // Campaign stages carry no rules of their own; scripts/validate-stages.cjs rejects them, and any modifier without campaign: true.
    MODIFIERS: [
      { id: 'first-steps',   campaign: true, rules: { startDew: 100 } },
      { id: 'mist-light',    campaign: true, rules: { fog: { fromCol: 6 } } },
      { id: 'mist',          campaign: true, rules: { fog: { fromCol: 5 } } },
      { id: 'mist-thick',    campaign: true, rules: { fog: { fromCol: 4 } } },
      { id: 'sunken-stones', campaign: true, rules: { blocked: [[0, 4], [2, 5], [4, 4]] } },
      { id: 'narrows',       campaign: true, rules: { lanesOpen: [true, true, true, true, false] } },
      { id: 'wisp-dusk',     campaign: true, rules: { dusk: true, skyDewMin: 4.5, skyDewMax: 5.5, skyDewValue: 15 } },
      // World 3. Every stage there starts richer: its foes are a third tougher than the marsh's.
      { id: 'canopy',        campaign: true, rules: { theme: 'canopy', startDew: 150, skyDewValue: 15 } },
      { id: 'wells-roots',     campaign: true, rules: { wells: [[1, 2], [3, 2], [2, 4]] } },
      { id: 'wells-path',      campaign: true, rules: { wells: [[0, 2], [2, 2], [4, 2]] } },
      { id: 'wells-ruins',     campaign: true, rules: { wells: [[1, 1], [2, 3], [3, 1]] } },
      { id: 'wells-storm',     campaign: true, rules: { wells: [[0, 3], [2, 1], [4, 3]] } },
      { id: 'wells-sanctuary', campaign: true, rules: { wells: [[1, 2], [2, 2], [3, 2]] } },
      { id: 'wells-heart',     campaign: true, rules: { wells: [[0, 1], [2, 2], [4, 1], [2, 4]] } },
      { id: 'shattered',     campaign: true, rules: { blocked: [[1, 4], [3, 4], [2, 6]] } },
      { id: 'ruins',         campaign: true, rules: { blocked: [[0, 3], [4, 3]] } },
      { id: 'shardfall',     campaign: true, rules: { noWeather: true, shardfall: { first: 24, every: 11, warn: 2, count: 2, damage: 220, foeDamage: 500 } } },
      { id: 'sanctuary-dusk', campaign: true, rules: { dusk: true } },
      // World 4. Vents share their numbers; only the tiles change from stage to stage.
      { id: 'ember',         campaign: true, rules: { theme: 'ember', startDew: 200, skyDewValue: 15, noWeather: true } },
      { id: 'vents-gate',      campaign: true, rules: { vents: ventsAt([[1, 5], [3, 5]]) } },
      { id: 'vents-steps',     campaign: true, rules: { vents: ventsAt([[0, 5], [2, 4], [4, 5]]) } },
      { id: 'vents-ash',       campaign: true, rules: { vents: ventsAt([[1, 6], [2, 3], [3, 6]]) } },
      { id: 'vents-forge',     campaign: true, rules: { vents: ventsAt([[0, 4], [1, 6], [3, 6], [4, 4]]) } },
      { id: 'vents-rim',       campaign: true, rules: { vents: ventsAt([[0, 5], [1, 3], [2, 6], [3, 3], [4, 5]]) } },
      { id: 'vents-throne',    campaign: true, rules: { vents: ventsAt([[0, 6], [1, 4], [3, 4], [4, 6]]) } },
      { id: 'basalt-steps',  campaign: true, rules: { blocked: [[1, 4], [3, 4]] } },
      { id: 'rim',           campaign: true, rules: { blocked: [[2, 4]] } },
      { id: 'ashfall',       campaign: true, rules: { ash: { first: 30, every: 14, count: 2, time: 12 } } },
      // World 5
      { id: 'citadel',       campaign: true, rules: { theme: 'citadel', startDew: 275, skyDewValue: 25, noWeather: true, dusk: true } },
      // Eases stages 25-30: every foe that is not a boss has 0.8x hp and 0.8x armor (-20% effective hp). Bosses are exempt
      // (hp, crown and bossMult unchanged), as are speed and the waves themselves.
      { id: 'citadel-ease',  campaign: true, rules: { foeMods: { hp: 0.8, armor: 0.8 } } },
      // Stages 28-30 only, listed after 'citadel-ease' so it replaces the 0.8 (the two do not multiply). Bosses are still exempt.
      { id: 'citadel-ease-late', campaign: true, rules: { foeMods: { hp: 0.45, armor: 0.45 } } },
      { id: 'eclipse',       campaign: true, rules: { eclipse: eclipseOf(45, 30, 18) } },
      { id: 'eclipse-long',  campaign: true, rules: { eclipse: eclipseOf(40, 24, 24) } },
      { id: 'eclipse-throne', campaign: true, rules: { startDew: 425, eclipse: eclipseOf(70, 42, 13) } },
      { id: 'gates-house',     campaign: true, rules: { gates: gatesAt([[1, 5], [3, 5]], 30, [G, CAP]) } },
      { id: 'gates-hall',      campaign: true, rules: { gates: gatesAt([[0, 5], [2, 6], [4, 5]], 38, [CAP, KNI, G]) } },
      { id: 'gates-crypt',     campaign: true, rules: { gates: gatesAt([[1, 5], [2, 6], [3, 5]], 31, [CIN, KNI, CAP]) } },
      { id: 'gates-throne',    campaign: true, rules: { gates: gatesAt([[1, 6], [3, 6]], 52, [G, CAP, KNI]) } },
      // Stage 30, after 'gates-throne': one shadow gate instead of two (same timing and Gloomlings).
      { id: 'citadel-ease-throne', campaign: true, rules: { gates: gatesAt([[1, 6]], 52, [G, CAP, KNI]) } },
      { id: 'wells-hall',      campaign: true, rules: { wells: [[1, 1], [2, 3], [3, 1]] } },
      { id: 'vents-crypt',     campaign: true, rules: { vents: ventsAt([[0, 5], [2, 4], [4, 5]]) } },
      { id: 'observatory',   campaign: true, rules: { blocked: [[1, 4], [3, 4]] } },
      // World 6
      { id: 'orbit',         campaign: true, rules: { theme: 'orbit', startDew: 325, skyDewValue: 25, noWeather: true, dusk: true } },
      { id: 'stars',         campaign: true, rules: { stars: starsOf(14, 12) } },
      { id: 'stars-many',    campaign: true, rules: { stars: starsOf(10, 8) } },
      { id: 'craters',       campaign: true, rules: { blocked: [[0, 4], [2, 5], [4, 4]] } },
      { id: 'worms-way',     campaign: true, rules: { wormholes: wormsAt([[[0, 5], [3, 5]]]) } },
      { id: 'worms-station', campaign: true, rules: { wormholes: wormsAt([[[0, 6], [2, 5]], [[4, 6], [1, 5]]]) } },
      { id: 'worms-dock',    campaign: true, rules: { wormholes: wormsAt([[[1, 6], [3, 5]]]) } },
      { id: 'worms-edge',    campaign: true, rules: { startDew: 450, wormholes: wormsAt([[[0, 5], [4, 6]], [[1, 6], [3, 5]]], 45) } },
      { id: 'eclipse-dock',  campaign: true, rules: { startDew: 400, eclipse: eclipseOf(60, 40, 14) } }
    ],

    // Winter Festival. active: false removes its visuals, outfits, stages, Gloomlings and gift coins.
    // Its stages stay out of SPECIALS: they are listed only on the event card and count towards no task or star total.
    // Never rename a stage id: saves keep clears and stars under it, also while the event is off.
    WINTER_EVENT: {
      active: true,
      name: 'Winter Festival',
      dates: 'Live now \u00b7 winter season',
      news: ['2 snowy stages', 'Tree and Gift Gloomlings', 'Winter outfits for 3 sprouts'],
      wear: { dewbloom: 'hat', frostThistle: 'hat', stonecap: 'scarf' }, // cosmetic only
      giftCoinCap: 60,                                                   // most gift coins one match can pay
      STAGES: [
        { id: 's-snowbound', event: 'winter', type: 'winter', name: 'Snowbound Lawn', badge: 'Winter', requires: 'c1', level: 2, boss: ELITE,
          desc: 'Gloomlings haul Christmas trees across the snow. They are slow but sturdy. Some carry presents worth coins.',
          rules: { startDew: 150, noWeather: true },
          waves: [
            W(22, 0, 0, 2.0, [G, G]),
            W(24, 12, 0.4, 2.0, [TREE, G]),
            W(24, 12, 0.4, 1.8, [G, GIFT, CAP]),
            W(24, 12, 0.4, 1.6, [TREE, CAP, G, GIFT]),
            W(28, 14, 0.3, 1.4, [BAN, TREE, GIFT, G, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 0.6, armor: 0.6 } })
          ] },
        { id: 's-giftrun', event: 'winter', type: 'winter', name: 'Frosted Gift Run', badge: 'Gifts', requires: 'c3', level: 4, boss: ELITE,
          desc: 'A parade of presents. Every Gift Gloomling you pop drops 5 bonus coins.',
          rules: { startDew: 200, noWeather: true },
          waves: [
            W(22, 0, 0, 2.0, [G, GIFT]),
            W(22, 10, 0.4, 1.8, [GIFT, CAP]),
            W(22, 10, 0.4, 1.6, [TREE, GIFT, G]),
            W(24, 12, 0.35, 1.4, [GIFT, HOP, TREE, GIFT]),
            W(28, 14, 0.3, 1.2, [BAN, GIFT, TREE, CAP, GIFT, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 0.6, armor: 0.6 } })
          ] }
      ]
    },

    // Stage categories: one page each in the Stages tab. Campaign stages are 'normal', Endless and the Daily 'sandbox';
    // special stages get theirs from their type below. Only 'normal' counts for campaign progress.
    STAGE_CATEGORIES: [
      { id: 'normal',  name: 'Campaign',       desc: 'Numbered stages, cleared in order.' },
      { id: 'special', name: 'Special',        desc: '5 waves, up to 3 bosses with the strongest last, and a twist for every type.' },
      { id: 'boss',    name: 'Boss Gauntlets', desc: 'Three bosses each. Bring your best upgrades.' },
      { id: 'challenge', name: 'Challenges',   desc: 'Five worlds with their own rules, foes and music. Each one grows an evolved sprout form.' },
      { id: 'expedition', name: 'Expeditions', desc: 'Five gardens with a goal of their own. Waves keep coming until you reach it.' },
      { id: 'sandbox', name: 'Sandbox',        desc: 'A new daily twist, and waves that never stop. Does not change campaign progress.' }
    ],

    // Special stage types, in menu order. Every special stage has one of these as `type`.
    STAGE_TYPES: [
      { id: 'night',    name: 'Night Watch',   desc: 'Little dew falls after dark.' },
      { id: 'water',    name: 'Water Gardens', desc: 'Only water-walking Gloomlings cross the pool.' },
      { id: 'roof',     name: 'Rooftops',      desc: 'Plant in Planter Pots, around the chimneys.' },
      { id: 'siege',    name: 'Sieges',        desc: 'Tight lanes and heavy swarms.' },
      { id: 'conveyor', name: 'Conveyor Belt', desc: 'No dew: the belt brings free sprouts. Plant what you get.' },
      { id: 'stand',    name: 'Last Stand',    desc: 'One big pile of dew and no income. Build first, then hold.' },
      { id: 'modern',   name: 'Modern City',   desc: 'Paved lanes with moving walkways: some fast, some slow.' },
      { id: 'clop',     name: 'Clip-Clop',     desc: 'Hobby-horse stampedes. Listen for the hooves.' },
      { id: 'silly',    name: 'Silly Season',  desc: 'Nothing is the size it should be.' },
      { id: 'volcano',  name: 'Volcano Rim',   desc: 'Vents erupt under both sides, and ash settles on your sprouts.' },
      { id: 'mini',     name: 'Mini-games',    desc: 'Short stages with one small twist.' },
      { id: 'space',    name: 'Deep Space',    desc: 'No air, no weather, plenty of stars. These stages lend you every Star Tool.' },
      { id: 'nightmare', name: 'Nightmares',   desc: 'The hardest stages in the garden. Bring Tier 3 upgrades. They pay double.' },
      { id: 'gauntlet', name: 'Gauntlets', category: 'boss', desc: 'Heavy swarms with bosses in between, the strongest last.' },
      // Challenge types: the id is also the stage's theme (background, music; see js/render-challenge.js and js/audio.js)
      { id: 'swamp',  name: 'Toxic Swamp',        category: 'challenge', desc: 'Sludge spreads from tile to tile.' },
      { id: 'frost',  name: 'Frozen Garden',      category: 'challenge', desc: 'Keep your sprouts warm.' },
      { id: 'moon',   name: 'Moonlight Survival', category: 'challenge', desc: 'Hold out in the dark until dawn.' },
      { id: 'sky',    name: 'Sky Garden',         category: 'challenge', desc: 'Bridges, gaps and a floating platform.' },
      { id: 'rush',   name: 'Boss Rush',          category: 'challenge', desc: 'One boss after another. Everything you have carries over.' },
      // Expedition types: the id is the theme, and the kind of goal in js/expeditions.js
      { id: 'harvest',  name: 'Harvest Defense', category: 'expedition', desc: 'Pick ripe crops before they are eaten.' },
      { id: 'crystal',  name: 'Crystal Garden',  category: 'expedition', desc: 'Wake the crystals with your seeds.' },
      { id: 'guardian', name: 'Guardian Bloom',  category: 'expedition', desc: 'Protect one giant flower.' },
      { id: 'rift',     name: 'Rift Dimension',  category: 'expedition', desc: 'Close the holes the Gloomlings come from.' },
      { id: 'time',     name: 'Time Garden',     category: 'expedition', desc: 'Play the same minute again, with your echoes.' }
    ],

    // Special stages: unlocked when `requires` (a campaign stage id) is cleared. They use every sprout the
    // player has unlocked so far. 5 waves; the strongest boss is always in wave 5, some stages send others first.
    SPECIALS: [
      { id: 's-dusk', type: 'night', name: 'Dusk Watch', badge: 'Low dew', requires: 'c2', level: 3, boss: ELITE,
        desc: 'Night falls: sky dew drips only every 7-9s. Dewblooms are your lifeline.',
        rules: { skyDewMin: 7, skyDewMax: 9, skyDewFirst: 6, skyDewValue: 25, dusk: true },
        waves: [
          W(22, 0, 0, 2.0, [G, G]),
          W(24, 12, 0.4, 2.0, [CAP, G]),
          W(24, 12, 0.4, 1.6, [G, CAP, G]),
          W(24, 12, 0.4, 1.4, [CAP, BAN, G, G]),
          W(28, 14, 0.3, 1.0, [ELITE, G, CAP, G, CAP], { flag: true, final: true, boss: true })
        ] },
      { id: 's-choke', type: 'siege', name: 'Chokepoint', badge: 'Split lanes', requires: 'c4', level: 5, boss: ELITE,
        desc: 'Brambles close two lanes and block tiles. Walls and bursts win here.',
        rules: { lanesOpen: [false, true, true, true, false], blocked: [[1, 3], [3, 3], [2, 6], [1, 7], [3, 7]] },
        waves: [
          W(20, 0, 0, 1.6, [G, CAP, G]),
          W(22, 10, 0.4, 1.4, [CAP, HOP, G]),
          W(22, 10, 0.4, 1.2, [ELITE, G, CAP], { boss: true, bossMult: { hp: 0.6, armor: 0.6 } }),
          W(22, 10, 0.4, 1.0, [HOP, CAP, POT, G, G]),
          W(28, 14, 0.3, 0.9, [BAN, CAP, POT, G, HOP, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.2, armor: 1.2 } })
        ] },
      { id: 's-gauntlet', type: 'gauntlet', name: 'Banner Gauntlet', badge: 'Boss rush', requires: 'c6', level: 7, boss: MON,
        desc: 'Armored swarms with a boss halfway, then two more at the end. The Mire Monarch comes last, and strongest.',
        rules: {},
        waves: [
          W(18, 0, 0, 1.0, [BAN, CAP, CAP, G, CAP], { flag: true }),
          W(22, 10, 0.4, 1.0, [BAN, POT, CAP, G, POT], { flag: true }),
          W(22, 10, 0.4, 0.9, [BAN, POT, HOP, CAP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(22, 10, 0.4, 0.9, [BAN, POT, POT, CAP, HOP, CAP, G], { flag: true }),
          W(30, 14, 0.3, 1.0, [ELITE, BAN, CAP, HOP, POT, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-conservatory', type: 'gauntlet', name: 'Glass Conservatory', badge: 'Triple Boss', requires: 'c6', level: 8, boss: MON,
        desc: 'Dusk conservatory with center pillars. Survive two Elite Monarchs, then the Mire Monarch.',
        rules: { dusk: true, skyDewMin: 3.5, skyDewMax: 4.5, skyDewMaxActive: 4, skyDewValue: 15, blocked: [[1, 4], [3, 4]] },
        waves: [
          W(18, 0, 0, 1.4, [CAP, G, HOP]),
          W(20, 10, 0.4, 1.2, [POT, CAP, HOP, G]),
          W(22, 10, 0.4, 1.0, [BAN, POT, CAP, HOP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.0, [POT, HOP, CAP, POT, G]),
          W(30, 14, 0.3, 1.1, [ELITE, BAN, POT, HOP, CAP, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-pool', type: 'water', name: 'Split Current', badge: 'Water pool', requires: 'c3', level: 4, boss: ELITE,
        desc: 'A pool cuts through the middle lanes. Only water walkers cross it; the rest take the dry lanes. Float Lily Rafts or plant Reed Lancers.',
        rules: { water: { rows: [1, 2, 3], cols: [3, 4, 5] }, current: 0.85 },
        waves: [
          W(20, 0, 0, 2.0, [G, PAD]),
          W(22, 10, 0.4, 1.8, [CAP, PAD, G]),
          W(22, 10, 0.4, 1.6, [PAD, CAP, SKM, G]),
          W(24, 12, 0.4, 1.4, [CAP, BAN, SKM, PAD, G]),
          W(28, 14, 0.3, 1.0, [BAN, PAD, SKM, SHB, CAP, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-flood', type: 'water', name: 'Flooded Gauntlet', badge: 'Flooded boss', requires: 'c6', level: 7, boss: MON,
        desc: 'A wide river floods every lane, so only water walkers come. Hold the banks and rafts against an Elite Monarch, then the Mire Monarch.',
        rules: { water: { rows: [0, 1, 2, 3, 4], cols: [3, 4, 5] }, current: 1.1 },
        waves: [
          W(18, 0, 0, 1.6, [PAD, PAD, SKM]),
          W(22, 10, 0.4, 1.4, [SHB, PAD, SKM, PAD]),
          W(24, 12, 0.35, 1.0, [PAD, SHB, SKM, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.2, [SHB, SKM, SHB, SHB, PUF]),
          W(30, 14, 0.3, 1.1, [PAD, SHB, SKM, SHB, PAD, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-monsoon', type: 'water', name: 'Low-Dew Monsoon', badge: 'Monsoon', requires: 'c6', level: 8, boss: MON,
        desc: 'Dusk storm over a flooded garden: scarce sky dew and wild weather. Dewblooms on rafts are vital.',
        rules: { dusk: true, skyDewMin: 6, skyDewMax: 8, skyDewFirst: 5, skyDewValue: 25, wildWeather: true, water: { rows: [1, 2, 3], cols: [2, 3, 4, 5] }, current: 1.15 },
        waves: [
          W(20, 0, 0, 1.6, [CAP, PAD, SKM]),
          W(22, 10, 0.4, 1.4, [POT, SHB, PAD, PUF]),
          W(24, 12, 0.35, 1.0, [BAN, POT, SHB, SKM, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.1, [POT, SKM, SHB, SHB, PAD]),
          W(30, 14, 0.3, 1.1, [ELITE, BAN, SHB, SKM, POT, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-roof', type: 'roof', name: 'Sunlit Eaves', badge: 'Rooftop', requires: 'c4', level: 5, boss: ELITE,
        desc: 'Battle high above the house! Place Planter Pots on roof tiles so your sprouts can grow around brick chimneys.',
        rules: { roof: true, blocked: [[1, 4], [3, 4], [2, 6]] },
        waves: [
          W(20, 0, 0, 1.8, [G, G]),
          W(22, 10, 0.4, 1.6, [CAP, G, HOP]),
          W(24, 12, 0.35, 1.2, [CAP, G, HOP, ELITE], { boss: true, bossMult: { hp: 0.65, armor: 0.65 } }),
          W(24, 12, 0.35, 1.2, [POT, CAP, HOP, G, G]),
          W(28, 14, 0.3, 1.0, [BAN, CAP, POT, HOP, G, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.25, armor: 1.25 } })
        ] },
      { id: 's-chimney', type: 'roof', name: 'Chimney Crown', badge: 'Roof boss', requires: 'c6', level: 9, boss: MON,
        desc: 'A dusk rooftop siege above the house. Guard the skylights around four chimneys against three bosses.',
        rules: { roof: true, dusk: true, blocked: [[0, 3], [4, 3], [1, 6], [3, 6]] },
        waves: [
          W(20, 0, 0, 1.6, [CAP, G, HOP]),
          W(22, 10, 0.4, 1.4, [POT, CAP, PUF, G]),
          W(24, 12, 0.35, 1.0, [BAN, POT, CAP, HOP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.1, [POT, PUF, CAP, PUF, G]),
          W(30, 14, 0.3, 1.1, [ELITE, BAN, POT, HOP, CAP, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-ambush', type: 'water', name: 'Pool Ambush', badge: 'Pool ambush', requires: 'c5', level: 5, boss: ELITE,
        desc: 'From wave 3 the swimmers surface inside the pool, already halfway to your door. Guard the near bank.',
        rules: { water: { rows: [1, 2, 3], cols: [4, 5, 6] }, current: 0.7, startDew: 150, ambush: { fromWave: 3 } },
        waves: [
          W(20, 0, 0, 2.0, [PAD, G]),
          W(22, 10, 0.4, 1.8, [CAP, PAD, PAD]),
          W(22, 10, 0.4, 2.0, [PAD, G, PAD]),
          W(24, 12, 0.35, 1.8, [PAD, CAP, SKM, SHB]),
          W(28, 14, 0.3, 2.0, [BAN, PAD, SHB, SKM, PAD, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-eave', type: 'roof', name: 'Eave & Chimney', badge: 'Rooftop', requires: 'c5', level: 6, boss: ELITE,
        desc: 'Chimneys wall off two lanes. Walkers must go around them; only Puffballs drift straight over.',
        rules: { roof: true, startDew: 250, chimneysBlock: true, blocked: [[1, 4], [1, 7], [3, 4], [3, 7]] },
        waves: [
          W(20, 0, 0, 2.0, [G, PUF]),
          W(22, 10, 0.4, 1.8, [CAP, PUF, G]),
          W(24, 12, 0.35, 1.6, [PUF, G, ELITE], { boss: true, bossMult: { hp: 0.4, armor: 0.4 } }),
          W(24, 12, 0.35, 1.8, [PUF, CAP, G, PUF]),
          W(28, 14, 0.3, 1.5, [BAN, PUF, CAP, PUF, G, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 0.8, armor: 0.8 } })
        ] },
      { id: 's-eclipse', type: 'night', name: 'Eclipse Ration', badge: 'Rationed dew', requires: 'c5', level: 6, boss: ELITE,
        desc: 'The sun goes out after 16 drops of dew. From then on, only your Dewblooms can feed the garden.',
        rules: { dusk: true, noWeather: true, startDew: 200, skyDewFirst: 3, skyDewMin: 4, skyDewMax: 5, skyDewValue: 25, skyDewTotal: 16 },
        waves: [
          W(22, 0, 0, 2.0, [G, G]),
          W(22, 10, 0.4, 1.8, [CAP, G, G]),
          W(22, 10, 0.4, 1.6, [GRU, CAP, G]),
          W(24, 12, 0.35, 1.6, [CAP, G, GRU, CAP]),
          W(28, 14, 0.3, 1.5, [BAN, CAP, GRU, G, G, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-twin', type: 'siege', name: 'Twin Chokepoint', badge: 'Two lanes', requires: 'c6', level: 7, boss: MON,
        desc: 'Only two lanes are open and everything squeezes through them. Bursts and thorns hit whole crowds here.',
        rules: { lanesOpen: [false, true, false, true, false], startDew: 150 },
        waves: [
          W(20, 0, 0, 1.6, [G, CAP]),
          W(22, 10, 0.4, 1.4, [CAP, G, CAP, G]),
          W(24, 12, 0.35, 1.4, [CAP, G, ELITE], { boss: true, bossMult: { hp: 0.4, armor: 0.4 } }),
          W(24, 12, 0.35, 1.4, [CAP, G, HOP, CAP]),
          W(30, 14, 0.3, 2.0, [ELITE, BAN, CAP, G, MON], { flag: true, final: true, boss: true, bossMult: { hp: 0.6, armor: 0.6 } })
        ] },
      { id: 's-critical', type: 'siege', name: 'Critical Gauntlet', badge: 'Boss mix', requires: 'c10', level: 10, boss: MON,
        desc: 'Everything at once: walkers, riders, fliers and a Boulder Brute, in five full lanes with three bosses.',
        rules: { startDew: 200 },
        waves: [
          W(18, 0, 0, 1.4, [BAN, CAP, TRO, PUF, G], { flag: true }),
          W(22, 10, 0.4, 1.2, [POT, TRO, SHD, PUF, CAP]),
          W(24, 12, 0.35, 1.1, [BAN, GRU, TRO, PUF, SPL, ELITE], { flag: true, boss: true, bossMult: { hp: 0.65, armor: 0.65 } }),
          W(24, 12, 0.35, 1.1, [BRU, SHD, TRO, PUF, POT, GRU]),
          W(30, 14, 0.3, 1.1, [ELITE, BAN, BRU, TRO, PUF, SPL, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-belt', type: 'conveyor', name: 'Seed Conveyor', badge: 'Conveyor', requires: 'c4', level: 4, boss: ELITE,
        desc: 'Free sprouts roll in on a belt. No dew, no choice: plant what comes before the belt fills up.',
        rules: { noWeather: true, conveyor: { every: 5.5, first: 1, start: ['pipPod', 'pipPod', 'stonecap', 'pipPod', 'pipPod'],
          mix: { pipPod: 5, twinPod: 2, frostThistle: 2, stonecap: 3, emberGourd: 2 } } },
        waves: [
          W(20, 0, 0, 2.0, [G, CAP]),
          W(22, 10, 0.4, 1.6, [CAP, GRU, G]),
          W(22, 10, 0.4, 1.4, [GRU, CAP, HOP, G]),
          W(24, 12, 0.35, 1.2, [CAP, GRU, PUF, HOP, G, CAP]),
          W(28, 14, 0.3, 1.0, [BAN, GRU, CAP, PUF, HOP, CAP, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-caldera', type: 'volcano', name: 'Caldera Picnic', badge: 'Vents', requires: 'c20', level: 9, boss: ELITE,
        desc: 'Six vents, one lawn. Hold them on the hot tiles, and keep brushing the ash off your sprouts.',
        rules: { theme: 'ember', noWeather: true, startDew: 200, vents: ventsAt([[0, 5], [1, 3], [1, 7], [3, 3], [3, 7], [4, 5]]), ash: { first: 25, every: 12, count: 2, time: 12 } },
        waves: [
          W(20, 0, 0, 1.6, [G, CIN, CAP]),
          W(22, 10, 0.4, 1.4, [CIN, MAG, G, CAP]),
          W(24, 12, 0.35, 1.2, [KIN, CIN, MAG, CAP, ELITE], { boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.2, [BEL, KIN, CIN, MAG, HOP, CIN]),
          W(30, 14, 0.3, 1.1, [BAN, KIN, CIN, BEL, MAG, CIN, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.5, armor: 1.5 } })
        ] },
      { id: 's-potato', type: 'conveyor', name: 'Hot Potato Belt', badge: 'Conveyor', requires: 'c19', level: 7, boss: ELITE,
        desc: 'The belt comes straight from the kiln: coals, basalt, dandelions and gourds. Plant them while they are hot.',
        rules: { theme: 'ember', noWeather: true, vents: ventsAt([[1, 5], [3, 5]]), conveyor: { every: 5, first: 1, start: ['kettlePoppy', 'pipPod', 'kettlePoppy', 'pipPod', 'basaltBud'],
          mix: { kettlePoppy: 4, pipPod: 3, phoenixBloom: 2, frostThistle: 2, basaltBud: 3, gustDandelion: 1, emberGourd: 2 } } },
        waves: [
          W(20, 0, 0, 2.0, [G, CIN]),
          W(22, 10, 0.4, 1.6, [CIN, CAP, G]),
          W(22, 10, 0.4, 1.4, [MAG, CIN, CAP, G]),
          W(24, 12, 0.35, 1.2, [CIN, KIN, MAG, CAP, CIN]),
          W(28, 14, 0.3, 1.0, [BAN, CIN, MAG, KIN, CAP, CIN, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-forge', type: 'gauntlet', name: 'Crown Forge', badge: 'Triple Boss', requires: 'c24', level: 10, boss: KILN,
        desc: 'Where the crowns are made. The Mire Monarch, the Crystal Monarch, then the Kiln King in person.',
        rules: { theme: 'ember', noWeather: true, startDew: 250, vents: ventsAt([[0, 6], [2, 4], [4, 6]]) },
        waves: [
          W(18, 0, 0, 1.4, [BAN, CIN, CAP, MAG], { flag: true }),
          W(22, 10, 0.4, 1.2, [KIN, CIN, MAG, CAP, BEL]),
          W(24, 12, 0.35, 1.1, [BAN, MON, CIN, KIN, CMON], { flag: true, boss: true, bossMult: { hp: 0.55, armor: 0.55 } }),
          W(28, 13, 0.35, 1.3, [BEL, MAG, CIN, KIN, CIN]),
          W(34, 14, 0.3, 1.5, [BAN, CIN, MAG, KIN, CIN, KILN], { flag: true, final: true, boss: true, bossMult: { hp: 0.85, armor: 0.85 } })
        ] },
      { id: 's-starfall', type: 'space', name: 'Starfall', badge: 'Deep Space', requires: 'c12', level: 7, boss: ELITE, firstCoins: 300,
        desc: 'It rains stars. Catch them, call comets, and mind the magpies.',
        rules: { theme: 'orbit', dusk: true, noWeather: true, startDew: 300, stars: starsOf(5, 4.5), tools: ['comet', 'can', 'watch'] },
        waves: [
          W(20, 0, 0, 1.6, [MGP, G, CAP, G]),
          W(20, 10, 0.4, 1.4, [MGP, CAP, HOP, G, POT]),
          W(22, 11, 0.4, 1.2, [BAN, MGP, POT, CAP, G, CAP, HOP], { flag: true }),
          W(21, 10, 0.45, 0.9, [MGP, POT, AST, HOP, POT, CAP, MGP, POT, HOP]),
          W(24, 12, 0.4, 0.7, [BAN, POT, MGP, AST, HOP, POT, CAP, MGP, POT, AST, BAN, POT, CAP, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.7, armor: 1.7 } })
        ] },
      { id: 's-worms', type: 'space', name: 'Wormhole Maze', badge: 'Deep Space', requires: 'c18', level: 9, boss: ELITE, firstCoins: 350,
        desc: 'Three wormholes, and every half a minute they change partners. Watch where your seeds go.',
        rules: { theme: 'orbit', dusk: true, noWeather: true, startDew: 325, stars: starsOf(15, 14), tools: ['comet', 'can', 'watch'],
          wormholes: wormsAt([[[0, 5], [2, 5]], [[1, 6], [4, 6]], [[3, 5], [2, 7]]], 30) },
        waves: [
          W(22, 0, 0, 1.7, [G, CAP, G]),
          W(22, 10, 0.4, 1.5, [BLI, CAP, G, HOP]),
          W(22, 10, 0.4, 1.4, [BAN, BLI, POT, CAP, G], { flag: true }),
          W(24, 12, 0.35, 1.2, [BLI, AST, POT, CAP, BLI, HOP]),
          W(28, 13, 0.3, 1.1, [BAN, BLI, POT, AST, CAP, HOP, BLI, POT, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-saucers', type: 'space', name: 'Saucer Invasion', badge: 'Deep Space', requires: 'c24', level: 11, boss: MON, firstCoins: 450,
        desc: 'They come for your sprouts, one by one. Chill a saucer and it lets go.',
        rules: { theme: 'orbit', dusk: true, noWeather: true, startDew: 350, stars: starsOf(15, 13), tools: ['comet', 'can', 'watch'], give: ['frostThistle'] },
        waves: [
          W(22, 0, 0, 1.7, [SAU, G, CAP]),
          W(22, 10, 0.4, 1.5, [SAU, POT, G, SAU]),
          W(22, 10, 0.4, 1.4, [BAN, SAU, AST, SAU, CAP, ELITE], { flag: true, boss: true }),
          W(24, 12, 0.35, 1.2, [SAU, POT, SAU, AST, SAU, HOP]),
          W(30, 14, 0.3, 1.1, [BAN, SAU, SAU, POT, AST, SAU, CAP, SAU, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-shuttle', type: 'space', name: 'Supply Shuttle', badge: 'Deep Space', requires: 'c31', level: 18, boss: ELITE, firstCoins: 450,
        desc: 'A shuttle drops the sprouts, the stars pay for the rest. Plant what you get.',
        rules: { theme: 'orbit', dusk: true, noWeather: true, stars: starsOf(10, 9), tools: ['comet', 'can', 'watch'], wormholes: wormsAt([[[1, 6], [3, 6]]]),
          conveyor: { every: 8, first: 1, max: 8, start: ['satelliteDaisy', 'stonecap', 'twinPod'],
            mix: { twinPod: 4, satelliteDaisy: 2, stonecap: 3, frostThistle: 2, novaBud: 2, sunLance: 2 } } },
        waves: [
          W(22, 0, 0, 1.4, [G, AST, CAP]),
          W(20, 10, 0.52, 1.2, [BLI, KNI, CAP, G]),
          W(20, 10, 0.52, 1.1, [BAN, SAU, KNI, AST, CAP, HOP], { flag: true }),
          W(20, 10, 0.45, 1, [KNI, BLI, SAU, AST, KNI, POT]),
          W(22, 10, 0.39, 0.8, [BAN, KNI, AST, SAU, BLI, KNI, POT, AST, KNI, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 2, armor: 2 } })
        ] },
      { id: 's-horizon', type: 'space', name: 'Event Horizon', badge: 'Deep Space', requires: 'c36', level: 11, boss: DEV, firstCoins: 1000, replayCoins: 200,
        desc: 'The Gloom Emperor and the Star Devourer. The wormholes move, and black holes eat your seeds.',
        rules: { theme: 'orbit', dusk: true, noWeather: true, startDew: 500, stars: starsOf(12, 8), tools: ['comet', 'can', 'watch'],
          wormholes: wormsAt([[[0, 6], [3, 5]], [[1, 5], [4, 6]]], 35) },
        waves: [
          W(24, 0, 0, 1.6, [KNI, AST, CAP]),
          W(26, 12, 0.4, 1.5, [BLI, KNI, SAU, AST]),
          W(32, 14, 0.35, 1.5, [BAN, KNI, AST, EMP], { flag: true, boss: true, bossMult: { hp: 0.6, armor: 0.6 } }),
          W(42, 20, 0.2, 1.6, [KNI, SAU, BLI, MGP, AST]),
          W(46, 20, 0.2, 1.8, [BAN, KNI, SAU, AST, BLI, DEV], { flag: true, final: true, boss: true })
        ] },
      { id: 's-nightfall', type: 'nightmare', name: 'Endless Night', badge: 'Nightmare', requires: 'c26', level: 14, boss: CMON, firstCoins: 600, replayCoins: 150,
        desc: 'The eclipse never ends. Whatever you do not light, you will barely scratch.',
        rules: { theme: 'citadel', dusk: true, noWeather: true, startDew: 275, eclipse: { first: 12, every: 1, time: 1e9, warn: 4, resist: 0.6, speed: 1.3 }, give: ['lumenBulb'] },
        waves: [
          W(22, 0, 0, 1.6, [PHA, G, CAP]),
          W(22, 10, 0.4, 1.3, [HEX, PHA, KNI, CAP, KNI]),
          W(24, 12, 0.35, 1.2, [BAN, KNI, PHA, HEX, KNI, ELITE], { flag: true, boss: true, bossMult: { hp: 1.5, armor: 1.5 } }),
          W(24, 12, 0.35, 1.1, [PHA, KNI, HEX, GRA, PHA, KNI, SHD, KNI, PHA]),
          W(30, 14, 0.3, 1.0, [BAN, PHA, HEX, KNI, PHA, GRA, KNI, SHD, KNI, PHA, KNI, CMON], { flag: true, final: true, boss: true, bossMult: { hp: 1.7, armor: 1.7 } })
        ] },
      { id: 's-gates', type: 'nightmare', name: 'Five Gates', badge: 'Nightmare', requires: 'c27', level: 11, boss: MON, firstCoins: 600, replayCoins: 150,
        desc: 'A gate in every lane, and somebody behind each one. Ember Gourds jam them for 20 seconds.',
        rules: { theme: 'citadel', dusk: true, noWeather: true, startDew: 350, gates: gatesAt([[0, 6], [1, 5], [2, 6], [3, 5], [4, 6]], 36, [CAP, HOP, KNI, G]), give: ['emberGourd'] },
        waves: [
          W(22, 0, 0, 1.6, [CAP, G, KNI]),
          W(22, 10, 0.4, 1.4, [KNI, CAP, HOP, G]),
          W(24, 12, 0.35, 1.3, [BAN, KNI, POT, HOP, ELITE], { flag: true, boss: true }),
          W(24, 12, 0.35, 1.2, [KNI, POT, HEX, CAP, KNI, HOP]),
          W(30, 14, 0.3, 1.2, [BAN, KNI, POT, HEX, KNI, CAP, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-cataclysm', type: 'nightmare', name: 'Cataclysm', badge: 'Nightmare', requires: 'c29', level: 12, boss: KILN, firstCoins: 600, replayCoins: 150,
        desc: 'Vents, ash, falling crystal, shadow gates and an eclipse. All of it. At once.',
        rules: { theme: 'citadel', dusk: true, noWeather: true, startDew: 375, eclipse: eclipseOf(50, 34, 14), gates: gatesAt([[1, 6], [3, 6]], 50, [CIN, CAP, KNI]),
          vents: ventsAt([[0, 5], [2, 4], [4, 5]]), ash: { first: 35, every: 16, count: 2, time: 10 }, shardfall: { first: 30, every: 14, warn: 2, count: 2, damage: 200, foeDamage: 500 } },
        waves: [
          W(22, 0, 0, 1.6, [CIN, KNI, G]),
          W(22, 10, 0.4, 1.4, [KIN, CIN, PHA, CAP]),
          W(24, 12, 0.35, 1.3, [BAN, KNI, CIN, GRA, CMON], { flag: true, boss: true, bossMult: { hp: 0.5, armor: 0.5 } }),
          W(24, 12, 0.35, 1.3, [BEL, KNI, PHA, CIN, HEX]),
          W(34, 14, 0.3, 1.5, [BAN, KNI, GRA, CIN, PHA, KILN], { flag: true, final: true, boss: true, bossMult: { hp: 0.85, armor: 0.85 } })
        ] },
      { id: 's-kings', type: 'nightmare', name: 'War of the Kings', badge: 'Nightmare', requires: 'c30', level: 9, boss: EMP, firstCoins: 1000, replayCoins: 200,
        desc: 'The Crystal Monarch and the Kiln King come together. Then the Emperor comes to see what is taking so long.',
        rules: { theme: 'citadel', dusk: true, noWeather: true, startDew: 500, eclipse: eclipseOf(70, 45, 12) },
        waves: [
          W(24, 0, 0, 1.6, [KNI, CAP, HEX]),
          W(24, 12, 0.4, 1.5, [KNI, PHA, GRA, CAP]),
          W(30, 14, 0.35, 1.5, [BAN, KNI, CMON, KILN], { flag: true, boss: true, bossMult: { hp: 0.45, armor: 0.45 } }),
          W(44, 20, 0.2, 1.6, [KNI, PHA, HEX, KNI]),
          W(46, 20, 0.2, 1.8, [BAN, KNI, PHA, GRA, HEX, EMP], { flag: true, final: true, boss: true, bossMult: { hp: 0.9, armor: 0.9 } })
        ] },
      { id: 's-column', type: 'conveyor', name: 'Column Crew', badge: 'Column belt', requires: 'c6', level: 8, boss: MON,
        desc: 'Each packet plants a whole column, one sprout in every lane. The swarms are just as big.',
        rules: { noWeather: true, columnPlant: true, conveyor: { every: 13, first: 1, max: 6, start: ['pipPod', 'stonecap', 'pipPod'],
          mix: { pipPod: 4, frostThistle: 1, stonecap: 2, emberGourd: 2 } } },
        waves: [
          W(20, 0, 0, 0.8, [G, CAP, G, CAP, G]),
          W(22, 10, 0.4, 0.8, [GRU, CAP, POT, GRU, CAP, G]),
          W(24, 12, 0.35, 0.8, [BAN, POT, PUF, GRU, CAP, HOP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.8, armor: 0.8 } }),
          W(24, 12, 0.35, 0.8, [BRU, POT, PUF, CAP, GRU, HOP, POT]),
          W(30, 14, 0.3, 0.8, [BAN, BRU, POT, PUF, GRU, CAP, HOP, MON], { flag: true, final: true, boss: true })
        ] },
      { id: 's-stand', type: 'stand', name: 'Last Stand', badge: 'No income', requires: 'c5', level: 6, boss: ELITE,
        desc: '2100 dew up front, 250 more per wave, and nothing else. No Dewblooms. Sprouts recharge fast.',
        rules: { startDew: 2100, waveDew: 250, noSkyDew: true, noWeather: true, ban: ['dewbloom'], cooldownMult: 0.25 },
        waves: [
          W(30, 0, 0, 1.4, [CAP, G, GRU, G]),
          W(22, 10, 0.4, 1.2, [POT, CAP, GRU, HOP]),
          W(22, 10, 0.4, 1.2, [PUF, POT, CAP, GRU, PUF]),
          W(24, 12, 0.35, 1.0, [BRU, CAP, HOP, GRU, G]),
          W(28, 14, 0.3, 1.0, [BAN, BRU, POT, PUF, GRU, CAP, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-city', type: 'modern', name: 'Rush Hour', badge: 'City', requires: 'c4', level: 4, boss: ELITE,
        desc: 'Three express walkways rush Gloomlings to your door; two slow ones crawl. Spend where it counts.',
        rules: { startDew: 150, laneSpeed: [1.35, 0.65, 1.35, 0.65, 1.35] },
        waves: [
          W(20, 0, 0, 2.0, [G, CAP]),
          W(22, 10, 0.4, 1.6, [CAP, GRU, G]),
          W(22, 10, 0.4, 1.4, [G, CAP, GRU, HOP]),
          W(24, 12, 0.35, 1.2, [POT, G, GRU, G]),
          W(28, 14, 0.3, 1.0, [BAN, CAP, GRU, G, CAP, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-clop', type: 'clop', name: 'Clip-Clop Canter', badge: 'Stampede', requires: 'c5', level: 5, boss: ELITE,
        desc: 'Riders gallop in bursts. Break the hobby-horse and they have to walk like everyone else.',
        rules: { startDew: 150 },
        waves: [
          W(20, 0, 0, 2.0, [G, TRO]),
          W(22, 10, 0.4, 1.6, [TRO, CAP, TRO]),
          W(22, 10, 0.4, 1.2, [TRO, TRO, CAP, G]),
          W(24, 12, 0.35, 1.2, [TRO, POT, TRO, G]),
          W(28, 14, 0.3, 1.1, [BAN, TRO, CAP, TRO, TRO, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-silly', type: 'silly', name: 'Odd Sizes', badge: 'Silly', requires: 'c4', level: 4, boss: ELITE,
        desc: 'Every Gloomling is a random size. Big ones plod and soak up seeds, small ones scurry. Wild weather, too.',
        rules: { wildWeather: true, oddSizes: { min: 0.55, max: 1.6 } },
        waves: [
          W(20, 0, 0, 2.0, [G, G]),
          W(22, 10, 0.4, 1.6, [G, CAP, HOP]),
          W(22, 10, 0.4, 1.4, [PUF, G, GRU, CAP]),
          W(24, 12, 0.35, 1.2, [TRO, CAP, G, PUF, HOP]),
          W(28, 14, 0.3, 1.0, [BAN, GRU, TRO, CAP, PUF, G, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-tiny', type: 'mini', name: 'Tiny Trouble', badge: 'Mini-game', requires: 'c3', level: 3, boss: ELITE,
        desc: 'Someone shrank the Gloomlings. They are weak, quick, and there are far too many of them.',
        rules: { noWeather: true, startDew: 200, foeMods: { hp: 0.4, speed: 1.5, scale: 0.6 } },
        waves: [
          W(20, 0, 0, 1.4, [G, G, G]),
          W(22, 10, 0.4, 0.8, [G, CAP, G, G, CAP]),
          W(22, 10, 0.4, 0.7, [CAP, G, HOP, G, CAP, G, HOP]),
          W(24, 12, 0.35, 0.6, [CAP, GRU, G, HOP, CAP, G, GRU, G, HOP]),
          W(28, 14, 0.3, 0.5, [BAN, G, CAP, HOP, GRU, G, CAP, HOP, G, CAP, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } })
        ] },

      // ---- Challenge stages. Extra fields: rating (1-5, menu), win (completion condition, shown in the menu), needs (a second unlock
      // condition besides `requires`), tuning (what Gentle and Fierce change: foe / boss = HP multipliers, rules = merged over the rules).
      { id: 's-swamp', type: 'swamp', name: 'Toxic Swamp', badge: 'Toxic', requires: 'c5', level: 5, boss: QUEEN, rating: 3,
        win: 'Clear 5 waves and the Swamp Queen',
        desc: 'Sludge eats the sprouts standing in it and creeps to new tiles. Burn it off with Ember Gourds before it takes the lawn.',
        rules: { noWeather: true, startDew: 150,
          poison: { tiles: [[0, 5], [2, 6], [4, 5]], every: 15, warn: 4, dps: 16, max: 16 } },
        tuning: { gentle: { foe: 0.8, boss: 0.7, rules: { startDew: 225, poison: { every: 22, dps: 10 } } },
          fierce: { foe: 1.2, boss: 1.35, rules: { poison: { every: 10, dps: 22, max: 22 } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, TOX]),
          W(22, 10, 0.4, 1.8, [TOX, CAP, G]),
          W(24, 12, 0.35, 1.6, [CAP, TOX, GRU, TOX]),
          W(24, 12, 0.35, 1.4, [POT, TOX, CAP, TOX, G]),
          W(28, 14, 0.3, 1.4, [BAN, TOX, CAP, TOX, QUEEN], { flag: true, final: true, boss: true })
        ] },
      { id: 's-frozen', type: 'frost', name: 'Frozen Garden', badge: 'Frozen', requires: 'c6', level: 6, boss: RIME, rating: 4,
        win: 'Clear 5 waves and the Rime King',
        desc: 'Sprouts cool down and freeze solid, fastest in a cold snap. Hearth Lanterns keep the tiles around them warm.',
        rules: { noWeather: true, startDew: 200, give: ['hearthLamp'],
          cold: { rise: 0.02, freezeTime: 14, snap: { every: 30, time: 8, mult: 4 } } },
        tuning: { gentle: { foe: 0.8, boss: 0.7, rules: { cold: { rise: 0.013, freezeTime: 9 } } },
          fierce: { foe: 1.2, boss: 1.3, rules: { cold: { rise: 0.028, freezeTime: 20, snap: { every: 22, time: 9, mult: 5 } } } } },
        waves: [
          W(22, 0, 0, 2.0, [G, FRO]),
          W(22, 10, 0.4, 1.8, [FRO, CAP, G]),
          W(24, 12, 0.35, 1.6, [ICE, FRO, HOP, G]),
          W(24, 12, 0.35, 1.5, [ICE, FRO, POT, FRO]),
          W(28, 14, 0.3, 1.5, [BAN, FRO, ICE, CAP, RIME], { flag: true, final: true, boss: true })
        ] },
      { id: 's-moon', type: 'moon', name: 'Moonlight Survival', badge: 'Survival', requires: 'c7', level: 6, boss: ELITE, rating: 4,
        win: 'Hold out until dawn (4:00), or beat every wave sooner',
        desc: 'You only see near your sprouts, and Shades rise out of the lawn. Sprouts inside the moonbeam work 50% faster.',
        rules: { dusk: true, noWeather: true, startDew: 200, skyDewValue: 15, summons: { eliteMonarch: 'shade' },
          moon: { dawn: 240, sight: 1, beam: { every: 18, width: 3, rate: 1.5 },
            surprise: { type: 'shade', first: 55, every: 28, count: 1, warn: 2.5, minCol: 4, maxCol: 6 } } },
        tuning: { gentle: { foe: 0.8, boss: 0.7, rules: { moon: { dawn: 210, sight: 2, surprise: { every: 38 } } } },
          fierce: { foe: 1.15, boss: 1.4, rules: { moon: { dawn: 270, surprise: { every: 24, count: 2 } } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, CAP]),
          W(22, 10, 0.4, 1.8, [SHA, G, CAP]),
          W(22, 10, 0.4, 1.6, [CAP, SHA, HOP]),
          W(24, 12, 0.35, 1.5, [POT, SHA, G, SHA]),
          W(24, 12, 0.35, 1.4, [GRU, SHA, POT, CAP]),
          W(28, 14, 0.3, 1.4, [BAN, SHA, CAP, SHA, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-sky', type: 'sky', name: 'Sky Garden', badge: 'Sky', requires: 'c8', level: 7, boss: ELITE, rating: 4,
        win: 'Clear 5 waves and the Elite Monarch',
        desc: 'Two lanes end in open sky, and bridges send walkers up or down. Only Kites sail straight across. One platform drifts between lanes.',
        rules: { noWeather: true, startDew: 200, summons: { eliteMonarch: 'kiter' },
          gaps: [[1, 1], [1, 2], [1, 3], [1, 4], [3, 1], [3, 2], [3, 3], [3, 4]],
          links: [{ row: 1, col: 5, to: [0, 2] }, { row: 3, col: 5, to: [2, 4] }, { row: 2, col: 7, to: [1, 2, 3] }],
          platform: { cols: [2, 3], rows: [1, 3], every: 24, warn: 4 } },
        tuning: { gentle: { foe: 0.8, boss: 0.75, rules: { startDew: 275, platform: { every: 34 } } },
          fierce: { foe: 1.2, boss: 1.4, rules: { platform: { every: 16, warn: 3 } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, G, KIT]),
          W(22, 10, 0.4, 1.8, [CAP, KIT, G, G]),
          W(24, 12, 0.35, 1.6, [KIT, CAP, POT, G]),
          W(24, 12, 0.35, 1.4, [KIT, POT, CAP, KIT, GRU]),
          W(28, 14, 0.3, 1.4, [BAN, KIT, CAP, POT, KIT, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.2, armor: 1.2 } })
        ] },
      { id: 's-rush', type: 'rush', name: 'Boss Rush', badge: 'Boss rush', requires: 'c6', needs: { challenges: 2 }, level: 7, boss: MON, rating: 5,
        win: 'Defeat five bosses in a row',
        desc: 'Five bosses, one after another, with a short breather between them. Your dew, sprouts and guards carry over.',
        rules: { noWeather: true, startDew: 400, skyDewValue: 15, rush: { rest: 14, dew: 100 } },
        tuning: { gentle: { foe: 0.8, boss: 0.7, rules: { startDew: 500, rush: { rest: 22, dew: 200 } } },
          fierce: { foe: 1.2, boss: 1.3, rules: { rush: { rest: 9, dew: 50 } } } },
        waves: [
          W(26, 0, 0, 2.4, [G, CAP, G, HOP, CAP, ELITE], { boss: true, bossMult: { hp: 0.9, armor: 0.9 } }),
          W(22, 10, 0, 2.2, [CAP, TOX, POT, TOX, CAP, TOX, HOP, QUEEN], { boss: true, bossMult: { hp: 1.1, armor: 1.1 } }),
          W(22, 10, 0, 2.0, [FRO, ICE, CAP, FRO, POT, ICE, FRO, HOP, RIME], { boss: true, bossMult: { hp: 1.3, armor: 1.3 } }),
          W(22, 10, 0, 1.8, [POT, CAP, GRU, POT, HOP, GRU, CAP, POT, HOP, POT, ELITE], { boss: true, bossMult: { hp: 2, armor: 2 } }),
          W(28, 14, 0, 1.6, [BAN, POT, GRU, CAP, POT, HOP, GRU, POT, CAP, POT, HOP, GRU, POT, MON], { flag: true, final: true, boss: true, bossMult: { hp: 1.7, armor: 1.7 } })
        ] },

      // ---- Expeditions: won by reaching rules.objective (js/expeditions.js), not by outlasting the wave list. After wave 5 the waves
      // from repeat.from on come again, repeat.hp tougher each time, until the goal is reached or missed. Each one lends a Crystal Canopy
      // sprout (rules.give) and, once cleared, grows that sprout's evolved form.
      { id: 's-harvest', type: 'harvest', name: 'Harvest Defense', badge: 'Harvest', requires: 'c7', level: 6, rating: 2,
        win: 'Pick 55 crops before sunset', lose: 'The sun sets on a half-empty cart, or a lane is breached twice',
        desc: 'Eight beds of sunny pumpkins ripen on the lawn. Tap them when they are ripe, or wait for gold and risk a hungry Gloomling.',
        rules: { noWeather: true, startDew: 150, give: ['solarVine'],
          objective: { kind: 'harvest', beds: [[0, 3], [0, 5], [1, 4], [2, 3], [2, 5], [3, 4], [4, 3], [4, 5]], grow: [13, 14, 16], offset: 1.5,
            quota: 55, limit: 240, golden: 2, dew: 5, eatTime: 2.4, repeat: { from: 2, hp: 0.12 } } },
        tuning: { gentle: { foe: 0.8, rules: { startDew: 225, objective: { quota: 40 } } },
          fierce: { foe: 1.2, rules: { objective: { quota: 65, eatTime: 1.8 } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, G]),
          W(20, 10, 0.4, 1.8, [HOP, G, CAP]),
          W(20, 10, 0.4, 1.6, [CAP, HOP, G, HOP]),
          W(20, 10, 0.4, 1.4, [HOP, POT, CAP, HOP, G]),
          W(22, 12, 0.35, 1.2, [BAN, HOP, CAP, POT, HOP, CAP, G], { flag: true, final: true })
        ] },
      { id: 's-crystal', type: 'crystal', name: 'Crystal Garden', badge: 'Crystals', requires: 'c8', level: 5, rating: 3,
        win: 'Light all three crystals and keep them lit for 25 seconds', lose: 'Night falls before the crystals shine, or a lane is breached twice',
        desc: 'Three crystals sleep in the lawn. Seeds flying past wake them, and a lit crystal splits seeds into the lanes beside it.',
        rules: { noWeather: true, startDew: 200, give: ['prismLily'],
          objective: { kind: 'crystal', tiles: [[0, 5], [2, 6], [4, 5]], power: 1300, drain: 0.05, dimAt: 0.4, refract: 0.35, hold: 25, limit: 330,
            swarm: [CRY, G, CAP, CRY, G, HOP, CRY], repeat: { from: 2, hp: 0.12 } } },
        tuning: { gentle: { foe: 0.8, rules: { startDew: 275, objective: { power: 1000, limit: 390 } } },
          fierce: { foe: 1.2, rules: { objective: { power: 1600, drain: 0.07, limit: 300, swarmHp: 1.2 } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, G]),
          W(22, 10, 0.4, 1.8, [CRY, G, CAP]),
          W(22, 10, 0.4, 1.6, [CAP, CRY, G, HOP]),
          W(24, 12, 0.35, 1.4, [CRY, POT, CRY, CAP, G]),
          W(26, 12, 0.3, 1.2, [BAN, CRY, CAP, HOP, CRY, POT, G], { flag: true, final: true })
        ] },
      { id: 's-guardian', type: 'guardian', name: 'Guardian Bloom', badge: 'Protect', requires: 'c9', level: 6, boss: ELITE, rating: 4,
        win: 'Grow the Guardian Bloom to full size', lose: 'The Guardian Bloom is eaten, or a lane is breached twice',
        desc: 'One giant bud feeds on every Gloomling you pop. Its scent lures them in from the lanes beside it. Do not let them reach it.',
        rules: { noWeather: true, startDew: 225, give: ['healingMoss'],
          objective: { kind: 'guardian', tile: [2, 3], hp: 4500, need: 34, bossUnits: 8, superUnits: 3, lure: 1.8, lureShare: 0.4,
            burst: { radius: 2.6, damage: 160, heal: 0.3 }, repeat: { from: 2, hp: 0.12 } } },
        tuning: { gentle: { foe: 0.7, boss: 0.6, rules: { startDew: 325, objective: { hp: 6000, need: 28, lureShare: 0.3 } } },
          fierce: { foe: 1.2, boss: 1.3, rules: { objective: { hp: 3600, need: 40 } } } },
        waves: [
          W(20, 0, 0, 2.0, [G, G]),
          W(22, 10, 0.4, 1.8, [G, LEE, CAP]),
          W(22, 10, 0.4, 1.6, [LEE, CAP, G, HOP, G]),
          W(26, 12, 0.35, 1.6, [LEE, CAP, G, POT, G, CAP]),
          W(30, 14, 0.3, 1.5, [BAN, LEE, CAP, G, G, POT, HOP, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 0.8, armor: 0.8 } })
        ] },
      { id: 's-rift', type: 'rift', name: 'Rift Dimension', badge: 'Rifts', requires: 'c10', level: 7, boss: ELITE, rating: 4,
        win: 'Close six rifts and seal the Great Rift', lose: 'Five rifts stay open for 12 seconds, or a lane is breached twice',
        desc: 'Rifts tear open in the middle of the lawn, and Gloomlings climb out or step from one to the next. Shoot them shut.',
        rules: { noWeather: true, startDew: 250, give: ['mirrorFern'],
          objective: { kind: 'rift', cols: [5, 8], first: 45, every: 25, calm: 8, warm: 9, spawnEvery: 19, hp: 320, great: 3, max: 5, strain: 12, need: 7, dew: 25,
            harder: 0.05, foes: [G, G, CAP, G, HOP, CAP, MIR], boss: { type: ELITE, hp: 1 }, repeat: { from: 2, hp: 0.12 } } },
        tuning: { gentle: { foe: 0.8, rules: { startDew: 325, objective: { every: 30, hp: 260, boss: { hp: 0.7 } } } },
          fierce: { foe: 1.2, rules: { objective: { every: 23, spawnEvery: 17, boss: { hp: 1.3 } } } } },
        waves: [
          W(22, 0, 0, 2.0, [G]),
          W(26, 12, 0.3, 1.8, [G, CAP]),
          W(26, 12, 0.3, 1.8, [CAP, G, HOP]),
          W(28, 14, 0.3, 1.6, [MIR, CAP, G, G]),
          W(28, 14, 0.3, 1.5, [BAN, CAP, MIR, HOP, G], { flag: true, final: true })
        ] },
      { id: 's-time', type: 'time', name: 'Time Garden', badge: 'Time loop', requires: 'c11', level: 8, boss: ELITE, rating: 5,
        win: 'Survive all three time loops', lose: 'A lane is breached twice in one loop',
        desc: 'Every loop ends with a rewind: the lawn is cleared, the Gloomlings come again, tougher, and what you planted returns as an echo.',
        rules: { noWeather: true, startDew: 250, give: ['crystalThorn'],
          objective: { kind: 'time', echo: 0.45, drag: 0.55, first: 20, gap: 21, loops: [
            { waves: [0, 1, 2], length: 85, foe: 1.1 },
            { waves: [0, 1, 2, 3], length: 105, foe: 1.65, dew: 300 },
            { waves: [1, 2, 3, 4], foe: 2.35, dew: 350 }
          ] } },
        tuning: { gentle: { foe: 0.8, boss: 0.7, rules: { startDew: 325, objective: { echo: 0.65 } } },
          fierce: { foe: 1.2, boss: 1.3, rules: { objective: { echo: 0.35 } } } },
        waves: [
          W(20, 0, 0, 1.8, [G, CAP]),
          W(22, 10, 0.4, 1.6, [CAP, G, HOP, G]),
          W(22, 10, 0.4, 1.5, [CAP, POT, BUR, G, CAP]),
          W(24, 12, 0.35, 1.4, [POT, BUR, CAP, HOP, G, POT]),
          W(28, 14, 0.3, 1.3, [BAN, POT, CAP, BUR, HOP, CAP, POT, ELITE], { flag: true, final: true, boss: true, bossMult: { hp: 1.2, armor: 1.2 } })
        ] },
      // Bought with coins (`price`) on the Specials list, once its `requires` stage is cleared.
      { id: 's-vault', type: 'volcano', name: 'Ember Vault', badge: 'Vents', requires: 'c20', level: 9, boss: ELITE, price: 400,
        desc: 'A sealed vault under the rim. Three vents guard the door, and the hot tiles burn both sides.',
        rules: { theme: 'ember', noWeather: true, startDew: 225, vents: ventsAt([[0, 4], [2, 6], [4, 4]]) },
        waves: [
          W(20, 0, 0, 1.8, [G, CIN, G]),
          W(22, 10, 0.4, 1.6, [CIN, CAP, G]),
          W(22, 10, 0.4, 1.4, [MAG, CIN, CAP, G]),
          W(24, 12, 0.35, 1.3, [KIN, CIN, MAG, CAP, G]),
          W(28, 14, 0.3, 1.1, [BAN, KIN, CIN, MAG, CAP, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-bazaar', type: 'night', name: 'Moonlit Bazaar', badge: 'Low dew', requires: 'c5', level: 6, boss: ELITE, price: 600,
        desc: 'The night market opens. Stalls block the middle and sky dew is dear.',
        rules: { dusk: true, startDew: 150, skyDewMin: 6, skyDewMax: 8, skyDewFirst: 5, skyDewValue: 25, blocked: [[1, 5], [3, 5]] },
        waves: [
          W(22, 0, 0, 2.0, [G, CAP]),
          W(24, 12, 0.4, 1.8, [CAP, G, HOP]),
          W(24, 12, 0.4, 1.6, [CAP, GRU, G]),
          W(24, 12, 0.4, 1.4, [CAP, HOP, GRU, G, G]),
          W(28, 14, 0.3, 1.2, [BAN, CAP, GRU, HOP, G, ELITE], { flag: true, final: true, boss: true })
        ] },
      { id: 's-gallery', type: 'gauntlet', name: 'Crown Gallery', badge: 'Boss rush', requires: 'c10', level: 9, boss: MON, price: 800,
        desc: 'The crowns are on display. An Elite Monarch guards the hall, and the Mire Monarch waits at the end.',
        rules: { startDew: 200 },
        waves: [
          W(20, 0, 0, 1.6, [CAP, G, HOP]),
          W(22, 10, 0.4, 1.4, [POT, CAP, G, G]),
          W(24, 12, 0.35, 1.2, [BAN, CAP, POT, HOP, ELITE], { flag: true, boss: true, bossMult: { hp: 0.7, armor: 0.7 } }),
          W(24, 12, 0.35, 1.2, [POT, HOP, CAP, POT, G]),
          W(30, 14, 0.3, 1.1, [BAN, POT, HOP, CAP, MON], { flag: true, final: true, boss: true })
        ] }
    ],

    // Difficulty of a Challenge stage or an Expedition (stage.tuning holds what each one changes). coins multiplies the clear reward; maxStars caps the stars;
    // Fierce opens once the stage has been cleared on Standard.
    DIFFICULTIES: [
      { id: 'gentle',   name: 'Gentle',   desc: 'Weaker foes and slower hazards. Up to 2 stars.', coins: 0.6, maxStars: 2 },
      { id: 'standard', name: 'Standard', desc: 'As designed. Up to 3 stars.',                    coins: 1,   maxStars: 3 },
      { id: 'fierce',   name: 'Fierce',   desc: 'Tougher foes and faster hazards, 60% more coins.', coins: 1.6, maxStars: 3 }
    ],

    // Evolved forms: one per sprout, worn instead of the base sprout once unlocked (Collection tab). They add to the upgrade tiers and
    // never change cost or cooldown. ranks[0] when unlocked, ranks[1] when perfected; both are worked out from the save, nothing is bought.
    //   unlock.stage: clear that Challenge stage or Expedition; perfected with 3 stars there.
    //   unlock.stars: earn that many stars in total; perfected with the sprout at Tier 3.
    FORMS: [
      { id: 'venomPod', sprout: 'pipPod', name: 'Venom Pod', art: 'def-pipPod-venom', unlock: { stage: 's-swamp' },
        labels: ['Seeds poison: 6 damage a second for 4s', 'Seeds poison: 10 damage a second for 5s'],
        ranks: [{ poison: { dps: 6, time: 4 } }, { poison: { dps: 10, time: 5 } }] },
      { id: 'rimeThistle', sprout: 'frostThistle', name: 'Rime Thistle', art: 'def-frostThistle-rime', unlock: { stage: 's-frozen' },
        labels: ['Every 5th seed freezes a Gloomling solid for 1.2s', 'Every 4th seed freezes a Gloomling solid for 1.6s'],
        ranks: [{ freezeEvery: 5, freezeTime: 1.2 }, { freezeEvery: 4, freezeTime: 1.6 }] },
      { id: 'moonbloom', sprout: 'dewbloom', name: 'Moonbloom', art: 'def-dewbloom-moon', unlock: { stage: 's-moon' },
        labels: ['Every 3rd drop brings 15 extra dew', 'Every 3rd drop brings 25 extra dew'],
        ranks: [{ bonusEvery: 3, bonusValue: 15 }, { bonusEvery: 3, bonusValue: 25 }] },
      { id: 'galePod', sprout: 'twinPod', name: 'Gale Pod', art: 'def-twinPod-gale', unlock: { stage: 's-sky' },
        labels: ['Seeds fly on through 1 Gloomling at 60% damage', 'Seeds fly on through 2 Gloomlings, 60% damage each time'],
        ranks: [{ pierce: 1 }, { pierce: 2 }] },
      { id: 'crownedStonecap', sprout: 'stonecap', name: 'Crowned Stonecap', art: 'def-stonecap-crown', unlock: { stage: 's-rush' },
        labels: ['Thorns: every bite costs the biter 25 HP', 'Thorns: every bite costs the biter 40 HP'],
        ranks: [{ thorns: 25 }, { thorns: 40 }] },
      { id: 'harvestGourd', sprout: 'emberGourd', name: 'Harvest Gourd', art: 'def-emberGourd-harvest', unlock: { stars: 15 },
        labels: ['10 dew for each Gloomling its blast pops', '20 dew for each Gloomling its blast pops'],
        ranks: [{ blastDew: 10 }, { blastDew: 20 }] },
      { id: 'beaconBulb', sprout: 'lumenBulb', name: 'Beacon Bulb', art: 'def-lumenBulb-beacon', unlock: { stars: 30 },
        labels: ['Speeds up shooters 2 tiles away', 'Speeds up shooters 3 tiles away'],
        ranks: [{ boostRadius: 2 }, { boostRadius: 3 }] },
      { id: 'ironBramble', sprout: 'brambleMat', name: 'Iron Bramble', art: 'def-brambleMat-iron', unlock: { stars: 45 },
        labels: ['Holds each Gloomling for 0.8s the first time it steps on', 'Holds each Gloomling for 1.4s the first time it steps on'],
        ranks: [{ snare: 0.8 }, { snare: 1.4 }] },
      // One per Expedition, for the Crystal Canopy sprout that stage lends you
      { id: 'auroraLily', sprout: 'prismLily', name: 'Aurora Lily', art: 'def-prismLily-aurora', unlock: { stage: 's-crystal' },
        labels: ['Forked bolts slow by 20% for 2s', 'Forked bolts slow by 35% for 3s'],
        ranks: [{ forkSlow: { mult: 0.8, time: 2 } }, { forkSlow: { mult: 0.65, time: 3 } }] },
      { id: 'heartMoss', sprout: 'healingMoss', name: 'Heart Moss', art: 'def-healingMoss-heart', unlock: { stage: 's-guardian' },
        labels: ['Sprouts next to it take 10% less damage', 'Sprouts next to it take 20% less damage'],
        ranks: [{ guard: 0.9 }, { guard: 0.8 }] },
      { id: 'riftFern', sprout: 'mirrorFern', name: 'Rift Fern', art: 'def-mirrorFern-rift', unlock: { stage: 's-rift' },
        labels: ['Copied seeds fly on through 1 Gloomling', 'Copied seeds fly on through 2 Gloomlings'],
        ranks: [{ copyPierce: 1 }, { copyPierce: 2 }] },
      { id: 'harvestVine', sprout: 'solarVine', name: 'Harvest Vine', art: 'def-solarVine-harvest', unlock: { stage: 's-harvest' },
        labels: ['Grows 25% faster', 'Grows 50% faster'],
        ranks: [{ growRate: 1.25 }, { growRate: 1.5 }] },
      { id: 'clockThorn', sprout: 'crystalThorn', name: 'Clock Thorn', art: 'def-crystalThorn-clock', unlock: { stage: 's-time' },
        labels: ['Every 4th strike stops time for its targets, 0.8s', 'Every 3rd strike stops time for its targets, 1s'],
        ranks: [{ holdEvery: 4, holdTime: 0.8 }, { holdEvery: 3, holdTime: 1 }] }
    ],

    // Endless Survival: always open; uses the player's unlocked sprouts. Waves are generated deterministically.
    ENDLESS: {
      id: 'endless', name: 'Endless Survival',
      firstDelay: 18, waveDelay: 20, minGap: 8, hpTrigger: 0.4,
      enemiesBase: 2, enemiesPerWave: 0.8,       // count = floor(base + perWave * waveNumber)
      hpPerWave: 0.08, armorPerWave: 0.06, speedPerWave: 0.01, speedMaxMult: 1.35,
      // Past wave lateFrom the ramp eases off: count x hp grew quadratically and waves 25-30 outran any 8-sprout garden.
      lateFrom: 20, lateHpPerWave: 0.03, lateArmorPerWave: 0.02, lateSpeedPerWave: 0.004, lateEnemiesPerWave: 0.4,
      lateStaggerRate: 0.3,                      // share of the usual spawn speed-up per wave that still applies after lateFrom
      flagEvery: 5,                              // every 5th wave is a flag swarm (banner leads it)
      eliteEvery: 10,                            // every 10th wave also brings an Elite Monarch
      blessingEvery: 5,                          // every 5 survived waves triggers a 1-of-3 Garden Blessing draft
      pool: [ { id: G, fromWave: 1, weight: 5 }, { id: CAP, fromWave: 3, weight: 3 }, { id: BAN, fromWave: 5, weight: 1 },
              { id: HOP, fromWave: 7, weight: 2 }, { id: POT, fromWave: 9, weight: 2 },
              { id: GRU, fromWave: 11, weight: 2 }, { id: SHD, fromWave: 12, weight: 2 }, { id: SPL, fromWave: 14, weight: 2 },
              { id: PUF, fromWave: 16, weight: 2 }, { id: TRO, fromWave: 18, weight: 2 }, { id: BRU, fromWave: 20, weight: 1 },
              { id: CRY, fromWave: 22, weight: 2 }, { id: LEE, fromWave: 24, weight: 2 }, { id: MIR, fromWave: 26, weight: 1 }, { id: BUR, fromWave: 28, weight: 1 },
              { id: CIN, fromWave: 30, weight: 2 }, { id: MAG, fromWave: 32, weight: 2 }, { id: KIN, fromWave: 34, weight: 1 }, { id: BEL, fromWave: 36, weight: 1 },
              { id: KNI, fromWave: 38, weight: 2 }, { id: HEX, fromWave: 40, weight: 1 }, { id: PHA, fromWave: 42, weight: 2 }, { id: GRA, fromWave: 44, weight: 1 },
              { id: AST, fromWave: 46, weight: 2 }, { id: BLI, fromWave: 48, weight: 1 }, { id: SAU, fromWave: 50, weight: 1 } ],
      bestKeep: 5
    },

    // Garden Sandbox: free-form testing mode with 9,999 Dew and on-demand enemy spawners.
    SANDBOX: {
      id: 'sandbox',
      name: 'Garden Sandbox',
      startDew: 9999,
      desc: 'Test builds, synergies, and boss counters freely with 9,999 Dew and on-demand enemy spawners.',
      spawnPresets: ['gloomling', 'potted', 'hopper', 'shielded', 'monarch']
    },

    // Target priority modes for shooters.
    TARGET_MODES: [
      { id: 'front',  name: 'Front',  desc: 'Hit the front-most Gloomling in the lane.' },
      { id: 'strong', name: 'Strong', desc: 'Focus the highest-HP Gloomling in the lane.' },
      { id: 'boss',   name: 'Boss',   desc: 'Prioritize Bosses & Elites in the lane.' }
    ],

    // Coins
    REWARDS: {
      campaignFirst: [0, 100, 125, 150, 175, 200, 400, 250, 275, 300, 325, 350, 600, 375, 400, 425, 450, 475, 800,
        500, 525, 550, 575, 600, 1000, 650, 675, 700, 725, 750, 1500, 775, 800, 825, 850, 875, 2000], // index = stage level; first clear
      replayFraction: 0.3,                              // later clears pay 30% (rounded down to 5)
      replayDailyCap: 10,                               // paid replays (campaign + special) per local day; later ones pay 0
      starBonus: 20,                                    // coins for each NEW star earned on a stage (max 3 per stage)
      specialFirst: 250, specialReplay: 75,
      bossKill: { monarch: 100, eliteMonarch: 40, swampQueen: 70, rimeKing: 80, crystalMonarch: 120, kilnKing: 150, gloomEmperor: 250, starDevourer: 300 },     // paid per run on top of clear rewards
      endlessPerWave: 5, endlessCap: 200
    },

    UPGRADE_COSTS: [150, 400, 900], // cost of reaching tier 1, 2, 3
    REFUND_FREE_PER_DAY: 1,
    // Per tier: the stat values that REPLACE the base CFG.DEFENDERS values (cumulative: tier 2 lists everything).
    // `labels` are shown in the Upgrades tab, one per tier.
    UPGRADES: {
      // Intervals are below the base CFG produceInterval (12s), so "faster drops" really is faster.
      dewbloom: { labels: ['+5 dew per drop', '+10 dew per drop, faster drops', '+15 dew per drop, fastest drops'],
        tiers: [ { produceValue: 30 },
                 { produceValue: 35, produceInterval: 11 },
                 { produceValue: 40, produceInterval: 10 } ] },
      pipPod: { labels: ['Fires 8% faster', 'Fires 16% faster', 'Fires 24% faster'],
        tiers: [ { fireInterval: 1.334 }, { fireInterval: 1.218 }, { fireInterval: 1.102 } ] },
      stonecap: { labels: ['+20% HP', '+40% HP', '+60% HP'],
        tiers: [ { hp: 4800 }, { hp: 5600 }, { hp: 6400 } ] },
      emberGourd: { labels: ['+20% blast damage', 'Wider blast (5 tiles wide)', 'Cooldown 9s -> 7s'],
        tiers: [ { damage: 2160 }, { damage: 2160, radiusTilesX: 2.5 }, { damage: 2160, radiusTilesX: 2.5, cooldown: 7 } ] },
      frostThistle: { labels: ['Slow 55% speed, 9s', 'Slow 40% speed, 10s', 'Slow 35% speed, 12s'],
        tiers: [ { slowMult: 0.45, slowDuration: 9 }, { slowMult: 0.40, slowDuration: 10 }, { slowMult: 0.35, slowDuration: 12 } ] },
      twinPod: { labels: ['Fires 8% faster', 'Fires 16% faster', 'Three seeds per volley'],
        tiers: [ { fireInterval: 1.334 }, { fireInterval: 1.218 }, { fireInterval: 1.218, burstCount: 3 } ] },
      lumenBulb: { labels: ['Neighbours fire 20% faster', 'Lights a 5x5 area', 'Neighbours fire 25% faster'],
        tiers: [ { boostFireMult: 0.8 }, { boostFireMult: 0.8, lightRadius: 2 }, { boostFireMult: 0.75, lightRadius: 2 } ] },
      brambleMat: { labels: ['+25% thorn damage', '+50% thorn damage', 'Thorns also slow'],
        tiers: [ { tickDamage: 15 }, { tickDamage: 18 }, { tickDamage: 18, slows: true } ] },
      lilyRaft: { labels: ['+50% HP', '650 HP, 4s cooldown', '900 HP, 3s cooldown'],
        tiers: [ { hp: 450 }, { hp: 650, cooldown: 4 }, { hp: 900, cooldown: 3 } ] },
      reedLancer: { labels: ['+6 damage', '38 dmg, faster fire', '44 dmg, double volley'],
        tiers: [ { damage: 32 }, { damage: 38, fireInterval: 1.2 }, { damage: 44, fireInterval: 1.08, burstCount: 2, burstGap: 0.14 } ] },
      planterPot: { labels: ['+150 HP', '+350 HP, faster cooldown', '+600 HP, fastest cooldown'],
        tiers: [ { hp: 500 }, { hp: 700, cooldown: 4 }, { hp: 950, cooldown: 3 } ] },
      prismLily: { labels: ['Forks deal 18 damage', 'Bolts 28, forks 20 damage', 'Fires 15% faster'],
        tiers: [ { forkDamage: 18 }, { damage: 28, forkDamage: 20 }, { damage: 28, forkDamage: 20, fireInterval: 1.36 } ] },
      healingMoss: { labels: ['Heals 30 HP per pulse', 'Heals 36 HP per pulse', 'A pulse every 1.2s'],
        tiers: [ { healAmount: 30 }, { healAmount: 36 }, { healAmount: 36, healEvery: 1.2 } ] },
      solarVine: { labels: ['+5 dew per drop', 'Bites set it back half as much', '+10 dew per drop'],
        tiers: [ { growValues: [20, 35, 55] }, { growValues: [20, 35, 55], biteSetback: 3 }, { growValues: [25, 40, 60], biteSetback: 3 } ] },
      mirrorFern: { labels: ['Copies at 66% damage', '700 HP', 'Copies at 75% damage'],
        tiers: [ { copyDamage: 0.66 }, { copyDamage: 0.66, hp: 700 }, { copyDamage: 0.75, hp: 700 } ] },
      crystalThorn: { labels: ['+15% spike damage', '+30% spike damage', '1200 HP, strikes 15% faster'],
        tiers: [ { strikeDamage: 39 }, { strikeDamage: 44 }, { strikeDamage: 44, hp: 1200, strikeEvery: 1.28 } ] },
      kettlePoppy: { labels: ['Splash deals 34 damage', 'Coals 72, splash 38 damage', 'Fires 15% faster'],
        tiers: [ { splash: { damage: 34, radius: 1 } }, { damage: 72, splash: { damage: 38, radius: 1 } }, { damage: 72, splash: { damage: 38, radius: 1 }, fireInterval: 2.47 } ] },
      basaltBud: { labels: ['+25% HP', '+50% HP', 'Eruptions give back 70% HP'],
        tiers: [ { hp: 2500 }, { hp: 3000 }, { hp: 3000, bake: 0.7 } ] },
      gustDandelion: { labels: ['Blows every 8s', 'Reaches 5 tiles', 'Blows them back 1.2 tiles'],
        tiers: [ { gustEvery: 8 }, { gustEvery: 8, gustReach: 5 }, { gustEvery: 8, gustReach: 5, gustPush: 1.2 } ] },
      phoenixBloom: { labels: ['Fires 8% faster', 'Regrows after 9s, blast 450', 'Fires 20% faster'],
        tiers: [ { fireInterval: 1.334 }, { fireInterval: 1.334, rebirth: { damage: 450, radius: 1.5, time: 9, more: 6 } },
                 { fireInterval: 1.16, rebirth: { damage: 450, radius: 1.5, time: 9, more: 6 } } ] },
      sunLance: { labels: ['Beams deal 68 damage', 'Beams deal 80 damage', 'Fires 17% faster'],
        tiers: [ { lanceDamage: 68 }, { lanceDamage: 80 }, { lanceDamage: 80, lanceEvery: 3 } ] },
      rustNettle: { labels: ['Rust deals 22 damage', 'Armor takes 4x damage', 'Fires 20% faster'],
        tiers: [ { damage: 22 }, { damage: 22, armorMult: 4 }, { damage: 22, armorMult: 4, fireInterval: 1.12 } ] },
      satelliteDaisy: { labels: ['Starbeams deal 52 damage', 'Starbeams deal 62 damage', 'Fires 17% faster'],
        tiers: [ { satDamage: 52 }, { satDamage: 62 }, { satDamage: 62, satEvery: 1.75 } ] },
      novaBud: { labels: ['Bursts for 520', 'Charges in 11.5s', 'Bursts for 700 and 1,000 HP'],
        tiers: [ { novaDamage: 520 }, { novaDamage: 520, novaEvery: 11.5 }, { novaDamage: 700, novaEvery: 11.5, hp: 1000 } ] }
    },

    // Tasks. `stat` names refer to fields of the match report (see docs/META.md). Daily tasks: 3 chosen per local day
    // from DAILY_POOL with a date-seeded RNG; progress accumulates across matches that day.
    DAILY_COUNT: 3,
    DAILY_POOL: [
      { id: 'd-dew',      title: 'Dew harvest',     desc: 'Collect 300 dew from Dewblooms', stat: 'dewFromDewbloom', goal: 300, reward: 60 },
      { id: 'd-dig',      title: 'Garden tidy',     desc: 'Dig up 3 sprouts with the shovel [S]', stat: 'shoveled', goal: 3, reward: 40 },
      { id: 'd-clean',    title: 'Clean sweep',     desc: 'Clear a stage without using a sweeper', stat: 'cleanClears', goal: 1, reward: 80 },
      { id: 'd-pop',      title: 'Pop patrol',      desc: 'Pop 40 Gloomlings', stat: 'kills', goal: 40, reward: 50 },
      { id: 'd-endless',  title: 'Hold the line',   desc: 'Survive 8 waves in one Endless run', stat: 'endlessWavesBest', goal: 8, reward: 70, max: true },
      { id: 'd-plant',    title: 'Busy gardener',   desc: 'Plant 20 sprouts', stat: 'planted', goal: 20, reward: 40 }
    ],
    MILESTONES: [
      { id: 'm-first',    title: 'First bloom',     desc: 'Clear Stage 1', stat: 'campaignCleared', goal: 1, reward: 50, max: true },
      { id: 'm-tier2',    title: 'Green thumb',     desc: 'Upgrade any sprout to Tier 2', stat: 'maxTier', goal: 2, reward: 100, max: true },
      { id: 'm-monarch',  title: 'Dethroned',       desc: 'Defeat the Mire Monarch', stat: 'monarchKills', goal: 1, reward: 300 },
      { id: 'm-specials', title: 'Special forces',  desc: 'Clear every Special and Boss Gauntlet stage', stat: 'specialsCleared', goal: 36, reward: 400, max: true },
      { id: 'm-challenges', title: 'World gardener', desc: 'Clear all five Challenge stages', stat: 'challengesCleared', goal: 5, reward: 500, max: true },
      { id: 'm-expeditions', title: 'Pathfinder',   desc: 'Clear all five Expeditions', stat: 'expeditionsCleared', goal: 5, reward: 500, max: true },
      { id: 'm-marsh',    title: 'Mist walker',     desc: 'Clear every Misty Marsh stage', stat: 'campaignCleared', goal: 12, reward: 500, max: true },
      { id: 'm-canopy',   title: 'Canopy climber',  desc: 'Clear every Crystal Canopy stage', stat: 'campaignCleared', goal: 18, reward: 700, max: true },
      { id: 'm-ember',    title: 'Fire walker',     desc: 'Clear every Ember Hollow stage', stat: 'campaignCleared', goal: 24, reward: 900, max: true },
      { id: 'm-citadel',  title: 'Light bringer',   desc: 'Clear every Gloom Citadel stage', stat: 'campaignCleared', goal: 30, reward: 1500, max: true },
      { id: 'm-orbit',    title: 'One giant leaf',  desc: 'Clear every Starlight Orbit stage', stat: 'campaignCleared', goal: 36, reward: 2000, max: true },
      { id: 'm-garden',   title: 'Coin gardener',   desc: 'Raise and sell 5 crops in the Coin Garden', stat: 'gardenHarvests', goal: 5, reward: 80 },
      { id: 'm-endless',  title: 'Unbending',       desc: 'Survive 20 waves in one Endless run', stat: 'endlessWavesBest', goal: 20, reward: 250, max: true },
      { id: 'm-mutator',  title: 'Daredevil',       desc: 'Win 3 runs with a Mutator active', stat: 'mutatorWins', goal: 3, reward: 200 },
      { id: 'm-ascend',   title: 'Ascended gardener', desc: 'Clear any stage on Ascension NG+3 or higher', stat: 'maxAscension', goal: 3, reward: 350, max: true }
    ],

    // Coin Garden: plant a seed, raise it through STAGES equal growth stages, sell the full-grown crop.
    // Between stages the crop is thirsty and stops growing until it is watered (it never dies).
    // The first crop is free and unlimited, so the garden never gets stuck. The others need seed packets, which Gloomlings
    // drop in battle: DROP_CHANCES = chance of 0, 1, 2 packets in one match; dropWeight = how common each seed is.
    // Ids are sprout ids (for the art).
    GARDEN: {
      PLOTS: 3, STAGES: 3,
      PLOT_COSTS: [300, 700, 1500],   // coins for the 4th, 5th and 6th pot
      DROP_CHANCES: [0.25, 0.45, 0.30], DROP_WITHIN_KILLS: 25, // Endless has no fixed size: its packets come in the first 25 pops
      CROPS: [
        { id: 'dewbloom',   free: true,    growSeconds: 300,  sell: 30 },
        { id: 'pipPod',     dropWeight: 7, seedCost: 50, growSeconds: 900,  sell: 150 },
        { id: 'emberGourd', dropWeight: 3, seedCost: 200, growSeconds: 2700, sell: 500 }
      ]
    },

    // Stars per stage (campaign and special): 1 = cleared, 2 = no house guard lost, 3 = no guard and no sprout lost.
    STARS: { max: 3 },

    // Daily Challenge: one stage per local day, same seed for everyone, with one twist. Opens after `requires` is cleared.
    // The base stage is picked by date from `pool`, among stages the player has unlocked.
    DAILY_CHALLENGE: {
      requires: 'c2', reward: 150,
      pool: ['c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 's-dusk', 's-choke',
        'c13', 'c14', 'c15', 'c16', 'c17', 'c19', 'c20', 'c21', 'c22', 'c23', 'c25', 'c26', 'c27', 'c28', 'c31', 'c32', 'c33'],
      modifiers: [
        { id: 'tough',  name: 'Tough crowd', desc: 'Gloomlings have 25% more HP.' },
        { id: 'fast',   name: 'Rush hour',   desc: 'Gloomlings walk 15% faster.' },
        { id: 'dry',    name: 'Dry spell',   desc: 'Sky dew drops less often.' },
        { id: 'rich',   name: 'Head start',  desc: 'Start with 200 dew, but Gloomlings are 15% tougher.' },
        { id: 'fog',    name: 'Pea soup',    desc: 'Fog covers the right half of the lawn.' }
      ]
    },

    // Optional stage mutators: toggled before a run for extra difficulty and coin rewards.
    MUTATORS: [
      { id: 'ironRoots',   name: 'Iron Swarm',   desc: 'Gloomlings have +30% HP and armor.',         coinBonus: 0.25 },
      { id: 'swiftStride', name: 'Bramble Rush', desc: 'Gloomlings walk 20% faster.',                coinBonus: 0.25 },
      { id: 'scarceSky',   name: 'Dry Canopy',   desc: 'Sky dew drops 50% less often.',              coinBonus: 0.30 },
      { id: 'glassHouse',  name: 'No Guards',    desc: 'House Sweeper Beetles are disabled.',        coinBonus: 0.40 },
      { id: 'overbloom',   name: 'Wild Weather', desc: 'Weather rolls in twice as fast (all stages).', coinBonus: 0.20 }
    ],

    // Endless 5-wave blessings: 3 random choices offered after every 5th wave in Endless Survival.
    BLESSINGS: [
      { id: 'rapidRoots', name: 'Sunlit Quiver',  tag: 'Offense', desc: 'All shooters fire 12% faster (stacks).' },
      { id: 'deepDew',    name: 'Dew Reservoir',  tag: 'Economy', desc: 'Gain +125 Dew now; Dewblooms drop +10 extra Dew.' },
      { id: 'ironBark',   name: 'Iron Bark',      tag: 'Defense', desc: 'All sprouts gain +25% max HP and heal +25%.' },
      { id: 'frostBite',  name: 'Deep Frost',     tag: 'Control', desc: 'Frost slows last +2s longer; all seeds deal +20% damage.' },
      { id: 'superSurge', name: 'Overcharge',     tag: 'Special', desc: 'Fill Super Bloom to 100% and cut next charge cost by 2.' },
      { id: 'guardRally', name: 'Beetle Rally',   tag: 'Safety',  desc: 'Restore 1 spent House Guard (or +150 Dew if none spent).' }
    ],

    // Garden Synergies: positional sprout pairings that grant passive bonuses during a match.
    SYNERGIES: [
      { id: 'frostShatter', name: 'Shatter Chill',  pair: 'Frost Thistle + Shooter (same lane)', desc: 'Shooters in the same lane as a Frost Thistle deal +20% damage to chilled foes.' },
      { id: 'sunBramble',   name: 'Sunlit Thorns',  pair: 'Bramble Mat + Lumen Bulb (adjacent)', desc: 'Bramble Mats next to a Lumen Bulb or Hearth Lantern tick 25% faster.' },
      { id: 'fortressWall', name: 'Living Bastion', pair: 'Dewbloom directly behind Stonecap',   desc: 'Stonecaps with a Dewbloom behind them regenerate 15 HP/s.' },
      { id: 'twinPrism',    name: 'Refraction Volley', pair: 'Twin Pod + Prism Lily (adjacent)', desc: 'Twin Pods adjacent to a Prism Lily fire 15% faster.' }
    ],

    // Garden Mastery: a sprout earns experience in every match it is planted in. A level unlocks a look and pays coins once.
    // Mastery never touches match numbers: no damage, health, cost or cooldown. js/looks.js draws the looks.
    MASTERY: {
      perPlant: 2, plantCap: 10,     // experience per planting, up to this many plantings a match
      win: 12, perWave: 1,           // extra for a win; without one, per wave survived up to `win`
      minTime: 45,                   // shorter matches teach nothing
      levels: [
        { xp: 60,   kind: 'fx',   id: 'glimmer',  name: 'Glimmer',          desc: 'Small lights twinkle around it',  coins: 20 },
        { xp: 180,  kind: 'skin', id: 'dawn',     name: 'Dawn colours',     desc: 'Peach and rose, like first light', coins: 40 },
        { xp: 400,  kind: 'fx',   id: 'petals',   name: 'Drifting petals',  desc: 'Petals circle around it',         coins: 60 },
        { xp: 750,  kind: 'skin', id: 'midnight', name: 'Midnight colours', desc: 'Deep violet with tiny stars',     coins: 80 },
        { xp: 1200, kind: 'skin', id: 'gilded',   name: 'Gilded',           desc: 'Polished gold on a glowing ring', coins: 120 }
      ]
    },

    // Garden Museum: a Gloomling's exhibit improves with the number popped. Relics come home from cleared Expeditions.
    MUSEUM: {
      tiers: [{ pops: 1, name: 'Sketch' }, { pops: 25, name: 'Study' }, { pops: 150, name: 'Masterpiece' }],
      relics: [
        { id: 'relic-harvest',  stage: 's-harvest',  name: 'Golden Pumpkin',   lore: 'The last crop of the season. Nobody could bring themselves to cook it.' },
        { id: 'relic-crystal',  stage: 's-crystal',  name: 'First Light Shard', lore: 'A splinter of the first crystal to wake. It still hums at dusk.' },
        { id: 'relic-guardian', stage: 's-guardian', name: 'Guardian Petal',   lore: 'One petal, as wide as an umbrella. It smells of rain.' },
        { id: 'relic-rift',     stage: 's-rift',     name: 'Rift Stitch',      lore: 'The knot that closed the Great Rift. Do not pull the loose end.' },
        { id: 'relic-time',     stage: 's-time',     name: 'Borrowed Hour',    lore: 'An hourglass that runs upward. The garden asks for it back every spring.' }
      ]
    },

    // Boss Codex, in the order bosses are met. Facts and numbers come from CFG.ENEMIES; this is the story and the advice.
    BOSS_CODEX: [
      { type: 'monarch', title: 'Lord of the Mire', lore: 'He crowned himself with a bucket hoop and has never been told it is not gold.',
        abilities: ['Calls two Gloomlings every 12 seconds', 'Below 60% he slams planted tiles', 'Below 30% he walks much faster'], tip: 'Chill does nothing while the crown holds. Break it first, then slow him.' },
      { type: 'eliteMonarch', title: 'The understudies', lore: 'Twins, cousins or a very good mirror. They finish each other\'s snacks.',
        abilities: ['Often arrive in pairs', 'Call a Gloomling every 14 seconds'], tip: 'Bring one down at a time. Two half-beaten bosses still eat twice as much.' },
      { type: 'swampQueen', title: 'Keeper of the sludge', lore: 'She only wanted a bigger pond. The pond wanted a bigger queen.',
        abilities: ['Spits sludge under planted sprouts', 'Two pools at a time below 30%', 'Toxlings follow her'], tip: 'An Ember Gourd burns the sludge away and hurts her too.' },
      { type: 'rimeKing', title: 'The long winter', lore: 'He came for one cold evening and forgot how to leave.',
        abilities: ['Breath freezes the four tiles in front of him', 'Below 60% it reaches the next lane too', 'Chill never slows him'], tip: 'Hearth Lamps thaw frozen sprouts. Keep one near your shooters.' },
      { type: 'crystalMonarch', title: 'Heart of Eternity', lore: 'The canopy grew a crown, and the crown grew a king around itself.',
        abilities: ['Marks planted tiles, then drops shards on them', 'One more shard in every phase', 'A smaller crown grows back at 65% and 30%'], tip: 'Plant something cheap to draw the shards away from your best sprouts.' },
      { type: 'kilnKing', title: 'Master of the forge', lore: 'He has baked every crown in this garden, and kept the hottest one for himself.',
        abilities: ['Sets a whole column on fire, two below 65%', 'Every new phase makes all the vents erupt', 'Cinder Gloomlings follow him'], tip: 'A Basalt Bud keeps the fire off the tiles around it. Spread the rest over more columns.' },
      { type: 'gloomEmperor', title: 'The last crown', lore: 'Every king in this garden once knelt to him. Now they lend him their thunder.',
        abilities: ['Uses the powers of the fallen kings in turn: crystal, fire, hex, frost', 'A smaller crown grows back at 65% and 30%, and every shadow gate opens', 'Below 65% he slams planted tiles'], tip: 'Rust Nettles eat his crown, Sun Lances ignore the dark. Keep a Basalt Bud by your best column.' },
      { type: 'starDevourer', title: 'The hungry dark', lore: 'It ate a star for breakfast, and then the breakfast table. Your garden smells like dessert.',
        abilities: ['Opens black holes that swallow every seed in the lane', 'Throws falling stars at your sprouts', 'Changes lanes, and grows a smaller crown back at 65% and 30%'], tip: 'Sun Lances, Satellite Daisies and coals ignore black holes. Save a comet for his crown.' }
    ],

    // Achievements: granted automatically (no claim) the first time their rule is met; `reward` coins are paid then.
    // `rule` names are evaluated in js/meta.js.
    ACHIEVEMENTS: [
      { id: 'a-first-win', title: 'Sprouted',        desc: 'Win any stage',                                  rule: 'anyWin',        reward: 25 },
      { id: 'a-3star',     title: 'Flawless',        desc: 'Earn 3 stars on a stage',                         rule: 'threeStars',    reward: 50 },
      { id: 'a-allstars',  title: 'Star gardener',   desc: 'Earn 3 stars on every Sunny Garden stage',        rule: 'allStarsArea1', reward: 300 },
      { id: 'a-rockless',  title: 'Rockless',        desc: 'Clear Mire Throne without planting a Stonecap',   rule: 'rockless',      reward: 150 },
      { id: 'a-twin',      title: 'Twin crowns',     desc: 'Clear the Glass Conservatory',                    rule: 'twinCrowns',    reward: 150 },
      { id: 'a-marsh',     title: 'Through the mist', desc: 'Clear Heart of the Mire',                        rule: 'marshFinal',    reward: 200 },
      { id: 'a-canopy',    title: 'Heart of glass',  desc: 'Clear Heart of Eternity',                         rule: 'stage:c18',     reward: 300 },
      { id: 'a-ember',     title: 'Heat proof',      desc: 'Clear Throne of Embers',                          rule: 'stage:c24',     reward: 400 },
      { id: 'a-orbit',     title: 'Beyond the fence', desc: 'Clear The Last Star',                           rule: 'stage:c36',     reward: 800 },
      { id: 'a-starfall',  title: 'Make a wish',     desc: 'Clear Starfall',                                  rule: 'cleared:s-starfall', reward: 200 },
      { id: 'a-horizon',   title: 'No way back',     desc: 'Clear Event Horizon',                             rule: 'cleared:s-horizon', reward: 700 },
      { id: 'a-citadel',   title: 'Let there be light', desc: 'Clear The Last Throne',                        rule: 'stage:c30',     reward: 600 },
      { id: 'a-night',     title: 'Wide awake',      desc: 'Clear Endless Night',                             rule: 'cleared:s-nightfall', reward: 300 },
      { id: 'a-cataclysm', title: 'Everything at once', desc: 'Clear Cataclysm',                              rule: 'cleared:s-cataclysm', reward: 400 },
      { id: 'a-kings',     title: 'Kingslayer',      desc: 'Clear War of the Kings',                          rule: 'cleared:s-kings', reward: 600 },
      { id: 'a-forge',     title: 'Crown breaker',   desc: 'Clear Crown Forge',                               rule: 'cleared:s-forge', reward: 250 },
      { id: 'a-endless30', title: 'Unbreakable',     desc: 'Survive 30 waves in one Endless run',             rule: 'endless30',     reward: 300 },
      { id: 'a-daily',     title: 'Daily dew',       desc: 'Win a Daily Challenge',                           rule: 'dailyWin',      reward: 50 },
      { id: 'a-tier3',     title: 'Full bloom',      desc: 'Raise any sprout to Tier 3',                      rule: 'tier3',         reward: 100 },
      { id: 'a-hoard',     title: 'Coin hoard',      desc: 'Hold 2,000 coins at once',                        rule: 'hoard',         reward: 100 },
      { id: 'a-mutator-3', title: 'Wild gardener',   desc: 'Win a stage with 3 or more Mutators active',      rule: 'mutator3',      reward: 250 },
      // 'name:argument' rules: stage:<campaign id>, cleared:<stage id>, challenges:<n>, fierce:<n>, forms:<n>, perfect:<n>, stars:<n>,
      // mastery:<level any sprout reached>, relics:<n>, bosses:<n>
      { id: 'a-swamp',     title: 'Sludge buster',   desc: 'Clear Toxic Swamp',                               rule: 'cleared:s-swamp',  reward: 100 },
      { id: 'a-frozen',    title: 'Warm hands',      desc: 'Clear Frozen Garden',                             rule: 'cleared:s-frozen', reward: 100 },
      { id: 'a-moon',      title: 'Early riser',     desc: 'See the dawn in Moonlight Survival',              rule: 'cleared:s-moon',   reward: 100 },
      { id: 'a-sky',       title: 'Head in the clouds', desc: 'Clear Sky Garden',                             rule: 'cleared:s-sky',    reward: 100 },
      { id: 'a-rush',      title: 'Five for five',   desc: 'Beat all five bosses of Boss Rush',               rule: 'cleared:s-rush',   reward: 150 },
      { id: 'a-fierce',    title: 'Fierce heart',    desc: 'Clear a Challenge stage on Fierce',               rule: 'fierce:1',         reward: 200 },
      { id: 'a-fierce5',   title: 'Nothing scares me', desc: 'Clear all five Challenge stages on Fierce',     rule: 'fierce:5',         reward: 500 },
      { id: 'a-forms3',    title: 'New leaves',      desc: 'Unlock 3 evolved forms',                          rule: 'forms:3',          reward: 150 },
      { id: 'a-perfect',   title: 'Perfect strain',  desc: 'Perfect an evolved form',                         rule: 'perfect:1',        reward: 150 },
      { id: 'a-harvest',   title: 'Full cart',       desc: 'Clear Harvest Defense',                           rule: 'cleared:s-harvest',  reward: 100 },
      { id: 'a-crystal',   title: 'Bright idea',     desc: 'Clear Crystal Garden',                            rule: 'cleared:s-crystal',  reward: 100 },
      { id: 'a-guardian',  title: 'Bodyguard',       desc: 'Clear Guardian Bloom',                            rule: 'cleared:s-guardian', reward: 100 },
      { id: 'a-rift',      title: 'Door closer',     desc: 'Clear Rift Dimension',                            rule: 'cleared:s-rift',     reward: 100 },
      { id: 'a-time',      title: 'Deja vu',         desc: 'Clear Time Garden',                               rule: 'cleared:s-time',     reward: 150 },
      { id: 'a-stars60',   title: 'Night sky',       desc: 'Earn 60 stars in total',                          rule: 'stars:60',         reward: 300 },
      { id: 'a-mastery',   title: 'Old friends',     desc: 'Raise a sprout to mastery level 3',               rule: 'mastery:3',        reward: 100 },
      { id: 'a-gilded',    title: 'Worth its weight', desc: 'Raise a sprout to mastery level 5',              rule: 'mastery:5',        reward: 250 },
      { id: 'a-relics',    title: 'Curator',         desc: 'Bring home all five Expedition relics',           rule: 'relics:5',         reward: 250 },
      { id: 'a-codex',     title: 'Crown collector', desc: 'Beat every boss in the Boss Codex',               rule: 'bosses:8',         reward: 250 },
      { id: 'a-synergy',   title: 'Master botanist', desc: 'Win a stage with 2 or more Garden Synergies active', rule: 'synergy2',      reward: 150 },
      { id: 'a-ascend-5',  title: 'Apex bloom',      desc: 'Clear any stage on Ascension NG+5',               rule: 'ascension5',       reward: 400 },
      { id: 'a-combo-20',  title: 'Chain reaction',  desc: 'Reach a 20x Pop Combo Streak in one match',       rule: 'combo20',          reward: 150 },
      { id: 'a-bold-call', title: 'Bring it on',     desc: 'Call 10 waves early across your runs',            rule: 'boldCall10',       reward: 150 }
    ],

    // Tactical Contracts: one-time challenge objectives evaluated on stage victory and claimed for coin rewards.
    CONTRACTS: [
      { id: 'ct-no-gourd',    title: 'Cold Steel',       tag: 'Tactical', desc: 'Win any stage without planting an Ember Gourd.',    rule: 'noGourd',      reward: 150 },
      { id: 'ct-minimal',     title: 'Lean Garden',      tag: 'Economy',  desc: 'Win any stage planting 10 or fewer sprouts.',       rule: 'lean10',       reward: 200 },
      { id: 'ct-water-dry',   title: 'Tide Tamer',       tag: 'Water',    desc: 'Win any Water stage without losing a House Guard.', rule: 'waterClean',   reward: 250 },
      { id: 'ct-roof-clean',  title: 'Skyline Sentinel', tag: 'Rooftop',  desc: 'Win any Rooftop stage without losing a sprout.',    rule: 'roofFlawless', reward: 250 },
      { id: 'ct-mutator-duo', title: 'Double Dare',      tag: 'Mutator',  desc: 'Win any stage with 2 or more Mutators active.',     rule: 'mutator2',     reward: 300 },
      { id: 'ct-no-guards',   title: 'Zero Margin',      tag: 'Hardcore', desc: 'Win any stage with the No Guards Mutator active.',  rule: 'noGuardsWin',  reward: 400 }
    ]
  };
})();
