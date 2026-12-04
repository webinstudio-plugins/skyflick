// SkyFlick — Deterministic 60fps Esports Reflex, Flick-Shot & Trigger-Discipline Engine
// 100% original mechanics & theme (no third-party IP). Designed for sub-60s Cloud9 event booth sessions.

export const GAME_MODES = {
  sprint: {
    id: "sprint",
    label: "Booth Sprint",
    durationMs: 45_000,
    maxConcurrent: 3,
    targetLifeMs: 2250,
    apexChance: 0.18,
    decoyChance: 0.14,
    description: "45s fast booth cycle — keeps event lines moving",
  },
  pro: {
    id: "pro",
    label: "Pro Reflex 60s",
    durationMs: 60_000,
    maxConcurrent: 4,
    targetLifeMs: 1850,
    apexChance: 0.22,
    decoyChance: 0.18,
    description: "60s tighter hitboxes, faster spawns & stricter trigger discipline",
  },
};

export const TARGET_TYPES = {
  core: { id: "core", label: "Sky Core", basePoints: 100, radius: 34, color: "#0095FF" },
  apex: { id: "apex", label: "Apex Reflex", basePoints: 240, radius: 24, color: "#F59E0B" },
  decoy: { id: "decoy", label: "Hazard Decoy", basePoints: -150, radius: 30, color: "#E11D48" },
};

export function createSession(modeId = "sprint", nowMs = 0) {
  const mode = GAME_MODES[modeId] || GAME_MODES.sprint;
  return {
    modeId: mode.id,
    durationMs: mode.durationMs,
    startedAtMs: nowMs,
    elapsedMs: 0,
    remainingMs: mode.durationMs,
    status: "running", // 'idle' | 'running' | 'finished'
    score: 0,
    combo: 0,
    maxCombo: 0,
    multiplier: 1,
    shotsFired: 0,
    hits: 0,
    bullseyes: 0,
    apexHits: 0,
    decoyHits: 0,
    misses: 0,
    expiredGood: 0,
    reactionSamplesMs: [],
    nextTargetId: 1,
    targets: [], // { id, type, x, y, radius, spawnedAtMs, expiresAtMs }
    lastFeedback: null,
  };
}

export function computeMultiplier(combo) {
  if (combo >= 20) return 5;
  if (combo >= 12) return 4;
  if (combo >= 7) return 3;
  if (combo >= 3) return 2;
  return 1;
}

export function computeRankTier({ score, accuracyPct, avgReactionMs }) {
  if (score >= 9500 && accuracyPct >= 86) return { tier: "RADIANT SKY", color: "#F59E0B" };
  if (score >= 6500 && accuracyPct >= 78) return { tier: "CHALLENGER", color: "#0095FF" };
  if (score >= 4200) return { tier: "PRO TIER", color: "#10B981" };
  if (score >= 2200) return { tier: "CONTENDER", color: "#60A5FA" };
  return { tier: "ROOKIE", color: "#94A3B8" };
}

/**
 * Spawns a non-overlapping target inside arena (width x height with safe margin).
 */
export function spawnTarget(session, width, height, nowMs, rng = Math.random) {
  const mode = GAME_MODES[session.modeId] || GAME_MODES.sprint;
  const progress = Math.min(1, session.elapsedMs / Math.max(1, session.durationMs));
  // Escalate pace smoothly in the final 15s ("Overdrive" wave!)
  const speedFactor = 1 - progress * 0.28;

  const roll = rng();
  const hasGood = session.targets.some((t) => t.type !== "decoy");
  let type = "core";
  if (hasGood && roll < mode.decoyChance) type = "decoy";
  else if (roll < mode.decoyChance + mode.apexChance) type = "apex";

  const spec = TARGET_TYPES[type];
  const radius = Math.max(18, Math.round(spec.radius * (1 - progress * 0.14)));
  const pad = radius + 24;
  const minX = pad;
  const maxX = Math.max(pad + 10, width - pad);
  const minY = pad + 20;
  const maxY = Math.max(minY + 10, height - pad);

  let x = minX + rng() * (maxX - minX);
  let y = minY + rng() * (maxY - minY);

  // Try up to 14 placements to avoid overlapping existing targets
  for (let attempt = 0; attempt < 14; attempt++) {
    const cx = minX + rng() * (maxX - minX);
    const cy = minY + rng() * (maxY - minY);
    const overlaps = session.targets.some((t) => Math.hypot(t.x - cx, t.y - cy) < t.radius + radius + 28);
    if (!overlaps) {
      x = cx;
      y = cy;
      break;
    }
  }

  const baseLife = type === "apex" ? mode.targetLifeMs * 0.72 : type === "decoy" ? mode.targetLifeMs * 0.85 : mode.targetLifeMs;
  const lifeMs = Math.max(850, Math.round(baseLife * speedFactor));

  const target = {
    id: session.nextTargetId++,
    type,
    x: Math.round(x),
    y: Math.round(y),
    radius,
    spawnedAtMs: nowMs,
    expiresAtMs: nowMs + lifeMs,
    lifeMs,
  };
  session.targets.push(target);
  return target;
}

