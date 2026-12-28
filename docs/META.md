# Bloom Brigade: Progression Contract (stages, unlocks, upgrades, tasks, Coin Garden, Endless)

This document extends `docs/ARCHITECTURE.md`; everything there still applies. The data lives in `js/progression.js` (`BB.PROG`), and the
boss stats in `js/config.js` (`CFG.ENEMIES.monarch`, `CFG.ENEMIES.eliteMonarch`). Both files belong to the lead and are read-only for the lanes.
Every name and every piece of art must be original.

## Script order (index.html)
`config.js, progression.js, util.js, save.js, stages.js, challenges.js, expeditions.js, meta.js, cloud.js, assets.js, audio.js, entities/projectiles.js,
entities/defenders.js, entities/enemies.js, game.js, render.js, render-lawn.js, render-actors.js, render-challenge.js, render-expedition.js, looks.js, hud.js, hud-menu.js, main.js`
`save.js`, `stages.js` and `meta.js` must load in Node with `global.window = global` and no other setup. `localStorage` may be missing
there; if so, `BB.Save` keeps its data in memory only.

## Files and owners
| Lane | Files |
|---|---|
| Lead | `js/config.js`, `js/progression.js`, docs |
| A: Core/Meta | `js/save.js` (new), `js/stages.js` (new), `js/meta.js` (new), `js/game.js`, `js/main.js` |
| B: Roster | `js/entities/*.js` |
| C: Art/Render | `assets/*.svg` (new ones), `js/assets.js`, `js/render*.js`, `docs/asset-provenance.md` |
| D: UI | `index.html`, `css/style.css`, `js/hud.js`, `js/hud-menu.js`, `js/audio.js` |
| E: QA | `tests/**`, plus small, clearly reported fixes after the parts are merged |

## Currency separation (invariant)
- **Dew** belongs only to the match. `game.dew` is created by `start()`, never saved, and never read by meta.
- **Coins** belong only to the meta layer. They live in `BB.Save` and change only through `BB.Meta`. `game.js` and the entities never touch them.
- The only bridge is the **match report**. `game` emits `'matchEnd' {report}` once per match; `BB.Meta` turns it into rewards and
  task progress exactly once per `report.runId`.

## `BB.Save` (Lane A, js/save.js)
```
BB.Save.load() -> data        // reads localStorage[PROG.SAVE_KEY]; validates every field and fills defaults; on parse error or bad shape,
                              // backs up the raw string to 'bb.save.bak' and starts fresh. On first creation, migrates the legacy
                              // 'bb.best' (into stats) and 'bb.muted' (into settings.muted) once.
BB.Save.data                  // the live object (after load)
BB.Save.write()               // JSON-serializes data to localStorage (try/catch; never throws)
BB.Save.reset()               // fresh defaults + write (QA/dev)
```
Schema, version 1:
```
{ version: 1,
  coins: int >= 0,
  upgrades: { dewbloom: 0..3, pipPod, stonecap, emberGourd, frostThistle, twinPod, lumenBulb, brambleMat },
  stageProgress: { cleared: { [campaignId]: true }, best: { [stageId]: { time } } },
  specialClears: { [specialId]: int },               // times cleared
  unlockedSprouts: [ids]                              // starts ['dewbloom','pipPod']; grows on campaign first clears
  tasks: { day: 'YYYY-MM-DD', daily: [{id, progress, claimed}], milestones: { [id]: {claimed} } },
  counters: { monarchKills, gardenHarvests, endlessWavesBest, campaignCleared, specialsCleared, maxTier, dailyWins },  // lifetime values
  coinGarden: { plots: [ { plantedAt: ms|null (start of the current stage), crop: id|null, stage: 0.. } x PLOTS ], seeds: { cropId: packets } },
  endlessBest: [ { time, waves, date } ]  (sorted by waves desc, then time desc; max PROG.ENDLESS.bestKeep),
  refunds: { day: 'YYYY-MM-DD', used: int },
  rewardedRuns: [runId strings] (keep the last 50),
  stars: { [stageId]: 1..3 },                        // best stars per campaign / special stage
  replays: { day: 'YYYY-MM-DD', paid: int },          // paid campaign replays today (cap: REWARDS.replayDailyCap)
  achievements: { [id]: 'YYYY-MM-DD' },               // when each was earned
  forms: { [sproutId]: formId },                       // evolved form worn; whether it is unlocked or perfected is worked out, never saved
  bestDifficulty: { [stageId]: 1..3 },                // hardest clear of a Challenge: 1 Gentle, 2 Standard, 3 Fierce
  daily: { day, won: bool, bestTime },                // today's Daily Challenge
  settings: { muted, musicVol 0..1, sfxVol 0..1, shake, reducedMotion, colorblind } }
```
Every new field is optional on load: the sanitizer fills defaults, so older saves keep working.
```
BB.Save.replace(obj)          // sanitize + write a whole save (save-code import)
BB.Save.watch(onChange) -> unwatch   // 'storage' events: another tab changed the save; reload it and call onChange
```
The HUD and audio code may keep reading and writing `localStorage['bb.muted']` as well; `BB.Meta.setMuted(b)` keeps the two in sync.

