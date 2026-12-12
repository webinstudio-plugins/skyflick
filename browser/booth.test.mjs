import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { launch } from "./launch.mjs";
import { audit, boothSize, fit, fixedRound, load, post, startRound, until } from "./support.mjs";
import { consecutiveRounds, lifecycleProbe } from "./stress.mjs";
import { createRun, localDay, verifyExport, verifyRun } from "../docs/lib/receipts.js";
import { createSession, registerShot, tickSession } from "../docs/lib/game-engine.js";
import { RUNS, runKey } from "../docs/lib/leaderboard.js";

let host;
test.before(async () => {
  host = await launch();
});
test.after(async () => {
  if (host) await host.close();
});

async function booth(t, options = {}) {
  const context = await host.browser.newContext({ viewport: boothSize, ...options });
  const check = audit(context, host.url);
  t.after(async () => {
    await context.close();
    check.verify();
  });
  return context;
}

async function viewer(context, route) {
  const page = await context.newPage();
  await load(page, host.url + "?mode=" + route, route === "board" ? "#broadcast" : "#operator");
  return page;
}

async function readLedger(page) {
  return page.evaluate(
    (prefix) =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => JSON.parse(localStorage.getItem(k))),
    RUNS,
  );
}

test("cold production boot with a real browser key, live canvas, audio and instant reset", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await load(page, host.url);
  const cdp = await host.browser.newBrowserCDPSession();
  const { gpu } = await cdp.send("SystemInfo.getInfo");
  for (const feature of ["2d_canvas", "gpu_compositing", "rasterization", "webgl", "webgpu"]) {
    assert.match(gpu.featureStatus[feature], /disabled|unavailable/, feature);
  }
  t.diagnostic(
    "Chromium " +
      host.browser.version() +
      " · GPU compositing " +
      gpu.featureStatus.gpu_compositing +
      " · canvas " +
      gpu.featureStatus["2d_canvas"],
  );
  assert.equal(await page.locator("#rankings .handle").count(), 5);
  await page.keyboard.press("Space");
  await page.waitForTimeout(1000);
  assert.equal(await page.locator("#stage").getAttribute("data-phase"), "running");
  assert.ok(parseFloat(await page.locator("#time").innerText()) < 45);
  // Locate a white bullseye dot by its blue shoulders on the actual rendered arena.
  const spot = await page.locator("#range").evaluate((canvas) => {
    const { width, height } = canvas;
    const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    const rect = canvas.getBoundingClientRect();
    const pixel = (x, y) => (y * width + x) * 4;
    for (let y = 40; y < height - 40; y++) {
      for (let x = 40; x < width - 40; x++) {
        const i = pixel(x, y);
        if (data[i] < 233 || data[i + 1] < 245 || data[i + 2] < 245) continue;
        if (
          [-10, 10].every((d) => data[pixel(x + d, y)] < 50 && data[pixel(x + d, y) + 2] > 165) &&
          [-3, 3].every((d) => data[pixel(x + d, y)] > 220)
        ) {
          return [rect.x + (x * rect.width) / width, rect.y + ((y + 2) * rect.height) / height];
        }
      }
    }
    return null;
  });
  assert.ok(spot, "An actual painted core should be visible");
  await page.mouse.click(...spot);
  assert.equal(await page.locator("#score").innerText(), "150");
  await page.keyboard.press("r");
  assert.equal(await page.locator("#stage").getAttribute("data-phase"), "idle");
  await page.locator("#sound").click();
  await page.reload();
  await page.locator('#sound[aria-pressed="false"]').waitFor({ timeout: 4000 });
  await page.locator("#sound").click();
  assert.equal(await page.locator("#sound").getAttribute("aria-pressed"), "true");
});

