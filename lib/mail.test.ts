import assert from "node:assert/strict";
import { test } from "node:test";
import { accountKey, adjust, choose, driveKey, forget, readSessions, readStore, remember, rename, writeSession, writeStore, type Account } from "./mail/accounts.ts";
import { folderName, kindOfFile, multipartBody, parseDriveLink, resultsFileName, withExtension } from "./mail/drive.ts";
import { buildMime, encodeHeader, formatAddress } from "./mail/mime.ts";
import { describe, outbox } from "./mail/outbox.ts";
import { resultsCsv } from "./mail/results.ts";
import { asHtml, fillHtml, sanitize, toEmail, toText } from "./mail/rich.ts";
import { sendAll } from "./mail/send.ts";
import { attachmentName, defaultMessage, fill, findEmailColumn, isEmail, oneLine, unknownFields } from "./mail/template.ts";
import { MailError, type Job, type Mailer, type Result } from "./mail/types.ts";

const decodeWords = (header: string) =>
  header.replace(/\r\n /g, "").replace(/=\?UTF-8\?B\?(.*?)\?=/g, (_, b64) => Buffer.from(b64, "base64").toString("utf8"));

test("encodes accented and long subjects without splitting a character", () => {
  const subject = "Tu certificado, José Ñandú de la Peña — ¡Felicidades! 🎓 ".repeat(3).trim();
  const header = encodeHeader(subject);
  assert.equal(decodeWords(header), subject);
  for (const line of header.split("\r\n")) assert.ok(line.length <= 76, line);
  assert.equal(encodeHeader("Your certificate"), "Your certificate");
});

