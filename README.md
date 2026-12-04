# SkyFlick — Cloud9 × JetBrains Booth-Ready Reflex & Flick-Shot Arcade

[![License: MIT](https://img.shields.io/badge/License-MIT-0095FF.svg)](./LICENSE)
[![Play Live](https://img.shields.io/badge/Play_Live-GitHub_Pages-0B101B.svg)](https://webinstudio-plugins.github.io/skyflick/)
[![Offline Booth Ready](https://img.shields.io/badge/Offline_Booth_Mode-Zero_Wi--Fi_Needed-146E51.svg)](#booth-ready-architecture--dual-monitor-tv-leaderboard)
[![Tests](https://img.shields.io/badge/Unit_Tests-4%2F4_Passing-F59E0B.svg)](#quick-start-15-seconds-locally)

> **Built for Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3 (Event Mini Game)**

**Play Instantly (Browser Kiosk):** https://webinstudio-plugins.github.io/skyflick/  
**Live Big-Screen Booth Leaderboard (`?mode=board`):** https://webinstudio-plugins.github.io/skyflick/?mode=board  
**AI Workflow Case Study (Bonus Prize):** [docs/AI_WORKFLOW_CASE_STUDY.md](./docs/AI_WORKFLOW_CASE_STUDY.md)

---

## Designed for Real Cloud9 Booth Lines

**SkyFlick** is a 100% original, mouse-only, 60fps esports precision aim, reaction-speed (`ms`), and trigger-discipline arcade trainer engineered specifically for **offline Cloud9 event booths**:
- **Sub-60s Play Loop (`45s` Booth Sprint / `60s` Pro Reflex):** Fast enough to keep booth lines moving while generating intense crowd competition.
- **Zero Tutorial Needed (Mouse-Only):** Click **Sky Core (`+100` / Bullseye `+45`)** and high-speed **Apex Reflex (`+240`)** rings to stack **`×2`–`×5` combo multipliers**, while avoiding pulsing crimson **Hazard Decoys (`-150`)** that punish reckless spraying.
- **Real Competitive Gamer Telemetry:** Measures live **Accuracy %**, **Average Reaction Speed (`ms`)**, **Best Reaction (`ms`)**, **Max Combo**, and awards a post-run **Rank Tier (`RADIANT SKY`, `CHALLENGER`, `PRO TIER`, `CONTENDER`, `ROOKIE`)**.
- **100% Original IP & Zero Wi-Fi Dependency:** Built from scratch with original geometric Canvas visuals and Web Audio synthesized sound effects (no external assets, zero Riot Games IP).

---

## Booth-Ready Architecture & Dual-Monitor TV Leaderboard

- **Instant 1-Click Reset (`R` key or `Next Player` button):** Resets cleanly between players with zero memory leaks or page reloads across sustained all-day booth runs.
- **Dual-Monitor Live TV Display (`?mode=board`):** Open `./?mode=board` on a secondary booth TV/monitor — scores recorded on the kiosk sync instantaneously over `BroadcastChannel` + `localStorage` with **zero Wi-Fi or backend server required**!

### Product Tour

![SkyFlick Kiosk Start Screen](./assets/01_kiosk_ready.png)
![SkyFlick Active 60fps Gameplay](./assets/02_active_gameplay.png)
![SkyFlick Post-Round Score Card](./assets/03_round_summary.png)
![SkyFlick Dual-Monitor Live TV Leaderboard](./assets/04_tv_leaderboard.png)

---

## Quick Start (15 Seconds Locally)

Requires **Node.js 20+** (zero `npm install` needed):

```bash
git clone https://github.com/webinstudio-plugins/skyflick.git
cd skyflick

# Run all 4 deterministic gameplay & leaderboard unit tests
npm test

# Start local booth server at http://127.0.0.1:3111
npm start
```

### JetBrains WebStorm 2026.3 Integration
Open `skyflick/` directly in **JetBrains WebStorm 2026.3** (`.idea/` project settings, Node.js Server/Test run configurations, and static inspection profile are committed to the repository).

---

## License

MIT License — see [LICENSE](./LICENSE).
