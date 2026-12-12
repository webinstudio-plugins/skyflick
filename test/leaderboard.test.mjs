import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createSession, registerShot, tickSession } from "../docs/lib/game-engine.js";
import {
  canonical,
  checksum,
  cleanHandle,
  createRun,
  dailyCsv,
  generateBoothKey,
  localDay,
  publicKeyHex,
  signExport,
  verifyExport,
  verifyRun,
} from "../docs/lib/receipts.js";
import {
  compareRuns,
  connectBooth,
  createLedger,
  DEMO,
  PREVIEW,
  records,
  runKey,
  RUNS,
  SIGNAL,
} from "../docs/lib/leaderboard.js";

class Memory {
  data = new Map();
  get length() {
    return this.data.size;
  }
  key(n) {
    return [...this.data.keys()][n];
  }
  getItem(key) {
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    this.data.set(key, String(value));
  }
  removeItem(key) {
    this.data.delete(key);
  }
}

const date = new Date(2026, 11, 4, 13, 22, 45);
const day = localDay(date);

function round(id = "abc", hits = 8, testRun = false, time = date) {
  const s = createSession("sprint", 9000, 916);
  for (let i = 0; i < hits; i++) {
    const now = 9300 + 510 * i;
    const orb = tickSession(s, now).targets.find((t) => t.type !== "decoy");
    if (orb) registerShot(s, orb.x + (i % 6), orb.y, now);
  }
  tickSession(s, 54000);
  return createRun(s, { handle: "skY " + id, id, date: time, test: testRun });
}

test("local booth dates roll over at local midnight", () => {
  assert.equal(localDay(new Date(2026, 11, 4, 23, 59)), "2026-12-04");
  assert.equal(localDay(new Date(2026, 11, 5, 0, 0)), "2026-12-05");
});

test("handles are bounded, stripped of markup and safe as spreadsheet fields", () => {
  assert.equal(cleanHandle("   sky   ace_7  "), "SKY ACE_7");
  assert.equal(cleanHandle(" <>& "), "PLAYER");
  assert.equal(cleanHandle("-=+@test"), "TEST");
  assert.equal(cleanHandle("abcdefgh123456789"), "ABCDEFGH123456");
});

test("canonical encoding is stable across nested key order", async () => {
  const a = { b: [1, "two", { y: 1, a: 0 }], a: true };
  const b = { a: true, b: [1, "two", { a: 0, y: 1 }] };
  assert.equal(canonical(a), canonical(b));
  assert.equal(await checksum(a), createHash("sha256").update(canonical(b)).digest("hex"));
});

test("identical runs and metadata produce one deterministic SHA-256 receipt", async () => {
  const [a, b] = await Promise.all([round(), round()]);
  assert.equal(a.receipt, b.receipt);
  assert.match(a.receipt, /^[a-f0-9]{64}$/);
  assert.ok(await verifyRun(a));
});

test("an unfinished round cannot issue a receipt", async () => {
  await assert.rejects(createRun(createSession(), { handle: "A" }), /completed/);
});

test("score, alias, timestamp, seed and trace edits invalidate a receipt", async () => {
  const run = await round();
  for (const patch of [
    { score: 999000 },
    { handle: "ACE" },
    { at: date.toString() },
    { seed: 123 },
    { trace: [] },
  ]) {
    assert.equal(await verifyRun({ ...run, ...patch }), false);
  }
});

test("replay rejects an invented score even with an updated hash", async () => {
  const data = await round();
  delete data.receipt;
  data.score++;
  assert.equal(await verifyRun({ ...data, receipt: await checksum(data) }), false);
});

test("non-monotone click times are rejected even with an updated hash", async () => {
  const data = await round();
  delete data.receipt;
  data.trace.reverse();
  assert.equal(await verifyRun({ ...data, receipt: await checksum(data) }), false);
});

test("the first real entry replaces the preview and marks a high score", async () => {
  const ledger = createLedger(new Memory());
  assert.equal((await ledger.read(day)).entries.length, 10);
  const saved = await ledger.add(await round());
  assert.ok(saved.high);
  assert.equal(saved.placement, 1);
  assert.equal(saved.entries.length, 1);
  assert.equal(saved.entries[0].handle, "SKY ABC");
});