test("builds a message with a readable body and an intact PDF", () => {
  const bytes = new Uint8Array(Array.from({ length: 5000 }, (_, i) => i % 256));
  const raw = buildMime({ from: { name: "Zoë Ñandú", address: "me@example.com" }, to: "ana@example.com", subject: "Hi Zoë", text: "Line one\nLine two é", html: "<p>Line one</p><p>Line two é</p>", attachment: { name: "Ñandú – Zoë.pdf", bytes } }, "B");
  assert.match(raw, /^From: =\?UTF-8\?B\?[^\r]*\?= <me@example\.com>\r\nTo: ana@example\.com\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(raw.endsWith("--B--\r\n"));
  assert.ok(/^[\x00-\x7f]*$/.test(raw), "every line is ASCII");
  for (const line of raw.split("\r\n")) assert.ok(line.length <= 200);
  const [, alternative, pdf] = raw.split("--B\r\n");
  const [, plain, formatted] = alternative.split("--B-alt\r\n");
  const decoded = (part: string) => Buffer.from(part.split("\r\n\r\n")[1].replace(/\r\n--B-alt--\r\n$/, "").replace(/\r\n/g, ""), "base64").toString("utf8");
  assert.match(plain, /text\/plain/);
  assert.match(formatted, /text\/html/);
  assert.equal(decoded(plain), "Line one\r\nLine two é");
  assert.equal(decoded(formatted), "<p>Line one</p><p>Line two é</p>");
  assert.match(pdf, /filename\*=UTF-8''%C3%91and%C3%BA%20%E2%80%93%20Zo%C3%AB\.pdf/);
  const data = pdf.split("\r\n\r\n")[1].replace(/\r\n--B--\r\n$/, "").replace(/\r\n/g, "");
  assert.deepEqual(new Uint8Array(Buffer.from(data, "base64")), bytes);
});

test("fills fields from a row and finds the ones no column answers to", () => {
  const headers = ["Full Name", "Email"];
  assert.equal(fill("Hi {{ full name }}, see {{ Date }}", { "Full Name": " Ana ", Email: "a@b.co" }, headers), "Hi Ana, see {{ Date }}");
  assert.deepEqual(unknownFields(["{{ Name }} {{ email }}", "{{ Date }}"], headers), ["Name", "Date"]);
  assert.equal(findEmailColumn(["Name", "E-mail address"]), "E-mail address");
  assert.equal(findEmailColumn(["Name"]), "");
});

test("drafts the message around the sheet's name column", () => {
  assert.match(defaultMessage(["Email", "Full Name"]).subject, /\{\{ Full Name \}\}/);
  assert.match(defaultMessage(["Email", "Full Name"]).body, /^<p>Hello \{\{ Full Name \}\},<\/p>/);
});

test("accepts one plain address and nothing that could add another", () => {
  for (const ok of ["ana@example.com", " ana.reyes+cert@mail.example.ph "]) assert.ok(isEmail(ok), ok);
  for (const bad of ["", "ana", "ana@", "ana@example", "a@b.com, c@d.com", "a@b.com;c@d.com", "a@b.com\nBcc: x@y.com", "<a@b.com>", "Ana <a@b.com>", "a b@c.com"]) assert.ok(!isEmail(bad), bad);
  assert.equal(oneLine("Hi\r\nBcc: x@y.com"), "Hi Bcc: x@y.com");
});

test("names each attachment after the shared name and the person", () => {
  assert.equal(attachmentName("Ethical Hacking", "Ana Reyes"), "Ethical Hacking - Ana Reyes.pdf");
  assert.equal(attachmentName("", "Ana/Reyes: \"Jr\""), "Ana Reyes Jr.pdf");
  assert.equal(attachmentName("certificates.pdf", ""), "certificates.pdf");
  assert.equal(attachmentName("", ""), "certificate.pdf");
});

const mailer = (send: Mailer["send"]): Mailer => ({ id: "t", label: "t", signIn: async () => ({ address: "me@example.com", name: "Me", token: "t", expires: 0 }), send, signOut() {} });
const jobs = (n: number): Job[] => Array.from({ length: n }, (_, i) => ({ id: i, name: `P${i}`, message: async () => ({ from: { name: "Me", address: "me@example.com" }, to: `p${i}@x.co`, subject: "s", text: "b", html: "<p>b</p>", attachment: { name: "a.pdf", bytes: new Uint8Array() } }) }));

test("sends one at a time and records what failed", async () => {
  const seen: string[] = [];
  const results: Result[] = [];
  const outcome = await sendAll(mailer(async (m) => { seen.push(m.to); if (m.to === "p1@x.co") throw new Error("refused"); }), "t", jobs(3), { delay: 0, onResult: (r) => results.push(r) });
  assert.equal(outcome, "done");
  assert.deepEqual(seen, ["p0@x.co", "p1@x.co", "p2@x.co"]);
  assert.deepEqual(results.map((r) => r.status), ["sent", "failed", "sent"]);
  assert.equal(results[1].error, "refused");
});

test("stops when cancelled, and when signing in again is needed", async () => {
  const stop = new AbortController();
  let sent = 0;
  const cancelled = await sendAll(mailer(async () => { if (++sent === 2) stop.abort(); }), "t", jobs(5), { delay: 0, signal: stop.signal, onResult: () => {} });
  assert.equal(cancelled, "cancelled");
  assert.equal(sent, 2);

  const results: Result[] = [];
  const expired = await sendAll(mailer(async () => { throw new MailError("ran out", true); }), "t", jobs(4), { delay: 0, onResult: (r) => results.push(r) });
  assert.equal(expired, "expired");
  assert.equal(results.length, 1);
});

test("keeps only a short list of safe tags", () => {
  assert.equal(sanitize('<p onclick="x()">Hi <b>there</b></p><script>alert(1)</script><img src=x onerror=y><style>p{}</style>'), "<p>Hi <strong>there</strong></p>");
  assert.equal(sanitize("<div>One</div><div>Two<br>three</div>"), "<p>One</p><p>Two<br>three</p>");
  assert.equal(sanitize("<p>One<p>Two</p></span></b>"), "<p>One</p><p>Two</p>");
  assert.equal(sanitize("<ul><li>A<li>B</ul><em>open"), "<ul><li>A</li><li>B</li></ul><em>open</em>");
  assert.equal(sanitize('<span style="color:red">plain</span> 1 < 2 & <3'), "plain 1 &lt; 2 &amp; &lt;3");
  assert.equal(sanitize("{{&nbsp;Full Name&nbsp;}}"), "{{ Full Name }}");
  assert.equal(sanitize("<p>Hi</p><p><ul><li>A</li></ul></p><p><br></p>"), "<p>Hi</p><ul><li>A</li></ul><p><br></p>");
});

test("keeps links to web pages and addresses, and nothing else", () => {
  assert.equal(sanitize('<a href="https://a.co/?q=1&amp;r=2" style="x" onclick="y">site</a>'), '<a href="https://a.co/?q=1&amp;r=2" target="_blank" rel="noopener noreferrer">site</a>');
  assert.equal(sanitize('<a href="mailto:me@a.co">me</a>'), '<a href="mailto:me@a.co" target="_blank" rel="noopener noreferrer">me</a>');
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "//evil.co", "/relative", 'https://a.co" onmouseover="x']) assert.equal(sanitize(`<a href='${bad}'>go</a>`), "go", bad);
});

