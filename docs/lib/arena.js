import { BULLSEYE, HEIGHT, LINK_MS, TARGET_TYPES, WIDTH } from "./rules.js";
import { circle, glow, gradient, line, polygon, surface, TAU } from "./draw.js";
import { paintSky } from "./sky.js";

function diamond(ctx, r, fill, edge, weight) {
  polygon(ctx, [0, -r, r, 0, 0, r, -r, 0], fill, edge, weight);
}

function trail(ctx, r, angle, extent) {
  ctx.save();
  ctx.rotate(angle);
  const flare = gradient(ctx, -extent, 0, -r * 0.2, 0, "#FF9A0000", "#FFAA1377", "#FFF495");
  polygon(ctx, [0, -r, -extent, r * 0.12, 0, r], flare);
  for (let i = -2; i <= 2; i++) {
    line(ctx, -extent * (0.73 + (i % 3) * 0.08), i * r * 0.29, -4, i * r * 0.43, flare, 2);
  }
  ctx.restore();
}

function chevron(ctx, x, r) {
  polygon(
    ctx,
    [x - r * 0.4, -r, x + r * 0.4, -r, x + r * 1.2, 0, x + r * 0.4, r, x - r * 0.4, r, x + r * 0.32, 0],
    "#FFFDEB",
  );
}

function orb(ctx, type, r, color) {
  const shade = ctx.createRadialGradient(-r * 0.27, -r * 0.36, 0, 0, 0, r);
  const tones = {
    core: ["#98F7FF", "#0088F9", "#034FCE", "#6CF2FF"],
    apex: ["#FFF9AA", "#F68D03", "#CA4905", "#FFEA72"],
    chain: ["#F6CDFF", "#A776FF", "#562AD1", "#E2C8FF"],
  }[type];
  shade.addColorStop(0, tones[0]);
  shade.addColorStop(0.46, tones[1]);
  shade.addColorStop(0.88, tones[2]);
  shade.addColorStop(1, tones[3]);
  circle(ctx, 0, 0, r, shade, color, 1.5);
  circle(ctx, 0, 0, r * 0.72, null, "#FFFFFF86", 1.3);
  circle(ctx, 0, 0, r * BULLSEYE, tones[2], "#FCFFFF", 1.8);
  if (type === "core") {
    circle(ctx, 0, 0, r * 0.15, "#F7FFFF");
  } else if (type === "apex") {
    chevron(ctx, -r * 0.26, r * 0.3);
    chevron(ctx, r * 0.03, r * 0.3);
  }
}

export function paintTarget(ctx, target, now, reduced = false) {
  const { x, y, radius: r, type, vx, vy } = target;
  const age = now - target.spawnedAtMs;
  const life = Math.max(0, Math.min(1, 1 - age / target.lifeMs));
  const color = TARGET_TYPES[type].color;
  ctx.save();
  ctx.translate(x, y);
  const angle = Math.atan2(vy || 0, vx || 1);
  if (type === "apex") {
    ctx.rotate(angle);
    trail(ctx, r, 0, Math.min(r * 4, r * 1.5 + age * Math.hypot(vx, vy)));
  }
  glow(ctx, 0, 0, r * 2.05, color + "7F");
  ctx.lineJoin = "round";
  if (type === "decoy") {
    const pulse = reduced ? 0 : Math.sin(age / 154);
    diamond(ctx, r * 1.25 + 1.5 * pulse, "#FF34411A", "#FF6D7B", 1.5);
    diamond(ctx, r, gradient(ctx, -r, -r, r, r, "#FF748D", "#A6092E", "#530725"), color, 3);
    diamond(ctx, r * 0.71, "#380A24", "#FF9EAB", 1.6);
    ctx.lineCap = "round";
    const c = r * 0.255;
    line(ctx, -c, -c, c, c, "#FFF0F0", 5);
    line(ctx, c, -c, -c, c, "#FFF0F0", 5);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      polygon(ctx, [-5, -r * 1.24, 0, -r * 1.4, 5, -r * 1.24], color);
    }
  } else {
    circle(ctx, 0, 0, r + 6, "#061533CB", color + "88", 1.8);
    orb(ctx, type, r, color);
    if (type === "chain") {
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 " + Math.round(r * 0.48) + "px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(target.end, 0, 1);
      for (let i = 0; i < 2; i++) {
        ctx.rotate(Math.PI);
        line(ctx, 0, -r - 2, 0, -r - 10, "#F5D9FF", 3);
      }
    }
    if (type === "apex") ctx.rotate(-angle);
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, -Math.PI / 2, TAU * life - Math.PI / 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = life < 0.2 ? "#FFF" : { core: "#41D9FF", chain: "#D2AEFF", apex: "#FFCB41" }[type];
    ctx.stroke();
    if (life < 1) circle(ctx, Math.sin(life * TAU) * (r + 6), -Math.cos(life * TAU) * (r + 6), 2.2, "white");
  }
  ctx.restore();
}

