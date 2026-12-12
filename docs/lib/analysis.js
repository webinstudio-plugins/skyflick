import { circle, glow, gradient, line, polygon, surface, TAU } from "./draw.js";

export function plotHits(canvas, scatter) {
  const ctx = surface(canvas, 196, 196);
  if (!ctx) return;
  ctx.translate(98, 98);
  glow(ctx, 0, 0, 96, "#0264C345");
  for (let i = 1; i <= 4; i++) circle(ctx, 0, 0, i * 21, i === 1 ? "#0095FF22" : null, "#6BC6FF52", 1);
  for (let i = 0; i < 48; i++) {
    line(ctx, 0, 85, 0, i % 3 ? 89 : 92, "#91BDE47A", 1);
    if (!(i % 6)) line(ctx, 0, 0, 0, 84, "#A4CAED2F", 1);
    ctx.rotate(TAU / 48);
  }
  for (const sample of scatter) {
    const x = sample.dx * 2.1,
      y = sample.dy * 2.1;
    if (sample.bullseye) circle(ctx, x, y, 3.4, "#4CE9FF", "#09203A", 0.8);
    else polygon(ctx, [x, y - 4.2, x + 4.2, y, x, y + 4.2, x - 4.2, y], "#FFBC4D", "#09203A", 0.8);
  }
  line(ctx, -5, 0, 5, 0, "white", 1.3);
  line(ctx, 0, -5, 0, 5, "white", 1.3);
  const count = scatter.filter((hit) => hit.bullseye).length;
  canvas.setAttribute(
    "aria-label",
    count + " of " + scatter.length + " hits inside the bullseye, 10 pixels per ring",
  );
}

// Tier crest with individually cut vanes. The number of illuminated bars follows the tier.
export function crest(canvas, rank) {
  const ctx = surface(canvas, 240, 152);
  if (!ctx) return;
  const color = rank.color;
  const level = ["ROOKIE", "CONTENDER", "VANGUARD", "STRATOSPHERE", "SKY APEX"].indexOf(rank.tier);
  ctx.translate(120, 72);
  glow(ctx, 0, 0, 109, color + "50");
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    for (let i = 0; i < 3; i++) {
      const y = i * 21;
      polygon(
        ctx,
        [31, y - 26, 115 - i * 13, y - 46, 96 - i * 15, y - 20, 34, y - 6],
        gradient(ctx, 30, 0, 95, 0, "#6581A7", color, "#FFFFFF"),
      );
      polygon(ctx, [31, y - 18, 103 - i * 13, y - 35, 96 - i * 15, y - 20, 34, y - 6], "#0A306264");
    }
    ctx.restore();
  }
  polygon(
    ctx,
    [0, -68, 51, -30, 43, 26, 0, 72, -43, 26, -51, -30],
    gradient(ctx, -50, -53, 39, 60, "#FFF", color, "#213652", color),
  );
  polygon(ctx, [0, -57, 42, -25, 34, 20, 0, 58, -34, 20, -42, -25], "#05182C");
  polygon(ctx, [0, -42, 32, -2, 0, 32, -32, -2], color);
  polygon(ctx, [0, -42, 0, 1, -32, -2], "#FFFA");
  polygon(ctx, [0, 1, 32, -2, 0, 32], "#05305766");
  polygon(ctx, [6, -29, -14, 2, -2, 2, -6, 20, 15, -7, 3, -7], "#FFFFFF");
  for (let i = 0; i < 5; i++)
    circle(ctx, (i - 2) * 11, 36 - Math.abs(i - 2) * 4, 3, i <= level ? color : "#3E5873");
}