for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [1280, 720],
]) {
  test(
    "kiosk " + width + "×" + height + " accepts centered pointer input, finishes and posts an exact receipt",
    async (t) => {
      const context = await booth(t, { viewport: { width, height } });
      const page = await context.newPage();
      await fixedRound(page);
      await load(page, host.url);
      await fit(page, [".start", ".modes button", ".guide", "#rankings .handle", "#kiosk .record"]);
      const { s, advance, click, finish } = await startRound(page);
      await advance(178);
      const first = s.targets[0];
      await click(first.x, first.y);
      assert.equal(await page.locator("#score").innerText(), "150");
      assert.equal(await page.locator("#reaction").innerText(), "178ms");
      const decoy = s.targets.find((t) => t.type === "decoy");
      await click(decoy.x, decoy.y);
      assert.equal(await page.locator("#accuracy").innerText(), "50%");
      await advance(34822);
      assert.equal(await page.locator("#phase").innerText(), "SKY SURGE");
      await fit(page, ["#range", "#phase", "#reset", ".hud"]);
      await finish();
      await fit(page, ["#result", "#scatter", "#result-stats > div", "#handle", "#next"]);
      await page.locator("#handle").pressSequentially("RIVER");
      assert.equal(await page.locator("#handle").inputValue(), "RIVER");
      await post(page, "RIVER");
      const [run] = await readLedger(page);
      assert.ok(await verifyRun(run));
      assert.equal(run.bestReactionMs, 178);
      assert.equal(run.decoyHits, 1);
      await page.locator("#next").click();
      assert.equal(await page.locator("#stage").getAttribute("data-phase"), "idle");
    },
  );
}

for (const mode of ["precision", "pro"]) {
  test(mode + " has its own HUD, running countdown and complete replay", async (t) => {
    const context = await booth(t, { deviceScaleFactor: 1.5 });
    const page = await context.newPage();
    await fixedRound(page, 13);
    await load(page, host.url);
    const { s, advance, click, finish } = await startRound(page, mode, 13);
    assert.equal(await page.locator("#time").innerText(), mode === "pro" ? "60.0s" : "30.0s");
    for (let i = 0; i < 21; i++) {
      await advance(330);
      const orb = s.targets.find((t) => t.type !== "decoy");
      assert.ok(orb);
      await click(orb.x + 2, orb.y + 3);
    }
    assert.equal(await page.locator("#combo").textContent(), "×5");
    assert.equal(await page.locator("#phase").textContent(), "OVERDRIVE ×5");
    if (mode === "precision") assert.match(await page.locator("#coordinates").textContent(), /3\.6 px/);
    await finish();
    await post(page, "TURBO");
    const [run] = await readLedger(page);
    assert.equal(run.modeId, mode);
    assert.equal(run.maxCombo, 21);
    assert.ok(run.overdriveMs > 0);
    assert.equal(run.meanOffsetPx, 3.6);
    assert.equal(await verifyRun(run), true);
  });
}

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
]) {
  test(
    "TV " + width + "×" + height + " fits podium, all ten places, fastest and most accurate",
    async (t) => {
      const context = await booth(t, { viewport: { width, height } });
      const tv = await viewer(context, "board");
      assert.equal(await tv.locator("#podium li").count(), 3);
      assert.equal(await tv.locator("#tv-rows tr").count(), 7);
      assert.equal(await tv.locator("#broadcast .record-value").first().innerText(), "141ms");
      assert.equal(await tv.locator("#broadcast .record-value").last().innerText(), "99%");
      await fit(tv, ["#banner", ".podium-card", ".podium-score", "#tv-rows tr", "#broadcast .record"]);
    },
  );
}

test("100 consecutive browser rounds return to the baseline frame, timer and listener counts", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await page.addInitScript(lifecycleProbe);
  await page.goto(host.url);
  await until(
    () => page.evaluate(() => document.querySelector("#local-status").textContent === "Offline ready"),
    "offline boot",
  );
  const result = await page.evaluate(consecutiveRounds, 100);
  assert.equal(result.totals.started, 100);
  assert.equal(result.totals.finished, 100);
  assert.equal(result.totals.early, 10);
  assert.deepEqual(result.final, result.baseline);
  t.diagnostic(JSON.stringify(result));
});