test("daily rows are sorted by score and not truncated to the TV top 10", async () => {
  const storage = new Memory(),
    ledger = createLedger(storage);
  for (let i = 12; i > 0; i--) await ledger.add(await round("a" + i, i));
  const { live } = await createLedger(storage).read(day);
  assert.equal(live.length, 12);
  assert.equal(live[0].id, "a12");
  assert.equal(live.at(-1).id, "a1");
  assert.equal(live.slice(0, 10).length, 10);
});

test("ties break by accuracy, center offset, reaction, then earlier completion", () => {
  const a = { id: "a", score: 5000, accuracyPct: 91, meanOffsetPx: 9, avgReactionMs: 301, at: "13:30" };
  for (const patch of [{ accuracyPct: 94 }, { meanOffsetPx: 8 }, { avgReactionMs: 288 }, { at: "13:29" }]) {
    assert.ok(compareRuns(a, { ...a, ...patch }) > 0);
  }
});

test("record holders can come from outside the top 10 and exclude no-hit values", () => {
  const extra = { score: 300, bestReactionMs: 130, accuracyPct: 100 };
  const top = records([...DEMO, extra, { bestReactionMs: 0, accuracyPct: 0 }]);
  assert.equal(top.fastest, extra);
  assert.equal(top.accurate, extra);
  assert.deepEqual(records([]), { fastest: null, accurate: null });
});

test("daily accuracy uses the raw hit ratio when displayed percentages are tied", () => {
  const leader = { score: 51000, hits: 90, shotsFired: 100, accuracyPct: 90 };
  const better = { score: 48000, hits: 94, shotsFired: 104, accuracyPct: 90 };
  assert.equal(records([leader, better]).accurate, better);
  assert.ok(compareRuns(leader, { ...better, score: leader.score }) > 0);
});

test("new-day ranking is isolated and the previous day remains readable", async () => {
  const db = createLedger(new Memory());
  await db.add(await round());
  const tomorrow = new Date(2026, 11, 5);
  assert.equal((await db.read(localDay(tomorrow))).live.length, 0);
  await db.add(await round("def", 3, false, tomorrow));
  assert.equal((await db.read(day)).live[0].id, "abc");
});

test("test rounds are separate and clearing them cannot reset live or prior-day scores", async () => {
  const db = createLedger(new Memory());
  await db.add(await round());
  await db.add(await round("x", 15, true));
  await db.add(await round("y", 3, true, new Date(2026, 11, 5)));
  assert.equal((await db.read(day)).entries[0].id, "abc");
  assert.equal(await db.clearTests(day), 1);
  const current = await db.read(day);
  assert.equal(current.live.length, 1);
  assert.equal(current.tests.length, 0);
  assert.equal((await db.read("2026-12-05")).tests.length, 1);
});

test("preview on and off preserves the real ledger", async () => {
  const storage = new Memory();
  const db = createLedger(storage);
  db.preview(false);
  assert.deepEqual((await db.read(day)).entries, []);
  await db.add(await round());
  db.preview(true);
  assert.equal((await db.read(day)).entries[0].kind, "demo");
  db.preview(false);
  assert.equal((await db.read(day)).entries[0].id, "abc");
  db.preview(true);
  await db.add(await round("xyz", 2));
  assert.equal(storage.getItem(PREVIEW), null);
  assert.equal((await db.read(day)).entries.length, 2);
});

test("a duplicate receipt cannot overwrite a saved run", async () => {
  const db = createLedger(new Memory());
  const run = await round();
  await db.add(run);
  await assert.rejects(db.add(run), /Already posted/);
});

test("tampering after a cached read quarantines only the changed record", async () => {
  const store = new Memory(),
    db = createLedger(store);
  const run = await round();
  await db.add(run);
  await db.add(await round("xyz", 5));
  store.setItem(runKey(run), JSON.stringify({ ...run, score: 600000 }));
  store.setItem(RUNS + day + ":broken", "{bad json");
  const view = await db.read(day);
  assert.equal(view.invalid.length, 2);
  assert.equal(view.entries.length, 1);
  assert.equal(view.entries[0].id, "xyz");
});

