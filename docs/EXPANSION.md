# Next Generation Expansion: plan and architecture

The expansion adds to the game; it does not replace anything. Stage ids, save keys, the script order and the `window.BB` contracts stay as they
were, and campaign stages 1-12 play exactly as before (checked by hashing seeded matches against the previous version).

## Audit in short

- `js/config.js` holds unit numbers, `js/progression.js` all stages, rewards and unlocks as data, `js/stages.js` turns a stage into match rules.
- `js/game.js` and `js/entities/*` are the simulation. They never touch the DOM, so tests run them in Node.
- `js/challenges.js` holds stage mechanics that keep state during a match (`game.hz`). Every random system has its own seeded stream.
- `js/save.js` repairs any save on load (`sanitize`) and joins device and cloud saves (`merge`). Both must know every field.
- `js/render*.js` and `js/hud*.js` only read the simulation.

## Plan

1. **Units**: five sprouts and five Gloomlings, each with one new behaviour rather than new numbers.
2. **World 3, Crystal Canopy**: stages 13-18, light wells and crystal shardfall. Players now own more sprouts than the seed bar holds, so
   special stages get a loadout (8 of 13).
3. **Expeditions**: five stages with their own win and loss conditions, in a new module.
4. **Garden Mastery, Museum and Boss Codex**: long-term goals that never change match numbers.
5. **Interface, documents, full test pass.**

Each step is committed with its own tests.

## World 3 rules

| Thing | Rule |
| :--- | :--- |
| Prism Lily | The bolt forks into both neighbouring lanes where it hits |
| Healing Moss | Heals the 8 tiles around it, never itself or other moss |
| Solar Vine | Dew per drop grows with age (15, 30, 50); every bite sets it back |
| Mirror Fern | Repeats the seeds of the shooter behind it at 60%; bounces mirror shards |
| Crystal Thorn | Hits everything up to 2 tiles ahead through armor; digs up Burrowers |
| Crystal Gloomling | Seeds do half damage until its crystal breaks |
| Burrower | Tunnels under sprouts and surfaces in column 4 |
| Mirror Gloomling | Throws every third seed back until its mirror breaks |
| Leech Gloomling | Every bite heals it, up to 1.7 times its own health |
| Crystal Monarch | Marks planted tiles, then drops shards on them; its crown grows back at every new phase |
| Light well (`rules.wells`) | The sprout on it works 35% faster |
| Shardfall (`rules.shardfall`) | Marked tiles are hit after a warning, sprouts and Gloomlings alike |

## World 4 rules: Ember Hollow (stages 19-24)

Stage 18 now grows the Kettle Poppy; a save that had already cleared it gets the sprout on the next load (`sanitize` repairs unlocks).

| Thing | Rule |
| :--- | :--- |
| Kettle Poppy | Lobs a coal onto its target, over shields and mirrors; the splash reaches the lanes beside it |
| Basalt Bud | A wall. Fire cannot hurt it or the 8 tiles around it, and an eruption next to it heals it. A Leech gets nothing out of it |
| Gust Dandelion | Blows the Gloomlings of its lane back; each one then braces for 8 s, so gusts do not add up. Clears ash. Bosses stand firm |
| Phoenix Bloom | Bursts when it falls and grows back after 12 s, 8 s later each time. Digging it up or planting on the spot ends that |
| Cinder Gloomling | Scorches the sprouts around it when popped, unless it is chilled |
| Magma-Shell | Its shell mends when nothing has hit it for a moment. Chill stops that; a broken shell stays broken |
| Kindler | Its torch hurries the Gloomlings around it until it is chilled |
| Bellows | Breathes fire at the first sprout within reach, after a warning |
| Kiln King | Marks the fullest column, then burns it (two columns from phase two); every new phase sets off the vents |
| Vents (`rules.vents`) | Take turns: a warning ring closes, then the tile burns, sprouts and Gloomlings alike |
| Ash (`rules.ash`) | Settles on working sprouts and halves their speed until it is tapped, blown away or falls off |

All of it lives in `js/challenges.js` (`game.hz.vents`, `embers`, `d.ash`) with its own seeded streams, and `isGuarded` is the one place that
decides whether a Basalt Bud keeps fire off a tile. Special stages in the same world: Caldera Picnic, Hot Potato Belt and Crown Forge.

