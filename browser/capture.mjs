import assert from "node:assert/strict";
import { seededRandom, getSessionSummary } from "../docs/lib/game-engine.js";
import { launch } from "./launch.mjs";
import { audit, boothSize, fit, fixedRound, load, startRound } from "./support.mjs";

const host = await launch();
const context = await host.browser.newContext({ viewport: boothSize, deviceScaleFactor: 1 });
const check = audit(context, host.url);

async function capture(page, filename, state) {
  await page.mouse.move(1, 1);
  if (state) assert.equal(await page.locator("#stage").getAttribute("data-phase"), state);
  const bytes = await page.screenshot({ path: "assets/" + filename + ".png", animations: "disabled" });
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1440, 900]);
  console.log(filename, bytes.length, "bytes");
}

try {
  const seed = 110908,
    rng = seededRandom(seed + 137);
  const page = await context.newPage();
  await fixedRound(page, seed);
  await load(page, host.url);
  await fit(page, [".hero", ".start", ".guide", ".standings"]);
  await capture(page, "01_kiosk_ready", "idle");

  // A repeatable pointer performance, including misses and off-center hits.
  const { s, advance, click, finish } = await startRound(page, "sprint", seed);
  let captured = false;
  for (let i = 0, at = 0; at < 44440; i++) {
    at += Math.floor(345 + rng() * 312);
    await advance(at - s.elapsedMs);
    let target = s.targets.find((t) => t.type !== "decoy");
    if (at >= 36000 && at <= 42000 && s.combo >= 14 && i % 3 === 0) {
      target = s.targets.find((t) => t.type === "core" && at - t.spawnedAtMs < 470) || target;
    }
    if (!target) continue;
    const r = rng(),
      angle = rng() * Math.PI * 2;
    const miss = [13, 24, 49, 50].includes(i);
    const dx = miss ? target.radius + 17 : Math.cos(angle) * r * target.radius * 0.8;
    const dy = miss ? 3 : Math.sin(angle) * r * target.radius * 0.8;
    const shot = await click(
      Math.max(1, Math.min(959, target.x + dx)),
      Math.max(1, Math.min(539, target.y + dy)),
    );
    if (at === 38730) {
      assert.equal(shot.outcome, "bullseye");
      await advance(238);
      assert.equal(new Set(s.targets.map((t) => t.type)).size, 4);
      assert.equal(s.multiplier, 5);
      assert.equal(await page.locator("#phase").textContent(), "SKY SURGE");
      await capture(page, "02_active_gameplay", "running");
      captured = true;
    }
  }
  assert.ok(captured);
  await finish();
  const stats = getSessionSummary(s);
  assert.equal(stats.score, 44310);
  assert.equal(stats.accuracyPct, 96);
  await fit(page, ["#result", "#scatter", "#handle", "#next"]);
  await capture(page, "03_round_summary", "finished");
  console.log("Scripted round", stats.hits, "hits,", stats.score, "pts,", stats.accuracyPct + "% accuracy");

  const tv = await context.newPage();
  await load(tv, host.url + "?mode=board", "#broadcast");
  assert.equal((await tv.locator(".podium-card").count()) + (await tv.locator("#tv-rows tr").count()), 10);
  await fit(tv, ["#broadcast .records", "#podium", "#tv-rows tr"]);
  await capture(tv, "04_tv_leaderboard");
  const small = await context.newPage();
  await small.setViewportSize({ width: 390, height: 844 });
  await load(small, host.url);
  await fit(small, ["#ready"], false);
  await small.screenshot({ path: "assets/05_mobile_kiosk.png", fullPage: true });
  check.verify();
} finally {
  await host.close();
}
