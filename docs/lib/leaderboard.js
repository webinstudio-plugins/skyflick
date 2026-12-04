// Offline-First Daily Booth Leaderboard + Dual-Monitor BroadcastChannel Sync
// Works 100% locally with zero Wi-Fi for Cloud9 event booths!

const STORAGE_KEY = "skyflick_booth_leaderboard_v1";
const CHANNEL_NAME = "skyflick_booth_sync_v1";

export const SEED_BOOTH_SCORES = [
  { id: "seed-1", handle: "C9_OXY", modeId: "sprint", score: 11420, accuracyPct: 94, avgReactionMs: 248, maxCombo: 26, rank: "RADIANT SKY", at: "Booth Demo" },
  { id: "seed-2", handle: "C9_BLABER", modeId: "sprint", score: 8960, accuracyPct: 89, avgReactionMs: 284, maxCombo: 19, rank: "CHALLENGER", at: "Booth Demo" },
  { id: "seed-3", handle: "JB_AIR", modeId: "sprint", score: 6780, accuracyPct: 85, avgReactionMs: 312, maxCombo: 14, rank: "CHALLENGER", at: "Booth Demo" },
  { id: "seed-4", handle: "SKY_FAN", modeId: "sprint", score: 4540, accuracyPct: 79, avgReactionMs: 356, maxCombo: 10, rank: "PRO TIER", at: "Booth Demo" },
];

export function loadLeaderboard(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return [...SEED_BOOTH_SCORES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return [...SEED_BOOTH_SCORES];
    return parsed.sort((a, b) => b.score - a.score).slice(0, 20);
  } catch {
    return [...SEED_BOOTH_SCORES];
  }
}

export function saveLeaderboard(entries, storage = globalThis.localStorage) {
  const sorted = [...entries].sort((a, b) => b.score - a.score).slice(0, 20);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors
  }
  return sorted;
}

export function recordBoothScore(entry, storage = globalThis.localStorage) {
  const cleanHandle =
    String(entry.handle || "PLAYER")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_\-. ]/g, "")
      .slice(0, 14) || "PLAYER";

  const now = new Date();
  const timeLabel = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const item = {
    id: `run_${Date.now().toString(36)}`,
    handle: cleanHandle,
    modeId: entry.modeId || "sprint",
    score: Math.max(0, Math.round(Number(entry.score || 0))),
    accuracyPct: Math.min(100, Math.max(0, Math.round(Number(entry.accuracyPct || 0)))),
    avgReactionMs: Math.max(0, Math.round(Number(entry.avgReactionMs || 0))),
    maxCombo: Math.max(0, Math.round(Number(entry.maxCombo || 0))),
    rank: entry.rank?.tier || entry.rank || "CONTENDER",
    at: timeLabel,
  };

  const next = saveLeaderboard([...loadLeaderboard(storage), item], storage);
  const placement = next.findIndex((x) => x.id === item.id) + 1;
  broadcastSync({ type: "leaderboard-updated", entries: next, latestId: item.id });
  return { entries: next, item, placement };
}

export function resetDailyLeaderboard(storage = globalThis.localStorage) {
  const fresh = saveLeaderboard([...SEED_BOOTH_SCORES], storage);
  broadcastSync({ type: "leaderboard-updated", entries: fresh, latestId: null });
  return fresh;
}

export function broadcastSync(payload) {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // non-browser environment
  }
}

export function subscribeBoothSync(onUpdate) {
  let ch = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (e) => {
        if (e.data?.type === "leaderboard-updated") onUpdate(e.data.entries, e.data.latestId);
      };
    }
  } catch {
    // ignore
  }
  const onStorage = (e) => {
    if (e.key === STORAGE_KEY) onUpdate(loadLeaderboard(), null);
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    ch?.close();
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
