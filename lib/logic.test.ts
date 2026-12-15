import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import { FAMILIES, fontId, measure, missingCharacters, parseFont, pickFont, type FontInfo, type Style } from "./fonts.ts";
import { change, redo, seal, start, undo } from "./history.ts";
import { anchorFor, boxLeft, layout } from "./layout.ts";
import { buildPdf, type DesignSource } from "./pdf.ts";
import { pdfName, plan, typeValues } from "./templates.ts";
import { matchColumn, plainText, TAG_DEFAULTS, toggleMark, toRuns, unmatched, upgrade, usableRows, type Tag } from "./tags.ts";

const file = (name: string) => new Uint8Array(readFileSync(new URL("../public/fonts/" + name, import.meta.url)));
const fonts = new Map<string, FontInfo>();
for (const family of FAMILIES.filter((f) => f.id === "lato" || f.id === "greatvibes")) {
  for (const [style, name] of Object.entries(family.files)) {
    const id = fontId(family.id, style as Style);
    fonts.set(id, parseFont(id, file(name)));
  }
}
const tag: Tag = { ...TAG_DEFAULTS, id: "1", text: "{{ name }}", size: 0.08, maxWidth: 0.6, font: "lato" };
const headers = ["Full Name", "Name", "Date"];
const page = { width: 842, height: 595 };
const build = (design: DesignSource, tags: Tag[], rows: Record<string, string>[], columns: string[], loaded: Map<string, FontInfo>) =>
  buildPdf(rows.map((row) => ({ design, tags, row })), columns, loaded);
const blank = async () => {
  const doc = await PDFDocument.create();
  doc.addPage([842, 595]).drawText(".");
  return { kind: "pdf" as const, bytes: await doc.save(), ...page };
};

test("every listed font file exists", () => {
  for (const family of FAMILIES) for (const name of Object.values(family.files)) assert.ok(file(name).length > 1000, name);
});

test("matches columns ignoring case and spacing, with manual override", () => {
  assert.equal(matchColumn("name", headers), "Name");
  assert.equal(matchColumn("fullname", headers), "Full Name");
  assert.equal(matchColumn("who", headers, { who: "Name" }), "Name");
  assert.deepEqual(unmatched([{ ...tag, text: "{{ nope }} {{date}}" }], headers), ["nope"]);
});

test("fills fields, reads marks and applies case to values only", () => {
  const runs = toRuns({ ...tag, text: "for **{{ name }}** on *{{date}}*, 5 * 3", textCase: "title" }, { Name: "JUAN DELA CRUZ", Date: "May 1" }, headers);
  assert.equal(plainText(runs), "for Juan Dela Cruz on May 1, 5 * 3");
  assert.deepEqual(runs.filter((r) => r.bold).map((r) => r.text), ["Juan Dela Cruz"]);
  assert.deepEqual(runs.filter((r) => r.italic).map((r) => r.text), ["May 1"]);
});

test("toggles marks around a selection", () => {
  const added = toggleMark("on Cloud today", 3, 8, "**");
  assert.equal(added.text, "on **Cloud** today");
  assert.equal(toggleMark(added.text, added.start, added.end, "**").text, "on Cloud today");
});

test("skips rows with no value for any placeholder", () => {
  assert.equal(usableRows([tag], [{ Name: "Ana", Date: "" }, { Name: " ", Date: "x" }], headers).length, 1);
});

test("shrinks a single line to the maximum width and keeps it centred", () => {
  const long = { ...tag, text: "A very long name ".repeat(5) };
  const box = layout(long, toRuns(long, undefined, headers), fonts, page);
  assert.ok(box.size < tag.size * page.height);
  assert.ok(Math.abs(box.width - 0.6 * page.width) < 0.5);
  assert.ok(Math.abs(box.left + box.width / 2 - 421) < 0.5);
});

test("wraps a paragraph and justifies all but the last line", () => {
  const para = { ...tag, text: "for successfully completing the twenty hour training on **Cloud Administration** ".repeat(2), wrap: true, align: "justify" as const, size: 0.035 };
  const box = layout(para, toRuns(para, undefined, headers), fonts, page);
  assert.ok(box.lines > 2);
  assert.equal(box.size, para.size * page.height);
  const first = box.pieces.filter((p) => p.y === box.baseline);
  assert.ok(Math.abs(first.at(-1)!.x + first.at(-1)!.width - (boxLeft(para) + para.maxWidth) * page.width) < 0.5);
});

test("changing alignment leaves the box in place", () => {
  for (const align of ["start", "middle", "end", "justify"] as const) {
    assert.ok(Math.abs(boxLeft({ ...tag, align, x: anchorFor(tag, align) }) - boxLeft(tag)) < 1e-9);
  }
});

