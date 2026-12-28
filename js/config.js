/* Bloom Brigade — single source of truth for layout, balance and waves.
 * Owned by the lead (integration). Other modules READ this; do not edit without coordinating.
 * All distances are LOGICAL pixels on a 1280x720 stage. All times are SECONDS of sim time.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var CFG = {
    STAGE_W: 1280,
    STAGE_H: 720,

    // Fixed-step simulation
    SIM_STEP: 1 / 60,       // seconds per simulation tick
    MAX_FRAME_DT: 0.05,     // real frame delta is clamped to this before accumulating
    MAX_STEPS_PER_FRAME: 5,

    // Lawn grid
    ROWS: 5,
    COLS: 9,
    LAWN_X: 220,            // left edge of column 0
    LAWN_Y: 130,            // top edge of row 0
    TILE_W: 100,
    TILE_H: 114,            // 5 * 114 = 570 -> lawn bottom at 700
    HUD_H: 118,             // HUD band at top of stage (y 0..HUD_H)

    // Lane / hitbox constants
    ENEMY_SPAWN_X: 1200,    // enemies spawn here (just right of lawn, which ends at 1120)
    ENEMY_HALF_W: 22,       // enemy body half width for projectile hits
    DEFENDER_HALF_W: 32,    // defender body half width for bite checks
    TARGET_MAX_X: 1150,     // shooters only engage enemies with x <= this
    HOUSE_X: 150,           // enemy reaching x < HOUSE_X with its lane sweeper used => LOSS
    CLEANUP_MARGIN: 80,     // entities beyond stage +/- this are removed

    // Economy
    START_DEW: 50,
    DEW_VALUE: 25,
    SKY_DEW_VALUE: 10,      // small sky trickle (+10) so Dewblooms (+25) are essential
    SKY_DEW_FIRST: 4.0,     // first sky water drop at t=4s
    SKY_DEW_INTERVAL: 4.0,  // nominal sky drop cadence (seconds)
    SKY_DEW_MIN: 4.0,       // minimum seconds between sky drops
    SKY_DEW_MAX: 4.0,       // maximum seconds between sky drops
    SKY_DEW_MAX_ACTIVE: 6,  // cap uncollected sky drops so long waves cannot flood the lawn
    SKY_DEW_FALL_SPEED: 70, // px/s
    PICKUP_TTL: 9,          // seconds a landed pickup stays before vanishing (fades over last 2s)
    PICKUP_RADIUS: 34,      // click/hover pickup radius
    PICKUP_MAGNET_SPEED: 1400, // px/s flight to the dew counter once collected
    DEW_COUNTER_POS: { x: 70, y: 60 }, // where collected dew flies to (HUD dew counter center)
    SHOVEL_REFUND: 0.5,     // fraction of cost refunded (rounded down to multiple of 5)

    // Sweeper Beetle (last-line clear, 1 per lane, consumed on trigger)
    SWEEPER_X: 175,         // resting x of each lane's beetle
    SWEEPER_TRIGGER_X: 205, // enemy x below this in a lane with READY beetle triggers it
    SWEEPER_SPEED: 520,     // px/s

    // House guards: the five lanes are each held by ONE guard posted at the house, and that guard IS the
    // lane's Sweeper Beetle. The first Gloomling to reach the house in a lane spends that lane's guard (the
    // beetle intercepts and clears the lane). A SECOND Gloomling reaching the house in the SAME lane ends the
    // run; a breach in another lane only costs that other lane's guard.
    // HOUSE_GUARD_X is where the guard's crest is posted on the patio (presentation only).
    HOUSE_GUARD_X: 118,

    // Status effects
    SLOW_DURATION: 8,
    SLOW_MOVE_MULT: 0.5,
    SLOW_ATTACK_MULT: 0.5,  // attack rate multiplier (bite interval / 0.5)
    BURN_DURATION: 1.2,     // visual charred state after explosion survival
    HIT_FLASH: 0.12,

    PROJECTILE_SPEED: 420,  // px/s

    // Super Bloom: popping Gloomlings fills a meter; when full, the player supercharges one planted sprout.
    SUPER: {
      FIRST: 5, STEP: 3,        // pops for the first Super Bloom, and how many more each later one needs
      DEW_DROPS: 6,             // Dewbloom: that many drops at once
      DEW_VALUE: 25,
      RAPID_TIME: 4,            // Pip Pod, Twin Pod, Frost Thistle: seconds of rapid fire...
      RAPID_GAP: 0.1,           // ...one seed every RAPID_GAP seconds (divided by the sprout's burstCount)
      SHELL_MULT: 2,            // Stonecap: healed to this many times its full HP
      FLASH_TIME: 5, FLASH_MULT: 0.12, FLASH_DAMAGE: 60,  // Lumen Bulb: every Gloomling is dazzled almost to a stop
      THORN_TIME: 5, THORN_MULT: 2                        // Bramble Mat: thorns along the whole lane, stronger ticks
    },

    COMBO: {
      WINDOW: 4.0,          // seconds before an idle pop streak resets
      FEVER_AT: 12,         // consecutive pops within WINDOW to ignite Bloom Fever
      FEVER_TIME: 6.0,      // seconds Bloom Fever lasts
      FEVER_FIRE_MULT: 1.15,// +15% shooter fire rate during Bloom Fever
      FEVER_POP_DEW: 5      // bonus dew credited per pop during Bloom Fever
    },

    // Weather: rolls in during a match (every stage but the first), warns, lasts TIME seconds, then the sky clears.
    WEATHER: {
      FIRST_MIN: 25, FIRST_MAX: 40,   // seconds until the first one
      GAP_MIN: 28, GAP_MAX: 45,       // clear sky between two
      WARN: 3, TIME: 15,
      TYPES: {
        rain:  { name: 'Dew Rain',    desc: 'Sky dew falls much faster', skyDewRate: 2.5, weight: 3 },
        sun:   { name: 'Golden Sun',  desc: 'Shooters fire 30% faster', fireRate: 1.3, weight: 3, notAtDusk: true },
        wind:  { name: 'Headwind',    desc: 'Gloomlings walk at half speed', walkMult: 0.5, weight: 2 },
        storm: { name: 'Thunderstorm', desc: 'Lightning strikes Gloomlings', boltEvery: 2.5, boltDamage: 120, weight: 2 },
        gloom: { name: 'Gloom Tide',  desc: 'Gloomlings rush, but each pop gives 10 dew', walkMult: 1.3, popDew: 10, weight: 2, bad: true }
      }
    },

    // Challenge stages (js/challenges.js): numbers shared by every stage. What a stage sets itself is in its rules (progression.js).
    HAZARDS: {
      POISON: { dps: 14, max: 14, life: 16 },   // sludge from a boss outside the swamp: hurts less and dries up after `life` s
      COLD: { freezeTime: 6,                    // seconds a sprout stays frozen outside the Frozen Garden
        fade: 0.08, lampCool: 0.35,             // cold lost per second: by itself, and next to a Hearth Lantern
        thawAt: 0.35, afterThaw: 0.3 },         // a warmed sprout thaws below thawAt; one that thaws by itself keeps afterThaw
      WELL_RATE: 1.35,                          // light wells: how much faster the sprout on one works
      FIRE: { tick: 0.5, bakeRadius: 1,         // seconds between two burns on a vent; an eruption this near heals a Basalt Bud
        ashRate: 0.5 },                         // how fast a sprout under ash works until it is brushed off
      GLOOM: { gateJam: 20 },                   // seconds a blast keeps a shadow gate shut (js/challenges.js, Gloom Citadel)
      SKY: { bridgeTime: 0.9, slideTime: 0.8 }, // seconds to cross a bridge, and for the platform to drift over
      PIERCE_FALLOFF: 0.6                       // Gale Pod: damage kept by a seed that flies on through a Gloomling
    },

    RNG_SEED: 1437,

    // Every sprout the campaign unlocks, in menu and seed-bar order. A match shows at most LOADOUT_MAX of them (hotkeys 1..8), plus what the
    // stage hands out itself (Lily Raft, Planter Pot, ...). The player picks the set for special stages (save.loadout).
    CARD_ORDER: ['dewbloom', 'pipPod', 'stonecap', 'emberGourd', 'frostThistle', 'twinPod', 'lumenBulb', 'brambleMat',
      'prismLily', 'healingMoss', 'solarVine', 'mirrorFern', 'crystalThorn',
      'kettlePoppy', 'basaltBud', 'gustDandelion', 'phoenixBloom',
      'sunLance', 'rustNettle', 'satelliteDaisy', 'novaBud'],
    LOADOUT_MAX: 8,

    DEFENDERS: {
      dewbloom: {
        name: 'Dewbloom', cost: 50, cooldown: 7.5, initialCooldown: 0, hp: 300,
        produceFirst: 5, produceInterval: 12, produceValue: 25,
        // Phase-out (vanish for a few seconds every cycle) is off: playtesters read it as the sprout disappearing.
        // The mechanic stays available for a future stage rule: set phaseOut: true.
        phaseOut: false,
        phaseFirst: 7.5, phaseInterval: 11.0, phaseDurationMin: 3.0, phaseDurationMax: 4.0, phaseTelegraph: 0.65,
        blurb: 'Makes dew over time. Bounces and glows each time it drops one.'
      },
      pipPod: {
        name: 'Pip Pod', cost: 100, cooldown: 7.5, initialCooldown: 0, hp: 300,
        fireInterval: 1.45, damage: 20, projectile: 'seed',
        blurb: 'Shoots seeds down its lane.'
      },
      stonecap: {
        name: 'Stonecap', cost: 50, cooldown: 8, initialCooldown: 5, hp: 4000,
        damageStages: [0.66, 0.33], // below 66% -> crack1 sprite, below 33% -> crack2 sprite
        blurb: 'Tough blocker. Cracks as it wears.'
      },
      emberGourd: {
        name: 'Ember Gourd', cost: 150, cooldown: 9, initialCooldown: 8, hp: 9999,
        coldProof: true,
        fuse: 1.1, radiusTilesX: 1.5, radiusTilesY: 1.5, damage: 1800,
        plantUnderFoes: true,    // a blast: may be planted right under a Gloomling
        shakeMag: 14, shakeTime: 0.45, decalLife: 14,
        blurb: 'Bursts after a short fuse (3x3).'
      },
      frostThistle: {
        name: 'Frost Thistle', cost: 175, cooldown: 7.5, initialCooldown: 0, hp: 300,
        coldProof: true,
        fireInterval: 1.45, damage: 20, projectile: 'frost',
        blurb: 'Seeds that chill: slows walk and bite.'
      },
      twinPod: {
        name: 'Twin Pod', cost: 200, cooldown: 7.5, initialCooldown: 0, hp: 300,
        fireInterval: 1.45, burstGap: 0.16, burstCount: 2, damage: 20, projectile: 'seed',
        blurb: 'Fires two seeds per volley.'
      },
      // Misty Marsh sprouts (campaign area 2)
      lumenBulb: {
        name: 'Lumen Bulb', cost: 75, cooldown: 8, initialCooldown: 5, hp: 300,
        lightRadius: 1,          // clears fog in a (2r+1) x (2r+1) tile square around it
        boostFireMult: 0.85,     // shooters on the 8 neighbouring tiles fire 15% faster
        blurb: 'Lights up fog and makes shooters next to it fire faster.'
      },
      brambleMat: {
        name: 'Bramble Mat', cost: 100, cooldown: 7.5, initialCooldown: 0, hp: 9999,
        ground: true,            // lies flat: Gloomlings walk over it and cannot bite it
        plantUnderFoes: true,    // ground thorns: may be laid under a Gloomling
        tickInterval: 0.5, tickDamage: 12, reachX: 46,
        blurb: 'Thorny ground mat. Hurts every Gloomling that walks over it; it cannot be bitten.'
      },
      // Crystal Canopy sprouts (campaign area 3)
      prismLily: {
        name: 'Prism Lily', cost: 200, cooldown: 7.5, initialCooldown: 0, hp: 300,
        fireInterval: 1.6, damage: 24, projectile: 'prism', forkDamage: 14, // the bolt forks into both neighbouring lanes where it hits
        blurb: 'Shoots a light bolt that forks into the lanes above and below where it hits.'
      },
      healingMoss: {
        name: 'Healing Moss', cost: 75, cooldown: 10, initialCooldown: 5, hp: 350,
        healEvery: 1.5, healAmount: 24, healRadius: 1,   // every sprout on the 8 tiles around it (not itself, not other moss)
        blurb: 'Slowly heals the sprouts on the 8 tiles around it.'
      },
      solarVine: {
        name: 'Solar Vine', cost: 125, cooldown: 10, initialCooldown: 5, hp: 300,
        produceFirst: 8, produceInterval: 12, produceValue: 15,
        growAt: [30, 70], growValues: [15, 30, 50],      // dew per drop by age; every bite sets it back biteSetback seconds
        biteSetback: 6,
        blurb: 'Starts small and makes more dew the longer it grows. Bites set it back.'
      },
      mirrorFern: {
        name: 'Mirror Fern', cost: 125, cooldown: 8, initialCooldown: 0, hp: 450,
        copyDamage: 0.6, copyDelay: 0.18,                // repeats the seeds of the shooter right behind it
        bounceMult: 2,                                   // and sends shards from Mirror Gloomlings back
        blurb: 'Copies every seed the shooter behind it fires, at 60% damage. Bounces shards back.'
      },
      crystalThorn: {
        name: 'Crystal Thorn', cost: 125, cooldown: 8, initialCooldown: 5, hp: 800,
        strikeEvery: 1.5, strikeDamage: 34, strikeReach: 2, // tiles ahead; armor does not help, and Burrowers are forced up
        blurb: 'Spikes hit every Gloomling up to 2 tiles ahead, right through armor. Digs up Burrowers.'
      },
      // Ember Hollow sprouts (campaign area 4)
      kettlePoppy: {
        name: 'Kettle Poppy', cost: 200, cooldown: 7.5, initialCooldown: 0, hp: 300, fireProof: true,
        fireInterval: 2.9, damage: 60, projectile: 'coal', rapidMult: 2, // lobbed: flies over shields, mirrors and crystal
        splash: { damage: 26, radius: 1 },               // everything within this many tiles of the landing spot, next lanes included
        blurb: 'Lobs hot coals over shields and mirrors. They splash whatever stands around the target.'
      },
      basaltBud: {
        name: 'Basalt Bud', cost: 75, cooldown: 8, initialCooldown: 5, hp: 2000, fireProof: true,
        guardRadius: 1,                                  // no fire reaches the sprouts on the 8 tiles around it
        noFeed: true,                                    // stone: a Leech gets nothing out of it
        bake: 0.4,                                       // share of its health an eruption next to it gives back
        blurb: 'Cooled lava. Keeps fire off itself and the 8 tiles around it, and eruptions heal it.'
      },
      gustDandelion: {
        name: 'Gust Dandelion', cost: 125, cooldown: 10, initialCooldown: 5, hp: 300,
        gustEvery: 9, gustReach: 4, gustPush: 0.9, gustDamage: 15, // tiles; a Gloomling braces itself for gustBrace seconds afterwards
        gustBrace: 8,
        blurb: 'Blows every Gloomling up to 4 tiles ahead back almost a tile. Clears ash off its neighbours.'
      },
      phoenixBloom: {
        name: 'Phoenix Bloom', cost: 175, cooldown: 12, initialCooldown: 5, hp: 300, fireProof: true,
        fireInterval: 1.45, damage: 26, projectile: 'flame',
        rebirth: { damage: 350, radius: 1.5, time: 12, more: 8 }, // falls in a blast, regrows after `time` s, `more` s longer each time
        blurb: 'Shoots flames. When it falls it bursts, and grows again from its ashes.'
      },
      // Gloom Citadel sprouts (campaign area 5)
      sunLance: {
        name: 'Sun Lance', cost: 250, cooldown: 10, initialCooldown: 5, hp: 300,
        lightRadius: 1,                                  // no gloom, hex or fading in its light
        lanceEvery: 3.6, lanceDamage: 58,                // hits everyone ahead in its lane at once, around shields; light ignores the gloom
        blurb: 'A beam of light through the whole lane. Hits everyone in it, and lights the tiles around it.'
      },
      rustNettle: {
        name: 'Rust Nettle', cost: 150, cooldown: 7.5, initialCooldown: 0, hp: 300,
        fireInterval: 1.4, damage: 18, projectile: 'rust', armorMult: 3, // armor takes this many times the damage; plate does not soften it
        blurb: 'Spits rust. Armor, shields and crowns take triple damage from it.'
      },
      // Starlight Orbit sprouts (campaign area 6, js/orbit.js)
      satelliteDaisy: {
        name: 'Satellite Daisy', cost: 225, cooldown: 10, initialCooldown: 5, hp: 300,
        satEvery: 2.1, satDamage: 44,                    // the Gloomling closest to the house, in any lane; no shield, gloom or black hole stops it
        blurb: 'Calls down a starbeam on whoever is closest to the house, in any lane.'
      },
      novaBud: {
        name: 'Nova Bud', cost: 175, cooldown: 15, initialCooldown: 5, hp: 700,
        novaEvery: 14, novaDamage: 420,                  // a 3x3 blast when a Gloomling comes close, then it charges again
        blurb: 'Charges up, then bursts when a Gloomling comes close. Stays, and charges again.'
      },
      // Aquatic sprouts (water pool stages)
      lilyRaft: {
        name: 'Lily Raft', cost: 25, cooldown: 5, initialCooldown: 0, hp: 300,
        mount: true, aquatic: true, waterOnly: true,
        blurb: 'Floats on water so any ground sprout can grow on top.'
      },
      reedLancer: {
        name: 'Reed Lancer', cost: 125, cooldown: 7.5, initialCooldown: 0, hp: 350,
        fireInterval: 1.35, damage: 26, projectile: 'seed',
        aquatic: true, amphibious: true, waterFireMult: 0.8, waterDamageMult: 1.2,
        blurb: 'Amphibious shooter. Plants on water or land (+20% speed & dmg on water).'
      },
      // Rooftop sprouts (above-the-house stages)
      planterPot: {
        name: 'Planter Pot', cost: 25, cooldown: 5, initialCooldown: 0, hp: 350,
        mount: true, roofOnly: true,
        blurb: 'Clay pot for the rooftop. Lets any ground sprout grow on roof tiles.'
      },
      // Frozen Garden sprout
      hearthLamp: {
        name: 'Hearth Lantern', cost: 50, cooldown: 7, initialCooldown: 0, hp: 400,
        warmRadius: 1, coldProof: true,
        blurb: 'Keeps itself and the 8 tiles around it warm. Thaws frozen sprouts.'
      }
    },

    // Water permission: only types with waterWalk: true may enter water tiles (checked by game.canWalkWater / canEnterLane).
    // The others keep to dry lanes; on a stage with no dry lane they are replaced by their waterForm (default: paddler).
    ENEMIES: {
      gloomling: { name: 'Gloomling', hp: 200, speed: 19, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler' },
      capped:    { name: 'Acorn-Cap Gloomling', hp: 200, speed: 19, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'cap', hp: 370 }, waterForm: 'paddler' },
      potted:    { name: 'Pot-Helm Gloomling', hp: 200, speed: 19, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'pot', hp: 1100, metallic: true }, waterForm: 'shellback' },
      hopper:    { name: 'Hopper', hp: 340, speed: 38, speedAfterLeap: 19, biteDamage: 50, biteInterval: 0.5,
                   leapDuration: 0.75, armor: null, waterForm: 'skimmer' },
      banner:    { name: 'Banner Gloomling', hp: 220, speed: 24, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler' },
      // Misty Marsh Gloomlings (campaign area 2)
      shielded:  { name: 'Shield Gloomling', hp: 200, speed: 17, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'shield', hp: 800, frontOnly: true }, waterForm: 'shellback' }, // frontOnly: blasts and thorns go around it
      splitter:  { name: 'Splitter Gloomling', hp: 380, speed: 17, biteDamage: 50, biteInterval: 0.5, armor: null,
                   splitInto: 'dropling', splitCount: 2, waterForm: 'paddler' },
      dropling:  { name: 'Dropling', hp: 70, speed: 34, biteDamage: 25, biteInterval: 0.5, armor: null, scale: 0.62, spawnOnly: true },
      // Water walkers (water pool stages)
      paddler:   { name: 'Paddle Gloomling', hp: 260, speed: 19, biteDamage: 50, biteInterval: 0.5, armor: null, waterWalk: true },
      shellback: { name: 'Shellback Gloomling', hp: 200, speed: 17, biteDamage: 50, biteInterval: 0.5, waterWalk: true,
                   armor: { kind: 'shell', hp: 800 } },
      skimmer:   { name: 'Skimmer Gloomling', hp: 300, speed: 32, biteDamage: 50, biteInterval: 0.5, armor: null, waterWalk: true },
      // Special-stage and Endless Gloomlings
      puffer:    { name: 'Puffball Gloomling', hp: 200, speed: 26, groundSpeed: 17, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'puff', hp: 140 }, flyWhileArmored: true, scale: 0.75 }, // drifts over sprouts and water until the puff pops; popped at the water it sinks
      grump:     { name: 'Grumpy Gloomling', hp: 260, speed: 17, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'paper', hp: 160 }, rageSpeedMult: 2.2, waterForm: 'skimmer' },   // losing the paper makes it run
      brute:     { name: 'Boulder Brute', hp: 1800, speed: 12, biteDamage: 1200, biteInterval: 2.2, armor: null, scale: 1.55,
                   throwAt: 0.5, throwType: 'dropling', throwTiles: 3, waterForm: 'shellback' },    // throws a Dropling ahead at half HP
      trotter:   { name: 'Clip-Clop Gloomling', hp: 220, speed: 28, groundSpeed: 17, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'hobby', hp: 170 }, waterForm: 'skimmer',          // rides until its hobby-horse breaks
                   gait: { on: 0.9, off: 0.7, fast: 1.75, slow: 0.35, step: 0.22 } }, // gallops for `on` s, trots for `off` s; a hoofbeat every `step` s
      // Challenge-stage Gloomlings
      toxling:   { name: 'Toxic Gloomling', hp: 260, speed: 18, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   leavesPoison: true },                                             // leaves a sludge puddle where it pops (a blast burns it off)
      frostling: { name: 'Frost Gloomling', hp: 300, speed: 17, biteDamage: 40, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   slowImmune: true, biteChill: 0.1 },                               // every bite cools the sprout; frost seeds do not slow it
      iceclad:   { name: 'Ice-Block Gloomling', hp: 200, speed: 17, biteDamage: 50, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'ice', hp: 900 }, slowImmuneWhileArmored: true },
      shade:     { name: 'Shade Gloomling', hp: 250, speed: 21, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'skimmer',
                   darkResist: 0.5 },                                                // takes half damage in the dark
      kiter:     { name: 'Kite Gloomling', hp: 200, speed: 27, groundSpeed: 18, biteDamage: 50, biteInterval: 0.5,
                   armor: { kind: 'kite', hp: 150 }, flyWhileArmored: true },        // sails straight over gaps and sprouts until the kite breaks
      // Crystal Canopy Gloomlings (campaign area 3)
      crystalling: { name: 'Crystal Gloomling', hp: 200, speed: 17, biteDamage: 50, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'crystal', hp: 380 }, seedResist: 0.5 },          // seeds do half damage until the crystal breaks
      burrower:  { name: 'Burrower', hp: 300, speed: 26, groundSpeed: 18, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'skimmer',
                   burrow: { toCol: 3, dig: 0.9 } },                                // tunnels under your sprouts, digs itself out at toCol
      mirrorling: { name: 'Mirror Gloomling', hp: 230, speed: 17, biteDamage: 50, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'mirror', hp: 360, frontOnly: true }, reflectEvery: 3, reflectDamage: 30 }, // throws every 3rd seed back as a shard
      leechling: { name: 'Leech Gloomling', hp: 330, speed: 18, biteDamage: 45, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   leech: { heal: 40, max: 1.7 } },                                 // every bite heals it, up to max times its own hp
      // Ember Hollow Gloomlings (campaign area 4). Chill is the answer to most of them.
      cinderling: { name: 'Cinder Gloomling', hp: 250, speed: 19, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   cinders: { damage: 260, reach: 1 } },                            // bursts into flame when popped, unless it is chilled
      magmaling: { name: 'Magma-Shell Gloomling', hp: 200, speed: 15, biteDamage: 50, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'magma', hp: 620 }, mend: { after: 3.5, rate: 0.07 } }, // left alone, the shell grows back; chill stops it
      kindler:   { name: 'Kindler Gloomling', hp: 260, speed: 18, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   torch: { reach: 1.6, speed: 1.35 } },                            // its torch hurries everyone near it; chill puts it out
      bellows:   { name: 'Bellows Gloomling', hp: 380, speed: 15, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   puff: { first: 2, every: 6, warn: 0.8, reach: 3.5, damage: 110 } }, // breathes fire at the first sprout within reach
      // Gloom Citadel Gloomlings (campaign area 5). Light answers the last three, rust and heavy hits the first.
      knight:    { name: 'Gloom Knight', hp: 260, speed: 15, biteDamage: 70, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'plate', hp: 900, metallic: true }, soak: 9 },    // while the plate holds, every hit does this much less (a quarter at least)
      hexer:     { name: 'Hexer', hp: 340, speed: 15, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   hex: { first: 3, every: 9, reach: 6, time: 5 } },                // puts a working sprout to sleep; not in the light, not while chilled
      phantom:   { name: 'Phantom Gloomling', hp: 300, speed: 22, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'skimmer',
                   fade: { on: 3, off: 2.5, resist: 0.8 } },                        // fades in and out: hits do a fifth while it is faded and in the dark
      gravecaller: { name: 'Gravecaller', hp: 420, speed: 14, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   raise: { reach: 2.5, every: 4, type: 'gloomling', hp: 0.6 } },   // Gloomlings popped near it get up again, once; not while it is chilled
      // Starlight Orbit Gloomlings (campaign area 6, js/orbit.js)
      astro:     { name: 'Astro Gloomling', hp: 300, speed: 15, biteDamage: 50, biteInterval: 0.5, waterForm: 'shellback',
                   armor: { kind: 'bubble', hp: 1000, metallic: false }, bubble: 12 },   // the bubble takes 12 hits, big or small; rust counts twice, a blast three times
      blinker:   { name: 'Blinker', hp: 420, speed: 17, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'skimmer',
                   blink: { first: 3, every: 5.5, step: 0.8 } },                       // jumps to a neighbouring lane, over whatever stands there; chill stops it
      saucer:    { name: 'Saucer Gloomling', hp: 300, speed: 20, biteDamage: 50, biteInterval: 0.5, waterWalk: true, flyWhileArmored: true, groundSpeed: 18,
                   armor: { kind: 'dome', hp: 620, metallic: true }, abduct: { first: 1.5, every: 5, reach: 2.2, time: 4 } }, // pulls a sprout up until chilled, grounded or popped
      magpie:    { name: 'Magpie Gloomling', hp: 260, speed: 32, biteDamage: 40, biteInterval: 0.5, armor: null, waterForm: 'skimmer',
                   steal: { reach: 2.5 } },                                            // runs off with fallen stars; popping it gets them back
      // Winter Festival Gloomlings (event stages only; switch: PROG.WINTER_EVENT.active). `carries` is drawn by js/winter.js.
      treeling:  { name: 'Tree-Carrier Gloomling', hp: 420, speed: 17, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   event: 'winter', carries: 'tree' },
      giftling:  { name: 'Gift Gloomling', hp: 240, speed: 19, biteDamage: 50, biteInterval: 0.5, armor: null, waterForm: 'paddler',
                   event: 'winter', carries: 'gift', coinReward: 5 },                  // coins paid with the match report
      // Bosses (see docs/META.md "Boss"). Bosses are NOT scaled by stage level (they are tuned directly).
      monarch:   { name: 'Mire Monarch', boss: true, waterWalk: true, hp: 5000, speed: 11, biteDamage: 200, biteInterval: 1.0,
                   armor: { kind: 'crown', hp: 2000, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.6, 0.3],           // phase 1 from 100%, phase 2 below 60%, phase 3 (enrage) below 30% of body hp
                   summonEvery: 12, summonCount: 2, summonType: 'gloomling',
                   slamEvery: 9, slamWarn: 1.0,       // phase >= 2: telegraphed tile slam, destroys the sprout on that tile
                   enrageSpeedMult: 1.6, sweeperKnockback: 100, scale: 1.6 },
      eliteMonarch: { name: 'Elite Monarch', boss: true, elite: true, waterWalk: true, hp: 2500, speed: 12, biteDamage: 120, biteInterval: 1.0,
                   armor: { kind: 'crown', hp: 800, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0], summonEvery: 14, summonCount: 1, summonType: 'gloomling',
                   slamEvery: 0, slamWarn: 1.0, enrageSpeedMult: 1, sweeperKnockback: 100, scale: 1.35 },
      // special: see BB.Challenges.bossSpecial
      swampQueen: { name: 'Swamp Queen', boss: true, waterWalk: true, hp: 3600, speed: 11, biteDamage: 160, biteInterval: 1.0,
                   armor: { kind: 'bloom', hp: 1200 }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.6, 0.3], summonEvery: 14, summonCount: 1, summonType: 'toxling',
                   special: { kind: 'spit', first: 5, every: 8, warn: 2, count: 1 },   // sludge under a planted sprout, two in phase 3
                   slamEvery: 0, enrageSpeedMult: 1.4, sweeperKnockback: 100, scale: 1.5 },
      rimeKing: { name: 'Rime King', boss: true, waterWalk: true, hp: 4000, speed: 10, biteDamage: 180, biteInterval: 1.0,
                   armor: { kind: 'icecrown', hp: 1400, metallic: true }, slowImmune: true,
                   phases: [1.0, 0.6, 0.3], summonEvery: 15, summonCount: 1, summonType: 'frostling',
                   special: { kind: 'breath', first: 6, every: 11, warn: 1.5, reach: 4 }, // freezes its lane, and the next one from phase 2
                   slamEvery: 0, enrageSpeedMult: 1.4, sweeperKnockback: 100, scale: 1.55 },
      crystalMonarch: { name: 'Crystal Monarch', boss: true, waterWalk: true, hp: 5600, speed: 10, biteDamage: 200, biteInterval: 1.0,
                   armor: { kind: 'crystalcrown', hp: 1800, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.65, 0.3], summonEvery: 14, summonCount: 1, summonType: 'crystalling',
                   special: { kind: 'shards', first: 7, every: 11, warn: 1.8, count: 1, damage: 900 }, // crystal shards fall on planted tiles, one more per phase
                   regrow: 700,                                                                        // grows a smaller crown back at every new phase
                   slamEvery: 0, enrageSpeedMult: 1.4, sweeperKnockback: 100, scale: 1.6 },
      kilnKing: { name: 'Kiln King', boss: true, waterWalk: true, fireProof: true, hp: 5800, speed: 10, biteDamage: 220, biteInterval: 1.0,
                   armor: { kind: 'kilncrown', hp: 1900, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.65, 0.3], summonEvery: 13, summonCount: 1, summonType: 'cinderling',
                   special: { kind: 'erupt', first: 8, every: 12, warn: 2.2, count: 1, damage: 600 }, // a whole column goes up in flames, two from phase 2
                   stoke: true,                                                                       // every new phase sets off all the vents
                   slamEvery: 0, enrageSpeedMult: 1.4, sweeperKnockback: 100, scale: 1.6 },
      gloomEmperor: { name: 'Gloom Emperor', boss: true, waterWalk: true, fireProof: true, hp: 9000, speed: 9, biteDamage: 260, biteInterval: 1.0,
                   armor: { kind: 'gloomcrown', hp: 2800, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.65, 0.3], summonEvery: 13, summonCount: 1, summonType: 'knight',
                   special: { kind: 'decree', first: 7, every: 10, order: ['shards', 'erupt', 'hex', 'breath'], // borrows one king's power after another
                     powers: { shards: { count: 1, warn: 1.8, damage: 900 }, erupt: { count: 1, warn: 2.2, damage: 600 },
                       hex: { count: 2, time: 6 }, breath: { warn: 1.5, reach: 4 } } },
                   regrow: 1000,                                                                      // a smaller crown at every new phase
                   opensGates: true,                                                                  // and every shadow gate opens
                   slamEvery: 12, slamWarn: 1.2, enrageSpeedMult: 1.35, sweeperKnockback: 80, scale: 1.75 },
      starDevourer: { name: 'Star Devourer', boss: true, waterWalk: true, hp: 10000, speed: 9, biteDamage: 260, biteInterval: 1.0,
                   armor: { kind: 'starcrown', hp: 2800, metallic: true }, slowImmuneWhileArmored: true,
                   phases: [1.0, 0.65, 0.3], summonEvery: 14, summonCount: 1, summonType: 'blinker',
                   special: { kind: 'decree', first: 6, every: 10, order: ['hole', 'shards'],       // black holes and falling stars, in turn
                     powers: { hole: { count: 1, time: 8 }, shards: { count: 2, warn: 1.8, damage: 900 } } },
                   blink: { first: 11, every: 13, step: 0 },                                        // and he changes lanes
                   regrow: 1000, slamEvery: 12, slamWarn: 1.2, enrageSpeedMult: 1.35, sweeperKnockback: 80, scale: 1.75 }
    },

    // Star Tools (js/orbit.js): powers the player aims. `after`: the campaign stage whose first clear unlocks it for every stage.
    TOOLS: {
      comet: { name: 'Comet Call', key: 'Z', after: 'c30', aim: true, radius: 1, delay: 0.9, damage: 700, blurb: 'Tap a tile: a comet hits everyone in a 3x3 area.' },
      can:   { name: 'Watering Can', key: 'V', after: 'c31', aim: true, radius: 1, blurb: 'Tap a tile: heals the sprouts in a 3x3 area and frees them from ash, ice, hexes and saucers.' },
      watch: { name: 'Pocket Watch', key: 'B', after: 'c33', aim: false, time: 5, bossTime: 2, blurb: 'Stops every Gloomling for 5 seconds, bosses for 2.' }
    },
    STARS: { start: 1, perCharge: 4, max: 3, life: 10, dew: 25, wormShut: 12 }, // charges at the start, stars per charge, most charges, seconds a star lies around

    // Wave director. A wave spawns when EITHER its `delay` (seconds since previous wave spawned) elapses,
    // OR (after `minGap` seconds) the living enemies' total effective HP drops below `hpTrigger` of what
    // the previous wave spawned. Flag waves show a telegraph banner `FLAG_WARN` seconds before spawning,
    // spawn the banner enemy first, then the horde staggered by `stagger` seconds.
    // Rows are chosen with the seeded RNG, avoiding the same row twice in a row when possible.
    FLAG_WARN: 3.5,
    WAVES: [
      { delay: 20, minGap: 0,  hpTrigger: 0,    stagger: 0,   enemies: ['gloomling'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 0,   enemies: ['gloomling'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 2.0, enemies: ['gloomling', 'gloomling'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 2.0, enemies: ['gloomling', 'capped'] },
      { delay: 24, minGap: 12, hpTrigger: 0.35, stagger: 0.8, flag: true,
        enemies: ['banner', 'gloomling', 'gloomling', 'capped', 'gloomling', 'capped'] },
      { delay: 24, minGap: 10, hpTrigger: 0.4,  stagger: 2.0, enemies: ['gloomling', 'hopper'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 1.6, enemies: ['capped', 'gloomling', 'gloomling'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 1.6, enemies: ['potted', 'gloomling', 'hopper'] },
      { delay: 22, minGap: 10, hpTrigger: 0.4,  stagger: 1.4, enemies: ['capped', 'capped', 'gloomling', 'hopper'] },
      { delay: 26, minGap: 12, hpTrigger: 0.3,  stagger: 0.7, flag: true, final: true,
        enemies: ['banner', 'gloomling', 'gloomling', 'capped', 'potted', 'hopper', 'gloomling', 'capped', 'hopper', 'gloomling'] }
    ]
  };

  BB.CFG = CFG;
})();
