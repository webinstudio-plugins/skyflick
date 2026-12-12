import { GAME_MODES } from "./rules.js";
import { paintSky } from "./sky.js";
import { select, el, icon, indicator, number, recordList, template } from "./ui.js";

function podiumCard(entry, i, latest) {
  const card = template("#podium-template");
  card.querySelector(".medal-top span").textContent = String(i + 1).padStart(2, "0");
  const rank = card.querySelector(".eyebrow");
  rank.textContent = entry?.rank ?? "Unclaimed";
  if (i === 0) rank.prepend(icon("trophy"));
  const score = card.querySelector(".podium-score");
  score.textContent = entry ? number(entry.score) : "—";
  if (entry) score.append(el("small", "", "PTS"));
  const details = entry
    ? GAME_MODES[entry.modeId].label + "  ·  " + entry.accuracyPct + "% accuracy"
    : "Ready for a new run";
  card.querySelector(".handle").textContent = entry?.handle ?? "Open spot";
  card.querySelector(".podium-meta").textContent = details;
  card.classList.toggle("latest", !!entry && entry.id === latest);
  return card;
}

function tvRow(entry, i, latest) {
  const row = el("tr");
  const values = [
    String(i + 4).padStart(2, "0"),
    entry?.handle ?? "Open spot",
    entry ? GAME_MODES[entry.modeId].label : "—",
    entry ? entry.accuracyPct + "%" : "—",
    entry?.avgReactionMs ? entry.avgReactionMs + " ms" : "—",
    entry ? number(entry.score) : "—",
  ];
  values.forEach((value) => row.append(el("td", "", value)));
  if (!entry) row.className = "unclaimed";
  else if (entry.id === latest) row.className = "latest";
  return row;
}

export function board({ sync }) {
  const root = select("#broadcast");
  const banner = select("#banner");
  const date = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });
  let timer, latest, lastView;

  function display(status, title, details, timeout) {
    clearTimeout(timer);
    const label = el("b", "", title);
    label.prepend(icon(status === "record" ? "trophy" : status === "idle" ? "trend" : "bolt"));
    banner.dataset.state = status;
    banner.replaceChildren(label, el("span", "", details));
    if (timeout) timer = setTimeout(idle, timeout);
  }
  function idle() {
    display("idle", "Today’s top 10", date.format(new Date()));
  }
  function signal(event) {
    if (event.type === "idle") idle();
    if (event.type !== "playing" || !Object.hasOwn(GAME_MODES, event.modeId)) return;
    const timeLeft = event.remaining * 1000 - (Date.now() - event.sentAt);
    if (timeLeft <= 0 || timeLeft > 61000) return;
    const run =
      GAME_MODES[event.modeId].label +
      "  ·  " +
      number(event.score) +
      " pts  ·  " +
      Math.ceil(timeLeft / 1000) +
      "s";
    display("playing", "Now playing", run, timeLeft);
  }

  function update(view, event) {
    if (event.latest) latest = event.latest;
    if (lastView !== undefined && view.demo !== lastView && banner.dataset.state !== "playing") idle();
    lastView = view.demo;
    indicator(view, root);
    select("#podium").replaceChildren(
      ...Array.from({ length: 3 }, (_, i) => podiumCard(view.entries[i], i, latest)),
    );
    select("#tv-rows").replaceChildren(
      ...Array.from({ length: 7 }, (_, i) => tvRow(view.entries[i + 3], i, latest)),
    );
    recordList(root, view.entries);
    const latestRun = view.entries.find((entry) => entry.id === event.latest);
    if (event.type === "posted" && latestRun) {
      const high = event.high && view.entries[0] === latestRun;
      display(
        high ? "record" : "posted",
        high ? "New high score!" : "Score posted",
        latestRun.handle + "  ·  " + number(latestRun.score) + " pts",
        7200,
      );
    }
  }
  const backdrop = select("#tv-sky");
  new ResizeObserver(() => paintSky(backdrop, "sprint", "board")).observe(backdrop);
  idle();
  const recent = sync.latest();
  if (recent?.type === "playing") signal(recent);
  return { signal, update, rollover: idle, leave: idle };
}
