---
name: agy-pvz-playbook
description: PvZ Creator & Subagent Playbook governing gameplay invariants, asset sourcing/licensing, UI/UX standards, and the AGY approval-gated iterative polish loop for this Plants vs. Zombies repository.
---

# AGY PvZ Creator & Subagent Playbook (`SKILL.md`)

This playbook defines the non-negotiable design, engineering, asset, and UI/UX standards for every subagent operating on this **Plants vs. Zombies (PvZ)** repository under **AGY** (Lead Creator & Release Gatekeeper).

---

## 1. Core PvZ Design Invariants

Every gameplay change MUST uphold these invariants:

1. **5×9 Lane Grid Integrity:**
   - The lawn is strictly **5 lanes (`row 0..4`) × 9 columns (`col 0..8`)**.
   - Rendering, planting, shovel removal, projectile targeting, and zombie collision must all derive from a single source of truth for grid dimensions (`COLS = 9`, `ROWS = 5`, `CELL_W`, `CELL_H`, `GRID_OFFSET_X`, `GRID_OFFSET_Y`).
2. **Frame-Rate Independence & Pause-Safe Timing:**
   - All movement, animations, cooldowns, attack cadences, sun drops, and wave timers MUST advance using a clamped simulation `dt` (e.g., `Math.min(rawDt, 0.05)` seconds), NEVER raw per-frame pixel increments and NEVER wall-clock `Date.now()` comparisons that drift while paused.
3. **Sun Economy & Cooldown Pacing:**
   - Starting sun must be balanced (e.g., `50–100` sun, not `1000`).
   - Sky sun drops on a steady cadence and stops cleanly at its destination `destY` (`y >= destY`), with a clear click/hover hitbox (`>= 24px` radius) and automatic despawn warning/timeout (or gentle float-to-HUD collection animation).
   - Seed packet cooldowns must cleanly transition from `reloading` → `ready` and immediately re-evaluate affordability when cooldown finishes or sun changes.
4. **Telegraphing & Combat Fairness:**
   - Peashooters (and offensive plants) only fire when a living zombie is in the same lane **ahead** of the plant (`zombie.x >= plant.x - 10` and on-screen).
   - Zombies detect and eat any living plant in their collision box (both current and adjacent cell edges), never walking through newly placed blockers.
   - Entities at `hp <= 0` die immediately (no 250ms "ghost attack" window); death animations/particles are purely visual and non-blocking.
   - Include **lane lawnmowers** (1 per lane) as classic PvZ last-line defense; a zombie breaching a lane without a lawnmower triggers **Game Over**.
5. **Completable Wave Progression:**
   - Waves must have a clear start, escalating zombie composition (e.g., Basic, Conehead, Buckethead / Fast variants), a telegraphed **Final Wave**, and a clean **Victory** state once all wave zombies are defeated.
   - Zero soft-locks: off-screen projectiles are pruned immediately, dead entities are cleaned up cleanly, and Restart resets 100% of state cleanly.

---

## 2. Asset Sourcing & Licensing Rules

1. **License-Safe Only:**
   - Prefer **CC0 / Public Domain**, **MIT / Apache-2.0**, or **original project-authored SVG/PNG/Canvas artwork**.
   - Do **NOT** keep or import unattributed rips from commercial PopCap/EA *Plants vs. Zombies* assets. Replace existing unverified images (`img/peashooter.png`, `img/shovel.png`) cleanly.
2. **Local-Only Runtime Assets:**
   - Never hotlink external image/audio URLs at runtime. All assets must be downloaded/generated locally under `assets/` (or `img/`), verified for non-zero size and valid format, and preloaded with graceful fallback rendering.
3. **Normalization & Visual Consistency:**
   - Transparent backgrounds (clean alpha, zero jagged green/white fringe halos).
   - Consistent art style, lighting, and normalized aspect ratios/anchor points (feet aligned to lane baseline).
   - Crisp `favicon.svg` / `favicon.ico` included to eliminate 404 console noise.
4. **Mandatory Provenance Log:**
   - Every added or replaced asset MUST be logged in `docs/agy/asset-provenance.md` with: file path, source URL or "Original SVG/PNG", license, author/attribution (if required), dimensions, and AGY approval status.

---

## 3. UI/UX Standards

1. **Responsive Centered Framing:**
   - The game viewport must be cleanly centered on desktop and laptop screens with a cohesive lawn/night-garden backdrop, crisp scaling, and accurate pointer coordinate mapping via `getBoundingClientRect()`.
2. **Clear HUD & Seed-Packet States:**
   - Top HUD bar displays: Sun counter (centered, legible, animates on gain), Seed Packets (plant icon, name/hotkey badge, sun cost, distinct visual states for **Ready**, **Selected**, **Insufficient Sun**, and **Cooldown Sweep**), Shovel button (with active state), Wave Progress Bar (with flag markers), Pause button, and Audio Mute button.
   - High contrast text (WCAG-friendly contrast, dark drop-shadows or badges over grass/wood textures).
3. **Ergonomic Controls (Mouse + Keyboard):**
   - Support **both** drag-and-drop AND click-to-select → click-to-plant.
   - Right-click or `Escape` cancels active plant selection or shovel mode without accidentally pausing if an active tool was cancelled.
   - Clicking a sun prioritizes sun pickup and MUST NOT trigger shovel removal underneath.
   - Keyboard shortcuts: `1–5` (select seed packet), `S` (toggle shovel), `P` / `Space` (pause/resume), `M` (mute/unmute), `R` (restart on end screens).
4. **Zero Overlapping Modals & Clean Lifecycle:**
   - Dedicated, non-overlapping overlays for **Start / Title**, **Paused**, **Level Complete / Victory**, and **Game Over** — each with clear primary CTA buttons.
5. **Tactile Feedback & Procedural Audio:**
   - Subtle hit flashes, pea splat particles, sun pickup float-to-bank animation, zombie defeat feedback, and optional Web Audio API procedural SFX (plant thump, pea pop, zombie hit, chomp, sun chime, wave horn, win/lose jingle) with a working Mute toggle and zero autoplay errors.

---

## 4. Engineering & Code Hygiene

- Keep code modular, readable, and dependency-light (vanilla ES modules or clean structured JS scripts with zero leaked globals).
- Maintain balanced `ctx.save()` / `ctx.restore()` pairs in every draw function.
- Never use `for (var i in array)` on arrays; use standard indexed loops or `for..of`.
- Never use `delete this;`.
- Persist lightweight settings/stats (best wave, levels won, mute state) safely in `localStorage` with `try/catch` guards.

---

## 5. Iterative Polish Loop (`Audit → Approve → Execute → Verify → Review`)

1. **Audit:** Identify concrete defects, UX friction, and balance gaps.
2. **Approve:** Submit an `APPROVAL REQUEST` to AGY (worker ID, objective, file allowlist, risks). Wait for written `DECISION: APPROVED`.
3. **Execute:** Implement strictly within the approved scope and file allowlist.
4. **Verify:** Run syntax/unit tests, static server check, and live browser smoke test (zero console/network errors).
5. **Review:** AGY scores Playability and UI/UX against the Exit Criteria (`≥ 8.5/10` on both, zero Critical/High bugs). Repeat until all gates pass.