function cable(ctx, a, b, hot, now) {
  ctx.save();
  line(ctx, a.x, a.y, b.x, b.y, "#201343", 7);
  line(ctx, a.x, a.y, b.x, b.y, hot ? "#DCC4FF" : "#7543E2", 4);
  ctx.setLineDash([6, 5]);
  ctx.lineDashOffset = -now / 36;
  line(ctx, a.x, a.y, b.x, b.y, hot ? "#7C3BEE" : "#F0CBFF", 2);
  ctx.restore();
}

export function targetBadge(canvas) {
  const ctx = surface(canvas, 100, 100);
  if (!ctx) return;
  const type = canvas.dataset.target;
  const target = { x: 50, y: 50, type, vx: 0.15, vy: 0, radius: 35, spawnedAtMs: 0, lifeMs: 1000 };
  if (type === "chain") {
    const a = { ...target, x: 28, y: 62, end: 1, radius: 20 };
    const b = { ...target, x: 72, y: 37, end: 2, radius: 20 };
    cable(ctx, a, b, false, 0);
    paintTarget(ctx, a, 70, true);
    paintTarget(ctx, b, 70, true);
  } else {
    if (type === "apex") target.x = 56;
    paintTarget(ctx, target, 110, true);
  }
}

function burst(ctx, shot, now, reduced) {
  const t = (now - shot.atMs) / 690;
  const { x, y, outcome, bullseye } = shot;
  const bad = outcome === "miss" || outcome === "decoy";
  const tint = bad ? "#FF566A" : { core: "#38D4FF", apex: "#FFD454", chain: "#CEA9FF" }[shot.type];
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - t) * 1.8);
  const progress = reduced ? 0.25 : 1 - (1 - t) ** 3;
  if (t < 0.7) {
    ctx.save();
    ctx.globalAlpha *= 1 - t / 0.7;
    circle(ctx, x, y, 10 + progress * 53, null, tint, 3 - progress * 2);
    if (bullseye) circle(ctx, x, y, 6 + progress * 38, null, "white", 2 - progress);
    glow(ctx, x, y, 42 + progress * 18, tint + "A1");
    if (!reduced) {
      const direction = Math.atan2(shot.dy || 0, shot.dx || 1);
      const sparks = bullseye ? 21 : 13;
      for (let k = 0; k < sparks; k++) {
        const angle = (k * TAU) / sparks + direction + shot.atMs * 0.05;
        const dist = 12 + progress * (32 + (k % 4) * 11 + 15 * Math.cos(angle - direction));
        const dx = Math.cos(angle),
          dy = Math.sin(angle);
        const length = k % 3 ? 7 : 16;
        line(
          ctx,
          x + dx * dist,
          y + dy * dist,
          x + dx * (dist + length),
          y + dy * (dist + length),
          k % 4 ? tint : "white",
          k % 3 ? 2 : 3,
        );
      }
    }
    ctx.restore();
  }
  const tx = Math.max(105, Math.min(WIDTH - 105, x));
  const ty = Math.max(60, y - 28 - (reduced ? 0 : 28 * t));
  ctx.textAlign = "center";
  ctx.font = "800 19px 'Plus Jakarta Sans', sans-serif";
  ctx.strokeStyle = "#061329";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeText(shot.label, tx, ty);
  ctx.fillStyle = bad ? "#FF8996" : "white";
  ctx.fillText(shot.label, tx, ty);
  if (!bad) {
    ctx.font = "700 14px 'JetBrains Mono', monospace";
    ctx.fillStyle = tint;
    const detail = shot.reactionMs + " ms  ·  " + Math.hypot(shot.dx, shot.dy).toFixed(1) + " px";
    ctx.strokeText(detail, tx, ty + 19);
    ctx.fillText(detail, tx, ty + 19);
  }
  ctx.restore();
}

