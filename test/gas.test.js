import { describe, it, expect } from "vitest";
import { zFactor, AIR, mix, partialPressureBlend, continuousBlend, bankPlan, mod, waterVolumeFromNominal, amountAt, pressureFor, freeLitres, isHypoxic } from "../src/lib/gas.js";
import { psiToBar, barToPsi, cfToL, lToCf } from "../src/lib/units.js";

const al80 = waterVolumeFromNominal(cfToL(80), psiToBar(3000)); // ~11.1 L

describe("compressibility", () => {
  it("air at 200 bar is a few percent above ideal", () => {
    const z = zFactor(AIR, 200);
    expect(z).toBeGreaterThan(1.0);
    expect(z).toBeLessThan(1.08);
  });
  it("helium is less compressible than air", () => {
    expect(zFactor(mix(0, 100), 200)).toBeGreaterThan(zFactor(AIR, 200));
  });
  it("pressureFor inverts amountAt", () => {
    const m = mix(18, 45);
    expect(pressureFor(m, amountAt(m, 230))).toBeCloseTo(230, 6);
  });
});

describe("nominal cylinder sizes", () => {
  it("AL80 filled from empty to 3000 psi with air takes 80 cu ft", () => {
    const q = amountAt(AIR, psiToBar(3000)) - amountAt(AIR, 0);
    expect(lToCf(freeLitres(q, al80))).toBeCloseTo(80, 6);
  });
  it("AL80 water volume is about 11 L", () => {
    expect(al80).toBeGreaterThan(10.5);
    expect(al80).toBeLessThan(11.8);
  });
});

describe("partial pressure blend from empty", () => {
  const r = partialPressureBlend({ target: mix(21, 35), targetBar: psiToBar(3000), waterL: al80 });
  it("is valid with He, O2, Air order", () => {
    expect(r.invalid).toBe(false);
    expect(r.steps.map((s) => s.gas)).toEqual(["He", "O₂", "Air"]);
  });
  it("ends exactly at the fill pressure", () => {
    expect(barToPsi(r.steps[2].toBar)).toBeCloseTo(3000, 3);
  });
  it("helium step matches the CoolProp reference (986.7 psi) within 10 psi", () => {
    const he = barToPsi(r.steps[0].toBar);
    expect(Math.abs(he - 986.7)).toBeLessThan(10);
  });
  it("ideal-gas cross-check of oxygen added", () => {
    // ideal: O2 add = (0.21*3000 - 0.209*(3000-1050))/0.791 = 281 psi
    const o2 = barToPsi(r.steps[1].addedBar);
    expect(Math.abs(o2 - 281)).toBeLessThan(40);
  });
  it("gas amounts add up to the cylinder contents", () => {
    const totalL = r.heliumL + r.oxygenL + r.airL;
    // everything added = final contents minus the 1 atm of air already in the "empty" cylinder
    expect(totalL).toBeCloseTo(freeLitres(amountAt(mix(21, 35), psiToBar(3000)) - amountAt(AIR, 0), al80), 6);
  });
});

describe("top-up and bleed-down", () => {
  it("topping the same mix needs no bleed", () => {
    const r = partialPressureBlend({ start: mix(18, 45), startBar: psiToBar(1000), target: mix(18, 45), targetBar: psiToBar(3000), waterL: al80 });
    expect(r.invalid).toBe(false);
    expect(r.bleedTo).toBeNull();
    expect(r.steps[0].fromBar).toBeCloseTo(psiToBar(1000), 6);
  });
  it("helium in the tank forces a full bleed for nitrox", () => {
    const r = partialPressureBlend({ start: mix(21, 35), startBar: psiToBar(2000), target: mix(32, 0), targetBar: psiToBar(3000), waterL: al80 });
    expect(r.invalid).toBe(false);
    expect(r.bleedTo).toBeCloseTo(0, 6);
  });
  it("too much leftover helium gives a partial bleed", () => {
    const r = partialPressureBlend({ start: mix(10, 70), startBar: psiToBar(2000), target: mix(21, 35), targetBar: psiToBar(3000), waterL: al80 });
    expect(r.invalid).toBe(false);
    expect(r.bleedTo).toBeGreaterThan(0);
    expect(r.bleedTo).toBeLessThan(psiToBar(2000));
    expect(r.steps.every((s) => s.amount >= -1e-9)).toBe(true);
  });
});

