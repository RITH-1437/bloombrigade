# Bloom Brigade: Architecture Contract

Bloom Brigade is an original lane-defense game: garden sprouts hold 5 lanes against oozing **Gloomlings**.
The resource is **Dew**. Every lane has one **Sweeper Beetle** as its last-line clear.
All names, art and sounds are original. Do **not** use names, art or sounds from any existing commercial game.

The game is a static web app with no build step and plain `<script>` tags (classic scripts, not ES modules), so it runs from
Live Server (`127.0.0.1:5500/index.html`) and from `file://`. Everything lives on `window.BB`.
Write ES2017 or older: `const`/`let`, arrow functions and classes are OK. No `import`/`export`, no npm runtime dependencies.

## Files and owners (each lane edits ONLY its own files)

| Lane | Files |
|---|---|
| Lead | `js/config.js` (balance, layout, waves; read-only for everyone else), this document |
| A: Core | `js/util.js`, `js/game.js`, `js/main.js` |
| B: Roster | `js/entities/defenders.js`, `js/entities/enemies.js`, `js/entities/projectiles.js` |
| C: Art/Render | `assets/*.svg`, `js/assets.js`, `js/render.js`, `js/render-lawn.js`, `js/render-actors.js`, `docs/asset-provenance.md` |
| D: UI | `index.html`, `css/style.css`, `js/hud.js`, `js/hud-menu.js`, `js/audio.js`, `manifest.webmanifest`, `sw.js` |
| E: QA | `tests/**` (Node suite + `tests/browser/smoke.mjs`), `.github/workflows/ci.yml` (and small, clearly-reported fixes anywhere after integration) |

Script load order in `index.html` (fixed):
`config.js, progression.js, util.js, save.js, stages.js, challenges.js, expeditions.js, meta.js, cloud.js, assets.js, audio.js, entities/projectiles.js,
entities/defenders.js, entities/enemies.js, game.js, render.js, render-lawn.js, render-actors.js, render-challenge.js, render-expedition.js, looks.js, hud.js, hud-menu.js, main.js`
(`docs/META.md` adds the progression modules; `tests/features.test.js` checks this order and that `sw.js` precaches every script.)

**`util.js`, `game.js` and `entities/*.js` must not touch the DOM, `window.document` or canvas.** They must run headless in Node
with `global.window = global` (the QA lane runs them that way). They may read `window.BB`.

## Coordinates

- The stage is 1280x720 **logical** px. `main.js` scales and centers it in the window (letterboxed, CSS fills the page)
  and handles `devicePixelRatio`. Everyone else draws and does hit-tests in logical coordinates.
- Cell (row r, col c): left = `LAWN_X + c*TILE_W`, top = `LAWN_Y + r*TILE_H`, center = `BB.util.cellCenter(r, c)`.
- A lane's ground line, where feet stand, is `BB.util.rowY(r)` = cell top + `TILE_H*0.78`. Entity `y` is this ground point.
  Sprites are drawn bottom-center anchored at (x, y).
- The lawn spans x 220..1120, y 130..700. The HUD band is y 0..118. Enemies spawn at x 1200 and walk left (−x).

## `BB.util` (Lane A)
`clamp(v,a,b)`, `lerp(a,b,t)`, `makeRng(seed) -> () => float in [0,1)` (mulberry32), `cellCenter(r,c) -> {x,y}`,
`rowY(r)`, `colX(c)` (center x), `cellAt(x,y) -> {row,col} | null` (null outside the lawn), `uid() -> int`,
`easeOutCubic(t)`, `easeOutBack(t)`, `dist(ax,ay,bx,by)`.

## `BB.Game` (Lane A): `const game = new BB.Game(); game.start();`

