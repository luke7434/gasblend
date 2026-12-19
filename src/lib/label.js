// Tank sticker layout:
//   left edge  — MOD at the chosen ppO2, written vertically
//   centre     — analyzed mix as O2/He, written horizontally
//   right edge — fill date, written vertically
// Only analyzed values are ever drawn; callers must pass the analyzer readings.

import { mod, isHypoxic } from "./gas.js";

export const RED = "#ff0000";
export const BLACK = "#000000";

export const DEFAULT_LABEL = {
  widthMm: 50,
  heightMm: 80,
  dpi: 300, // Niimbot B1 Pro. Updated from the printer when it connects.
  ppo2: 1.6,
  water: "salt", // salt or fresh, for MOD
  colorMode: "black", // black | red | hypoxicRed
  redApplies: "mix", // mix | all
  hypoxicThresholdPct: 18,
  dateFormat: "MM/DD/YY",
  density: 3,
  twoColorLabels: false, // true only when Niimbot black/red labels are loaded
};

// Settings come from text boxes. Turn them into safe numbers so a blank or
// half-typed box can never produce an empty or broken sticker.
const clampNum = (v, min, max, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : d;
};
export function normalizeLabel(cfg = {}) {
  const d = DEFAULT_LABEL;
  return {
    ...d,
    ...cfg,
    widthMm: clampNum(cfg.widthMm, 15, 100, d.widthMm),
    heightMm: clampNum(cfg.heightMm, 10, 200, d.heightMm),
    dpi: clampNum(cfg.dpi, 100, 600, d.dpi),
    ppo2: clampNum(cfg.ppo2, 1, 1.8, d.ppo2),
    hypoxicThresholdPct: clampNum(cfg.hypoxicThresholdPct, 5, 21, d.hypoxicThresholdPct),
    density: Math.round(clampNum(cfg.density, 1, 5, d.density)),
    water: cfg.water === "fresh" ? "fresh" : "salt",
    colorMode: ["black", "red", "hypoxicRed"].includes(cfg.colorMode) ? cfg.colorMode : "black",
    redApplies: cfg.redApplies === "all" ? "all" : "mix",
    twoColorLabels: cfg.twoColorLabels === true,
  };
}

export function labelReady({ o2, he }) {
  const o = Number(o2), h = Number(he);
  if (o2 === "" || o2 == null || he === "" || he == null) return "Enter the analyzed O₂ and He before printing.";
  if (!(o > 0 && o <= 100)) return "Analyzed O₂ must be between 0 and 100%.";
  if (!(h >= 0 && h < 100)) return "Analyzed He must be between 0 and 100%.";
  if (o + h > 100) return "Analyzed O₂ plus He cannot be more than 100%.";
  return null;
}

export function formatDate(date, fmt = "MM/DD/YY") {
  let d = date instanceof Date ? date : new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) d = new Date(); // blank or bad date: use today
  const p = (n) => String(n).padStart(2, "0");
  const map = { YYYY: d.getFullYear(), YY: p(d.getFullYear() % 100), MM: p(d.getMonth() + 1), DD: p(d.getDate()) };
  return fmt.replace(/YYYY|YY|MM|DD/g, (k) => map[k]);
}

const trim = (n) => String(Math.round(Number(n) * 10) / 10);

// Mix as shown on stickers and lists: "32%" for nitrox (no helium), "21/35" for trimix.
export function mixText(o2, he) {
  return Number(he) > 0 ? `${trim(o2)}/${trim(he)}` : `${trim(o2)}%`;
}

// Line above the mix: what kind of gas it is.
export function mixCaption(o2, he, hypoxic) {
  const base = Number(he) > 0 ? "O₂/He" : Number(o2) === 21 ? "Air" : "Nitrox";
  return hypoxic ? `${base} · HYPOXIC` : Number(he) > 0 ? "O₂ / He" : base;
}

export function labelContent({ o2, he, date, printedBy }, rawCfg, units = "imperial") {
  const cfg = normalizeLabel(rawCfg);
  const depth = mod(Number(o2) / 100, cfg.ppo2, { units, water: cfg.water });
  const hypoxic = isHypoxic(o2, cfg.hypoxicThresholdPct);
  const red = cfg.colorMode === "red" || (cfg.colorMode === "hypoxicRed" && hypoxic);
  return {
    mix: mixText(o2, he),
    caption: mixCaption(o2, he, hypoxic),
    mod: `${depth} ${units === "metric" ? "m" : "ft"}`,
    modCaption: `MOD ${cfg.ppo2}`,
    date: formatDate(date || new Date(), cfg.dateFormat),
    printedBy: String(printedBy || "").trim().slice(0, 30),
    hypoxic,
    mixColor: red ? RED : BLACK,
    otherColor: red && cfg.redApplies === "all" ? RED : BLACK,
    usesRed: red,
  };
}

// Largest font size (px) that fits text in a box.
function fit(ctx, text, maxW, maxH, weight = 800) {
  let size = maxH;
  ctx.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
  const w = ctx.measureText(text).width;
  if (w > maxW) size = Math.floor((size * maxW) / w);
  return size;
}

