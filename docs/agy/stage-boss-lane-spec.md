# 🗺 Stage Progression, Final Boss & Lane Selector

> **Gatekeeper:** AGY · **Lead Logic:** Claude (`window.BB`) · **Status:** `⏳ PENDING GATE A`

---

## 1️⃣ Stage & Wave Scaling (`3–5` Waves)

```mermaid
flowchart LR
    S1["🌱 Stage 1 (3 Waves)\nW1-2 Ramp → W3 Mini-Boss"] --> S2["🌿 Stage 2 (4 Waves)\nW1-3 Ramp → W4 Vanguard"]
    S2 --> S3["🌙 Stage 3+ (5 Waves)\nW1-4 Siege → W5 👑 FINAL BOSS"]
```

### 👑 Wave 5 Final Boss Phases

```mermaid
stateDiagram-v2
    [*] --> Telegraph: 3.5s Banner + Horn
    Telegraph --> Phase1: 100% -> 66% HP (Advance + Flankers)
    Phase1 --> Phase2: 66% -> 33% HP (0.8s Stagger + Slam / Escort)
    Phase2 --> Phase3: <33% HP (Enrage + Final Burst)
    Phase3 --> Dead: HP <= 0 (Lock Summons)
    Dead --> [*]
```

- 🪲 **Sweeper vs. Boss:** Capped **`35%` max HP** chunk + knockback (no instant-delete cheese).
- 🏁 **Stage Clear (`ALL 4` required):** `finalWave` active ∧ `pendingSpawns == 0` ∧ `boss == dead` ∧ `activeEnemies == 0` (Defeat breach checked **before** Victory).

---

## 2️⃣ Lane Archetypes (Dynamic Grid Descriptor)

| Icon | ID | Grid | Economy | Sweepers | Key Trait |
| :---: | :--- | :---: | :---: | :---: | :--- |
| 🟩 | `classic5` | `5 × 9` | `1.0×` | `5` | Classic balanced meadow |
| 🟨 | `chokepoint3` | `3 × 9` | `+25` / `0.9×` | `3` | High-density narrow center |
| 🪨 | `splitBarrier` | `5 × 9` | `1.05×` | `5` | `2–3` unplantable stone tiles |
| 🟥 | `siege6` | `6 × 9` | `+25` / `1.2×` | `6` | Wide multi-lane boss siege |

> 📐 **Rule:** All hitboxes, spawns & clicks derive from the active descriptor (zero hardcoded `5`-row math).

---

## 3️⃣ Menu, Save & Return-to-Menu Flow

```mermaid
flowchart TD
    MENU["🏠 Main / Stage Menu\n▶ Continue Stage N+1\n🔀 Lane Type Selector\n🔁 Replay Badges"] --> PLAY["🎮 PLAYING"]
    PLAY <--> PAUSE["⏸ PAUSED"]
    PLAY --> WIN["🏆 VICTORY\nSave bb_save_v2 + Summary"]
    PLAY --> LOSS["💀 DEFEAT"]
    WIN -->|"Return to Menu (teardownRun)"| MENU
    LOSS -->|"Retry / Menu (teardownRun)"| MENU
```

- 💾 **Save (`bb_save_v2`):** `schemaVersion` · `highestClearedStage` · `defaultStage` · `selectedLaneType` · `stageProgress{}` · `settings{}` (`try/catch` safe).
- 🧹 **`teardownRun()`:** Clears entities, `pendingSpawns`, `boss`, `selected`, `hover`, banners, Boss bar, shake & audio loops.

---

## 4️⃣ QA Edge Cases & AGY Gates

| Check | Scenario → Expected |
| :---: | :--- |
| **Q1** | 👑 Boss dies + minions alive → Wait for last minion before `VICTORY` |
| **Q2** | 🪲 Sweeper hits Boss → `35%` chunk + knockback (no soft-lock) |
| **Q3** | ⚔ Breach + last kill same tick → `DEFEAT` wins deterministically |
| **Q4** | 🔁 Defeat → Retry/Menu → `0` ghost shots, `0` stale banners |
| **Q5** | 🔀 Stage 1 (`classic5`) → Menu → Stage 2 (`chokepoint3` / `splitBarrier`) |
| **Q6** | 🔄 `F5` Reload → Stage 2 unlock & badges persist; corrupt save recovers |
| **Q7** | 🖥 Window resize → Accurate clicks & zero overlapping modals |

```mermaid
flowchart LR
    GA["🔒 Gate A\nClaude State Plan"] --> GB["🔒 Gate B\nSave + Menu UX"]
    GB --> GC["🔒 Gate C\nBoss + Lane Tuning"]
    GC --> GD["✅ Gate D\nLive S1→Menu→S2 Run"]
```
