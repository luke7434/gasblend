// Data layer. Uses Supabase when VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
// are set; otherwise falls back to this browser's local storage so the app can
// be tried without a database (clearly marked as "local only" in the UI).

import { createClient } from "@supabase/supabase-js";
import { DEFAULT_LABEL } from "./label.js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
// Shop Wi-Fi can drop mid-request. Without a time limit a save could sit on
// "Saving…" forever; with one, the person gets an error and can press Save again
// (fills are saved with a fixed id, so a retry can never create a duplicate).
export const REQUEST_TIMEOUT_MS = 20000;
const fetchWithTimeout = (input, init = {}) => {
  if (typeof AbortSignal === "undefined" || !AbortSignal.timeout) return fetch(input, init); // very old browsers
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal && AbortSignal.any ? AbortSignal.any([init.signal, timeout]) : init.signal || timeout;
  return fetch(input, { ...init, signal }).catch((e) => {
    if (timeout.aborted) throw new Error("The connection timed out. Check the internet connection and try again.");
    throw e;
  });
};
export const supabase = url && key ? createClient(url, key, { global: { fetch: fetchWithTimeout } }) : null;
export const isCloud = !!supabase;
// A real (production) build must never fall back to browser-only storage by
// accident: fills would silently stay on one computer. Local mode is only for
// development, or when VITE_LOCAL_MODE=true is set on purpose.
export const configMissing = !supabase && import.meta.env.PROD && import.meta.env.VITE_LOCAL_MODE !== "true";

export const DEFAULT_SETTINGS = {
  shopName: "",
  units: "imperial",
  prices: { heliumPerCf: 0, oxygenPerCf: 0, airFillFee: 0, minO2Charge: 0 },
  label: DEFAULT_LABEL,
  receiptDisclaimer:
    "The receiver of these cylinders is responsible for analyzing the gas with a calibrated analyzer before use. The blender and filling facility make no warranty, express or implied, about the composition or suitability of this fill. Use of this gas is at the receiver's own risk.",
};

const merge = (data) => ({
  ...DEFAULT_SETTINGS,
  ...data,
  // A damaged or unknown value would break every screen that shows units.
  units: data?.units === "metric" ? "metric" : "imperial",
  prices: { ...DEFAULT_SETTINGS.prices, ...(data?.prices || {}) },
  label: { ...DEFAULT_SETTINGS.label, ...(data?.label || {}) },
});

const check = ({ data, error }) => {
  if (error) throw Object.assign(new Error(friendly(error.message)), { code: error.code });
  return data;
};
// Turn the browser's bare network errors into something a person can act on.
const friendly = (m = "") =>
  /failed to fetch|networkerror|load failed|network request failed/i.test(m)
    ? "No connection to the database. Check the internet connection and try again."
    : m;
const isDuplicate = (e) => e?.code === "23505";

// Random id for a new record. crypto.randomUUID is missing on some older tablets.
export const newId = () => {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// Local fallback --------------------------------------------------------------
const local = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(`gasblend:${k}`)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(`gasblend:${k}`, JSON.stringify(v)),
};

// Auth --------------------------------------------------------------------------
export async function getSession() {
  if (!supabase) return { user: { email: "local" } };
  return (await supabase.auth.getSession()).data.session;
}
export const onAuthChange = (cb) =>
  supabase ? supabase.auth.onAuthStateChange((_e, s) => cb(s)).data.subscription : { unsubscribe() {} };
export const signIn = async (email, password) => check(await supabase.auth.signInWithPassword({ email, password }));
export const signOut = async () => supabase && supabase.auth.signOut();

// GasBlend shares its Supabase project with another app whose users can sign
// up themselves. Only logins on the GasBlend staff list may see GasBlend data
// (the database enforces this; this check just explains it on screen).
// Before that database change is applied the check doesn't exist yet, and
// everyone signed in keeps access as before.
export async function hasStaffAccess() {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc("is_gasblend_staff");
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return true; // check not installed yet
    throw new Error(friendly(error.message));
  }
  return data === true;
}

// The name printed at the bottom of tank stickers belongs to whoever is signed
// in, so each person sets their own in Settings. Blank until they do.
export async function getStickerName() {
  if (!supabase) return local.get("stickerName", "");
  const user = (await supabase.auth.getSession()).data.session?.user;
  return user?.user_metadata?.sticker_name || "";
}
export async function saveStickerName(name) {
  const clean = String(name || "").trim().slice(0, 30);
  if (!supabase) { local.set("stickerName", clean); return clean; }
  check(await supabase.auth.updateUser({ data: { sticker_name: clean } }));
  return clean;
}

// Settings ----------------------------------------------------------------------
export async function loadSettings() {
  if (!supabase) return merge(local.get("settings", {}));
  const row = check(await supabase.from("settings").select("data").eq("id", 1).maybeSingle());
  return merge(row?.data || {});
}
export async function saveSettings(settings) {
  if (!supabase) return local.set("settings", settings);
  const rows = check(await supabase.from("settings").update({ data: settings, updated_at: new Date().toISOString() }).eq("id", 1).select("id"));
  if (!rows?.length) throw new Error("The settings record is missing from the database, so nothing was saved.");
}

