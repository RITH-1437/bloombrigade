# Bloom Brigade: Project Inspection Report

**Date:** 2026-12-22. **Branch:** `main` at `0ed3f93`. Uncommitted house-guard changes were in the working tree.

**Scope:** I read the code in `js/`, `js/entities/`, `tests/`, `index.html`, CI and the Vercel config.

**Checks run:**
- `node --check` on every JS file: all pass.
- `node --test tests/`: **51 / 51 pass**.
- Headless-browser smoke test at 1920x1080, 1366x768 and 390x844 (portrait phone):
  - It loaded the menu.
  - It left Stage 1 undefended for 2 minutes.
  - It ran a bot that cleared Stage 1.
  - The result was **0 console errors** and 0 render errors, and the bot WON in 1:47.

## Status (2026-12-22, after the follow-up)

Every item below is checked off. Tests: `node --test tests/` **76 / 76 pass**; the browser smoke test passes at all three sizes
with 0 console errors. The one item left for a person: confirm that Vercel's production branch is `main` (see P0).

## Priority legend

| Priority | Meaning |
| --- | --- |
| **P0** | Blocks release, or players get the wrong build. Fix now. |
| **P1** | A real bug, or a gap players will notice. Fix before sharing the game. |
| **P2** | Polish, balance or maintainability. Schedule it. |
| **P3** | Nice to have. Backlog. |

## Summary

| Area | P0 | P1 | P2 | P3 |
| --- | :-: | :-: | :-: | :-: |
| Bugs | 1 | 4 | 5 | 1 |
| Improvements | 0 | 3 | 6 | 2 |
| Enhancements | 0 | 1 | 4 | 6 |

The game is stable: the tests are green, there are no runtime errors, and the core loop, meta loop and boss all work. The most urgent issue is about deployment, not code: the default branch still holds the old clone. After that, the main gaps are:
- the two-boss stage;
- the phone layout;
- replay variety;
- docs that have drifted behind the newest features.

---

## 1. Bugs

### P0

- [x] **The default branch `master` is still the old PvZ clone.**
  - `origin/HEAD -> origin/master`, and `master` is at `c2211ef Peashooter design`. All Bloom Brigade work, 5 commits, is only on `main`.
  - Vercel builds production from the default branch, and GitHub shows it first, so both would serve the old clone, including its PvZ-named assets.
  - **Fix:** merge `main` into `master` through a PR, or switch the default branch and Vercel's production branch to `main`.
  - **Done (2026-12-22):** GitHub's default branch is now `main` (`origin/HEAD -> origin/main`). Still to confirm by hand: Vercel's production branch is `main`. `master` still holds the old clone and can be archived or deleted.

### P1

- [x] **The boss bar shows only one boss when two are alive.** `js/hud.js:1173` (`findBoss`)
  - The new *Glass Conservatory* final wave spawns the Mire Monarch and the Elite Monarch together.
  - `findBoss` returns the first living boss, so the second boss has no health bar.
  - When the first boss dies, the bar's intro animation plays again for the second one.
  - **Fix:** show two stacked bars, or one bar with a "2 bosses" badge, and pick the boss that is closest to the house.
  - **Done:** up to two stacked bars (`findBosses`), living boss first, then the one closest to the house; each bar keeps its own intro.
- [x] **The phone layout is unplayable in portrait.** Seen in the 390x844 screenshot.
  - The 16:9 stage letterboxes down to about 390x220, so the cards and text are too small to tap.
  - There is no "rotate your device" prompt.
  - `index.html:5` also sets `maximum-scale=1, user-scalable=no`, which blocks pinch zoom. That is an accessibility problem as well.
  - **Fix:** add an orientation overlay for portrait screens under about 600px, and drop `user-scalable=no`.
  - **Done:** rotate guard and portrait thumb dock (AGY, `e8d1857`); `maximum-scale` / `user-scalable=no` removed, `touch-action: manipulation` added.
- [x] **Assets are cached for a year, and their file names never change.** `vercel.json:8`
  - `/assets/*` is sent as `max-age=31536000, immutable`, but the SVG names have no content hash.
  - Any art change will not reach returning players for up to a year.
  - **Fix:** use a short `max-age` plus `must-revalidate`, or add version query strings or hashed file names.
  - **Done:** assets 1 h + stale-while-revalidate; html/js/css/manifest must-revalidate; `sw.js` no-cache.
- [x] **CI only runs on `main`.** `.github/workflows/ci.yml:5,7`
  - PRs into the default branch `master` get no test run.
  - **Fix:** add `master` to both branch lists, or retire `master`; see the P0 item.
  - **Done:** push and pull_request on `main` and `master`.

### P2

