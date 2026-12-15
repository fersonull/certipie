import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMime, encodeHeader } from "./mail/mime.ts";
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
  const raw = buildMime({ to: "ana@example.com", subject: "Hi Zoë", text: "Line one\nLine two é", html: "<p>Line one</p><p>Line two é</p>", attachment: { name: "Ñandú – Zoë.pdf", bytes } }, "B");
  assert.match(raw, /^To: ana@example\.com\r\nSubject: =\?UTF-8\?B\?/);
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

const mailer = (send: Mailer["send"]): Mailer => ({ id: "t", label: "t", signIn: async () => "me@example.com", send, signOut() {} });
const jobs = (n: number): Job[] => Array.from({ length: n }, (_, i) => ({ id: i, name: `P${i}`, message: async () => ({ to: `p${i}@x.co`, subject: "s", text: "b", html: "<p>b</p>", attachment: { name: "a.pdf", bytes: new Uint8Array() } }) }));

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
