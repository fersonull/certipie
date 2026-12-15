import { measure, pickFont, type FontInfo } from "./fonts.ts";
import type { Run, Tag } from "./tags.ts";

/** A stretch of text in one style, placed on the page. y is its baseline, measured from the top. */
export interface Piece {
  text: string;
  x: number;
  y: number;
  width: number;
  font: FontInfo;
  underline: boolean;
}

interface Part { text: string; font: FontInfo; underline: boolean }
interface Word { space: boolean; parts: Part[] }

/** Paragraphs of words and spaces. A word may mix styles, as in "**Cloud**,". */
function paragraphs(tag: Tag, runs: Run[], fonts: Map<string, FontInfo>) {
  const result: Word[][] = [[]];
  for (const run of runs) {
    const font = pickFont(fonts, tag.font, run.bold, run.italic)!;
    for (const chunk of run.text.split(/(\r?\n|[ \t]+)/)) {
      if (!chunk) continue;
      if (/^\r?\n$/.test(chunk)) { result.push([]); continue; }
      const space = /^[ \t]+$/.test(chunk);
      const words = result[result.length - 1];
      const last = words[words.length - 1];
      const part = { text: space ? chunk.replace(/\t/g, " ") : chunk, font, underline: run.underline };
      if (last && last.space === space) last.parts.push(part);
      else words.push({ space, parts: [part] });
    }
  }
  return result;
}

/** Left edge of a tag's box. x is its left edge, right edge or centre, following the alignment. */
export const boxLeft = (tag: Pick<Tag, "x" | "align" | "maxWidth">) =>
  tag.x - (tag.align === "start" ? 0 : tag.align === "end" ? tag.maxWidth : tag.maxWidth / 2);

/** The x that keeps the box where it is when the alignment changes. */
export const anchorFor = (tag: Pick<Tag, "x" | "align" | "maxWidth">, align: Tag["align"]) =>
  boxLeft(tag) + (align === "start" ? 0 : align === "end" ? tag.maxWidth : tag.maxWidth / 2);

/**
 * Places a box's text on a page. The on-screen canvas and the PDF both draw exactly what this returns, so they agree.
 */
export function layout(tag: Tag, runs: Run[], fonts: Map<string, FontInfo>, page: { width: number; height: number }) {
  const boxWidth = tag.maxWidth * page.width;
  const left = boxLeft(tag) * page.width;
  const source = paragraphs(tag, runs, fonts);
  const widthOf = (word: Word, size: number) => word.parts.reduce((sum, p) => sum + measure(p.font, p.text, size, tag.spacing), 0);

  const breakLines = (size: number) =>
    source.flatMap((words) => {
      const lines: { words: Word[]; last: boolean }[] = [];
      let line: Word[] = [];
      let used = 0;
      for (const word of words) {
        const width = widthOf(word, size);
        if (tag.wrap && !word.space && line.some((w) => !w.space) && used + width > boxWidth) {
          lines.push({ words: line, last: false });
          line = [];
          used = 0;
        }
        line.push(word);
        used += width;
      }
      lines.push({ words: line, last: true });
      // Spaces left at the end of a line would push centred and right-aligned text off.
      for (const { words: l } of lines) while (l.length && l[l.length - 1].space) l.pop();
      return lines;
    });

  const lineWidth = (words: Word[], size: number) => Math.max(0, words.reduce((sum, w) => sum + widthOf(w, size), 0) - (words.length ? tag.spacing * size : 0));
  const heightOf = (count: number, size: number) => size * (1.2 + tag.lineHeight * (count - 1));

  let size = tag.size * page.height;
  let lines = breakLines(size);
  // Shrink until every line fits the width.
  for (let i = 0; i < 80 && size > 4; i++) {
    const widest = Math.max(...lines.map((l) => lineWidth(l.words, size)));
    if (widest <= boxWidth + 0.01) break;
    // One line scales straight to the width; a paragraph is re-wrapped in small steps.
    size *= !tag.wrap && widest > boxWidth ? boxWidth / widest : 0.97;
    lines = breakLines(size);
  }

  const baseline = tag.y * page.height;
  const pieces: Piece[] = [];
  lines.forEach(({ words, last }, index) => {
    const width = lineWidth(words, size);
    const gaps = words.filter((w) => w.space).length;
    const justify = tag.align === "justify" && !last && gaps > 0;
    const extra = justify ? (boxWidth - width) / gaps : 0;
    let x = left + (tag.align === "middle" ? (boxWidth - width) / 2 : tag.align === "end" ? boxWidth - width : 0);
    const y = baseline + index * tag.lineHeight * size;
    let open: Piece | undefined;
    for (const word of words) {
      for (const part of word.parts) {
        const advance = measure(part.font, part.text, size, tag.spacing);
        if (justify && word.space) {
          // Underlined text keeps its line across the widened gap.
          if (part.underline) pieces.push({ text: "", x, y, width: advance + extra, font: part.font, underline: true });
          open = undefined;
        } else if (open && open.font === part.font && open.underline === part.underline) {
          open.text += part.text;
          open.width += advance;
        } else {
          open = { text: part.text, x, y, width: advance, font: part.font, underline: part.underline };
          pieces.push(open);
        }
        x += advance;
      }
      if (word.space) x += extra;
    }
  });

  // The inked extent of the text, for the selection outline.
  const inkLeft = pieces.length ? Math.min(...pieces.map((p) => p.x)) : left;
  const inkRight = pieces.length ? Math.max(...pieces.map((p) => p.x + p.width)) : left + boxWidth;

  return { pieces, size, spacing: tag.spacing * size, left: inkLeft, width: inkRight - inkLeft, baseline, top: baseline - size, height: heightOf(lines.length, size), lines: lines.length };
}
