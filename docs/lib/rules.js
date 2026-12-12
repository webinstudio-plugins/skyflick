// Logical coordinates keep hit testing and receipt playback independent of screen size.
export const WIDTH = 960;
export const HEIGHT = 540;
export const SURGE_MS = 10_000;
export const LINK_MS = 650;
export const BULLSEYE = 0.4;

export const GAME_MODES = {
  sprint: {
    id: "sprint",
    label: "Sky Sprint",
    durationMs: 45_000,
    slots: 3,
    radiusScale: 1,
    life: 2450,
    cadence: 380,
    accent: "#24C5FF",
    description: "Click the orbs. Dodge the red diamonds.\nSky Surge starts in the final 10 seconds.",
  },
  pro: {
    id: "pro",
    label: "Pro Flick",
    durationMs: 60_000,
    slots: 3,
    radiusScale: 0.8,
    life: 2060,
    cadence: 330,
    accent: "#FFB83F",
    description: "Smaller targets get faster as you do.\nLand 20 hits in a row for Overdrive ×5.",
  },
  precision: {
    id: "precision",
    label: "Precision Drill",
    durationMs: 30_000,
    slots: 2,
    radiusScale: 1,
    life: 2350,
    cadence: 410,
    accent: "#B19AFF",
    description: "Only bullseyes build your combo.\nAim for the center. Avoid every red X.",
  },
};

export const TARGET_TYPES = {
  core: { id: "core", label: "Sky Core", basePoints: 100, radius: 35, color: "#0095FF" },
  apex: { id: "apex", label: "Apex Dasher", basePoints: 240, radius: 29, color: "#F59E0B" },
  chain: { id: "chain", label: "Chain Pulse", basePoints: 160, radius: 31, color: "#A082FF" },
  decoy: { id: "decoy", label: "Hazard Decoy", basePoints: -150, radius: 34, color: "#FF4655" },
};

export function computeMultiplier(combo) {
  if (combo >= 20) return 5;
  if (combo >= 12) return 4;
  if (combo >= 7) return 3;
  if (combo >= 3) return 2;
  return 1;
}

export function computeRankTier({ score, accuracyPct, modeId, decoyHits = 0 }) {
  const clean = modeId !== "precision" || !decoyHits;
  if (score >= 18000 && accuracyPct >= 90 && clean) return { tier: "SKY APEX", color: "#FFBD48" };
  if (score >= 12000 && accuracyPct >= 82) return { tier: "STRATOSPHERE", color: "#AB94FF" };
  if (score >= 6500 && accuracyPct >= 70) return { tier: "VANGUARD", color: "#4CCBFF" };
  if (score >= 2500) return { tier: "CONTENDER", color: "#5DE2CB" };
  return { tier: "ROOKIE", color: "#ABC2DE" };
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function difficulty(s) {
  const mode = GAME_MODES[s.modeId];
  const progress = s.elapsedMs / s.durationMs;
  // Faster reactions shorten the life of *new* orbs only. Acquired targets never shrink.
  const load =
    mode.id === "pro" && s.reactionEmaMs !== null
      ? Math.max(0, Math.min(1, (720 - s.reactionEmaMs) / 480))
      : 0;
  const speed = 1 - 0.24 * progress - 0.23 * load - (s.surge ? 0.17 : 0);
  return {
    slots: mode.slots + Number(s.surge),
    life: Math.round(mode.life * speed),
    cadence: Math.round(mode.cadence * speed),
    radiusScale: mode.radiusScale * (1 - 0.08 * progress - 0.09 * load),
    velocity: 106 + 42 * progress + 70 * load,
  };
}
