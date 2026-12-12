import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { offlineManifest } from "../scripts/offline.mjs";
import { manifest, revision } from "../docs/offline.js";
import { boothServer } from "../server.js";
import { boothAudio, comboTone } from "../docs/lib/audio.js";
import { createSession, tickSession, registerShot, getSessionSummary } from "../docs/lib/game-engine.js";

const server = boothServer();
let base;
test.before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/";
});
test.after(() => server.close());

test("the offline revision matches every shipped runtime file", async () => {
  const calculated = await offlineManifest();
  assert.ok(Object.keys(calculated.manifest).length >= 20);
  assert.deepEqual({ manifest, revision }, calculated, "Regenerate with npm run offline");
});

function externalUrls(source) {
  return (
    source
      .replaceAll("http://www.w3.org/2000/svg", "")
      .match(/https?:\/\/[^\s'")]+|(?:src|href|url)\s*[=(]\s*['"]?\/\/[^\s'")]+/gi) ?? []
  );
}

test("no runtime URL points to a CDN, third-party font, image or API", async () => {
  const files = [...Object.keys(manifest), "offline.js", "sw.js"].filter((name) =>
    /\.(js|css|html)$/.test(name),
  );
  assert.ok(files.length > 15);
  for (const file of files) {
    const source = await readFile(new URL("../docs/" + file, import.meta.url), "utf8");
    assert.deepEqual(externalUrls(source), [], file);
  }
  assert.equal(externalUrls('import "https://cdn.invalid/lib.js"').length, 1);
  assert.equal(externalUrls('url("//cdn.invalid/font.woff")').length, 1);
});

test("kiosk, TV and operator all resolve to the same offline entry document", async () => {
  for (const route of ["", "?mode=board", "?mode=operator", "?test=1"]) {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/html/);
    const html = await response.text();
    assert.match(html, /id="kiosk"/);
    assert.match(html, /id="broadcast"/);
    assert.match(html, /id="operator"/);
  }
});

test("the loopback origin serves hash-identical files with proper font MIME types", async () => {
  for (const [name, hash] of Object.entries(manifest)) {
    const response = await fetch(base + name);
    assert.equal(response.status, 200);
    if (/\.(woff2|ttf)$/.test(name)) assert.match(response.headers.get("content-type"), /^font\//);
    assert.equal(
      createHash("sha256")
        .update(new Uint8Array(await response.arrayBuffer()))
        .digest("hex"),
      hash,
    );
  }
});

test("the static server rejects unknown files and writes", async () => {
  assert.equal((await fetch(base + "server.js")).status, 404);
  assert.equal((await fetch(base + "package.json")).status, 404);
  assert.equal((await fetch(base, { method: "POST" })).status, 405);
  assert.equal((await fetch(base + "%zz")).status, 400);
});

test("production has no npm runtime dependencies", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.version, "2.0.0");
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
});

test("combo pitch climbs harmonically and stays within the designed octave range", () => {
  assert.ok(comboTone(3) > comboTone(1));
  assert.equal(comboTone(11), comboTone(1) * 2);
  assert.equal(comboTone(20_000), comboTone(1) * 4);
});

test("mute blocks audio initialisation and unavailable audio fails gracefully", () => {
  let attempts = 0;
  const audio = boothAudio(() => {
    attempts++;
    throw new Error("disabled");
  });
  audio.mute(true);
  audio.play("start");
  assert.equal(attempts, 0);
  audio.mute(false);
  assert.equal(audio.play("start"), false);
  assert.equal(attempts, 1);
});

test("100 simulated rounds finish with isolated traces, target queues and telemetry", () => {
  let hits = 0;
  for (let i = 0; i < 100; i++) {
    const s = createSession(["pro", "precision", "sprint"][i % 3], 0, i);
    assert.equal(s.trace.length, 0);
    assert.equal(s.hits + s.combo + s.overdriveMs + s.score, 0);
    for (let t = 230; t < s.durationMs; t += 465) {
      const target = tickSession(s, t).targets.find((item) => item.type !== "decoy");
      if (target) registerShot(s, target.x, target.y, t);
    }
    tickSession(s, s.durationMs);
    hits += getSessionSummary(s).hits;
    assert.equal(s.targets.length, 0);
    assert.equal(s.nextSpawnAtMs, Infinity);
    assert.equal(s.link, null);
    assert.equal(s.status, "finished");
  }
  assert.ok(hits > 8000);
});
