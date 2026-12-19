import { useEffect, useState } from "react";
import { saveSettings, addCylinderType, getStickerName, saveStickerName } from "../lib/db.js";
import { pricePerCfToDisplay, priceDisplayToPerCf, UNITS } from "../lib/units.js";
import { fromImperial, fromMetric } from "../lib/cylinders.js";
import StickerPrinter from "./StickerPrinter.jsx";
import { normalizeLabel } from "../lib/label.js";
import { Field, Select, Notice, Check } from "./ui.jsx";

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

export default function Settings({ settings, onChange, onCylinderAdded }) {
  const [draft, setDraft] = useState(settings);
  const [msg, setMsg] = useState(null);
  const [cyl, setCyl] = useState({ label: "", size: "", rated: "" });
  const u = UNITS[draft.units];
  const [stickerName, setStickerName] = useState("");
  useEffect(() => { getStickerName().then(setStickerName).catch(() => {}); }, []);

  const setTop = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  // Boxes keep exactly what was typed (so "1." or a blank box can be edited
  // normally); numbers are cleaned up when settings are saved.
  const setLabel = (k) => (e) => setDraft((d) => ({ ...d, label: { ...d.label, [k]: e.target.value } }));
  const priceShown = (k, perVolume) => (perVolume ? round(pricePerCfToDisplay(Number(draft.prices[k]) || 0, draft.units), 3) : draft.prices[k]);
  const txt = (v) => (Number(v) ? String(v) : ""); // show unset prices as blank
  const [priceText, setPriceText] = useState(() => ({
    heliumPerCf: txt(priceShown("heliumPerCf", true)),
    oxygenPerCf: txt(priceShown("oxygenPerCf", true)),
    airFillFee: txt(draft.prices.airFillFee),
    minO2Charge: txt(draft.prices.minO2Charge),
  }));
  const setPrice = (k) => (e) => setPriceText((t) => ({ ...t, [k]: e.target.value }));
  const setBank = (k) => (e) => setDraft((d) => ({ ...d, banks: { ...(d.banks || {}), [k]: e.target.value } }));
  const changeUnits = (e) => {
    const units = e.target.value;
    // re-show the per-volume prices in the new unit
    const perCf = (k) => priceDisplayToPerCf(Number(priceText[k]) || 0, draft.units);
    setPriceText((t) => ({ ...t,
      heliumPerCf: String(round(pricePerCfToDisplay(perCf("heliumPerCf"), units), 3)),
      oxygenPerCf: String(round(pricePerCfToDisplay(perCf("oxygenPerCf"), units), 3)) }));
    setDraft((d) => ({ ...d, units }));
  };

  const save = async () => {
    const num = (v) => Math.max(0, Number(v) || 0);
    const clean = {
      ...draft,
      prices: {
        heliumPerCf: priceDisplayToPerCf(num(priceText.heliumPerCf), draft.units),
        oxygenPerCf: priceDisplayToPerCf(num(priceText.oxygenPerCf), draft.units),
        airFillFee: num(priceText.airFillFee),
        minO2Charge: num(priceText.minO2Charge),
      },
      banks: { heWaterL: Number(draft.banks?.heWaterL) > 0 ? Number(draft.banks.heWaterL) : 49, o2WaterL: Number(draft.banks?.o2WaterL) > 0 ? Number(draft.banks.o2WaterL) : 49 },
      label: normalizeLabel(draft.label),
    };
    try { await saveSettings(clean); setStickerName(await saveStickerName(stickerName)); onChange(clean); setMsg({ tone: "teal", text: "Settings saved." }); }
    catch (e) { setMsg({ tone: "red", text: `Not saved: ${e.message}` }); }
  };

  const addCylinder = async () => {
    const size = Number(cyl.size), rated = Number(cyl.rated);
    if (!cyl.label.trim() || !(size > 0) || !(rated > 0)) return setMsg({ tone: "amber", text: "Enter a name, size and rated pressure for the cylinder." });
    const c = draft.units === "metric" ? fromMetric(cyl.label.trim(), size, rated) : fromImperial(cyl.label.trim(), size, rated);
    try {
      const row = await addCylinderType({ label: c.label, water_l: round(c.waterL), rated_bar: round(c.ratedBar) });
      onCylinderAdded(row);
      setCyl({ label: "", size: "", rated: "" });
      setMsg({ tone: "teal", text: `Added ${c.label}.` });
    } catch (e) { setMsg({ tone: "red", text: e.message }); }
  };

  const L = draft.label;
  return (
    <div className="grid gap-5">
      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="text-lg font-bold md:col-span-2">Station</h2>
        <Field label="Shop name (top of receipt)" value={draft.shopName} onChange={setTop("shopName")} />
        <Select label="Units" value={draft.units} onChange={changeUnits} options={[{ value: "imperial", label: "Imperial (psi, cu ft, ft)" }, { value: "metric", label: "Metric (bar, litres, m)" }]} />
      </section>

      <section className="card grid gap-4 md:grid-cols-4">
        <h2 className="text-lg font-bold md:col-span-4">Prices</h2>
        <Field label={`Helium per ${u.pricePer}`} unit="$" type="number" step="0.01" min="0" value={priceText.heliumPerCf} onChange={setPrice("heliumPerCf")} />
        <Field label={`Oxygen per ${u.pricePer}`} unit="$" type="number" step="0.01" min="0" value={priceText.oxygenPerCf} onChange={setPrice("oxygenPerCf")} />
        <Field label="Air / fill fee per cylinder" unit="$" type="number" step="0.01" min="0" value={priceText.airFillFee} onChange={setPrice("airFillFee")} />
        <Field label="Minimum O₂ charge per cylinder" unit="$" type="number" step="0.01" min="0" value={priceText.minO2Charge} onChange={setPrice("minO2Charge")} />
      </section>

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="text-lg font-bold md:col-span-2">Supply banks (for the booster check)</h2>
        <Field label="Helium bank water volume" unit="L" type="number" min="0" value={draft.banks?.heWaterL ?? 49} onChange={setBank("heWaterL")} hint="A K or T size cylinder is about 49 L." />
        <Field label="Oxygen bank water volume" unit="L" type="number" min="0" value={draft.banks?.o2WaterL ?? 49} onChange={setBank("o2WaterL")} />
      </section>

      <section className="card grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <h2 className="text-lg font-bold">Tank sticker</h2>
          <Field label="Your name on stickers" value={stickerName} maxLength={30} onChange={(e) => setStickerName(e.target.value)} hint="Printed at the bottom of every sticker you print. Each login has its own." />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Label width" unit="mm" type="number" min="15" max="50" value={L.widthMm} onChange={setLabel("widthMm")} hint="B1 Pro prints up to about 48 mm across." />
            <Field label="Label height" unit="mm" type="number" min="10" max="200" value={L.heightMm} onChange={setLabel("heightMm")} />
            <Field label="MOD ppO₂" type="number" step="0.1" min="1" max="1.8" value={L.ppo2} onChange={setLabel("ppo2")} />
            <Select label="MOD water" value={L.water} onChange={setLabel("water")} options={[{ value: "salt", label: "Salt water" }, { value: "fresh", label: "Fresh water" }]} />
            <Select label="Colour" value={L.colorMode} onChange={setLabel("colorMode")} options={[{ value: "black", label: "Black only" }, { value: "hypoxicRed", label: "Red when hypoxic" }, { value: "red", label: "Always red" }]} />
            <Select label="Red applies to" value={L.redApplies} onChange={setLabel("redApplies")} options={[{ value: "mix", label: "Mix only" }, { value: "all", label: "Whole sticker" }]} />
            <Field label="Hypoxic below" unit="% O₂" type="number" min="5" max="21" value={L.hypoxicThresholdPct} onChange={setLabel("hypoxicThresholdPct")} />
            <Select label="Date format" value={L.dateFormat} onChange={setLabel("dateFormat")} options={["MM/DD/YY", "MM/DD/YYYY", "DD/MM/YY", "YYYY-MM-DD"].map((v) => ({ value: v, label: v }))} />
            <Field label="Print darkness" type="number" min="1" max="5" value={L.density} onChange={setLabel("density")} hint="1 to 5. The B1 Pro default is 3." />
          </div>
          <Check label="Two-colour (black/red) labels are loaded" checked={L.twoColorLabels === true} onChange={(v) => setDraft((d) => ({ ...d, label: { ...d.label, twoColorLabels: v } }))} />
          <p className="text-xs text-slate-500">Leave this off for normal labels. Red parts then print in black, so nothing goes missing from the sticker.</p>
        </div>
        <div className="grid content-start gap-3">
          <p className="text-sm font-semibold text-slate-600">Preview with a sample 15/55 trimix</p>
          <StickerPrinter o2="15" he="55" date={new Date().toLocaleDateString("en-CA")} settings={draft} printedBy={stickerName} />
        </div>
      </section>

      <section className="card grid gap-4 md:grid-cols-4">
        <h2 className="text-lg font-bold md:col-span-4">Add a cylinder size</h2>
        <Field className="md:col-span-2" label="Name" value={cyl.label} onChange={(e) => setCyl((c) => ({ ...c, label: e.target.value }))} placeholder="e.g. Faber HP117 — 3,442 psi" />
        <Field label={draft.units === "metric" ? "Water volume" : "Nominal size"} unit={draft.units === "metric" ? "L" : "cu ft"} type="number" value={cyl.size} onChange={(e) => setCyl((c) => ({ ...c, size: e.target.value }))} />
        <Field label="Rated pressure" unit={u.pressure} type="number" value={cyl.rated} onChange={(e) => setCyl((c) => ({ ...c, rated: e.target.value }))} />
        <button type="button" className="btn-ghost md:col-span-4 md:w-fit" onClick={addCylinder}>Add cylinder</button>
      </section>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button type="button" className="btn-primary sticky bottom-4 shadow-lg" onClick={save}>Save settings</button>
    </div>
  );
}

