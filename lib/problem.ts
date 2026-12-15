import { missingCharacters, pickFont, type Family, type FontInfo } from "./fonts.ts";
import { plainText, toRuns, unmatched, type Row, type Tag } from "./tags.ts";
import type { TypeValue } from "./templates.ts";

/** Everything that would make these certificates come out wrong. An empty string means they are fine. */
export function findProblem(
  pages: { row: Row; slot: string }[],
  context: { tags: Record<string, Tag[]>; headers: string[]; fonts: Map<string, FontInfo>; families: Family[]; column: string; values: TypeValue[] },
) {
  const { tags, headers, fonts, families, column, values } = context;
  for (const { row, slot: key } of pages) {
    const own = tags[key] ?? [];
    const of = column ? ` to the ${values.find((v) => v.key === key)?.label} design` : " to the design";
    if (!own.length) return `Add at least one tag${of}.`;
    const loose = unmatched(own, headers);
    if (loose.length) return `No column matches ${loose.map((p) => `{{ ${p} }}`).join(", ")}. Select the tag and pick a column.`;
    for (const t of own) {
      const runs = toRuns(t, row, headers);
      for (const run of runs) {
        const font = pickFont(fonts, t.font, run.bold, run.italic);
        if (!font) return "The fonts are still loading. Try again in a moment.";
        const missing = missingCharacters(font, run.text);
        const label = families.find((f) => f.id === t.font)?.label ?? "This font";
        if (missing.length) return `${label} cannot draw "${missing[0]}" in "${plainText(runs)}". Choose another font or add your own.`;
      }
    }
  }
  return "";
}
