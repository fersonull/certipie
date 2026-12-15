import type { Result } from "./types.ts";

export interface ResultRow {
  name: string;
  to: string;
  valid: boolean;
  result?: Result;
}

/** A cell that can never start a formula in a spreadsheet. */
const cell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

/** Who got what: one line per person, with why anything did not go, and whether the copy reached Drive. */
export function resultsCsv(rows: ResultRow[], drive: boolean) {
  const head = ["Name", "Email", "Status", "Reason", ...(drive ? ["Saved to Drive"] : [])];
  const lines = rows.map(({ name, to, valid, result }) => {
    const status = result?.status ?? (valid ? "not sent" : "no valid email");
    const saved = result?.status === "sent" ? (result.saved === "yes" ? "yes" : result.saved === "no" ? `no: ${result.saveError ?? "not saved"}` : "no") : "";
    return [name, to, status, result?.error ?? "", ...(drive ? [saved] : [])].map(cell).join(",");
  });
  return [head.join(","), ...lines].join("\r\n");
}
