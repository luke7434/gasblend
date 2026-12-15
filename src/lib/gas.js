// Gas blending engine. All pressures in bar (gauge pressure treated as the
// pressure in the cylinder), volumes in litres. Fractions are 0..1.
//
// Real-gas behaviour uses the virial compressibility fit published in the
// Subsurface dive log project (gas-model.c): Z(mix, P) = 1 + sum of each
// gas fraction times a cubic in P (bar). Gas amounts are tracked as
// "ideal bar" (P / Z) per litre of water volume, which is proportional to
// moles, so adding and removing gas is exact bookkeeping.

import { ATM_BAR, L_PER_CF } from "./units.js";

const COEF = {
  o2: [-7.18092073703e-4, 2.81852572808e-6, -1.50290620492e-9],
  n2: [-2.19260353292e-4, 2.92844845532e-6, -2.07613482075e-9],
  he: [4.87320026468e-4, -8.83632921053e-8, 5.33304543646e-11],
};

export const AIR = { o2: 0.209, he: 0, n2: 0.791 };
export const O2 = { o2: 1, he: 0, n2: 0 };
export const HE = { o2: 0, he: 1, n2: 0 };

export const mix = (o2Pct, hePct = 0) => {
  const o2 = (Number(o2Pct) || 0) / 100;
  const he = (Number(hePct) || 0) / 100;
  return { o2, he, n2: 1 - o2 - he };
};

const virial = (c, p) => c[0] * p + c[1] * p * p + c[2] * p * p * p;

export function zFactor(m, bar) {
  if (bar <= 0) return 1;
  return 1 + m.o2 * virial(COEF.o2, bar) + m.he * virial(COEF.he, bar) + m.n2 * virial(COEF.n2, bar);
}

// Amount of gas (ideal bar) in a cylinder at a gauge pressure.
export const amountAt = (m, bar) => (bar <= 0 ? 0 : bar / zFactor(m, bar));

// Gauge pressure for an amount of gas (inverse of amountAt).
export function pressureFor(m, amount) {
  if (amount <= 0) return 0;
  let p = amount;
  for (let i = 0; i < 60; i++) {
    const next = amount * zFactor(m, p);
    if (Math.abs(next - p) < 1e-9) return next;
    p = next;
  }
  return p;
}

// Species amounts helpers ------------------------------------------------
const parts = (m, q) => ({ o2: m.o2 * q, he: m.he * q, n2: m.n2 * q });
const total = (s) => s.o2 + s.he + s.n2;
const add = (a, b) => ({ o2: a.o2 + b.o2, he: a.he + b.he, n2: a.n2 + b.n2 });
const scale = (s, k) => ({ o2: s.o2 * k, he: s.he * k, n2: s.n2 * k });
const mixOf = (s) => {
  const t = total(s);
  return t > 0 ? { o2: s.o2 / t, he: s.he / t, n2: s.n2 / t } : { ...AIR };
};
const EPS = 1e-9;

// Cylinder water volume (L) from a nominal rating, so that a full cylinder
// of air at the rated pressure holds exactly the nominal amount.
export function waterVolumeFromNominal(nominalFreeL, ratedBar) {
  return (nominalFreeL * zFactor(AIR, ratedBar) * ATM_BAR) / ratedBar;
}

// Free gas litres at 1 atm for an amount (ideal bar) in a water volume.
export const freeLitres = (amount, waterL) => (amount * waterL) / ATM_BAR;

export function validateMix(m) {
  if (!(m.o2 >= 0 && m.he >= 0 && m.n2 >= -EPS)) return "Oxygen plus helium cannot be more than 100%.";
  if (m.o2 <= 0) return "Oxygen must be more than 0%.";
  return null;
}

// Largest fraction k (0..1) of the starting gas that can stay in the
// cylinder so the target is reachable by adding fill gas of a feasible kind.
// "constraints" are linear functions c(k) = a - b*k that must stay >= 0.
function maxKeep(constraints) {
  let k = 1;
  for (const [a, b] of constraints) {
    if (a < -EPS && b <= EPS) return -1; // impossible even from empty
    if (b > EPS) k = Math.min(k, a / b);
  }
  return Math.max(k, k < -EPS ? -1 : 0);
}

/**
 * Partial pressure blend: add helium, then oxygen, then top with air
 * (or oxygen before helium). Works from empty or with gas already in the
 * cylinder, and works out a bleed-down when the leftover gas is in the way.
 *
 * @param {object} p
 * @param {{o2,he,n2}} p.start   mix already in the cylinder
 * @param {number} p.startBar    pressure already in the cylinder
 * @param {{o2,he,n2}} p.target  wanted final mix
 * @param {number} p.targetBar   wanted final pressure
 * @param {number} p.waterL      total water volume (both cylinders for doubles)
 * @param {"heFirst"|"o2First"} [p.order]
 */
