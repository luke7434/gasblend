import { money } from "../lib/pricing.js";
import { UNITS, fmt } from "../lib/units.js";

/** Printed on a normal printer via window.print(). Works from a saved fill row. */
export default function Receipt({ fill, settings }) {
  if (!fill) return null;
  const u = UNITS[fill.units] || UNITS.imperial;
  const p = (bar) => (bar == null ? "—" : `${fmt(u.toPressure(Number(bar)))} ${u.pressure}`);
  const lines = fill.line_items || [];
  const blendMode = fill.mode === "partial" || fill.mode === "continuous";
  return (
    <div className="mx-auto max-w-3xl font-sans text-[13px] text-black">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-xl font-black">{settings.shopName || "Gas fill receipt"}</p>
          <p className="text-xs uppercase tracking-widest">Fill receipt</p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase">Tracking number</p>
          <p className="font-mono text-lg font-bold">{fill.tracking_number}</p>
          <p>{fill.fill_date}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-8 gap-y-1 border-b border-black py-3">
        <p><b>Customer:</b> {fill.customer_name}</p>
        <p><b>Phone:</b> {fill.phone || "—"}</p>
        <p><b>Cylinder:</b> {fill.cylinder_label}{fill.doubles ? " (doubles)" : ""}</p>
        <p><b>Description:</b> {fill.description || "—"}</p>
        {blendMode && <p><b>Target mix:</b> {fill.target_o2}/{fill.target_he} (O₂/He) to {p(fill.target_bar)}</p>}
        {blendMode && <p><b>Method:</b> {fill.mode === "partial" ? "Partial pressure" : "Continuous blend"}</p>}
      </div>

      <table className="mt-3 w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Item</th><th className="py-1 text-right">Cu ft</th><th className="py-1 text-right">Rate</th><th className="py-1 text-right">Amount</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.name} className="border-b border-slate-300">
              <td className="py-1">{l.name}</td>
              <td className="py-1 text-right">{l.cf == null ? "—" : Number(l.cf).toFixed(2)}</td>
              <td className="py-1 text-right">{money(l.rate)}/{l.unit}</td>
              <td className="py-1 text-right">{money(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={3} className="pt-2 text-lg font-black">Total</td><td className="pt-2 text-right text-lg font-black">{money(fill.total)}</td></tr></tfoot>
      </table>

      <div className="mt-5 grid grid-cols-2 gap-8 border-t border-black pt-3">
        <div>
          <p className="font-bold">Analyzed mix (O₂ / He)</p>
          <p className="mt-1 font-mono text-lg">{fill.analyzed_o2 != null ? `${fill.analyzed_o2}% / ${fill.analyzed_he}%` : "________ / ________"}</p>
          <p className="text-xs">Analyzed by: {fill.analyzed_by || "________________"}</p>
        </div>
        <div>
          <p className="font-bold">Received by (signature)</p>
          <p className="mt-6 border-b border-black" />
          <p className="mt-1 text-xs">I have analyzed this gas myself before use.</p>
        </div>
      </div>
      <p className="mt-5 text-[10px] leading-snug">{settings.receiptDisclaimer}</p>
    </div>
  );
}
