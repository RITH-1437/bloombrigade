# Bloom Brigade: playtest report and fix list

- Site: https://bloom-brigade.vercel.app
- Tested: 22 December 2026, Stage 1 (Green Lawn) only, keyboard controls, 1040 x 992 window
- Result: cleared in 2:13, 1 of 3 stars, 7 popped, 7 planted, +145 coins
- Not tested: Stages 2-12, special stages, bosses, upgrades, tasks, Coin Garden, touch, sound

## Instructions for Claude

You are working in the Bloom Brigade source code. Read the code first and find the cause of each issue before changing anything. The notes below come from playing the live site, not from reading the code, so confirm each one. Work in the order given, keep the current art style and controls, and do not change saved-progress data. Work on a new branch, run the build and any tests, and summarize what changed. Do not deploy or merge until I approve.

## Fixes

### 1. Dewbloom disappears around dew production (high)
- Seen: several times, around when it dropped dew, a Dewbloom vanished, left a dotted ring on the grass, then regrew from a small sprout.
- Check: whether the planting animation is being replayed on each production, or the sprite scale or opacity reaches zero.
- Done when: the Dewbloom stays visible the whole time and shows only a small bounce or glow when it makes dew.
- **Fixed (branch `fix/playtest-report`).** Cause: not an animation bug but a deliberate "phase-out" mechanic (`js/entities/defenders.js`): every 11s the Dewbloom vanished for 3-4s (dotted ring = its reserved tile) and then replayed its grow-in animation. Its timing sat close to dew production. Now off by default (`CFG.DEFENDERS.dewbloom.phaseOut: false`); the Dewbloom keeps its existing bounce and glow when it drops dew. Also fixed: upgrade tiers 2-3 set a *slower* drop interval (20s / 18s vs the 12s base) while saying "faster drops"; they are now 11s / 10s.

### 2. Planting on a tile occupied by a Gloomling (high)
- Seen: in lane 5, column 1, a Pip Pod was planted where a Gloomling was standing. It cost 100 dew, and the Gloomling still reached the house guard.
- Done when: planting on an occupied tile is blocked, no dew is spent, no cooldown starts, and the tile shows the red "not allowed" outline.
- **Fixed.** Cause: `game.canPlace` never checked for Gloomlings. It now refuses with reason `enemy` (no dew, no cooldown), the hover ghost turns red, the tile flashes the red mark and a toast says "A Gloomling is standing there". Ember Gourd (a blast) and Bramble Mat (ground thorns) are still allowed under a Gloomling, since that is what they are for.

### 3. Stage card icons overflow (medium)
- Seen: on the Stages tab, the sprout icons on stages 7-12 wrap to a second line and spill out of their box. On stage 7 they overlap the title and the "NEW" text.
- Done when: all icons fit inside the box on every card, with no overlap, at desktop and phone sizes.
- **Fixed.** Cause: the sprout strip wrapped onto a second line once a stage had 7-8 sprouts. It is now one row whose icons shrink to fit. On phones the stage, special, upgrade and task grids also go 2-3 across (the old phone rules targeted class names that do not exist, so stage rows stayed six across).

### 4. Stage 1 difficulty for beginners (medium, balance)
- Seen: start is 50 dew. The final swarm entered four lanes while only two shooters were planted.
- Note: the tester reacted slower than a person would.
- Suggested: start Stage 1 with 75-100 dew, or delay the final swarm by about 10 seconds. Change Stage 1 only.
- Done when: a new player can plant one shooter in most lanes before the final swarm.
- **Fixed (Stage 1 only).** 100 starting dew, and the final swarm comes about 10s later and a little more spread out. In a 20-run simulation of a slow beginner, lanes with a shooter when the final swarm arrives went from 2-3 to 3-5 (mostly 4); house guards used dropped from 0.90 to 0.65 per run.

### 5. Empty space in square or tall windows (low)
- Seen: at 1040 x 992 there are large plain green bands above and below the game.
- Done when: the space is used better or decorated, and a phone held upright gets a usable layout or a "rotate your phone" message.
- **Fixed.** The bands around the game are painted as scenery: sky with clouds and a hedge line above, garden soil with grass and flowers below, hedge walls at the sides of wide windows (cached, no per-frame cost). Phones held upright already had their own layout; it is now fixed where it broke: the menu panel was 20px wider than the screen, top-bar buttons were hidden behind it, tabs were cut off, and the victory screen and Settings / Almanac dialogs overlapped.

## Final checks

- [x] Stage 1 can be played start to finish with keyboard, mouse and touch
- [x] Dewblooms never disappear while alive
- [x] Planting on an occupied tile costs nothing
- [x] All 12 stage cards display cleanly
- [x] Existing saved progress still loads
- [x] No errors in the browser console

Checked on 22 December 2026, on the branch: Stage 1 won using only keyboard input (1366x768), only mouse clicks (1040x992) and only touch taps (390x844 phone); a Dewbloom watched for 40s never vanished; all 12 stage cards measured with no overflow at 1040x992, 1366x768, 2560x1080, 800x1200 and phone; a save made before the fixes loads with its coins, stages and upgrades; 0 console errors. `node --test tests/` 82 / 82 pass (new: `tests/playtest.test.js`); browser smoke passes at 3 sizes.
