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

Procedural (no file): lawn checkerboard with mowing stripes, picket fence and sky, flagstone patio and shed, beetle
leaf mats, overgrown hedge with brambles and toadstools, gloom mist, scorch decal, and the burst, splat, dust, frost and
float effects. All are original, authored for Bloom Brigade, CC0, and implemented in `js/render.js`.

Note: `assets/manifest.json` and `assets/sprites/` were not written by Lane C, and Bloom Brigade's loader does not read them.
