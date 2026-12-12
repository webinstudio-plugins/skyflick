import { gradient, surface } from "./draw.js";

// Original cut-corner display alphabet. Each glyph is drawn on a 100-unit cap height.
/** @type {Record<string, [number, string]>} */
const alphabet = {
  A: [88, "M0 100 23 0H65L88 100H58L55 82H32L29 100ZM36 60H51L44 22Z"],
  B: [79, "M0 100V0H66L77 12V41L68 50L79 60V88L67 100ZM28 21V39H49V21ZM28 60V79H50V60Z"],
  C: [77, "M0 85V15L15 0H77L71 25H29V75H77L71 100H15Z"],
  D: [80, "M0 0H64L80 16V84L64 100H0ZM29 24V76H51V24Z"],
  E: [72, "M0 0H72L67 23H29V39H65V60H29V77H72L67 100H0Z"],
  F: [71, "M0 0H71L66 25H29V43H63V67H29V100H0Z"],
  G: [82, "M0 85V15L15 0H82L77 24H29V76H54V61H41V42H82V100H15Z"],
  H: [81, "M0 0H29V37H52V0H81V100H52V62H29V100H0Z"],
  I: [29, "M0 0H29V100H0Z"],
  K: [85, "M0 0H29V39L52 0H85L53 48L83 100H49L29 60V100H0Z"],
  L: [69, "M0 0H29V75H69L64 100H0Z"],
  N: [85, "M0 0H30L58 55L56 0H85V100H54L27 46L29 100H0Z"],
  O: [81, "M0 85V15L15 0H66L81 15V85L66 100H15ZM29 24V76H52V24Z"],
  P: [79, "M0 0H65L79 14V54L65 68H29V100H0ZM29 23V45H51V23Z"],
  R: [84, "M0 0H66L80 14V53L66 66L84 100H51L35 68H29V100H0ZM29 23V45H51V23Z"],
  S: [79, "M0 13L13 0H79L74 24H29V36L68 43L79 54V86L65 100H0L5 76H50V64L11 57L0 46Z"],
  T: [79, "M0 0H79V25H54V100H25V25H0Z"],
  U: [81, "M0 0H29V76H52V0H81V85L66 100H15L0 85Z"],
  V: [86, "M0 0H31L44 75L56 0H86L62 100H24Z"],
  W: [117, "M0 0H28L36 61L46 0H71L81 61L89 0H117L98 100H68L58 51L48 100H19Z"],
  X: [83, "M0 0H33L43 29L55 0H83L60 49L83 100H51L40 71L28 100H0L24 49Z"],
  Y: [85, "M0 0H32L44 36L56 0H85L58 61V100H29V61Z"],
};

function word(ctx, text, left, top, height, fill, maxWidth) {
  const units = [...text].reduce((w, ch) => w + alphabet[ch][0] + 7, -7);
  const stretch = Math.min((height * 1.04) / 100, maxWidth / units);
  ctx.save();
  ctx.translate(left + height * 0.2, top);
  ctx.transform(stretch, 0, -height * 0.002, height / 100, 0, 0);
  for (const ch of text) {
    /** @type {[number, string]} */
    const [width, path] =
      text === "FLICK" && ch === "I" ? [50, "M0 0H50V21H39V79H50V100H0V79H11V21H0Z"] : alphabet[ch];
    const glyph = new Path2D(path);
    ctx.fillStyle = Array.isArray(fill) ? gradient(ctx, 0, 0, 0, 100, ...fill) : fill;
    ctx.fill(glyph, "evenodd");
    ctx.translate(width + 7, 0);
  }
  ctx.restore();
}

export function modeTitle(canvas, mode) {
  const ctx = surface(canvas, 440, 164);
  if (!ctx) return;
  const [first, last] = mode.label.toUpperCase().split(" ");
  word(ctx, first, 18, 0, 78, "#F7FAFF", 402);
  word(
    ctx,
    last,
    0,
    86,
    78,
    [mode.accent, { sprint: "#0087FF", pro: "#F57516", precision: "#875AFF" }[mode.id]],
    418,
  );
}

export function wordmark(canvas) {
  const ctx = surface(canvas, 676, 100);
  if (!ctx) return;
  word(ctx, "SKYFLICK", 0, 0, 100, "#F7FAFF", 656);
}
