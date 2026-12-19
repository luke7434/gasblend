import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { isCloud, configMissing, getSession, onAuthChange, signIn, signOut, hasStaffAccess, loadSettings, listCustomers, listCylinderTypes, DEFAULT_SETTINGS } from "./lib/db.js";
import { BUILT_IN_CYLINDERS, fromRow } from "./lib/cylinders.js";
import FillDesk from "./components/FillDesk.jsx";
import QuickSticker from "./components/QuickSticker.jsx";
import History from "./components/History.jsx";
import Customers from "./components/Customers.jsx";
import Settings from "./components/Settings.jsx";
import Receipt from "./components/Receipt.jsx";
import { Segmented, Field, Notice } from "./components/ui.jsx";

const TABS = [
  { id: "fill", label: "Fill desk" },
  { id: "quick", label: "Quick sticker" },
  { id: "customers", label: "Customers" },
  { id: "history", label: "History" },
  { id: "settings", label: "Settings" },
];

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(null);
    try { await signIn(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <form onSubmit={submit} className="card grid w-full max-w-sm gap-4">
        <h1 className="text-2xl font-black">GasBlend</h1>
        <Field label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <Notice tone="red">{error}</Notice>}
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [tab, setTab] = useState("fill");
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [customers, setCustomers] = useState([]);
  const [customCylinders, setCustomCylinders] = useState([]);
  const [receiptFill, setReceiptFill] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [loadTry, setLoadTry] = useState(0);
  const [noAccess, setNoAccess] = useState(false);

  useEffect(() => {
    getSession().then(setSession).catch(() => setSession(null));
    const sub = onAuthChange(setSession);
    return () => sub.unsubscribe();
  }, []);

  // Changes only when a different person signs in (not on hourly token refreshes).
  const userKey = session ? session.user?.id ?? session.user?.email ?? "signed-in" : null;
  useEffect(() => {
    if (!session) return;
    setLoadError(null);
    setNoAccess(false);
    let current = true;
    hasStaffAccess()
      .then((ok) => {
        if (!current) return null;
        setNoAccess(!ok);
        return ok ? Promise.all([loadSettings(), listCustomers(), listCylinderTypes()]) : null;
      })
      .then((r) => {
        if (!current || !r) return;
        const [s, c, cy] = r;
        setSettings(s); setCustomers(c); setCustomCylinders(cy); setLoaded(true);
      })
      .catch((e) => { if (current) setLoadError(e.message); });
    return () => { current = false; };
    // Only reload when the person signing in changes, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey, loadTry]);

  // Another device may have changed prices: refresh settings when this window
  // comes back into view, so a fill is never priced from stale numbers.
  useEffect(() => {
    if (!session) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") loadSettings().then(setSettings).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [session]);

  // Print the receipt once it has rendered into the print-only area.
  useEffect(() => {
    if (!receiptFill) return;
    const t = setTimeout(() => window.print(), 50);
    return () => clearTimeout(t);
  }, [receiptFill]);

  const cylinders = useMemo(() => [...BUILT_IN_CYLINDERS, ...customCylinders.map(fromRow)], [customCylinders]);

  if (configMissing) {
    return (
      <main className="grid min-h-screen place-items-center p-4">
        <div className="card max-w-md"><Notice tone="red">This copy of GasBlend isn't connected to a database. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY when building it (see the README).</Notice></div>
      </main>
    );
  }
  if (session === undefined) return null;
  if (!session) return <Login />;
  if (noAccess) {
    return (
      <main className="grid min-h-screen place-items-center p-4">
        <div className="card grid max-w-md gap-4">
          <Notice tone="red">This login ({session.user?.email}) isn't on the GasBlend staff list. Ask the shop owner to add it.</Notice>
          <button type="button" className="btn-ghost" onClick={signOut}>Sign out</button>
        </div>
      </main>
    );
  }

  const customerSaved = (c) => setCustomers((all) => [...all.filter((x) => x.id !== c.id), c].sort((a, b) => a.name.localeCompare(b.name)));
  const printReceipt = (fill) => setReceiptFill({ ...fill, _t: Date.now() });

  return (
    <>
      <div id="app-shell" className="mx-auto grid max-w-6xl gap-5 px-4 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-teal-700">{settings.shopName || "Fill station"}</p>
            <h1 className="text-3xl font-black tracking-tight">GasBlend</h1>
          </div>
          {isCloud && <button type="button" className="btn-ghost" onClick={signOut}>Sign out</button>}
        </header>
        {!isCloud && <Notice>Local mode: no Supabase connection is set up, so fills are only kept in this browser. See the README to connect your database.</Notice>}
        {loadError && (
          <Notice tone="red">
            Could not load your prices and settings: {loadError}. Nothing can be saved until this works.{" "}
            <button type="button" className="underline" onClick={() => setLoadTry((n) => n + 1)}>Try again</button>
          </Notice>
        )}
        {!loaded && !loadError && <p className="text-sm text-slate-500">Loading…</p>}
        {loaded && <Segmented value={tab} onChange={setTab} options={TABS} />}
        {loaded && tab === "fill" && <FillDesk settings={settings} cylinders={cylinders} customers={customers} onCustomerSaved={customerSaved} onSaved={() => setRefreshKey((k) => k + 1)} onPrintReceipt={printReceipt} />}
        {loaded && tab === "quick" && <QuickSticker settings={settings} />}
        {loaded && tab === "customers" && <Customers customers={customers} onCustomerSaved={customerSaved} onPrintReceipt={printReceipt} />}
        {loaded && tab === "history" && <History settings={settings} refreshKey={refreshKey} onPrintReceipt={printReceipt} />}
        {loaded && tab === "settings" && <Settings key={JSON.stringify(settings)} settings={settings} onChange={setSettings} onCylinderAdded={(row) => setCustomCylinders((c) => [...c, row])} />}
        <p className="text-xs text-slate-500">GasBlend is open-source software provided without warranty. Gauge targets are calculations; every cylinder must be analyzed before use.</p>
      </div>
      {createPortal(<div id="receipt"><Receipt fill={receiptFill} settings={settings} /></div>, document.body)}
    </>
  );
}