test("fills fields with escaped values and checks links again afterwards", () => {
  const headers = ["Full Name", "Site"];
  const row = { "Full Name": "Ana <img src=x onerror=1> & Co", Site: "javascript:alert(1)" };
  assert.equal(fillHtml("<p>Hi {{ full name }}</p>", row, headers), "<p>Hi Ana &lt;img src=x onerror=1&gt; &amp; Co</p>");
  assert.equal(fillHtml('<a href="{{ Site }}">go</a> {{ Date }}', row, headers), "go {{ Date }}");
  assert.equal(fillHtml('<a href="{{ Site }}">go</a>', { ...row, Site: "https://x.co/a?b=1&c=2" }, headers), '<a href="https://x.co/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">go</a>');
});

test("writes the same message as plain text for mail apps that show only text", () => {
  const html = '<p>Hello <strong>Ana</strong>,</p><ul><li>One</li><li>Two</li></ul><ol><li>A</li><li>B</li></ol><p><a href="https://x.co">our site</a> and <a href="mailto:me@a.co">me@a.co</a></p>';
  assert.equal(toText(html), "Hello Ana,\n\n- One\n- Two\n\n1. A\n2. B\n\nour site (https://x.co) and me@a.co");
  assert.equal(toText("<p>Tom &amp; Jerry</p><p>a<br>b</p>"), "Tom & Jerry\n\na\nb");
});

test("turns older plain-text messages into paragraphs and styles the email for mail apps", () => {
  assert.equal(asHtml("Hello,\n\nThanks <you>\nbye"), "<p>Hello,</p><p>Thanks &lt;you&gt;<br>bye</p>");
  assert.equal(asHtml("<p>Already <b>formatted</b></p>"), "<p>Already <strong>formatted</strong></p>");
  const email = toEmail('<p>Hi</p><ul><li>One</li></ul><a href="https://x.co">x</a><script>bad()</script>');
  assert.match(email, /<p style="margin:0 0 14px">Hi<\/p>/);
  assert.match(email, /<li style="margin:0 0 4px">One<\/li>/);
  assert.match(email, /<a style="color:#1a56c7" href="https:\/\/x\.co"/);
  assert.doesNotMatch(email, /script|bad\(\)/);
  assert.match(email, /^<!doctype html><html><body><div style="font-family:Arial/);
});

test("writes the sender's name into the From line without letting it break the header", () => {
  assert.equal(formatAddress("", "me@example.com"), "me@example.com");
  assert.equal(formatAddress("Ana Reyes", "me@example.com"), '"Ana Reyes" <me@example.com>');
  assert.equal(formatAddress('Ana "AR" \\ Reyes', "me@example.com"), '"Ana \\"AR\\" \\\\ Reyes" <me@example.com>');
  assert.equal(formatAddress("Ana\r\nBcc: x@y.co <z@y.co>", "me@example.com"), '"Ana Bcc: x@y.co z@y.co" <me@example.com>');
  assert.match(formatAddress("Zoë", "me@example.com"), /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <me@example\.com>$/);
});

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
};
const ana: Account = { provider: "google", address: "Ana@Example.com", name: "Ana Reyes", senderName: "Ana Reyes" };
const lim: Account = { provider: "microsoft", address: "lim@work.example", name: "Lim", senderName: "Lim" };

