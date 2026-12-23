# Bloom Brigade — Water Pool, Floating-Mount & Special Stages Expansion Brief

## 1. Research & Feature Discovery Shortlist

| # | Feature | Scope | Risk | Save Compatibility |
|---|---------|-------|------|--------------------|
| 1 | **Mid-Lawn Water Pool & Shore Transitions** | Stage rule `rules.water` (normalized `[row, col]` list) + optional `rules.current` speed multiplier for wading foes, rendered with grassy banks and animated water ripples. | Low — reuses the exact tile-rule pipeline of `rules.blocked`. | 100% compatible (pure stage rule). |
| 2 | **Floating Mount (`lilyRaft`) + Amphibious Plant (`reedLancer`)** | Dedicated `mounts[row][col]` layer parallel to `grid[row][col]`. `lilyRaft` floats on bare water and carries ground plants; `reedLancer` plants directly on land or water with a `+20%` fire-rate & damage water synergy. | Medium — requires layered shovel, bite, slam, and render ordering. | 100% compatible (new defender IDs added to `CFG.DEFENDERS` & `PROG.UPGRADES`; old saves default to tier 0). |
| 3 | **3 New Water Special Stages** | *Split Current* (`s-pool`), *Flooded Gauntlet* (`s-flood`), and *Low-Dew Monsoon* (`s-monsoon`), expanding Special Stages from 4 to 7. | Low — follows existing 5-wave + strongest-boss-last invariant. | 100% compatible (`specialClears` and `stars` are dynamic maps; `m-specials` goal updated to `7`). |
| 4 | **Shareable Challenge Seeds (Net-New UX)** | Optional deterministic seed input in the Stages modifier bar passed via `BB.Meta.startOptions(id, { mutators, seed })` so players can replay or share exact wave/weather/dew seeds. | Low — hooks directly into existing `rules.seed` RNG. | 100% compatible (no required schema change). |

## 2. Water Pool & Floating-Mount Rules (Canonical Contract)
- **Bare water tile:**
  - `lilyRaft` (`waterOnly: true`, 25 dew, 5s cooldown, 300 HP): places into `game.mounts[row][col]` and emits `'splash'`. Refuses land (`reason: 'land'`).
  - `reedLancer` (`amphibious: true`, 125 dew, 7.5s cooldown, 350 HP): places directly into `game.grid[row][col]` on land OR bare water. On water, gains **Water Synergy** (`+20%` fire rate, `+20%` damage).
  - Ground plants (`dewbloom`, `pipPod`, `stonecap`, `emberGourd`, `frostThistle`, `twinPod`, `lumenBulb`): refused on bare water (`reason: 'water'`); mount cleanly into `game.grid[row][col]` on top of an empty `lilyRaft`.
  - `brambleMat`: ground-only floor trap; refused on water even with a raft (`reason: 'nomount'`).
- **Digging (`[S]`):**
  - Mounted tile (plant + raft): removes **only the top mounted plant** (50% dew refund), leaving the empty `lilyRaft` floating for reuse.
  - Empty `lilyRaft`: removes the raft and refunds 50% dew (`10` dew).
- **Damage & Targeting Layering:**
  - `game.defenderAt(row, col)` returns `grid[row][col] || mounts[row][col]`.
  - Enemies and boss slams hit the **top mounted plant first**. If the mounted plant dies, the `lilyRaft` underneath survives intact (can be replanted on, or chewed next if left empty).
  - Super Bloom on a mounted tile targets the top plant; on an empty `lilyRaft` it refuses (`reason: 'nosuper'`).
- **Water permission:** only enemy types with `waterWalk: true` may enter water (`game.canWalkWater(type)`, `game.canEnterLane(type, row, x)`). Every spawn is checked: land types go to a dry lane, or become their `waterForm` when no lane is dry.
- **Fly vs. walk:** a Puffball (`flyWhileArmored`) crosses water in the air (`game.canCrossWater(type)`). Popped over the pool, or on the near bank, it sinks with a `'splash'`.
- **Wading & Current:**
  - Non-boss enemies walking over water tiles set `e.inWater = true`, display water ripples/bobbing, and respect optional `rules.current` speed scaling (skipped while Hoppers are airborne in `LEAPING`).
