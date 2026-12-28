Bloom Brigade: a garden lane-defense browser game
=================================================

**Play Live:** https://bloom-brigade.vercel.app/

An original **lane-defense** garden game for the browser (desktop, and phones and tablets in landscape). Plant garden sprouts across five lanes, gather dew, defeat the Mire Monarch boss, unlock upgrades, grow coins in the Coin Garden, and survive Endless waves.

All art and names are original, and imported audio uses verified CC0-1.0 tracks (see `docs/asset-provenance.md`). There is no build step.

## Run

Open `index.html` directly, or serve the folder (e.g. VS Code Live Server at `http://127.0.0.1:5500/index.html`).
Served over http(s) the game is installable (web app manifest) and works offline (service worker, `sw.js`).

## Controls

| Input | Action |
|---|---|
| Click a card, or press `1`–`8` | Pick a sprout |
| Click a lawn tile | Plant it |
| Arrow keys, then `Enter` / `Space` | Plant or dig without a mouse (keyboard tile cursor) |
| Click or hover a dew drop, or press `C` | Collect dew (`C` collects every drop) |
| `S` or the Dig button | Shovel (refunds half the cost) |
| Right-click / `Esc` | Cancel selection (or close a dialog) |
| `Esc` / `P` | Pause |
| `X` or the speed button | Toggle 1x / 2x speed |
| `F` or the Fullscreen button | Toggle fullscreen |
| `M` | Mute |

## Game

- **Campaign:** 36 stages in six worlds. *Sunny Garden* (stages 1–6, ending with the Mire Monarch boss), *Misty Marsh*
  (stages 7–12), where fog hides the far side of the lawn until a Lumen Bulb lights it, *Crystal Canopy* (stages 13–18),
  with light wells that speed sprouts up, falling shards and the Crystal Monarch, *Ember Hollow* (stages 19–24), where fire vents burn
  sprouts and Gloomlings alike, ash has to be brushed off with a tap and the Kiln King sets whole columns on fire,
  *Gloom Citadel* (stages 25–30): eclipses make Gloomlings tougher outside the light, shadow gates open in the middle of
  the lawn, and the Gloom Emperor uses the powers of the other kings. Bring second and third tier upgrades.
  *Starlight Orbit* (stages 31–36) is a garden on the moon: stars fall and charge your Star Tools, wormholes join the lanes for Gloomlings and
  seeds alike, and the Star Devourer hangs black holes in your way.
- **Star Tools:** clearing stages 30, 31 and 33 unlocks *Comet Call* (`Z`, a blast on any 3x3 area), the *Watering Can* (`V`, heals and frees the sprouts
  in a 3x3 area) and the *Pocket Watch* (`B`, stops every Gloomling for 5 seconds). They work in every stage but the Daily Challenge and share one
  charge per match; caught stars make more.
