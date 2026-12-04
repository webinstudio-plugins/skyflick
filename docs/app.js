import {
  GAME_MODES,
  TARGET_TYPES,
  createSession,
  tickSession,
  registerShot,
  getSessionSummary,
} from "./lib/game-engine.js";
import {
  loadLeaderboard,
  recordBoothScore,
  resetDailyLeaderboard,
  subscribeBoothSync,
} from "./lib/leaderboard.js";

const $ = (selector) => document.querySelector(selector);
const number = new Intl.NumberFormat("en-US");
const boardMode = new URLSearchParams(location.search).get("mode") === "board";
const namespace = "http://www.w3.org/2000/svg";
// Keep hitboxes, scenery and pointer positions aligned across screen sizes.
const W = 960,
  H = 540;
const fullTurn = Math.PI * 2;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS(namespace, "svg");
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", "#" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

function showRankings(entries, latestId) {
  const list = boardMode ? $("#tv-rows") : $("#rankings");
  const rows = document.createDocumentFragment();
  entries.slice(0, 10).forEach((entry, i) => {
    const rank = "#" + (i + 1);
    const score = number.format(entry.score);
    const accuracy = entry.accuracyPct + "%";
    const reaction = entry.avgReactionMs ? entry.avgReactionMs + "ms" : "—";
    const badge = element("span", "tier", entry.rank);
    const row = element(boardMode ? "tr" : "li");
    if (boardMode) {
      for (const value of [
        rank,
        entry.handle,
        badge,
        accuracy,
        reaction,
        "×" + entry.maxCombo,
        score,
      ]) {
        const cell = element("td");
        cell.append(value);
        row.append(cell);
      }
      ["Accuracy", "Avg reaction", "Max combo"].forEach((label, n) => {
        row.cells[n + 3].dataset.label = label;
      });
    } else if (i === 0) {
      row.className = "champion";
      const crown = element("div", "champ-tag");
      crown.append(icon("trophy"), "#1 · RANGE LEADER");
      const points = element("div", "score-number", score);
      points.append(element("small", "", "PTS"));
      const details = element("div", "row-details");
      details.append(badge, accuracy + " ACC · " + reaction);
      row.append(
        crown,
        element("div", "player", entry.handle),
        points,
        details
      );
    } else {
      row.className = "rank-row";
      const player = element("div");
      player.append(
        element("div", "player", entry.handle),
        element("div", "row-details", accuracy + " ACC · " + reaction)
      );
      const points = element("div");
      points.append(element("div", "score-number", score), badge);
      row.append(element("span", "place", rank), player, points);
    }
    if (entry.id === latestId) row.classList.add("latest");
    rows.append(row);
  });
  list.replaceChildren(rows);
}

if (boardMode) {
  document.body.classList.add("board-mode");
  document.title = "Cloud9 Booth Live TV · SkyFlick";
  $("#kiosk").hidden = true;
  document.querySelectorAll(".kiosk-only").forEach((node) => {
    node.hidden = true;
  });
  $(".return").hidden = false;
  $("#broadcast").hidden = false;
} else {
  initKiosk();
}
let lastHighlight = null;
function updateBoard(entries, latestId) {
  if (latestId) lastHighlight = latestId;
  else if (!entries.some((entry) => entry.id === lastHighlight))
    lastHighlight = null;
  showRankings(entries, lastHighlight);
  if (boardMode) {
    const sync = $("#sync");
    sync.classList.remove("flash");
    requestAnimationFrame(() => sync.classList.add("flash"));
  }
}
subscribeBoothSync(updateBoard);
showRankings(loadLeaderboard(), null);

function circle(ctx, x, y, r, fill, stroke, weight = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, fullTurn);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
}

