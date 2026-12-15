import { useEffect, useRef, useState } from "react";
import { drawLabel, labelReady } from "../lib/label.js";
import { bluetoothAvailable, connectPrinter, printCanvas, printerInfo } from "../lib/niimbot.js";
import { Notice } from "./ui.jsx";

/**
 * Preview and print a tank sticker. Only analyzed values are accepted;
 * printing is blocked until both are entered.
 */
export default function StickerPrinter({ o2, he, date, settings }) {
  const canvasRef = useRef(null);
  const [printer, setPrinter] = useState(printerInfo());
  const [copies, setCopies] = useState(1);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const notReady = labelReady({ o2, he });
  const cfg = { ...settings.label, dpi: printer?.dpi ?? settings.label.dpi, printheadPx: printer?.printheadPx ?? null };
  const [content, setContent] = useState(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    setContent(notReady ? null : drawLabel(canvasRef.current, { o2, he, date }, cfg, settings.units));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o2, he, date, JSON.stringify(cfg), settings.units, notReady]);

  const connect = async () => {
    setBusy(true); setStatus("Choose your Niimbot in the Bluetooth window…");
    try { const info = await connectPrinter(); setPrinter(info); setStatus(`Connected to ${info.model} (${info.dpi} dpi).`); }
    catch (e) { setStatus(`Could not connect: ${e.message}`); }
    finally { setBusy(false); }
  };

  const print = async () => {
    if (notReady) return;
    setBusy(true); setStatus("Printing…");
    try {
      await printCanvas(canvasRef.current, { copies: Number(copies) || 1, density: Number(cfg.density) || 3, red: !!content?.usesRed });
      setStatus(`Printed ${copies} sticker${copies > 1 ? "s" : ""}.`);
    } catch (e) { setStatus(`Print failed: ${e.message}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid gap-3">
      <div className="flex min-h-[9rem] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
        <canvas ref={canvasRef} className={notReady ? "hidden" : "h-auto w-full max-w-xs rounded border border-slate-300 bg-white shadow-sm"} />
        {notReady && <p className="text-center text-sm font-semibold text-slate-500">{notReady}</p>}
      </div>
      {content?.usesRed && <Notice tone="red">This sticker prints in red{content.hypoxic ? " because the mix is hypoxic" : ""}. Red needs Niimbot two-colour (black/red) labels loaded.</Notice>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="label w-24">Copies<input className="input" type="number" min="1" max="20" value={copies} onChange={(e) => setCopies(e.target.value)} /></label>
        {!printer && <button className="btn-ghost" type="button" onClick={connect} disabled={busy || !bluetoothAvailable()}>Connect printer</button>}
        <button className="btn-primary flex-1" type="button" onClick={print} disabled={busy || !!notReady}>Print sticker</button>
      </div>
      {!bluetoothAvailable() && <p className="text-xs text-slate-500">Bluetooth printing needs Chrome or Edge on Windows or Android.</p>}
      {status && <p className="text-xs font-medium text-slate-600">{status}</p>}
    </div>
  );
}