test("upgrades tags saved by the first version", () => {
  const old = upgrade({ id: "1", text: "{{ a }}", font: "lato-bold" });
  assert.equal(old.font, "lato");
  assert.equal(old.bold, true);
  assert.equal(old.wrap, false);
});

test("undo and redo, merging one burst of changes into one step", () => {
  let h = change(start("a"), "b", "drag", 1000);
  h = change(h, "c", "drag", 1100);
  assert.equal(undo(h).present, "a");
  assert.equal(redo(undo(h)).present, "c");
  h = change(seal(h), "d", "drag", 1200);
  assert.equal(undo(h).present, "c");
});

test("reports characters the font cannot draw", () => {
  const font = pickFont(fonts, "lato", false, false)!;
  assert.deepEqual(missingCharacters(font, "Niño"), []);
  assert.deepEqual(missingCharacters(font, "王"), ["王"]);
  assert.ok(measure(font, "ab", 10, 0) > 0);
});

test("builds one page per row from a PDF design", async () => {
  const out = await build(await blank(), [{ ...tag, spacing: 0.05, underline: true }], [{ Name: "Ana" }, { Name: "Niño" }], headers, fonts);
  assert.equal((await PDFDocument.load(out)).getPageCount(), 2);
});

test("writes a width for every drawn glyph, including joined letters", async () => {
  const script = pickFont(fonts, "greatvibes", false, false)!;
  const text = "Bartholomew Worthington the Third";
  const out = await PDFDocument.load(await build(await blank(), [{ ...tag, font: "greatvibes" }], [{ Name: text }], headers, fonts));

  const covered = new Set<number>();
  for (const [, object] of out.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const widths = object.lookup(PDFName.of("W"));
    if (!(widths instanceof PDFArray)) continue;
    for (let i = 0; i < widths.size(); i += 2) {
      const first = widths.lookup(i, PDFNumber).asNumber();
      widths.lookup(i + 1, PDFArray).asArray().forEach((_, k) => covered.add(first + k));
    }
  }
  assert.deepEqual(script.face.layout(text).glyphs.filter((g) => !covered.has(g.id)).map((g) => g.id), []);
});

test("every family and style can be written into a PDF", async () => {
  const design = await blank();
  for (const family of FAMILIES) {
    const loaded = new Map<string, FontInfo>();
    for (const [style, name] of Object.entries(family.files)) {
      const id = fontId(family.id, style as Style);
      loaded.set(id, parseFont(id, file(name)));
    }
    for (const [bold, italic] of [[false, false], [true, false], [false, true], [true, true]]) {
      await assert.doesNotReject(build(design, [{ ...tag, text: "for The official Niño affine (20)-hour", font: family.id, bold, italic }], [{}], headers, loaded), family.label);
    }
  }
});

test("plans a design for each type and says why rows are left out", () => {
  const rows = [{ Name: "Ana", Type: "COMPLETION" }, { Name: "Ben", Type: "NO CERTIFICATE" }, { Name: "Cy", Type: " attendance " }, { Name: "Di", Type: "" }, { Name: "", Type: "COMPLETION" }, { Name: "Ed", Type: "Completion" }];
  assert.deepEqual(typeValues(rows, "Type").map((v) => [v.key, v.count]), [["completion", 3], ["no certificate", 1], ["attendance", 1]]);
  const tags = { completion: [tag], attendance: [tag] };
  const result = plan(rows, "Type", tags, ["Name", "Type"], (slot) => slot in tags);
  assert.deepEqual(result.pages.map((p) => [p.row.Name, p.slot]), [["Ana", "completion"], ["Cy", "attendance"], ["Ed", "completion"]]);
  assert.deepEqual(result.skipped.map((s) => s.reason), ["No design for NO CERTIFICATE", "Type is empty", "Nothing to fill in"]);
});

test("puts different designs, with their own page sizes, in one PDF", async () => {
  const wide = await blank();
  const doc = await PDFDocument.create();
  doc.addPage([400, 600]).drawText(".");
  const tall = { kind: "pdf" as const, bytes: await doc.save(), width: 400, height: 600 };
  const job = (design: DesignSource) => ({ design, tags: [tag], row: { Name: "Ana" } });
  const out = await PDFDocument.load(await buildPdf([job(wide), job(tall), job(wide)], headers, fonts));
  assert.deepEqual(out.getPages().map((p) => p.getWidth()), [842, 400, 842]);
});

test("makes a safe PDF name", () => {
  assert.equal(pdfName("Ethical Hacking"), "Ethical Hacking.pdf");
  assert.equal(pdfName("  Batch 1/2: \"final\".PDF "), "Batch 1 2 final.pdf");
  assert.equal(pdfName(" .. "), "certificates.pdf");
});