## `BB.Stages` (Lane A, js/stages.js): pure functions, DOM-free
```
BB.Stages.get(stageId) -> stage def (campaign, special, or a synthetic endless def) | null
BB.Stages.campaign / BB.Stages.specials   (arrays from PROG)
BB.Stages.buildRules(stageId, save) -> rules     // the rules object for one match (see below)
BB.Stages.endlessWave(n, rules) -> wave entry      // deterministic wave n (1-based) for Endless
```
**`game.rules`** is fixed for the whole match. Entities, the renderer and the HUD read their stats from it **instead of** `CFG.DEFENDERS`, `CFG.ENEMIES`,
`CFG.CARD_ORDER` or `CFG.WAVES`:
```
rules = {
  mode: 'campaign' | 'special' | 'endless' | 'classic',  // 'classic' = the old CFG.WAVES level, used by the default start()
  stageId, stageName, level,
  cardOrder: [defIds],             // campaign: stage.sprouts; special/endless: save.unlockedSprouts (in CFG.CARD_ORDER order)
  defenders: { [defId]: stats },   // CFG.DEFENDERS[id], with the upgrade tier fields from PROG.UPGRADES[id].tiers[tier-1] laid over it;
                                   // frostThistle always has slowMult (default CFG.SLOW_MOVE_MULT) and slowDuration (default CFG.SLOW_DURATION)
  enemies:   { [enemyId]: stats }, // CFG.ENEMIES copies, scaled for the level (bosses are not scaled): hp, armor.hp, speed (and speedAfterLeap)
  waves: [wave entries] | null,    // null in Endless (game asks BB.Stages.endlessWave)
  lanesOpen: [bool x ROWS],        // default all true; no enemy spawns in a closed lane, and nothing can be planted there
  blocked: [[row, col], ...],      // tiles where nothing can be planted
  skyDew: { first, min, max, maxActive },
  skyDew: { first, min, max, maxActive, value },   // value: dew per sky drop (stage skyDewValue, else CFG.SKY_DEW_VALUE = 10)
  dusk: bool,                      // renderer darkens the lawn
  fog: null | { fromCol },         // Misty Marsh: columns >= fromCol are hidden unless a Lumen Bulb lights them (game.isFogged(row, col))
  startDew: int,                   // starting dew (Daily 'rich' twist raises it)
  daily: null | { day, modifier }, // set by BB.Stages.applyDaily for a Daily Challenge run
  boss: null | 'monarch' | 'eliteMonarch',
  upgrades: { [defId]: tier }      // for display only
}
```
Level scaling (`PROG.SCALING`), with n = stage level: hp × (1 + 0.12(n−1)), armor hp × (1 + 0.10(n−1)), speed × min(1.2, 1 + 0.03(n−1)).
Endless wave w multiplies on top, using its own per-wave factors (`PROG.ENDLESS`). Endless waves are built from the pool entries
with `fromWave <= w`, using a seeded RNG. Every `flagEvery`-th wave is a flag wave led by a banner; every `eliteEvery`-th wave also adds an
`eliteMonarch` (with Endless hp scaling).
Past wave `lateFrom` (20) the count, hp, armor, speed and spawn-gap ramps continue on gentler slopes (`late*` factors).

