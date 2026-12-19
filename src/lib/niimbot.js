// Direct Bluetooth printing to Niimbot printers (built for the B1 Pro) using
// niimbluelib (MIT, https://github.com/MultiMote/niimbluelib).
// Web Bluetooth only works in Chrome or Edge on Windows, Android, macOS and
// ChromeOS, and on iPhone/iPad in the Bluefy browser (Safari and Chrome on iOS
// have no Bluetooth). Only on https:// or http://localhost.

import { NiimbotBluetoothClient, ImageEncoder, LabelType, PageColorType, modelsLibrary } from "@mmote/niimbluelib";

let client = null;

// Niimbot's data service. The printers don't always advertise it, so it is only
// asked for as an optional service on iOS (see pickPrinter).
const NIIMBOT_SERVICE = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";

export const bluetoothAvailable = () => typeof navigator !== "undefined" && !!navigator.bluetooth?.requestDevice;

// iPhone, or iPad (which says "Macintosh" but has a touch screen).
export const isIOS = () => typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export const noBluetoothMessage = () => isIOS()
  ? "Safari and Chrome on iPhone/iPad can't use Bluetooth. Open fill.ascentscuba.com in the free Bluefy browser app to print stickers."
  : "This browser cannot use Bluetooth. Use Chrome or Edge on Windows or Android.";

// Bluefy (iOS) shows no printers when the picker mixes name and service filters,
// so on iOS open the picker ourselves with name filters only and ask for the
// Niimbot service as optional. Chrome/Edge keep niimbluelib's own picker.
async function pickPrinter() {
  if (!isIOS()) return undefined;
  const prefixes = [...new Set(modelsLibrary.map((m) => m.model[0]))];
  return navigator.bluetooth.requestDevice({
    filters: prefixes.map((namePrefix) => ({ namePrefix })),
    optionalServices: [NIIMBOT_SERVICE],
  });
}

export function printerInfo() {
  if (!client || !client.isConnected()) return null;
  const meta = client.getModelMetadata();
  return { model: meta?.model ?? "Unknown model", dpi: meta?.dpi ?? 300, printheadPx: client.getPrinterInfo()?.printheadWidth ?? null, printTask: client.getPrintTaskType() };
}

export async function connectPrinter() {
  if (!bluetoothAvailable()) throw new Error(noBluetoothMessage());
  if (client?.isConnected()) return printerInfo();
  const authorizedDevice = await pickPrinter();
  client = new NiimbotBluetoothClient();
  try {
    await client.connect(authorizedDevice ? { authorizedDevice } : undefined);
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
