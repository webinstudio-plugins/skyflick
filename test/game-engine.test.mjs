import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  tickSession,
  registerShot,
  getSessionSummary,
  computeMultiplier,
  computeRankTier,
  percent,
  seededRandom,
  spawnTarget,
  GAME_MODES,
} from "../docs/lib/game-engine.js";
import { BULLSEYE, difficulty, HEIGHT, LINK_MS, WIDTH } from "../docs/lib/rules.js";
import { hitIndex, occupiedSlots } from "../docs/lib/targets.js";
import { replay } from "../docs/lib/receipts.js";

function empty(mode = "sprint") {
  const session = createSession(mode);
  session.nextSpawnAtMs = Infinity;
  return session;
}

function add(s, type = "core", x = 100, lifeMs = 2000) {
  const t = {
    id: s.nextTargetId++,
    type,
    x,
    y: 120,
    radius: 30,
    lifeMs,
    spawnedAtMs: s.clockMs,
    expiresAtMs: s.clockMs + lifeMs,
  };
  s.targets.push(t);
  return t;
}

function shoot(s, t, delay = 120, dx = 0, dy = 0) {
  return registerShot(s, t.x + dx, t.y + dy, s.clockMs + delay);
}

function pair(s) {
  const first = add(s, "chain");
  const second = add(s, "chain", 260);
  first.pairId = second.pairId = first.id;
  return [first, second];
}

for (const [mode, duration] of [
  ["sprint", 45000],
  ["pro", 60000],
  ["precision", 30000],
]) {
  test(mode + " has an exact deadline relative to its start", () => {
    const s = createSession(mode, 967);
    tickSession(s, 967 + duration - 1);
    assert.equal(s.status, "running");
    assert.equal(s.remainingMs, 1);
    assert.equal(registerShot(s, 50, 50, 967 + duration).outcome, "ignored");
    assert.equal(s.status, "finished");
    assert.equal(s.remainingMs, 0);
    assert.equal(s.targets.length, 0);
    assert.equal(s.shotsFired, 0);
  });

  test(mode + " keeps targets separated, in view and within the supply cap", () => {
    for (const seed of [0, 1, 58, 7917, 0xffffffff]) {
      const s = createSession(mode, 0, seed);
      for (let at = 0; at < duration; at += 53) {
        tickSession(s, at);
        assert.ok(occupiedSlots(s.targets) <= GAME_MODES[mode].slots + Number(s.surge));
        assert.ok(s.targets.filter((t) => t.type === "decoy").length <= 1);
        s.targets.forEach((t, i) => {
          assert.ok(t.x >= t.radius && t.x <= WIDTH - t.radius);
          assert.ok(t.y >= t.radius && t.y <= HEIGHT - t.radius);
          for (const u of s.targets.slice(i + 1)) {
            assert.ok(Math.hypot(t.x - u.x, t.y - u.y) >= t.radius + u.radius + 30);
          }
        });
      }
    }
  });

  test(mode + " replays identically with no intermediate animation frames", () => {
    const session = createSession(mode, 1032, 344);
    for (let t = 0; t < duration; t += 17) {
      tickSession(session, 1032 + t);
      if (t % 391 === 0 && session.targets.length) shoot(session, session.targets[0], 0, 6, -2);
    }
    tickSession(session, 1032 + duration);
    assert.ok(session.hits > 20);
    assert.deepEqual(getSessionSummary(session), getSessionSummary(replay(session)));
  });
}

test("Sky Sprint is the safe default, including inherited property names", () => {
  for (const id of [undefined, "constructor", "unknown"]) assert.equal(createSession(id).modeId, "sprint");
});

test("seeded generation is repeatable with seed zero and varies across seeds", () => {
  const roll = (seed) => Array.from({ length: 50 }, seededRandom(seed));
  assert.deepEqual(roll(0), roll(0));
  assert.notDeepEqual(roll(1), roll(0));
  assert.ok(roll(3).every((n) => n >= 0 && n < 1));
});

test("the opening wave has a core and supplies three sprint slots", () => {
  const s = tickSession(createSession(), 0);
  assert.equal(occupiedSlots(s.targets), 3);
  assert.equal(s.targets[0].type, "core");
});

test("a cramped arena fails placement without overlap or an infinite loop", () => {
  const s = tickSession(createSession(), 1000, 32, 32);
  assert.equal(s.targets.length, 0);
  assert.equal(s.elapsedMs, 1000);
});