export function partialPressureBlend({ start, startBar = 0, target, targetBar, waterL, order = "heFirst" }) {
  const err = validateMix(target) || (targetBar > 0 ? null : "Enter a fill pressure.");
  if (err) return { invalid: true, error: err };
  if (startBar > 0 && validateMix(start)) return { invalid: true, error: "Check the starting mix." };
  const qt = amountAt(target, targetBar);
  const want = parts(target, qt);
  const s0 = startBar > 0 ? parts(start, amountAt(start, startBar)) : { o2: 0, he: 0, n2: 0 };

  // Need (with kept fraction k): he: want.he - k*s.he >= 0,
  // n2 (all from air): want.n2 - k*s.n2 >= 0,
  // o2 added: want.o2 - k*s.o2 - (0.209/0.791)(want.n2 - k*s.n2) >= 0
  const r = AIR.o2 / AIR.n2;
  const k = maxKeep([
    [want.he, s0.he],
    [want.n2, s0.n2],
    [want.o2 - r * want.n2, s0.o2 - r * s0.n2],
  ]);
  if (k < 0) return { invalid: true, error: "This mix cannot be made with helium, oxygen and air. The oxygen is too low for the helium content." };

  const keep = scale(s0, k);
  const bleedTo = k < 1 - 1e-6 && startBar > 0 ? pressureFor(start, total(keep)) : null;
  const airQ = (want.n2 - keep.n2) / AIR.n2;
  const heQ = want.he - keep.he;
  const o2Q = want.o2 - keep.o2 - AIR.o2 * airQ;

  const adds = order === "o2First"
    ? [["O₂", O2, o2Q], ["He", HE, heQ], ["Air", AIR, airQ]]
    : [["He", HE, heQ], ["O₂", O2, o2Q], ["Air", AIR, airQ]];
  let inside = keep;
  const steps = [];
  for (const [gas, m, q] of adds) {
    const fromBar = pressureFor(mixOf(inside), total(inside));
    inside = add(inside, parts(m, Math.max(0, q)));
    const toBar = pressureFor(mixOf(inside), total(inside));
    steps.push({ gas, amount: Math.max(0, q), fromBar, toBar, addedBar: toBar - fromBar, freeL: freeLitres(Math.max(0, q), waterL) });
  }
  return {
    invalid: false,
    method: "partial",
    startBar,
    bleedTo,
    steps,
    heliumL: freeLitres(heQ, waterL),
    oxygenL: freeLitres(o2Q, waterL),
    airL: freeLitres(airQ, waterL),
    finalBar: targetBar,
  };
}

// Oxygen-compatible compressor intake limit commonly used for continuous blending.
export const CONTINUOUS_O2_LIMIT = 0.4;

/**
 * Continuous (stick or membrane) blending: oxygen and helium are metered into
 * the compressor intake. Returns the intake mix to set on the analyzer and the
 * gas used. Handles a partly full cylinder and bleed-down.
 */
export function continuousBlend({ start, startBar = 0, target, targetBar, waterL }) {
  const err = validateMix(target) || (targetBar > 0 ? null : "Enter a fill pressure.");
  if (err) return { invalid: true, error: err };
  const qt = amountAt(target, targetBar);
  const want = parts(target, qt);
  const s0 = startBar > 0 ? parts(start, amountAt(start, startBar)) : { o2: 0, he: 0, n2: 0 };
  const r = AIR.o2 / AIR.n2;
  const k = maxKeep([
    [want.he, s0.he],
    [want.n2, s0.n2],
    [want.o2 - r * want.n2, s0.o2 - r * s0.n2],
  ]);
  if (k < 0) return { invalid: true, error: "This mix cannot be made with helium, oxygen and air." };
  const keep = scale(s0, k);
  const fill = { o2: want.o2 - keep.o2, he: want.he - keep.he, n2: want.n2 - keep.n2 };
  const fillQ = total(fill);
  if (fillQ <= EPS) return { invalid: true, error: "The cylinder already holds the target mix and pressure." };
  const intake = mixOf(fill);
  const airQ = fill.n2 / AIR.n2;
  const heQ = fill.he;
  const o2Q = fill.o2 - AIR.o2 * airQ;
  const warnings = [];
  if (intake.o2 > CONTINUOUS_O2_LIMIT + 1e-6)
    warnings.push(`Intake oxygen is ${(intake.o2 * 100).toFixed(1)}%. Most continuous blending systems are limited to ${CONTINUOUS_O2_LIMIT * 100}% unless the compressor is oxygen-clean and rated for it.`);
  return {
    invalid: false,
    method: "continuous",
    startBar,
    bleedTo: k < 1 - 1e-6 && startBar > 0 ? pressureFor(start, total(keep)) : null,
    intakeO2: intake.o2,
    intakeHe: intake.he,
    heliumL: freeLitres(heQ, waterL),
    oxygenL: freeLitres(o2Q, waterL),
    airL: freeLitres(airQ, waterL),
    finalBar: targetBar,
    warnings,
  };
}