## `BB.Game` changes (Lane A)
- `start(opts)`, where `opts = {stageId, seed?, daily?}`. Each match is seeded (`opts.seed`, else a hash of the stage id, varied per run when
  `game.varySeeds` is on, as in the browser); the seed is in the report so a run can be replayed exactly. `opts.daily` applies the Daily twist. With no opts or no stageId it uses the 'classic' rules: every sprout, `CFG.WAVES`, upgrades ignored.
  It calls `BB.Stages.buildRules(stageId, BB.Save.data)`, assigns a new `runId` (`Date.now().toString(36) + random`), and emits 'start' {rules}.
- `game.rules` is always set; before any start it holds the classic rules, so the MENU board can render.
- Cards: only the ids in `rules.cardOrder` exist in `game.cards`, using costs and cooldowns from `rules.defenders`.
- `canPlace` gains two refusal reasons: 'blocked' for a blocked tile and 'closed' for a tile in a closed lane.
- Sky dew uses the `rules.skyDew` values. Waves use `rules.waves`, or `BB.Stages.endlessWave` in Endless, where `wave.total = Infinity`,
  `wave.endless = true`, and `wave.index` keeps counting. Rows are picked only from open lanes.
- `spawnEnemy(type, row, opts)` now takes `opts.x`, which bosses use to summon.
- **Sweeper and boss:** when a sweeper overlaps an enemy with `stats.boss`, it calls `BB.Enemies.onSweeper(e, game)`, which knocks the boss back
  and returns true. The boss is not killed and the sweeper keeps moving.
- `game.stats` gains `dewFromDewbloom` (credited when a Dewbloom pickup is collected), `sweepersUsed`,
  `bossKills {monarch, eliteMonarch}` (the roster increments it inside `kill`) and `wavesSurvived`.
- **Endless loss:** in Endless, losing a lane ends the run: state 'LOST', `rules.mode === 'endless'`.
- **`toMenu()`:** sets state 'MENU', rebuilds classic rules and an empty board, and emits 'menu'.
- **'matchEnd' {report}:** emitted once, just BEFORE 'win' or 'lose'. A match quit through `toMenu()` or `restart()` does NOT emit it.
  ```
  report = { runId, mode, stageId, level, won, time, wavesSurvived, kills, planted, shoveled,
             dewFromDewbloom, sweepersUsed, bossKills: {monarch, eliteMonarch},
             seed, sproutsLost, plantedTypes: {defId: count}, seeds: {cropId: count}, daily: 'YYYY-MM-DD' | null }
  ```