## World 5 rules: Gloom Citadel (stages 25-30)

Light against gloom. Clearing stage 24 now grows the Sun Lance (older saves get it on the next load), stage 26 the Rust Nettle.

| Thing | Rule |
| :--- | :--- |
| Eclipse (`rules.eclipse`) | Now and then the sky goes dark. Gloomlings outside the light take `resist` less damage and walk faster (bosses only the first) |
| Light | The tiles within `lightRadius` of a Lumen Bulb or Sun Lance that is awake. No gloom, no hex and no fading there (`Challenges.inLight`) |
| Shadow gates (`rules.gates`) | Stand on blocked tiles, warn, then let one Gloomling out, taking turns. A blast next to one jams it for 20 s. They shut with the last swarm |
| Sun Lance | Hits everybody ahead in its lane at once, around shields; gloom and fading do not weaken it |
| Rust Nettle | Armor, shields and crowns take three times the damage, and plate does not soften it |
| Gloom Knight | While its plate holds, every hit does 9 less (a quarter of it at least) |
| Hexer | Puts a working sprout to sleep for 5 s. Not one in the light, and not while the Hexer is chilled |
| Phantom | Takes a fifth of the damage while faded; in the light it cannot fade |
| Gravecaller | Gloomlings popped near it get up again as plain ones, once each. Chill stops it |
| Gloom Emperor | Uses crystal, fire, hex and frost in turn, by the same code as the kings they come from; every new phase grows a smaller crown and opens all gates |

Easing: in stages 25-27 the foes that are not bosses have 0.8x health and armor, in stages 28-30 they have 0.45x. Stage 30 also has one shadow gate
instead of two, longer waits between waves and an Emperor with half health and armor.

All of it lives in `js/challenges.js` (`game.hz.dark`, `gates`, `d.hexT`). Special stages in the same world are the four Nightmares: Endless Night, Five
Gates, Cataclysm and War of the Kings. `firstCoins` and `replayCoins` on a special stage replace the usual reward.

Difficulty was set with a simple automatic player over six seeds a stage: without upgrades it wins none of the six stages, with every sprout at
tier 2 some, with tier 3 most.

## World 6 rules: Starlight Orbit (stages 31-36), and the Star Tools

Everything here lives in `js/orbit.js` (`BB.Orbit`, live state `game.sp`, drawn by `js/render-orbit.js`). It has its own seeded random stream, so it
never moves lanes, waves or dew: seeded matches of stages 1-30 run step for step as before.

**Star Tools** (`CFG.TOOLS`, `CFG.STARS`) are aimed by the player. A tool belongs to whoever has cleared the campaign stage in `after`; there is no save field
for it. A match starts with one charge for all tools together; four caught stars make another, three at most. With a full satchel, or without tools, a star is
worth 25 dew. The Daily Challenge is the same for everybody, so there only lent tools (`rules.tools`) work.

| Tool | Key | From | Does |
| :--- | :--- | :--- | :--- |
| Comet Call | Z | Stage 30 | 700 damage in a 3x3 area after a moment; jams gates, shuts wormholes |
| Watering Can | V | Stage 31 | Heals a 3x3 area and frees it from ash, ice, hexes and saucers |
| Pocket Watch | B | Stage 33 | Stops everybody for 5 s, bosses for 2 |

| Thing | Rule |
| :--- | :--- |
| Falling stars (`rules.stars`) | A marked tile, then a star: it hurts Gloomlings there and lies around for 10 s |
| Wormholes (`rules.wormholes`) | Pairs of tiles in two lanes. Gloomlings (not bosses) and seeds come out of the other end, and shooters aim through them. With `every` the ends change partners. A blast next to one shuts the pair for 12 s |
| Satellite Daisy | Hits whoever is closest to the house, in any lane; shields, gloom and black holes do not stop it |
| Nova Bud | Charges for 14 s, then bursts in a 3x3 area when a Gloomling is next to it |
| Astro Gloomling | Its bubble counts hits, not damage: twelve, where rust counts twice and a blast three times |
| Blinker | Jumps to the neighbouring lane with fewer shooters; chill stops it |
| Saucer | Pulls a sprout up for 4 s and is off with it, unless it is chilled, loses its dome or is popped |
| Magpie | Runs off with stars, also from the next lane. Popping it brings them back |
| Star Devourer | Black holes swallow seeds in a lane (beams, coals, thorns and blasts get through), falling stars crush sprouts, and he changes lanes |

