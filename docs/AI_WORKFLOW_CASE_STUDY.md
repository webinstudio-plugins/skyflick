# AI-Powered Workflow Case Study: Building SkyFlick

**Target Award:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — **Bonus Prize: Best AI-Powered Workflow Story**  
**Primary Entry:** [SkyFlick](https://webinstudio-plugins.github.io/skyflick/) — Category 3 (Event Mini Game)  
**Repository:** https://github.com/webinstudio-plugins/skyflick

---

## 1. The Challenge
Event booth mini-games need sub-16ms input responsiveness, crisp game feel, zero-tutorial accessibility, and bulletproof all-day offline stability—including a real dual-monitor leaderboard that keeps working when convention center Wi-Fi drops.

## 2. Contract-First Engine + JetBrains WebStorm 2026.3 Workflow
1. **Pure Deterministic Simulation First**: We decoupled game rules (`docs/lib/game-engine.js`) and offline leaderboard persistence/BroadcastChannel sync (`docs/lib/leaderboard.js`) from Canvas rendering, verifying bullseye scoring, decoy penalties, session completion, and leaderboard sorting with `node:test` (`4/4` passing in `<85ms`).
2. **Tactile 60fps Canvas & Web Audio with Codex (`gpt-6.2-astra`)**: Providing clear engine contracts and visual design references allowed `Codex (gpt-6.2-astra)` to craft a crisp high-DPI Canvas arena, radial particle hit-bursts, Web Audio synth cues, and a synchronized `?mode=board` big-screen TV display in one pass.
3. **JetBrains WebStorm 2026.3 Static Code Inspection**: Running **JetBrains WebStorm 2026.3.0.1 (`Build #WS-263.7307.348`)** via `inspect.bat` and our committed `.idea/` profile verified clean ES module imports, unused-variable hygiene, and Markdown links before deploying to GitHub Pages.