describe("impossible mixes", () => {
  it("rejects O2 below what air would give", () => {
    expect(partialPressureBlend({ target: mix(10, 0), targetBar: 200, waterL: 11 }).invalid).toBe(true);
  });
  it("rejects O2 + He over 100%", () => {
    expect(partialPressureBlend({ target: mix(60, 50), targetBar: 200, waterL: 11 }).invalid).toBe(true);
  });
});

describe("continuous blending", () => {
  it("intake equals target from empty", () => {
    const r = continuousBlend({ target: mix(32, 0), targetBar: 200, waterL: 11 });
    expect(r.intakeO2).toBeCloseTo(0.32, 2); // the 1 atm of air already inside shifts it a hair
    expect(r.warnings.length).toBe(0);
  });
  it("warns above 40% intake oxygen", () => {
    const r = continuousBlend({ target: mix(50, 0), targetBar: 200, waterL: 11 });
    expect(r.warnings.length).toBe(1);
  });
  it("top-up of air to 32 needs richer intake", () => {
    const r = continuousBlend({ start: AIR, startBar: 100, target: mix(32, 0), targetBar: 200, waterL: 11 });
    expect(r.intakeO2).toBeGreaterThan(0.4);
  });
});

describe("bank and booster", () => {
  const blend = partialPressureBlend({ target: mix(18, 45), targetBar: psiToBar(3000), waterL: al80 * 2 });
  it("big full helium bank decants without boosting", () => {
    const plan = bankPlan(blend, { He: { bar: psiToBar(2400), waterL: 50 } }, { waterL: al80 * 2 });
    expect(plan[0].boostNeeded).toBe(false);
    expect(plan[0].enoughGas).toBe(true);
  });
  it("low helium bank needs the booster", () => {
    const plan = bankPlan(blend, { He: { bar: psiToBar(1500), waterL: 50 } }, { waterL: al80 * 2 });
    expect(plan[0].boostNeeded).toBe(true);
    expect(barToPsi(plan[0].decantToBar)).toBeLessThan(1500);
  });
});

describe("MOD", () => {
  it("21% at 1.6 is 218 ft", () => expect(mod(0.21, 1.6)).toBe(218));
  it("32% at 1.6 is 132 ft", () => expect(mod(0.32, 1.6)).toBe(132));
  it("18% at 1.6 is 78 m", () => expect(mod(0.18, 1.6, { units: "metric" })).toBe(78));
  it("hypoxic threshold", () => {
    expect(isHypoxic(15)).toBe(true);
    expect(isHypoxic(21)).toBe(false);
  });
});

// Gauge targets at 68 °F from the CoolProp reference equations of state
// (filling from 0 psi, which still holds 1 atm of air, to 3000 psi).
// MultiDeco gave 387.3 psi O2 for EAN32; the reference says 406.6.
describe("matches the reference gas model", () => {
  const ref = [
    { o2: 32, he: 0, hePsi: 0, o2Psi: 406.6 },
    { o2: 50, he: 0, hePsi: 0, o2Psi: 1061.3 },
    { o2: 21, he: 35, hePsi: 986.7, o2Psi: 1272.1 },
    { o2: 18, he: 45, hePsi: 1267.1, o2Psi: 1524.7 },
    { o2: 15, he: 55, hePsi: 1553.6, o2Psi: 1782.9 },
    { o2: 10, he: 70, hePsi: 2000.7, o2Psi: 2163.5 },
  ];
  for (const t of ref) {
    it(`${t.o2}/${t.he} to 3000 psi is within 10 psi at each step`, () => {
      const b = partialPressureBlend({ target: mix(t.o2, t.he), targetBar: psiToBar(3000), waterL: 11 });
      if (t.he > 0) expect(Math.abs(barToPsi(b.steps[0].toBar) - t.hePsi)).toBeLessThan(10);
      expect(Math.abs(barToPsi(b.steps[1].toBar) - t.o2Psi)).toBeLessThan(10);
      expect(barToPsi(b.steps[2].toBar)).toBeCloseTo(3000, 3);
    });
  }
});
