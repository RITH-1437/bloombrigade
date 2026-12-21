# 🌻 Economy Gating — Sunflower-First Loop

> **Gatekeeper:** AGY · **Logic:** Claude · **Status:** `⏳ PENDING AGY APPROVAL`

---

## 🔄 Income & Gating Flow

```mermaid
flowchart LR
    START["🏁 Start: 50 Sun"] --> BUY_SF["🌻 Plant Sunflower (50)"]
    START -.->|"Blocked (<100) 🚫"| ATK["🔫 Attackers (100–200)"]
    BUY_SF -->|"Active: +25 / 12s\n(Paused in 3-4s Phase-Out)"| BANK["☀️ Sun Bank"]
    SKY["☁ Sky Trickle\n+10 / 3-4s (Cap 6)"] --> BANK
    BANK -->|"2+ Cycles"| ATK
    ZERO["⚠ 0 Sun & 0 Sunflowers"] -->|"5 Sky Drops (~17.5s)"| BUY_SF
```

---

## ⚖ Tuning Table

| Source | Value | Timing / Cap | Rule |
| :--- | :---: | :--- | :--- |
| 🏁 **Start Sun** | **`50`** | `t = 0` | Affords `1` Sunflower only |
| 🌻 **Sunflower (`dewbloom`)** | **`+25`** | First `5s`, then `12s` active | ⏸ Pauses during `3–4s` phase-out · `0` while dead |
| ☁ **Sky Sun** | **`+10`** | `1` drop / `3.0–4.0s` · Cap `6` (`4` S3+) | Trickle + anti-softlock recovery (`~170/min` max) |
| 🪓 **Shovel Refund** | **`50%`** | Rounded down to `5` | Prevents economy exploits |

---

## 🪴 Plant Cost Ladder

| Plant (`BB ID`) | Cost | CD (Init) | Gate |
| :--- | :---: | :---: | :--- |
| 🌻 **Sunflower** (`dewbloom`) | **`50`** | `7.5s` (`0s`) | 🟢 Entry generator |
| 🥔 **Wall-Nut** (`stonecap`) | **`50`** | `25s` (`10s`) | 🟡 Delayed stall |
| 🟢 **Peashooter** (`pipPod`) | **`100`** | `7.5s` (`0s`) | 🟠 Requires Sunflower |
| 🍒 **Cherry Bomb** (`emberGourd`) | **`150`** | `45s` (`20s`) | 🟠 Emergency 3×3 AoE |
| ❄ **Snow Pea** (`frostThistle`) | **`175`** | `7.5s` (`0s`) | 🔴 Mid-game slow |
| 🔫 **Repeater** (`twinPod`) | **`200`** | `7.5s` (`0s`) | 🔴 Boss / armor DPS |

---

## 🎨 UX Cues & 🧪 QA Checks

- ✨ **Start Cue:** Pulse glow + `"Plant first"` on Sunflower card until 1st Sunflower placed.
- 🚫 **Unaffordable:** Greyed card + red cost + `"Need +X"` tooltip.
- 💫 **Pickup Pop:** Bold gold **`+25`** (Sunflower) vs. soft **`+10`** (Sky).
- ✅ **QA Gates:** `t=0` blocks attackers · No-Sunflower loses W2–3/Boss · `0` sun recovers to `50` in ~17.5s · Rapid clicks never go `< 0`.