test("remembers accounts, keeps the sender name chosen, and forgets them", () => {
  let store = remember({ accounts: [], active: "" }, ana);
  store = remember(store, lim);
  assert.equal(store.accounts.length, 2);
  assert.equal(store.active, accountKey(lim));
  store = rename(store, accountKey(ana), "Registrar's Office");
  // Signing in again refreshes the profile name but not the sender name.
  store = remember(store, { ...ana, name: "Ana R.", senderName: "Ana R." });
  assert.equal(store.accounts.length, 2);
  assert.equal(store.accounts.find((a) => accountKey(a) === accountKey(ana))?.senderName, "Registrar's Office");
  assert.equal(accountKey(ana), "google:ana@example.com");
  assert.equal(choose(store, "nobody").active, accountKey(ana));
  store = forget(store, accountKey(ana));
  assert.deepEqual(store.accounts.map((a) => a.address), ["lim@work.example"]);
  assert.equal(store.active, "");
});

test("keeps accounts on the device and passes only for as long as they last", () => {
  const local = memory();
  const tab = memory();
  writeStore(local, remember({ accounts: [], active: "" }, ana));
  assert.equal(readStore(local).active, accountKey(ana));
  local.setItem("certi.accounts.v1", "not json");
  assert.deepEqual(readStore(local), { accounts: [], active: "" });

  const key = accountKey(ana);
  writeSession(tab, key, { token: "abc", expires: 10_000_000 }, 1_000);
  writeSession(tab, "x:old", { token: "old", expires: 5_000 }, 1_000);
  assert.deepEqual(Object.keys(readSessions(tab, 2_000)), [key]);
  assert.deepEqual(readSessions(tab, 10_000_000 - 30_000), {});
  writeSession(tab, key, null, 2_000);
  assert.deepEqual(readSessions(tab, 2_000), {});
  assert.ok(!(tab.getItem("certi.session.v1") ?? "").includes("abc"));
});

test("builds a Drive upload body that carries the PDF's bytes untouched", () => {
  const pdf = Uint8Array.from({ length: 256 }, (_, i) => i);
  const body = multipartBody({ name: "Zoë.pdf", parents: ["f1"] }, pdf, "application/pdf", "B0UND");
  const text = new TextDecoder("latin1").decode(body);
  assert.ok(text.startsWith('--B0UND\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"Zoë.pdf","parents":["f1"]}\r\n--B0UND\r\nContent-Type: application/pdf\r\n\r\n'.replace("Zoë", new TextDecoder("latin1").decode(new TextEncoder().encode("Zoë")))));
  assert.ok(text.endsWith("\r\n--B0UND--"));
  const start = body.length - "\r\n--B0UND--".length - pdf.length;
  assert.deepEqual([...body.slice(start, start + pdf.length)], [...pdf]);
});

test("names the send's folder and results file from the PDF name and the day", () => {
  const day = new Date(2026, 11, 5, 9, 7);
  assert.equal(folderName("Ethical Hacking.pdf", day), "Ethical Hacking – 2026-12-05");
  assert.equal(folderName("a/b:c?.pdf", day), "a b c – 2026-12-05");
  assert.equal(folderName("", day), "Certificates – 2026-12-05");
  assert.equal(resultsFileName(day), "Results 2026-12-05 09-07.csv");
});