/**
 * Supply bank and booster check for one gas addition step.
 * The bank decants until its pressure equals the cylinder's, and anything
 * beyond that has to be boosted. Returns pressures in bar.
 *
 * @param {object} p
 * @param {{o2,he,n2}} p.gas        gas in the bank (pure He or O2)
 * @param {number} p.bankBar        bank pressure now
 * @param {number} p.bankWaterL     bank water volume
 * @param {{o2,he,n2}} p.insideStart cylinder contents before this step (species amounts)
 * @param {number} p.addAmount      amount (ideal bar) to add to the cylinder
 * @param {number} p.cylWaterL      cylinder water volume
 */
export function bankStep({ gas, bankBar, bankWaterL, insideStart, addAmount, cylWaterL }) {
  const bankQ = amountAt(gas, bankBar);
  const ratio = cylWaterL / bankWaterL; // bank amount drop per cylinder amount added
  const cylPressure = (x) => pressureFor(mixOf(add(insideStart, parts(gas, x))), total(add(insideStart, parts(gas, x))));
  const bankPressure = (x) => pressureFor(gas, bankQ - x * ratio);
  const reachableByDecant = bankPressure(addAmount) >= cylPressure(addAmount);
  let decantAmount = addAmount;
  if (!reachableByDecant) {
    // Bisection for the equalisation point.
    let lo = 0, hi = addAmount;
    if (bankPressure(0) <= cylPressure(0)) hi = 0;
    for (let i = 0; i < 80 && hi > 0; i++) {
      const mid = (lo + hi) / 2;
      if (bankPressure(mid) > cylPressure(mid)) lo = mid; else hi = mid;
    }
    decantAmount = lo;
  }
  const bankAfterQ = bankQ - addAmount * ratio;
  const enoughGas = bankAfterQ >= 0;
  return {
    boostNeeded: !reachableByDecant,
    decantToBar: cylPressure(decantAmount),
    boostToBar: cylPressure(addAmount),
    bankAfterBar: enoughGas ? pressureFor(gas, bankAfterQ) : 0,
    enoughGas,
  };
}

/**
 * Run bank/booster checks over every step of a partial pressure blend.
 * banks: { He: {bar, waterL}, "O₂": {bar, waterL} } (either may be missing)
 */
export function bankPlan(blend, banks, { start, startBar, waterL }) {
  if (!blend || blend.invalid || blend.method !== "partial") return [];
  const keptBar = blend.bleedTo ?? startBar;
  let inside = keptBar > 0 ? parts(start, amountAt(start, keptBar)) : { o2: 0, he: 0, n2: 0 };
  const out = [];
  for (const step of blend.steps) {
    const gasMix = step.gas === "He" ? HE : step.gas === "O₂" ? O2 : AIR;
    const bank = banks?.[step.gas];
    if (bank && bank.bar > 0 && bank.waterL > 0 && step.amount > 0) {
      out.push({ gas: step.gas, ...bankStep({ gas: gasMix, bankBar: bank.bar, bankWaterL: bank.waterL, insideStart: inside, addAmount: step.amount, cylWaterL: waterL }) });
    }
    inside = add(inside, parts(gasMix, step.amount));
  }
  return out;
}

// Maximum operating depth for an oxygen fraction at a ppO2 limit.
// Returns metres (or feet) of sea water or fresh water, rounded down.
export function mod(o2Fraction, ppo2 = 1.6, { units = "imperial", water = "salt" } = {}) {
  if (!(o2Fraction > 0)) return null;
  const ata = ppo2 / o2Fraction;
  const perAtm = units === "metric" ? (water === "fresh" ? 10.3 : 10) : water === "fresh" ? 34 : 33;
  return Math.max(0, Math.floor((ata - 1) * perAtm + 1e-9));
}

export const isHypoxic = (o2Pct, thresholdPct = 18) => Number(o2Pct) < Number(thresholdPct);

export const litresToCf = (l) => l / L_PER_CF;