test("repeated placement collisions never add a partially spawned pair", () => {
  const s = empty();
  assert.ok(spawnTarget(s, WIDTH, HEIGHT, 0, () => 0.5, "core"));
  assert.equal(
    spawnTarget(s, WIDTH, HEIGHT, 0, () => 0.5, "chain"),
    null,
  );
  assert.equal(s.targets.length, 1);
});

test("a core scores 100 on its inclusive rim", () => {
  const s = empty();
  assert.equal(shoot(s, add(s), 200, 30).points, 100);
});

test("a bullseye scores exactly 150 and logs reaction time without a speed bonus", () => {
  const s = empty();
  const hit = shoot(s, add(s), 178);
  assert.equal(hit.outcome, "bullseye");
  assert.equal(hit.points, 150);
  assert.equal(hit.reactionMs, 178);
  assert.equal(hit.label, "BULLSEYE +150");
});

test("the bullseye boundary includes exactly 40 percent of radius", () => {
  const s = empty();
  assert.equal(shoot(s, add(s), 10, 30 * BULLSEYE).points, 150);
  assert.equal(shoot(s, add(s), 10, 30 * BULLSEYE + 0.01).points, 100);
});

test("one hundredth of a pixel outside the rim misses", () => {
  const s = empty();
  assert.equal(shoot(s, add(s), 10, 30.01).outcome, "miss");
  assert.equal(s.targets.length, 1);
});

test("a target cannot score twice in the same frame", () => {
  const s = empty();
  const t = add(s);
  shoot(s, t);
  assert.equal(shoot(s, t, 0).outcome, "miss");
  assert.equal(s.hits, 1);
});

test("a target expires before an input at its exact deadline", () => {
  const s = empty();
  assert.equal(shoot(s, add(s), 2000).outcome, "miss");
  assert.equal(s.expiredGood, 1);
});

test("a near-boundary target one millisecond before expiry still counts", () => {
  const s = empty();
  assert.equal(shoot(s, add(s), 1999).reactionMs, 1999);
});

test("outside, malformed and pre-start events do not touch the trace", () => {
  const s = createSession("pro", 700);
  for (const args of [
    [-1, 2, 800],
    [1, HEIGHT + 1, 800],
    [2, 2, 500],
    [NaN, 2, 710],
    [2, 3, Infinity],
  ]) {
    assert.equal(registerShot(s, ...args).outcome, "ignored");
  }
  assert.deepEqual(s.trace, []);
});

test("a delayed tick cannot run time backwards", () => {
  const s = tickSession(createSession(), 600);
  tickSession(s, 300);
  assert.equal(s.elapsedMs, 600);
});

test("a Dasher has nonzero velocity and scores 240 at its new position", () => {
  const s = empty();
  const t = spawnTarget(s, WIDTH, HEIGHT, 0, s.rng, "apex");
  const { x, y } = t;
  tickSession(s, 700);
  assert.ok(Math.hypot(x - t.x, y - t.y) > t.radius);
  assert.equal(registerShot(s, x, y, 700).outcome, "miss");
  assert.equal(shoot(s, t, 0).points, 240);
  assert.equal(s.apexHits, 1);
});

test("Chain Pulse places two distinct linked orbs in one supply slot", () => {
  const s = empty();
  spawnTarget(s, WIDTH, HEIGHT, 0, s.rng, "chain");
  assert.equal(s.targets.length, 2);
  const [a, b] = s.targets;
  assert.notEqual(a.id, b.id);
  assert.equal(a.pairId, b.pairId);
  assert.equal(occupiedSlots(s.targets), 1);
});

test("two quick taps earn 160 then 160 + 120, also in reverse order", () => {
  for (const reversed of [true, false]) {
    const s = empty();
    const [a, b] = reversed ? pair(s).reverse() : pair(s);
    assert.equal(shoot(s, a).points, 160);
    assert.equal(shoot(s, b, LINK_MS).points, 280);
    assert.equal(s.links, 1);
    assert.equal(s.chainHits, 2);
    assert.equal(s.link, null);
  }
});

test("a slow second tap retains the base score only", () => {
  const s = empty();
  const [a, b] = pair(s);
  shoot(s, a);
  assert.equal(shoot(s, b, LINK_MS + 1).points, 160);
  assert.equal(s.links, 0);
});

test("an intervening miss breaks a link", () => {
  const s = empty();
  const [a, b] = pair(s);
  shoot(s, a);
  registerShot(s, 0, 0, 150);
  assert.equal(shoot(s, b).linked, false);
});

