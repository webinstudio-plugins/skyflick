import { browserStorage, connectBooth, createLedger } from "./lib/leaderboard.js";
import { localDay } from "./lib/receipts.js";
import { kiosk } from "./lib/kiosk.js";
import { board } from "./lib/board.js";
import { operator } from "./lib/operator.js";
import { wordmark } from "./lib/lettering.js";
import { select, notice } from "./lib/ui.js";

const params = new URLSearchParams(location.search);
const screens = {
  play: { root: "#kiosk", title: "Booth Arcade", init: kiosk },
  board: { root: "#broadcast", title: "Live TV Board", init: board },
  operator: { root: "#operator", title: "Operator Panel", init: operator },
};
const route = Object.hasOwn(screens, params.get("mode")) ? params.get("mode") : "play";
const screen = screens[route];
document.body.dataset.screen = route;
document.title = "SkyFlick · " + screen.title;
select(screen.root).hidden = false;
const current = select('[data-page="' + route + '"]');
current.setAttribute("aria-current", "page");
current.removeAttribute("target");
select("#sound").hidden = route !== "play";
select("#full").hidden = !document.fullscreenEnabled;
select("#full").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notice("Fullscreen is unavailable in this window.");
  }
});
document.addEventListener("fullscreenchange", () => {
  const full = Boolean(document.fullscreenElement);
  select("#full").setAttribute("aria-label", full ? "Exit fullscreen" : "Enter fullscreen");
  select("#full use").setAttribute("href", full ? "#i-exit" : "#i-full");
});
const logo = select("#wordmark");
wordmark(logo);
new ResizeObserver(() => wordmark(logo)).observe(logo);

const storage = browserStorage();
const ledger = createLedger(storage);
if (!storage) {
  select("#local-status").textContent = "Storage off";
  notice("Browser storage is blocked. Enable site data to post and sync scores.");
}
let page,
  generation = 0,
  midnight,
  posted;
async function refresh(signal = {}) {
  if (signal.type === "playing" || signal.type === "idle") {
    page.signal?.(signal);
    return;
  }
  // Storage and channel updates can overlap. A slower refresh must not swallow a score toast.
  if (signal.type === "posted") posted = signal;
  const request = ++generation;
  try {
    const view = await ledger.read(page.day?.() || localDay());
    if (request === generation) {
      page.update(view, posted || signal);
      posted = null;
    }
  } catch {
    notice("Standings unavailable. Check site storage and reload.");
  }
}
const sync = connectBooth(refresh, storage);
page = screen.init({ storage, ledger, sync, refresh, test: params.get("test") === "1" });
void refresh();
function followDay() {
  const next = new Date();
  next.setHours(24, 0, 0, 0);
  midnight = setTimeout(
    () => {
      page.rollover?.();
      void refresh();
      followDay();
    },
    next.getTime() - Date.now() + 40,
  );
}
followDay();
window.addEventListener("pagehide", (event) => {
  page.leave?.();
  if (event.persisted) return;
  clearTimeout(midnight);
  sync.close();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) void refresh();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { type: "module", updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      if (storage) select("#local-status").textContent = "Offline ready";
    })
    .catch(() => {
      // An air-gapped loopback server can still supply every asset without a cache.
      if (storage) select("#local-status").textContent = "Local sync";
    });
}