function vertical(ctx, lines, cx, cy, stripW, stripH, angle) {
  // lines: [{text, color, weight, share}] stacked across the strip width
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  // after rotation, the strip's length runs along x and its width along y
  const total = lines.reduce((s, l) => s + l.share, 0);
  let y = -stripW / 2;
  for (const l of lines) {
    const h = (stripW * l.share) / total;
    const size = fit(ctx, l.text, stripH * 0.92, h * 0.9, l.weight);
    ctx.font = `${l.weight} ${size}px Arial, Helvetica, sans-serif`;
    ctx.fillStyle = l.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(l.text, 0, y + h / 2);
    y += h;
  }
  ctx.restore();
}

/** Draw the sticker onto a canvas sized for the printer. Returns the content shown. */
export function drawLabel(canvas, data, rawCfg = DEFAULT_LABEL, units = "imperial") {
  const cfg = normalizeLabel(rawCfg);
  const pxPerMm = cfg.dpi / 25.4;
  // Never send more columns than the print head has; the B1 Pro head is a
  // little narrower than a 50 mm label.
  const W = Math.min(Math.round(cfg.widthMm * pxPerMm), cfg.printheadPx || Infinity);
  const H = Math.round(cfg.heightMm * pxPerMm);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const c = labelContent(data, cfg, units);
  // On a long label (for example 50 x 80) the design is turned to run along
  // the length, so the text can be much bigger instead of floating in white space.
  if (H > W * 1.3) {
    ctx.save();
    ctx.translate(W, 0);
    ctx.rotate(Math.PI / 2);
    drawLayout(ctx, H, W, c, pxPerMm);
    ctx.restore();
  } else {
    drawLayout(ctx, W, H, c, pxPerMm);
  }

  snapColors(ctx, W, H, c.usesRed);
  // Red only prints as red on two-colour labels. On normal labels the printer
  // is sent single colour, which prints red parts in black, so nothing is lost.
  return { ...c, printRed: c.usesRed && cfg.twoColorLabels };
}

// Draws the sticker design in a W x H box with its origin at the top left.
function drawLayout(ctx, W, H, c, pxPerMm) {
  const margin = Math.round(1.2 * pxPerMm);
  const leftW = Math.round(W * 0.2);
  const rightW = Math.round(W * 0.16);
  const innerH = H - margin * 2;

  // Left: MOD, read bottom to top
  vertical(ctx, [
    { text: c.modCaption, color: c.otherColor, weight: 700, share: 0.8 },
    { text: c.mod, color: c.otherColor, weight: 900, share: 1.2 },
  ], margin + leftW / 2, H / 2, leftW, innerH, -Math.PI / 2);

  // Right: date, read top to bottom
  vertical(ctx, [{ text: c.date, color: c.otherColor, weight: 800, share: 1 }],
    W - margin - rightW / 2, H / 2, rightW, innerH, Math.PI / 2);

  // Divider lines
  ctx.fillStyle = c.otherColor;
  const line = Math.max(2, Math.round(0.25 * pxPerMm));
  ctx.fillRect(margin + leftW, margin, line, innerH);
  ctx.fillRect(W - margin - rightW - line, margin, line, innerH);

  // Centre: gas type ("O₂ / He", "Nitrox" or "Air") on top, the mix, then the name of whoever printed it
  const cx0 = margin + leftW + line, cx1 = W - margin - rightW - line;
  const cw = cx1 - cx0;
  const mid = cx0 + cw / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const caption = c.caption;
  const capSize = fit(ctx, caption, cw * 0.9, innerH * 0.15, 700);
  ctx.font = `700 ${capSize}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = c.hypoxic ? c.mixColor : c.otherColor;
  ctx.fillText(caption, mid, margin + innerH * 0.12);
  const mixSize = fit(ctx, c.mix, cw * 0.9, innerH * 0.55, 900);
  ctx.font = `900 ${mixSize}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = c.mixColor;
  ctx.fillText(c.mix, mid, margin + innerH * (c.printedBy ? 0.5 : 0.56));
  if (c.printedBy) {
    const nameSize = fit(ctx, c.printedBy, cw * 0.9, innerH * 0.15, 700);
    ctx.font = `700 ${nameSize}px Arial, Helvetica, sans-serif`;
    ctx.fillStyle = c.otherColor;
    ctx.fillText(c.printedBy, mid, margin + innerH * 0.88);
  }
}

// Thermal printers have no grey: force every pixel to white, black or pure red
// (the encoder only treats exactly #ff0000 as the second colour).
function snapColors(ctx, W, H, allowRed) {
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const reddish = allowRed && r > 140 && g < 120 && b < 120;
    if (reddish) { d[i] = 255; d[i + 1] = 0; d[i + 2] = 0; }
    else if (lum < 150) { d[i] = d[i + 1] = d[i + 2] = 0; }
    else { d[i] = d[i + 1] = d[i + 2] = 255; }
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