function line(ctx, x, y, endX, endY, color, weight = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function paintScenery(ctx, attract) {
  ctx.fillStyle = "#0B101B";
  ctx.fillRect(0, 0, W, H);
  const light = ctx.createRadialGradient(
    W * 0.5,
    H * 0.42,
    0,
    W * 0.5,
    H * 0.42,
    W * 0.61
  );
  light.addColorStop(0, attract ? "#132c44" : "#101c2a");
  light.addColorStop(1, "#0b101b");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 40) line(ctx, x, 0, x, H, "#7392a710", 0.8);
  for (let y = 0; y < H; y += 40) line(ctx, 0, y, W, y, "#7392a710", 0.8);
  for (let x = 40; x < W; x += 80) {
    for (let y = 40; y < H; y += 80) {
      line(ctx, x - 2, y, x + 2, y, "#83aaca49");
      line(ctx, x, y - 2, x, y + 2, "#83aaca49");
    }
  }
  if (attract) drawTerrain(ctx);
  for (const [x, y, dx, dy] of [
    [13, 13, 1, 1],
    [W - 13, 13, -1, 1],
    [13, H - 13, 1, -1],
    [W - 13, H - 13, -1, -1],
  ]) {
    line(ctx, x, y, x + dx * 10, y, "#77b0caa8");
    line(ctx, x, y, x, y + dy * 10, "#77b0caa8");
  }
  for (let x = 32; x < W - 20; x += 14) {
    const size = (x - 32) % 70 === 0 ? 5 : 2;
    line(ctx, x, 0, x, size, "#99bdd450");
    line(ctx, x, H, x, H - size, "#99bdd450");
  }
}

// Project a ridged height field into a wireframe valley. Far strips are painted first.
function drawTerrain(ctx) {
  function vertex(col, row) {
    const depth = row / 23;
    const u = col / 28;
    const x = W / 2 + u * W * (0.56 + 0.52 * depth);
    const peaks =
      Math.exp(-((u + 0.79) ** 2) / 0.055) +
      0.92 * Math.exp(-((u - 0.79) ** 2) / 0.085);
    const ridge = Math.exp(-((depth - 0.35) ** 2) / 0.085);
    const folds =
      0.7 +
      0.19 * Math.sin(u * 18 + depth * 9) +
      0.1 * Math.cos(u * 34 - depth * 7);
    return [
      x,
      H * (0.72 + 0.47 * depth ** 1.65 - peaks * ridge * folds * 0.42) +
        Math.sin(u * 14 + depth * 6) * 5,
    ];
  }
  let far = Array.from({ length: 57 }, (_, k) => vertex(k - 28, 0));
  for (let row = 1; row <= 23; row++) {
    const near = Array.from({ length: 57 }, (_, k) => vertex(k - 28, row));
    for (let k = 0; k < 56; k++) {
      const corners = [far[k], far[k + 1], near[k + 1], near[k]];
      ctx.beginPath();
      corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      const slope = Math.min(1, Math.abs(near[k][1] - near[k + 1][1]) / 22);
      ctx.fillStyle =
        "rgb(10," +
        Math.round(25 + slope * 9) +
        "," +
        Math.round(40 + slope * 18) +
        ")";
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = "rgba(57,160,221," + (0.16 + slope * 0.42) + ")";
      ctx.stroke();
      line(
        ctx,
        ...far[k],
        ...near[k + 1],
        "rgba(54,140,205," + (0.09 + slope * 0.19) + ")",
        0.7
      );
    }
    far = near;
  }
  const fade = ctx.createLinearGradient(0, H * 0.77, 0, H);
  fade.addColorStop(0, "#09132100");
  fade.addColorStop(1, "#09132188");
  ctx.fillStyle = fade;
  ctx.fillRect(0, H * 0.77, W, H * 0.23);
}

