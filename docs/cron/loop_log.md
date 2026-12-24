# Bloom Brigade — Post-Stage-12 Cron Loop Ledger

## Loop 1 — 2026-12-24
- **Loop #:** 1
- **Checks & Fixes:**
  - Audited Stages 1–12, special stages, Endless, save schema, and all 95 baseline unit tests (`node --check` across all `js/**/*.js` + `npm test`).
  - Fixed boss `landSlam()` in `js/entities/enemies.js` to guard with `slammable(d)` so `PHASED_OUT` / `untargetable` / `DYING` defenders cannot be destroyed mid-phase-out, and verified `Enemies.kill()` clears `e.slam = null` on boss death.
  - Preserved active `mutators` across `game.restart()` and cleanly reset them on `game.toMenu()` in `js/game.js`.
- **UI/UX Improvements:**
  - Added high-contrast wooden-parchment in-match hover tooltips in `js/hud.js` for all seed cards (sprout name, `T1`/`T2`/`T3` upgrade tier badge, dew shortfall / cooldown status, `[1..8]` hotkey, and role blurb) and the Super Bloom button (`[Q]` charge progress / ready hint), clamped safely inside the 1280x720 stage.
  - Added an active Mutator badge pill (`⚡ N Mutators (+X%)`) to the HUD wave panel with automatic weather-pill offset so elements never overlap.
  - Added the stackable **Garden Modifiers (Mutators)** toggle bar in the Stages tab (`js/hud-menu.js`, `css/style.css`) with live coin-bonus preview, tooltips, quick Clear button, and Victory/Defeat mutator summary chips.
- **Enhanced Feature *(existing)*:**
  - Sharpened boss telegraphing and Phase 3 enrage feedback: upgraded `slamWarn` VFX in `js/render-actors.js` with a shrinking radial countdown ring, pulsing ground crosshair/corner brackets, and urgency color shift (`colorblind` & `reducedMotion` safe), plus an enraged pulsing ground aura and rising crown embers. Upgraded `bossSlamWarn` and `bossPhase` WebAudio cues in `js/audio.js` and added `mutatorOn`.
- **New Feature Implemented *(net-new)*:**
  - **Mutator Runs ("Garden Modifiers")** across Stages 1–12, Special stages, and Endless: 5 stackable modifiers in `js/progression.js` (`ironRoots`, `swiftStride`, `scarceSky`, `glassHouse`, `overbloom`), pure simulation hook `BB.Stages.applyMutators` (`js/stages.js`), match/guard/weather integration (`js/game.js`), stacking coin bonus breakdown + `mutatorWins`/`mutatorClears` tracking + `m-mutator` milestone + `a-mutator-3` achievement (`js/meta.js`, `js/save.js`, backwards-compatible with existing saves).
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 101/101 tests passing** (95 baseline + 6 new Loop 1 tests in `tests/mutators.test.js`, 0 failures, 3.6s).
  - `npm run test:browser`: Skipped in sandbox (Playwright Chromium binary not installed in `%LOCALAPPDATA%\ms-playwright`; run `npx playwright install chromium && npm run test:browser` locally to capture screenshots).


## Loop 2 — 2026-12-24
- **Loop #:** 2
- **Checks & Fixes:**
  - Audited Loop 1 baseline (`32a5969`, 101/101 tests), `js/cloud.js`, and `sw.js`.
  - Fixed PWA offline audio caching in `sw.js` by adding `assets/sounds/music/menu.mp3` to `SHELL`, expanding `isStaticAsset` to match `mp3`, and bumping `VERSION` to `bb-v3`.
  - Enriched `progressScore()` fallback in `js/cloud.js` to account for `stars`, `specialClears`, `achievements`, and `mutatorClears` alongside `BB.Save.merge`.
  - Guarded Endless `guardRally` blessing against restoring house guards when the `glassHouse` (`No Guards`) mutator is active (gracefully granting `+150 Dew` instead).