test("denied storage and quota errors cannot report a successful save", async () => {
  const run = await round();
  await assert.rejects(createLedger(null).add(run), /Storage/);
  const storage = new Memory();
  storage.setItem = () => {
    throw new Error("Quota");
  };
  await assert.rejects(createLedger(storage).add(run), /Quota/);
});

test("daily CSV includes a row for every run and quotes unsafe leading characters", async () => {
  const run = await round();
  const csv = dailyCsv([run, { ...run, handle: "=A1" }]);
  assert.ok(csv.includes(run.receipt));
  assert.ok(csv.includes("'=A1"));
  assert.equal(csv.trim().split("\r\n").length, 3);
});

test("the non-exportable private key signs a verifiable daily file", async () => {
  const key = await generateBoothKey();
  assert.equal(key.privateKey.extractable, false);
  const file = await signExport(day, [await round()], key, date);
  assert.equal(file.publicKey, await publicKeyHex(key));
  assert.ok(await verifyExport(JSON.parse(JSON.stringify(file))));
  assert.ok(!JSON.stringify(file).includes("privateKey"));
});

test("a changed export or substituted signing key fails verification", async () => {
  const file = await signExport(day, [await round()], await generateBoothKey());
  assert.equal(await verifyExport({ ...file, runs: [] }), false);
  assert.equal(await verifyExport({ ...file, signature: "oops" }), false);
  assert.equal(
    await verifyExport({ ...file, publicKey: await publicKeyHex(await generateBoothKey()) }),
    false,
  );
});

test("signed files still reject a mixed day or test run", async () => {
  const key = await generateBoothKey();
  assert.equal(await verifyExport(await signExport("2026-12-06", [await round()], key)), false);
  assert.equal(await verifyExport(await signExport(day, [await round("abc", 1, true)], key)), false);
});

function booth(channel = true) {
  const host = new EventTarget(),
    storage = new Memory();
  const clients = new Set(),
    received = [];
  if (channel)
    host.BroadcastChannel = class {
      constructor() {
        clients.add(this);
      }
      postMessage(data) {
        for (const client of clients) if (client !== this) client.onmessage({ data });
      }
      close() {
        clients.delete(this);
      }
    };
  const kiosk = connectBooth(() => {}, storage, host);
  const tv = connectBooth((e) => received.push(e), storage, host);
  function notify(key = SIGNAL) {
    host.dispatchEvent(Object.assign(new Event("storage"), { key, newValue: storage.getItem(key) }));
  }
  return { kiosk, tv, storage, clients, received, notify };
}

test("channel delivery is immediate and simultaneous storage delivery is deduplicated", () => {
  const { kiosk, received, notify } = booth();
  kiosk.send({ type: "playing", modeId: "sprint" });
  assert.equal(received.length, 1);
  notify();
  assert.equal(received.length, 1);
  assert.equal(received[0].modeId, "sprint");
});

test("storage events carry new high score notices without BroadcastChannel", () => {
  const { kiosk, tv, received, notify } = booth(false);
  kiosk.send({ type: "posted", high: true });
  assert.equal(received.length, 0);
  notify();
  assert.ok(received[0].high);
  assert.deepEqual(tv.latest(), received[0]);
});

test("unrelated tabs and malformed messages have no effect", () => {
  const { notify, storage, received } = booth(false);
  storage.setItem(SIGNAL, "{");
  notify();
  notify("elsewhere");
  assert.equal(received.length, 0);
  notify(RUNS + day + ":x");
  assert.equal(received[0].type, "refresh");
});

test("teardown closes the channel and removes the storage listener", () => {
  const { kiosk, tv, received, notify, clients } = booth();
  tv.close();
  kiosk.send({ type: "playing" });
  notify();
  assert.equal(received.length, 0);
  kiosk.close();
  assert.equal(clients.size, 0);
});
