import { createSession, getSessionSummary, percent, registerShot, tickSession } from "./game-engine.js";
import { GAME_MODES, WIDTH, HEIGHT } from "./rules.js";
import { createArena, targetBadge } from "./arena.js";
import { paintSky } from "./sky.js";
import { modeTitle } from "./lettering.js";
import { crest, plotHits } from "./analysis.js";
import { boothAudio } from "./audio.js";
import { createRun } from "./receipts.js";
import { PREFIX } from "./leaderboard.js";
import { select, all, el, notice, number, setText, sidebar } from "./ui.js";

const taglines = { sprint: "Time attack", pro: "Adaptive speed", precision: "Center accuracy" };
const audioKey = PREFIX + "muted";
function count(value, label) {
  return value + " " + label + (value === 1 ? "" : "s");
}

export function kiosk({ ledger, sync, storage, refresh, test }) {
  const stage = select("#stage"),
    ready = select("#ready"),
    game = select("#game"),
    result = select("#result");
  const startButton = select(".start"),
    sound = select("#sound"),
    form = select("#save-form");
  const canvas = select("#range"),
    arena = createArena(canvas, select("#backdrop"));
  const audio = boothAudio();
  const score = select("#score"),
    time = select("#time"),
    combo = select("#combo"),
    accuracy = select("#accuracy");
  const reaction = select("#reaction"),
    streak = select("#streak"),
    goal = select("#goal"),
    phase = select("#phase");
  const progress = select(".time-track i"),
    meter = select(".meter i"),
    coordinates = select("#coordinates");
  let mode = GAME_MODES.sprint;
  let session = null,
    summary = null,
    pending = false,
    latest = null;
  let frame = 0,
    lastSecond = -1,
    muted = storage?.getItem(audioKey) === "true";
  select(".test-flag").hidden = !test;

  function setAudio() {
    audio.mute(muted);
    const label = muted ? "Sound off" : "Sound on";
    sound.setAttribute("aria-label", label);
    sound.setAttribute("aria-pressed", String(!muted));
    sound.querySelector("span").textContent = label;
    sound.querySelector("use").setAttribute("href", muted ? "#i-mute" : "#i-volume");
  }
  function play(kind) {
    if (!audio.play(kind, session?.combo)) {
      muted = true;
      setAudio();
      notice("Audio unavailable. You can still play using the visual cues.");
    }
  }
  setAudio();
  sound.addEventListener("click", () => {
    muted = !muted;
    setAudio();
    try {
      storage?.setItem(audioKey, String(muted));
    } catch {
      notice("Sound preference could not be saved.");
    }
    if (!muted) play("hit");
  });

  function resize() {
    if (!session) {
      paintSky(select("#course"), mode.id);
      modeTitle(select("#title"), mode);
      all("[data-target]").forEach(targetBadge);
    } else if (summary) {
      crest(select("#crest"), summary.rank);
      plotHits(select("#scatter"), summary.scatter);
    } else {
      arena.resize(mode.id);
      arena.draw(session);
    }
  }

  function changeMode(id) {
    mode = GAME_MODES[id];
    for (const button of all("[data-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === id));
    }
    ready.style.setProperty("--accent", mode.accent);
    const precision = mode.id === "precision";
    select(".guide-grid").classList.toggle("precision-only", precision);
    for (const type of ["apex", "chain"]) {
      select('[data-target="' + type + '"]').parentElement.hidden = precision;
    }
    select("#challenge").textContent = taglines[id];
    select("#seconds").textContent = mode.durationMs / 1000 + " sec";
    select("#mode-label").textContent = mode.label;
    select("#description").textContent = mode.description;
    startButton.setAttribute("aria-label", "Start run · " + mode.label + " " + mode.durationMs / 1000 + "s");
    resize();
  }

  function show(screen) {
    ready.hidden = screen !== ready;
    result.hidden = screen !== result;
    game.hidden = screen !== game;
    stage.dataset.phase = screen === game ? "running" : screen === result ? "finished" : "idle";
  }

  function reset() {
    if (!test && session?.status === "running") sync.send({ type: "idle" });
    cancelAnimationFrame(frame);
    frame = 0;
    audio.hush();
    arena.reset();
    session = null;
    summary = null;
    pending = false;
    form.reset();
    form.hidden = false;
    form.querySelector("button").disabled = false;
    select("#saved").hidden = true;
    select("#saved").textContent = "";
    select("#result-stats").replaceChildren();
    for (const field of ["#result-tier", "#result-info", "#result-score"]) select(field).textContent = "";
    const scatter = select("#scatter");
    const ctx = scatter.getContext("2d");
    ctx.resetTransform();
    ctx.clearRect(0, 0, scatter.width, scatter.height);
    scatter.removeAttribute("aria-label");
    game.classList.remove("surge", "fever");
    show(ready);
    resize();
    startButton.focus({ preventScroll: true });
  }

  function stats() {
    const s = session;
    const remaining = Math.ceil(s.remainingMs / 1000);
    if (remaining !== lastSecond) {
      if (remaining > 0 && remaining <= 10) play("tick");
      lastSecond = remaining;
      if (remaining && !test) sync.send({ type: "playing", modeId: mode.id, score: s.score, remaining });
    }
    setText(time, (Math.ceil(s.remainingMs / 100) / 10).toFixed(1) + "s");
    progress.style.transform = "scaleX(" + s.remainingMs / s.durationMs + ")";
    setText(score, number(s.score));
    setText(combo, "×" + s.multiplier);
    setText(accuracy, s.shotsFired ? percent(s.hits, s.shotsFired) + "%" : "—");
    setText(reaction, s.hits ? s.reactionSamplesMs.at(-1) + "ms" : "—");
    setText(streak, "Streak " + s.combo);
    const expired = s.lostAtMs !== null && s.clockMs - s.lostAtMs < 1250;
    if (goal.classList.contains("expired") !== expired) goal.classList.toggle("expired", expired);
    setText(
      goal,
      expired
        ? "Target expired · streak lost"
        : s.multiplier === 5
          ? "OVERDRIVE ×5"
          : 20 - s.combo + " to Overdrive",
    );
    const fever = s.multiplier === 5;
    if (game.classList.contains("fever") !== fever) game.classList.toggle("fever", fever);
    if (game.classList.contains("surge") !== s.surge) game.classList.toggle("surge", s.surge);
    meter.style.transform = "scaleX(" + Math.min(1, s.combo / 20) + ")";
    setText(phase, s.surge ? "SKY SURGE" : fever ? "OVERDRIVE ×5" : "Live");
  }

  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!test) sync.send({ type: "idle" });
    audio.hush();
    play("finish");
    summary = getSessionSummary(session);
    const s = summary;
    show(result);
    result.style.setProperty("--tier", s.rank.color);
    select("#finished-mode").textContent = mode.label;
    select("#result-tier").textContent = s.rank.tier;
    select("#result-score").textContent = number(s.score);
    const totals = [count(s.hits, "hit"), count(s.bullseyes, "bullseye")];
    if (mode.id !== "precision") totals.push(count(s.links, "link"));
    totals.push(count(s.decoyHits, "hazard"));
    select("#result-info").textContent = totals.join("  ·  ");
    const ms = (n) => (s.hits ? n + " ms" : "—");
    const cells = [
      ["Accuracy", s.accuracyPct + "%"],
      ["Bullseye rate", s.bullseyePct + "%"],
      ["Mean offset", s.hits ? s.meanOffsetPx.toFixed(1) + " px" : "—"],
      ["Mean reaction", ms(s.avgReactionMs)],
      ["Median reaction", ms(s.medianReactionMs)],
      ["Best reaction", ms(s.bestReactionMs)],
      ["Best streak", s.maxCombo],
      ["Overdrive", (s.overdriveMs / 1000).toFixed(1) + " s"],
      ["Overdrive uptime", s.overdrivePct + "%"],
    ];
    select("#result-stats").replaceChildren(
      ...cells.map(([label, value]) => {
        const block = el("div");
        block.append(el("small", "", label), el("b", "", value));
        return block;
      }),
    );
    resize();
    select("#next").focus({ preventScroll: true });
  }

  function render() {
    if (session.status === "finished") {
      finish();
      return;
    }
    stats();
    arena.draw(session);
  }
  function animate() {
    tickSession(session, performance.now());
    render();
    if (session.status === "running") frame = requestAnimationFrame(animate);
  }

  function start() {
    if (session) return;
    lastSecond = -1;
    show(game);
    select("#run-name").textContent = mode.label;
    coordinates.textContent = mode.id === "precision" ? "Offset —" : "X 0000  Y 0000";
    arena.resize(mode.id);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    play("start");
    session = createSession(mode.id, performance.now(), seed);
    animate();
  }

  function position(event) {
    const box = canvas.getBoundingClientRect();
    return [
      ((event.clientX - box.left) * WIDTH) / box.width,
      ((event.clientY - box.top) * HEIGHT) / box.height,
    ];
  }
  canvas.addEventListener("pointermove", (event) => {
    if (session?.status !== "running" || mode.id === "precision") return;
    const [x, y] = position(event).map((n) => String(Math.round(n)).padStart(4, "0"));
    setText(coordinates, "X " + x + "  Y " + y);
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (session?.status !== "running" || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const now = performance.now();
    const at = event.timeStamp >= session.startedAtMs && event.timeStamp <= now ? event.timeStamp : now;
    const shot = registerShot(session, ...position(event), at);
    if (shot.outcome !== "ignored") {
      arena.feedback(shot);
      if (mode.id === "precision") {
        coordinates.textContent =
          shot.reactionMs !== undefined
            ? "Offset " + Math.hypot(shot.dx, shot.dy).toFixed(1) + " px"
            : shot.label;
      }
      play(shot.overdrive ? "overdrive" : shot.linked ? "link" : shot.outcome);
    }
    render();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!summary || pending || form.hidden) return;
    pending = true;
    const completed = session;
    const submit = form.querySelector("button");
    const message = select("#saved");
    submit.disabled = true;
    try {
      const run = await createRun(completed, { handle: select("#handle").value, test });
      if (session !== completed) return;
      const saved = await ledger.add(run);
      latest = run.id;
      if (!test) sync.send({ type: "posted", latest, high: saved.high });
      refresh();
      if (session !== completed) return;
      form.hidden = true;
      message.hidden = false;
      const success = el("b", "", test ? "Test run saved" : "#" + saved.placement + " today · " + run.handle);
      message.replaceChildren(success, el("small", "", "SHA-256  " + run.receipt.slice(0, 16) + "…"));
      select("#next").focus({ preventScroll: true });
    } catch {
      if (session !== completed) return;
      notice("Score could not be stored. Check browser storage and use HTTPS or localhost, then try again.");
      submit.disabled = false;
    } finally {
      if (session === completed) pending = false;
    }
  });

  for (const button of all("[data-mode]")) {
    button.style.setProperty("--mode", GAME_MODES[button.dataset.mode].accent);
    button.addEventListener("click", () => changeMode(button.dataset.mode));
  }
  startButton.addEventListener("click", start);
  select("#next").addEventListener("click", reset);
  select("#reset").addEventListener("click", reset);
  document.addEventListener("keydown", (event) => {
    if (
      !(event.target instanceof Element) ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.target.closest("input,textarea,[contenteditable=true]")
    )
      return;
    if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      reset();
    } else if (
      !session &&
      (event.code === "Space" || event.key === "Enter") &&
      (!event.target.closest("button,a") ||
        event.target.closest(".start") ||
        (event.code === "Space" && event.target.closest("[data-mode]")))
    ) {
      event.preventDefault();
      start();
    }
  });
  new ResizeObserver(resize).observe(stage);
  changeMode("sprint");
  return {
    update(view) {
      sidebar(view, latest);
    },
    leave() {
      if (session) reset();
    },
  };
}
