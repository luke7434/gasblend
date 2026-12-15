// Unit conversions. Internally everything is metric: pressure in bar,
// cylinder size as water volume in litres, free gas in litres at 1 atm.

export const PSI_PER_BAR = 14.5038;
export const L_PER_CF = 28.3168;
export const ATM_BAR = 1.01325;
export const FT_PER_M = 3.28084;

export const psiToBar = (psi) => psi / PSI_PER_BAR;
export const barToPsi = (bar) => bar * PSI_PER_BAR;
export const cfToL = (cf) => cf * L_PER_CF;
export const lToCf = (l) => l / L_PER_CF;

// Display helpers for the two unit systems.
export const UNITS = {
  imperial: {
    pressure: "psi",
    gas: "cu ft",
    depth: "ft",
    toPressure: barToPsi,
    fromPressure: psiToBar,
    toGas: lToCf,
    fromGas: cfToL,
    pricePer: "cu ft",
  },
  metric: {
    pressure: "bar",
    gas: "L",
    depth: "m",
    toPressure: (b) => b,
    fromPressure: (b) => b,
    toGas: (l) => l,
    fromGas: (l) => l,
    pricePer: "m³",
  },
};

// Prices are stored per cubic foot. In metric they are shown per cubic metre.
export const pricePerCfToDisplay = (perCf, system) =>
  system === "metric" ? perCf * (1000 / L_PER_CF) : perCf;
export const priceDisplayToPerCf = (shown, system) =>
  system === "metric" ? shown / (1000 / L_PER_CF) : shown;

export const fmt = (n, digits = 0) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—";