State fields (read by everyone):
```
game.state      'MENU' | 'PLAYING' | 'PAUSED' | 'WON' | 'LOST'
game.time       sim seconds since start (advances only while PLAYING)
game.dew        current dew
game.rng        seeded rng (from makeRng(CFG.RNG_SEED)); reseeded on start()
game.grid[r][c] defender entity or null (5x9)
game.defenders  [] defender entities
game.enemies    [] enemy entities
game.projectiles[] projectile entities
game.pickups    [] dew pickups: {id, kind:'pickup', x, y, targetY, value, state:'FALLING'|'RESTING'|'COLLECTING', ttl, age, fromX, fromY, t}
game.sweepers   [5] {row, x, y, state:'READY'|'ACTIVE'|'USED'}
game.fx         [] short-lived effects {type, x, y, t, life, ...extra}. t counts up from 0; removed when t >= life
game.decals     [] {type:'scorch', x, y, r, t, life}
game.cards      { [defId]: {id, cooldownLeft, cooldownTotal} }
game.selected   null | {type:'card', id} | {type:'shovel'}
game.hover      null | {row, col, valid:bool, reason:string}   (set by main.js input each pointer move)
game.wave       {index, total, progress:0..1, flagWarnT:0|secs, isFinal, flagsAt:[indexes], spawnedAll:bool}
game.shake      {t, mag}   (camera shake remaining time and magnitude; render applies it)
game.stats      {kills, planted, dewCollected}
game.lostRow    row index where the loss happened, or -1
```
Methods:
```
start()                    reset everything to a fresh run and set state 'PLAYING'
restart()                  same as start()
pause() / resume() / togglePause()
update(dt)                 one fixed sim step (main.js calls it with CFG.SIM_STEP); no-op unless PLAYING
on(evt, fn) / off(evt, fn) / emit(evt, data)
select(sel)                set game.selected (or null); emits 'select'
canPlace(row, col, defId) -> {ok, reason}   reason in 'occupied'|'dew'|'cooldown'|'bounds'|'state'
tryPlace(row, col, defId) -> bool  ATOMIC: check bounds, empty tile, dew >= cost, cooldownLeft <= 0,
                           then deduct dew, start cooldown, create via BB.Defenders.create, insert into grid and defenders.
                           Emits 'plant' {def} or 'denied' {reason}
tryShovel(row, col) -> bool removes the defender, refunds floor(cost*SHOVEL_REFUND/5)*5, emits 'shovel' {def, refund},
                           adds fx {type:'dust'} and fx {type:'float', text:'+N'}
tryCollectAt(x, y) -> bool  collects the nearest FALLING/RESTING pickup within PICKUP_RADIUS (state -> 'COLLECTING';
                           dew is credited when it reaches DEW_COUNTER_POS, or immediately when it is clicked. Pick one and document it)
spawnPickup(x, y, targetY, value)        plant dew (Dewbloom) and sky dew both use this
addFx(obj) / addDecal(obj) / addShake(mag, time)
spawnProjectile(type, row, x, y, opts) -> p   uses BB.Projectiles.create, pushes into game.projectiles
spawnEnemy(type, row) -> e                  uses BB.Enemies.create
enemiesInRow(row) -> []     lane index rebuilt once per tick (living, non-DYING enemies, sorted by x asc)
firstEnemyAhead(row, x, maxX = CFG.TARGET_MAX_X) -> e|null   nearest living enemy with e.x >= x-10 && e.x <= maxX
enemiesInRect(x0, y0, x1, y1) -> []         living enemies whose (x, y) is inside the rect
defenderAt(row, col) -> d|null
weather {id, state 'CLEAR'|'WARN'|'ON', t} / weatherStat(key, dflt)   Weather (CFG.WEATHER), own RNG; none in classic and Stage 1.
                           Emits 'weatherWarn', 'weatherStart', 'weatherEnd' {id} and 'thunder' {enemy}
canTool(id, row, col) -> {ok, reason} / tryTool(id, row, col) -> bool   Star Tools (js/orbit.js)
superReady() / canSuper(row, col) -> {ok, reason} / trySuper(row, col) -> bool   Super Bloom (CFG.SUPER): each pop adds 1 to
                           game.superCharge; at game.superNeed the player can supercharge one sprout, then the need grows by STEP.
                           Effects live in BB.Defenders.superBloom. Emits 'superReady' and 'superBloom' {def, row, col}
removeDefender(d)          clears the grid slot and marks d.dead = true
```
Per-tick order inside `update(dt)`: time and cooldowns → sky dew timer → wave director → rebuild lane index → defenders
→ enemies → projectiles → sweepers (trigger and move) → pickups → fx/decals/shake → cleanup (dead entities, off-stage
entities beyond `CLEANUP_MARGIN`) → win/loss check.

