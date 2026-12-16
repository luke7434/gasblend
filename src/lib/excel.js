// Excel (.xlsx) export of fill records, built in the browser.
import writeExcelFile from "write-excel-file/browser";
import { UNITS } from "./units.js";

const MODE_NAMES = {
  partial: "Partial pressure",
  continuous: "Continuous blend",
  price_pressure: "Priced by pressure",
  price_volume: "Priced by volume",
};
const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const bold = (value) => ({ value, fontWeight: "bold" });

export async function downloadFillsXlsx(rows, fileName = "fill-history.xlsx") {
  const pressure = (r, bar) => (bar == null ? null : Math.round(UNITS[r.units || "imperial"].toPressure(Number(bar))));
  const columns = [
    { header: bold("Tracking #"), width: 12, value: (r) => r.tracking_number },
    { header: bold("Fill date"), width: 12, cell: (r) => ({ value: r.fill_date ? new Date(`${r.fill_date}T12:00:00`) : null, type: Date, format: "yyyy-mm-dd" }) },
    { header: bold("Customer"), width: 24, value: (r) => r.customer_name },
    { header: bold("Phone"), width: 15, value: (r) => r.phone || "" },
    { header: bold("Method"), width: 18, value: (r) => MODE_NAMES[r.mode] || r.mode },
    { header: bold("Cylinder"), width: 32, value: (r) => r.cylinder_label || "" },
    { header: bold("Doubles"), width: 8, value: (r) => (r.doubles ? "Yes" : "No") },
    { header: bold("Description"), width: 28, value: (r) => r.description || "" },
    { header: bold("Target O2 %"), width: 11, value: (r) => n(r.target_o2) },
    { header: bold("Target He %"), width: 11, value: (r) => n(r.target_he) },
    { header: bold("Fill pressure"), width: 12, value: (r) => pressure(r, r.target_bar) },
    { header: bold("Units"), width: 9, value: (r) => (UNITS[r.units || "imperial"].pressure) },
    { header: bold("Analyzed O2 %"), width: 13, value: (r) => n(r.analyzed_o2) },
    { header: bold("Analyzed He %"), width: 13, value: (r) => n(r.analyzed_he) },
    { header: bold("Analyzed by"), width: 16, value: (r) => r.analyzed_by || "" },
    { header: bold("Helium cu ft"), width: 12, cell: (r) => ({ value: n(r.helium_cf), format: "0.0" }) },
    { header: bold("Oxygen cu ft"), width: 12, cell: (r) => ({ value: n(r.oxygen_cf), format: "0.0" }) },
    { header: bold("Air cu ft"), width: 10, cell: (r) => ({ value: n(r.air_cf), format: "0.0" }) },
    { header: bold("Total $"), width: 10, cell: (r) => ({ value: n(r.total), format: "0.00" }) },
    { header: bold("Saved at"), width: 20, cell: (r) => ({ value: r.created_at ? new Date(r.created_at) : null, type: Date, format: "yyyy-mm-dd hh:mm" }) },
  ];
  await writeExcelFile(rows, { columns, sheet: "Fills" }).toFile(fileName);
}
