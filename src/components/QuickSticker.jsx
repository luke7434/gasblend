import { useEffect, useState } from "react";
import StickerPrinter from "./StickerPrinter.jsx";
import { Field } from "./ui.jsx";

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

/** Print a sticker for a tank you analyzed yourself. Nothing is saved. */
export default function QuickSticker({ settings }) {
  const [o2, setO2] = useState("");
  const [he, setHe] = useState("");
  const [date, setDate] = useState(today());
  const [dateTouched, setDateTouched] = useState(false);
  // Left open overnight: keep the sticker date on today unless it was changed on purpose.
  useEffect(() => {
    if (dateTouched) return;
    const roll = () => setDate((d) => (d === today() ? d : today()));
    const t = setInterval(roll, 60000);
    document.addEventListener("visibilitychange", roll);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", roll); };
  }, [dateTouched]);
  return (
    <section className="card grid gap-5 md:grid-cols-2">
      <div className="grid content-start gap-4">
        <div>
          <h2 className="text-lg font-bold">Quick sticker</h2>
          <p className="text-sm text-slate-500">For a tank you've just analyzed. Nothing here is saved or logged.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Analyzed O₂" unit="%" type="number" inputMode="decimal" min="0" max="100" step="0.1" value={o2} onChange={(e) => setO2(e.target.value)} autoFocus />
          <Field label="Analyzed He" unit="%" type="number" inputMode="decimal" min="0" max="100" step="0.1" value={he} onChange={(e) => setHe(e.target.value)} hint="Enter 0 for nitrox or air." />
        </div>
        <Field label="Date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setDateTouched(true); }} />
        <button type="button" className="btn-ghost w-fit" onClick={() => { setO2(""); setHe(""); setDate(today()); setDateTouched(false); }}>Clear</button>
      </div>
      <StickerPrinter o2={o2} he={he} date={date} settings={settings} />
    </section>
  );
}
