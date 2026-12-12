import { circle, glow, gradient, line, polygon, surface, TAU } from "./draw.js";
import { seededRandom } from "./rules.js";

// Three palettes for the same high-altitude course.
const skies = {
  sprint: ["#031039", "#034DAF", "#099FF8", "#98F4FF", "#2797EC", "#183B99", "#082061", "#36DAFF"],
  pro: ["#220E41", "#71428A", "#E57563", "#FFE1A3", "#FD9462", "#8B3A64", "#361949", "#FFAF30"],
  precision: ["#110D40", "#4326AC", "#8753EC", "#F8C8FF", "#9677FF", "#4F369E", "#231453", "#C99BFF"],
};

function streak(ctx, x, y, dx, dy, width, color) {
  const len = Math.hypot(dx, dy);
  const a = (dy / len) * width,
    b = (-dx / len) * width;
  polygon(ctx, [x - a, y - b, x + dx, y + dy, x + a, y + b], color);
}

function star(ctx, x, y, r, tint) {
  glow(ctx, x, y, r * 2, tint + "77");
  polygon(
    ctx,
    [
      x - r * 1.8,
      y,
      x - 1,
      y - 1,
      x,
      y - r,
      x + 1,
      y - 1,
      x + r * 1.8,
      y,
      x + 1,
      y + 1,
      x,
      y + r,
      x - 1,
      y + 1,
    ],
    "#EBFCFF",
  );
}

function sky(ctx, colors, rng) {
  ctx.fillStyle = gradient(ctx, 0, -45, 45, 399, ...colors.slice(0, 4), colors[4]);
  ctx.fillRect(0, 0, 1000, 480);
  glow(ctx, 753, 242, 365, colors[3] + "BB");
  glow(ctx, 753, 242, 165, "#F9FFFFCF");
  for (let i = 0; i < 250; i++) {
    const x = Math.floor(rng() * 1000),
      y = rng() * 222;
    const r = rng() ** 6;
    if (r > 0.94) star(ctx, x, y, 2 + rng() * 3, colors[7]);
    else circle(ctx, x, y, 0.4 + r, "#DAF7FF9F");
  }
  // Broad light rays converge at the horizon, broken up by high-altitude streaks.
  for (let i = 0; i < 74; i++) {
    const x = rng() * 1530 - 150;
    const y = -5 - rng() * 130;
    const t = rng() * 0.53;
    streak(
      ctx,
      x,
      y,
      (740 - x) * (1 - t),
      (260 - y) * (1 - t),
      1 + rng() ** 4 * 68,
      i % 5 ? "#7BDAFF0A" : "#EEF9FF12",
    );
  }
  for (let i = 0; i < 42; i++) {
    const x = rng() * 1150 - 40,
      y = rng() * 236;
    streak(ctx, x, y, (740 - x) * 0.4, (257 - y) * 0.4, rng() + 0.4, "#D5FCFF56");
  }
}

// Per-lobe highlights follow the sun. Thin slivers and scalloped shadow bands
// connect individual puffs into long, wind-sheared cloud banks.
function bank(ctx, x, y, w, h, colors, rng, near) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 220, h / 105);
  const under = near ? colors[6] : colors[4];
  const mid = near ? colors[5] : colors[3];
  const lit = near ? colors[4] : "#EFFDFF";
  const sizes = [];
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const r = (10 + rng() * 28) * Math.sin(t * Math.PI) ** 0.65 + 1;
    sizes.push([t * 220, -(Math.sin(t * Math.PI) ** 2) * (35 + rng() * 26) - rng() * 11, r]);
  }
  function shape(x0, y0, fill, proportion = 1) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [cx, cy, r] of sizes) {
      ctx.moveTo(cx + x0 + r * 1.45, cy + y0);
      ctx.ellipse(cx + x0, cy + y0, r * 1.45, r * proportion, 0, 0, TAU);
      ctx.rect(cx + x0 - r, cy + y0, r * 2, -cy + 1);
    }
    ctx.fill();
  }
  shape(0, 0, lit);
  shape(x < 730 ? -4 : 4, 3, mid, 0.93);
  shape(x < 730 ? -10 : 10, 13, gradient(ctx, 0, -60, 0, 13, under, mid), 0.87);
  for (let i = 0; i < 18; i++) {
    const px = rng() * 260 - 30,
      py = rng() * 28 - 16;
    streak(ctx, px, py, rng() * 75 + 14, rng() - 3, 0.3 + rng() * 2.5, i % 4 ? mid : lit);
  }
  ctx.restore();
}

