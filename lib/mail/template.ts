import { matchColumn, placeholders, type Row } from "../tags.ts";

/** Fills {{ Column }} fields from a row. A field with no matching column is left as typed. */
export function fill(text: string, row: Row, headers: string[]) {
  return text.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (whole, name: string) => {
    const column = matchColumn(name, headers);
    return column ? (row[column] ?? "").trim() : whole;
  });
}

/** Fields in these texts that no column answers to. */
export function unknownFields(texts: string[], headers: string[]) {
  return [...new Set(texts.flatMap((t) => placeholders(t)).filter((name) => !matchColumn(name, headers)))];
}

/** Deliberately plain: one address, no spaces, quotes, brackets or separators, so nothing can add a second recipient or a header. */
export const isEmail = (value: string) => /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]{2,}$/.test(value.trim());

export const findEmailColumn = (headers: string[]) => headers.find((h) => /e-?mail/i.test(h)) ?? "";

/** One line only, so a value from the sheet can never start a new header. */
export const oneLine = (value: string) => value.replace(/[\r\n\u2028\u2029]+/g, " ").trim();

/** "Ethical Hacking - Ana Reyes.pdf": the shared PDF name, then the person. */
export function attachmentName(base: string, person: string) {
  const clean = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/\.pdf$/i, "").replace(/^[.\s]+|[.\s]+$/g, "");
  const stem = [clean(base), clean(person)].filter(Boolean).join(" - ").slice(0, 120);
  return `${stem || "certificate"}.pdf`;
}

/** A first draft that already points at this sheet's name column. */
export function defaultMessage(headers: string[]) {
  const name = `{{ ${headers.find((h) => /name/i.test(h)) ?? headers[0] ?? "Name"} }}`;
  return { subject: `Your certificate, ${name}`, body: `<p>Hello ${name},</p><p>Congratulations. Your certificate is attached to this email as a PDF.</p><p>Thank you.</p>` };
}
