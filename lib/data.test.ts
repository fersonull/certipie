import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { firstTab, readBook } from "./data.ts";

const workbook = (sheets: Record<string, string[][]>, name = "book.xlsx") => {
  const book = XLSX.utils.book_new();
  for (const [tab, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), tab);
  return new File([XLSX.write(book, { type: "buffer", bookType: "xlsx" })], name);
};

test("reads every tab that has people, and counts the empty ones", async () => {
  const { tabs, empty } = await readBook(workbook({
    "Validation Form": [["Question", "Answer"], ["Ready?", "Yes"]],
    Notes: [[""]],
    "Blockchain I": [["Full Name", "Email"], ["Ana Reyes", "ana@example.com"], ["", ""], ["Paolo Lim", "paolo@example.com"]],
  }));
  assert.deepEqual(tabs.map((t) => [t.name, t.rows.length]), [["Validation Form", 1], ["Blockchain I", 2]]);
  assert.equal(empty, 1);
});

test("opens on the tab that looks like a list of people", async () => {
  const { tabs } = await readBook(workbook({
    "Validation Form": [["Question", "Answer"], ["Ready?", "Yes"]],
    "Blockchain I": [["Full Name"], ["Ana Reyes"]],
  }));
  assert.equal(firstTab(tabs).name, "Blockchain I");
  const plain = (await readBook(workbook({ A: [["Item"], ["x"]], B: [["Thing"], ["y"]] }))).tabs;
  assert.equal(firstTab(plain).name, "A");
});

test("a CSV is one tab, and a workbook with no people is refused", async () => {
  const csv = await readBook(new File(["Name,Email\nAna,a@b.co\n"], "list.csv"));
  assert.equal(csv.tabs.length, 1);
  assert.deepEqual(csv.tabs[0].headers, ["Name", "Email"]);
  await assert.rejects(readBook(workbook({ Empty: [[""]] })), /No data found/);
});
