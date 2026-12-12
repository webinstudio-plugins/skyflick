import assert from "node:assert/strict";
import { cpus, availableParallelism } from "node:os";
import process from "node:process";
import { launch } from "./launch.mjs";
import { audit, boothSize, fixedSeed, load } from "./support.mjs";

// Measure live game HUD updates without a virtual clock, screenshots or pixel readback.
// A separate input workload can exercise particles, mixed audio and streak effects.
const active = process.argv.includes("--active");
const seed = 110908;

async function playWorkload(seed) {
  const { createSession, tickSession, registerShot } = await import(
    new URL("./lib/game-engine.js", document.baseURI).href
  );
  const simulation = createSession("sprint", 0, seed);
  const bar = document.querySelector(".time-track i");
  const stage = document.querySelector("#stage");
  const field = document.querySelector("#range");
  const area = field.getBoundingClientRect();
  const elapsed = () => Math.round(simulation.durationMs * (1 - parseFloat(bar.style.transform.slice(7))));
  // Use the rendered clock for a parallel simulation. Drive only the public pointer handler.
  // Sampling the bar once per frame prevents an extra pointer-triggered paint inflating the rate.
  let due = 330,
    last = -1;
  const stamps = [];
  await new Promise((resolve, reject) => {
    const watchdog = setTimeout(() => reject(new Error("Active round did not finish")), 52000);
    function frame() {
      if (stage.dataset.phase !== "running") {
        clearTimeout(watchdog);
        resolve();
        return;
      }
      const now = elapsed();
      if (now !== last) stamps.push(performance.now());
      last = now;
      if (now >= due && now < 44700) {
        const target = tickSession(simulation, now).targets.find((t) => t.type !== "decoy");
        if (target) {
          const { x, y } = target;
          field.dispatchEvent(
            new PointerEvent("pointerdown", {
              clientX: area.left + (x * area.width) / simulation.width,
              clientY: area.top + (y * area.height) / simulation.height,
              button: 0,
              isPrimary: true,
              bubbles: true,
            }),
          );
          registerShot(simulation, x, y, elapsed());
        }
        due += 370;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  return {
    title: document.querySelector("#finished-mode").textContent,
    stamps,
    result: document.querySelector("#result-info").textContent,
    score: document.querySelector("#result-score").textContent,
    simulatedScore: simulation.score.toLocaleString("en-US"),
  };
}

function usage() {
  return cpus().reduce(
    (totals, { times }) => {
      totals.total += Object.values(times).reduce((a, b) => a + b, 0);
      totals.idle += times.idle;
      return totals;
    },
    { total: 0, idle: 0 },
  );
}

const host = await launch();
try {
  const context = await host.browser.newContext({ viewport: boothSize });
  const check = audit(context, host.url);
  const page = await context.newPage();
  if (active) await fixedSeed(page, seed);
  await load(page, host.url);
  const tv = await context.newPage();
  await load(tv, host.url + "?mode=board", "#broadcast");
  await page.bringToFront();
  const session = await host.browser.newBrowserCDPSession();
  const features = (await session.send("SystemInfo.getInfo")).gpu.featureStatus;
  assert.match(features["2d_canvas"], /disabled|unavailable/);
  const machine = usage();
  await page.keyboard.press("Space");
  const measured = active
    ? await page.evaluate(playWorkload, seed)
    : await page.evaluate(async () => {
        const stamps = [];
        const stage = document.querySelector("#stage");
        if (stage.dataset.phase !== "running") throw new Error("Round did not start");
        const bar = document.querySelector(".time-track i");
        const record = new MutationObserver(() => stamps.push(performance.now()));
        record.observe(bar, { attributes: true, attributeFilter: ["style"] });
        await new Promise((resolve, reject) => {
          const watchdog = setTimeout(() => reject(new Error("Round did not finish")), 52000);
          const phase = new MutationObserver(() => {
            if (stage.dataset.phase !== "finished") return;
            clearTimeout(watchdog);
            phase.disconnect();
            resolve();
          });
          phase.observe(stage, { attributes: true, attributeFilter: ["data-phase"] });
        });
        record.disconnect();
        return { stamps, title: document.querySelector("#finished-mode").textContent };
      });
  const end = usage();
  const loadPct = 100 - (100 * (end.idle - machine.idle)) / (end.total - machine.total);
  const { stamps, title } = measured;
  assert.equal(title, "Sky Sprint");
  if (active) {
    console.log("Synthetic pointer workload", measured.result, measured.score, "pts");
    assert.equal(measured.score, measured.simulatedScore);
    assert.ok(parseInt(measured.result, 10) > 60, "Expected sustained target hits");
  }
  assert.ok(stamps.length > 200 && stamps.at(-1) - stamps[0] > 43500);
  console.log(
    host.browser.version(),
    "· CPU Canvas 2D · 1440x900 · cold profile + TV ·",
    availableParallelism(),
    "logical processors ·",
    loadPct.toFixed(1) + "% system CPU",
  );
  for (const [label, frames] of [
    ["round", stamps],
    ["final 10s", stamps.filter((t) => t >= stamps.at(-1) - 10000)],
  ]) {
    const gaps = frames
      .slice(1)
      .map((t, i) => t - frames[i])
      .sort((a, b) => a - b);
    const hz = (1000 * gaps.length) / (frames.at(-1) - frames[0]);
    const percentiles = [0.5, 0.95, 0.99].map((f) => gaps[Math.floor(gaps.length * f)].toFixed(2));
    console.log(
      label,
      frames.length,
      "updates",
      hz.toFixed(2),
      "Hz · p50/p95/p99",
      percentiles.join("/"),
      "ms · gaps >33.5ms",
      gaps.filter((g) => g > 33.5).length,
    );
  }
  check.verify();
} finally {
  await host.close();
}