export function createArena(canvas, scenery) {
  let ctx,
    effects = [],
    shake = null,
    overdriveAt = -Infinity;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function reset() {
    effects.length = 0;
    shake = null;
    overdriveAt = -Infinity;
    scenery.style.transform = "";
    ctx?.clearRect(0, 0, WIDTH, HEIGHT);
  }

  function resize(mode) {
    paintSky(scenery, mode, "arena");
    ctx = surface(canvas, WIDTH, HEIGHT);
  }

  function feedback(shot) {
    if (shot.outcome === "ignored") return;
    if (shot.bullseye || shot.outcome === "decoy") shake = shot;
    if (shot.overdrive) overdriveAt = shot.atMs;
    if (effects.length === 10) effects.shift();
    effects.push(shot);
  }

  function draw(s) {
    if (!ctx) return;
    const now = s.clockMs,
      reduced = motion.matches;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    if (shake) {
      const t = (now - shake.atMs) / 145;
      if (reduced || t >= 1) {
        shake = null;
        scenery.style.transform = "";
      } else {
        const a = (shake.bullseye ? 2.5 : 5) * (1 - t) ** 2;
        // Shake only the artwork. The painted targets stay on their hitboxes.
        scenery.style.transform = "translate(" + Math.cos(24 * t) * a + "px," + Math.sin(33 * t) * a + "px)";
      }
    }
    if (s.surge) {
      const pulse = reduced ? 0.7 : 0.6 + 0.33 * Math.cos((s.remainingMs * TAU) / 970);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = "#38DFFF";
      ctx.lineWidth = 7;
      ctx.strokeRect(1, 1, WIDTH - 2, HEIGHT - 2);
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((Math.PI * i) / 2);
        const x = [0, 0, -WIDTH, -HEIGHT][i],
          y = [0, -WIDTH, -HEIGHT, 0][i];
        const length = i % 2 ? HEIGHT : WIDTH;
        ctx.fillStyle = gradient(ctx, 0, y, 0, y + 36, "#0095FF99", "#0095FF00");
        ctx.fillRect(x, y, length, 36);
        ctx.restore();
      }
      ctx.restore();
    }
    let first;
    for (const t of s.targets) {
      if (t.type !== "chain") continue;
      if (first || s.link) {
        cable(ctx, first || s.link, t, !!s.link, reduced ? 0 : now);
        if (s.link) {
          circle(ctx, s.link.x, s.link.y, 8, "#D9C3FF");
          circle(ctx, s.link.x, s.link.y, 9 + (15 * (s.link.until - now)) / LINK_MS, null, "#DABAFF", 2);
        }
      }
      first = t;
    }
    for (const t of s.targets) paintTarget(ctx, t, now, reduced);
    while (effects.length && now - effects[0].atMs >= 690) effects.shift();
    for (const shot of effects) burst(ctx, shot, now, reduced);
    if (now - overdriveAt < 1050 && s.multiplier === 5) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = "#FFCC55";
      ctx.font = "800 21px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("OVERDRIVE ×5!", WIDTH / 2, HEIGHT - 22);
      ctx.restore();
    }
  }
  return { reset, resize, feedback, draw };
}
