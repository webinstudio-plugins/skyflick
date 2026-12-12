import { difficulty, HEIGHT, TARGET_TYPES, WIDTH } from "./rules.js";

function chooseType(session, rng) {
  if (session.nextTargetId === 1) return "core";
  const value = rng();
  const targets = session.targets;
  const hasHazard = targets.some((t) => t.type === "decoy");
  const risk = session.modeId === "precision" ? 0.3 : 0.18;
  if (value < risk && !hasHazard && targets.length) return "decoy";
  if (session.modeId === "precision") return "core";
  if (value >= risk && value < risk + 0.21) return "apex";
  if (value >= risk + 0.21 && value < risk + 0.42 && !targets.some((t) => t.type === "chain")) return "chain";
  return "core";
}

// Test the closest approach over the shared lifetime, not just the spawn points.
function collide(a, b) {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  const vx = a.vx - (b.vx || 0),
    vy = a.vy - (b.vy || 0);
  const end = Math.min(a.expiresAtMs, b.expiresAtMs) - a.spawnedAtMs;
  const t = Math.max(0, Math.min(end, -(dx * vx + dy * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(dx + vx * t, dy + vy * t) < a.radius + b.radius + 32;
}

function place(s, type, at, width, height, rng, tuning, first) {
  const radius = Math.round(TARGET_TYPES[type].radius * tuning.radiusScale);
  const padX = radius + 28,
    padY = radius + 54;
  const lifeMs = Math.round(tuning.life * (type === "apex" ? 0.83 : type === "decoy" ? 0.78 : 1));
  for (let attempt = 0; attempt < 32; attempt++) {
    const angle = rng() * 2 * Math.PI;
    const speed = type === "apex" ? tuning.velocity / 1000 : 0;
    const vx = speed * Math.cos(angle),
      vy = speed * Math.sin(angle);
    const distance = 115 + rng() * 88;
    const x = Math.round(first ? first.x + Math.cos(angle) * distance : padX + rng() * (width - 2 * padX));
    const y = Math.round(first ? first.y + Math.sin(angle) * distance : padY + rng() * (height - 2 * padY));
    if (
      Math.min(x, x + vx * lifeMs) < padX ||
      Math.max(x, x + vx * lifeMs) > width - padX ||
      Math.min(y, y + vy * lifeMs) < padY ||
      Math.max(y, y + vy * lifeMs) > height - padY
    )
      continue;
    const target = {
      type,
      x,
      y,
      originX: x,
      originY: y,
      vx,
      vy,
      radius,
      lifeMs,
      spawnedAtMs: at,
      expiresAtMs: at + lifeMs,
    };
    if (!s.targets.some((other) => collide(target, other))) return target;
  }
  return null;
}

// A pair occupies one supply slot. Either end may start it. Commit both ends or neither.
export function spawnTarget(
  s,
  width = WIDTH,
  height = HEIGHT,
  at = s.clockMs,
  rng = s.rng,
  type = chooseType(s, rng),
) {
  if (s.status !== "running") return null;
  const tuning = difficulty(s);
  const a = place(s, type, at, width, height, rng, tuning);
  if (!a) return null;
  if (type === "chain") {
    const b = place(s, type, at, width, height, rng, tuning, a);
    if (!b) return null;
    a.id = s.nextTargetId++;
    b.id = s.nextTargetId++;
    a.pairId = b.pairId = a.id;
    a.end = 1;
    b.end = 2;
    s.targets.push(a, b);
  } else {
    a.id = s.nextTargetId++;
    s.targets.push(a);
  }
  return a;
}

export function occupiedSlots(targets) {
  let count = 0,
    pair = null;
  for (const t of targets) {
    if (t.type === "chain") {
      if (t.pairId === pair) continue;
      pair = t.pairId;
    }
    count++;
  }
  return count;
}

export function moveTargets(targets, at) {
  for (const t of targets) {
    if (t.vx || t.vy) {
      t.x = t.originX + t.vx * (at - t.spawnedAtMs);
      t.y = t.originY + t.vy * (at - t.spawnedAtMs);
    }
  }
}

export function hitIndex(targets, x, y) {
  let index = -1,
    closest = Infinity;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const dx = x - t.x,
      dy = y - t.y;
    const d = t.type === "decoy" ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy);
    if (d <= t.radius && d < closest) {
      index = i;
      closest = d;
    }
  }
  return index;
}
