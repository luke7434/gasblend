import { useEffect, useState } from "react";
import { jsPDF } from "jspdf";
import { listFills, listAllFills } from "../lib/db.js";
import { downloadFillsXlsx } from "../lib/excel.js";
import { money } from "../lib/pricing.js";
import StickerPrinter from "./StickerPrinter.jsx";
import { mixText } from "../lib/label.js";

function exportPdf(rows, title) {
  const doc = new jsPDF();
  doc.setFontSize(15); doc.text(title, 14, 16);
  doc.setFontSize(8); doc.text(`Generated ${new Date().toLocaleString()} · ${rows.length} fill(s)`, 14, 22);
  const cols = [["Tracking", 14], ["Date", 36], ["Customer", 56], ["Analyzed", 100], ["He cf", 125], ["O2 cf", 142], ["By", 158], ["Total", 185]];
  let y = 30;
  doc.setFont(undefined, "bold"); cols.forEach(([t, x]) => doc.text(t, x, y)); doc.setFont(undefined, "normal");
  y += 6;
  for (const r of rows) {
    const cells = [r.tracking_number, r.fill_date, (r.customer_name || "").slice(0, 24), r.analyzed_o2 != null ? mixText(r.analyzed_o2, r.analyzed_he) : "—",
      Number(r.helium_cf || 0).toFixed(1), Number(r.oxygen_cf || 0).toFixed(1), (r.analyzed_by || "").slice(0, 14), money(r.total)];
    cells.forEach((c, i) => doc.text(String(c), cols[i][1], y));
    y += 5.5;
    if (y > 285) { doc.addPage(); y = 16; }
  }
  doc.setFont(undefined, "bold");
  doc.text(`Total: ${money(rows.reduce((s, r) => s + Number(r.total || 0), 0))}`, 14, y + 4);
  doc.save(`${title.replace(/[^a-z0-9]+/gi, "_")}.pdf`);
}

const fileSafe = (t) => t.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

export default function History({ settings, refreshKey, onPrintReceipt }) {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const filters = { search, from, to };

  useEffect(() => {
    // Ignore answers that arrive after the search has changed again, so a slow
    // reply can't replace newer results.
    let current = true;
    const t = setTimeout(() => {
      listFills(filters)
        .then((r) => { if (current) { setRows(r); setError(null); } })
        .catch((e) => { if (current) setError(e.message); });
    }, 250);
    return () => { current = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, from, to, refreshKey]);

  const names = [...new Set(rows.map((r) => r.customer_name))];
  const onePerson = search.trim() && names.length === 1 ? names[0] : null;
  const title = [onePerson || (search.trim() ? `matching ${search.trim()}` : "All fills"), from && `from ${from}`, to && `to ${to}`].filter(Boolean).join(" ");

  const excel = async () => {
    setExporting(true);
    try {
      const all = await listAllFills(filters); // every match, not just what's on screen
      await downloadFillsXlsx(all, `${fileSafe(`GasBlend ${title}`)}.xlsx`);
    } catch (e) { setError(`Excel export failed: ${e.message}`); }
    finally { setExporting(false); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
      <section className="card grid content-start gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Fill history</h2>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={!rows.length || exporting} onClick={excel}>{exporting ? "Exporting…" : "Download Excel"}</button>
            <button type="button" className="btn-ghost" disabled={!rows.length} onClick={() => exportPdf(rows, `Fills - ${title}`)}>PDF</button>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input className="input" placeholder="Search by name or tracking number" value={search} onChange={(e) => setSearch(e.target.value)} />
          <label className="label">From<input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="label">To<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {(search || from || to) && <button type="button" className="w-fit text-sm font-semibold text-teal-700" onClick={() => { setSearch(""); setFrom(""); setTo(""); }}>Clear filters</button>}
        <p className="text-sm text-slate-500">{rows.length} fill{rows.length === 1 ? "" : "s"} · {money(rows.reduce((s, r) => s + Number(r.total || 0), 0))}</p>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="grid gap-2">
          {rows.map((r) => (
            <button type="button" key={r.id} onClick={() => setSelected(r)}
              className={`flex items-center justify-between rounded-xl p-3 text-left text-sm ${selected?.id === r.id ? "bg-teal-50 ring-2 ring-teal-600" : "bg-slate-50 hover:bg-slate-100"}`}>
              <div>
                <p className="font-bold">{r.customer_name}</p>
                <p className="text-slate-500">{r.fill_date} · {r.analyzed_o2 != null ? mixText(r.analyzed_o2, r.analyzed_he) : "not analyzed"} · {r.cylinder_label}{r.doubles ? " ×2" : ""}</p>
              </div>
              <div className="text-right"><p className="font-semibold">{money(r.total)}</p><p className="font-mono text-xs text-slate-400">{r.tracking_number}</p></div>
            </button>
          ))}
          {!rows.length && !error && <p className="py-6 text-center text-sm text-slate-500">No fills found.</p>}
        </div>
      </section>
      <section className="card grid content-start gap-3">
        {selected ? (
          <>
            <h2 className="text-lg font-bold">{selected.tracking_number}</h2>
            <p className="text-sm text-slate-600">{selected.customer_name} · {selected.fill_date}<br />Analyzed by {selected.analyzed_by || "—"}</p>
            <button type="button" className="btn-dark" onClick={() => onPrintReceipt(selected)}>Reprint receipt</button>
            <StickerPrinter o2={selected.analyzed_o2 ?? ""} he={selected.analyzed_he ?? ""} date={selected.fill_date} settings={settings} />
          </>
        ) : <p className="text-sm text-slate-500">Select a fill to reprint its receipt or sticker.</p>}
      </section>
    </div>
  );
}