test("an unrelated hit also breaks a link", () => {
  const s = empty();
  const [a, b] = pair(s);
  shoot(s, a);
  shoot(s, add(s));
  assert.equal(shoot(s, b).linked, false);
});

test("the decoy uses diamond geometry including tips and excluding corners", () => {
  const s = empty();
  add(s, "decoy");
  assert.equal(hitIndex(s.targets, 115, 135), 0);
  assert.equal(hitIndex(s.targets, 116, 136), -1);
  assert.equal(hitIndex(s.targets, 100, 90), 0);
});

test("hazard deducts 150 unmultiplied and drops the streak", () => {
  const s = empty();
  s.combo = 8;
  s.multiplier = computeMultiplier(8);
  s.score = 200;
  assert.equal(shoot(s, add(s, "decoy")).points, -150);
  assert.equal(s.score, 50);
  assert.equal(s.combo, 0);
  assert.equal(s.multiplier, 1);
  assert.equal(s.decoyHits, 1);
  assert.equal(s.hits, 0);
});

test("penalties have a zero floor", () => {
  const s = empty();
  s.score = 100;
  shoot(s, add(s, "decoy"));
  registerShot(s, 10, 10, 140);
  assert.equal(s.score, 0);
  assert.equal(s.misses, 1);
});

test("only an expired positive target breaks a streak", () => {
  const s = empty();
  add(s, "decoy", 100, 70);
  add(s, "core", 300, 90);
  s.combo = 3;
  tickSession(s, 80);
  assert.equal(s.combo, 3);
  assert.equal(s.lostAtMs, null);
  tickSession(s, 95);
  assert.equal(s.combo, 0);
  assert.equal(s.expiredGood, 1);
  assert.equal(s.lostAtMs, 90);
});

test("the next hit, miss or hazard clears stale expiry feedback", () => {
  for (const outcome of ["bullseye", "miss", "decoy"]) {
    const s = empty();
    s.combo = 3;
    add(s, "core", 100, 70);
    if (outcome !== "miss") add(s, outcome === "decoy" ? "decoy" : "core", 300);
    tickSession(s, 80);
    assert.equal(s.lostAtMs, 70);
    assert.equal(registerShot(s, 300, 120, 90).outcome, outcome);
    assert.equal(s.lostAtMs, null);
    assert.equal(s.combo, outcome === "bullseye" ? 1 : 0);
  }
});

test("waiting at zero streak does not announce a streak loss", () => {
  const s = tickSession(createSession(), 12000);
  assert.ok(s.expiredGood > 0);
  assert.equal(s.lostAtMs, null);
});

test("combo steps occur on the scoring hit at 3, 7, 12 and 20", () => {
  assert.deepEqual(
    [0, 2, 3, 6, 7, 11, 12, 19, 20, 120].map(computeMultiplier),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
  );
  const s = empty();
  s.combo = 6;
  assert.equal(shoot(s, add(s)).points, 450);
});

test("Overdrive fires once on entering x5 and integrates elapsed milliseconds until a miss", () => {
  const s = empty("pro");
  s.combo = 19;
  const first = shoot(s, add(s), 25);
  assert.equal(first.points, 750);
  assert.equal(first.overdrive, true);
  assert.equal(shoot(s, add(s), 25).overdrive, false);
  registerShot(s, 0, 0, 95);
  tickSession(s, 5000);
  assert.equal(s.overdriveMs, 70);
  assert.equal(s.maxCombo, 21);
});

test("Overdrive time stops at target expiry across a long frame", () => {
  const s = empty();
  s.multiplier = 5;
  add(s, "core", 100, 200);
  tickSession(s, 500);
  assert.equal(s.overdriveMs, 200);
});

test("SKY SURGE starts at precisely 10 seconds left and ends at zero", () => {
  const s = createSession();
  tickSession(s, 34999);
  assert.equal(s.surge, false);
  const before = difficulty(s);
  tickSession(s, 35000);
  assert.equal(s.surge, true);
  assert.equal(difficulty(s).slots, before.slots + 1);
  assert.ok(difficulty(s).cadence < before.cadence);
  tickSession(s, 45000);
  assert.equal(s.surge, false);
});

test("surge belongs to Sky Sprint only", () => {
  for (const id of ["pro", "precision"]) {
    const s = createSession(id);
    tickSession(s, s.durationMs - 200);
    assert.equal(s.surge, false);
  }
});

test("Pro Flick has smaller targets even before adaptation", () => {
  assert.ok(
    tickSession(createSession("pro"), 0).targets[0].radius <
      tickSession(createSession(), 0).targets[0].radius,
  );
});