// Customers ---------------------------------------------------------------------
export async function listCustomers() {
  if (!supabase) return local.get("customers", []);
  return check(await supabase.from("customers").select("*").order("name"));
}
export async function saveCustomer(c) {
  const name = c.name.trim();
  if (!supabase) {
    const all = local.get("customers", []);
    const i = all.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
    const keep = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    const row = { ...(i >= 0 ? all[i] : { id: newId(), created_at: new Date().toISOString() }), ...keep, name };
    if (i >= 0) all[i] = row; else all.push(row);
    local.set("customers", all.sort((a, b) => a.name.localeCompare(b.name)));
    return row;
  }
  // Exact, case-insensitive match: escape the LIKE wildcards % _ and \
  const pattern = name.replace(/[\\%_]/g, (m) => `\\${m}`);
  const rows = check(await supabase.from("customers").select("*").ilike("name", pattern).limit(1));
  const existing = rows[0];
  // Never wipe a saved phone number just because the box was left blank.
  const changes = Object.fromEntries(Object.entries({ ...c, name }).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  if (existing) return check(await supabase.from("customers").update(changes).eq("id", existing.id).select().single());
  try {
    return check(await supabase.from("customers").insert(changes).select().single());
  } catch (e) {
    // Another device added this customer a moment ago: use that record.
    if (!isDuplicate(e)) throw e;
    const again = check(await supabase.from("customers").select("*").ilike("name", pattern).limit(1))[0];
    if (!again) throw e;
    return check(await supabase.from("customers").update(changes).eq("id", again.id).select().single());
  }
}

export async function updateCustomer(id, changes) {
  const clean = { ...changes, name: (changes.name || "").trim() };
  if (!clean.name) throw new Error("A customer needs a name.");
  if (!supabase) {
    const all = local.get("customers", []);
    const i = all.findIndex((x) => x.id === id);
    all[i] = { ...all[i], ...clean };
    local.set("customers", all);
    return all[i];
  }
  return check(await supabase.from("customers").update(clean).eq("id", id).select().single());
}

// Custom cylinders --------------------------------------------------------------
export async function listCylinderTypes() {
  if (!supabase) return local.get("cylinders", []);
  return check(await supabase.from("cylinder_types").select("*").order("created_at"));
}
export async function addCylinderType(row) {
  if (!supabase) {
    const all = local.get("cylinders", []);
    const saved = { id: newId(), ...row };
    local.set("cylinders", [...all, saved]);
    return saved;
  }
  return check(await supabase.from("cylinder_types").insert(row).select().single());
}

// Fills -------------------------------------------------------------------------
// Filters: search (name or tracking #), customerId, from/to (YYYY-MM-DD, inclusive).
function localFilter(rows, { search = "", customerId, from, to }) {
  const q = search.trim().toLowerCase();
  return rows.filter((f) =>
    (!q || `${f.tracking_number} ${f.customer_name}`.toLowerCase().includes(q)) &&
    (!customerId || f.customer_id === customerId) &&
    (!from || f.fill_date >= from) &&
    (!to || f.fill_date <= to));
}

function cloudQuery({ search = "", customerId, from, to }) {
  let q = supabase.from("fills").select("*").order("fill_date", { ascending: false }).order("created_at", { ascending: false });
  if (search.trim()) {
    const s = search.trim().replace(/[%,()\\"*:]/g, "");
    q = q.or(`customer_name.ilike.%${s}%,tracking_number.ilike.%${s}%`);
  }
  if (customerId) q = q.eq("customer_id", customerId);
  if (from) q = q.gte("fill_date", from);
  if (to) q = q.lte("fill_date", to);
  return q;
}

export async function listFills(filters = {}) {
  const limit = filters.limit ?? 1000;
  if (!supabase) return localFilter(local.get("fills", []), filters).slice(0, limit);
  return check(await cloudQuery(filters).limit(limit));
}

// Every matching fill, fetched in pages, for the Excel export.
export async function listAllFills(filters = {}) {
  if (!supabase) return localFilter(local.get("fills", []), filters);
  const page = 1000;
  const all = [];
  for (let start = 0; ; start += page) {
    const rows = check(await cloudQuery(filters).range(start, start + page - 1));
    all.push(...rows);
    if (rows.length < page) return all;
  }
}

// Pass the same fill.id on every try. If the first try actually reached the
// database but the answer was lost (Wi-Fi dropped), the retry finds that saved
// fill instead of saving it a second time under a new tracking number.
export async function insertFill(fill) {
  if (!supabase) {
    if (fill.id) { const found = local.get("fills", []).find((f) => f.id === fill.id); if (found) return found; }
    const all = local.get("fills", []);
    const next = 100 + all.length;
    const saved = { id: newId(), tracking_number: `TF-${String(next).padStart(5, "0")}`, created_at: new Date().toISOString(), ...fill };
    local.set("fills", [saved, ...all]);
    return saved;
  }
  try {
    return check(await supabase.from("fills").insert(fill).select().single());
  } catch (e) {
    if (!fill.id || !isDuplicate(e)) throw e;
    const saved = check(await supabase.from("fills").select("*").eq("id", fill.id).maybeSingle());
    if (!saved) throw e;
    return saved;
  }
}
