import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, setCharacterSpacing, type PDFFont } from "pdf-lib";
import type { FontInfo } from "./fonts.ts";
import { layout } from "./layout.ts";
import { toRuns, type Row, type Tag } from "./tags.ts";

export interface DesignSource {
  kind: "png" | "jpg" | "pdf";
  bytes: Uint8Array;
  /** Page size in PDF points. */
  width: number;
  height: number;
}

function colour(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

type Glyphs = Map<number, { id: number }>;

/**
 * pdf-lib only writes widths for glyphs that have their own character, so joined forms such as "th" in script fonts
 * came out with a gap after them. This adds the glyphs that were actually drawn to its width table.
 */
function recordWidths(font: PDFFont) {
  const extra: Glyphs = new Map();
  const { embedder } = font as unknown as { embedder: { glyphCache: { access: () => { id: number }[] } } };
  const original = embedder.glyphCache;
  embedder.glyphCache = {
    access: () => {
      const all: Glyphs = new Map(extra);
      for (const glyph of original.access()) all.set(glyph.id, glyph);
      return [...all.values()].sort((a, b) => a.id - b.id);
    },
  };
  return extra;
}

export interface PageJob {
  design: DesignSource;
  tags: Tag[];
  row: Row;
}

export async function buildPdf(
  pages: PageJob[],
  headers: string[],
  fonts: Map<string, FontInfo>,
  onProgress?: (done: number) => void,
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  // Each design is embedded once and drawn on every page that uses it, so the file stays small.
  type Draw = (page: ReturnType<typeof doc.addPage>) => void;
  const backgrounds = new Map<DesignSource, Draw>();
  const embedDesign = async (design: DesignSource): Promise<Draw> => {
    const { width, height } = design;
    if (design.kind === "pdf") {
      const first = (await PDFDocument.load(design.bytes)).getPage(0);
      const box = first.getCropBox();
      const embedded = await doc.embedPage(first, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
      return (page) => page.drawPage(embedded, { x: 0, y: 0, width, height });
    }
    const image = design.kind === "png" ? await doc.embedPng(design.bytes) : await doc.embedJpg(design.bytes);
    return (page) => page.drawImage(image, { x: 0, y: 0, width, height });
  };

  // Each font style is embedded the first time it is drawn.
  const embedded = new Map<string, { font: PDFFont; drawn: Glyphs }>();
  const embed = async (source: FontInfo) => {
    let entry = embedded.get(source.id);
    if (!entry) {
      const font = await doc.embedFont(source.bytes);
      entry = { font, drawn: recordWidths(font) };
      embedded.set(source.id, entry);
    }
    return entry;
  };

  for (const [i, { design, tags, row }] of pages.entries()) {
    let background = backgrounds.get(design);
    if (!background) backgrounds.set(design, (background = await embedDesign(design)));
    const { width, height } = design;
    const page = doc.addPage([width, height]);
    background(page);
    for (const tag of tags) {
      const box = layout(tag, toRuns(tag, row, headers), fonts, design);
      const color = colour(tag.color);
      for (const piece of box.pieces) {
        if (piece.text) {
          const { font, drawn } = await embed(piece.font);
          for (const glyph of piece.font.face.layout(piece.text).glyphs) drawn.set(glyph.id, glyph);
          page.pushOperators(setCharacterSpacing(box.spacing));
          page.drawText(piece.text, { x: piece.x, y: height - piece.y, size: box.size, font, color });
          page.pushOperators(setCharacterSpacing(0));
        }
        if (piece.underline) {
          const y = height - piece.y - box.size * 0.12;
          page.drawLine({ start: { x: piece.x, y }, end: { x: piece.x + piece.width, y }, thickness: box.size * 0.06, color });
        }
      }
    }
    onProgress?.(i + 1);
    // Yield now and then so the progress bar can paint.
    if (i % 10 === 9) await new Promise((r) => setTimeout(r));
  }
  return doc.save();
}
