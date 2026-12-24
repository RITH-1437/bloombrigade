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
