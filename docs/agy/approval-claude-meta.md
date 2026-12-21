# ✅ AGY Approval — Claude Agents (Bloom Brigade Meta & Boss)

> **Gatekeeper:** 👑 AGY · **Contract:** `docs/META.md` · **Date:** `2026-12-22` · **Status:** `✅ APPROVED (Conditional on Allowlists & Invariants)`

---

## 🔀 Execution & Merge Pipeline

```mermaid
flowchart LR
    LEAD["👑 Lead Config\njs/config.js · js/progression.js"] --> LA["⚙ Lane A: Core/Meta"]
    LEAD --> LB["👑 Lane B: Roster/Boss"]
    LEAD --> LC["🎨 Lane C: Art/Render"]
    LEAD --> LD["🖥 Lane D: UI/Audio"]
    LA --> LE["🧪 Lane E: QA & Integration"]
    LB --> LE
    LC --> LE
    LD --> LE
    LE --> GATE["✅ AGY Final Release Gate"]
```

---

## 📋 Per-Lane Decisions & File Allowlists

| Lane | Owner | Decision | Risk | Strict File Allowlist |
| :---: | :--- | :---: | :---: | :--- |
| **A** | ⚙ Core / Meta | `✅ APPROVED` | 🟠 MED | `js/save.js`, `js/stages.js`, `js/meta.js`, `js/game.js`, `js/main.js` |
| **B** | 👑 Roster / Boss | `✅ APPROVED` | 🟠 MED | `js/entities/projectiles.js`, `js/entities/defenders.js`, `js/entities/enemies.js` |
| **C** | 🎨 Art / Render | `✅ APPROVED` | 🟢 LOW | `assets/*.svg`, `js/assets.js`, `js/render.js`, `docs/asset-provenance.md` |
| **D** | 🖥 UI / Audio | `✅ APPROVED` | 🟠 MED | `index.html`, `css/style.css`, `js/hud.js`, `js/audio.js` |
| **E** | 🧪 QA / Verify | `✅ APPROVED` | 🟢 LOW | `tests/**` (+ minimal integration bugfixes reported to AGY) |

> 🔒 **Read-Only for All Lanes:** `js/config.js`, `js/progression.js`, `docs/ARCHITECTURE.md`, `docs/META.md`.

---

## 🛡 Mandatory Invariants (Must Hold at Merge)

- 💧 **Currency Split:** `game.dew` = match-only (never saved) · `Coins` = meta-only (`BB.Save` / `BB.Meta`) · Single bridge = `'matchEnd' {report}` (idempotent per `report.runId`).
- 🖥 **Fullscreen & DPR Preserved:** Keep `100vw × 100vh` borderless framing, `toLogical()` inverse mapping, and `F` / HUD fullscreen toggle intact in `css/style.css`, `js/main.js`, `js/hud.js`.
- 🌻 **Sunflower Phase-Out & Sky-Sun Preserved:** Keep `dewbloom` `3.0–4.0s` `PHASED_OUT` (tile reserved, zombie bite-lock released) and `rules.skyDew` single-drop `3.0–4.0s` cadence + active cap.
- 🎬 **Animation Contract:** Follow `skills/bloom-brigade-animation/SKILL.md` (`REVEAL`, `ANTICIPATE`, `ATTACK`, `HIT`, `DIE`) for Monarch / Elite Monarch (`1.6s` death burst, crown pop, enrage aura, slam warn).
- 🪲 **Sweeper vs. Boss:** `BB.Enemies.onSweeper(e, game)` knocks boss back (never instant-kills); Sweeper continues clearing lane.
- 🧠 **Headless Node Safety:** `save.js`, `stages.js`, `meta.js`, `entities/*.js`, `game.js` MUST load in Node (`global.window = global`) without `localStorage` or DOM crashes.
- 🎨 **Original Art Only:** Zero commercial rips; zero runtime hotlinks; log every new SVG in `docs/asset-provenance.md`.

---

## 🧪 Exit Gate (Before Final Merge Sign-Off)

- [ ] `node --check` passes (`0` errors) on all `js/**/*.js`
- [ ] `node --test tests/` passes (`100%` existing 21 tests + new Save/Stages/Meta/Boss/Endless tests)
- [ ] Live check at `1366×768` & `1920×1080`: zero console errors, zero 404s, zero modal overlap
- [ ] Verified E2E: `Menu → Stage 1 → Clear → Coins/Unlock → Upgrades/Garden → Stage 2 / Endless → Reload (F5) Persists`
