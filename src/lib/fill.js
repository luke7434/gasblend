import { partialPressureBlend, continuousBlend, bankPlan, mix, AIR } from "./gas.js";
import { UNITS, lToCf } from "./units.js";
import { priceFill, cfFromPsiUsed } from "./pricing.js";

export const MODES = [
  { id: "partial", label: "Partial pressure" },
  { id: "continuous", label: "Continuous blend" },
  { id: "price_pressure", label: "Price by pressure used" },
  { id: "price_volume", label: "Price by volume used" },
];

export const EMPTY_FORM = {
  mode: "partial",
  cylinderIndex: 1,
  doubles: false,
  description: "",
  startO2: "21",
  startHe: "0",
  startPressure: "",
  targetO2: "",
  targetHe: "",
  targetPressure: "",
  order: "heFirst",
  heUsed: "",
  o2Used: "",
  chargeAir: true,
  useMinO2: false,
  heBankPressure: "",
  o2BankPressure: "",
};

const num = (v) => (v === "" || v == null ? NaN : Number(v));
// Gas used in the price-only modes: a blank, negative or impossible entry counts
// as none, so a typo can never turn into a negative charge or a "$NaN" total.
const used = (v) => { const x = num(v); return Number.isFinite(x) && x > 0 ? x : 0; };
// No scuba cylinder is filled anywhere near this (about 5,800 psi). Anything
// above it is a typo, and the gas maths isn't valid that high.
export const MAX_FILL_BAR = 400;

/** Work out the blend, gas used and price for the fill desk form. */
export function computeFill(form, settings, cylinders) {
  const u = UNITS[settings.units] || UNITS.imperial;
  const cyl = cylinders[form.cylinderIndex] || cylinders[0];
  const count = form.doubles ? 2 : 1;
  const waterL = cyl.waterL * count;
  const out = { cyl, count, waterL, blend: null, bank: [], heliumCf: 0, oxygenCf: 0, airCf: 0, error: null };

  if (form.mode === "partial" || form.mode === "continuous") {
    const targetBar = u.fromPressure(num(form.targetPressure));
    const startEntered = num(form.startPressure);
    if (!(targetBar > 0) || form.targetO2 === "" || form.targetHe === "") {
      out.error = "Enter the target mix and fill pressure.";
    } else if (!(targetBar <= MAX_FILL_BAR) || (startEntered > 0 && !(u.fromPressure(startEntered) <= MAX_FILL_BAR))) {
      out.error = "That pressure looks wrong. Check the fill and starting pressures.";
    } else {
      const startBar = num(form.startPressure) > 0 ? u.fromPressure(num(form.startPressure)) : 0;
      const start = startBar > 0 ? mix(form.startO2, form.startHe) : AIR;
      const target = mix(form.targetO2, form.targetHe);
      const args = { start, startBar, target, targetBar, waterL, order: form.order };
      const blend = form.mode === "partial" ? partialPressureBlend(args) : continuousBlend(args);
      out.blend = blend;
      if (blend.invalid) out.error = blend.error;
      else {
        if (targetBar > cyl.ratedBar * 1.1 + 1e-6)
          out.warning = `Fill pressure is more than 10% over this cylinder's rated pressure.`;
        out.heliumCf = lToCf(blend.heliumL);
        out.oxygenCf = lToCf(blend.oxygenL);
        out.airCf = lToCf(blend.airL);
        if (form.mode === "partial") {
          const banks = {};
          const b = settings.banks || {};
          if (num(form.heBankPressure) > 0) banks.He = { bar: u.fromPressure(num(form.heBankPressure)), waterL: Number(b.heWaterL) || 49 };
          if (num(form.o2BankPressure) > 0) banks["O₂"] = { bar: u.fromPressure(num(form.o2BankPressure)), waterL: Number(b.o2WaterL) || 49 };
          out.bank = bankPlan(blend, banks, { start, startBar, waterL });
        }
      }
    }
  } else if (form.mode === "price_pressure") {
    // entered in psi or bar; convert to psi for the nominal ratio
    const toPsi = (v) => (settings.units === "metric" ? num(v) * 14.5038 : num(v));
    out.heliumCf = cfFromPsiUsed(toPsi(used(form.heUsed)), cyl, count);
    out.oxygenCf = cfFromPsiUsed(toPsi(used(form.o2Used)), cyl, count);
  } else {
    out.heliumCf = lToCf(u.fromGas(used(form.heUsed)));
    out.oxygenCf = lToCf(u.fromGas(used(form.o2Used)));
  }

  out.price = priceFill({
    heliumCf: out.heliumCf,
    oxygenCf: out.oxygenCf,
    cylinders: count,
    chargeAir: form.chargeAir,
    useMinO2: form.useMinO2,
    prices: settings.prices,
  });
  return out;
}
