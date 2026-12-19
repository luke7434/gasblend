import { useEffect, useMemo, useRef, useState } from "react";
import { computeFill, EMPTY_FORM, MODES } from "../lib/fill.js";
import { UNITS, fmt, pricePerCfToDisplay } from "../lib/units.js";
import { money } from "../lib/pricing.js";
import { labelReady } from "../lib/label.js";
import { insertFill, saveCustomer, newId } from "../lib/db.js";
import StickerPrinter from "./StickerPrinter.jsx";
import { Field, Select, Check, Segmented, Notice } from "./ui.jsx";

const today = () => new Date().toLocaleDateString("en-CA");

export default function FillDesk({ settings, cylinders, customers, onCustomerSaved, onSaved, onPrintReceipt }) {
  const u = UNITS[settings.units] || UNITS.imperial;
  const [form, setForm] = useState(EMPTY_FORM);
  const [cust, setCust] = useState({ name: "", phone: "" });
  const [analysis, setAnalysis] = useState({ o2: "", he: "", by: "" });
  const [fillDate, setFillDate] = useState(today());
  const [dateTouched, setDateTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  // A double tap can fire Save twice before the button disables; this stops the second one.
  const savingNow = useRef(false);
  // One id per fill being entered. Re-sent if Save is pressed again after an
  // error, so a save that got through on bad Wi-Fi is never stored twice.
  const fillId = useRef(newId());

  // If the app is left open overnight, move the fill date to today (unless
  // someone picked a date on purpose).
  useEffect(() => {
    if (dateTouched) return;
    const roll = () => setFillDate((d) => (d === today() ? d : today()));
    const t = setInterval(roll, 60000);
    document.addEventListener("visibilitychange", roll);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", roll); };
  }, [dateTouched]);
  const [message, setMessage] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const result = useMemo(() => computeFill(form, settings, cylinders), [form, settings, cylinders]);
  const blendMode = form.mode === "partial" || form.mode === "continuous";
  const p = (bar) => `${fmt(u.toPressure(bar))} ${u.pressure}`;
  const gas = (cf) => (settings.units === "metric" ? `${fmt(cf * 28.3168)} L` : `${fmt(cf, 1)} cu ft`);

  const pickCustomer = (name) => {
    const match = customers.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    setCust({ name, phone: match?.phone ?? cust.phone });
  };

  const analysisError = labelReady({ o2: analysis.o2, he: analysis.he });
  const saveBlock =
    !cust.name.trim() ? "Enter the customer's name."
    : blendMode && result.error ? result.error
    : analysisError ? analysisError
    : !analysis.by.trim() ? "Enter who analyzed the fill."
    : !fillDate ? "Enter the fill date."
    : !Number.isFinite(result.price.total) ? "The price can't be worked out. Check the numbers entered."
    : null;

  const buildRow = () => ({
    customer_name: cust.name.trim(),
    phone: cust.phone || null,
    fill_date: fillDate,
    mode: form.mode,
    cylinder_label: result.cyl.label,
    water_l: result.cyl.waterL,
    rated_bar: result.cyl.ratedBar,
    doubles: form.doubles,
    description: form.description || null,
    start_o2: blendMode && Number(form.startPressure) > 0 ? Number(form.startO2) : null,
    start_he: blendMode && Number(form.startPressure) > 0 ? Number(form.startHe) : null,
    start_bar: blendMode ? result.blend?.startBar ?? null : null,
    bleed_to_bar: blendMode ? result.blend?.bleedTo ?? null : null,
    target_o2: blendMode ? Number(form.targetO2) : null,
    target_he: blendMode ? Number(form.targetHe) : null,
    target_bar: blendMode ? result.blend?.finalBar ?? null : null,
    helium_cf: result.heliumCf,
    oxygen_cf: result.oxygenCf,
    air_cf: result.airCf,
    analyzed_o2: Number(analysis.o2),
    analyzed_he: Number(analysis.he),
    analyzed_by: analysis.by.trim(),
    units: settings.units,
    prices: settings.prices,
    line_items: result.price.lines,
    total: result.price.total,
    details: { form, steps: result.blend?.steps ?? null, bank: result.bank },
  });

  const save = async (printReceipt) => {
    if (saveBlock || savingNow.current) return;
    savingNow.current = true;
    setSaving(true); setMessage(null);
    try {
      const customer = await saveCustomer({ name: cust.name, phone: cust.phone || null });
      onCustomerSaved(customer);
      const saved = await insertFill({ ...buildRow(), id: fillId.current, customer_id: customer.id ?? null });
      fillId.current = newId();
      onSaved(saved);
      setMessage({ tone: "teal", text: `Saved as ${saved.tracking_number}.` });
      if (printReceipt) onPrintReceipt(saved);
      setForm((f) => ({ ...EMPTY_FORM, mode: f.mode, cylinderIndex: f.cylinderIndex, doubles: f.doubles }));
      setAnalysis((a) => ({ o2: "", he: "", by: a.by }));
      setFillDate(today());
      setDateTouched(false);
      setCust({ name: "", phone: "" });
    } catch (e) {
      setMessage({ tone: "red", text: `Not saved: ${e.message}` });
    } finally { savingNow.current = false; setSaving(false); }
  };

  return (
    <div className="grid gap-5">
      <section className="card grid gap-4 md:grid-cols-4">
        <label className="label md:col-span-2">Customer
          <input className="input" list="customer-list" value={cust.name} onChange={(e) => pickCustomer(e.target.value)} placeholder="Name" />
          <datalist id="customer-list">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        </label>
        <Field label="Phone" type="tel" value={cust.phone} onChange={(e) => setCust((c) => ({ ...c, phone: e.target.value }))} />
        <Field label="Fill date" type="date" value={fillDate} onChange={(e) => { setFillDate(e.target.value); setDateTouched(true); }} />
        <Field className="md:col-span-4" label="Tank description" value={form.description} onChange={set("description")} placeholder="e.g. Blue LP85 doubles, serial ending 4417" />
      </section>

      <Segmented value={form.mode} onChange={(m) => setForm((f) => ({ ...f, mode: m }))} options={MODES} />

      <section className="card grid gap-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Select className="md:col-span-2" label="Cylinder" value={form.cylinderIndex} onChange={(e) => setForm((f) => ({ ...f, cylinderIndex: Number(e.target.value) }))}
            options={cylinders.map((c, i) => ({ value: i, label: c.label }))} />
          <div className="flex items-end pb-2"><Check label="Doubles (2 cylinders)" checked={form.doubles} onChange={(v) => setForm((f) => ({ ...f, doubles: v }))} /></div>
        </div>

        {blendMode ? (
          <>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Already in the cylinder</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Pressure" unit={u.pressure} type="number" inputMode="decimal" min="0" value={form.startPressure} onChange={set("startPressure")} hint="Leave blank if empty." />
                <Field label="O₂" unit="%" type="number" inputMode="decimal" value={form.startO2} onChange={set("startO2")} />
                <Field label="He" unit="%" type="number" inputMode="decimal" value={form.startHe} onChange={set("startHe")} />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Target</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="O₂" unit="%" type="number" inputMode="decimal" value={form.targetO2} onChange={set("targetO2")} />
                <Field label="He" unit="%" type="number" inputMode="decimal" value={form.targetHe} onChange={set("targetHe")} hint="0 for nitrox." />
                <Field label="Fill pressure" unit={u.pressure} type="number" inputMode="decimal" value={form.targetPressure} onChange={set("targetPressure")} />
              </div>
            </div>
            {form.mode === "partial" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Select label="Fill order" value={form.order} onChange={set("order")} options={[{ value: "heFirst", label: "He → O₂ → Air" }, { value: "o2First", label: "O₂ → He → Air" }]} />
                <Field label="Helium bank pressure" unit={u.pressure} type="number" inputMode="decimal" value={form.heBankPressure} onChange={set("heBankPressure")} hint="Optional. Checks decant vs booster." />
                <Field label="Oxygen bank pressure" unit={u.pressure} type="number" inputMode="decimal" value={form.o2BankPressure} onChange={set("o2BankPressure")} hint="Optional." />
              </div>
            )}
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Helium used" unit={form.mode === "price_pressure" ? u.pressure : u.gas} type="number" inputMode="decimal" value={form.heUsed} onChange={set("heUsed")} />
            <Field label="Oxygen used" unit={form.mode === "price_pressure" ? u.pressure : u.gas} type="number" inputMode="decimal" value={form.o2Used} onChange={set("o2Used")} />
          </div>
        )}
        <div className="flex flex-wrap gap-5">
          <Check label="Charge air / fill fee" checked={form.chargeAir} onChange={(v) => setForm((f) => ({ ...f, chargeAir: v }))} />
          <Check label="Minimum O₂ charge" checked={form.useMinO2} onChange={(v) => setForm((f) => ({ ...f, useMinO2: v }))} />
        </div>
      </section>

      {!(Number(settings.prices.heliumPerCf) > 0 && Number(settings.prices.oxygenPerCf) > 0) && (
        <Notice tone="red">Helium or oxygen price is $0. Set your prices in Settings before charging for fills.</Notice>
      )}
      {blendMode && result.error && <Notice>{result.error}</Notice>}
      {result.warning && <Notice tone="red">{result.warning}</Notice>}

      {blendMode && !result.error && result.blend && (
        <section className="card grid gap-4">
          <h2 className="text-lg font-bold">{form.mode === "partial" ? "Fill directions" : "Continuous blend setup"}</h2>
          {result.blend.bleedTo != null && (
            <Notice tone="red">Bleed the cylinder down to <b>{p(result.blend.bleedTo)}</b> first. The gas already in it can't be topped up to this target as it is.</Notice>
          )}
          {form.mode === "partial" ? (
            <div className="grid gap-3 md:grid-cols-3">
              {result.blend.steps.map((s, i) => (
                <div key={s.gas} className={`rounded-xl p-4 ${s.gas === "He" ? "bg-cyan-950 text-white" : s.gas === "O₂" ? "bg-teal-700 text-white" : "bg-slate-200"}`}>
                  <p className="text-xs font-bold uppercase tracking-widest opacity-70">Step {i + 1} · {s.gas}</p>
                  <p className="mt-2 text-3xl font-black">{fmt(u.toPressure(s.toBar))} <span className="text-sm font-semibold">{u.pressure}</span></p>
                  <p className="text-sm opacity-80">add {fmt(u.toPressure(s.addedBar))} {u.pressure} · {gas(s.freeL / 28.3168)}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-teal-700 p-4 text-white"><p className="text-xs font-bold uppercase tracking-widest opacity-70">Intake O₂</p><p className="text-3xl font-black">{(result.blend.intakeO2 * 100).toFixed(1)}%</p></div>
              <div className="rounded-xl bg-cyan-950 p-4 text-white"><p className="text-xs font-bold uppercase tracking-widest opacity-70">Intake He</p><p className="text-3xl font-black">{(result.blend.intakeHe * 100).toFixed(1)}%</p></div>
              <div className="rounded-xl bg-slate-200 p-4"><p className="text-xs font-bold uppercase tracking-widest opacity-70">Pump to</p><p className="text-3xl font-black">{p(result.blend.finalBar)}</p></div>
              {result.blend.warnings.map((w) => <div key={w} className="md:col-span-3"><Notice tone="red">{w}</Notice></div>)}
            </div>
          )}
          {result.bank.length > 0 && (
            <div className="grid gap-2">
              {result.bank.map((b) => (
                <Notice key={b.gas} tone={!b.enoughGas ? "red" : b.boostNeeded ? "amber" : "teal"}>
                  <b>{b.gas} bank:</b>{" "}
                  {!b.enoughGas ? "Not enough gas in the bank for this step."
                    : b.boostNeeded ? `Decant to ${p(b.decantToBar)}, then boost to ${p(b.boostToBar)}. Bank left at about ${p(b.bankAfterBar)}.`
                    : `Decant only, no booster needed. Bank left at about ${p(b.bankAfterBar)}.`}
                </Notice>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">Gauge pressures include real-gas correction. Always analyze before the sticker goes on.</p>
        </section>
      )}

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Price</h2>
          <p className="text-3xl font-black text-teal-700">{money(result.price.total)}</p>
        </div>
        <table className="mt-3 w-full text-sm">
          <tbody>
            {result.price.lines.map((l) => (
              <tr key={l.name} className="border-b border-slate-100">
                <td className="py-2 font-semibold">{l.name}</td>
                <td className="py-2 text-right text-slate-500">{l.cf == null ? "" : gas(l.cf)}</td>
                <td className="py-2 text-right text-slate-500">{l.unit === "cu ft" ? `${money(pricePerCfToDisplay(l.rate, settings.units))}/${u.pricePer}` : `${money(l.rate)}/cylinder`}</td>
                <td className="py-2 text-right font-bold">{money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card grid gap-5 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <h2 className="text-lg font-bold">Final analysis</h2>
          <p className="text-sm text-slate-500">The sticker only ever shows these analyzer readings. Saving and printing stay locked until they're entered.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Analyzed O₂" unit="%" type="number" inputMode="decimal" step="0.1" value={analysis.o2} onChange={(e) => setAnalysis((a) => ({ ...a, o2: e.target.value }))} />
            <Field label="Analyzed He" unit="%" type="number" inputMode="decimal" step="0.1" value={analysis.he} onChange={(e) => setAnalysis((a) => ({ ...a, he: e.target.value }))} />
          </div>
          <Field label="Analyzed by" value={analysis.by} onChange={(e) => setAnalysis((a) => ({ ...a, by: e.target.value }))} />
          {blendMode && !analysisError && form.targetO2 !== "" && (Math.abs(Number(analysis.o2) - Number(form.targetO2)) > 1 || Math.abs(Number(analysis.he) - Number(form.targetHe)) > 2) && (
            <Notice tone="amber">The analyzed mix is off the target by more than 1% O₂ or 2% He. Check before releasing the cylinder.</Notice>
          )}
          {saveBlock && <p className="text-sm font-semibold text-amber-700">{saveBlock}</p>}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary flex-1" disabled={!!saveBlock || saving} onClick={() => save(true)}>{saving ? "Saving…" : "Save and print receipt"}</button>
            <button type="button" className="btn-ghost" disabled={!!saveBlock || saving} onClick={() => save(false)}>Save only</button>
          </div>
        </div>
        <div className="grid content-start gap-3">
          <h2 className="text-lg font-bold">Tank sticker</h2>
          <StickerPrinter o2={analysis.o2} he={analysis.he} date={fillDate} settings={settings} />
        </div>
      </section>
    </div>
  );
}
