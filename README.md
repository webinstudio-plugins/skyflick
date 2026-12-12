# SkyFlick 2.0

**[Play SkyFlick](https://webinstudio-plugins.github.io/skyflick/) · [Open the TV board](https://webinstudio-plugins.github.io/skyflick/?mode=board) · [Operator panel](https://webinstudio-plugins.github.io/skyflick/?mode=operator) · [AI workflow case study](docs/AI_WORKFLOW_CASE_STUDY.md)**

One player has 45 seconds to chase a booth record. Spectators see the score build on a second screen. With ten seconds left, **SKY SURGE** brings another wave of targets. The player can post a callsign, see where their clicks landed and hand the mouse to the next person.

Built for **Cloud9 × JetBrains · Sky’s the Limit 2026 · Category 3, Event Mini Game**.

![Start screen with Sky Sprint selected, the three modes and a four-target guide](assets/01_kiosk_ready.png)

## Try one round

1. Open **Play** and **TV Board** in two windows of the same browser profile. Put the TV window on the second display and select fullscreen.
2. Press **Space** or click **Start Run**. Click or tap round targets before the countdown rings empty. Skip the diamonds marked **✕**.
3. Look for **Now playing** on the TV. At the end, enter a callsign and choose **Post score**. The first live result replaces the labeled demo lineup. A new record gets its own banner.
4. Press **R** or select **Next Player**. This keeps the mode and sound preference. Resetting before posting discards the unsaved result. The shortcut stays inactive while typing a callsign.

| Mode | Time | Challenge |
| --- | ---: | --- |
| **Sky Sprint** | 45 s | Default booth round. The pace builds, then a fourth slot opens for the final 10 seconds. |
| **Pro Flick** | 60 s | Smaller targets. Faster recent reactions shorten the next wave and speed up Dashers. Reach 20 straight hits for **OVERDRIVE ×5**. |
| **Precision Drill** | 30 s | Stationary Cores and Decoys. Only bullseyes build the streak. A hazard rules out the top tier. |

![Sky Surge with all four target types, a 28-hit streak and a bullseye worth 750 points](assets/02_active_gameplay.png)

## Score a run

| Target | Base points | How to play |
| --- | ---: | --- |
| **Sky Core** | +100 | Hit the inner 40% of the radius for another 50 points. |
| **Apex Dasher** | +240 | Follow the moving chevrons. The trail shows direction. |
| **Chain Pulse** | +160 each | Start at either end. Hit the other orb next within 650 ms, before it expires, for +120. |
| **Hazard Decoy** | −150 | Avoid the pulsing diamond with the white X. |

The multiplier increases on hits **3, 7, 12 and 20** to ×2, ×3, ×4 and ×5. Bonuses count before multiplication. An empty click costs 25 points. Penalties stay flat and scores stop at zero. A miss, a hazard or an expired round target breaks the streak. Expiry alone does not affect click accuracy.

**Accuracy** counts hits per shot. **Bullseye rate** counts centered hits per hit across all positive targets. Reaction time runs from target appearance to input. The result card reports mean, median and best reaction, best streak, and time at ×5. Each hit contributes an offset from its target center in a 960 × 540 logical arena. The map plots signed horizontal and vertical offsets. Mean offset is the average distance from center.

Tiers start at **ROOKIE**. **CONTENDER** takes 2,500 points, **VANGUARD** 6,500 at 70% accuracy, **STRATOSPHERE** 12,000 at 82%, and **SKY APEX** 18,000 at 90%. Precision Drill also requires zero hazard hits for SKY APEX.

![Completed Sky Sprint with tier, center offsets and reaction statistics](assets/03_round_summary.png)

## Run a booth without Wi-Fi

For a cold start in an air-gapped hall, copy this project onto a machine with Node.js 20.1+ and a modern Chromium browser. From the project directory run `npm start`. The loopback server uses Node built-ins and needs **no package installation or internet connection**.

| Screen | Local address | Use |
| --- | --- | --- |
| Kiosk | [Play locally](http://127.0.0.1:3111/) | Select a mode, toggle sound and play. |
| TV | [Live standings](http://127.0.0.1:3111/?mode=board) | Podium, places 4–10, fastest individual reaction and most accurate run for the day. |
| Staff | [Booth tools](http://127.0.0.1:3111/?mode=operator) | Run a rehearsal, manage the demo, inspect receipts and export results. |

Use **one computer, one normal browser profile and exactly the same origin** for both monitors. The host, protocol and port must match. A TV connected as an extended display works. A separate device or private window has its own standings. The server listens on `127.0.0.1` only. Set `PORT` before starting to change the port.

GitHub Pages also works offline after an initial online visit. Wait for **Offline ready** before disconnecting. The service worker verifies all 23 local assets against the SHA-256 manifest before activating a new cache. The local server works from the first load even without a service worker. Keep site storage enabled. The Pages site and the loopback server have separate data.

![TV leaderboard with a three-place podium, seven additional places and two daily records](assets/04_tv_leaderboard.png)

### Operator checklist

- **Before opening** — use **Test run** and post a rehearsal. Inspect the receipt, then choose **Clear tests** and confirm. This clears only the selected day’s test results. Choose **Show live scores** for an empty board, or **Load demo scores** for a fictional crowd. Demo and test rows never enter live standings or exports.
- **During play** — the kiosk and TV exchange updates over `BroadcastChannel` and browser storage events. They rank all verified runs for the local day by score, then exact hit ratio, lower mean offset, faster mean reaction and earlier posting. Daily records include runs outside the top ten. For a single-mode contest, keep the same mode selected between players.
- **At close** — choose the local event day, export **Daily CSV** and **Signed JSON**, and use **Choose signed JSON** to check the saved file. Retain the booth key fingerprint separately. Previous days remain in this profile until site data is cleared. Back up results before clearing storage.

Each posted run includes a seed, timed click coordinates and a receipt computed with SHA-256. The game checks the receipt and replays the inputs before admitting a score. The operator panel flags invalid rows. Signed JSON adds an ECDSA P-256 signature using a non-exportable private key in IndexedDB. Verification identifies a different signing key. These checks detect edits and inconsistent scores. A trusted booth operator still needs to supervise play and control the browser. The panel has no account or access gate.

## Reproduce the build checks

`npm test` runs 88 Node tests without installed packages. For the 23 browser tests, install the locked development dependency once with `npm ci`. Use an installed Chrome, Chromium or Edge browser, or set `CHROME_PATH` to its executable.

| Command | Result |
| --- | --- |
| `npm run test:all` | Node and CPU-only headless Chromium checks. Browser tests fail on console errors, page exceptions, failed requests or unexpected origins. |
| `npm run pace` | A real-time 45-second round with the TV open. Add `-- --active` to include scripted pointer hits and measure the effects under load. |
| `npm run capture` | Replays a scripted pointer run and captures the four 1440 × 900 images above plus a [mobile layout](assets/05_mobile_kiosk.png). |
| `npm run offline` | Rebuilds [the cache manifest](docs/offline.js) after changes to runtime files. Commit the regenerated file with the changes. |

The browser suite covers 1440 × 900, 1280 × 800 and 1280 × 720 kiosks, 1920 × 1080 and 1440 × 900 TV layouts, operator workflows, and emulated touch at 390 px. It checks **100 consecutive completions and resets** against baseline animation-frame, timer and listener counts.

Open the project root in **JetBrains WebStorm**. Shared run configurations for the server, unit tests and browser tests are in [`.idea/runConfigurations`](.idea/runConfigurations). The [Project Default inspection profile](.idea/inspectionProfiles/Project_Default.xml) travels with the project.

## Source and credits

The [simulation](docs/lib/game-engine.js), [Canvas arena](docs/lib/arena.js), [Web Audio synthesizer](docs/lib/audio.js), [standings](docs/lib/leaderboard.js) and [receipt verifier](docs/lib/receipts.js) are separate ES modules. The arena, skyline, gliders, lettering, avatars, icons and sounds are generated from original code. The sound toggle persists locally, and reduced motion turns off shake, particle travel and ambient animation.

[MIT license](LICENSE). The bundled fonts retain their own licenses for [Plus Jakarta Sans](docs/fonts/plus-jakarta-sans-LICENSE.txt) and [JetBrains Mono](docs/fonts/jetbrains-mono-LICENSE.txt).
