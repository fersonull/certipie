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