- **UI/UX Improvements:**
  - Added an **Incoming Wave Scouting Preview** (`Next:` enemy icon strip) to `js/hud.js` using `game.nextWavePreview()`, tucked cleanly clear of the wave bar, mutator/weather pills, and boss bar.
  - Added compact `⚡N` (`mutatorBest`) clear badges on Campaign and Special stage cards and armed-mutator indicators (`· ⚡N (+X%)`) on the main Play/Continue CTA in `js/hud-menu.js` + `css/style.css`.
  - Built the 1-of-3 **Garden Blessing Draft** overlay in `js/hud-menu.js` + `css/style.css` with `[1]`/`[2]`/`[3]` keyboard shortcuts and accessible focus states.
- **Enhanced Feature *(existing)*:**
  - Upgraded match speed controls in `js/main.js` and `js/hud.js` from `1x / 2x` to a 3-step **`1x / 2x / 3x`** cycle with gold/amber visual tiers and raised frame-step cap so 3x stays smooth.
  - Added radiant golden-emerald **Garden Blessing burst VFX** (`type: 'blessing'`, `reducedMotion` & `colorblind` safe) in `js/render-actors.js` and procedural harp/chord WebAudio cues (`blessingOffer`, `blessingPick`) in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Endless 5-Wave Garden Blessing Draft (Roguelite Perks):** 6 stackable blessings in `js/progression.js` (`rapidRoots`, `deepDew`, `ironBark`, `frostBite`, `superSurge`, `guardRally`) offered 1-of-3 every 5 survived Endless waves via deterministic RNG in `js/game.js` (`blessingDraft`, `autoPauseBlessing`, `pickBlessing(id)`, `report.blessings`), with full modal UI, VFX, and audio hooks.
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 107/107 tests passing** (0 failures, 2.53s, covering Endless 5-wave blessing drafts, all 6 blessing effects, `nextWavePreview()`, sprout telemetry, `BB.Save.merge`, and PWA audio precaching).


## Loop 3 — 2026-12-24
- **Loop #:** 3
- **Checks & Fixes:**
  - Audited expanded baseline (Stages 1–12 + Water Pool + Rooftop + Endless Blessings + Mutators, 115/115 baseline tests).
  - Audited `reedLancer` in `js/entities/defenders.js` (`SHOOTERS`, `superBloom`, `rapidRoots`/`frostBite` parity) and `pickBlessing('ironBark')` in `js/game.js` (confirmed single-pass scaling across `this.defenders` with no double-scaling on `lilyRaft`/`planterPot` mounts).
  - Fixed `buildReport(won)` stage archetype detection in `js/game.js` (`isWater` checks non-empty `rules.water` array so land stages with `[]` are not misclassified; added `isRoof`).
- **UI/UX Improvements:**
  - Added a high-contrast **Guard Margin Indicator** pill (`🛡 N/M` or `No Guards`, `colorblind` & `reducedMotion` safe) on the bottom-left shed wall in `js/hud.js` whenever house guards are spent or `No Guards` is active.
  - Added a dedicated **⚡ Challenge Contracts** section inside the Tasks tab (`js/hud-menu.js`, `css/style.css`) with tag pills, coin reward chips, `Claim` buttons, Tasks tab unread badge integration, and a Victory screen `.ct-win-banner` callout for newly completed contracts.
- **Enhanced Feature *(existing)*:**
  - Added **Unguarded Lane Breach Warning VFX** in `js/render-lawn.js` (`_drawLaneDanger`): pulsing left-edge lane danger gradient + patio-edge warning triangle/chevron whenever a living Gloomling enters the left 2 columns of a lane whose House Guard is `LOST` (`colorblind` & `reducedMotion` safe).
  - Added procedural `contractComplete` celebratory fanfare and `laneDanger` double-pulse heartbeat cues in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Challenge Contracts (`BB.PROG.CONTRACTS`):** 6 post-Stage-12 tactical challenge contracts (`ct-no-gourd`, `ct-minimal`, `ct-water-dry`, `ct-roof-clean`, `ct-mutator-duo`, `ct-no-guards`) in `js/progression.js`, evaluated on wins in `js/meta.js` (`BB.Meta.contracts()`, `BB.Meta.claimContract()`, `lastResult.completedContracts`), and persisted with backwards-compatible sanitization + cloud union-merge in `js/save.js`.
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 119/119 tests passing** (0 failures, 3.40s, including 4 new Loop 3 test suites in `tests/contracts.test.js`).