test("lists who got what, and whether the copy reached Drive", () => {
  const rows = [
    { name: "Ana", to: "ana@x.co", valid: true, result: { id: 0, name: "Ana", to: "ana@x.co", status: "sent" as const, saved: "yes" as const } },
    { name: "Bo", to: "bo@x.co", valid: true, result: { id: 1, name: "Bo", to: "bo@x.co", status: "sent" as const, saved: "no" as const, saveError: "Drive is full" } },
    { name: "Cy", to: "cy@x.co", valid: true, result: { id: 2, name: "Cy", to: "cy@x.co", status: "failed" as const, error: "refused" } },
    { name: "=Di", to: "", valid: false },
  ];
  const lines = resultsCsv(rows, true).split("\r\n");
  assert.equal(lines[0], "Name,Email,Status,Reason,Saved to Drive");
  assert.equal(lines[1], '"Ana","ana@x.co","sent","","yes"');
  assert.equal(lines[2], '"Bo","bo@x.co","sent","","no: Drive is full"');
  assert.equal(lines[3], '"Cy","cy@x.co","failed","refused",""');
  assert.equal(lines[4], '"\'=Di","","no valid email","",""');
  assert.equal(resultsCsv(rows.slice(0, 1), false).split("\r\n")[0], "Name,Email,Status,Reason");
});

test("saves a copy only after an email went, and a failed copy never fails the email", async () => {
  const copied: string[] = [];
  const results: Result[] = [];
  const outcome = await sendAll(mailer(async (m) => { if (m.to === "p1@x.co") throw new Error("refused"); }), "t", jobs(4), {
    delay: 0,
    afterSend: async (m) => { if (m.to === "p2@x.co") throw new MailError("Drive is full"); copied.push(m.to); },
    onResult: (r) => results.push(r),
  });
  assert.equal(outcome, "done");
  assert.deepEqual(copied, ["p0@x.co", "p3@x.co"]);
  assert.deepEqual(results.map((r) => [r.status, r.saved, r.saveError]), [["sent", "yes", undefined], ["failed", undefined, undefined], ["sent", "no", "Drive is full"], ["sent", "yes", undefined]]);
});

test("without a copy step, nothing is marked as saved", async () => {
  const results: Result[] = [];
  await sendAll(mailer(async () => {}), "t", jobs(2), { delay: 0, onResult: (r) => results.push(r) });
  assert.deepEqual(results.map((r) => r.saved), [undefined, undefined]);
});

test("keeps the pass for Drive beside the one for sending, and drops it the same way", () => {
  const tab = memory();
  const key = accountKey(ana);
  assert.equal(driveKey(key), "google:ana@example.com#drive");
  writeSession(tab, key, { token: "mail", expires: 10_000_000 }, 1_000);
  writeSession(tab, driveKey(key), { token: "drive", expires: 10_000_000 }, 1_000);
  assert.deepEqual(Object.keys(readSessions(tab, 2_000)).sort(), [key, driveKey(key)].sort());
  writeSession(tab, driveKey(key), null, 2_000);
  assert.deepEqual(Object.keys(readSessions(tab, 2_000)), [key]);
});

test("keeps track of what is going out, outside any page", () => {
  let told = 0;
  const off = outbox.subscribe(() => { told += 1; });
  let stopped = 0;
  const first = outbox.begin({ kind: "emails", total: 3, copy: true, stop: () => { stopped += 1; } });
  assert.equal(outbox.running(), true);
  first.update({ done: 1, sent: 1 });
  assert.deepEqual([outbox.snapshot()?.done, outbox.snapshot()?.total], [1, 3]);
  outbox.stop();
  assert.equal(stopped, 1);
  first.finish({ status: "stopped", title: "Sending stopped", description: "1 of 3 sent.", attention: true, csv: "x" });
  assert.equal(outbox.running(), false);
  assert.equal(outbox.snapshot()?.status, "stopped");
  outbox.stop();
  assert.equal(stopped, 1, "nothing to stop once it has ended");
  // A run that was replaced can no longer change what is shown.
  const second = outbox.begin({ kind: "copies", total: 1, copy: true, stop: () => {} });
  first.update({ done: 99 });
  assert.equal(outbox.snapshot()?.done, 0);
  second.finish({ status: "done", title: "1 copy saved", description: "", attention: false });
  assert.ok(told >= 5);
  off();
});

