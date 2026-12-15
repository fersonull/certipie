import { usableRows, type Row, type Tag } from "./tags.ts";

/** Which design a row gets: its value in the chosen column, ignoring case and spacing. */
export const typeKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export interface TypeValue {
  key: string;
  label: string;
  count: number;
}

/** The different values of a column, in the order they first appear. Blank cells are left out. */
export function typeValues(rows: Row[], column: string) {
  const found = new Map<string, TypeValue>();
  for (const row of rows) {
    const label = (row[column] ?? "").trim();
    const key = typeKey(label);
    if (!key) continue;
    const value = found.get(key);
    if (value) value.count++;
    else found.set(key, { key, label, count: 1 });
  }
  return [...found.values()];
}

export interface Planned {
  row: Row;
  /** Which design and tags to use. "" when everyone shares one design. */
  slot: string;
}

/** Sorts rows into the pages to make, in sheet order, and the rows left out with the reason. */
export function plan(rows: Row[], column: string, tags: Record<string, Tag[]>, headers: string[], hasDesign: (slot: string) => boolean) {
  const pages: Planned[] = [];
  const skipped: { row: Row; reason: string }[] = [];
  for (const row of rows) {
    const value = column ? (row[column] ?? "").trim() : "";
    const slot = typeKey(value);
    if (column && !slot) skipped.push({ row, reason: `${column} is empty` });
    else if (!hasDesign(slot)) skipped.push({ row, reason: column ? `No design for ${value}` : "No design" });
    else if (!usableRows(tags[slot] ?? [], [row], headers).length) skipped.push({ row, reason: "Nothing to fill in" });
    else pages.push({ row, slot });
  }
  return { pages, skipped };
}

/** A safe file name for the download: no characters that file systems refuse, always ending in .pdf. */
export function pdfName(value: string) {
  const name = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/\.pdf$/i, "").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120);
  return `${name || "certificates"}.pdf`;
}
