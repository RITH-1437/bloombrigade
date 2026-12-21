---
name: bloom-brigade-animation
description: Bloom Brigade 2D Animation, Action & VFX Rules — variable frame timing, volume-preserving squash & stretch, asymmetric anticipation, standard action state machine (REVEAL, IDLE, ANTICIPATE, ATTACK, HIT, DIE), and entity-specific animation recipes.
---

# SKILL.md — Bloom Brigade 2D Animation, Action & VFX Rules

## 1. Core Principles (Apply to Every Entity)
1. **Variable Frame Timing (Not Flat Loops):** Impact frames linger longer than wind-up frames (e.g., `60ms → 40ms → 120ms → 80ms`) so attacks feel punchy rather than floaty.
2. **Volume-Preserving Squash & Stretch:** Keep `scaleX * scaleY ≈ 1.0`. Stretch vertically on pop-ups/launches; flatten horizontally on landing, planting, and heavy impacts.
3. **Asymmetric Anticipation:**
   - **Player plants / UI:** Ultra-fast wind-up (`0–80ms`) so placement and shooting feel instant and responsive.
   - **Gloomlings & Boss:** Longer, exaggerated telegraph (`250–600ms`) before bites, leaps, or Wave 5 boss slams so the player can react.
4. **Clear Staging & Silhouettes:** Action poses must break outside the resting silhouette (e.g., Pip Pod barrel recoil, Dewbloom halo flare, Gloomling jaw lunge).
5. **Follow-Through & Secondary Motion:** Subtle idle breathing/bobbing and trailing leaves/petals/ooze drops settle 1–2 frames after the main body stops.

---

## 2. Standard Action State Machine (HTML5 Canvas Prototype)
Every plant, Gloomling, and Boss must expose these states with deterministic durations:

| State | Purpose | Key Visual Recipe |
| --- | --- | --- |
| `REVEAL` (Spawn / Plant / Dewbloom Return) | Entrance readability | Scale `0.2 → 1.15 → 1.0` (`ease-out` overshoot) + soil/dew puff ring + brief `0 → 1` alpha fade (`180–280ms`). For **Dewbloom 3–4s phase-out**, reverse into shimmer/fade-out, then play `REVEAL` on return. |
| `IDLE` | Alive baseline | Gentle sine bob (`scaleY` ±4%, `scaleX` ∓4%) + subtle leaf/eye blink every `2.5–4.5s`. |
| `ANTICIPATE` | Wind-up / Telegraph | Pull back slightly (`scaleX: 1.12, scaleY: 0.88`, tilt `-6°`) + charge glow for attackers; jaw-open/eye-flash for Gloomlings. |
| `ATTACK` | Active strike / Shoot | Snappy forward lunge/recoil (`40–60ms` smear), projectile muzzle flash, **brief linger (`90–120ms`)** on impact frame. |
| `HIT` | Damage feedback | `60–90ms` white/bright hit-flash overlay, micro horizontal knockback jitter (`±3px`), optional `30–45ms` hitstop on heavy crits/boss slams. |
| `DIE` | Defeat / Dig (`[S]`) | `80ms` frozen squash peak → fade/pop into 6–10 color-matched particles (petals, stone chips, or purple ooze droplets) + expanding ring decal; clean entity removal on complete. |

---

## 3. Entity-Specific Action Guides

### Plants (Bloom Brigade)
- **Dewbloom:**
  - *Generate:* Warm cyan/gold pulse → bounce scale (`1.0 → 1.18 → 0.94 → 1.0`) as Dew droplet arcs out on a curved trajectory.
  - *Phase-Out (3–4s):* Soft shimmer blink (`400ms` warning) → dissolve upward into sparkles (`200ms`) → hidden timer (`3.0–4.0s`) → `REVEAL` pop back in.
- **Pip Pod / Twin Pod:**
  - *Attack:* Compress barrel back (`ANTICIPATE`, `50ms`), snap forward (`ATTACK`, `40ms`) + green-white muzzle ring + recoil settle (`100ms`). Twin Pod offsets the second shot by `110ms` with a slightly smaller recoil.
- **Stonecap:**
  - *Hit:* Heavy wobble + tiny stone-chip particles on chew impact; switch cracks at `66%` and `33%` HP thresholds.
- **Ember Gourd:**
  - *Arm → Detonate:* Rising ember shake (`1.0 → 1.25` pulse, speeding up) → `60ms` white flash frame → radial scorch wave + subtle screen shake (`6px`, decaying over `220ms`).
- **Frost Thistle:**
  - *Attack:* Crisp ice-crystal flare; hit targets gain a cool blue tint + tiny falling frost specks while slowed.

### Gloomlings & Wave 5 Boss
- **Basic / Flag / Armored Gloomlings:**
  - *Walk:* Subtle vertical hop-arc with slight forward lean; Flag Gloomling's banner lags 1–2 frames behind its body.
  - *Armor Break:* Pop cone/bucket upward on a parabolic arc with spin and fade.
  - *Die:* Brief dramatic stagger (`120ms`) → squish/burst into purple ooze blobs + shadow fade.
- **Wave 5 Final Boss:**
  - *Reveal:* Ground rumble + shadow scaling in + roar/flash telegraph before entering active combat.
  - *Attack:* Long `450–600ms` telegraph glow so players can place a Stonecap or Ember Gourd to counter; heavy hitstop (`50ms`) + dust ring on slam.
  - *Die:* Multi-burst pop sequence (3–4 staggered flashes over `700–900ms`) before triggering the **Stage Clear** banner and Return-to-Menu flow.

---

## 4. Verification & AGY Gate
- All animations must be driven by **delta time (`dt` clamped `<= 0.05s`)**, never raw frame counts, so 60Hz/120Hz/144Hz monitors match speed.
- Zero lingering particle arrays or ghost `DIE` hitboxes: once an entity enters `DIE`, immediately disable its collision and economy ticks.
- **Approval Check:** Submit a short capture or test run confirming `REVEAL`, `ATTACK`, `HIT`, and `DIE` read cleanly on **Dewbloom**, **Pip Pod**, **Ember Gourd**, **Gloomling**, and the **Wave 5 Boss**. End with `DECISION: PENDING_AGY_APPROVAL`.
