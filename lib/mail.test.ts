import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMime, encodeHeader } from "./mail/mime.ts";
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
  const raw = buildMime({ to: "ana@example.com", subject: "Hi Zoë", body: "Line one\nLine two é", attachment: { name: "Ñandú – Zoë.pdf", bytes } }, "B");
  assert.match(raw, /^To: ana@example\.com\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(raw.endsWith("--B--\r\n"));
  assert.ok(/^[\x00-\x7f]*$/.test(raw), "every line is ASCII");
  for (const line of raw.split("\r\n")) assert.ok(line.length <= 200);
  const [, text, pdf] = raw.split("--B\r\n");
  assert.equal(Buffer.from(text.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8"), "Line one\r\nLine two é");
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
  assert.match(defaultMessage(["Email", "Full Name"]).body, /^Hello \{\{ Full Name \}\},/);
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

const mailer = (send: Mailer["send"]): Mailer => ({ id: "t", label: "t", signIn: async () => "me@example.com", send, signOut() {} });
const jobs = (n: number): Job[] => Array.from({ length: n }, (_, i) => ({ id: i, name: `P${i}`, message: async () => ({ to: `p${i}@x.co`, subject: "s", body: "b", attachment: { name: "a.pdf", bytes: new Uint8Array() } }) }));

test("sends one at a time and records what failed", async () => {
  const seen: string[] = [];
  const results: Result[] = [];
  const outcome = await sendAll(mailer(async (m) => { seen.push(m.to); if (m.to === "p1@x.co") throw new Error("refused"); }), jobs(3), { delay: 0, onResult: (r) => results.push(r) });
  assert.equal(outcome, "done");
  assert.deepEqual(seen, ["p0@x.co", "p1@x.co", "p2@x.co"]);
  assert.deepEqual(results.map((r) => r.status), ["sent", "failed", "sent"]);
  assert.equal(results[1].error, "refused");
});

test("stops when cancelled, and when signing in again is needed", async () => {
  const stop = new AbortController();
  let sent = 0;
  const cancelled = await sendAll(mailer(async () => { if (++sent === 2) stop.abort(); }), jobs(5), { delay: 0, signal: stop.signal, onResult: () => {} });
  assert.equal(cancelled, "cancelled");
  assert.equal(sent, 2);

  const results: Result[] = [];
  const expired = await sendAll(mailer(async () => { throw new MailError("ran out", true); }), jobs(4), { delay: 0, onResult: (r) => results.push(r) });
  assert.equal(expired, "expired");
  assert.equal(results.length, 1);
});