for (const transport of ["both", "storage", "channel"]) {
  test(
    "kiosk → TV over " + transport + " delivers live and new-high banners and identical standings",
    async (t) => {
      const context = await booth(t);
      if (transport === "storage")
        await context.addInitScript(() => {
          window.BroadcastChannel = undefined;
        });
      if (transport === "channel")
        await context.addInitScript(() => {
          window.addEventListener("storage", (event) => event.stopImmediatePropagation(), true);
        });
      const page = await context.newPage();
      await fixedRound(page);
      await load(page, host.url);
      const tv = await viewer(context, "board");
      const { s, advance, click, finish } = await startRound(page);
      await until(() => tv.locator('#banner[data-state="playing"]').isVisible(), "now playing");
      const target = s.targets[0];
      await advance(190);
      await click(target.x, target.y);
      await finish();
      await post(page, "SKY_ACE");
      await until(() => tv.locator('#banner[data-state="record"]').isVisible(), "high score");
      assert.match(await tv.locator("#banner").innerText(), /NEW HIGH SCORE!/);
      assert.equal(await tv.locator("#podium .handle").first().textContent(), "SKY_ACE");
      assert.equal(await tv.locator("#broadcast .record-value").first().textContent(), "190ms");
      assert.equal(await tv.locator("#broadcast .record-value").last().textContent(), "100%");
      await tv.reload();
      await until(
        async () => (await tv.locator("#podium .handle").first().textContent()) === "SKY_ACE",
        "TV reload",
      );
    },
  );
}

async function download(page, selector) {
  const received = page.waitForEvent("download", { timeout: 8000 });
  await page.locator(selector).click();
  const file = await received;
  return readFile(await file.path(), "utf8");
}

