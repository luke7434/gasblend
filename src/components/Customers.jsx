import { useEffect, useMemo, useState } from "react";
import { listFills, listAllFills, saveCustomer, updateCustomer } from "../lib/db.js";
import { downloadFillsXlsx } from "../lib/excel.js";
import { money } from "../lib/pricing.js";
import { Field, Notice } from "./ui.jsx";

const BLANK = { name: "", phone: "", email: "", cert_agency: "", cert_level: "", notes: "" };
const fileSafe = (t) => t.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

/** Customer list with a profile and full fill history for each person. */
export default function Customers({ customers, onCustomerSaved, onPrintReceipt }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null); // customer row, or "new"
  const [form, setForm] = useState(BLANK);
  const [fills, setFills] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => !q || `${c.name} ${c.phone || ""} ${c.email || ""}`.toLowerCase().includes(q));
  }, [customers, search]);

  const open = (c) => {
    setSelected(c); setMsg(null);
    setForm(c === "new" ? BLANK : Object.fromEntries(Object.keys(BLANK).map((k) => [k, c[k] ?? ""])));
  };

  useEffect(() => {
    if (!selected || selected === "new") { setFills([]); return; }
    // Clicking quickly between customers: only show the history of the one picked last.
    let current = true;
    setFills([]);
    listFills({ customerId: selected.id })
      .then((r) => { if (current) setFills(r); })
      .catch((e) => { if (current) setMsg({ tone: "red", text: e.message }); });
    return () => { current = false; };
  }, [selected]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const row = selected === "new" ? await saveCustomer(form) : await updateCustomer(selected.id, form);
      onCustomerSaved(row); setSelected(row);
      setMsg({ tone: "teal", text: "Customer saved." });
    } catch (e) {
      setMsg({ tone: "red", text: /duplicate|unique/i.test(e.message) ? "There's already a customer with that name." : e.message });
    } finally { setBusy(false); }
  };

  const excel = async () => {
    try {
      const all = await listAllFills({ customerId: selected.id });
      await downloadFillsXlsx(all, `${fileSafe(`GasBlend ${selected.name} fills`)}.xlsx`);
    } catch (e) { setMsg({ tone: "red", text: `Excel export failed: ${e.message}` }); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[20rem_1fr]">
      <section className="card grid content-start gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Customers</h2>
          <button type="button" className="btn-ghost" onClick={() => open("new")}>New</button>
        </div>
        <input className="input" placeholder="Search name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="grid max-h-[32rem] gap-1 overflow-auto">
          {shown.map((c) => (
            <button type="button" key={c.id} onClick={() => open(c)}
              className={`rounded-lg px-3 py-2 text-left text-sm ${selected?.id === c.id ? "bg-teal-50 ring-2 ring-teal-600" : "hover:bg-slate-100"}`}>
              <p className="font-semibold">{c.name}</p>
              {c.phone && <p className="text-xs text-slate-500">{c.phone}</p>}
            </button>
          ))}
          {!shown.length && <p className="py-4 text-center text-sm text-slate-500">No customers yet. They're added automatically when you save a fill, or with New.</p>}
        </div>
      </section>

      {selected ? (
        <div className="grid content-start gap-5">
          <section className="card grid gap-3 md:grid-cols-2">
            <h2 className="text-lg font-bold md:col-span-2">{selected === "new" ? "New customer" : selected.name}</h2>
            <Field label="Name" value={form.name} onChange={set("name")} />
            <Field label="Phone" type="tel" value={form.phone} onChange={set("phone")} />
            <Field label="Email" type="email" value={form.email} onChange={set("email")} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cert agency" value={form.cert_agency} onChange={set("cert_agency")} placeholder="IANTD, TDI…" />
              <Field label="Cert level" value={form.cert_level} onChange={set("cert_level")} placeholder="Normoxic trimix…" />
            </div>
            <label className="label md:col-span-2">Notes<textarea className="input min-h-[5rem]" value={form.notes} onChange={set("notes")} /></label>
            {msg && <div className="md:col-span-2"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
            <button type="button" className="btn-primary md:w-fit" disabled={busy || !form.name.trim()} onClick={save}>Save customer</button>
          </section>

          {selected !== "new" && (
            <section className="card grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">Fill history</h2>
                  <p className="text-sm text-slate-500">{fills.length} fill{fills.length === 1 ? "" : "s"} · {money(fills.reduce((s, r) => s + Number(r.total || 0), 0))}</p>
                </div>
                <button type="button" className="btn-primary" disabled={!fills.length} onClick={excel}>Download Excel</button>
              </div>
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-slate-400"><th className="py-2">Date</th><th>Tracking</th><th>Mix</th><th>Cylinder</th><th className="text-right">Total</th><th /></tr></thead>
                <tbody>
                  {fills.map((f) => (
                    <tr key={f.id} className="border-b border-slate-100">
                      <td className="py-2">{f.fill_date}</td>
                      <td className="font-mono text-xs">{f.tracking_number}</td>
                      <td>{f.analyzed_o2}/{f.analyzed_he}</td>
                      <td>{f.cylinder_label}{f.doubles ? " ×2" : ""}</td>
                      <td className="text-right font-semibold">{money(f.total)}</td>
                      <td className="text-right"><button type="button" className="text-xs font-semibold text-teal-700" onClick={() => onPrintReceipt(f)}>Receipt</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!fills.length && <p className="py-4 text-center text-sm text-slate-500">No fills yet.</p>}
            </section>
          )}
        </div>
      ) : <section className="card text-sm text-slate-500">Pick a customer to see their details and every fill they've had.</section>}
    </div>
  );
}