- **Win:** all waves spawned and no enemies alive → state 'WON', emit 'win'.
- **Loss:** an enemy with `x < HOUSE_X` whose lane sweeper is not READY/ACTIVE → state 'LOST', `lostRow = row`, emit 'lose'.
  (When the sweeper is READY, the trigger at `SWEEPER_TRIGGER_X` fires first.)
- **House guards:** the five lanes are each held by one guard posted at the house, and a lane's guard IS its Sweeper Beetle
  (`game.guardState(row)` -> 'READY' | 'ENGAGED' | 'LOST', `game.guardLost(row)`, `game.guardsLeft()`). The first breach in a
  lane spends that lane's guard (emit `guardLost` {row, guardsLeft} + a crest fx at `HOUSE_GUARD_X`); a later breach in a lane
  whose guard is LOST ends the run (emit `guardBreach` {row, enemy} just before `lose`). A breach in one lane never spends
  another lane's guard.
- **Sweeper:** when a living enemy in a READY lane has `x < SWEEPER_TRIGGER_X`, the state becomes ACTIVE and emits 'sweeper' {row}.
  It moves +x at SWEEPER_SPEED, and every enemy it overlaps (|e.x - s.x| < 40) is killed (`BB.Enemies.kill(e, game, 'sweeper')`).
  Past `STAGE_W + 60` it becomes USED.
- **Wave director:** see the comment in `config.js`. Emits 'flagWarn' {index} at the telegraph, 'waveStart' {index, flag, final},
  and 'finalWave'. `wave.progress` moves 0→1 smoothly across the level (time within the current wave interpolates toward the next).

### Events (`game.emit`) used by audio, HUD and render
`plant, denied, shovel, select, collect {value}, dewSpawn, shoot {type}, hit {enemy, metallic}, armorPop {enemy, kind},
enemyDie {enemy}, bite {enemy, def}, defenderDie {def}, explode {x, y}, leap {enemy}, sweeper {row}, guardLost {row, guardsLeft},
guardBreach {row, enemy}, flagWarn, waveStart, finalWave, win, lose, pause, resume, start`

## Roster modules (Lane B)

```
BB.Defenders.create(type, row, col, game) -> d
BB.Defenders.update(d, dt, game)
BB.Defenders.damage(d, amount, game)   // flash, hp--, at hp<=0: state 'DYING', game.removeDefender(d), emit 'defenderDie'

BB.Enemies.create(type, row, game) -> e
BB.Enemies.update(e, dt, game)
BB.Enemies.damage(e, amount, game, opts)  // opts {source:'projectile'|'explosion'|'sweeper', slow:bool}
                                          // armor absorbs first: when armor hp<=0, armor=null, emit 'armorPop', fx 'armorPop'.
                                          // emit 'hit' {enemy, metallic: armor && armor.kind==='pot'}
BB.Enemies.kill(e, game, source)          // state 'DYING', dyingT=0, emit 'enemyDie', stats.kills++

BB.Projectiles.create(type, row, x, y, game, opts) -> p
BB.Projectiles.update(p, dt, game)       // moves at PROJECTILE_SPEED, hits the FIRST overlapping living enemy in its row
                                          // (|e.x - p.x| <= ENEMY_HALF_W), damages it once, then p.dead = true.
                                          // Dies when p.x > STAGE_W + CLEANUP_MARGIN. Never touches another row.
```
Entity shapes (the renderer depends on these fields):
```
defender: {id, kind:'defender', type, row, col, x, y, hp, maxHp, state:'IDLE'|'ATTACKING'|'ARMING'|'DYING',
           animT, flash, shootAnim (secs of recoil left, 0..0.15), pulse (0..1 Dewbloom glow, ramps up before producing),
           fuse (Ember Gourd seconds left), stage (0|1|2 Stonecap damage stage), dead}
enemy:    {id, kind:'enemy', type, row, x, y, hp, maxHp, armor:null|{kind:'cap'|'pot', hp, maxHp},
           state:'WALKING'|'ATTACKING'|'LEAPING'|'DYING'|'IDLE', slowT, burnT, flash, animT, dyingT,
           leapT (0..1 while LEAPING), leapFromX, leapToX, hasLeapt, target (defender being bitten or null), dead}
           status helpers: e.slowT>0 means SLOWED, e.burnT>0 means BURNING
projectile: {id, kind:'projectile', type:'seed'|'frost', row, x, y, vx, damage, slow, dead}
```
Roster rules:
- **Shooters** (pipPod, frostThistle, twinPod) fire only while `game.firstEnemyAhead(row, d.x)` exists. State 'ATTACKING' while
  firing, else 'IDLE'. The projectile spawns at (d.x + 30, d.y − 58). twinPod fires `burstCount` shots `burstGap` apart. Emit 'shoot'.
