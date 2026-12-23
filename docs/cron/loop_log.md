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
