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
  - Pending final run (see verification output).