- [x] **Sky-dew value ignores stage rules.** `js/game.js:560`
  - `SKY_DEW_VALUE` (10) is read from `CFG` rather than from `game.rules.skyDew`.
  - Dusk Watch and Glass Conservatory already have fewer sky drops, and each drop is now worth only 10, so night stages may be much harder than intended.
  - **Fix:** add a `value` field to `rules.skyDew` and tune each stage.
  - **Done:** `rules.skyDew.value` (stage `skyDewValue`, else `CFG.SKY_DEW_VALUE`); Dusk Watch 25, Conservatory 15.
- [x] **A boss slam can be wasted on a phased-out Dewbloom.** `js/entities/enemies.js:119`, `js/entities/defenders.js:220`
  - `pickSlamTile` picks any occupied tile.
  - `Defenders.damage` ignores phased-out or untargetable sprouts, so the slam lands, shows its effect and destroys nothing.
  - **Fix:** skip untargetable sprouts in `pickSlamTile`.
  - **Done:** `slammable()` skips phased-out, dying, untargetable sprouts and Ember Gourds.
- [x] **Gloomlings walk straight through a phased-out Dewbloom.** `js/entities/enemies.js` (`biteable`)
  - A Dewbloom that has phased out cannot be bitten, so Gloomlings pass its tile.
  - Once it phases back in, they are already behind it and never come back for it.
  - This makes Dewblooms nearly unkillable and lets enemies slip one tile further.
  - Confirm whether this is intended. If not, make enemies wait on the tile, or treat the tile as blocked.
  - **Confirmed by design:** a phased-out Dewbloom cannot be bitten, so Gloomlings walk on (covered by `tests/sim.test.js`); a comment now says so in `enemies.js`.
- [x] **Slowed bites use the move multiplier, not `SLOW_ATTACK_MULT`.** `js/entities/enemies.js:244`
  - Frost always sets `e.slowMult`, so `CFG.SLOW_ATTACK_MULT` is never used.
  - The two values are both 0.5 today, so this is harmless, but it is a trap for future tuning.
  - **Done:** `slowAttackMult` per enemy (default `SLOW_ATTACK_MULT`).
- [x] **`Enemies.damage` returns `amount`, not the damage actually dealt.** `js/entities/enemies.js:341`
  - The code comment says it returns "the damage actually dealt", but overkill and armor overflow are not subtracted.
  - Nothing relies on the return value yet. Any future damage stats will be wrong.
  - **Done:** returns armor absorbed + HP lost.

### P3

- [x] **The play button says "Start: Stage 1" on a new save.** `js/hud.js:2218`
  - It is not wrong, but the prompt asked for "Continue".
  - Consider "New Game" for a fresh save and "Continue" afterwards.
  - **Done:** a fresh save says "New game".

---

## 2. Improvements (existing features, done better)

### P1

- [x] **Commit or drop the house-guard work in progress.**
  - `README.md`, `docs/ARCHITECTURE.md`, `js/config.js`, `js/game.js`, `js/hud.js`, `js/render.js` and `tests/sim.test.js` all have uncommitted changes.
  - Those changes pass the tests and show no errors in the browser.
  - Commit them as one change so `main` matches what is deployed.
  - **Done:** committed as `9112fad`.
- [x] **Docs have drifted behind the code.** `README.md` and `docs/META.md` do not mention:
  - the *Glass Conservatory* stage, which needs Stage 6 and level 8;
  - `SKY_DEW_VALUE`;
  - the faster Dewbloom (it now produces every 12s instead of every 22s);
  - house guards, which only `docs/ARCHITECTURE.md` covers.
  - **Done:** README, `docs/META.md` and `docs/ARCHITECTURE.md` cover Misty Marsh, stars, Daily, achievements, settings, save codes, sync, the file split, PWA and the new keys.
- [x] **Replays play out the same every time.** `js/game.js:183`
  - Every campaign and special stage seeds its random numbers with the fixed `CFG.RNG_SEED`.
  - So lane picks, sky-dew spots and Dewbloom phase timing repeat exactly on every replay, and players can memorise the stage.
  - **Fix:** seed with `hash(stageId) ^ runCounter`. Tests can keep a fixed seed by passing one to `start()`.
  - **Done:** each run is seeded (stage hash, varied per run in the browser; `start({seed})` replays exactly); the seed is in the report.

### P2

- [x] **Saves can collide across tabs.** `js/save.js`
  - There is no `storage` event listener, so two open tabs overwrite each other's save. Coins or claimed tasks can be lost, or claimed twice.
  - **Fix:** listen for `storage`, reload the save, and refresh the menu.
  - **Done:** `BB.Save.watch` reloads on `storage` events and Meta emits `change` {what:'sync'}.
- [x] **No auto-pause on window blur.** `js/main.js:352`
  - The game pauses only when the tab is hidden, so alt-tabbing to another window keeps it running.
  - Add a `blur` listener.
  - **Done:** `blur` pauses a running match.
