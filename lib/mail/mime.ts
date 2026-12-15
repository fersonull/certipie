const encoder = new TextEncoder();

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const wrap = (text: string) => text.match(/.{1,76}/g)?.join("\r\n") ?? "";
export const toBase64 = base64;
export const toBase64Url = (text: string) => btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** RFC 2047: non-ASCII text becomes encoded words of at most 45 bytes, never splitting a character. */
export function encodeHeader(text: string) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const words: string[] = [];
  let chunk = "";
  for (const char of text) {
    if (encoder.encode(chunk + char).length > 45) {
      words.push(chunk);
      chunk = "";
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${base64(encoder.encode(w))}?=`).join("\r\n ");
}

export interface MimeMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachment: { name: string; bytes: Uint8Array };
}

/** A message in two forms (text and formatted) with one PDF attached, as the raw lines Gmail expects. Every part is ASCII. */
export function buildMime({ to, subject, text, html, attachment }: MimeMessage, boundary = `certipie-${Math.random().toString(36).slice(2)}`) {
  const ascii = attachment.name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(attachment.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    `Content-Type: multipart/alternative; boundary="${boundary}-alt"`,
    "",
    `--${boundary}-alt`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(base64(encoder.encode(text.replace(/\r?\n/g, "\r\n")))),
    `--${boundary}-alt`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(base64(encoder.encode(html))),
    `--${boundary}-alt--`,
    `--${boundary}`,
    `Content-Type: application/pdf; name="${ascii}"`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    "",
    wrap(base64(attachment.bytes)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}