## Loop 4 — 2026-12-24
- **Loop #:** 4
- **Checks & Fixes:**
  - Audited expanded post-Stage-12 baseline (161/161 baseline tests including World Cards, Evolved Forms, Challenges, Boss Rush, Water Pool, and Rooftop).
  - Hardened `nextWavePreview()` in `js/game.js` with `try/catch` and safe parsing for custom/Boss Rush wave structures (`w.enemies` strings/objects and `w.boss` fallback).
  - Verified Prism Lily fork telemetry (`sourceDef` / `sourceDefId`) in `js/entities/projectiles.js` and clean synergy state reset across `start()`, `restart()`, `removeDefender()`, and `toMenu()`.
- **UI/UX Improvements:**
  - Added a compact in-match **Garden Synergy** pill (`✨ N Combo(s)`) on the left shed wall (`x = 10, y = 522`) in `js/hud.js` with a wooden-parchment hover tooltip listing each active synergy's name and bonus, plus a celebratory `'synergyActive'` activation toast.
  - Added a **"✨ Garden Synergies"** reference guide section inside the Almanac modal (`js/hud-menu.js`, `css/style.css`) with responsive 2-column→1-column wrapping and bounded scroll so narrow landscape viewports never overflow.
- **Enhanced Feature *(existing)*:**
  - Added subtle shimmering synergy aura rings & golden diamond pips beneath synergy-linked sprouts plus an expanding `'synergy'` burst FX (`colorblind` & `reducedMotion` safe) in `js/render-actors.js`.
  - Added crystalline fifth-interval `'synergyOn'` WebAudio cue subscribed to `'synergyActive'` in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Garden Synergies (`BB.PROG.SYNERGIES`):** 4 live placement combat combos in `js/progression.js` (*Shatter Chill* `+20%` damage vs chilled foes, *Sunlit Thorns* `25%` faster Bramble ticks, *Living Bastion* `15 HP/s` Stonecap regen with Dewbloom behind, *Refraction Volley* `15%` faster Twin Pod fire beside Prism Lily), evaluated on plant/remove in `js/game.js`, applied in `js/entities/defenders.js` & `js/entities/projectiles.js`, with `synergyWins` save tracking (`js/save.js`) and the `a-synergy` (*Master botanist*, `+150` coins) achievement (`js/meta.js`).
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 165/165 tests passing** (0 failures, 19.0s, including 4 new Loop 4 test suites in `tests/synergies.test.js`).


## Loop 5 — 2026-12-24
- **Loop #:** 5
- **Checks & Fixes:**
  - Audited `cc-work` baseline (165/165 baseline tests), `start()` / `restart()` seed & mutator preservation, and `buildReport(won)` metadata.
  - Added `stageName` to `buildReport(won)` in `js/game.js` so run logs and results always show human-readable stage names.
  - Added safe `[R]` quick-retry hotkey in `js/main.js` gated strictly to `WON` / `LOST` / `PAUSED` (never active `PLAYING`, `MENU`, text inputs, or open modals).
- **UI/UX Improvements:**
  - Added **📜 Recent Runs (Garden Chronicle)** inside the Almanac modal (`js/hud-menu.js`, `css/style.css`) showing the last 12 matches with outcome badges, stage names, times, kills/waves, stars, mutator/synergy chips, seed codes, and 1-click **Replay Seed** & **Copy Seed** actions (responsive on narrow landscape viewports).
  - Added `<kbd class="kbd-hint">R</kbd>` badges to Pause Restart and Victory/Defeat Replay/Try Again buttons plus a compact **Seed #...** copy button on result screens.
