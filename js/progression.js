/* Bloom Brigade: progression data (stages, unlocks, upgrades, tasks, garden, rewards, endless).
 * Owned by the lead. DATA ONLY: no logic, no DOM. Logic lives in js/stages.js, js/meta.js, js/game.js.
 * Wave entries use the same format as CFG.WAVES (see config.js). Enemy ids refer to CFG.ENEMIES.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var G = 'gloomling', CAP = 'capped', POT = 'potted', HOP = 'hopper', BAN = 'banner',
      MON = 'monarch', ELITE = 'eliteMonarch';

  BB.PROG = {
    SAVE_KEY: 'bb.save',
    SAVE_VERSION: 1,

    // Enemy scaling per stage level n (1-based): hp *= 1 + HP_PER_LEVEL*(n-1), etc.
    SCALING: { HP_PER_LEVEL: 0.12, ARMOR_PER_LEVEL: 0.10, SPEED_PER_LEVEL: 0.03, SPEED_MAX_MULT: 1.2 },

    // Campaign: cleared in order. `sprouts` = sprouts available in this stage.
    // `unlocks` = sprout granted when this stage is cleared the first time (it becomes available from the next stage on).
    CAMPAIGN: [
      { id: 'c1', name: 'Green Lawn', level: 1, sprouts: ['dewbloom', 'pipPod'], unlocks: 'stonecap',
        enemies: [G],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 0,   enemies: [G] },
          { delay: 24, minGap: 12, hpTrigger: 0.4, stagger: 3.0, enemies: [G, G] },
          { delay: 24, minGap: 12, hpTrigger: 0.3, stagger: 1.6, flag: true, final: true, enemies: [G, G, G, G] }
        ] },
      { id: 'c2', name: 'Garden Gate', level: 2, sprouts: ['dewbloom', 'pipPod', 'stonecap'], unlocks: 'frostThistle',
        enemies: [G, CAP],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 0,   enemies: [G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 2.5, enemies: [G, CAP] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 2.0, enemies: [G, G, CAP] },
          { delay: 24, minGap: 12, hpTrigger: 0.3, stagger: 1.2, flag: true, final: true, enemies: [G, CAP, G, CAP, G] }
        ] },
      { id: 'c3', name: 'Mossy Rows', level: 3, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle'], unlocks: 'emberGourd',
        enemies: [G, CAP, BAN],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 2.0, enemies: [G, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 2.0, enemies: [CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.8, enemies: [G, CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.6, enemies: [CAP, CAP, G] },
          { delay: 26, minGap: 12, hpTrigger: 0.3, stagger: 0.9, flag: true, final: true, enemies: [BAN, G, CAP, G, CAP, G] }
        ] },
      { id: 'c4', name: 'Puddle Path', level: 4, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd'], unlocks: 'twinPod',
        enemies: [G, CAP, BAN, HOP],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 2.0, enemies: [G, HOP] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.8, enemies: [CAP, G, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.6, enemies: [HOP, CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.5, enemies: [G, CAP, HOP, G] },
          { delay: 26, minGap: 12, hpTrigger: 0.3, stagger: 0.8, flag: true, final: true, enemies: [BAN, CAP, HOP, G, CAP, G, HOP] }
        ] },
      { id: 'c5', name: 'Thorny Hedge', level: 5, sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd', 'twinPod'], unlocks: null,
        enemies: [G, CAP, BAN, HOP, POT],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 2.0, enemies: [G, CAP] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 2.0, enemies: [POT, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.6, enemies: [HOP, CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.4, enemies: [POT, CAP, G, HOP] },
          { delay: 26, minGap: 12, hpTrigger: 0.3, stagger: 0.8, flag: true, final: true, enemies: [BAN, POT, CAP, HOP, G, CAP, G, POT] }
        ] },
      { id: 'c6', name: 'Mire Throne', level: 6, final: true, boss: MON,
        sprouts: ['dewbloom', 'pipPod', 'stonecap', 'frostThistle', 'emberGourd', 'twinPod'], unlocks: null,
        enemies: [G, CAP, BAN, HOP, POT, MON],
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 1.8, enemies: [CAP, G, HOP] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.6, enemies: [POT, G, CAP] },
          { delay: 24, minGap: 12, hpTrigger: 0.35, stagger: 0.9, flag: true, enemies: [BAN, G, CAP, HOP, G, POT] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.4, enemies: [CAP, POT, HOP, G, CAP] },
          { delay: 30, minGap: 14, hpTrigger: 0.3, stagger: 1.2, flag: true, final: true, boss: true,
            enemies: [MON, BAN, G, CAP, POT, HOP, G] }
        ] }
    ],

    // Special stages: unlocked when `requires` (a campaign stage id) is cleared. They use every sprout the
    // player has unlocked so far. 5 waves, wave 5 has a boss.
    SPECIALS: [
      { id: 's-dusk', name: 'Dusk Watch', badge: 'Low dew', requires: 'c2', level: 3, boss: ELITE,
        desc: 'Night falls: sky dew drips only every 7-9s. Dewblooms are your lifeline.',
        rules: { skyDewMin: 7, skyDewMax: 9, skyDewFirst: 6, skyDewValue: 25, dusk: true },
        waves: [
          { delay: 22, minGap: 0,  hpTrigger: 0,   stagger: 2.0, enemies: [G, G] },
          { delay: 24, minGap: 12, hpTrigger: 0.4, stagger: 2.0, enemies: [CAP, G] },
          { delay: 24, minGap: 12, hpTrigger: 0.4, stagger: 1.6, enemies: [G, CAP, G] },
          { delay: 24, minGap: 12, hpTrigger: 0.4, stagger: 1.4, enemies: [CAP, BAN, G, G] },
          { delay: 28, minGap: 14, hpTrigger: 0.3, stagger: 1.0, flag: true, final: true, boss: true, enemies: [ELITE, G, CAP, G, CAP] }
        ] },
      { id: 's-choke', name: 'Chokepoint', badge: 'Split lanes', requires: 'c4', level: 5, boss: ELITE,
        desc: 'Brambles close two lanes and block tiles. Walls and bursts win here.',
        rules: { lanesOpen: [false, true, true, true, false], blocked: [[1, 3], [3, 3], [2, 6], [1, 7], [3, 7]] },
        waves: [
          { delay: 20, minGap: 0,  hpTrigger: 0,   stagger: 1.6, enemies: [G, CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.4, enemies: [CAP, HOP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.2, enemies: [POT, G, CAP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.0, enemies: [HOP, CAP, POT, G, G] },
          { delay: 28, minGap: 14, hpTrigger: 0.3, stagger: 0.9, flag: true, final: true, boss: true, enemies: [ELITE, BAN, CAP, POT, G, HOP] }
        ] },
      { id: 's-gauntlet', name: 'Banner Gauntlet', badge: 'Boss rush', requires: 'c6', level: 7, boss: MON,
        desc: 'Armored swarm after armored swarm, then the Mire Monarch itself.',
        rules: {},
        waves: [
          { delay: 18, minGap: 0,  hpTrigger: 0,   stagger: 1.0, flag: true, enemies: [BAN, CAP, CAP, G, CAP] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.0, flag: true, enemies: [BAN, POT, CAP, G, POT] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 0.9, flag: true, enemies: [BAN, POT, HOP, CAP, POT, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 0.9, flag: true, enemies: [BAN, POT, POT, CAP, HOP, CAP, G] },
          { delay: 30, minGap: 14, hpTrigger: 0.3, stagger: 1.0, flag: true, final: true, boss: true, enemies: [MON, BAN, POT, CAP, HOP, POT] }
        ] },
      { id: 's-conservatory', name: 'Glass Conservatory', badge: 'Twin Boss', requires: 'c6', level: 8, boss: MON,
        desc: 'Dusk conservatory with center pillars. Survive an Elite Vanguard and the Mire Monarch.',
        rules: { dusk: true, skyDewMin: 3.5, skyDewMax: 4.5, skyDewMaxActive: 4, skyDewValue: 15, blocked: [[1, 4], [3, 4]] },
        waves: [
          { delay: 18, minGap: 0,  hpTrigger: 0,   stagger: 1.4, enemies: [CAP, G, HOP] },
          { delay: 20, minGap: 10, hpTrigger: 0.4, stagger: 1.2, enemies: [POT, CAP, HOP, G] },
          { delay: 22, minGap: 10, hpTrigger: 0.4, stagger: 1.0, flag: true, enemies: [BAN, POT, CAP, HOP, CAP, POT] },
          { delay: 24, minGap: 12, hpTrigger: 0.35, stagger: 1.0, enemies: [ELITE, POT, HOP, CAP, G] },
          { delay: 30, minGap: 14, hpTrigger: 0.3, stagger: 1.1, flag: true, final: true, boss: true, enemies: [MON, ELITE, BAN, POT, HOP, CAP] }
        ] }
    ],

    // Endless Survival: always open; uses the player's unlocked sprouts. Waves are generated deterministically.
    ENDLESS: {
      id: 'endless', name: 'Endless Survival',
      firstDelay: 18, waveDelay: 20, minGap: 8, hpTrigger: 0.4,
      enemiesBase: 2, enemiesPerWave: 0.8,       // count = floor(base + perWave * waveNumber)
      hpPerWave: 0.08, armorPerWave: 0.06, speedPerWave: 0.01, speedMaxMult: 1.35,
      flagEvery: 5,                              // every 5th wave is a flag swarm (banner leads it)
      eliteEvery: 10,                            // every 10th wave also brings an Elite Monarch
      pool: [ { id: G, fromWave: 1, weight: 5 }, { id: CAP, fromWave: 3, weight: 3 }, { id: BAN, fromWave: 5, weight: 1 },
              { id: HOP, fromWave: 7, weight: 2 }, { id: POT, fromWave: 9, weight: 2 } ],
      bestKeep: 5
    },

    // Coins
    REWARDS: {
      campaignFirst: [0, 100, 125, 150, 175, 200, 400], // index = stage level; first clear
      replayFraction: 0.3,                              // later clears pay 30% (rounded down to 5)
      specialFirst: 250, specialReplay: 75,
      bossKill: { monarch: 100, eliteMonarch: 40 },     // paid per run on top of clear rewards
      endlessPerWave: 5, endlessCap: 200
    },

    UPGRADE_COSTS: [150, 400, 900], // cost of reaching tier 1, 2, 3
    REFUND_FREE_PER_DAY: 1,
    // Per tier: the stat values that REPLACE the base CFG.DEFENDERS values (cumulative: tier 2 lists everything).
    // `labels` are shown in the Upgrades tab, one per tier.
    UPGRADES: {
      dewbloom: { labels: ['+5 dew per drop, shorter phase-out', '+10 dew per drop, faster drops', '+15 dew per drop, shortest phase-out'],
        tiers: [ { produceValue: 30, phaseDurationMin: 2.5, phaseDurationMax: 3.5 },
                 { produceValue: 35, phaseDurationMin: 2.5, phaseDurationMax: 3.5, produceInterval: 20 },
                 { produceValue: 40, phaseDurationMin: 2.0, phaseDurationMax: 3.0, produceInterval: 18 } ] },
      pipPod: { labels: ['Fires 8% faster', 'Fires 16% faster', 'Fires 24% faster'],
        tiers: [ { fireInterval: 1.334 }, { fireInterval: 1.218 }, { fireInterval: 1.102 } ] },
      stonecap: { labels: ['+20% HP', '+40% HP', '+60% HP'],
        tiers: [ { hp: 4800 }, { hp: 5600 }, { hp: 6400 } ] },
      emberGourd: { labels: ['+20% blast damage', 'Wider blast (5 tiles wide)', 'Cooldown 45s -> 35s'],
        tiers: [ { damage: 2160 }, { damage: 2160, radiusTilesX: 2.5 }, { damage: 2160, radiusTilesX: 2.5, cooldown: 35 } ] },
      frostThistle: { labels: ['Slow 55% speed, 9s', 'Slow 40% speed, 10s', 'Slow 35% speed, 12s'],
        tiers: [ { slowMult: 0.45, slowDuration: 9 }, { slowMult: 0.40, slowDuration: 10 }, { slowMult: 0.35, slowDuration: 12 } ] },
      twinPod: { labels: ['Fires 8% faster', 'Fires 16% faster', 'Three seeds per volley'],
        tiers: [ { fireInterval: 1.334 }, { fireInterval: 1.218 }, { fireInterval: 1.218, burstCount: 3 } ] }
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
      { id: 'm-specials', title: 'Special forces',  desc: 'Clear every special stage', stat: 'specialsCleared', goal: 3, reward: 400, max: true },
      { id: 'm-garden',   title: 'Coin gardener',   desc: 'Harvest the Coin Garden 5 times', stat: 'gardenHarvests', goal: 5, reward: 80 },
      { id: 'm-endless',  title: 'Unbending',       desc: 'Survive 20 waves in one Endless run', stat: 'endlessWavesBest', goal: 20, reward: 250, max: true }
    ],

    GARDEN: { PLOTS: 3, GROW_SECONDS: 600, HARVEST_COINS: 20 }
  };
})();
