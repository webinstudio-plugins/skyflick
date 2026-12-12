import { GAME_MODES } from "./rules.js";
import {
  boothKey,
  checksum,
  dailyCsv,
  localDay,
  publicKeyHex,
  signExport,
  verifyExport,
} from "./receipts.js";
import { select, el, number, template } from "./ui.js";

function download(filename, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = el("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function inspect(run) {
  const panel = select("#inspection");
  if (!run) {
    panel.replaceChildren(
      el("p", "empty", "Select a completed run to view its SHA-256 receipt and replay checks."),
    );
    return;
  }
  const values = [
    ["Callsign", run.handle],
    ["Mode", GAME_MODES[run.modeId].label],
    ["Score", number(run.score)],
    ["Tier", run.rank],
    ["Posted", new Date(run.at).toLocaleTimeString("en-US")],
    ["Seed", run.seed],
    ["Replayed inputs", run.trace.length],
    ["Bullseyes", run.bullseyes + " / " + run.hits],
    ["Mean offset", run.meanOffsetPx + " px"],
    ["Hazards", run.decoyHits],
  ];
  const list = el("dl");
  for (const [key, value] of values) list.append(el("dt", "", key), el("dd", "", value));
  panel.replaceChildren(
    el("b", "valid", "Checksum and replay match"),
    list,
    el("span", "eyebrow", "SHA-256 receipt"),
    el("code", "", run.receipt),
  );
}

export function operator({ ledger, storage, sync, refresh }) {
  const day = select("#day"),
    status = select("#ops-status"),
    entries = select("#entries"),
    demo = select("#demo");
  const csv = select("#export-csv"),
    json = select("#export-json"),
    clear = select("#clear"),
    dialog = select("#confirm");
  let current,
    selected,
    key,
    localKey,
    clearDay,
    today = localDay();
  day.value = today;
  day.max = today;
  function feedback(text, error = false) {
    status.textContent = text;
    status.classList.toggle("problem", error);
  }
  function signingReady() {
    json.disabled = !key || !current?.live.length;
  }
  async function setupSigning() {
    select("#fingerprint").textContent = "Preparing local signing key…";
    try {
      key = await boothKey();
      localKey = await publicKeyHex(key);
      const fingerprint = await checksum(localKey);
      select("#fingerprint").textContent = "Booth key  ·  " + fingerprint.slice(0, 16);
      select("#fingerprint").title = fingerprint;
      signingReady();
    } catch {
      select("#fingerprint").textContent = "Signing needs local site storage and HTTPS or localhost.";
    }
  }
  function update(view) {
    current = view;
    const archived = view.day !== today;
    demo.disabled = !storage || archived;
    demo.textContent = archived ? "TV lineup" : view.demo ? "Show live scores" : "Load demo scores";
    select("#demo-status").textContent = archived
      ? "Select today to switch the TV lineup."
      : view.demo
        ? "Demo lineup visible. Real scores stay separate."
        : "Live scores only. Test runs stay off the board.";
    select("#counts").textContent =
      view.live.length + " live  ·  " + view.tests.length + (view.tests.length === 1 ? " test" : " tests");
    clear.disabled = view.tests.length === 0;
    csv.disabled = view.live.length === 0;
    signingReady();
    const invalid = select("#invalid");
    invalid.hidden = !view.invalid.length;
    if (view.invalid.length)
      invalid.textContent =
        view.invalid.length +
        " failed integrity checks. Excluded from standings and exports. " +
        view.invalid.map((id) => id.split(":").at(-1).slice(0, 12)).join(", ");
    const rows = [...view.live, ...view.tests];
    const focused = rows.find((r) => r.id === selected) || rows[0];
    selected = focused?.id;
    entries.replaceChildren(
      ...rows.map((run) => {
        const row = template("#entry-template");
        row.dataset.id = run.id;
        row.setAttribute("aria-pressed", String(run.id === selected));
        const kind = row.querySelector(".kind");
        kind.classList.add(run.kind);
        kind.textContent = run.kind;
        row.querySelector(".handle").textContent = run.handle;
        row.querySelector("small").textContent = GAME_MODES[run.modeId].label;
        row.querySelector(".short-receipt").textContent = run.receipt.slice(0, 12);
        row.querySelector(".points").textContent = number(run.score);
        return row;
      }),
    );
    if (!rows.length)
      entries.append(
        el(
          "p",
          "empty",
          "No completed runs for this day. Post a score from Play or open a test run to check the setup.",
        ),
      );
    inspect(focused);
  }

  entries.addEventListener("click", (event) => {
    const button = event.target.closest("[data-id]");
    if (!button) return;
    selected = button.dataset.id;
    for (const row of entries.children) row.setAttribute("aria-pressed", String(row === button));
    inspect([...current.live, ...current.tests].find((r) => r.id === selected));
  });
  day.addEventListener("change", () => {
    if (!day.value || !day.validity.valid) day.value = today;
    feedback("");
    refresh();
  });
  demo.addEventListener("click", async () => {
    try {
      ledger.preview(!current.demo);
      sync.send({ type: "refresh" });
      await refresh();
      feedback(current.demo ? "The TV is showing demo scores." : "The TV is showing live scores.");
    } catch {
      feedback("Browser storage is unavailable. Enable site data to switch the board.", true);
    }
  });
  clear.addEventListener("click", () => {
    clearDay = current.day;
    select("#clear-info").textContent = "Remove test runs for " + clearDay + "? Live results will be kept.";
    dialog.returnValue = "cancel";
    dialog.showModal();
  });
  dialog.addEventListener("close", async () => {
    if (dialog.returnValue !== "clear") return;
    try {
      const count = await ledger.clearTests(clearDay);
      sync.send({ type: "refresh" });
      await refresh();
      feedback("Cleared " + count + " test run" + (count === 1 ? "." : "s."));
    } catch {
      feedback("Unable to clear test runs. Check site data permissions.", true);
    }
  });
  async function exportDay(signed) {
    try {
      const view = await ledger.read(day.value);
      if (!view.live.length) return feedback("No verified live runs to export.", true);
      const filename = "skyflick-" + view.day;
      if (signed) {
        const file = await signExport(view.day, view.live, key);
        if (!(await verifyExport(file))) return feedback("The export failed signature verification.", true);
        download(filename + ".json", JSON.stringify(file, null, 2), "application/json");
      } else {
        download(filename + ".csv", dailyCsv(view.live), "text/csv;charset=utf-8");
      }
      feedback(
        "Prepared " +
          (signed ? "signed JSON" : "CSV") +
          " for " +
          view.live.length +
          (view.live.length === 1 ? " verified run." : " verified runs."),
      );
    } catch {
      feedback("Export failed. Check storage and try again.", true);
    }
  }
  csv.addEventListener("click", () => exportDay(false));
  json.addEventListener("click", () => exportDay(true));
  select("#verify").addEventListener("click", () => select("#import").click());
  select("#import").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    try {
      const data = JSON.parse(await file.text());
      if (!(await verifyExport(data)))
        return feedback("Verification failed. The signature or a run receipt is invalid.", true);
      if (data.publicKey !== localKey) {
        const id = await checksum(data.publicKey);
        feedback(
          "Signature is valid for a different key (" +
            id.slice(0, 16) +
            "). Confirm the original booth fingerprint.",
          true,
        );
      } else {
        feedback(
          "Verified this booth’s signature and " +
            data.runs.length +
            (data.runs.length === 1 ? " run receipt for " : " run receipts for ") +
            data.day +
            ".",
        );
      }
    } catch {
      feedback("Verification failed. The file, signature or a run receipt is invalid.", true);
    }
  });
  void setupSigning();
  return {
    day: () => day.value,
    update,
    rollover() {
      if (day.value === today) day.value = localDay();
      today = day.max = localDay();
    },
  };
}