- **Dewbloom:** `pulse` ramps up over the last 1.5s before producing. It produces through
  `game.spawnPickup(d.x + 10, d.y − 60, d.y − 20, value)` and emits 'dewSpawn'.
- **Stonecap:** `stage` = 0, 1 or 2 from `damageStages`.
- **Ember Gourd:** state 'ARMING' and `fuse` counts down; it is untargetable (enemies walk past it, they don't bite it). At 0 it
  damages every enemy in the 3x3 tile area centered on it (`source:'explosion'`; survivors get `burnT = BURN_DURATION`).
  Then `addShake`, `addDecal({type:'scorch', r: 70, life: decalLife})`, fx 'burst', emit 'explode', and it removes itself.
- **Enemy walk:** x −= speed*(slowed ? SLOW_MOVE_MULT : 1)*dt. The bite target is the defender in its row with
  `|d.x - e.x| < DEFENDER_HALF_W + 8` that is not DYING and not an Ember Gourd. While it has a target: 'ATTACKING', bite every
  `biteInterval / (slowed ? SLOW_ATTACK_MULT : 1)` seconds, `BB.Defenders.damage`, emit 'bite'.
- **Hopper:** the first time it would start ATTACKING (not yet hasLeapt), it LEAPs instead: over `leapDuration` it goes from
  x to `target.x − TILE_W*0.75`, emits 'leap', then hasLeapt = true and speed = speedAfterLeap.
- **Banner:** a normal walker that carries a flag. Same logic as gloomling.
- **Dying:** `dyingT` counts up. Remove (dead = true) after 0.6s. DYING enemies are never targeted or hit.
- **Frost hit:** `slowT = SLOW_DURATION`, add fx {type:'frost'}.
- Every hit sets `flash = HIT_FLASH`. Armor pop adds fx {type:'armorPop', kind, x, y}.

## Rendering (Lane C): `BB.Assets`, `BB.Renderer`
```
BB.Assets.load() -> Promise   // loads every assets/<key>.svg into Image objects; resolves even if some fail
BB.Assets.get(key) -> Image|null
BB.Assets.KEYS                 // list of keys
const r = new BB.Renderer();  r.render(ctx, game, alpha)   // draws the WORLD only (no HUD), logical coords
```
Required asset keys (`assets/<key>.svg`), shared with the HUD:
`def-dewbloom, def-pipPod, def-stonecap, def-stonecap-1, def-stonecap-2, def-emberGourd, def-frostThistle, def-twinPod,
en-gloomling, en-hopper, en-banner, armor-cap, armor-pot, proj-seed, proj-frost, pickup-dew, sweeper, icon-shovel, favicon`
(plus the progression and Misty Marsh keys listed in `js/assets.js`: `def-lumenBulb, def-brambleMat, en-splitter, en-dropling, armor-shield`, ...)
- **File split:** `render.js` is the core (render loop, sprite helpers, shared constants exported as `BB._renderKit`);
  `render-lawn.js` draws background, rule tiles, ambient motes, decals, hover, dusk, house guards and fog;
  `render-actors.js` draws sweepers, sprouts, Gloomlings and bosses, projectiles, pickups and fx. Both add `Renderer.prototype` methods.
- **Settings:** shake is skipped when `BB.Meta.setting('shake')` is off or `reducedMotion` is on; ambient motes and fog drift stop under
  reduced motion; `colorblind` swaps red/green hover and warning colours for orange/blue.
- The lawn background, house edge and checkerboard tiles are drawn procedurally (or cached once in an offscreen canvas).
- Draw order: background → decals → hover/placement preview (ghost sprite, green or red tint; red X with the shovel) →
  sweepers → per row top to bottom: defenders, then enemies (so lower rows overlap upper ones) → projectiles → pickups → fx.
- Apply `game.shake` as a translate around the whole world draw.
- Hit flash (white overlay), SLOWED tint (blue), BURNING tint (charred dark), DYING (fade + sink), idle bob/squash from animT,
  shootAnim recoil, Dewbloom glow from pulse, Ember Gourd fuse swell and flicker, Stonecap crack stages, armor sprite on the
  head with a wobble when hit. A small HP bar appears only after an entity has taken damage.
- If an asset is missing, draw a simple fallback shape. Never throw.

## UI (Lane D): `BB.Hud`, `BB.Audio`, `index.html`, `css/style.css`
```
const hud = new BB.Hud(game);
hud.render(ctx, game)            // draws the HUD band in logical coords (after the world, no shake)
hud.hitTest(x, y) -> null | {type:'card', id} | {type:'shovel'} | {type:'pause'} | {type:'mute'} | {type:'fullscreen'} | {type:'speed'}
hud.closeModal() -> bool         // closes the Settings / Almanac dialog if one is open
BB.Audio.init()                  // lazily creates the AudioContext on first user gesture
BB.Audio.attach(game)            // subscribes to game events and plays procedural WebAudio SFX
BB.Audio.setMuted(bool) / BB.Audio.isMuted()
```
- **File split:** `hud.js` is the canvas HUD band (+ constructor and public API); `hud-menu.js` adds the DOM overlay methods
  (menu hub, pause, results, Settings / Almanac dialogs, Endless share card). Shared helpers travel on `BB._hudKit`.
- HUD: dew counter (icon + number, centered at `DEW_COUNTER_POS`), up to 8 seed cards (cards narrow past 6) with the `def-*` icon, cost,
  and hotkey; unaffordable cards dimmed; a cooldown sweep overlay. The selected card is raised and highlighted. A shovel
  button, a pause button and a mute button. A wave progress bar at top-right with flag markers at `game.wave.flagsAt`. A
  'A big swarm is coming!' or 'Final swarm!' banner while `wave.flagWarnT > 0`. A short 'denied' shake on the card or the
  dew counter when an action fails.
- DOM overlays sit over the stage (`#overlay`, styled by `css/style.css`, scaled with the stage). Title screen with
  Play and How to play, Paused (Resume / Restart), Victory (stats + Play again), Defeat (Try again). Buttons call `game.start()`,
  `game.resume()` and so on. `main.js` exposes `window.BB.app = {game, hud, renderer}` for the overlays and QA.
- Mute is saved in `localStorage['bb.muted']`. Best result is saved in `localStorage['bb.best']`.

## Main loop and input (Lane A: `main.js`)
- `<div id="stage"><canvas id="game"></canvas><div id="overlay"></div></div>` (index.html from Lane D uses exactly these ids).
- On resize: fit 1280x720 into the window keeping aspect, center it, set the canvas CSS size, set the backing store to
  css*DPR, then `ctx.setTransform(scale*dpr, 0, 0, scale*dpr, 0, 0)`. Also scale `#overlay` to match (CSS transform or
  CSS variables `--stage-scale`, `--stage-w`, `--stage-h` on `#stage`).
- rAF loop: `frameDt = min((now-last)/1000, MAX_FRAME_DT)`, accumulate, run `game.update(SIM_STEP)` up to MAX_STEPS_PER_FRAME
  times, then render world, then HUD. Rendering never mutates the sim.
- Pointer mapping: client → logical via getBoundingClientRect / scale. On pointerdown, in this order: HUD hitTest (card
  toggles selection, shovel toggles, pause, mute) → `tryCollectAt` (pickups win over lawn) → lawn cell: shovel → `tryShovel`,
  card → `tryPlace` (keep the selection when it fails; clear it after a successful place) → otherwise clear the selection.
  Right-click or Esc cancels the selection (Esc closes an open dialog first). Esc or P with nothing selected toggles pause.
  Keys 1-8 pick cards, S picks the shovel, Z / V / B use the Star Tools, M mutes, X toggles 1x/2x speed, C collects every dew drop. Arrow keys move a
  keyboard tile cursor and Enter / Space plants or digs there. Hovering a pickup also collects it (forgiving input).
  Update `game.hover` on pointermove.
- Pause automatically when the tab is hidden (`visibilitychange`) or the window loses focus (`blur`).
- Accessibility: the canvas has `role="application"`, a screen-reader help paragraph (`#sr-help`) and a polite live region
  (`#sr-status`) that the HUD uses for toasts and achievements.
- PWA: on http(s) `main.js` registers `sw.js` (network-first for code, cache-first for art; bump `VERSION` when art changes).