## `BB.Meta` (Lane A, js/meta.js): every coin rule, DOM-free
```
BB.Meta.init()                      // Save.load(); roll daily tasks for today
BB.Meta.attach(game)                // listens for 'matchEnd' and applies the report (main.js calls this BEFORE creating BB.Hud)
BB.Meta.on('change', fn)            // fires after any meta change (coins, tasks, garden, upgrades, unlocks)
BB.Meta.coins() -> int
BB.Meta.progress() -> { cleared, total }          // campaign
BB.Meta.nextStageId() -> id of the first uncleared campaign stage (or the last one, once all are cleared)
BB.Meta.stageList() -> [{ id, name, kind:'campaign'|'special'|'endless', level, unlocked, cleared, badge, desc, sprouts:[ids],
                          newEnemies:[ids], boss, requiresName }]
BB.Meta.isStageUnlocked(id) -> bool    // campaign: the previous stage is cleared (c1 always open); special: `requires` cleared; endless: always
BB.Meta.startOptions(id) -> { stageId } | null (when locked)
BB.Meta.upgradeInfo(defId) -> { id, name, tier, maxTier: 3, nextCost|null, locked (sprout not unlocked), unlockStageName, labels, nextLabel }
BB.Meta.buyUpgrade(defId) -> { ok, reason }   // reasons: 'locked' | 'max' | 'coins'. Deducts coins and raises the tier atomically, then writes the save
BB.Meta.refundAll() -> { ok, refunded, reason }  // allowed PROG.REFUND_FREE_PER_DAY times per local day; returns every coin spent and sets tiers to 0
BB.Meta.canRefund() -> bool
BB.Meta.tasks() -> [{ id, kind:'daily'|'milestone', title, desc, progress, goal, done, claimed, reward }]
BB.Meta.claimTask(id) -> { ok, coins, reason }  // only when done && !claimed; sets claimed first, writes the save, then adds coins (no double claim)
BB.Meta.garden(now?) -> { plots: [{ state:'EMPTY'|'GROWING'|'THIRSTY'|'READY', progress 0..1, remaining secs (this stage), crop, stage, stages, sell }],
                          crops: [{ id, free, seeds, growSeconds, sell, canPlant }] }
BB.Meta.plantGarden(i, cropId?, now?) / BB.Meta.waterGarden(i, now?) / BB.Meta.harvestGarden(i, now?) -> { ok, coins, reason }
BB.Meta.endlessBest() -> [{ time, waves, date }]
BB.Meta.lastResult -> null | { runId, mode, stageId, stageName, won, coinsEarned, breakdown:[{label, coins}], newSprout|null,
                                newlyUnlockedStages:[ids], newBest: bool (endless), time, waves, nextStageId }
BB.Meta.setMuted(b) / BB.Meta.isMuted()
BB.Meta.settings() / setting(k) / setSetting(k, v)   // volumes, shake, reducedMotion, colorblind (validated, saved, applied to BB.Audio)
BB.Meta.exportCode() -> 'BB1.<base64url>.<checksum>'; BB.Meta.importCode(code) -> { ok, reason: 'format' | 'checksum' }
BB.Meta.resetSave()                                   // backs the old save up to 'bb.save.bak', keeps the mute setting
BB.Meta.replaysLeft(now?) -> { left, cap }
BB.Meta.daily(now?) -> { day, stageId, stageName, modifier: {id, name, desc}, reward, open, won, bestTime, requiresName }
BB.Meta.dailyStartOptions(now?) -> { stageId, seed, daily: {day, modifier} } | null
BB.Meta.achievements() -> [{ id, title, desc, reward, unlocked }];  BB.Meta.takeAchievements() -> ids earned since the last call
```
- **Stars** (`starsFor(report)`): 1 for a clear, +1 when no house guard was used (`sweepersUsed === 0`), +1 when, in addition, no sprout was
  lost (`sproutsLost === 0`). Each new star pays `REWARDS.starBonus`. `lastResult.stars` / `bestStars`; `stageList()` entries carry `stars`.
- **Replay cap:** paid campaign replays are limited to `REWARDS.replayDailyCap` per local day; later replays pay nothing (stars still count).
- **Daily Challenge** (`PROG.DAILY_CHALLENGE`): the day picks a stage from the pool (stepping back while it is locked), a twist
  (tough / fast / dry / rich / fog) and a seed, the same for everyone. A win pays once per day, never clears stages, and adds `dailyWins`.
- **Achievements** (`PROG.ACHIEVEMENTS`): checked on every report and after upgrades, harvests and claims; each pays once.
- **Cross-tab sync:** `init()` watches the save; a change from another tab reloads it and emits `change` {what: 'sync'}.
- **Misty Marsh** (area 2, c7-c12, `PROG.AREAS`): fog, Lumen Bulb (lights tiles, speeds up neighbouring shooters), Bramble Mat
  (ground thorns, cannot be bitten), Shield Gloomling (front shield; blasts and thorns go around it), Splitter (bursts into two Droplings).
- **Specials:** Dusk Watch sky dew is worth 25, Glass Conservatory 15 (`skyDewValue` on the stage).
Applying a report (once per runId; a runId already in `rewardedRuns` is ignored):
- **Campaign win:** the first clear marks the stage cleared, pays `REWARDS.campaignFirst[level]`, and adds `stage.unlocks` to `unlockedSprouts`
  (as `newSprout`). Replays pay `floor(first × replayFraction / 5) × 5`.
