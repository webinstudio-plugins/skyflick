# How a 100% accurate run lost its streak

**SkyFlick 2.0 · Cloud9 × JetBrains · Sky’s the Limit 2026**

Category 3 · Event Mini Game · Best AI-Powered Workflow Story

[Play the build](https://webinstudio-plugins.github.io/skyflick/) · [See the TV board](https://webinstudio-plugins.github.io/skyflick/?mode=board) · [Review the source](https://github.com/webinstudio-plugins/skyflick)

A fresh reviewer clicked one bullseye and waited. The streak dropped to zero. Accuracy stayed at 100%. Both numbers were right, and the player had no way to tell why.

That moment changed the way we evaluated SkyFlick. The December 4 prototype had passed four tests. At a busy booth, the player might be gone in 30 seconds. Every rule that needs an explanation competes with time to play.

## Give the AI a rule it can try to break

The brief fixed three round lengths, the points for four targets, two existing URLs and a hard constraint on the venue. The game had to work with the network unplugged. Codex inspected the prototype, ran its original tests and separated timing, scoring and input from Canvas drawing. JetBrains WebStorm supplied a shared project, repeatable run configurations and independent code inspections.

The useful question for the simulation was whether a different frame rate could change who won. The [engine](lib/game-engine.js) advances between spawn, expiry, surge and input times. A Dasher’s location comes from its starting point, velocity and elapsed time. A slower browser can skip a frame and still reach the same position.

We asked Codex to challenge that design from the operator’s side. The [receipt tests](../test/leaderboard.test.mjs) change a saved score and then calculate a perfectly valid new checksum for the invented result. A checksum-only implementation would accept it. Replaying the seed and timed clicks exposes the difference. Now every score must survive that replay before it reaches the TV.

## Let someone else play

For a second perspective, a separate AI reviewer received the running build and captures, without an implementation walkthrough. It played from the ordinary menu. The disappearing streak was its most useful observation.

The fix was a brief **Target expired · streak lost** message. A target timing out breaks a streak, while accuracy only measures clicks. We kept both rules and added a [browser regression](../browser/booth.test.mjs) that hits one Core, waits for expiry, checks the two numbers and confirms that the normal Overdrive prompt returns. A player who has no streak sees no loss message.

An independent follow-up review caught the next problem. A player could hit a Chain Pulse and see “Streak 1” beside the earlier loss notice. The next accepted shot now clears that message immediately. Tests cover the three possible follow-ups, a hit, a miss and a hazard.

![Sky Sprint shows the multiplier in the HUD and the streak beneath the arena](../assets/02_active_gameplay.png)

## Three checks that changed the build

| Evidence | Change | How to reproduce |
| --- | --- | --- |
| A 390 px touch viewport produced a page 574 px wide. | Stack the small-screen controls and scale pointer coordinates against the live arena bounds. | The touch test taps the painted arena at double pixel density, checks the score and completes a reset. |
| A run with 302 hits and one miss rounded to 100% and took the accuracy record. | Compare exact hit ratios and display that run as 99.7%. | The full-board test posts eleven replayable results. The record belongs to the perfect run in eleventh place. |
| A test that only invoked a sound function could pass in silence. | Render the synthesizer through a browser audio buffer, with separate handling for live and offline audio contexts. | The Web Audio test checks eleven cues, a crowded mix and mute. The maximum measured sample magnitude was 0.196 on a scale of 1. Mute produced zero. |

## Make a reset measurable

The [lifecycle probe](../browser/stress.mjs) counts live frame requests, timers, intervals and event listeners. First it deliberately creates and removes one of each. That step tests the measuring tool. It then runs 100 completed rounds across the three modes, alternating **R** with **Next Player**, plus ten early resets.

| Resource | Before play | After all resets |
| --- | ---: | ---: |
| Requested animation frames | 0 | 0 |
| Timeouts | 1 | 1 |
| Intervals | 0 | 0 |
| Event listeners | 16 | 16 |

The remaining timeout rolls the booth over at local midnight. A separate browser test crosses that boundary, checks the empty new day and retrieves yesterday’s signed results.

## What WebStorm and Chromium each caught

WebStorm’s first inspection flagged eight unresolved uses of CSS properties for mode and tier colors. They existed only after JavaScript set them. Giving the stylesheet explicit defaults made the page predictable at startup. A later report quoted selectors that had already been replaced, so we repeated the inspection with a fresh index. WebStorm **2026.3.0.1**, build **WS-263.7307.348**, completed with **zero errors** using the committed [Project Default profile](../.idea/inspectionProfiles/Project_Default.xml). The profile also checks unused imports, unused assignments and broken Markdown heading references.

The browser suite exercises what static inspection cannot see. It opens the TV and kiosk in separate pages, tests each sync transport in isolation, disconnects the network, reloads all three routes and checks that a modified signed export fails verification. Screenshots come from the playable build. The [capture script](../browser/capture.mjs) reproduces the same 44,310-point Sky Sprint with 87 hits, 14 links and 96% accuracy. It never posts that scripted score to a live board.

![Measured offsets from the captured round, with a 10-pixel spacing between rings](../assets/03_round_summary.png)

## Reproduce the evidence

From the project root, `npm test` runs the 88 Node checks. With an installed Chromium browser, run `npm ci` once and then `npm run test:all` for all **111 checks**, including 23 headless browser tests. The same suites are available through **SkyFlick Unit Tests** and **SkyFlick Browser Tests** in WebStorm. Use **SkyFlick Server** to play. The server needs no installed packages.

We also measured a 45-second Sky Sprint at 1440 × 900 with a TV page open. Headless Chromium 159 rendered Canvas 2D on the CPU. The active test used a parallel simulation to aim the pointer at real targets and checked the final score against the game. Its timer counted at most one update per animation frame, even when a click caused an extra render.

| Command | Round updates per second | 95th percentile interval | Final 10 seconds |
| --- | ---: | ---: | ---: |
| `npm run pace` | 59.90 | 18.2 ms | 60.01 updates/s |
| `npm run pace -- --active` | 59.88 | 18.4 ms | 59.90 updates/s |

The active run landed 120 scripted bullseyes and 19 links. Two intervals exceeded 33.5 ms, both before SKY SURGE. These are single-run measurements of game updates on one machine. A physical TV, the booth mouse and the venue’s speakers still deserve a rehearsal.

Use `npm run capture` to recreate the images. A signature can identify the booth key and a consistent replay. Human supervision is what establishes who played.
