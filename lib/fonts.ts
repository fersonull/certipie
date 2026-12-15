import fontkit from "@pdf-lib/fontkit";

export interface FontInfo {
  id: string;
  /** The file as loaded, for the browser. */
  source: Uint8Array;
  /** The same file with padding, for reading and embedding. */
  bytes: Uint8Array;
  /** Parsed font, used to measure text and check which characters it can draw. */
  face: ReturnType<typeof fontkit.create>;
}

export type Style = "regular" | "bold" | "italic" | "boldItalic";

export interface Family {
  id: string;
  label: string;
  /** File names under public/fonts. */
  files: Partial<Record<Style, string>>;
}

const SUFFIX: Record<Style, string> = { regular: "Regular", bold: "Bold", italic: "Italic", boldItalic: "BoldItalic" };
const ALL: Style[] = ["regular", "bold", "italic", "boldItalic"];
const family = (id: string, label: string, file: string, styles: Style[] = ALL): Family =>
  ({ id, label, files: Object.fromEntries(styles.map((s) => [s, `${file}-${SUFFIX[s]}.ttf`])) });

export const FAMILIES: Family[] = [
  family("archivonarrow", "Archivo Narrow", "ArchivoNarrow"),
  family("roboto", "Roboto", "Roboto"),
  family("robotocondensed", "Roboto Condensed", "RobotoCondensed"),
  family("opensans", "Open Sans", "OpenSans"),
  family("lato", "Lato", "Lato"),
  family("montserrat", "Montserrat", "Montserrat"),
  family("poppins", "Poppins", "Poppins"),
  family("oswald", "Oswald", "Oswald", ["regular", "bold"]),
  family("bebasneue", "Bebas Neue", "BebasNeue", ["regular"]),
  family("ptserif", "PT Serif", "PT_Serif-Web"),
  family("lora", "Lora", "Lora"),
  family("playfair", "Playfair Display", "PlayfairDisplay"),
  family("ebgaramond", "EB Garamond", "EBGaramond"),
  family("baskerville", "Libre Baskerville", "LibreBaskerville", ["regular", "bold", "italic"]),
  family("cinzel", "Cinzel", "Cinzel", ["regular", "bold"]),
  family("greatvibes", "Great Vibes (script)", "GreatVibes", ["regular"]),
  family("alexbrush", "Alex Brush (script)", "AlexBrush", ["regular"]),
  family("pinyon", "Pinyon Script", "PinyonScript", ["regular"]),
  family("allura", "Allura (script)", "Allura", ["regular"]),
  family("parisienne", "Parisienne (script)", "Parisienne", ["regular"]),
  family("dancing", "Dancing Script", "DancingScript", ["regular", "bold"]),
];

export const fontId = (familyId: string, style: Style) => `${familyId}-${style}`;

/** The closest loaded style to the one asked for, or undefined while the family is still loading. */
export function pickFont(fonts: Map<string, FontInfo>, familyId: string, bold: boolean, italic: boolean) {
  const wanted: Style[] = bold && italic ? ["boldItalic", "bold", "italic"] : bold ? ["bold"] : italic ? ["italic"] : [];
  for (const style of [...wanted, "regular" as const]) {
    const font = fonts.get(fontId(familyId, style));
    if (font) return font;
  }
}

export function parseFont(id: string, bytes: Uint8Array): FontInfo {
  // fontkit reads past the end of fonts whose last glyph is empty (Archivo Narrow, Bebas Neue), so leave it room.
  const padded = new Uint8Array(bytes.length + 16);
  padded.set(bytes);
  return { id, source: bytes, bytes: padded, face: fontkit.create(padded) };
}

/** Width in the same unit as `size`, with letter spacing after every glyph as a PDF applies it. No kerning, as in pdf-lib. */
export function measure(font: FontInfo, text: string, size: number, spacing: number) {
  const { glyphs } = font.face.layout(text);
  const advance = glyphs.reduce((sum, g) => sum + g.advanceWidth, 0);
  return (advance / font.face.unitsPerEm + spacing * glyphs.length) * size;
}

export function missingCharacters(font: FontInfo, text: string) {
  return [...text].filter((c) => c !== "\n" && !font.face.hasGlyphForCodePoint(c.codePointAt(0)!));
}