- **Special win:** pays specialFirst on the first clear (then specialReplay) and increments `specialClears`.
- **Boss kills:** pay `REWARDS.bossKill[type] × count`, win or lose.
- **Endless:** pays `min(cap, perWave × wavesSurvived)` and inserts the run into `endlessBest` (setting `newBest` when it ranks #1).
- **Tasks:** daily progress adds report fields: dewFromDewbloom, shoveled, kills and planted are summed; `cleanClears` += 1 on a win
  with `sweepersUsed === 0`; `endlessWavesBest` takes the max (tasks with `max: true` use max instead of sum).
- **Milestones:** read `counters`, which update from reports and from meta actions (maxTier, gardenHarvests).
- **Daily rollover:** when the local date changes, the next `init()` or `tasks()` call re-rolls the dailies with a seeded RNG
  (seed from the date string). Unclaimed dailies are lost.
- **Seed packets:** each match (not classic) rolls 0-2 packets from `GARDEN.DROP_CHANCES`, carried by random Gloomlings (`game.dropSeedFor`).
  They count as soon as they drop (`report.seeds`), win or lose; quitting or restarting forfeits them.
- **Coin Garden:** plant a seed (`GARDEN.CROPS`; the first is free, the others use a packet), raise it, sell it. Growth is split into `GARDEN.STAGES` equal stages.
  When a stage ends the crop is THIRSTY and stops growing until `waterGarden`; after the last stage it is READY and sells for `sell`,
  which empties the plot and adds 1 to `gardenHarvests`. If `now < plantedAt` (clock moved back), plantedAt = now.
  Plots from saves without crops load as the free crop in its last stage.
  `buyPlot()` adds a pot for good (`GARDEN.PLOT_COSTS`, up to 6); `buyAndPlant(i, crop)` buys one seed for `seedCost` and plants it.

## Boss (Lane B, js/entities/enemies.js; stats in CFG.ENEMIES)
- **Several bosses in a stage:** put `boss: true` on each boss wave and tune it with `bossMult {hp, armor}`. The last boss of the final wave must be the
  strongest (`BB.Stages.bossList(stage)` gives each boss's power). Each stage boss gets `bossNo`, `bossTotal`, `finalBoss`; 'bossSpawn' {enemy, number, total, final}.
- **Monarch:** e.boss = true and `e.phase` 1/2/3, taken from body hp / maxHp against `phases`. Emit 'bossPhase' {enemy, phase} on each change.
- **Summon:** every `summonEvery` s, spawn `summonCount` × `summonType`, into its own row and the nearest open neighbouring rows, at x = e.x + 40.
  Emit 'bossSummon' and add fx {type:'summon', x, y}.
- **Slam (phase ≥ 2, slamEvery > 0):** pick the occupied tile nearest the boss: its own row first, otherwise the nearest occupied tile in a neighbouring row
  within 3 columns. Add fx {type:'slamWarn', row, col, x, y, life: slamWarn} and emit 'bossSlamWarn'. After slamWarn seconds, destroy the sprout on that
  tile, if it is still there and is not an Ember Gourd, with `BB.Defenders.damage(d, 99999)`. Add fx {type:'slam'} and `addShake(12, 0.4)`, and emit 'bossSlam'.
- **Phase 3 (enrage):** speed × enrageSpeedMult; `e.enraged = true`.
- **Armor:** a 'crown' that pops like the other armors. While it is on, the boss is immune to slow (frost still does damage; set no slowT).
- **Sweeper:** `BB.Enemies.onSweeper(e, game)` pushes the boss back by `sweeperKnockback` px (x += 100, capped at ENEMY_SPAWN_X), sets flash,
  and emits 'bossKnockback'.
- **Death:** `kill` increments `game.stats.bossKills[type]` and emits 'bossDefeated'. It also uses a longer death, dyingT 1.6s, with a large fx 'burst'.
- `e.scale` = stats.scale, used by the renderer. Sprites: 'en-monarch' (body) and 'armor-crown'. The elite uses the same sprites with a tint (renderer).
- **Stats:** defenders read `game.rules.defenders[type]` and enemies read `game.rules.enemies[type]`; both fall back to CFG.
  Frost uses the shooter's `slowMult` and `slowDuration`, which travel on the projectile.
  `e.slowMult` replaces the global SLOW_MOVE_MULT and SLOW_ATTACK_MULT for that enemy.

## Rendering (Lane C)
- **New assets** (`assets/<key>.svg`):
  - `en-monarch` (about 150x170: a large regal bog-slime with a moss cape and a scepter-like reed);
  - `armor-crown` (a gnarled wooden and amber crown);
  - `coin` (a gold coin with a leaf emblem);
  - `tile-blocked` (a bramble and rock tuft that fills one lawn tile);
  - `lane-closed` (a long bramble strip, or tile it);
  - `plot-empty`, `plot-sprout`, `plot-ready` (Coin Garden soil plots: empty, growing seedling, Dewbloom ready with a coin sparkle);
  - `icon-lock`, `icon-task`, `icon-upgrade`, `icon-endless`, `icon-boss`.
- **Lawn:**
  - draw `rules.blocked` tiles and closed lanes (`rules.lanesOpen[r] === false`): an overgrown strip with no grass checkerboard and no sweeper drawn;
  - draw a `rules.dusk` overlay: dark blue-purple with soft vignette, and fireflies (keep it readable);
  - in the hover preview, a blocked or closed tile is invalid (red).
- **Boss:** scale the sprite by `e.scale`; draw the crown on the head; show an enrage tint or aura when `e.enraged`; tint the elite.
- **New fx:** 'slamWarn' (pulsing red tile with a shadow growing), 'slam' (dust ring + cracks), 'summon' (purple puddle burst).
- Never throw: if `rules` is missing, fall back to the old behaviour.

## UI (Lane D)
- **Menu hub** (overlay, MENU state), inside the same wooden panel aesthetic:
  - **Top bar:** Coins (coin icon + number), Stage progress ("Stage 8/12"), How to play, Almanac, Settings, Sound.
  - **Settings dialog:** music / effects volume, screen shake, reduced motion, colorblind palette, save code copy / load, reset with confirm.
  - **Almanac dialog:** every sprout and Gloomling with base stats; locked ones show "???" until unlocked or met.
  - **Main CTA:** ▶ Play, labelled "Continue: Stage N · Name" (calls `game.start(BB.Meta.startOptions(BB.Meta.nextStageId()))`).
  - **Tabs:** Stages · Upgrades · Tasks · Coin Garden · Collection. The Endless Survival button sits in the Stages tab, with the best run shown beside it.
  - **Stages tab:**
    - campaign stage cards: number, name, cleared check, lock with "Clear Stage N first", sprouts icons, a "New:" enemy icon, and a boss badge on the final stage;
    - special stage cards with badges (Low dew / Split lanes / Boss rush);
    - campaign grouped by area (Sunny Garden, Misty Marsh) with stars on cleared stages and a "paid replays today" hint;
    - the Daily Challenge card (stage, twist, reward, won today);
    - the Endless card.
  - **Upgrades tab:** 6 sprout cards showing art, tier pips (0–3), the current and next effect labels, and a Buy button with the coin cost
    (disabled with a reason when locked, maxed or short of coins). Also a "Refund all (free once a day)" button with a confirm step.
  - **Tasks tab:** daily tasks (with "resets at midnight") and milestones, each with a progress bar, reward, and a Claim button
    (on success: a pulse and the coin counter ticking up). Claimed tasks show a ✓.
  - **Coin Garden tab:** 3 plots drawn with the plot assets; EMPTY offers the seeds, GROWING shows a countdown, click THIRSTY to water
    and READY to sell. Re-render once a second while the tab is open.
  - Refresh everything on `BB.Meta.on('change')` and whenever the overlay opens.
- **In match:**
  - the seed bar shows only the cards in `game.rules.cardOrder` (by index; hotkeys 1..N);
  - stage name chip in the HUD ("Stage 2 · Garden Gate" / "Endless · Wave 12");
  - wave bar: in Endless show "Wave N" and the elapsed time instead of progress;
  - boss health bar across the top of the lawn while an enemy with stats.boss is alive: name, body + crown, phase pips;
  - 'blocked' and 'closed' denial feedback.
- **Victory screen** (reads `BB.Meta.lastResult`):
  - title, time and kills, coins earned with the breakdown;
  - a "New sprout unlocked!" card with its art and name, and newly unlocked stages;
  - buttons: Continue (next stage) · Replay · Menu.
- **Defeat screen:** campaign or special shows lane fallen, any coins earned (boss kills), Try again · Menu.
  Endless shows survival time, waves, "New best!" and the top 5 list, Play again · Menu.
- **Paused screen:** gains "Quit to menu" (`game.toMenu()`).
- **Audio:** new sounds for bossPhase, bossSummon, bossSlamWarn, bossSlam, bossKnockback, bossDefeated, coin (claim and harvest), unlock and purchase.
- Everything must fit at 1366x768 and 1920x1080 with no overlap. Panels scroll inside if needed, never the page.

## Stage categories, modifiers and the validator

- **Categories** (`PROG.STAGE_CATEGORIES`, `BB.Stages.categoryOf(def)`): `normal` (campaign), `special`, `boss`, `challenge`, `sandbox` (Daily Challenge, Endless).
  A special stage gets its category from its type (`STAGE_TYPES[].category`, default `special`). Each category is a page in the Stages tab;
  after a match the menu reopens on the page of the stage just played. Only `normal` counts for campaign progress.
- **Campaign modifiers:** campaign stages hold no `rules`. They name entries of `PROG.MODIFIERS` in `modifierIds`; `BB.Stages.rulesOf(def)` merges them.
  Only modifiers with `campaign: true` are allowed. Stage ids did not change, so saves need no migration.
- **Stages 25-30:** `picker: true` lets the player swap the stage's eight for any unlocked sprouts (`save.stageSprouts[id]`, a list of
  at most `CFG.LOADOUT_MAX`; missing = the stage's own). `BB.Meta` has `stageTeam(id)`, `toggleStageSprout(id, sprout)`, `resetStageSprouts(id)`.
  The `citadel-ease` modifier gives their non-boss foes 0.8x hp and armor.
- **Milestones:** `BB.Stages.milestoneOf(n)` is true for stage 1 and every 5th stage (gold ring in the menu). Bosses stay where they were: stages 6, 10 and 12.
- **Wave tiers:** `BB.Stages.waveTiers(def)` gives `easy`, `mid` or `final` per wave; average wave strength must rise in that order.
- **Extra special rules:** `ambush: {fromWave}` (water walkers surface at the far edge of the pool), `chimneysBlock` (ground types avoid lanes
  with a chimney ahead; Puffballs and bosses do not), `skyDewTotal` (sky drops per match).
- **Validator:** `npm run validate` (`scripts/validate-stages.cjs`, also run by `npm test`) fails on duplicate or lost stage ids, gaps in campaign numbering,
  missing wave tiers, waves that do not get harder, and special rules in campaign stages. Add new stage ids to its `SHIPPED` list.

## Expeditions, Garden Mastery, Museum and Boss Codex

Rules, data, save fields and how the cloud merges them are in `docs/EXPANSION.md`. `BB.Meta` adds `mastery()`, `setLook(sprout, kind, id)`,
`lookOf(sprout, kind)`, `museum()` and `bossCodex()`; `lastResult` adds `mastery`, `relic` and `bossesBeaten`. The match report adds `popped`,
`bossMet` and `bossTimes`, all by type.

## Challenge stages, difficulty and evolved forms

- **Config** is in `PROG.SPECIALS` (category `challenge`), `PROG.DIFFICULTIES`, `PROG.FORMS` and `CFG.HAZARDS`; **logic** is in `js/challenges.js`;
  **drawing** in `js/render-challenge.js`. A Challenge's type id is also `rules.theme`: it picks the background and the music loop (`SONGS` in `js/audio.js`).
- **Rules:** `poison {tiles, every, warn, dps, max}`, `cold {rise, freezeTime, snap}`, `moon {dawn, sight, beam, surprise}`, `gaps`, `links`, `platform`,
  `rush {rest, dew}`, `give` (lends a sprout for the match) and `summons` (what a boss calls). `BB.Challenges.status(game)` feeds the HUD tag.
- **State** lives in `game.hz` and is rebuilt for every match with its own seeded random stream, so other stages play exactly as before.
- **Unlocks:** `requires` (a campaign stage) and optional `needs: {challenges: n}` (n other Challenges cleared).
- **Difficulty:** `stage.tuning.gentle` / `.fierce` hold `foe` and `boss` multipliers and rule overrides merged field by field. Gentle pays 0.6x and caps stars at 2;
  Fierce pays 1.6x and opens after a Standard clear.
- **Forms:** `BB.Stages.formRank(form, save)` gives 0 locked, 1 grown, 2 perfected. `BB.Meta.forms()`, `wearForm(sprout, formId | null)` and `collection()` drive the
  Collection tab. A form lays its `ranks[n]` stats over the upgraded sprout; its cost and cooldown never change.
- **Tests:** `tests/challenges.test.js`.