- **Enhanced Feature *(existing)*:**
  - Added celebratory 24-petal `'confetti'` victory burst VFX (`colorblind` & `reducedMotion` safe) in `js/render-actors.js` triggered on `WON` in `js/game.js`.
  - Added procedural `'seedCopy'` chime and `'quickRetry'` upbeat sweep+pluck WebAudio cues in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Garden Chronicle (Persistent Run History & Deterministic Seed Replay):** Added `RUN_HISTORY_MAX: 12` (`js/progression.js`), backwards-compatible `runHistory` sanitization + deduplicated cloud union-merge (`js/save.js`), and `BB.Meta.runHistory()` + `BB.Meta.replayRunOptions(runId)` (`js/meta.js`) to deterministically replay any past run with its exact seed and mutators.
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 168/168 tests passing** (0 failures, 18.2s, including 3 new Loop 5 test suites in `tests/chronicle.test.js`).


## Loop 6 — 2026-12-24
- **Loop #:** 6
- **Checks & Fixes:**
  - Audited `js/config.js` defender IDs against Loop 4 `sunBramble` synergy and fixed `'hearthLantern'` → `'hearthLamp'` in `js/game.js` so Hearth Lantern properly activates `sunBramble` on adjacent `brambleMat`s.
  - Preserved `ascension` tier cleanly across `game.restart()` and `buildReport(won)`.
- **UI/UX Improvements:**
  - Added the compact **NG+ Ascension** tier stepper (`NG+0..NG+5`) with live scaling/coin-bonus preview inside the Stages modifier bar (`js/hud-menu.js`, `css/style.css`), plus `NG+N` badges on cleared stage cards and armed `NG+N` indicators on the Play/Continue CTA.
  - Added an in-match **`👑 NG+N`** HUD pill (`x = 10, y = 490`, `colorblind` safe) on the left shed wall in `js/hud.js` whenever Ascension is active.
- **Enhanced Feature *(existing)*:**
  - Added royal-violet & gold **NG+ Ascension Boss Aura** and tiered floating crown diamond glints (`1..5`, `colorblind` & `reducedMotion` safe) in `js/render-actors.js`.
  - Added resonant ascending minor-to-major `'ascendUp'` WebAudio cue in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **NG+ Ascension Tiers (Tiers 1–5):** Added `BB.PROG.ASCENSION` (`js/progression.js`), pure scaling hook `BB.Stages.applyAscension(rules, tier)` (`js/stages.js`), backwards-compatible `ascensionClears` + `maxAscension` cloud max-merge (`js/save.js`), stacking Ascension coin bonus breakdown + `ascensionBest` + `m-ascend` milestone + `a-ascend-5` (*Apex bloom*) achievement (`js/meta.js`).
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 171/171 tests passing** (0 failures, 10.4s, including 3 new Loop 6 test suites in `tests/ascension.test.js`).


## Loop 7 — 2026-12-24
- **Loop #:** 7
- **Checks & Fixes:**
  - Audited shooter targeting (`js/entities/projectiles.js`, `js/game.js`) and Sandbox meta isolation (`js/meta.js`): ensured default `'front'` targeting preserves 100% baseline determinism across all 171 prior tests and guaranteed `mode: 'sandbox'` reports return `null` in `BB.Meta.applyReport()` (zero coin/star/achievement/contract/history exploits).
  - Verified Sandbox wave handling never auto-wins or displays `NaN` / `0/0` wave progress.
