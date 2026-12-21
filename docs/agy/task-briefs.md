# 📋 Phase 3 — Loop 1 Subagent Task Briefs

> **Gate Status:** `⏸ Pending AGY Approval per Lane`

```mermaid
flowchart LR
    L1["⚙ Lane 1\nGameplay"] --> QA["🧪 Lane 4\nQA & Review"]
    L2["🎨 Lane 2\nAssets"] --> QA
    L3["🖥 Lane 3\nUI/UX + Audio"] --> QA
    L5["⚡ Lane 5\nPerf"] --> QA
    QA --> AGY["👑 AGY Gate"]
```

| Lane | Worker ID | Model | Workspace | Target Allowlist | Core Goal |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **1** | `gameplay-systems` | Helium High | `share` | `js/config.js`, `js/game.js`, `js/entities/*` | Delta-time loop, 5×9 grid, waves, sweepers, economy, save |
| **2** | `asset-web-fetch` | Helium Med | `share` | `assets/**`, `docs/agy/asset-provenance.md` | Normalized CC0 local sprites, manifest SHA-256, favicon |
| **3** | `ui-ux-polish` | Helium High | `share` | `index.html`, `css/style.css`, `js/hud.js`, `js/audio.js` | Fullscreen layout, HUD, overlays, input, particles, SFX |
| **4** | `qa-test-review` | Helium Med | `inherit` | `tests/*.js`, `docs/agy/qa-report-*.md` | Unit tests, browser smoke check, zero console/404 audit |
| **5** | `perf-packaging` | Helium Low/Med | `share` | `js/assets.js`, `docs/agy/perf-report-*.md` | 60/120Hz pacing, static layer caching, preload fallback |
