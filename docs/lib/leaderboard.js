import { localDay, verifyRun } from "./receipts.js";
import { computeRankTier } from "./rules.js";

export const PREFIX = "skyflick:v2:";
export const RUNS = PREFIX + "run:";
export const SIGNAL = PREFIX + "signal";
export const PREVIEW = PREFIX + "preview";
const CHANNEL = PREFIX + "booth";

// Fictional exhibition lineup. It has no receipts and never shares a ranking with players.
export const DEMO = [
  ["NOVA", 48650, 98, 314, 158, 35, "sprint"],
  ["JETSTREAM", 42840, 95, 327, 141, 33, "pro"],
  ["PIXEL", 36520, 99, 351, 179, 29, "sprint"],
  ["ECHO", 29340, 91, 382, 165, 27, "precision"],
  ["KAI", 24780, 88, 416, 206, 21, "sprint"],
  ["ORBIT", 18100, 85, 457, 194, 18, "pro"],
  ["MISTRAL", 15750, 84, 478, 231, 16, "sprint"],
  ["DUSK", 10980, 79, 519, 212, 13, "precision"],
  ["SWIFT", 8540, 77, 558, 256, 11, "pro"],
  ["ZEPHYR", 5340, 73, 645, 274, 9, "sprint"],
].map(([handle, score, accuracyPct, avgReactionMs, bestReactionMs, maxCombo, modeId], index) => ({
  id: "demo-" + index,
  handle,
  score,
  accuracyPct,
  avgReactionMs,
  bestReactionMs,
  maxCombo,
  modeId,
  kind: "demo",
  rank: computeRankTier({ score, accuracyPct, modeId }).tier,
}));

function accuracy(run) {
  return run.shotsFired ? run.hits / run.shotsFired : run.accuracyPct / 100;
}

export function compareRuns(a, b) {
  return (
    b.score - a.score ||
    accuracy(b) - accuracy(a) ||
    a.meanOffsetPx - b.meanOffsetPx ||
    a.avgReactionMs - b.avgReactionMs ||
    a.at.localeCompare(b.at) ||
    a.id.localeCompare(b.id)
  );
}

export function records(entries) {
  let fastest = null,
    accurate = null;
  for (const run of entries) {
    if (run.bestReactionMs > 0 && (!fastest || run.bestReactionMs < fastest.bestReactionMs)) fastest = run;
    if (accuracy(run) > 0 && (!accurate || accuracy(run) > accuracy(accurate))) accurate = run;
  }
  return { fastest, accurate };
}

export function browserStorage() {
  try {
    const storage = window.localStorage;
    const probe = PREFIX + "check";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    // Reads can still work when the quota is full.
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }
}

export function keysOf(storage, prefix) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

export function runKey(run) {
  return RUNS + run.day + ":" + run.id;
}

// A key per round avoids read-modify-write races between kiosks. Cache only unchanged bytes.
export function createLedger(storage) {
  const cache = new Map();

  async function read(day = localDay()) {
    const live = [],
      tests = [],
      invalid = [];
    const keys = storage ? keysOf(storage, RUNS + day + ":") : [];
    const present = new Set(keys);
    for (const key of cache.keys()) if (!present.has(key)) cache.delete(key);
    for (const key of keys) {
      const raw = storage.getItem(key);
      let record = cache.get(key);
      if (!record || record.raw !== raw) {
        let run = null;
        try {
          const value = JSON.parse(raw);
          if (runKey(value) === key && value.day === day && (await verifyRun(value))) run = value;
        } catch {
          /* Flag malformed data without discarding the original. */
        }
        record = { raw, run };
        cache.set(key, record);
      }
      if (!record.run) invalid.push(key);
      else if (record.run.kind === "test") tests.push(record.run);
      else live.push(record.run);
    }
    live.sort(compareRuns);
    tests.sort(compareRuns);
    const preview = storage?.getItem(PREVIEW);
    const demo = preview === "on" || (preview !== "off" && !live.length && !invalid.length);
    return { day, live, tests, invalid, demo, entries: demo ? DEMO : live };
  }

  async function add(run) {
    if (!storage) throw new Error("Storage is unavailable");
    if (!(await verifyRun(run))) throw new Error("Receipt verification failed");
    const key = runKey(run);
    if (storage.getItem(key) !== null) throw new Error("Already posted");
    const previous = await read(run.day);
    storage.setItem(key, JSON.stringify(run));
    if (run.kind === "live" && storage.getItem(PREVIEW) === "on") storage.removeItem(PREVIEW);
    const current = await read(run.day);
    const list = run.kind === "test" ? current.tests : current.live;
    return {
      ...current,
      placement: list.findIndex((entry) => entry.id === run.id) + 1,
      high: run.kind === "live" && run.score > (previous.live[0]?.score ?? 0),
    };
  }

  async function clearTests(day = localDay()) {
    const { tests } = await read(day);
    for (const run of tests) storage.removeItem(runKey(run));
    return tests.length;
  }

  function preview(on) {
    storage.setItem(PREVIEW, on ? "on" : "off");
  }

  return { read, add, clearTests, preview };
}

// Both transports carry the same ID. Use storage events for a browser without a channel.
// Scores are always re-read from the local ledger, never trusted from a message.
export function connectBooth(onUpdate, storage, host = window) {
  const seen = new Set();
  let channel;
  function deliver(signal) {
    if (!signal?.id || seen.has(signal.id) || typeof signal.type !== "string") return;
    seen.add(signal.id);
    if (seen.size > 64) seen.delete(seen.values().next().value);
    onUpdate(signal);
  }
  function onStorage(event) {
    if (event.key === SIGNAL && event.newValue) {
      try {
        deliver(JSON.parse(event.newValue));
      } catch {
        /* Ignore malformed messages. */
      }
    } else if (event.key === null || event.key?.startsWith(RUNS) || event.key === PREVIEW) {
      onUpdate({ type: "refresh" });
    }
  }
  try {
    channel = new host.BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => deliver(event.data);
  } catch {
    /* The storage listener below also works by itself. */
  }
  host.addEventListener("storage", onStorage);

  return {
    send(message) {
      const signal = { ...message, id: crypto.randomUUID(), sentAt: Date.now() };
      channel?.postMessage(signal);
      try {
        storage?.setItem(SIGNAL, JSON.stringify(signal));
      } catch {
        /* Channel still active. */
      }
    },
    latest() {
      try {
        return JSON.parse(storage?.getItem(SIGNAL) || "null");
      } catch {
        return null;
      }
    },
    close() {
      host.removeEventListener("storage", onStorage);
      channel?.close();
    },
  };
}