test("puts the non-zero counts into a short sentence", () => {
  assert.equal(describe([[0, "failed"], [2, "saved to Drive"], [1, "not saved"]]), "2 saved to Drive, 1 not saved");
  assert.equal(describe([[0, "failed"]]), "");
});

test("remembers each account's Drive choices, and keeps them when signing in again", () => {
  const local = memory();
  let store = remember({ accounts: [], active: "" }, ana);
  store = adjust(store, accountKey(ana), { saveCopies: true, folder: { id: "f1", name: "Certificates 2026" } });
  writeStore(local, store);
  const back = readStore(local);
  assert.equal(back.accounts[0].saveCopies, true);
  assert.deepEqual(back.accounts[0].folder, { id: "f1", name: "Certificates 2026" });
  // Signing in again refreshes the name but never forgets the folder or the switch.
  const again = remember(back, { ...ana, name: "Ana R.", senderName: "Ana R." });
  assert.equal(again.accounts[0].saveCopies, true);
  assert.equal(again.accounts[0].folder?.id, "f1");
  // Another account does not share them.
  const both = remember(again, lim);
  assert.equal(both.accounts.find((a) => accountKey(a) === accountKey(lim))?.folder, undefined);
  // Clearing the folder leaves it out of what is saved.
  writeStore(local, adjust(both, accountKey(ana), { folder: undefined }));
  assert.equal(readStore(local).accounts[0].folder, undefined);
  // A damaged folder entry is ignored rather than trusted.
  local.setItem("certi.accounts.v1", JSON.stringify({ accounts: [{ provider: "google", address: "a@b.co", name: "A", senderName: "A", folder: { id: 5 } }], active: "" }));
  assert.equal(readStore(local).accounts[0].folder, undefined);
});

test("Drive links: the file id comes out of every common link shape", () => {
  const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz_-0123";
  assert.deepEqual(parseDriveLink(`https://drive.google.com/file/d/${id}/view?usp=sharing`), { id, folder: false });
  assert.deepEqual(parseDriveLink(`  https://drive.google.com/open?id=${id}  `), { id, folder: false });
  assert.deepEqual(parseDriveLink(`https://drive.google.com/uc?export=download&id=${id}`), { id, folder: false });
  assert.deepEqual(parseDriveLink(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`), { id, folder: false });
  assert.deepEqual(parseDriveLink(`https://drive.google.com/drive/folders/${id}`), { id, folder: true });
  assert.equal(parseDriveLink("https://example.com/file/d/" + id), null);
  assert.equal(parseDriveLink("https://drive.google.com/drive/my-drive"), null);
  assert.equal(parseDriveLink("not a link"), null);
  assert.equal(parseDriveLink(""), null);
});

test("Drive files: told apart as design or data, and given an extension when Drive left it off", () => {
  assert.equal(kindOfFile("Certificate.PNG", ""), "design");
  assert.equal(kindOfFile("people.xlsx", ""), "data");
  assert.equal(kindOfFile("Attendees", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), "data");
  assert.equal(kindOfFile("Poster", "image/jpeg"), "design");
  assert.equal(kindOfFile("notes.txt", "text/plain"), null);
  assert.equal(withExtension("Poster", "image/jpeg"), "Poster.jpg");
  assert.equal(withExtension("Attendees", "application/vnd.google-apps.spreadsheet"), "Attendees.xlsx");
  assert.equal(withExtension("people.csv", "text/csv"), "people.csv");
});