- [x] **`hud.js` is 2,711 lines and `render.js` is 1,715 lines.**
  - Split `hud.js` into `hud-match.js` (canvas HUD) and `hud-menu.js` (DOM hub and overlays).
  - Split `render.js` into the lawn, entities and fx.
  - Smaller files make conflicts between AGY and Claude edits less likely.
  - **Done:** `hud.js` + `hud-menu.js`; `render.js` + `render-lawn.js` + `render-actors.js` (shared helpers via `BB._hudKit` / `BB._renderKit`).
- [x] **The Endless wave cache never shrinks.** `js/game.js:248`
  - `_endlessCache` keeps every wave generated so far. A 1-hour run holds a few hundred small objects, which is harmless but unbounded.
  - Keep only waves `i-1` and `i`.
  - **Done:** waves older than two behind the current one are dropped.
- [x] **No browser QA in CI.**
  - The Playwright scripts live in a scratch folder, not in the repo.
  - Move a slim version into `tests/browser/` and run it in CI with `npx playwright install chromium`.
  - **Done:** `tests/browser/smoke.mjs` (Playwright, 3 viewports) runs as the CI `browser` job.
- [x] **The replay economy can be farmed.**
  - A Stage 1 replay pays 30 coins in about 1:45, which is roughly 1,000 coins an hour, and buys all of a sprout's tiers in about 90 minutes.
  - Consider a daily replay cap, or replay pay that grows with the stage number.
  - **Done:** paid replays capped at 10 per day (`REWARDS.replayDailyCap`).

### P3

- [x] Add `aria-label`s and keyboard focus to the canvas HUD (cards, shovel, pause), or mirror them with DOM buttons. Today only the DOM menu is accessible to screen readers.
  - **Done:** keyboard tile cursor (arrows + Enter), `C` collects dew, screen-reader help text and a live region for toasts; dialogs are focus-managed.
- [x] Wave composition data is duplicated across `CAMPAIGN` entries. A small helper like `wave(delay, gap, trig, stagger, list, flags)` would make the data easier to read.
  - **Done:** `W(...)` helper in `progression.js` (output verified identical).

---

## 3. Enhancements (new features)

### P1

- [x] **A settings panel**, with:
  - separate music and SFX volume (only mute exists today);
  - a screen-shake toggle or reduced-motion option;
  - a colorblind-safe palette for lane, guard and slam warnings, which rely on red and green;
  - a "Reset save" button behind a confirmation.
  - **Done:** Settings dialog (menu top bar and pause screen) with all four, plus save code copy / load.

### P2

- [x] **A 2x speed button** in the match HUD. `BB.app.setSpeed` already exists, but only developers can reach it.
  - **Done:** HUD button and `X`.
- [x] **Stars per stage**: 1 star for a clear, 2 for no guard lost, 3 for no sprout lost. Each star pays a small coin bonus.
  - **Done:** shown on stage cards and the victory screen; `REWARDS.starBonus` per new star.
- [x] **More campaign content.** There are 6 campaign stages, and Stage 1 is only 7 enemies long.
  - Add a second area of 6 stages with a new terrain rule (water lanes, or fog that hides the right half of the lawn).
  - Give it 2 new sprouts and 2 new Gloomlings.
  - **Done:** Misty Marsh, stages 7-12 with fog, Lumen Bulb, Bramble Mat, Shield Gloomling, Splitter / Droplings.
- [x] **Save export and import** as a short code string, so players can move their progress between browsers and devices.
  - **Done:** `BB1.` codes with a checksum, in Settings.

### P3

- [x] A sprout almanac showing unlocked sprouts and Gloomlings, with their stats and tier effects.
  - **Done:** Almanac dialog in the menu top bar.
- [x] An Endless leaderboard share card: a PNG image with the wave reached, time and sprouts used.
  - **Done:** Share card button on the Endless result (share sheet or PNG download).
- [x] Daily Challenge: one fixed-seed special stage per day, with the same seed for everyone.
  - **Done:** Stages tab card; one stage, twist and seed per day.
- [x] Achievements such as "Beat the Monarch without a Stonecap" or "Endless wave 30".
  - **Done:** 10 achievements in the Tasks tab, with toasts.
- [x] Background music: a looping procedural track in `audio.js` that changes for boss waves.
  - **Done:** procedural menu / match / boss tracks on their own volume bus.
- [x] A PWA manifest and service worker so the game can be installed and played offline.
  - **Done:** `manifest.webmanifest`, `sw.js` (offline play verified over http).

---

## Suggested order

1. P0: fix the default branch and Vercel production branch.
2. P1: commit the house-guard work and update the docs.
3. P1: the two-boss bar, the portrait prompt, asset caching, and CI branches.
4. P1: seed replays by stage and run, and add the settings panel.
5. P2 and P3 as the roadmap allows.
