export type TextCase = "none" | "upper" | "title";
export type Align = "start" | "middle" | "end" | "justify";

export interface Tag {
  id: string;
  /** Text with {{ fields }} and **bold**, *italic*, __underline__ marks. */
  text: string;
  /** Anchor point and baseline, as fractions of the page. */
  x: number;
  y: number;
  /** Font size as a fraction of page height. */
  size: number;
  /** Widest the text may be before it shrinks, as a fraction of page width. */
  maxWidth: number;
  /** Font family id. */
  font: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** false keeps one line and shrinks it; true wraps within maxWidth. */
  wrap: boolean;
  lineHeight: number;
  color: string;
  align: Align;
  /** Extra space between characters, in em. */
  spacing: number;
  textCase: TextCase;
  /** Columns picked by hand for placeholders that did not match. */
  columns: Record<string, string>;
}

export type Row = Record<string, string>;

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export const TAG_DEFAULTS: Omit<Tag, "id" | "text"> = {
  x: 0.5, y: 0.5, size: 0.07, maxWidth: 0.7, font: "greatvibes", bold: false, italic: false, underline: false,
  wrap: false, lineHeight: 1.35, color: "#1a1a1a", align: "middle", spacing: 0, textCase: "none", columns: {},
};

/** Brings tags saved by earlier versions up to date. */
export function upgrade(saved: Partial<Tag> & { id: string; text: string }): Tag {
  const font = saved.font ?? TAG_DEFAULTS.font;
  return { ...TAG_DEFAULTS, ...saved, bold: saved.bold ?? font.endsWith("-bold"), font: font.replace(/-bold$/, "") };
}

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;
const normalise = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");

export const placeholders = (text: string) => [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];

export function matchColumn(name: string, headers: string[], chosen: Record<string, string> = {}) {
  if (chosen[name] && headers.includes(chosen[name])) return chosen[name];
  return headers.find((h) => normalise(h) === normalise(name));
}

function applyCase(value: string, textCase: TextCase) {
  if (textCase === "upper") return value.toLocaleUpperCase();
  // Only the first letter of each word is raised, so "McDonald" and "III" stay as typed unless the whole value is one case.
  if (textCase === "title") {
    const flat = value === value.toLocaleUpperCase() || value === value.toLocaleLowerCase();
    return (flat ? value.toLocaleLowerCase() : value).replace(/(^|[\s\-.(])(\p{L})/gu, (_, gap, letter) => gap + letter.toLocaleUpperCase());
  }
  return value;
}

const MARKS = { "**": "bold", "*": "italic", "__": "underline" } as const;
type Mark = keyof typeof MARKS;

/**
 * Splits a tag's text into styled runs and fills its fields. Marks are read from the tag text only,
 * so symbols inside a value print as they are. A mark without a partner is printed too.
 * Unmatched fields stay visible. Case applies to the values only.
 */
export function toRuns(tag: Tag, row: Row | undefined, headers: string[]): Run[] {
  const tokens = tag.text.split(/(\{\{[^{}]*\}\}|\*\*|__|\*)/).filter(Boolean);
  const unpaired = new Set<number>();
  for (const mark of Object.keys(MARKS)) {
    const at = tokens.flatMap((t, i) => (t === mark ? [i] : []));
    if (at.length % 2) unpaired.add(at[at.length - 1]);
  }

  const on = { bold: false, italic: false, underline: false };
  const runs: Run[] = [];
  tokens.forEach((token, i) => {
    if (token in MARKS && !unpaired.has(i)) {
      const style = MARKS[token as Mark];
      on[style] = !on[style];
      return;
    }
    let text = token;
    const field = token.match(/^\{\{\s*(.*?)\s*\}\}$/);
    if (field) {
      const column = matchColumn(field[1], headers, tag.columns);
      if (column && row) text = applyCase(row[column] ?? "", tag.textCase);
    }
    if (text) runs.push({ text, bold: tag.bold || on.bold, italic: tag.italic || on.italic, underline: tag.underline || on.underline });
  });
  return runs;
}

export const plainText = (runs: Run[]) => runs.map((r) => r.text).join("");

export function unmatched(tags: Tag[], headers: string[]) {
  return [...new Set(tags.flatMap((t) => placeholders(t.text).filter((p) => !matchColumn(p, headers, t.columns))))];
}

/** Rows that give at least one placeholder a value. */
export function usableRows(tags: Tag[], rows: Row[], headers: string[]) {
  const used = tags.flatMap((t) => placeholders(t.text).map((p) => matchColumn(p, headers, t.columns))).filter(Boolean) as string[];
  return used.length ? rows.filter((r) => used.some((c) => r[c]?.trim())) : rows;
}

/** Adds or removes a pair of marks around the selected part of a box's text. */
export function toggleMark(text: string, start: number, end: number, mark: Mark) {
  // Spaces at the edges stay outside the marks.
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  let before = text.slice(0, start);
  let inside = text.slice(start, end);
  let after = text.slice(end);
  const stars = (s: string, fromEnd: boolean) => (fromEnd ? s.match(/\**$/) : s.match(/^\**/))![0].length;
  // One * is italic, two are bold, three are both.
  const marked = (open: string, close: string) =>
    mark === "__" ? open.endsWith(mark) && close.startsWith(mark)
    : mark === "**" ? Math.min(stars(open, true), stars(close, false)) >= 2
    : Math.min(stars(open, true), stars(close, false)) % 2 === 1;

  if (marked(before, after)) {
    before = before.slice(0, -mark.length);
    after = after.slice(mark.length);
  } else if (inside.length >= mark.length * 2 && marked(inside, inside)) {
    inside = inside.slice(mark.length, -mark.length);
  } else {
    before += mark;
    after = mark + after;
  }
  return { text: before + inside + after, start: before.length, end: before.length + inside.length };
}
