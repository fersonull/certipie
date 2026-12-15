import * as XLSX from "xlsx";
import type { Row } from "./tags.ts";

export interface Tab { name: string; headers: string[]; rows: Row[] }

/** First row as headers. Returns nothing when a tab has no headers or no people. */
export function parseTab(name: string, sheet: XLSX.WorkSheet): Tab | undefined {
  const [head = [], ...body] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "" });

  const columns: { name: string; index: number }[] = [];
  head.forEach((cell, index) => {
    let label = String(cell).trim();
    if (!label) return;
    while (columns.some((c) => c.name === label)) label += " (2)";
    columns.push({ name: label, index });
  });

  const rows = body
    .map((cells) => Object.fromEntries(columns.map((c) => [c.name, String(cells[c.index] ?? "").trim()])))
    .filter((row) => Object.values(row).some(Boolean));

  return columns.length && rows.length ? { name, headers: columns.map((c) => c.name), rows } : undefined;
}

/**
 * The tab to open first: the first one with a column that looks like a name, else the first with any people.
 * A form or settings tab rarely has both.
 */
export const firstTab = (tabs: Tab[]) => tabs.find((t) => t.headers.some((h) => /name/i.test(h))) ?? tabs[0];

/** Every tab that holds a header row and at least one person. Values are read as displayed, so dates keep their format. */
export async function readBook(file: File): Promise<{ tabs: Tab[]; empty: number }> {
  const book = /\.csv$/i.test(file.name)
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer());
  const tabs = book.SheetNames.flatMap((name) => parseTab(name, book.Sheets[name]) ?? []);
  if (!tabs.length) throw new Error("No data found. Put column headers in the first row and one person per row.");
  return { tabs, empty: book.SheetNames.length - tabs.length };
}