- **UI/UX Improvements:**
  - Added an in-match **Targeting Mode Pill** (`🎯 Front` / `🎯 Strong` / `🎯 Boss`) on the left shed wall (`x = 10, y = 458`) with a wooden-parchment hover tooltip (`[T]` hotkey) and a clean `"Garden Sandbox · Free Play"` wave header in `js/hud.js`.
  - Added a **🧪 Garden Sandbox** launch card in the Stages -> Sandbox tab and a non-blocking floating **Sandbox Control Dock** (`.sb-dock`) during Sandbox matches (`+Gloomling`, `+Pot-Helm`, `+Hopper`, `+Shield`, `+Monarch`, `Target [T]`, `+Dew`, `Clear`) in `js/hud-menu.js` + `css/style.css`.
- **Enhanced Feature *(existing)*:**
  - **Tactical Targeting Priorities (`front` / `strong` / `boss`):** Added `setTargetMode`, `cycleTargetMode`, and `priorityTarget` in `js/game.js`, priority-seeking projectile pass-through in `js/entities/projectiles.js`, `[T]` hotkey in `js/main.js`, corner-bracket priority reticle ring (`colorblind` & `reducedMotion` safe) in `js/render-actors.js`, and `'targetSwitch'` / `'sandboxSpawn'` WebAudio cues in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Garden Sandbox Mode (`stageId: 'sandbox'`):** Added `BB.PROG.SANDBOX` & `BB.PROG.TARGET_MODES` (`js/progression.js`), `BB.Stages.buildRules('sandbox')` with 9,999 Dew, 0.25s instant cooldowns, and all unlocked sprouts (`js/stages.js`), on-demand `sandboxSpawn()`, `sandboxClear()`, and `sandboxRefillDew()` APIs (`js/game.js`), and `BB.Meta.sandboxStartOptions()` (`js/meta.js`).
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 174/174 tests passing** (0 failures, 8.88s, including 3 new Loop 7 test suites in `tests/sandbox.test.js`).


## Loop 8 — 2026-12-24
- **Loop #:** 8
- **Checks & Fixes:**
  - Audited `Enemies.kill()` in `js/entities/enemies.js` to confirm strict idempotency (preventing double-count on already-`DYING` enemies) and wired `game._onEnemyPop(e, source)` cleanly.
  - Verified combo & Bloom Fever timers pause cleanly during `PAUSED` / `blessingDraft` and reset completely across `start()`, `restart()`, and `toMenu()`.
- **UI/UX Improvements:**
  - Added a live **Combo Streak & Bloom Fever** decay bar pill (`🔥 Nx` / `🔥 FEVER!`, `colorblind`-safe) on the left shed wall (`x = 10, y = 424`) in `js/hud.js` whenever `combo.count >= 3` or `feverT > 0`.
  - Added a `Best combo` (`🔥 Nx`) stat entry to Victory, Defeat, and Endless result screens in `js/hud-menu.js` whenever `maxCombo >= 3`.
- **Enhanced Feature *(existing)*:**
  - Added floating `'comboPop'` streak & FEVER burst callouts with expanding double golden rings + 8 sparkle rays (`colorblind` & `reducedMotion` safe) in `js/render-actors.js`.
  - Added pitch-escalating `'comboTick'` chime and rising major-add9 `'feverStart'` fanfare subscribed to `'comboStep'` & `'feverStart'` in `js/audio.js`.
- **New Feature Implemented *(net-new)*:**
  - **Pop Combo Streak & Bloom Fever (`BB.CFG.COMBO`):** Added `COMBO` tuning in `js/config.js` (`4.0s` streak window, `12x` Fever threshold, `6.0s` Fever duration, `+15%` shooter fire rate, `+5` bonus Dew per pop), simulation engine in `js/game.js` + `js/entities/defenders.js`, backwards-compatible `counters.bestCombo` in `js/save.js`, and the `a-combo-20` (*Chain reaction*, `+150` coins) achievement in `js/progression.js` + `js/meta.js`.
- **Verification / Build Status:**
  - `node --check` across all `js/**/*.js` and `sw.js`: **PASS** (0 syntax errors).
  - `npm test` (`node --test tests/`): **PASS — 176/176 tests passing** (0 failures, 9.11s, including 2 new Loop 8 test suites in `tests/combo.test.js`).
