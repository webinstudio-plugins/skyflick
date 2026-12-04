import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  tickSession,
  registerShot,
  getSessionSummary,
  computeMultiplier,
} from "../docs/lib/game-engine.js";
import { loadLeaderboard, recordBoothScore, resetDailyLeaderboard } from "../docs/lib/leaderboard.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("SkyFlick spawns targets cleanly, scores bullseyes with combo multiplier, and records reaction ms", () => {
  let s = createSession("sprint", 1000);
  let seq = 0.45;
  const fixedRng = () => {
    seq = (seq + 0.19) % 0.95;
    return seq;
  };
  tickSession(s, 1100, 960, 540, fixedRng);
  assert.equal(s.targets.length, 3);

  const first = s.targets[0];
  const res = registerShot(s, first.x, first.y, 1340);
  assert.ok(res.outcome === "bullseye" || res.outcome === "apex");
  assert.ok(res.points >= 145);
  assert.equal(res.reactionMs, 240);
  assert.equal(s.hits, 1);
  assert.equal(s.combo, 1);
});

test("Decoy hit and missed click reset combo cleanly and deduct penalty without going below zero", () => {
  const s = createSession("sprint", 0);
  s.targets.push({ id: 1, type: "decoy", x: 300, y: 300, radius: 30, spawnedAtMs: 0, expiresAtMs: 2000, lifeMs: 2000 });
  s.score = 100;
  s.combo = 8;
  s.multiplier = computeMultiplier(8);
  assert.equal(s.multiplier, 3);

  const dec = registerShot(s, 300, 300, 250);
  assert.equal(dec.outcome, "decoy");
  assert.equal(s.combo, 0);
  assert.equal(s.multiplier, 1);
  assert.equal(s.score, 0);
  assert.equal(s.decoyHits, 1);

  const miss = registerShot(s, 50, 50, 400);
  assert.equal(miss.outcome, "miss");
  assert.equal(s.misses, 1);
});

test("Session finishes cleanly at durationMs and summarizes accuracy and rank tier", () => {
  const s = createSession("sprint", 0);
  s.targets.push({ id: 1, type: "core", x: 400, y: 250, radius: 34, spawnedAtMs: 0, expiresAtMs: 2500, lifeMs: 2500 });
  registerShot(s, 400, 250, 220);
  tickSession(s, 45_000, 960, 540);
  assert.equal(s.status, "finished");
  assert.equal(s.targets.length, 0);

  const summary = getSessionSummary(s);
  assert.equal(summary.accuracyPct, 100);
  assert.equal(summary.avgReactionMs, 220);
  assert.ok(summary.rank.tier.length > 0);
});

test("Offline booth leaderboard persists sorted top scores and resets cleanly for new event day", () => {
  const store = createMemoryStorage();
  const initial = loadLeaderboard(store);
  assert.equal(initial.length, 4);

  const { entries, placement } = recordBoothScore(
    { handle: "kiosk_ace", modeId: "sprint", score: 15200, accuracyPct: 96, avgReactionMs: 215, maxCombo: 32, rank: "RADIANT SKY" },
    store
  );
  assert.equal(placement, 1);
  assert.equal(entries[0].handle, "KIOSK_ACE");

  const reset = resetDailyLeaderboard(store);
  assert.equal(reset.length, 4);
  assert.equal(reset[0].handle, "C9_OXY");
});
