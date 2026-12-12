import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { createSession, tickSession, registerShot } from "../docs/lib/game-engine.js";
import { WIDTH, HEIGHT } from "../docs/lib/rules.js";

export const boothSize = { width: 1440, height: 900 };

export async function until(predicate, description, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await pause(30);
  }
  assert.fail("Timed out waiting for " + description);
}

export function audit(context, url) {
  const failures = [],
    requests = new Set();
  const allowed = new URL(url).origin;
  context.on("page", (page) => {
    page.on("pageerror", (error) => failures.push("Uncaught " + error.stack));
    page.on("crash", () => failures.push("Page crashed"));
  });
  context.on("console", (message) => {
    if (message.type() === "error") failures.push(message.text());
  });
  context.on("request", (request) => {
    const target = new URL(request.url());
    if (["data:", "blob:"].includes(target.protocol)) return;
    if (target.origin !== allowed) failures.push("Non-local " + target.href);
    requests.add(target.pathname);
  });
  context.on("requestfailed", (request) => failures.push(request.url() + " " + request.failure()?.errorText));
  context.on("response", (response) => {
    if (response.status() >= 400) failures.push(response.url() + " HTTP " + response.status());
  });
  return {
    requests,
    failures,
    verify() {
      assert.ok(requests.size > 10, "Expected an actual game module graph");
      assert.deepEqual(failures, [], "Console, network or page errors");
    },
  };
}

export async function load(page, url, ready = "#kiosk") {
  await page.goto(url, { waitUntil: "load" });
  await page.locator(ready).waitFor({ state: "visible", timeout: 6000 });
  await page.evaluate(() => document.fonts.ready);
  await until(
    () => page.evaluate(() => document.querySelector("#local-status").textContent === "Offline ready"),
    "all offline resources to install",
  );
}

// Only the test host can fix an opening wave. The kiosk has no seed selector.
export async function fixedSeed(page, seed) {
  await page.addInitScript((value) => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buffer) => {
      if (buffer instanceof Uint32Array && buffer.length === 1) {
        buffer[0] = value;
        return buffer;
      }
      return original(buffer);
    };
  }, seed);
}

export async function fixedRound(page, seed = 1234) {
  await fixedSeed(page, seed);
  const base = new Date();
  await page.clock.install({ time: base });
  await page.clock.pauseAt(new Date(+base + 2000));
}

export async function fit(page, selectors, requireOneScreen = true) {
  const result = await page.evaluate(
    ({ selectors, requireOneScreen }) => {
      const gaps = [];
      if (document.documentElement.scrollWidth > innerWidth) gaps.push("Horizontal scroll");
      if (requireOneScreen && document.documentElement.scrollHeight > innerHeight + 1)
        gaps.push("Vertical scroll");
      for (const selector of selectors) {
        const elements = document.querySelectorAll(selector);
        if (!elements.length) gaps.push("Missing " + selector);
        for (const node of elements) {
          const box = node.getBoundingClientRect();
          if (
            box.width < 1 ||
            box.height < 1 ||
            box.left < -1 ||
            box.right > innerWidth + 1 ||
            (requireOneScreen && (box.top < -1 || box.bottom > innerHeight + 1))
          )
            gaps.push("Offscreen " + selector);
          if (node.clientWidth && node.scrollWidth > node.clientWidth + 2) gaps.push("Overflow " + selector);
        }
      }
      return gaps;
    },
    { selectors, requireOneScreen },
  );
  assert.deepEqual(result, []);
}

export async function startRound(page, mode = "sprint", seed = 1234) {
  await page.locator('[data-mode="' + mode + '"]').click();
  await page.locator(".start").click();
  assert.equal(await page.locator("#stage").getAttribute("data-phase"), "running");
  const s = tickSession(createSession(mode, 0, seed), 0);
  const box = await page.locator("#range").boundingBox();
  assert.ok(box.width > 300 && box.height > 150);
  async function advance(ms) {
    await page.clock.fastForward(ms);
    tickSession(s, s.elapsedMs + ms);
  }
  async function click(x, y) {
    const left = box.x + (x * box.width) / WIDTH,
      top = box.y + (y * box.height) / HEIGHT;
    await page.mouse.click(left, top);
    const result = registerShot(s, x, y, s.elapsedMs);
    const actual = await page.locator("#score").textContent();
    assert.equal(actual, s.score.toLocaleString("en-US"), "HUD vs simulated shot at " + s.elapsedMs + "ms");
    return result;
  }
  async function finish() {
    await advance(s.remainingMs + 40);
    assert.equal(await page.locator("#stage").getAttribute("data-phase"), "finished");
    assert.equal(await page.locator("#result-score").textContent(), s.score.toLocaleString("en-US"));
  }
  return { s, advance, click, finish };
}

export async function post(page, handle) {
  await page.locator("#handle").fill(handle);
  await page.locator("#save-form button").click();
  await until(() => page.locator("#saved").isVisible(), "score posting");
}
