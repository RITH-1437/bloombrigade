Bloom Brigade (PvZ / Plants vs. Zombies Style Browser Game)
===========================================================

**Play Live:** https://pvz-v3.vercel.app/

An original **Plants vs. Zombies (PvZ)** inspired lane-defense game for the browser (desktop fullscreen + mobile & tablet vertical mode). Plant garden sprouts across five lanes, gather dew, defeat the Mire Monarch boss, unlock upgrades, grow coins in the Coin Garden, and survive Endless waves.

All art, names and sounds are original (see `docs/asset-provenance.md`). There is no build step.

## Run

Open `index.html` directly, or serve the folder (e.g. VS Code Live Server at `http://127.0.0.1:5500/index.html`).

## Controls

| Input | Action |
|---|---|
| Click a card, or press `1`–`6` | Pick a sprout |
| Click a lawn tile | Plant it |
| Click or hover a dew drop | Collect dew |
| `S` or the Dig button | Shovel (refunds half the cost) |
| Right-click / `Esc` | Cancel selection |
| `Esc` / `P` | Pause |
| `M` | Mute |

## Roster

**Sprouts:** Dewbloom (makes dew), Pip Pod (shooter), Stonecap (blocker, 3 crack stages), Ember Gourd (3x3 burst after a fuse), Frost Thistle (slows walking and biting), Twin Pod (double shot).

**Gloomlings:** the basic Gloomling, Acorn-Cap (light armor that pops off), Pot-Helm (heavy metal armor), Hopper (leaps over the first sprout once), Banner Gloomling (leads the big swarms).

Each lane has one **Sweeper Beetle**, and that beetle is the lane's **house guard**: the first Gloomling to reach the house in a lane spends that lane's guard (the beetle intercepts), a second breach in the same lane ends the run, and a breach in another lane only costs that other lane's guard.

## Code layout

See `docs/ARCHITECTURE.md`. In short:
- `js/config.js`: layout, balance, waves
- `js/game.js`: fixed-step simulation
- `js/entities/`: sprout and Gloomling behaviour
- `js/render.js`: world drawing
- `js/hud.js`: HUD and overlays
- `js/audio.js`: procedural sound effects
- `js/main.js`: loop, high-DPI scaling, input

Tests: `node --test tests/`