- **Stars:** clear a stage for 1 star, keep every house guard for 2, and lose no sprout for 3. New stars pay bonus coins.
- **Special stages:** 33 stages in fourteen types: Night Watch, Water Gardens, Rooftops, Sieges, Conveyor Belt (free sprouts, no dew), Last Stand (one pile of dew, no income), Modern City (moving walkways), Clip-Clop (hobby-horse stampedes), Silly Season (random sizes), Mini-games, Volcano, Gauntlets and Nightmares (four stages for a fully upgraded garden; they pay more) and Deep Space (starfall, a wormhole maze, a saucer invasion, a supply shuttle and the Event Horizon).
- **Challenges:** five worlds with their own rules, foes, look and music: *Toxic Swamp* (spreading sludge, Swamp Queen), *Frozen Garden* (sprouts freeze; Hearth Lanterns warm them; Rime King), *Moonlight Survival* (limited sight, Shades rising from the lawn, a moonbeam that speeds sprouts up; hold until dawn), *Sky Garden* (open sky, bridges between lanes, a floating platform) and *Boss Rush* (five bosses in a row; dew, sprouts and guards carry over). Each has Gentle, Standard and Fierce difficulty.
- **Expeditions:** five stages won by reaching a goal instead of surviving five waves: bring in 55 crops (*Harvest Defense*), light three crystals before nightfall (*Crystal Garden*), raise a giant flower (*Guardian Bloom*), close six rifts (*Rift Dimension*) and survive three time loops beside echoes of your own sprouts (*Time Garden*). Three difficulties each, and every one lends you a Crystal Canopy sprout.
- **Loadout:** you can own more sprouts than the seed bar holds; pick eight for the stages outside the campaign.
- **Evolved forms:** 13 sprout forms with their own art and effect, grown by clearing Challenges and Expeditions or earning stars, and perfected later. Wear them in the Collection tab.
- **Garden Mastery:** sprouts learn in every match they are planted in. Five levels each unlock new colours and effects and pay coins once. Mastery never makes a sprout stronger.
- **Garden Museum and Boss Codex:** an exhibit for every Gloomling that improves as you pop more of them, a relic from each Expedition, and a page for every boss with its story, abilities, advice and your fastest fight.
- **Stage categories:** the Stages tab has a page each for Campaign, Special, Boss Gauntlets, Challenges, Expeditions and Sandbox (Daily Challenge and Endless). `npm run validate` checks the stage tables.
- **Water permission:** only Paddle, Shellback and Skimmer Gloomlings (and bosses) cross water; the rest keep to dry lanes. The Almanac and the wave preview show which is which.
- **Bosses:** stages 6 and 10 and Chokepoint send two; stage 12, Banner Gauntlet and Glass Conservatory send three. One comes halfway, the rest in the last wave, and the last boss is always the strongest.
- **Daily Challenge:** one stage, one twist and one seed per day, the same for everyone.
- **Endless Survival:** see how many waves you can hold, then save a share card of the run.
- **Weather:** rain, sun, headwind, thunderstorms and the Gloom Tide roll in from Stage 2 and change the rules for 15 seconds.
- **Super Bloom:** popping Gloomlings fills a meter; when it is full, press Q (or tap the flower) and pick a sprout to supercharge.
- **Meta:** coins buy sprout upgrades (3 tiers); daily tasks, milestones and 44 achievements pay coins; Gloomlings drop seed packets to plant, water and sell in the Coin Garden, where coins also buy seeds and up to 3 more pots.
  Paid campaign replays are capped per day.
- **Settings:** music and effect volume, screen shake, reduced motion, colorblind-friendly colours, save code export / import, reset.
- **Cloud Save (Sign in with Google):** optional Google Sign-In powered by Supabase Auth + Row-Level Security (`public.player_saves`) to sync coins, stages, stars, upgrades, and Coin Garden across devices, with full offline `localStorage` fallback.
- **Almanac:** stats for every sprout and Gloomling you have met.

## Roster

**Sprouts:** Dewbloom (makes dew), Pip Pod (shooter), Stonecap (blocker, 3 crack stages), Ember Gourd (3x3 burst after a fuse),
Frost Thistle (slows walking and biting), Twin Pod (double shot), Lumen Bulb (lights fog, speeds up neighbouring shooters),
Bramble Mat (ground thorns that Gloomlings walk over). From Crystal Canopy: Prism Lily (forks into the neighbouring lanes),
Healing Moss (heals the tiles around it), Solar Vine (dew that grows with age), Mirror Fern (repeats the shooter behind it) and
Crystal Thorn (hits through armor, digs up Burrowers). From Ember Hollow: Kettle Poppy (lobs coals over shields and mirrors that splash the
neighbouring lanes), Basalt Bud (a wall that keeps fire off its neighbours), Gust Dandelion (blows a lane back, and ash off sprouts) and
Phoenix Bloom (falls in a blast and grows back from its ashes). From Gloom Citadel: Sun Lance (a beam through the whole lane that ignores shields and the dark, and lights the
tiles around it) and Rust Nettle (triple damage to armor, shields and crowns). From Starlight Orbit: Satellite Daisy (starbeams on whoever is closest to the house, in any
lane) and Nova Bud (charges, bursts in a 3x3 area, and charges again). The Frozen Garden lends the Hearth Lantern (warms the tiles around it).

