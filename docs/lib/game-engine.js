import {
  BULLSEYE,
  computeMultiplier,
  computeRankTier,
  difficulty,
  GAME_MODES,
  HEIGHT,
  LINK_MS,
  seededRandom,
  SURGE_MS,
  TARGET_TYPES,
  WIDTH,
} from "./rules.js";
import { hitIndex, moveTargets, occupiedSlots, spawnTarget } from "./targets.js";

export { GAME_MODES, TARGET_TYPES, computeMultiplier, computeRankTier, seededRandom, spawnTarget };

export function createSession(modeId = "sprint", nowMs = 0, seed = 1) {
  const mode = Object.hasOwn(GAME_MODES, modeId) ? GAME_MODES[modeId] : GAME_MODES.sprint;
  const startedAtMs = Math.round(nowMs);
  return {
    modeId: mode.id,
    durationMs: mode.durationMs,
    seed: seed >>> 0,
    rng: seededRandom(seed),
    startedAtMs,
    clockMs: startedAtMs,
    elapsedMs: 0,
    remainingMs: mode.durationMs,
    status: "running",
    surge: false,
    overdriveMs: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    multiplier: 1,
    shotsFired: 0,
    hits: 0,
    bullseyes: 0,
    apexHits: 0,
    chainHits: 0,
    links: 0,
    decoyHits: 0,
    misses: 0,
    expiredGood: 0,
    reactionSamplesMs: [],
    reactionEmaMs: null,
    offsets: [],
    trace: [],
    targets: [],
    nextTargetId: 1,
    nextSpawnAtMs: startedAtMs,
    link: null,
    lastFeedback: null,
    lostAtMs: null,
    width: WIDTH,
    height: HEIGHT,
  };
}

function breakCombo(s) {
  s.combo = 0;
  s.multiplier = 1;
  s.link = null;
}

function queueSupply(s) {
  const pace = difficulty(s);
  if (occupiedSlots(s.targets) >= pace.slots) return;
  const gap = s.targets.some((t) => t.type !== "decoy") ? pace.cadence : 90;
  s.nextSpawnAtMs = Math.min(s.nextSpawnAtMs, s.clockMs + gap);
}

function advanceClock(s, at) {
  if (s.multiplier === 5) s.overdriveMs += at - s.clockMs;
  s.clockMs = at;
  s.elapsedMs = at - s.startedAtMs;
  s.remainingMs = s.durationMs - s.elapsedMs;
  if (s.remainingMs === 0) {
    s.status = "finished";
    s.surge = false;
    s.link = null;
    s.targets.length = 0;
    s.nextSpawnAtMs = Infinity;
    return;
  }
  if (s.link && at > s.link.until) s.link = null;
  for (let i = s.targets.length - 1; i >= 0; i--) {
    const target = s.targets[i];
    if (target.expiresAtMs > at) continue;
    s.targets.splice(i, 1);
    if (target.type !== "decoy") {
      s.expiredGood++;
      if (s.combo > 0) s.lostAtMs = at;
      breakCombo(s);
    }
    queueSupply(s);
  }
  moveTargets(s.targets, at);
}

// Jump between simulation events. Replay needs only seed + shots, even if a tab missed frames.
export function tickSession(s, nowMs, width = s.width, height = s.height, rng = s.rng) {
  if (s.status !== "running" || !Number.isFinite(nowMs)) return s;
  s.width = width;
  s.height = height;
  const end = s.startedAtMs + s.durationMs;
  const until = Math.min(end, Math.max(s.clockMs, Math.round(nowMs)));
  while (true) {
    const surgeAt = s.modeId === "sprint" && !s.surge ? end - SURGE_MS : Infinity;
    let at = Math.min(s.nextSpawnAtMs, surgeAt, until);
    for (const target of s.targets) at = Math.min(at, target.expiresAtMs);
    advanceClock(s, at);
    if (s.status === "finished") break;
    if (at === surgeAt) {
      s.surge = true;
      s.nextSpawnAtMs = at;
    }
    if (at === s.nextSpawnAtMs) {
      const slots = difficulty(s).slots;
      const opening = at === s.startedAtMs;
      s.nextSpawnAtMs = Infinity;
      while (occupiedSlots(s.targets) < slots) {
        const target = spawnTarget(s, width, height, at, rng);
        if (!target || !opening) break;
      }
      queueSupply(s);
    }
    if (at === until) break;
  }
  return s;
}

function penalty(s, x, y, hazard) {
  const points = hazard ? TARGET_TYPES.decoy.basePoints : -25;
  breakCombo(s);
  if (hazard) s.decoyHits++;
  else s.misses++;
  s.score = Math.max(0, s.score + points);
  return {
    outcome: hazard ? "decoy" : "miss",
    points,
    x,
    y,
    atMs: s.clockMs,
    label: hazard ? "HAZARD −150" : "MISS −25",
  };
}