The special type `space` ("Deep Space") has five stages of its own: Starfall, Wormhole Maze, Saucer Invasion, Supply Shuttle and Event Horizon. They lend all
three tools, so they can be played long before Stage 30.

## Interface

- The Campaign page opens on the world you are in: six world cards, the picked world's stages below.
- Expedition cards say how you win and how you lose; the match opens with the same two lines, then the wave panel shows the goal.
- A boss arrives on a ribbon with its portrait, name and Codex title; bosses of one wave share it. The match goes on behind it.
- The victory screen shows what each sprout learned, new looks, relics and first boss wins. Lost runs show what the sprouts still learned.

## Expeditions

`js/expeditions.js` (`BB.Expeditions`) owns the goal of a stage. A stage opts in with `rules.objective = {kind, ...}`; the live state is `game.ex`,
which is `null` everywhere else. `BB.Expeditions.result(game)` decides the win and the goal's own loss, and a lane breached twice still loses.
After wave 5 the waves from `repeat.from` come again, `repeat.hp` tougher each time.

| Stage | Opens with | Won by | Lost by | Lends / grows |
| :--- | :--- | :--- | :--- | :--- |
| Harvest Defense | Stage 7 | Picking 55 crops; golden ones count double but must be left standing longer | Sunset (4:00) | Solar Vine / Harvest Vine |
| Crystal Garden | Stage 8 | Lighting three crystals with seeds and keeping them lit for 25 s through a last swarm | Nightfall (5:30) | Prism Lily / Aurora Lily |
| Guardian Bloom | Stage 9 | Growing one giant flower with pops; its scent lures Gloomlings over | The flower being eaten | Healing Moss / Heart Moss |
| Rift Dimension | Stage 10 | Closing six rifts, then the Great Rift and its boss | Five rifts open for 12 s | Mirror Fern / Rift Fern |
| Time Garden | Stage 11 | Surviving three loops; plantings return as echoes at 45% strength | Only breaches; guards return with every loop | Crystal Thorn / Clock Thorn |

Adding one: a new kind in `K` (js/expeditions.js), a stage and a type in `js/progression.js`, a theme and a row painter in
`js/render-expedition.js`, a song in `js/audio.js`, a colour in `GOAL_LOOK` (js/hud.js) and `MAP_LOOK` (js/hud-menu.js). The validator checks the data.

## Garden Mastery, Garden Museum, Boss Codex

All three read the match report (`game.buildReport`) and live in the save. None of them reaches the simulation: a test plays the same seeded match
at mastery 0 and 5 and compares every step.

- **Mastery** (`PROG.MASTERY`): a sprout learns 2 for each planting (10 plantings count per match) and 12 for a win; Endless gives 1 per wave.
  Matches under 45 s teach nothing. Five levels at 60, 180, 400, 750 and 1200: glimmer, dawn colours, petals, midnight colours, gilded.
  A level pays its coins once (320 for a whole sprout). `js/looks.js` paints the looks from the sprites that already exist.
- **Museum** (`PROG.MUSEUM`): an exhibit for every Gloomling with three portrait tiers by number popped, and one relic for each Expedition.
- **Codex** (`PROG.BOSS_CODEX`): story, abilities, advice, times beaten and fastest fight for all eight bosses.

| Save field | Shape | On merge with the cloud |
| :--- | :--- | :--- |
| `mastery` | sprout id -> experience, capped at the last level | the higher one |
| `looks` | sprout id -> `{skin, fx}`; `''` = taken off on purpose | this device wins, the other fills gaps |
| `museum.popped` | Gloomling id -> count | the higher one |
| `museum.bosses` | boss id -> `{met, beaten, best}` | higher counts, shorter time |

The save version stays 1: a save without these fields gets empty ones, and an old `monarchKills` counter fills in the Monarch's codex page.