test("fast actual reactions increase Pro speed and tighten future hitboxes", () => {
  const quick = empty("pro"),
    slow = empty("pro");
  shoot(quick, add(quick), 200);
  shoot(slow, add(slow), 940);
  tickSession(quick, 940);
  const a = difficulty(quick),
    b = difficulty(slow);
  assert.ok(a.life < b.life && a.velocity > b.velocity && a.radiusScale < b.radiusScale);
});

test("a sprint player is not penalised for a quick reaction", () => {
  const s = empty();
  const pace = difficulty(s);
  s.reactionEmaMs = 185;
  assert.deepEqual(difficulty(s), pace);
});

test("Precision Drill rewards only center streaks and keeps a static field", () => {
  const s = empty("precision");
  shoot(s, add(s), 50);
  shoot(s, add(s), 50);
  assert.equal(s.combo, 2);
  assert.equal(shoot(s, add(s), 50, 20).points, 100);
  assert.equal(s.combo, 0);
  for (let at = 500; at < 30000; at += 83) {
    tickSession(s, at);
    assert.ok(s.targets.every((t) => ["core", "decoy"].includes(t.type)));
  }
});

test("a high-volume round with a miss can never display perfect aim", () => {
  assert.equal(percent(302, 303), 99.7);
  assert.equal(percent(302, 302), 100);
  assert.equal(percent(0, 0), 0);
  assert.ok(percent(1, 60000) > 0);
});

test("Precision Drill explains a score that did not extend the streak", () => {
  const s = empty("precision");
  shoot(s, add(s));
  const hit = shoot(s, add(s), 200, 22);
  assert.equal(hit.label, "OFF CENTER +100");
  assert.equal(s.combo, 0);
  assert.equal(getSessionSummary(s).accuracyPct, 100);
});

test("an empty run never produces NaN telemetry", () => {
  const summary = getSessionSummary(createSession());
  for (const key of [
    "accuracyPct",
    "avgReactionMs",
    "bestReactionMs",
    "medianReactionMs",
    "bullseyePct",
    "meanOffsetPx",
    "overdrivePct",
  ]) {
    assert.equal(summary[key], 0);
  }
  assert.deepEqual(summary.scatter, []);
});

test("reaction mean, median and best use only hits, including even-sample interpolation", () => {
  const s = empty();
  for (const n of [92, 227, 165, 308]) {
    s.nextSpawnAtMs = Infinity;
    shoot(s, add(s), n);
  }
  registerShot(s, 1, 1, s.clockMs + 20);
  const summary = getSessionSummary(s);
  assert.equal(summary.avgReactionMs, 198);
  assert.equal(summary.medianReactionMs, 196);
  assert.equal(summary.bestReactionMs, 92);
  assert.equal(summary.accuracyPct, 80);
});

test("median for an odd sample is the middle value after sorting", () => {
  const s = empty();
  s.reactionSamplesMs = [400, 95, 182];
  assert.equal(getSessionSummary(s).medianReactionMs, 182);
  assert.deepEqual(s.reactionSamplesMs, [400, 95, 182]);
});

test("signed hit scatter, Euclidean mean and bullseye denominator distinguish shots from hits", () => {
  const s = empty();
  shoot(s, add(s), 20, -3, 4);
  shoot(s, add(s), 20, 12, -16);
  shoot(s, add(s, "decoy"), 20);
  registerShot(s, 0, 0, 65);
  const stats = getSessionSummary(s);
  assert.equal(stats.accuracyPct, 50);
  assert.equal(stats.bullseyePct, 50);
  assert.equal(stats.meanOffsetPx, 12.5);
  assert.deepEqual(stats.scatter, [
    { dx: -3, dy: 4, bullseye: true },
    { dx: 12, dy: -16, bullseye: false },
  ]);
});

test("all five rank tiers have reachable thresholds", () => {
  assert.deepEqual(
    [0, 2500, 6500, 12000, 18000].map((score) => computeRankTier({ score, accuracyPct: 95 }).tier),
    ["ROOKIE", "CONTENDER", "VANGUARD", "STRATOSPHERE", "SKY APEX"],
  );
});

test("accuracy and hazard discipline gate the top ranks", () => {
  assert.equal(computeRankTier({ score: 90000, accuracyPct: 65 }).tier, "CONTENDER");
  assert.equal(
    computeRankTier({ score: 90000, accuracyPct: 99, modeId: "precision", decoyHits: 1 }).tier,
    "STRATOSPHERE",
  );
});