function spire(ctx, x, y, w, h, side, front, light, rng) {
  const cap = w * 0.34;
  polygon(ctx, [x, y, x, y - h + cap, x + cap, y - h, x + w, y - h, x + w, y], side);
  polygon(ctx, [x + cap, y - h, x + w, y - h, x + w, y, x + cap, y], front);
  if (h > 48) {
    line(ctx, x + cap, y - h - 14, x + cap, y - h + 32, light, 1);
    line(ctx, x + w - 1, y - h + 5, x + w - 1, y - 8, light, 1.2);
    for (let j = 7; j < h; j += 6) {
      if (rng() > 0.48) line(ctx, x + cap + 1, y - h + j, x + w - 1, y - h + j, light, 0.8);
    }
  }
}

function skyline(ctx, colors, rng) {
  for (let j = 0; j < 2; j++) {
    ctx.save();
    ctx.globalAlpha = j ? 0.73 : 0.4;
    for (let x = 0; x < 1020;) {
      const w = 3 + rng() * (j ? 15 : 10);
      const height = 20 + rng() ** 3 * (28 + Math.min(1, Math.abs(753 - x) / 210) * 95);
      spire(ctx, x, 320 + j * 14, w, height, colors[4], colors[5], colors[3], rng);
      x += w + rng() * 2;
    }
    ctx.restore();
  }
  for (const [x, y, size] of [
    [484, 344, 1.3],
    [907, 320, 1.08],
    [560, 309, 0.7],
    [994, 355, 1.7],
  ]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    spire(ctx, -12, 0, 26, 118, colors[5], colors[6], colors[7], rng);
    line(ctx, 0, -118, 0, -171, colors[6], 2);
    line(ctx, 2, -118, 2, -150, colors[3], 1);
    polygon(ctx, [-22, -112, 1, -125, 25, -118, 16, -103, -15, -103], colors[6]);
    line(ctx, -17, -110, 18, -110, colors[3], 2);
    star(ctx, 0, -171, 4, colors[7]);
    ctx.restore();
  }
}

function course(ctx, colors, rng) {
  const farX = 744,
    farY = 276;
  ctx.save();
  ctx.translate(farX, farY);
  polygon(
    ctx,
    [-800, 240, -56, 0, 50, 0, 465, 240],
    gradient(ctx, 0, 0, -20, 190, colors[4], colors[6], "#040A20"),
  );
  for (let i = -30; i < 31; i++) {
    const x = i * 26;
    line(ctx, x, 225, x * 0.1, 0, i % 4 === 0 ? "#5FCFFF55" : "#85C3FF29", 1);
  }
  for (let i = 0; i < 14; i++) {
    const y = 2 + (i / 14) ** 3 * 224;
    line(ctx, -60 - y * 3.1, y, 46 + y * 1.7, y, "#87C4FF44", 0.95);
  }
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir, 1);
    for (let i = 0; i < 45; i++) {
      const x = 60 + rng() * 632;
      const y = 132 + rng() * 140;
      streak(ctx, x, y, -x * 0.9, -y * 0.9, rng() * 2, i % 5 ? colors[7] + "42" : "#D5FCFFB8");
    }
    polygon(ctx, [56, 0, 82, -2, 727, 160, 670, 263, 406, 233], "#050E2B");
    polygon(ctx, [56, 0, 82, -2, 660, 168, 620, 188], colors[5]);
    polygon(ctx, [54, 0, 60, 0, 518, 231, 477, 230], colors[7]);
    polygon(ctx, [54, 0, 56, 0, 500, 231, 477, 230], "white");
    polygon(ctx, [42, 1, 45, 1, 350, 221, 322, 221], colors[7] + "DF");
    polygon(ctx, [24, 0, 26, 0, 203, 231, 173, 231], colors[4]);
    for (let i = 0; i < 12; i++) {
      const d = 9 * 1.43 ** i;
      polygon(
        ctx,
        [60 + d, d * 0.4, 60 + d * 1.1, d * 0.44, 60 + d * 1.16, d * 0.49, 60 + d, d * 0.42],
        colors[3],
      );
    }
    ctx.restore();
  }
  glow(ctx, 0, 4, 121, colors[7] + "AC");
  ctx.restore();
}

