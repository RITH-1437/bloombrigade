# 📜 AGY Subagent Governance Rules

> **Authority:** 👑 AGY (Architecture Owner & Release Gatekeeper)

---

## 🔒 Hard Approval Gate

```mermaid
flowchart LR
    REQ["📋 APPROVAL REQUEST\nWorker · Goal · Allowlist · Risks"] --> AGY{"👑 AGY Decision"}
    AGY -->|"✅ APPROVED"| EXEC["⚙ Execute in Scope"]
    AGY -->|"🔁 CHANGES_REQUESTED"| REQ
    AGY -->|"❌ REJECTED"| STOP["🛑 Stop / Re-scope"]
    EXEC --> VERIFY["🧪 Verify + Evidence"] --> MERGE["🔀 Merge to agy-work"]
```

---

## 🛡 Core Rules

| Pillar | Rule | Violation Action |
| :--- | :--- | :--- |
| 🔒 **Gate** | Zero merges/edits to target branch without written `APPROVED` | ❌ Reject batch |
| 🌿 **Hygiene** | Work in `agy-work` / isolated worktree; touch allowlist files only | 🔁 Revert out-of-scope |
| 🔐 **Security** | Zero secrets, tokens, `.env`, or absolute local paths | ❌ Reject immediately |
| 🖼 **Assets** | Local CC0/original only · Zero hotlinks · Log in `asset-provenance.md` | ❌ Block merge |
| 🧪 **Verify** | `node --check` + `node --test` + browser console/404 check + review note | 🔁 Hold approval |
| 🚧 **Blocker** | Report `BLOCKED` immediately — never bypass or guess | ⏸ Escalate to AGY |
