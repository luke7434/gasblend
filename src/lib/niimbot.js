// Direct Bluetooth printing to Niimbot printers (built for the B1 Pro) using
// niimbluelib (MIT, https://github.com/MultiMote/niimbluelib).
// Web Bluetooth only works in Chrome or Edge on Windows, Android, macOS and
// ChromeOS, and only on https:// or http://localhost.

import { NiimbotBluetoothClient, ImageEncoder, LabelType, PageColorType } from "@mmote/niimbluelib";

let client = null;

export const bluetoothAvailable = () => typeof navigator !== "undefined" && !!navigator.bluetooth;

export function printerInfo() {
  if (!client || !client.isConnected()) return null;
  const meta = client.getModelMetadata();
  return { model: meta?.model ?? "Unknown model", dpi: meta?.dpi ?? 300, printheadPx: client.getPrinterInfo()?.printheadWidth ?? null, printTask: client.getPrintTaskType() };
}

export async function connectPrinter() {
  if (!bluetoothAvailable()) throw new Error("This browser cannot use Bluetooth. Use Chrome or Edge on Windows or Android.");
  if (client?.isConnected()) return printerInfo();
  client = new NiimbotBluetoothClient();
  try {
    await client.connect();
  } catch (e) {
    client = null;
    throw e;
  }
  return printerInfo();
}

export async function disconnectPrinter() {
  if (client?.isConnected()) await client.disconnect();
  client = null;
}

/**
 * Print a canvas drawn by drawLabel.
 * @param {HTMLCanvasElement} canvas
 * @param {{copies?:number, density?:number, red?:boolean}} opts
 */
export async function printCanvas(canvas, { copies = 1, density = 3, red = false } = {}) {
  if (!client?.isConnected()) await connectPrinter();
  const meta = client.getModelMetadata();
  const taskName = client.getPrintTaskType() ?? "B1";
  const pageColor = red ? PageColorType.DoubleColor : PageColorType.SingleColor;
  const encoded = ImageEncoder.encodeCanvas(canvas, pageColor, meta?.printDirection ?? "top");
  const task = client.protocol.newPrintTask(taskName, {
    totalPages: copies,
    density,
    labelType: LabelType.WithGaps,
    pageColor,
    statusPollIntervalMs: 100,
    statusTimeoutMs: 8000,
  });
  try {
    await task.printInit();
    await task.printPage(encoded, copies);
    await task.waitForFinished();
  } finally {
    // Never let a cleanup error hide the real print error.
    try { await task.printEnd(); } catch { /* ignore */ }
  }
}
