import { matchColumn, type Row } from "../tags.ts";

/**
 * The email body is kept as a small, safe piece of HTML: paragraphs, line breaks, bold, italic, underline,
 * links and lists. Everything else a person pastes or types is dropped, so what is saved, previewed and sent
 * can never carry a script, a stray style or a tracking pixel.
 */
const KEEP = new Set(["p", "br", "strong", "em", "u", "a", "ul", "ol", "li"]);
const RENAME: Record<string, string> = { b: "strong", i: "em", div: "p", h1: "p", h2: "p", h3: "p", h4: "p", h5: "p", h6: "p", blockquote: "p" };
const DROP_WITH_CONTENT = new Set(["script", "style", "head", "title", "iframe", "object", "template", "noscript"]);

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const decode = (text: string) =>
  text.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
/** A link must go to a web page or an address; a {{ field }} is allowed here and checked again once it is filled. */
const safeHref = (href: string) => /^(https?:\/\/[^\s"<>]+|mailto:[^\s"<>]+)$/i.test(href) || /^\{\{[^{}]*\}\}$/.test(href);
const cleanText = (text: string) => text.replace(/&(?!(#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/gi, "&amp;").replace(/>/g, "&gt;");

export function sanitize(input: string) {
  let out = "";
  const open: string[] = [];
  /** One entry per <a>: whether it was kept, so the matching </a> is kept or dropped with it. */
  const links: boolean[] = [];
  let skipping = "";

  const close = (name: string) => {
    const at = open.lastIndexOf(name);
    if (at < 0) return;
    while (open.length > at) out += `</${open.pop()}>`;
  };

  for (const m of input.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z\d]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g)) {
    const [token, slash, raw = "", attrs = ""] = m;
    if (token.startsWith("<!--")) continue;
    const lower = raw.toLowerCase();
    if (!raw) {
      if (!skipping) out += token === "<" ? "&lt;" : cleanText(token);
      continue;
    }
    if (skipping) {
      if (slash && lower === skipping) skipping = "";
      continue;
    }
    if (!slash && DROP_WITH_CONTENT.has(lower)) { skipping = lower; continue; }

    const name = RENAME[lower] ?? lower;
    if (name === "a") {
      if (slash) {
        if (links.pop()) close("a");
        continue;
      }
      const found = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = decode(found?.[1] ?? found?.[2] ?? found?.[3] ?? "").trim();
      const ok = safeHref(href);
      links.push(ok);
      if (ok) {
        close("a");
        open.push("a");
        out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`;
      }
      continue;
    }
    if (!KEEP.has(name)) continue;
    if (name === "br") {
      if (!slash) out += "<br>";
      continue;
    }
    if (slash) {
      close(name);
      continue;
    }
    // A new paragraph, list or list item ends the paragraph or item before it (browsers put a list inside a paragraph).
    if ((name === "p" || name === "ul" || name === "ol") && open.at(-1) === "p") close("p");
    if (name === "li" && open.at(-1) === "li") close("li");
    open.push(name);
    out += `<${name}>`;
  }
  while (open.length) out += `</${open.pop()}>`;
  out = out.replace(/<p><\/p>/g, "");
  // A space typed beside a brace can come back as a non-breaking one; the field would no longer match.
  return out.replace(/\{\{[^{}]*\}\}/g, (field) => field.replace(/&nbsp;/g, " "));
}

/** Text written before formatting existed, or pasted as plain text, becomes paragraphs. */
export const fromPlain = (text: string) =>
  text.trim() ? text.trim().split(/\n{2,}/).map((chunk) => `<p>${escapeHtml(chunk).replace(/\r?\n/g, "<br>")}</p>`).join("") : "";
export const looksLikeHtml = (text: string) => /<\/?(p|br|ul|ol|li|strong|em|u|a|b|i|div)\b/i.test(text);
export const asHtml = (text: string) => (looksLikeHtml(text) ? sanitize(text) : fromPlain(text));

/** The same message for people whose mail app shows only text. */
export function toText(html: string) {
  let text = sanitize(html)
    .replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, label: string) => {
      const url = decode(href).replace(/^mailto:/i, "");
      return decode(label.replace(/<[^>]+>/g, "")).trim() === url ? url : `${label} (${url})`;
    })
    .replace(/<ol>([\s\S]*?)<\/ol>/g, (_, inner: string) => { let n = 0; return inner.replace(/<li>/g, () => `${++n}. `) + "\n"; })
    .replace(/<li>/g, "- ")
    .replace(/<br>/g, "\n")
    .replace(/<\/(p|li)>/g, (_, tag: string) => (tag === "p" ? "\n\n" : "\n"))
    .replace(/<\/ul>/g, "\n")
    .replace(/<[^>]+>/g, "");
  text = decode(text).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

/** Fills {{ Column }} fields from a row. Values are escaped, and the result is checked again, so a cell can never add markup or a link. */
export function fillHtml(html: string, row: Row, headers: string[]) {
  const filled = html.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (whole, name: string) => {
    const column = matchColumn(name, headers);
    return column ? escapeHtml((row[column] ?? "").trim()) : whole;
  });
  return sanitize(filled);
}

const STYLE: Record<string, string> = {
  p: "margin:0 0 14px",
  ul: "margin:0 0 14px;padding-left:24px",
  ol: "margin:0 0 14px;padding-left:24px",
  li: "margin:0 0 4px",
};
/** Mail apps ignore style sheets, so the look is written onto each element. */
export function toEmail(html: string) {
  const body = sanitize(html)
    .replace(/<(p|ul|ol|li)>/g, (_, tag: string) => `<${tag} style="${STYLE[tag]}">`)
    .replace(/<a /g, '<a style="color:#1a56c7" ');
  return `<!doctype html><html><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222222">${body}</div></body></html>`;
}