// Foreshortened metallic gate, with cut-out vanes, fine radial gauges and glass core.
function gate(ctx, x, y, scale, colors) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.25);
  ctx.scale(scale * 0.92, scale);
  const light = colors[7];
  const arc = (r, from, length, color, width) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, from, from + length);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  glow(ctx, 0, 0, 230, colors[4] + "D0");
  circle(ctx, 0, 0, 149, colors[6] + "46", "#EAFCFF8F");
  circle(ctx, 8, 8, 129, colors[6] + "66", colors[6], 23);
  circle(ctx, 0, 0, 132, null, "#06173C", 25);
  circle(ctx, 0, 0, 144, null, light, 2);
  circle(ctx, 0, 0, 120, null, "white", 2);
  circle(ctx, 0, 0, 117, null, light, 5);
  circle(ctx, 0, 0, 112, null, "#EAFFFF99");
  for (let i = 0; i < 160; i++) {
    if (i % 4 === 0) arc(107, (i * TAU) / 160, 0.025, "#EEFAFE", 5);
    arc(156, (i * TAU) / 160, 0.008, "#EEFAFEDA", i % 5 ? 3 : 9);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12;
    arc(135, a, 0.46, colors[5], 12);
    arc(139, a, 0.45, colors[4], 5);
    arc(142, a, 0.44, colors[3], 1.4);
    arc(130, a, 0.39, i % 3 ? light : "#FFE886", 3);
    arc(126, a, 0.48, colors[5], 2);
    ctx.save();
    ctx.rotate(a);
    if (i % 3 === 0) {
      polygon(ctx, [119, -7, 134, -21, 165, -13, 173, 4, 148, 14, 121, 9], "#071338");
      polygon(ctx, [135, -21, 165, -13, 173, 4, 150, 0], colors[4]);
      polygon(ctx, [134, -14, 150, -5, 147, 6, 137, 10], light);
      line(ctx, 92, 0, 112, 0, "#EBFFFF", 2);
      glow(ctx, 141, 0, 33, light + "B0");
    }
    ctx.restore();
  }
  glow(ctx, 0, 0, 107, colors[6]);
  circle(ctx, 0, 0, 80, colors[5] + "70", "#B2EFFF", 1);
  circle(ctx, 0, 0, 68, null, light, 5);
  circle(ctx, 0, 0, 62, null, "#D8FDFF", 1);
  const gem = ctx.createRadialGradient(-15, -23, 5, 0, 0, 57);
  gem.addColorStop(0, colors[3]);
  gem.addColorStop(0.25, light);
  gem.addColorStop(0.74, colors[4]);
  gem.addColorStop(0.9, colors[5]);
  gem.addColorStop(1, light);
  circle(ctx, 0, 0, 54, gem, "white", 2);
  circle(ctx, 0, 0, 36, colors[6] + "70", "#E5FFFF", 2);
  circle(ctx, 0, 0, 13, "#F6FFFF");
  glow(ctx, 0, 0, 38, "#FEFFFF95");
  for (let i = 0; i < 4; i++) {
    arc(91, (i * Math.PI) / 2 + 0.21, 1.1, "#E8FFFFCC", 3);
  }
  ctx.restore();
}

function glider(ctx, x, y, scale, angle, palette) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  const bright = palette[7],
    accent = palette[4];
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(1, dir);
    const shine = gradient(ctx, -310, 0, -8, 0, bright + "00", bright + "90", "#EDFFFF");
    polygon(ctx, [-8, 7, -9, 21, -344, 49, -356, 22], shine);
    polygon(ctx, [-10, 12, -10, 17, -303, 33], "#D7FFFF");
    line(ctx, -320, 52, -24, 28, bright, 1.2);
    polygon(ctx, [84, 0, -10, 16, -57, 5, -40, 0], "#071634");
    polygon(ctx, [52, 2, -82, 73, -66, 39, -36, 7], "#041841");
    polygon(ctx, [51, 2, -82, 70, -67, 37, -34, 6], accent);
    polygon(ctx, [48, 2, -69, 49, -61, 33, -14, 5], "#D2F7FF");
    polygon(ctx, [-9, 11, -70, 38, -83, 24, -34, 18], "#102D65");
    polygon(ctx, [42, 3, -45, 7, -62, 18, -10, 19], "#F0FDFF");
    polygon(ctx, [95, 0, -8, 0, -36, 12, 13, 10], dir === 1 ? "#3265A4" : "#E7FCFF");
    polygon(ctx, [46, 0, -22, 0, 17, 6], "#001F45");
    polygon(ctx, [88, 0, 15, 9, 0, 11], "#FFFFFF");
    polygon(ctx, [-9, 9, -64, 11, -63, 20, -23, 20], "#081E42");
    line(ctx, -63, 12, -63, 19, "#E8FFFF", 4);
    glow(ctx, -62, 16, 25, bright + "CB");
    ctx.restore();
  }
  ctx.restore();
}