test("operator preserves live scores, exports receipts, verifies with a persistent key, and detects edits", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await fixedRound(page);
  await load(page, host.url);
  const op = await viewer(context, "operator");
  const { s, advance, click, finish } = await startRound(page);
  await advance(279);
  await click(s.targets[0].x - 3, s.targets[0].y + 4);
  await finish();
  await post(page, "SKY_ACE");
  await until(() => op.locator("#export-json").isEnabled(), "operator key and live result");
  const [run] = await readLedger(page);
  assert.equal(await op.locator("#inspection code").textContent(), run.receipt);
  assert.equal(await op.locator("#entries .handle").textContent(), "SKY_ACE");
  await fit(op, ["#entries", "#inspection", "#export-json", "#demo"]);
  const csv = await download(op, "#export-csv");
  assert.ok(csv.includes("SKY_ACE") && csv.includes(run.receipt));
  const file = JSON.parse(await download(op, "#export-json"));
  assert.equal(await verifyExport(file), true);
  assert.equal(file.runs[0].meanOffsetPx, 5);
  const key = await op.locator("#fingerprint").textContent();
  await op.reload();
  await until(() => op.locator("#export-json").isEnabled(), "persistent key");
  assert.equal(await op.locator("#fingerprint").textContent(), key);
  async function upload(data) {
    await op.setInputFiles("#import", {
      name: "scores.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  }
  await upload(file);
  await until(
    async () => (await op.locator("#ops-status").textContent()).includes("Verified this booth"),
    "matching export",
  );
  file.runs[0].score++;
  await upload(file);
  await until(
    async () => (await op.locator("#ops-status").textContent()).includes("Verification failed"),
    "rejected edit",
  );
  await op.locator("#demo").click();
  await until(
    async () => (await page.locator("#rankings .handle").first().textContent()) === "NOVA",
    "demo preview",
  );
  await op.locator("#demo").click();
  await until(
    async () => (await page.locator("#rankings .handle").first().textContent()) === "SKY_ACE",
    "live restoration",
  );
  await page.evaluate((prefix) => {
    const id = Object.keys(localStorage).find((key) => key.startsWith(prefix));
    const data = JSON.parse(localStorage.getItem(id));
    localStorage.setItem(id, JSON.stringify({ ...data, score: 999999 }));
  }, RUNS);
  await until(() => op.locator("#invalid").isVisible(), "quarantined run");
  assert.equal(await op.locator("#export-json").isEnabled(), false);
  assert.equal(await op.locator("#entries .entry").count(), 0);
});

test("operator test link, cancellation and confirmed test-only clearing work in a second tab", async (t) => {
  const context = await booth(t);
  const op = await viewer(context, "operator");
  const href = await op.locator('a[href*="test=1"]').getAttribute("href");
  const page = await context.newPage();
  await fixedRound(page);
  await load(page, new URL(href, host.url).href);
  assert.equal(await page.locator(".test-flag").isVisible(), true);
  const { finish } = await startRound(page);
  await finish();
  await post(page, "TESTER");
  await until(() => op.locator("#clear").isEnabled(), "saved test");
  assert.equal(await op.locator(".entry .kind").textContent(), "test");
  assert.equal(await op.locator("#export-csv").isEnabled(), false);
  await op.locator("#clear").click();
  await op.locator('[value="cancel"]').click();
  assert.equal((await readLedger(page)).length, 1);
  await op.locator("#clear").click();
  await op.locator('[value="clear"]').click();
  await until(async () => (await readLedger(page)).length === 0, "test removal");
});

test("offline restart works on every URL and sync survives losing the network", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await load(page, host.url);
  await until(() => page.evaluate(() => !!navigator.serviceWorker.controller), "service worker control");
  await context.setOffline(true);
  const response = await page.reload();
  assert.equal(response.fromServiceWorker(), true);
  await page.locator(".start").waitFor({ state: "visible", timeout: 3000 });
  const tv = await viewer(context, "board");
  const op = await viewer(context, "operator");
  await page.locator(".start").click();
  await until(() => tv.locator('#banner[data-state="playing"]').isVisible(), "offline now playing");
  await page.keyboard.press("r");
  await until(() => tv.locator('#banner[data-state="idle"]').isVisible(), "offline reset");
  await op.locator("#demo").click();
  await until(
    async () => (await tv.locator("#podium .handle").first().textContent()) === "Open spot",
    "offline operator update",
  );
});

test("reduced motion keeps the hit but removes shake and ambient animation", async (t) => {
  const context = await booth(t, { reducedMotion: "reduce" });
  const page = await context.newPage();
  await fixedRound(page);
  await load(page, host.url);
  const { s, advance, click } = await startRound(page);
  await advance(185);
  await click(s.targets[0].x, s.targets[0].y);
  assert.equal(await page.locator("#score").innerText(), "150");
  assert.equal(await page.locator("#backdrop").evaluate((el) => getComputedStyle(el).transform), "none");
  const tv = await viewer(context, "board");
  assert.equal(
    await tv.locator("#broadcast").evaluate((el) => getComputedStyle(el, "::after").animationName),
    "none",
  );
});

test("Web Audio synthesizes all cues with headroom, and muting silences scheduled voices", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await load(page, host.url);
  const levels = await page.evaluate(async () => {
    const { boothAudio } = await import(new URL("./lib/audio.js", document.baseURI).href);
    const list = [
      "start",
      "hit",
      "bullseye",
      "apex",
      "chain",
      "link",
      "decoy",
      "miss",
      "tick",
      "overdrive",
      "finish",
      "busy",
      "muted",
    ];
    const rows = [];
    for (const sound of list) {
      const offline = new OfflineAudioContext(1, 32000, 48000);
      const synth = boothAudio(() => offline);
      if (sound === "busy") {
        for (const kind of list.slice(0, 11)) synth.play(kind, 20);
      } else if (sound === "muted") {
        synth.play("start");
        synth.mute(true);
        synth.play("bullseye");
      } else if (!synth.play(sound, 7)) throw new Error("Could not play " + sound);
      const data = (await offline.startRendering()).getChannelData(0);
      rows.push({ sound, peak: data.reduce((max, x) => Math.max(max, Math.abs(x)), 0) });
    }
    return rows;
  });
  for (const { sound, peak } of levels) {
    if (sound === "muted") assert.equal(peak, 0);
    else assert.ok(peak > 0.01 && peak < 0.99, sound + " peak " + peak);
  }
  t.diagnostic(
    "Web Audio · " +
      levels.length +
      " samples · max peak " +
      Math.max(...levels.map((sample) => sample.peak)).toFixed(3),
  );
});