/**
 * Advances simulation clock, removes expired targets, and tops up active arena targets.
 */
export function tickSession(session, nowMs, width, height, rng = Math.random) {
  if (session.status !== "running") return session;

  session.elapsedMs = Math.max(0, nowMs - session.startedAtMs);
  session.remainingMs = Math.max(0, session.durationMs - session.elapsedMs);

  const kept = [];
  for (const t of session.targets) {
    if (nowMs >= t.expiresAtMs) {
      if (t.type !== "decoy") {
        session.expiredGood += 1;
        session.combo = 0;
        session.multiplier = 1;
      }
    } else {
      kept.push(t);
    }
  }
  session.targets = kept;

  if (session.remainingMs <= 0) {
    session.status = "finished";
    session.targets = [];
    return session;
  }

  const mode = GAME_MODES[session.modeId] || GAME_MODES.sprint;
  const overdrive = session.remainingMs <= 12_000 ? 1 : 0;
  const desired = mode.maxConcurrent + overdrive;
  while (session.targets.length < desired) {
    spawnTarget(session, width, height, nowMs, rng);
  }
  return session;
}

/**
 * Resolves a mouse click at (clickX, clickY) at timestamp nowMs.
 */
export function registerShot(session, clickX, clickY, nowMs) {
  if (session.status !== "running") return { outcome: "ignored", points: 0 };
  session.shotsFired += 1;

  // Prefer closest target within hitbox
  let hitIdx = -1;
  let hitDist = Infinity;
  for (let i = 0; i < session.targets.length; i++) {
    const t = session.targets[i];
    const d = Math.hypot(clickX - t.x, clickY - t.y);
    if (d <= t.radius && d < hitDist) {
      hitDist = d;
      hitIdx = i;
    }
  }

  if (hitIdx === -1) {
    session.misses += 1;
    session.combo = 0;
    session.multiplier = 1;
    session.score = Math.max(0, session.score - 25);
    const fb = { outcome: "miss", points: -25, x: clickX, y: clickY, label: "MISS -25", atMs: nowMs };
    session.lastFeedback = fb;
    return fb;
  }

  const [target] = session.targets.splice(hitIdx, 1);
  if (target.type === "decoy") {
    session.decoyHits += 1;
    session.combo = 0;
    session.multiplier = 1;
    session.score = Math.max(0, session.score - 150);
    const fb = { outcome: "decoy", points: -150, x: target.x, y: target.y, label: "DECOY -150", atMs: nowMs };
    session.lastFeedback = fb;
    return fb;
  }

  const reactionMs = Math.max(60, Math.round(nowMs - target.spawnedAtMs));
  session.reactionSamplesMs.push(reactionMs);
  session.hits += 1;
  session.combo += 1;
  if (session.combo > session.maxCombo) session.maxCombo = session.combo;
  session.multiplier = computeMultiplier(session.combo);

  const isBullseye = hitDist <= target.radius * 0.42;
  if (isBullseye) session.bullseyes += 1;
  if (target.type === "apex") session.apexHits += 1;

  const base = TARGET_TYPES[target.type].basePoints;
  const speedBonus = reactionMs <= 320 ? 50 : reactionMs <= 500 ? 25 : 0;
  const precisionBonus = isBullseye ? 45 : 0;
  const points = (base + speedBonus + precisionBonus) * session.multiplier;
  session.score += points;

  const label =
    target.type === "apex"
      ? `APEX +${points}`
      : isBullseye
      ? `CRIT +${points}`
      : `+${points}`;

  const fb = {
    outcome: target.type === "apex" ? "apex" : isBullseye ? "bullseye" : "hit",
    points,
    reactionMs,
    x: target.x,
    y: target.y,
    label,
    atMs: nowMs,
  };
  session.lastFeedback = fb;
  return fb;
}

export function getSessionSummary(session) {
  const accuracyPct = session.shotsFired > 0 ? Math.round((session.hits / session.shotsFired) * 100) : 0;
  const avgReactionMs = session.reactionSamplesMs.length
    ? Math.round(session.reactionSamplesMs.reduce((a, b) => a + b, 0) / session.reactionSamplesMs.length)
    : 0;
  const bestReactionMs = session.reactionSamplesMs.length ? Math.min(...session.reactionSamplesMs) : 0;
  const rank = computeRankTier({ score: session.score, accuracyPct, avgReactionMs });

  return {
    modeId: session.modeId,
    score: session.score,
    accuracyPct,
    avgReactionMs,
    bestReactionMs,
    hits: session.hits,
    bullseyes: session.bullseyes,
    apexHits: session.apexHits,
    decoyHits: session.decoyHits,
    misses: session.misses,
    maxCombo: session.maxCombo,
    rank,
  };
}