export function paintSky(canvas, mode = "sprint", scene = "hero") {
  const ctx = surface(canvas, 1000, 480);
  if (!ctx) return;
  const colors = skies[mode],
    rng = seededRandom(603);
  sky(ctx, colors, rng);
  const hero = scene === "hero";
  if (!hero) {
    ctx.save();
    ctx.translate(-90, 100);
    ctx.scale(1.14, 1);
  }
  for (let i = 0; i < 18; i++) {
    bank(ctx, rng() * 1090 - 200, 270 + rng() * 42, 120 + rng() * 140, 25 + rng() * 68, colors, rng, false);
  }
  for (const [x, y, w, h] of [
    [857, 232, 285, 121],
    [905, 169, 323, 141],
    [194, 254, 380, 230],
    [395, 235, 178, 66],
  ]) {
    bank(ctx, x, y, w, h, colors, rng, false);
  }
  skyline(ctx, colors, rng);
  for (let i = 0; i < 15; i++) {
    bank(ctx, rng() * 1200 - 200, 355 + rng() * 45, 160 + rng() * 203, 32 + rng() * 72, colors, rng, i % 2);
  }
  if (hero) {
    for (const [x, y, w, h] of [
      [832, 417, 405, 119],
      [298, 425, 353, 164],
      [910, 458, 336, 226],
    ]) {
      bank(ctx, x, y, w, h, colors, rng, true);
    }
    course(ctx, colors, rng);
    gate(ctx, 734, 195, 0.98, colors);
    glider(ctx, 929, 91, 0.22, 2.56, colors);
    glider(ctx, 483, 117, 0.25, 0.31, colors);
    glider(ctx, 604, 318, 0.98, -0.63, colors);
    star(ctx, 798, 73, 14, colors[7]);
    star(ctx, 642, 190, 8, colors[7]);
    for (let i = 0; i < 32; i++) {
      const x = 294 + rng() * 800,
        y = rng() * 509;
      if (Math.hypot(x - 735, y - 195) < 195) continue;
      streak(ctx, x, y, (738 - x) * 0.23, (232 - y) * 0.2, rng() * 1.6 + 0.6, colors[7] + "BE");
    }
    ctx.fillStyle = gradient(
      ctx,
      60,
      270,
      582,
      333,
      "#050D20",
      "#06132DFA",
      "#07132BE3",
      "#07142E96",
      "#07142E00",
    );
    ctx.fillRect(0, 0, 1000, 480);
    ctx.fillStyle = gradient(ctx, 0, 375, 0, 480, "#030C1D00", "#000B23A6");
    ctx.fillRect(0, 375, 1000, 105);
  } else {
    ctx.restore();
    ctx.fillStyle = gradient(ctx, 0, 0, 0, 480, "#060F22A4", "#051531E0", "#030D23CF");
    ctx.fillRect(0, 0, 1000, 480);
    if (scene === "arena") {
      for (let x = 0; x < 1000; x += 40) line(ctx, x, 0, x, 480, "#80BBFF16");
      for (let y = 0; y < 480; y += 40) line(ctx, 0, y, 1000, y, "#80BBFF16");
      for (let x = 20; x < 1000; x += 80) {
        for (let y = 40; y < 480; y += 80) {
          line(ctx, x - 2, y, x + 2, y, "#8BBAE463");
          line(ctx, x, y - 2, x, y + 2, "#8BBAE463");
        }
      }
    }
  }
}
