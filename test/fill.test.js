import { describe, it, expect } from "vitest";
import { computeFill, EMPTY_FORM } from "../src/lib/fill.js";
import { BUILT_IN_CYLINDERS } from "../src/lib/cylinders.js";
import { labelReady, labelContent, DEFAULT_LABEL, formatDate } from "../src/lib/label.js";

const settings = { units: "imperial", prices: { heliumPerCf: 1.5, oxygenPerCf: 0.5, airFillFee: 8, minO2Charge: 10 }, banks: {} };

describe("fill desk", () => {
  it("AL80 doubles 18/45 to 3000 psi prices helium, oxygen and two air fees", () => {
    const f = computeFill({ ...EMPTY_FORM, doubles: true, targetO2: "18", targetHe: "45", targetPressure: "3000" }, settings, BUILT_IN_CYLINDERS);
    expect(f.error).toBeNull();
    expect(f.heliumCf).toBeGreaterThan(65);
    expect(f.heliumCf).toBeLessThan(75);
    const air = f.price.lines.find((l) => l.name.startsWith("Air"));
    expect(air.amount).toBe(16);
    expect(f.price.total).toBeCloseTo(f.price.lines.reduce((s, l) => s + l.amount, 0), 6);
  });
  it("price by pressure uses the cylinder's nominal ratio", () => {
    const f = computeFill({ ...EMPTY_FORM, mode: "price_pressure", heUsed: "1500", o2Used: "300" }, settings, BUILT_IN_CYLINDERS);
    expect(f.heliumCf).toBeCloseTo(40, 6); // AL80: 80 cf / 3000 psi
    expect(f.oxygenCf).toBeCloseTo(8, 6);
  });
  it("minimum O2 charge applies when oxygen is cheap", () => {
    const f = computeFill({ ...EMPTY_FORM, mode: "price_volume", heUsed: "0", o2Used: "4", useMinO2: true }, settings, BUILT_IN_CYLINDERS);
    expect(f.price.minApplied).toBe(true);
    expect(f.price.lines[1].amount).toBe(10);
  });
  it("metric units take bar and litres", () => {
    const f = computeFill({ ...EMPTY_FORM, cylinderIndex: 9, targetO2: "21", targetHe: "35", targetPressure: "200" }, { ...settings, units: "metric" }, BUILT_IN_CYLINDERS);
    expect(f.error).toBeNull();
    expect(f.blend.finalBar).toBe(200);
  });
});

describe("sticker", () => {
  it("refuses to print without analyzed values", () => {
    expect(labelReady({ o2: "", he: "" })).toBeTruthy();
    expect(labelReady({ o2: "21", he: "" })).toBeTruthy();
    expect(labelReady({ o2: "21", he: "0" })).toBeNull();
  });
  it("hypoxic mix turns red only in hypoxic mode", () => {
    const red = labelContent({ o2: 12, he: 60, date: "2026-12-15" }, { ...DEFAULT_LABEL, colorMode: "hypoxicRed" });
    expect(red.usesRed).toBe(true);
    expect(red.mod).toBe("407 ft");
    const normal = labelContent({ o2: 21, he: 35, date: "2026-12-15" }, { ...DEFAULT_LABEL, colorMode: "hypoxicRed" });
    expect(normal.usesRed).toBe(false);
    expect(normal.mod).toBe("218 ft");
    expect(normal.mix).toBe("21/35");
  });
  it("formats the date", () => expect(formatDate("2026-12-15")).toBe("12/15/26"));
});

