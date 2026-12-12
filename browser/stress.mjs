// This probe is injected by Chromium before the page loads. No instrumentation ships with the game.
export function lifecycleProbe() {
  const frames = new Map(),
    timers = new Set(),
    intervals = new Set(),
    listeners = new Set();
  let serial = 0,
    clock = 10000;
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  const later = window.setTimeout,
    cancel = window.clearTimeout;
  const repeat = window.setInterval,
    stop = window.clearInterval;
  const capture = (options) => (typeof options === "boolean" ? options : !!options?.capture);

  EventTarget.prototype.addEventListener = function (type, fn, options) {
    const key = { owner: this, type, fn, capture: capture(options) };
    const exists = Array.from(listeners).some(
      (l) => l.owner === this && l.type === type && l.fn === fn && l.capture === key.capture,
    );
    if (!exists) listeners.add(key);
    return add.call(this, type, fn, options);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, options) {
    for (const l of listeners) {
      if (l.owner === this && l.type === type && l.fn === fn && l.capture === capture(options))
        listeners.delete(l);
    }
    return remove.call(this, type, fn, options);
  };
  Object.defineProperty(performance, "now", { value: () => clock });
  window.requestAnimationFrame = (fn) => {
    frames.set(++serial, fn);
    return serial;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.setTimeout = (fn, ms, ...args) => {
    const id = later(() => {
      timers.delete(id);
      fn(...args);
    }, ms);
    timers.add(id);
    return id;
  };
  window.clearTimeout = (id) => {
    timers.delete(id);
    cancel(id);
  };
  window.setInterval = (...args) => {
    const id = repeat(...args);
    intervals.add(id);
    return id;
  };
  window.clearInterval = (id) => {
    intervals.delete(id);
    stop(id);
  };

  window.lifecycle = {
    counts: () => ({
      frames: frames.size,
      timers: timers.size,
      intervals: intervals.size,
      listeners: listeners.size,
    }),
    advance(ms) {
      clock += ms;
      const scheduled = [...frames];
      for (const [id, fn] of scheduled) if (frames.delete(id)) fn(clock);
    },
    plant() {
      const callback = () => {};
      const id = requestAnimationFrame(callback);
      const timeout = setTimeout(callback, 90000);
      const interval = setInterval(callback, 90000);
      document.addEventListener("example", callback);
      const planted = this.counts();
      cancelAnimationFrame(id);
      clearTimeout(timeout);
      clearInterval(interval);
      document.removeEventListener("example", callback);
      return planted;
    },
  };
}

export function consecutiveRounds(count) {
  const probe = window.lifecycle;
  const node = (selector) => document.querySelector(selector);
  const phase = () => node("#stage").dataset.phase;
  const key = (value) =>
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
  const baseline = probe.counts();
  const planted = probe.plant();
  const totals = { started: 0, finished: 0, resets: 0, next: 0, early: 0 };
  function check(condition, reason) {
    if (!condition)
      throw new Error(reason + " at round " + totals.started + " · " + JSON.stringify(probe.counts()));
  }
  const same = () => JSON.stringify(probe.counts()) === JSON.stringify(baseline);
  check(baseline.frames === 0 && baseline.listeners > 5 && same(), "Probe is not armed cleanly");
  for (const name of Object.keys(baseline))
    check(planted[name] === baseline[name] + 1, "Undetected leak " + name);
  for (let i = 0; i < count; i++) {
    const mode = ["sprint", "pro", "precision"][i % 3];
    const duration = [45000, 60000, 30000][i % 3];
    node('[data-mode="' + mode + '"]').click();
    node(".start").click();
    totals.started++;
    check(phase() === "running" && probe.counts().frames === 1, "Expected one animation loop");
    probe.advance(220);
    const canvas = node("#range");
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: box.left + 5,
        clientY: box.top + 5,
        isPrimary: true,
        bubbles: true,
      }),
    );
    check(node("#accuracy").textContent === "0%", "Pointer was not processed");
    probe.advance(duration - 10220);
    check(phase() === "running" && probe.counts().frames === 1, "Lost or duplicated animation frame");
    check(node("#time").textContent === "10.0s", "Unexpected countdown");
    probe.advance(10001);
    check(phase() === "finished" && !node("#result").hidden && same(), "Unclean finish");
    totals.finished++;
    node("#handle").value = "LAST PLAYER";
    if (i % 2) {
      key("r");
      totals.resets++;
    } else {
      node("#next").click();
      totals.next++;
    }
    check(phase() === "idle" && same(), "Residual frame, timer or listener");
    check(
      !node("#handle").value &&
        !node("#result-stats").childElementCount &&
        !node("#result-score").textContent,
      "Previous player's unsaved result was retained",
    );
    if (i % 10 === 0) {
      node(".start").click();
      probe.advance(540);
      key("R");
      totals.early++;
      check(phase() === "idle" && same(), "Residual resources after active reset");
    }
  }
  return { baseline, planted, final: probe.counts(), totals };
}
