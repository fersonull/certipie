const encoder = new TextEncoder();

/** The raw body of a Drive upload: the file's details as JSON, then the file itself, as multipart/related. */
export function multipartBody(metadata: object, bytes: Uint8Array, mime: string, boundary: string) {
  const head = encoder.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = encoder.encode(`\r\n--${boundary}--`);
  const out = new Uint8Array(head.length + bytes.length + tail.length);
  out.set(head, 0);
  out.set(bytes, head.length);
  out.set(tail, head.length + bytes.length);
  return out;
}

export const newBoundary = () => `certipie-${crypto.randomUUID()}`;

/** "Ethical Hacking – 2026-12-15": the shared PDF name and the day, so each send gets its own folder. */
export function folderName(base: string, date: Date) {
  const stem = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/\.pdf$/i, "").trim() || "Certificates";
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return `${stem} – ${day}`;
}

/** "Results 2026-12-15 14-30.csv": the time keeps one send's results from replacing another's. */
export function resultsFileName(date: Date) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `Results ${folderName("", date).slice(-10)} ${two(date.getHours())}-${two(date.getMinutes())}.csv`;
}

export const SHEET_TYPE = "application/vnd.google-apps.spreadsheet";
export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The file or folder id in a link copied from Drive, Docs or Sheets. Anything else is not one of ours. */
export function parseDriveLink(text: string): { id: string; folder: boolean } | null {
  let url: URL;
  try { url = new URL(text.trim()); } catch { return null; }
  if (!/^(drive|docs)\.google\.com$/.test(url.hostname)) return null;
  const folder = /\/folders\/([\w-]{10,})/.exec(url.pathname);
  if (folder) return { id: folder[1], folder: true };
  const inPath = /\/d\/([\w-]{10,})/.exec(url.pathname)?.[1];
  const asked = url.searchParams.get("id");
  const id = inPath ?? (asked && /^[\w-]{10,}$/.test(asked) ? asked : "");
  return id ? { id, folder: false } : null;
}

const EXTENSIONS: Record<string, string> = {
  "image/png": ".png", "image/jpeg": ".jpg", "application/pdf": ".pdf", "text/csv": ".csv",
  [XLSX_TYPE]: ".xlsx", "application/vnd.ms-excel": ".xls", [SHEET_TYPE]: ".xlsx",
};

/** What a downloaded file is for: a certificate design, a spreadsheet of people, or neither. The name wins over the type. */
export function kindOfFile(name: string, mime: string): "design" | "data" | null {
  if (/\.(png|jpe?g|pdf)$/i.test(name)) return "design";
  if (/\.(xlsx?|csv)$/i.test(name)) return "data";
  const ext = EXTENSIONS[mime];
  if (!ext) return null;
  return ext === ".png" || ext === ".jpg" || ext === ".pdf" ? "design" : "data";
}

/** Drive names often leave the extension off, and a Google Sheet has none, but the app tells files apart by it. */
export function withExtension(name: string, mime: string) {
  if (/\.(png|jpe?g|pdf|xlsx?|csv)$/i.test(name)) return name;
  return `${name}${EXTENSIONS[mime] ?? ""}`;
}
