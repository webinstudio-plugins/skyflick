import { circle, gradient, line, polygon } from "./draw.js";
import { records } from "./leaderboard.js";
import { GAME_MODES } from "./rules.js";

export const select = (selector) => document.querySelector(selector);
export const all = (selector) => document.querySelectorAll(selector);
export const template = (selector) => select(selector).content.firstElementChild.cloneNode(true);
const formatter = new Intl.NumberFormat("en-US");
export const number = (value) => formatter.format(value);
export function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

export function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function icon(name) {
  const svg = template("#icon-template");
  svg.firstElementChild.setAttribute("href", "#i-" + name);
  return svg;
}

export function notice(message) {
  const banner = select("#notice");
  banner.hidden = !message;
  banner.textContent = message;
}

// Original flight-helmet avatars. The same callsign always gets the same helmet.
function avatar(canvas, entry) {
  const ctx = canvas.getContext("2d");
  ctx.scale(1.8, 1.8);
  const index =
    entry.kind === "demo"
      ? Number(entry.id.slice(5))
      : [...entry.handle].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const palettes = [
    ["#00CBFF", "#1252C6"],
    ["#CA90FF", "#6737CF"],
    ["#52EACB", "#058574"],
    ["#FFA658", "#EB424A"],
    ["#FF9AD0", "#B13085"],
    ["#BAD1FF", "#4660AD"],
    ["#FFD457", "#A45B04"],
  ];
  const [shine, shade] = palettes[index % palettes.length];
  const ink = "#071229";
  ctx.fillStyle = gradient(ctx, 8, 4, 80, 95, shade, ink);
  ctx.fillRect(0, 0, 100, 100);
  circle(ctx, 50, 52, 39, shade, shine + "86", 1.4);
  for (let i = 0; i < 4; i++) line(ctx, -8, 76 + i * 8, 102, 9 + i * 8, shine + "42", 2);
  ctx.translate(50, 52);
  const type = index % 4;
  for (const side of [1, -1]) {
    ctx.save();
    ctx.scale(side, 1);
    polygon(ctx, [0, -36, 22, -27, 31, -12, 30, 19, 0, 39, -1, 12], side === 1 ? shade : shine);
    polygon(ctx, [0, -29, 16, -23, 27, -7, 12, -12, 0, -6], side === 1 ? shine : "#E5F5FF");
    if (type === 1) polygon(ctx, [6, -12, 29, -40, 28, -4], shine);
    if (type === 2) polygon(ctx, [26, -14, 43, -16, 27, 15, 15, 18], "#D1FFFF");
    if (type === 0) polygon(ctx, [2, -5, 38, -24, 29, 3, 0, 21], "#E3FBFF");
    if (type === 3) polygon(ctx, [0, -33, 32, -22, 38, -6, 8, -13], "#FFDFAA");
    polygon(ctx, [-1, 1, 27, -9, 23, 12, 9, 19, -2, 15], ink);
    polygon(ctx, [5, 5, 21, 0, 14, 8, 8, 9], "#D9FFFF");
    polygon(ctx, [0, 10, 13, 20, 7, 31, 0, 32], side === 1 ? ink : shade);
    polygon(ctx, [13, 19, 29, 10, 25, 24, 6, 35], side === 1 ? shine : "#F3FAFF");
    ctx.restore();
  }
}

export function indicator(view, parent) {
  const badge = parent.querySelector(".indicator");
  badge.classList.toggle("live", !view.demo);
  if (view.demo) badge.textContent = "Demo";
  else badge.replaceChildren(el("i", "dot"), "Today");
}

export function recordList(parent, entries) {
  const list = parent.querySelector(".record-list");
  const { fastest, accurate } = records(entries);
  const rows = [
    ["bolt", "Fastest reaction", fastest, fastest?.bestReactionMs, "ms"],
    ["scope", "Most accurate run", accurate, accurate?.accuracyPct, "%"],
  ].map(([glyph, title, run, value, unit]) => {
    const row = template("#record-template");
    row.querySelector(".record-icon").append(icon(glyph));
    row.querySelector("strong").textContent = title;
    const handle = row.querySelector(".handle");
    handle.textContent = run?.handle ?? "Open record";
    if (run && run.handle.length > 8) handle.classList.add("long");
    const stat = row.querySelector(".record-value");
    stat.textContent = value ?? "—";
    if (run) stat.append(el("span", "", unit));
    return row;
  });
  list.replaceChildren(...rows);
}

export function sidebar(view, latest) {
  const parent = select("#kiosk aside");
  indicator(view, parent);
  recordList(parent, view.entries);
  const rows = Array.from({ length: 5 }, (_, index) => {
    const entry = view.entries[index];
    const row = template("#place-template");
    const position = row.querySelector(".position");
    position.textContent = String(index + 1).padStart(2, "0");
    if (entry) {
      const handle = row.querySelector(".handle");
      handle.textContent = entry.handle;
      if (entry.handle.length > 8) handle.classList.add("long");
      row.querySelector("small").textContent = GAME_MODES[entry.modeId].label;
      row.querySelector(".points").textContent = number(entry.score);
      avatar(row.querySelector("canvas"), entry);
      row.classList.toggle("latest", entry.id === latest);
    } else {
      const help = el("small", "empty", index === 0 ? "Post a score to claim first place" : "Open spot");
      row.replaceChildren(position, help);
    }
    return row;
  });
  select("#rankings").replaceChildren(...rows);
}
