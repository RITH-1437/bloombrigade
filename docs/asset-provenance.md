# Bloom Brigade: asset provenance

Every sprite the game uses (the keys in `BB.Assets.KEYS`) is an original vector drawing, hand-written as SVG markup for
Bloom Brigade. Nothing was downloaded, traced, or derived from any existing game's art. In particular, the legacy
`img/*.png` files from the old prototype are **not** used by Bloom Brigade and must not be reused or traced.

The lawn, patio, garden shed, fence, hedge, scorch decals and all particle effects are drawn procedurally in code by
`js/render.js` (no image files).

Style: bold dark outline (about 3.5px at native size), flat fills with one shade and one highlight. Defenders and enemies
are about 100x110 with bottom-center as the feet. Enemies face left, and defenders and the beetle face right.

| File | Description | License | Source | Dimensions (px) |
|---|---|---|---|---|
| `assets/def-dewbloom.svg` | Dewbloom: bluebell-cup flower with a dewdrop in its cup, leafy base | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-pipPod.svg` | Pip Pod: chubby green bean-pod creature with a forward spout and two leaves | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap.svg` | Stonecap: squat boulder-mushroom with stony cap, determined face (intact) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap-1.svg` | Stonecap damage stage 1: cracked cap and stem | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap-2.svg` | Stonecap damage stage 2: chipped cap, heavy cracks, bandage, worried face | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-emberGourd.svg` | Ember Gourd: round orange-red gourd with a sparking fuse stem | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-frostThistle.svg` | Frost Thistle: pale-blue spiky thistle with frosted spout and ice crystals | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-twinPod.svg` | Twin Pod: darker pod creature with two stacked spouts | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-gloomling.svg` | Gloomling: upright purple slime blob with green ooze coat, glowing eyes, stubby arms; faces left | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-hopper.svg` | Hopper: lean tall slime on a springy coil leg with a leaf headband; faces left | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x120 |
| `assets/en-banner.svg` | Banner Gloomling: Gloomling carrying a tattered spore pennant on a twig | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 120x130 |
| `assets/armor-cap.svg` | Acorn-cap helmet armor | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 64x44 |
| `assets/armor-pot.svg` | Dented metal pot helmet with handle (metallic sheen) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x52 |
| `assets/proj-seed.svg` | Green seed projectile | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 24x22 |
| `assets/proj-frost.svg` | Icy shard projectile | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 32x22 |
| `assets/pickup-dew.svg` | Glossy blue dew droplet pickup with sparkle | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 52x60 |
| `assets/sweeper.svg` | Sweeper Beetle: shiny teal beetle with brush snout, faces right | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x66 |
| `assets/icon-shovel.svg` | Garden trowel icon (shovel tool) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/favicon.svg` | Dewdrop and leaf favicon | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 64x64 |
| `assets/en-monarch.svg` | Mire Monarch (boss): large regal bog-slime with dripping moss crown, angry glowing eyes, fanged grin, moss mantle with amber clasp, trailing moss cape and a cattail reed scepter; faces left. The Elite Monarch reuses it with a renderer tint | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-crown.svg` | Boss armor: gnarled wooden crown with amber gems and moss tufts | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/coin.svg` | Gold coin with an embossed leaf emblem and a sparkle (meta currency) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/tile-blocked.svg` | Blocked lawn tile: mossy boulder in a bramble arch on a soil patch (fills one 100x114 tile) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x114 |
| `assets/lane-closed.svg` | Closed-lane tile: opaque overgrown bramble strip that tiles seamlessly left to right | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x114 |
| `assets/plot-empty.svg` | Coin Garden plot, empty: wooden raised bed with tilled soil, dug hole and blank marker | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 120x100 |
| `assets/plot-sprout.svg` | Coin Garden plot, growing: raised bed with a two-leaf seedling and a dew drop | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 120x100 |
| `assets/plot-ready.svg` | Coin Garden plot, ready: raised bed with a bloomed Dewbloom, glow and a coin sparkle | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 120x100 |
| `assets/icon-lock.svg` | Brass padlock icon (locked content) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/icon-task.svg` | Wooden clipboard checklist icon with a check mark (tasks) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/icon-upgrade.svg` | Leafy green up-arrow icon with a sparkle (upgrades) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/icon-endless.svg` | Infinity loop made of a curling vine with leaves (Endless) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/icon-boss.svg` | Crowned bog-slime head with glowing angry eyes (boss badge) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 48x48 |
| `assets/en-toxling.svg` | Toxic Gloomling: dripping swamp slime | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-swampQueen.svg` | Swamp Queen boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-bloom.svg` | Swamp Queen flower crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/en-frostling.svg` | Frost Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/armor-ice.svg` | Ice block helmet | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x52 |
| `assets/en-rimeKing.svg` | Rime King boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-icecrown.svg` | Rime King ice crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/en-shade.svg` | Shade Gloomling: hooded night figure | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-kiter.svg` | Kite Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/armor-kite.svg` | Patched diamond kite | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x84 |
| `assets/def-hearthLamp.svg` | Hearth Lantern sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-pipPod-venom.svg` | Venom Pod (Pip Pod form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-frostThistle-rime.svg` | Rime Thistle (Frost Thistle form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-dewbloom-moon.svg` | Moonbloom (Dewbloom form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-twinPod-gale.svg` | Gale Pod (Twin Pod form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-emberGourd-harvest.svg` | Harvest Gourd (Ember Gourd form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap-crown.svg` | Crowned Stonecap (Stonecap form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap-crown-1.svg` | Crowned Stonecap, cracked | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-stonecap-crown-2.svg` | Crowned Stonecap, badly cracked | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-lumenBulb-beacon.svg` | Beacon Bulb (Lumen Bulb form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-brambleMat-iron.svg` | Iron Bramble (Bramble Mat form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x44 |
| `assets/def-prismLily.svg` | Prism Lily sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-healingMoss.svg` | Healing Moss sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-solarVine.svg` | Solar Vine sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-mirrorFern.svg` | Mirror Fern sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-crystalThorn.svg` | Crystal Thorn sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-prismLily-aurora.svg` | Aurora Lily (Prism Lily form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-healingMoss-heart.svg` | Heart Moss (Healing Moss form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-mirrorFern-rift.svg` | Rift Fern (Mirror Fern form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-solarVine-harvest.svg` | Harvest Vine (Solar Vine form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-crystalThorn-clock.svg` | Clock Thorn (Crystal Thorn form) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-crystalling.svg` | Crystal Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-burrower.svg` | Burrower | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-mirrorling.svg` | Mirror Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-leechling.svg` | Leech Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-crystalMonarch.svg` | Crystal Monarch boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-crystal.svg` | Crystal helmet | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x52 |
| `assets/armor-mirror.svg` | Mirror shield | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 52x76 |
| `assets/armor-crystalcrown.svg` | Crystal crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/proj-prism.svg` | Prism Lily light bolt | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 34x24 |
| `assets/proj-shard.svg` | Mirror shard | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 32x22 |
| `assets/xp-crystal.svg` | Heart crystal (Crystal Garden) | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x130 |
| `assets/xp-guardian.svg` | Guardian Bloom, bud | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/xp-guardian-open.svg` | Guardian Bloom, open | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/xp-crop.svg` | Golden gourd, green | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 90x90 |
| `assets/xp-crop-ripe.svg` | Golden gourd, ripe | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 90x90 |
| `assets/relic-crystal.svg` | Museum relic: heart crystal | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x80 |
| `assets/relic-guardian.svg` | Museum relic: pressed petal | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x80 |
| `assets/relic-rift.svg` | Museum relic: sealed rift | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x80 |
| `assets/relic-harvest.svg` | Museum relic: golden gourd | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x80 |
| `assets/relic-time.svg` | Museum relic: hourglass | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x80 |
| `assets/def-kettlePoppy.svg` | Kettle Poppy sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-basaltBud.svg` | Basalt Bud sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-gustDandelion.svg` | Gust Dandelion sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-phoenixBloom.svg` | Phoenix Bloom sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-cinderling.svg` | Cinder Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-magmaling.svg` | Magma-Shell Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-kindler.svg` | Kindler Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-bellows.svg` | Bellows Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-kilnKing.svg` | Kiln King boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-magma.svg` | Magma shell | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x52 |
| `assets/armor-kilncrown.svg` | Kiln crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/proj-coal.svg` | Kettle Poppy coal | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 30x30 |
| `assets/proj-flame.svg` | Phoenix Bloom flame | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 34x24 |
| `assets/def-sunLance.svg` | Sun Lance sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-rustNettle.svg` | Rust Nettle sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-knight.svg` | Gloom Knight | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-hexer.svg` | Hexer | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-phantom.svg` | Phantom Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-gravecaller.svg` | Gravecaller | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-gloomEmperor.svg` | Gloom Emperor boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-plate.svg` | Knight helmet | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 76x52 |
| `assets/armor-gloomcrown.svg` | Gloom crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/proj-rust.svg` | Rust Nettle flake | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 30x26 |
| `assets/def-satelliteDaisy.svg` | Satellite Daisy sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/def-novaBud.svg` | Nova Bud sprout | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-astro.svg` | Astro Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-blinker.svg` | Blinker | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-saucer.svg` | Saucer Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 110x110 |
| `assets/en-magpie.svg` | Magpie Gloomling | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 100x110 |
| `assets/en-starDevourer.svg` | Star Devourer boss | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 150x170 |
| `assets/armor-bubble.svg` | Bubble helmet | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 92x84 |
| `assets/armor-dome.svg` | Saucer dome | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 84x66 |
| `assets/armor-starcrown.svg` | Star crown | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 80x58 |
| `assets/pickup-star.svg` | Fallen star | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 44x44 |
| `assets/tool-comet.svg` | Comet Call | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 44x44 |
| `assets/tool-can.svg` | Watering Can | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 44x44 |
| `assets/tool-watch.svg` | Pocket Watch | Original — authored for Bloom Brigade, CC0 | hand-authored SVG | 44x44 |

Procedural (no file): lawn checkerboard with mowing stripes, picket fence and sky, flagstone patio and shed, beetle
leaf mats, overgrown hedge with brambles and toadstools, gloom mist, scorch decal, and the burst, splat, dust, frost and
float effects. All are original, authored for Bloom Brigade, CC0, and implemented in `js/render.js`. The same applies to the
progression update's procedural pieces: the closed-lane barricade (planks and bramble), the dusk grade with moon, stars,
fireflies and vignette, the boss enrage aura and flame tongues, the elite ground aura, the phase-change shock ring, and the
'slamWarn', 'slam' and 'summon' effects.

Note: `assets/manifest.json` and `assets/sprites/` were not written by Lane C, and Bloom Brigade's loader does not read them.

## Imported CC0 Audio Assets (`assets/sounds/`)

All imported audio files are stored locally (zero runtime hotlinks) under **CC0 1.0 Universal (Public Domain)**:

| Local File | Role | Source & Author | License |
| :--- | :--- | :--- | :---: |
| `assets/sounds/music/menu.mp3` | Menu Hub BGM | *Happy Adventure Loop* by TinyWorlds (`https://opengameart.org/content/happy-adventure-loop`) | CC0-1.0 |
| `assets/sounds/music/match.ogg` | Normal Stage BGM | *Flowerbed Fields Loop* by Zane Little Music (`https://opengameart.org/content/flowerbed-fields-loop`) | CC0-1.0 |
| `assets/sounds/sfx/*.wav` (`plant`, `collect`, `coin`, `shovel`, `denied`, `select`, `hit`, `win`, `lose`) | Gameplay & UI SFX | *Kenney Interface Sounds* by Kenney.nl via `Calinou/kenney-interface-sounds` | CC0-1.0 |
