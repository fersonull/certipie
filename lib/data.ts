import * as XLSX from "xlsx";
import type { Row } from "./tags.ts";

/** First sheet, first row as headers. Values are read as they are displayed, so dates keep their format. */
export async function readSheet(file: File): Promise<{ headers: string[]; rows: Row[] }> {
  const book = /\.csv$/i.test(file.name)
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer());
  const [head = [], ...body] = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: false, defval: "" });

  const columns: { name: string; index: number }[] = [];
  head.forEach((cell, index) => {
    let name = String(cell).trim();
    if (!name) return;
    while (columns.some((c) => c.name === name)) name += " (2)";
    columns.push({ name, index });
  });

  const rows = body
    .map((cells) => Object.fromEntries(columns.map((c) => [c.name, String(cells[c.index] ?? "").trim()])))
    .filter((row) => Object.values(row).some(Boolean));

  if (!columns.length || !rows.length) throw new Error("No data found. Put column headers in the first row and one person per row.");
  return { headers: columns.map((c) => c.name), rows };
}