function paintTarget(ctx, target, now) {
  const { x, y, radius: r, type } = target;
  const age = now - target.spawnedAtMs;
  const life = Math.max(0, 1 - age / target.lifeMs);
  const color = TARGET_TYPES[type].color;
  ctx.save();
  ctx.translate(x, y);
  circle(ctx, 0, 0, r + 6, null, color + "40");
  ctx.beginPath();
  ctx.arc(0, 0, r + 6, -Math.PI / 2, fullTurn * life - Math.PI / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  if (type === "core") {
    circle(ctx, 0, 0, r, color, null);
    ctx.shadowBlur = 0;
    circle(ctx, 0, 0, r * 0.76, null, "#75cdff", 1);
    circle(ctx, 0, 0, r * 0.42, "#0375cf", "#e1f7ff", 2);
    circle(ctx, 0, 0, 3, "#fff", null);
  } else if (type === "apex") {
    ctx.rotate(age / 820);
    circle(ctx, 0, 0, r, color + "24", color, 1);
    ctx.rotate(Math.PI / 4);
    const side = r * Math.SQRT2;
    ctx.fillStyle = color;
    ctx.fillRect(-side / 2, -side / 2, side, side);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#fff4c5";
    ctx.strokeRect(-side * 0.26, -side * 0.26, side * 0.52, side * 0.52);
    circle(ctx, 0, 0, 4, "#fff", null);
  } else {
    circle(ctx, 0, 0, r, color + "32", color, 3 + Math.sin(age / 95));
    ctx.lineCap = "round";
    line(ctx, -r * 0.32, -r * 0.32, r * 0.32, r * 0.32, "#ffb2c7", 4);
    line(ctx, r * 0.32, -r * 0.32, -r * 0.32, r * 0.32, "#ffb2c7", 4);
  }
  ctx.restore();
}

function paintBurst(ctx, shot, now) {
  const t = (now - shot.atMs) / 620;
  const { x, y } = shot;
  const bad = shot.outcome === "miss" || shot.outcome === "decoy";
  const color = bad
    ? "#ff627f"
    : shot.outcome === "apex"
    ? "#ffc14d"
    : "#59caff";
  ctx.save();
  ctx.globalAlpha = 1 - t;
  circle(ctx, x, y, 8 + t * 53, null, color, 2 - t);
  for (let k = 0; k < 10; k++) {
    const angle = (k * fullTurn) / 10 + shot.atMs * 0.01;
    const dist = 10 + t * (42 + (k % 3) * 10);
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    line(
      ctx,
      x + dx * dist,
      y + dy * dist,
      x + dx * (dist + 6),
      y + dy * (dist + 6),
      color,
      2
    );
  }
  ctx.textAlign = "center";
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "#081321";
  ctx.shadowBlur = 4;
  const tx = Math.max(65, Math.min(W - 65, x));
  const ty = Math.max(20, y - 20 - t * 28);
  ctx.fillText(shot.label, tx, ty);
  if (shot.reactionMs) {
    ctx.fillStyle = color;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(shot.reactionMs + "ms", tx, ty + 16);
  }
  ctx.restore();
}

function boothAudio() {
  let enabled = true,
    context;
  const tones = {
    start: [420, 690, 0.09],
    hit: [490, 720, 0.055],
    bullseye: [870, 1340, 0.085],
    apex: [720, 1720, 0.12],
    decoy: [180, 57, 0.14],
    miss: [155, 97, 0.045],
  };
  function play(kind) {
    if (!enabled) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context ??= new Audio();
      if (context.state === "suspended") context.resume().catch(() => {});
      const [from, to, duration] = tones[kind];
      const oscillator = context.createOscillator(),
        gain = context.createGain(),
        at = context.currentTime;
      oscillator.type = kind === "decoy" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(from, at);
      oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.1, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + duration);
    } catch {
      /* Audio may be unavailable under kiosk playback policies. */
    }
  }
  $("#sound").addEventListener("click", () => {
    enabled = !enabled;
    const label = enabled ? "Sound On" : "Sound Off";
    $("#sound").setAttribute("aria-pressed", String(enabled));
    $("#sound").setAttribute("aria-label", label);
    $("#sound span").textContent = label;
    $("#sound use").setAttribute("href", enabled ? "#speaker" : "#mute");
    if (enabled) play("hit");
  });
  return play;
}

