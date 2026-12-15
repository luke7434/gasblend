import { waterVolumeFromNominal, zFactor, AIR } from "./gas.js";
import { cfToL, psiToBar, barToPsi, lToCf, ATM_BAR } from "./units.js";

// A cylinder is stored as water volume (L) and rated pressure (bar).
// Imperial cylinders are entered by their nominal cu ft and rated psi.
export function fromImperial(label, nominalCf, ratedPsi) {
  const ratedBar = psiToBar(ratedPsi);
  return { label, waterL: waterVolumeFromNominal(cfToL(nominalCf), ratedBar), ratedBar, nominalCf, ratedPsi };
}

export function fromMetric(label, waterL, ratedBar) {
  const nominalL = (waterL * ratedBar) / (zFactor(AIR, ratedBar) * ATM_BAR);
  return { label, waterL, ratedBar, nominalCf: lToCf(nominalL), ratedPsi: barToPsi(ratedBar) };
}

export const BUILT_IN_CYLINDERS = [
  fromImperial("Aluminum 40 — 3,000 psi", 40, 3000),
  fromImperial("Aluminum 80 — 3,000 psi", 80, 3000),
  fromImperial("Low pressure steel 50 — 2,400 psi", 50, 2400),
  fromImperial("Low pressure steel 85 — 2,400 psi", 85, 2400),
  fromImperial("Low pressure steel 95 — 2,400 psi", 95, 2400),
  fromImperial("Low pressure steel 108 — 2,640 psi", 108, 2640),
  fromImperial("Low pressure steel 112 — 2,400 psi", 112, 2400),
  fromImperial("High pressure steel 100 — 3,442 psi", 100, 3442),
  fromImperial("High pressure steel 120 — 3,442 psi", 120, 3442),
  fromMetric("Steel 12 L — 232 bar", 12, 232),
  fromMetric("Steel 15 L — 232 bar", 15, 232),
  fromMetric("Aluminum 11.1 L (S80) — 207 bar", 11.1, 207),
];

// Rebuild a custom cylinder row from the database.
export const fromRow = (row) => fromMetric(row.label, Number(row.water_l), Number(row.rated_bar));