function reward(s, target, x, y) {
  const { type, radius, pairId } = target;
  const dx = x - target.x,
    dy = y - target.y;
  const distance = Math.hypot(dx, dy);
  const bullseye = distance <= radius * BULLSEYE;
  const reactionMs = s.clockMs - target.spawnedAtMs;
  s.reactionSamplesMs.push(reactionMs);
  s.offsets.push({ dx, dy, distance, radius, bullseye });
  s.reactionEmaMs = s.reactionEmaMs === null ? reactionMs : 0.75 * s.reactionEmaMs + 0.25 * reactionMs;
  s.hits++;
  if (bullseye) s.bullseyes++;
  if (type === "apex") s.apexHits++;
  const linked = type === "chain" && s.link?.id === pairId && s.clockMs <= s.link.until;
  s.link = null;
  if (type === "chain") {
    s.chainHits++;
    if (linked) s.links++;
    else if (s.targets.some((t) => t.pairId === pairId)) {
      s.link = {
        id: pairId,
        until: Math.min(target.expiresAtMs, s.clockMs + LINK_MS),
        x: target.x,
        y: target.y,
      };
    }
  }
  const previous = s.multiplier;
  if (s.modeId === "precision" && !bullseye) breakCombo(s);
  else s.combo++;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.multiplier = computeMultiplier(s.combo);
  const bonus = linked ? 120 : type === "core" && bullseye ? 50 : 0;
  const points = (TARGET_TYPES[type].basePoints + bonus) * s.multiplier;
  s.score += points;
  const outcome = type === "core" ? (bullseye ? "bullseye" : "hit") : type;
  const title = {
    hit: s.modeId === "precision" ? "OFF CENTER" : "CORE",
    bullseye: "BULLSEYE",
    apex: "DASHER",
    chain: linked ? "LINK" : "PULSE",
  };
  return {
    outcome,
    type,
    points,
    reactionMs,
    x: target.x,
    y: target.y,
    atMs: s.clockMs,
    dx,
    dy,
    bullseye,
    linked,
    overdrive: previous < 5 && s.multiplier === 5,
    label: title[outcome] + " +" + points,
  };
}

export function registerShot(s, clickX, clickY, nowMs) {
  const ignored = { outcome: "ignored", points: 0 };
  if (
    ![nowMs, clickX, clickY].every(Number.isFinite) ||
    nowMs < s.startedAtMs - 0.5 ||
    clickX < 0 ||
    clickY < 0 ||
    clickX > s.width ||
    clickY > s.height
  )
    return ignored;
  tickSession(s, nowMs);
  if (s.status !== "running") return ignored;
  // Quantize once before scoring so compact receipt coordinates reproduce edge hits.
  const x = Math.round(clickX * 100) / 100,
    y = Math.round(clickY * 100) / 100;
  s.trace.push([s.elapsedMs, x, y]);
  s.shotsFired++;
  // Let the newest action replace any previous expiry hint on the streak meter.
  s.lostAtMs = null;
  const i = hitIndex(s.targets, x, y);
  const target = i === -1 ? null : s.targets.splice(i, 1)[0];
  s.lastFeedback = !target || target.type === "decoy" ? penalty(s, x, y, !!target) : reward(s, target, x, y);
  if (target) queueSupply(s);
  return s.lastFeedback;
}

export function percent(n, d) {
  if (!n || !d) return 0;
  if (n === d) return 100;
  const raw = (100 * n) / d;
  // Preserve a visibly imperfect result even for one miss in a long streak.
  if (raw >= 99.5 || raw < 0.5) return Math.min(99.9, Math.max(0.1, Math.round(raw * 10) / 10));
  return Math.round(raw);
}

export function getSessionSummary(s) {
  const samples = [...s.reactionSamplesMs].sort((a, b) => a - b);
  const n = samples.length;
  const mid = Math.floor(n / 2);
  const accuracyPct = percent(s.hits, s.shotsFired);
  const rank = computeRankTier({ ...s, accuracyPct });
  return {
    modeId: s.modeId,
    seed: s.seed,
    durationMs: s.durationMs,
    score: s.score,
    accuracyPct,
    rank,
    shotsFired: s.shotsFired,
    hits: s.hits,
    misses: s.misses,
    expiredGood: s.expiredGood,
    apexHits: s.apexHits,
    chainHits: s.chainHits,
    links: s.links,
    decoyHits: s.decoyHits,
    bullseyes: s.bullseyes,
    bullseyePct: percent(s.bullseyes, s.hits),
    maxCombo: s.maxCombo,
    overdriveMs: s.overdriveMs,
    overdrivePct: percent(s.overdriveMs, s.durationMs),
    avgReactionMs: n ? Math.round(samples.reduce((a, b) => a + b, 0) / n) : 0,
    medianReactionMs: n ? Math.round((samples[mid] + samples[Math.floor((n - 1) / 2)]) / 2) : 0,
    bestReactionMs: samples[0] ?? 0,
    meanOffsetPx: n ? Math.round((s.offsets.reduce((a, b) => a + b.distance, 0) / n) * 10) / 10 : 0,
    scatter: s.offsets.map(({ dx, dy, bullseye }) => ({
      dx: Math.round(dx * 100) / 100,
      dy: Math.round(dy * 100) / 100,
      bullseye,
    })),
  };
}