function initKiosk() {
  const canvas = $("#range"),
    ctx = canvas.getContext("2d");
  const backdrop = document.createElement("canvas");
  backdrop.className = "scenery";
  backdrop.setAttribute("aria-hidden", "true");
  canvas.after(backdrop);
  const bg = backdrop.getContext("2d", { alpha: false });
  const arena = $(".arena"),
    ready = $("#ready"),
    result = $("#result"),
    form = $("#save-form");
  const startButton = $('[data-action="start"]'),
    phaseText = $("#phase").lastChild;
  const time = $("#time"),
    score = $("#score"),
    combo = $("#combo"),
    accuracy = $("#accuracy"),
    reaction = $("#reaction");
  const play = boothAudio();
  let mode = "sprint",
    session = null,
    frame = 0,
    bursts = [],
    saved = false,
    scenery = "";
  let previousTime = "",
    lastOverdrive = false;

  function draw(now) {
    const attract = !session || session.status === "finished";
    const key = canvas.width + "x" + canvas.height + ":" + attract;
    if (key !== scenery) {
      backdrop.width = canvas.width;
      backdrop.height = canvas.height;
      bg.setTransform(backdrop.width / W, 0, 0, backdrop.height / H, 0, 0);
      paintScenery(bg, attract);
      scenery = key;
    }
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (session?.status !== "running") return;
    session.targets.forEach((target) => paintTarget(ctx, target, now));
    bursts = bursts.filter((shot) => now - shot.atMs < 620);
    bursts.forEach((shot) => paintBurst(ctx, shot, now));
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * devicePixelRatio));
    const height = Math.max(1, Math.round(rect.height * devicePixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      draw(performance.now());
    }
  }

  function telemetry() {
    const s = session;
    score.textContent = number.format(s?.score ?? 0);
    combo.textContent = "×" + (s?.multiplier ?? 1);
    accuracy.textContent = s?.shotsFired
      ? Math.round((s.hits / s.shotsFired) * 100) + "%"
      : "—";
    const latest = s?.reactionSamplesMs.at(-1);
    reaction.textContent = latest ? latest + "ms" : "—";
  }

  function timer(ms) {
    const display = (Math.ceil(ms / 100) / 10).toFixed(1);
    if (display !== previousTime) {
      time.replaceChildren(display, element("small", "", "s"));
      previousTime = display;
    }
    const overdrive = session?.status === "running" && ms <= 12000;
    if (overdrive !== lastOverdrive) {
      $("#timer-cell").classList.toggle("overdrive", overdrive);
      if (overdrive) phaseText.textContent = "OVERDRIVE";
      lastOverdrive = overdrive;
    }
  }

  function finish() {
    const summary = getSessionSummary(session);
    arena.dataset.phase = "finished";
    phaseText.textContent = "COMPLETE";
    $("#result-tier").textContent = summary.rank.tier;
    $("#result-tier").style.borderBottom = "2px solid " + summary.rank.color;
    $("#result-score").textContent = number.format(summary.score);
    const stats = [
      ["Accuracy", summary.accuracyPct + "%"],
      ["Avg reaction", summary.avgReactionMs + "ms"],
      ["Best reaction", summary.bestReactionMs + "ms"],
      ["Max combo", "×" + summary.maxCombo],
    ];
    $("#result-stats").replaceChildren(
      ...stats.map(([label, value]) => {
        const stat = element("span");
        stat.append(element("b", "", value), label);
        return stat;
      })
    );
    result.hidden = false;
    $("#next").focus({ preventScroll: true });
  }

  function advance(now) {
    const oldMultiplier = session.multiplier;
    tickSession(session, now, W, H);
    timer(session.remainingMs);
    if (oldMultiplier !== session.multiplier)
      combo.textContent = "×" + session.multiplier;
    if (session.status === "finished") {
      cancelAnimationFrame(frame);
      finish();
      draw(now);
      return false;
    }
    return true;
  }
  function animate() {
    const now = performance.now();
    if (!advance(now)) return;
    draw(now);
    frame = requestAnimationFrame(animate);
  }
  function reset() {
    cancelAnimationFrame(frame);
    session = null;
    bursts = [];
    saved = false;
    arena.dataset.phase = "idle";
    ready.hidden = false;
    result.hidden = true;
    form.hidden = false;
    form.reset();
    $("#saved").textContent = "";
    $("#coordinates").textContent = "X 0000   Y 0000";
    phaseText.textContent = "STANDBY";
    const sprint = mode === "sprint",
      seconds = GAME_MODES[mode].durationMs / 1000;
    startButton.querySelector("span").textContent =
      "START " + seconds + "s " + (sprint ? "SPRINT" : "PRO REFLEX");
    $("#mode-subtitle").replaceChildren(
      sprint ? "Booth Sprint" : "Pro Reflex",
      element("i"),
      seconds + "-second precision run"
    );
    document
      .querySelectorAll("[data-mode]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.mode === mode)
        )
      );
    timer(seconds * 1000);
    telemetry();
    resize();
    draw(performance.now());
  }
  function start() {
    if (session) return;
    session = createSession(mode, performance.now());
    arena.dataset.phase = "running";
    phaseText.textContent = "LIVE";
    ready.hidden = true;
    play("start");
    animate();
  }

  startButton.addEventListener("click", start);
  $("#reset").addEventListener("click", reset);
  $("#next").addEventListener("click", () => {
    reset();
    startButton.focus({ preventScroll: true });
  });
  document.querySelectorAll("[data-mode]").forEach((button) =>
    button.addEventListener("click", () => {
      if (mode !== button.dataset.mode) {
        mode = button.dataset.mode;
        reset();
      }
    })
  );
  document.addEventListener("keydown", (event) => {
    if (
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.closest("input,textarea,[contenteditable=true]")
    )
      return;
    if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      reset();
    } else if (event.code === "Space" && !session) {
      event.preventDefault();
      start();
    }
  });
  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) * W) / rect.width,
      ((event.clientY - rect.top) * H) / rect.height,
    ];
  }
  canvas.addEventListener("pointermove", (event) => {
    if (session?.status !== "running") return;
    const [x, y] = pointerPosition(event).map((n) =>
      String(Math.round(n)).padStart(4, "0")
    );
    $("#coordinates").textContent = "X " + x + "   Y " + y;
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || session?.status !== "running") return;
    event.preventDefault();
    const now = performance.now();
    if (!advance(now)) return;
    const [x, y] = pointerPosition(event);
    const shot = registerShot(session, x, y, now);
    bursts.push(shot);
    play(shot.outcome);
    telemetry();
    draw(now);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (saved || session?.status !== "finished") return;
    const summary = getSessionSummary(session);
    const { entries, item, placement } = recordBoothScore({
      ...summary,
      handle: $("#handle").value,
    });
    saved = true;
    updateBoard(entries, item.id);
    form.hidden = true;
    $("#saved").textContent = placement
      ? "Saved! Ranked #" + placement + " Today"
      : "Round complete · Outside today’s top 20";
    $("#next").focus({ preventScroll: true });
  });
  function confirmReset(open) {
    $("#confirm").hidden = !open;
    $("#reset-day").setAttribute("aria-expanded", String(open));
    (open ? $("#cancel-day") : $("#reset-day")).focus({ preventScroll: true });
  }
  $("#reset-day").addEventListener("click", () =>
    confirmReset($("#confirm").hidden)
  );
  $("#cancel-day").addEventListener("click", () => confirmReset(false));
  $("#confirm-day").addEventListener("click", () => {
    updateBoard(resetDailyLeaderboard(), null);
    confirmReset(false);
  });
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  reset();
}