test("no site storage shows a warning and still lets a player complete and reset", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await fixedRound(page);
  await page.goto(host.url);
  await page.locator("#notice").waitFor({ state: "visible", timeout: 4000 });
  assert.match(await page.locator("#notice").textContent(), /blocked/);
  const { finish } = await startRound(page);
  await finish();
  await page.locator("#save-form button").click();
  await until(
    async () => (await page.locator("#notice").textContent()).includes("could not be stored"),
    "storage warning",
  );
  await page.locator("#next").click();
  assert.equal(await page.locator("#stage").getAttribute("data-phase"), "idle");
});

test("touch emulation at 390px respects the arena transform and layout", async (t) => {
  const context = await booth(t, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await fixedRound(page);
  await load(page, host.url);
  await fit(page, [".start", ".guide", ".modes button"], false);
  const { s, advance } = await startRound(page);
  const box = await page.locator("#range").boundingBox();
  const first = s.targets[0];
  await advance(170);
  await page.touchscreen.tap(box.x + (first.x * box.width) / 960, box.y + (first.y * box.height) / 540);
  assert.equal(await page.locator("#score").innerText(), "150");
  await page.clock.fastForward(s.remainingMs + 20);
  assert.equal(await page.locator("#result-score").innerText(), "150");
  await fit(page, ["#result", "#result-stats", "#next"], false);
  await page.locator("#next").tap();
  assert.equal(await page.locator("#stage").getAttribute("data-phase"), "idle");
});

test("expired targets explain streak loss without misreporting click accuracy", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await fixedRound(page);
  await load(page, host.url);
  const { s, advance, click } = await startRound(page);
  const target = s.targets[0];
  await advance(210);
  await click(target.x, target.y);
  assert.equal(await page.locator("#streak").textContent(), "Streak 1");
  await advance(2300);
  assert.equal(await page.locator("#accuracy").textContent(), "100%");
  assert.equal(await page.locator("#streak").textContent(), "Streak 0");
  assert.equal(await page.locator("#goal").textContent(), "Target expired · streak lost");
  await advance(100);
  await click(2, 2);
  assert.equal(await page.locator("#goal").textContent(), "20 to Overdrive");
  const core = s.targets.find((item) => item.type !== "decoy");
  await click(core.x, core.y);
  assert.equal(await page.locator("#streak").textContent(), "Streak 1");
  assert.equal(await page.locator("#goal").textContent(), "19 to Overdrive");
  await advance(4500);
  assert.equal(await page.locator("#goal").textContent(), "20 to Overdrive");
});

// Stress real display limits with complete, replayable runs rather than altered point totals.
async function record(ordinal, date = new Date()) {
  const s = createSession("pro", 0, ordinal);
  const pace = 154 + ordinal * 26;
  for (let time = pace; time < s.durationMs; time += pace) {
    const target = tickSession(s, time).targets.find(
      (t) => t.type !== "decoy" && time - t.spawnedAtMs >= 130,
    );
    if (target) registerShot(s, target.x, target.y, time);
    if (time === pace) registerShot(s, 1, 1, time);
  }
  return createRun(tickSession(s, s.durationMs), {
    date,
    handle: "W".repeat(12) + String(ordinal).padStart(2, "0"),
  });
}

