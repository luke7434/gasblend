import { useState } from "react";
import { saveSettings, addCylinderType } from "../lib/db.js";
import { pricePerCfToDisplay, priceDisplayToPerCf, UNITS } from "../lib/units.js";
import { fromImperial, fromMetric } from "../lib/cylinders.js";
import StickerPrinter from "./StickerPrinter.jsx";
import { Field, Select, Notice } from "./ui.jsx";

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

export default function Settings({ settings, onChange, onCylinderAdded }) {
  const [draft, setDraft] = useState(settings);
  const [msg, setMsg] = useState(null);
  const [cyl, setCyl] = useState({ label: "", size: "", rated: "" });
  const u = UNITS[draft.units];

  const setTop = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const setLabel = (k, numeric = false) => (e) => setDraft((d) => ({ ...d, label: { ...d.label, [k]: numeric ? Number(e.target.value) : e.target.value } }));
  const setPrice = (k, perVolume) => (e) => {
    const v = Number(e.target.value);
    setDraft((d) => ({ ...d, prices: { ...d.prices, [k]: perVolume ? priceDisplayToPerCf(v, d.units) : v } }));
  };
  const setBank = (k) => (e) => setDraft((d) => ({ ...d, banks: { ...(d.banks || {}), [k]: Number(e.target.value) } }));

  const save = async () => {
    try { await saveSettings(draft); onChange(draft); setMsg({ tone: "teal", text: "Settings saved." }); }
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
        <Select label="Units" value={draft.units} onChange={setTop("units")} options={[{ value: "imperial", label: "Imperial (psi, cu ft, ft)" }, { value: "metric", label: "Metric (bar, litres, m)" }]} />
      </section>

      <section className="card grid gap-4 md:grid-cols-4">
        <h2 className="text-lg font-bold md:col-span-4">Prices</h2>
        <Field label={`Helium per ${u.pricePer}`} unit="$" type="number" step="0.01" min="0" value={round(pricePerCfToDisplay(draft.prices.heliumPerCf, draft.units), 3)} onChange={setPrice("heliumPerCf", true)} />
        <Field label={`Oxygen per ${u.pricePer}`} unit="$" type="number" step="0.01" min="0" value={round(pricePerCfToDisplay(draft.prices.oxygenPerCf, draft.units), 3)} onChange={setPrice("oxygenPerCf", true)} />
        <Field label="Air / fill fee per cylinder" unit="$" type="number" step="0.01" min="0" value={draft.prices.airFillFee} onChange={setPrice("airFillFee")} />
        <Field label="Minimum O₂ charge per cylinder" unit="$" type="number" step="0.01" min="0" value={draft.prices.minO2Charge} onChange={setPrice("minO2Charge")} />
      </section>

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="text-lg font-bold md:col-span-2">Supply banks (for the booster check)</h2>
        <Field label="Helium bank water volume" unit="L" type="number" min="0" value={draft.banks?.heWaterL ?? 49} onChange={setBank("heWaterL")} hint="A K or T size cylinder is about 49 L." />
        <Field label="Oxygen bank water volume" unit="L" type="number" min="0" value={draft.banks?.o2WaterL ?? 49} onChange={setBank("o2WaterL")} />
      </section>

      <section className="card grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <h2 className="text-lg font-bold">Tank sticker</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Label width" unit="mm" type="number" min="15" max="50" value={L.widthMm} onChange={setLabel("widthMm", true)} hint="B1 Pro prints up to about 48 mm across." />
            <Field label="Label height" unit="mm" type="number" min="10" max="200" value={L.heightMm} onChange={setLabel("heightMm", true)} />
            <Field label="MOD ppO₂" type="number" step="0.1" min="1" max="1.8" value={L.ppo2} onChange={setLabel("ppo2", true)} />
            <Select label="MOD water" value={L.water} onChange={setLabel("water")} options={[{ value: "salt", label: "Salt water" }, { value: "fresh", label: "Fresh water" }]} />
            <Select label="Colour" value={L.colorMode} onChange={setLabel("colorMode")} options={[{ value: "black", label: "Black only" }, { value: "hypoxicRed", label: "Red when hypoxic" }, { value: "red", label: "Always red" }]} />
            <Select label="Red applies to" value={L.redApplies} onChange={setLabel("redApplies")} options={[{ value: "mix", label: "Mix only" }, { value: "all", label: "Whole sticker" }]} />
            <Field label="Hypoxic below" unit="% O₂" type="number" min="5" max="21" value={L.hypoxicThresholdPct} onChange={setLabel("hypoxicThresholdPct", true)} />
            <Select label="Date format" value={L.dateFormat} onChange={setLabel("dateFormat")} options={["MM/DD/YY", "MM/DD/YYYY", "DD/MM/YY", "YYYY-MM-DD"].map((v) => ({ value: v, label: v }))} />
            <Field label="Print darkness" type="number" min="1" max="5" value={L.density} onChange={setLabel("density", true)} hint="1 to 5. The B1 Pro default is 3." />
          </div>
        </div>
        <div className="grid content-start gap-3">
          <p className="text-sm font-semibold text-slate-600">Preview with a sample 15/55 trimix</p>
          <StickerPrinter o2="15" he="55" date={new Date().toLocaleDateString("en-CA")} settings={draft} />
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

