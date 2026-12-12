import { createSession, getSessionSummary, registerShot, tickSession } from "./game-engine.js";
import { GAME_MODES, HEIGHT, WIDTH } from "./rules.js";

const encoder = new TextEncoder();

export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function cleanHandle(value) {
  return (
    String(value ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_. -]/g, "")
      .replace(/^[. -]+/, "")
      .replace(/ +/g, " ")
      .slice(0, 14)
      .trim() || "PLAYER"
  );
}

export function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonical(value[key]))
        .join(",") +
      "}"
    );
  }
  if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Non-finite value");
  return JSON.stringify(value);
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytes(str) {
  if (typeof str !== "string" || !/^(?:[0-9a-f]{2})+$/.test(str)) throw new TypeError("Invalid hex");
  const result = new Uint8Array(str.length / 2);
  for (let i = 0; i < result.length; i++) result[i] = parseInt(str.slice(i * 2, i * 2 + 2), 16);
  return result;
}

export async function checksum(data) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(canonical(data))));
}

function payload(session, meta) {
  const summary = getSessionSummary(session);
  // The trace already contains each hit position. Reconstruct scatter on inspection.
  delete summary.scatter;
  return {
    version: 2,
    id: meta.id,
    day: meta.day,
    at: meta.at,
    kind: meta.kind,
    handle: cleanHandle(meta.handle),
    ...summary,
    rank: summary.rank.tier,
    trace: session.trace,
  };
}

export async function createRun(
  session,
  { handle, test = false, date = new Date(), id = crypto.randomUUID() },
) {
  if (session.status !== "finished" || session.width !== WIDTH || session.height !== HEIGHT) {
    throw new Error("Only completed arena rounds can be posted");
  }
  const data = payload(session, {
    id,
    day: localDay(date),
    at: date.toISOString(),
    kind: test ? "test" : "live",
    handle,
  });
  return { ...data, receipt: await checksum(data) };
}

export function replay(run) {
  if (!Object.hasOwn(GAME_MODES, run.modeId) || !Array.isArray(run.trace)) throw new TypeError("Invalid run");
  const session = createSession(run.modeId, 0, run.seed);
  for (const [ms, x, y] of run.trace) {
    if (ms < session.elapsedMs || registerShot(session, x, y, ms).outcome === "ignored") {
      throw new TypeError("Invalid input sequence");
    }
  }
  return tickSession(session, session.durationMs);
}

export async function verifyRun(run) {
  try {
    const { receipt, ...data } = run;
    if (
      !["live", "test"].includes(data.kind) ||
      !/^[a-z0-9-]{1,64}$/i.test(data.id) ||
      !/^\d{4}-\d\d-\d\d$/.test(data.day) ||
      new Date(data.at).toISOString() !== data.at ||
      (await checksum(data)) !== receipt
    )
      return false;
    return canonical(payload(replay(data), data)) === canonical(data);
  } catch {
    return false;
  }
}

const algorithm = { name: "ECDSA", namedCurve: "P-256" };
const parameters = { name: "ECDSA", hash: "SHA-256" };

export function generateBoothKey() {
  return crypto.subtle.generateKey(algorithm, false, ["sign", "verify"]);
}

// Persist a non-exportable private CryptoKey. Serialize first use across operator tabs.
export async function boothKey() {
  const candidate = await generateBoothKey();
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("skyflick-v2-keys", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("Booth database unavailable"));
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction("keys", "readwrite");
      const keys = transaction.objectStore("keys");
      const request = keys.get("booth");
      let key;
      request.onsuccess = () => {
        key = request.result || candidate;
        if (!request.result) keys.add(key, "booth");
      };
      transaction.oncomplete = () => resolve(key);
      transaction.onabort = () => reject(transaction.error);
      db.close();
    };
  });
}

export async function publicKeyHex(key) {
  return hex(await crypto.subtle.exportKey("raw", key.publicKey));
}

export async function signExport(day, runs, key, date = new Date()) {
  const data = {
    format: "SkyFlick-v2/P256-SHA256",
    publicKey: await publicKeyHex(key),
    exportedAt: date.toISOString(),
    day,
    runs,
  };
  const signature = await crypto.subtle.sign(parameters, key.privateKey, encoder.encode(canonical(data)));
  return { ...data, signature: hex(signature) };
}

export async function verifyExport(file) {
  try {
    const { signature, ...data } = file;
    if (data.format !== "SkyFlick-v2/P256-SHA256" || !Array.isArray(data.runs)) return false;
    const key = await crypto.subtle.importKey("raw", bytes(data.publicKey), algorithm, true, ["verify"]);
    if (!(await crypto.subtle.verify(parameters, key, bytes(signature), encoder.encode(canonical(data)))))
      return false;
    for (const run of data.runs) {
      if (run.day !== data.day || run.kind !== "live" || !(await verifyRun(run))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

const fields = [
  "day",
  "at",
  "handle",
  "modeId",
  "score",
  "rank",
  "accuracyPct",
  "avgReactionMs",
  "medianReactionMs",
  "bestReactionMs",
  "bullseyePct",
  "meanOffsetPx",
  "maxCombo",
  "overdriveMs",
  "overdrivePct",
  "hits",
  "shotsFired",
  "misses",
  "apexHits",
  "chainHits",
  "links",
  "decoyHits",
  "expiredGood",
  "seed",
  "receipt",
];

export function dailyCsv(runs) {
  const quote = (v) =>
    '"' +
    String(v)
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    [fields.join(","), ...runs.map((run) => fields.map((field) => quote(run[field])).join(","))].join(
      "\r\n",
    ) + "\r\n"
  );
}