**Gloomlings:** the basic Gloomling, Acorn-Cap (light armor that pops off), Pot-Helm (heavy metal armor), Hopper (leaps over the
first sprout once), Banner Gloomling (leads the big swarms), Shield Gloomling (front shield that stops seeds), Splitter (bursts
into two quick Droplings). Challenges add the Toxic (leaves sludge), Frost and Ice-Block (chilling
bites), Shade (half damage in the dark) and Kite Gloomlings (sail over gaps). Crystal Canopy adds the Crystal
(half damage until its crystal breaks), Burrower (tunnels under sprouts), Mirror (throws seeds back) and Leech Gloomlings (heals by biting).
Ember Hollow adds the Cinder (bursts into flame unless chilled first), Magma-Shell (its shell grows back when left alone), Kindler (its torch
hurries the others) and Bellows Gloomlings (breathes fire from a distance). Gloom Citadel adds the Knight (its plate
softens every hit), Hexer (puts sprouts to sleep), Phantom (fades in and out) and Gravecaller (raises fallen Gloomlings). Starlight Orbit adds the Astro Gloomling (its
bubble takes twelve hits, big or small), Blinker (jumps between lanes unless chilled), Saucer (flies off with a sprout) and Magpie (steals stars). Bosses: the Mire Monarch,
the Elite Monarch, the Swamp Queen, the Rime King, the Crystal Monarch, the Kiln King, the Gloom Emperor and the Star Devourer.

Each lane has one **Sweeper Beetle**, and that beetle is the lane's **house guard**: the first Gloomling to reach the house in a lane spends that lane's guard (the beetle intercepts), a second breach in the same lane ends the run, and a breach in another lane only costs that other lane's guard.

## Code layout

See `docs/ARCHITECTURE.md` (engine) and `docs/META.md` (progression); `docs/EXPANSION.md` covers Crystal Canopy, Ember Hollow, Gloom Citadel, Starlight Orbit, Star Tools, Expeditions and Mastery. In short:
- `js/config.js`: layout and balance; `js/progression.js`: stages, rewards, upgrades, tasks, achievements
- `js/game.js`: fixed-step simulation; `js/entities/`: sprout and Gloomling behaviour
- `js/challenges.js`: live rules of the Challenge stages (DOM-free); `js/render-challenge.js`: their drawing
- `js/expeditions.js`: the goals of the Expeditions (DOM-free); `js/render-expedition.js`: their drawing; `js/looks.js`: Garden Mastery colours and effects
- `js/save.js`, `js/stages.js`, `js/meta.js`, `js/cloud.js`: local save, per-match rules, meta progression, and Google/Supabase cloud sync
- `js/render.js` (+ `render-lawn.js`, `render-actors.js`): world drawing
- `js/hud.js` (canvas HUD) and `js/hud-menu.js` (menu, dialogs and result screens)
- `js/audio.js`: CC0 local music/SFX (`assets/sounds/`) with procedural Web Audio fallback
- `js/main.js`: loop, high-DPI scaling, fullscreen, input, service worker
- `supabase/migrations/20261222_player_saves.sql`: RLS-protected `player_saves` table schema

## Tests & CI

- `node --test tests/` (or `npx turbo run test`): **209** headless simulation, meta, feature, and playtest checks (zero external services).
- `npm install && npx playwright install chromium && npm run test:browser`: browser smoke test at four screen sizes, plus a reload without network through the service worker.

Tests run automatically in both **GitHub Actions** (`.github/workflows/ci.yml`) and **Vercel CI** (`turbo.json`). A full project review with a checklist is in `docs/INSPECTION_REPORT.md`.
