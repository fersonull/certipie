import type { Tab } from "./data.ts";
import type { Design } from "./design.ts";
import { FAMILIES, fontId, parseFont, type Family, type FontInfo, type Style } from "./fonts.ts";
import { load } from "./store.ts";
import { upgrade, type Row, type Tag } from "./tags.ts";

export const STORE = "certi.tags.v2";
/** Where earlier versions saved their single list of tags. */
export const OLD_STORE = "certi.tags.v1";
export const UI_STORE = "certi.ui.v1";

export type Slots = Record<string, Tag[]>;
export type Data = { name: string; headers: string[]; rows: Row[]; tab?: string; tabs?: Tab[]; empty?: number };
export type SavedFont = { id: string; label: string; file: string; bytes: Uint8Array };

export interface Work {
  designs: Record<string, Design>;
  data?: Data;
  ownFonts: SavedFont[];
  slots: Slots;
  column: string;
  fileName: string;
  picked: string;
}

/** Reads back what the editor saved on this device. The pictures of the designs are made fresh. */
export async function loadWork(): Promise<Work> {
  const [designs, data, ownFonts] = await Promise.all([load<Record<string, Design>>("designs"), load<Data>("data"), load<SavedFont[]>("fonts")]);
  for (const item of new Set(Object.values(designs ?? {}))) item.preview = URL.createObjectURL(item.picture);

  const known = new Set([...FAMILIES.map((f) => f.id), ...(ownFonts ?? []).map((f) => f.id)]);
  const stored = JSON.parse(localStorage.getItem(STORE) ?? "null") as { column: string; slots: Slots } | null;
  const raw = stored?.slots ?? { "": JSON.parse(localStorage.getItem(OLD_STORE) ?? "[]") as Tag[] };
  const slots = Object.fromEntries(Object.entries(raw).map(([key, saved]) => [key, saved.map(upgrade).map((t) => (known.has(t.font) ? t : { ...t, font: "lato" }))]));
  const ui = JSON.parse(localStorage.getItem(UI_STORE) ?? "{}");
  return { designs: designs ?? {}, data, ownFonts: ownFonts ?? [], slots, column: stored?.column ?? "", fileName: ui.fileName ?? "", picked: ui.picked ?? "" };
}

/** The fonts these tags need: the built-in ones from the server, and any the person added. */
export async function loadFonts(slots: Slots, ownFonts: SavedFont[]) {
  const fonts = new Map<string, FontInfo>();
  const families: Family[] = [...FAMILIES];
  for (const { id, label, file, bytes } of ownFonts) {
    const font = parseFont(id, bytes);
    fonts.set(fontId(id, "regular"), { ...font, id: fontId(id, "regular") });
    families.push({ id, label, files: { regular: file } });
  }
  const used = new Set(Object.values(slots).flat().map((t) => t.font));
  await Promise.all(FAMILIES.filter((f) => used.has(f.id)).flatMap((family) => Object.entries(family.files).map(async ([style, file]) => {
    const res = await fetch(`/fonts/${file}`);
    if (!res.ok) throw new Error(`${family.label} did not load. Check your connection and try again.`);
    const id = fontId(family.id, style as Style);
    fonts.set(id, parseFont(id, new Uint8Array(await res.arrayBuffer())));
  })));
  return { fonts, families };
}

/** Keeps the PDF name the person typed, for the editor to find again. */
export function saveFileName(fileName: string) {
  try {
    const ui = JSON.parse(localStorage.getItem(UI_STORE) ?? "{}");
    localStorage.setItem(UI_STORE, JSON.stringify({ ...ui, fileName }));
  } catch { /* Storage can be unavailable in private windows. */ }
}
