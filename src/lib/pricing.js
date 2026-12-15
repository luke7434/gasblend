// Fill pricing. Prices are per cubic foot for helium and oxygen, plus a flat
// air/fill fee per cylinder. An optional minimum oxygen charge applies per
// cylinder when the oxygen used is worth less than the minimum.

const n = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;

export function priceFill({ heliumCf = 0, oxygenCf = 0, cylinders = 1, chargeAir = true, useMinO2 = false, prices = {} }) {
  const helium = heliumCf * n(prices.heliumPerCf);
  const oxygenRaw = oxygenCf * n(prices.oxygenPerCf);
  const minO2 = n(prices.minO2Charge) * cylinders;
  const minApplied = useMinO2 && oxygenCf > 0 && oxygenRaw < minO2;
  const oxygen = minApplied ? minO2 : oxygenRaw;
  const air = chargeAir ? n(prices.airFillFee) * cylinders : 0;
  const lines = [
    { name: "Helium", cf: heliumCf, rate: n(prices.heliumPerCf), unit: "cu ft", amount: round2(helium) },
    { name: minApplied ? "Oxygen (minimum charge)" : "Oxygen", cf: oxygenCf, rate: n(prices.oxygenPerCf), unit: "cu ft", amount: round2(oxygen) },
    { name: cylinders > 1 ? `Air / fill fee × ${cylinders}` : "Air / fill fee", cf: null, rate: n(prices.airFillFee), unit: "cylinder", amount: round2(air) },
  ];
  return { lines, total: round2(lines.reduce((s, l) => s + l.amount, 0)), minApplied };
}

// Price-only modes: gas used entered as pressure or as volume.
// Pressure is converted with the cylinder's nominal rating (cu ft per psi),
// the same way a fill sheet would be worked by hand.
export const cfFromPsiUsed = (psi, cyl, cylinders = 1) =>
  Math.max(0, n(psi)) * (cyl.nominalCf / cyl.ratedPsi) * cylinders;

export const money = (v) => `$${(Number(v) || 0).toFixed(2)}`;
