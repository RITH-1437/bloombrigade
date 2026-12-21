# 🔍 Phase 1 — PvZ Repo Audit

> **Gatekeeper:** AGY · **Status:** `⏸ PAUSED (Awaiting Sign-Off)` · **Date:** `2026-12-21`

## 📊 Baseline vs. Target

| Dimension | Baseline | Target | Status |
| :--- | :---: | :---: | :---: |
| 🎮 **Playability** | `2.5 / 10` | `≥ 8.5 / 10` | 🔴 Blocked |
| 🎨 **UI / UX** | `2.0 / 10` | `≥ 8.5 / 10` | 🔴 Blocked |
| 🖼 **Assets / IP** | `2 unverified PNGs` | `100% CC0 / Local` | 🟠 Risk |
| 🧪 **Tests** | `0 tests` | `Unit + Browser` | 🔴 Missing |

---

## 🗺 Legacy Architecture & Failure Points

```mermaid
flowchart LR
    HTML["index.html"] --> INIT["js/init.js (rAF Loop)"]
    INIT --> GRID["Grid 5x8 vs 5x9 ⚠"]
    INIT --> ECON["Sun $1000 + Sky Drop ⚠"]
    INIT --> SPAWN["Zombie Cap < 2 ⚠"]
    GRID --> PLANTS["Plant*.js"]
    PLANTS --> SHOTS["Shot.js (No Despawn / Save Leak) 🔴"]
    SPAWN --> ZOM["Zombie.js (No Left Bound) 🔴"]
    ZOM --> LOCK["Off-Screen Soft-Lock 🔴"]
```

---

## 🚨 Findings Summary

### 🔴 Critical (`6`)
| ID | Area | Issue → Impact | File |
| :---: | :--- | :--- | :--- |
| **C1** | 🏁 End Loop | No Win/Lose + `x < 0` ignored → **Spawner soft-lock** | `js/init.js`, `js/Zombie.js` |
| **C2** | 🟩 Grid | Visual `9` cols vs logic `8` cols → **Ghost plants in Col 8** | `js/init.js`, `js/Plant.js` |
| **C3** | ⏱ Cooldown | `reloadingItems++` never decrements → **Frozen cards** | `js/Plant.js`, `js/init.js` |
| **C4** | 🟢 Projectiles | No off-screen cleanup + missing `restore()` + global `zombie` | `js/PlantPeaseShooter.js` |
| **C5** | ☀️ Sun Fall | `if (y - destY)` overshoot → **Infinite fall / cap lock** | `js/PlantSunFlower.js` |
| **C6** | 🧟 Hitbox | Checks `col - 1` only → **Walks through planted tile** | `js/Zombie.js` |

### 🟠 High (`6`)
- **H1** ⏱ Frame-rate dependent speed + wall-clock pause drift (`js/init.js`, `js/Zombie.js`)
- **H2** 🖱 Raw `clientX/Y` → breaks centered/scaled canvas (`js/init.js`)
- **H3** ⚖ Starts at `$1000` sun + 2-zombie cap → zero tension (`js/init.js`)
- **H4** 🖼 Placeholder boxes + unattributed PNG rips (`img/*.png`, `js/Plant.js`)
- **H5** 🔀 Shovel + Sun click overlap; drag-only; no cancel (`js/init.js`)
- **H6** 🖥 Corner-pinned `600×400`, misaligned `$` HUD, no menus/audio (`index.html`, `js/init.js`)

### 🟡 Medium (`5`) & 🟢 Low (`3`)
- **M1** 🔫 Fires behind zombies & always double-fires (`js/PlantPeaseShooter.js`)
- **M2** 💀 `250ms` death delay allows ghost actions (`js/Plant.js`, `js/Zombie.js`)
- **M3** 🧪 No test/lint harness (repo root)
- **M4** 🌻 `updateSunsOrder()` empty → suns stack (`js/PlantSunFlower.js`)
- **M5** ✏ Typos (`PlantPeaseShooter`, `avalablePlantsStatusCheck`) + raw HP text
- **L1–L3** 🏷 Uncommitted `</html>` fix · dead `delete this;` · missing favicon & hotkeys

---

## 🤖 Proposed Subagent Lanes

```mermaid
flowchart TD
    AGY["👑 AGY Gatekeeper"] --> L1["⚙ Lane 1: Gameplay & Systems"]
    AGY --> L2["🎨 Lane 2: Assets & Provenance"]
    AGY --> L3["🖥 Lane 3: UI/UX & Audio"]
    AGY --> L4["🧪 Lane 4: QA & Browser Verify"]
    AGY --> L5["⚡ Lane 5: Perf & Packaging"]
```

---

## ✅ Sign-Off Gate

- [ ] 🌿 Branch `agy-work` approved
- [ ] 📋 Findings `C1–L3` accepted as Loop 1 backlog
- [ ] 📜 `SKILL.md` + `subagent-rules.md` binding
- [ ] 🛡 Replace unverified PNGs with CC0 local assets
- [ ] 🚀 **`APPROVED`** to launch Phase 3