test("a full TV lineup fits long callsigns and six-digit scores and draws records from the whole day", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await load(page, host.url);
  const lineup = await Promise.all(Array.from({ length: 10 }, (_, i) => record(i)));
  const s = tickSession(createSession("precision"), 105);
  registerShot(s, s.targets[0].x, s.targets[0].y, 105);
  const best = await createRun(tickSession(s, s.durationMs), { handle: "PRECISION" });
  lineup.push(best);
  assert.ok(Math.max(...lineup.map((run) => run.score)) >= 100000);
  await page.evaluate(
    (pairs) => {
      for (const [key, run] of pairs) localStorage.setItem(key, JSON.stringify(run));
    },
    lineup.map((run) => [runKey(run), run]),
  );
  const tv = await viewer(context, "board");
  await until(
    async () => (await tv.locator("#broadcast .record-value").last().textContent()) === "100%",
    "all daily records",
  );
  assert.equal(await tv.locator("#broadcast .record .handle").last().textContent(), "PRECISION");
  assert.equal(await tv.locator("#broadcast .record .handle").first().textContent(), "PRECISION");
  assert.equal(await tv.locator("#broadcast .record-value").first().textContent(), "105ms");
  assert.doesNotMatch(await tv.locator("#podium").textContent(), /PRECISION/);
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
  ]) {
    await tv.setViewportSize({ width, height });
    await fit(tv, ["#podium li", "#podium .handle", ".podium-score", "#tv-rows td", ".tv-lower .records"]);
    assert.ok(
      await tv
        .locator("#podium li")
        .evaluateAll((cards) => cards.every((card) => card.scrollHeight <= card.clientHeight + 1)),
    );
  }
  await page.reload();
  await until(
    async () => (await page.locator("#rankings").innerText()).includes("WWWWW"),
    "live kiosk lineup",
  );
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await fit(page, ["#rankings li", "#rankings .points", ".guide", ".record"]);
  }
  const op = await viewer(context, "operator");
  await until(async () => (await op.locator("#entries .entry").count()) === 11, "eleven verified entries");
  await fit(op, ["#entries", "#inspection", "#export-json", "#demo"]);
  const file = JSON.parse(await download(op, "#export-json"));
  assert.equal(file.runs.length, 11);
  assert.equal(await verifyExport(file), true);
});

test("the operator advances at local midnight and can still inspect the prior day", async (t) => {
  const context = await booth(t, { viewport: { width: 1280, height: 800 } });
  const op = await context.newPage();
  const date = new Date(2026, 11, 12, 23, 59, 50);
  await op.clock.install({ time: date });
  await op.clock.pauseAt(new Date(+date + 3000));
  await load(op, host.url + "?mode=operator", "#operator");
  const run = await record(2, date);
  await op.evaluate(([key, run]) => localStorage.setItem(key, JSON.stringify(run)), [runKey(run), run]);
  await op.reload();
  await until(() => op.locator("#export-json").isEnabled(), "previous day data");
  await fit(op, ["#day", "#entries", ".entry", "#inspection", "#export-json", "#demo"]);
  assert.equal(await op.locator("#day").inputValue(), localDay(date));
  await op.clock.fastForward(8000);
  await until(async () => (await op.locator("#entries .entry").count()) === 0, "day rollover");
  assert.equal(await op.locator("#day").inputValue(), "2026-12-13");
  await op.locator("#day").fill(localDay(date));
  await until(() => op.locator("#export-json").isEnabled(), "prior day available");
  assert.equal(await op.locator("#inspection code").textContent(), run.receipt);
  assert.equal(await op.locator("#demo").isDisabled(), true);
  const archive = JSON.parse(await download(op, "#export-json"));
  assert.equal(archive.day, localDay(date));
  assert.equal(archive.runs[0].receipt, run.receipt);
  assert.ok(await verifyExport(archive));
});

test("a full booth store leaves the form retryable and never announces a phantom TV score", async (t) => {
  const context = await booth(t);
  const page = await context.newPage();
  await fixedRound(page);
  await page.addInitScript((prefix) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(prefix)) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, key, value);
    };
  }, RUNS);
  await load(page, host.url);
  const tv = await viewer(context, "board");
  const { finish } = await startRound(page);
  await finish();
  await page.locator("#handle").fill("PILOT");
  await page.locator("#save-form button").click();
  await until(
    async () => (await page.locator("#notice").textContent()).includes("could not be stored"),
    "quota warning",
  );
  assert.equal(await page.locator("#handle").inputValue(), "PILOT");
  assert.ok(await page.locator("#save-form button").isEnabled());
  assert.equal(await page.locator("#saved").isVisible(), false);
  assert.equal((await readLedger(page)).length, 0);
  assert.equal(await tv.locator("#podium .handle").first().textContent(), "NOVA");
  assert.equal(await tv.locator("#banner").getAttribute("data-state"), "idle");
});