import { normalizeLabel } from "../src/lib/label.js";
describe("review fixes", () => {
  it("blank or half-typed sticker settings fall back to safe values", () => {
    const c = normalizeLabel({ widthMm: "", heightMm: "0", ppo2: "abc", density: "9" });
    expect(c.widthMm).toBe(50);
    expect(c.heightMm).toBe(80);
    expect(c.ppo2).toBe(1.6);
    expect(c.density).toBe(3);
  });
  it("a blank date prints today, never NaN", () => {
    expect(formatDate("")).not.toMatch(/NaN/);
  });
  it("hypoxic red stays on screen but prints black unless two-colour labels are on", () => {
    const content = labelContent({ o2: 12, he: 60, date: "2026-12-16" }, { colorMode: "hypoxicRed" });
    expect(content.usesRed).toBe(true);
  });
  it("partial pressure never asks for negative gas", () => {
    const f = computeFill({ ...EMPTY_FORM, startPressure: "2500", startO2: "32", startHe: "0", targetO2: "18", targetHe: "45", targetPressure: "3000" }, settings, BUILT_IN_CYLINDERS);
    expect(f.error).toBeNull();
    expect(f.blend.bleedTo).not.toBeNull();
    expect(f.blend.steps.every((s) => s.amount >= -1e-9)).toBe(true);
  });
});

describe("sticker name", () => {
  it("carries the printer's name, trimmed and capped at 30 characters", () => {
    expect(labelContent({ o2: 21, he: 35, printedBy: "  Luke Orner " }, {}).printedBy).toBe("Luke Orner");
    expect(labelContent({ o2: 21, he: 35, printedBy: "x".repeat(40) }, {}).printedBy).toHaveLength(30);
    expect(labelContent({ o2: 21, he: 35 }, {}).printedBy).toBe("");
  });
});

describe("bad input can't break a fill", () => {
  it("negative or impossible 'gas used' counts as none, never a credit", () => {
    for (const mode of ["price_volume", "price_pressure"]) {
      const f = computeFill({ ...EMPTY_FORM, mode, heUsed: "-5", o2Used: "1e999" }, settings, BUILT_IN_CYLINDERS);
      expect(f.heliumCf).toBe(0);
      expect(f.oxygenCf).toBe(0);
      expect(Number.isFinite(f.price.total)).toBe(true);
      expect(f.price.total).toBeGreaterThanOrEqual(0);
    }
  });
  it("an absurd fill or starting pressure is an error, not a gauge target", () => {
    expect(computeFill({ ...EMPTY_FORM, targetO2: "21", targetHe: "35", targetPressure: "45000" }, settings, BUILT_IN_CYLINDERS).error).toMatch(/pressure looks wrong/);
    expect(computeFill({ ...EMPTY_FORM, mode: "continuous", startPressure: "1e999", targetO2: "32", targetHe: "0", targetPressure: "3000" }, settings, BUILT_IN_CYLINDERS).error).toMatch(/pressure looks wrong/);
  });
  it("continuous blend checks the starting mix like partial pressure does", () => {
    const f = computeFill({ ...EMPTY_FORM, mode: "continuous", startPressure: "500", startO2: "60", startHe: "50", targetO2: "32", targetHe: "0", targetPressure: "3000" }, settings, BUILT_IN_CYLINDERS);
    expect(f.error).toBe("Check the starting mix.");
  });
  it("normal fills are unchanged by the new checks", () => {
    const f = computeFill({ ...EMPTY_FORM, targetO2: "21", targetHe: "35", targetPressure: "3000" }, settings, BUILT_IN_CYLINDERS);
    expect(f.error).toBeNull();
    expect(f.price.total).toBeGreaterThan(0);
  });
});

describe("nitrox vs trimix mix text", () => {
  it("drops the helium for nitrox and keeps it for trimix", async () => {
    const { mixText } = await import("../src/lib/label.js");
    expect(mixText(32, 0)).toBe("32%");
    expect(mixText("32", "")).toBe("32%");
    expect(mixText(21, 35)).toBe("21/35");
    expect(labelContent({ o2: 32, he: 0 }, {}).caption).toBe("Nitrox");
    expect(labelContent({ o2: 21, he: 0 }, {}).caption).toBe("Air");
    expect(labelContent({ o2: 21, he: 35 }, {}).caption).toBe("O₂ / He");
    expect(labelContent({ o2: 15, he: 55 }, {}).caption).toBe("O₂/He · HYPOXIC");
  });
});
