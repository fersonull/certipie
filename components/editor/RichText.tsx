"use client";

import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Bold, Braces, Italic, Link as LinkIcon, List, ListOrdered, RemoveFormatting, Underline, Unlink } from "lucide-react";
import { escapeHtml, sanitize, toText } from "@/lib/mail/rich";
import styles from "./editor.module.css";

interface Props {
  label: string;
  /** The saved message: the small safe HTML from lib/mail/rich. */
  value: string;
  onChange: (html: string) => void;
  /** Column names that can be put in the message as {{ fields }}. */
  fields: string[];
  disabled?: boolean;
  description?: string;
  error?: string;
}

const tools = [
  { key: "bold", label: "Bold", command: "bold", icon: Bold },
  { key: "italic", label: "Italic", command: "italic", icon: Italic },
  { key: "underline", label: "Underline", command: "underline", icon: Underline },
  { key: "ul", label: "Bulleted list", command: "insertUnorderedList", icon: List },
  { key: "ol", label: "Numbered list", command: "insertOrderedList", icon: ListOrdered },
] as const;
type Key = (typeof tools)[number]["key"] | "link";

/** An address or a web page: a bare "name@site.com" becomes a mail link, a bare "site.com" a web one. */
function toUrl(input: string) {
  const text = input.trim();
  if (!text || /^(https?:|mailto:|\{\{)/i.test(text)) return text;
  return /^[^\s@]+@[^\s@]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
}

/** A message box with a small toolbar. The link row is not a form: this sits inside the page's own form, and Enter there must not start a download.
 *  What is typed is cleaned to a short list of safe tags before it is kept. */
export function RichText({ label, value, onChange, fields, disabled, description, error }: Props) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const last = useRef<string | null>(null);
  const [active, setActive] = useState<Partial<Record<Key, boolean>>>({});
  const [linking, setLinking] = useState<string | null>(null);

  // The box is written to only when the message changes from outside, so typing never moves the caret.
  useEffect(() => {
    if (box.current && value !== last.current) {
      box.current.innerHTML = value;
      last.current = value;
    }
  }, [value]);

  useEffect(() => {
    const track = () => {
      const selection = document.getSelection();
      if (!box.current || !selection?.rangeCount || !box.current.contains(selection.anchorNode)) return;
      saved.current = selection.getRangeAt(0).cloneRange();
      const next = {
        bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), underline: document.queryCommandState("underline"),
        ul: document.queryCommandState("insertUnorderedList"), ol: document.queryCommandState("insertOrderedList"),
        link: !!(selection.anchorNode?.parentElement?.closest("a")),
      };
      setActive((now) => (Object.keys(next).every((k) => now[k as Key] === next[k as Key]) ? now : next));
    };
    document.addEventListener("selectionchange", track);
    return () => document.removeEventListener("selectionchange", track);
  }, []);

  const sync = () => {
    if (!box.current) return;
    let clean = sanitize(box.current.innerHTML);
    // An emptied box keeps a stray line break; that is no message.
    if (!toText(clean)) clean = "";
    last.current = clean;
    onChange(clean);
  };
  const restore = () => {
    const selection = document.getSelection();
    box.current?.focus();
    if (saved.current && selection) {
      selection.removeAllRanges();
      selection.addRange(saved.current);
    }
  };
  const run = (command: string, argument?: string) => {
    restore();
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.execCommand(command, false, argument);
    sync();
  };

  const openLink = () => {
    const anchor = document.getSelection()?.anchorNode?.parentElement?.closest("a");
    setLinking(anchor?.getAttribute("href") ?? "");
  };
  const applyLink = () => {
    const url = toUrl(linking ?? "");
    setLinking(null);
    if (!url) return run("unlink");
    restore();
    const selection = document.getSelection();
    // With nothing selected the address itself becomes the text.
    if (selection?.isCollapsed) document.execCommand("insertHTML", false, `<a href="${escapeHtml(url)}">${escapeHtml(url.replace(/^mailto:/, ""))}</a>`);
    else document.execCommand("createLink", false, url);
    sync();
  };

  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    document.execCommand(html ? "insertHTML" : "insertText", false, html ? sanitize(html) : text);
    sync();
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openLink();
    }
  };

  return (
    <div className={styles.rich}>
      <span className={styles.richLabel} id={`${id}-label`}>{label}</span>
      <div className={styles.richBar} role="toolbar" aria-label="Formatting" aria-controls={`${id}-box`}>
        {tools.map(({ key, label: name, command, icon: Icon }) => (
          <button key={key} type="button" title={name} aria-label={name} aria-pressed={!!active[key]} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => run(command)}>
            <Icon size={16} aria-hidden="true" />
          </button>
        ))}
        <button type="button" title="Link (Ctrl+K)" aria-label="Link" aria-pressed={!!active.link} aria-expanded={linking !== null} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={openLink}>
          <LinkIcon size={16} aria-hidden="true" />
        </button>
        <button type="button" title="Remove formatting" aria-label="Remove formatting" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => run("removeFormat")}>
          <RemoveFormatting size={16} aria-hidden="true" />
        </button>
        <label className={styles.richField}>
          <Braces size={16} aria-hidden="true" />
          <span className={styles.srOnly}>Insert a field</span>
          <select value="" disabled={disabled || !fields.length} aria-label="Insert a field" onChange={(e) => { if (e.target.value) run("insertText", `{{ ${e.target.value} }}`); }}>
            <option value="">Field</option>
            {fields.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {linking !== null && (
        <div className={styles.richLink} role="group" aria-label="Link">
          <input autoFocus type="text" inputMode="url" aria-label="Link address" placeholder="Web address or email address" value={linking} onChange={(e) => setLinking(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setLinking(null); restore(); } if (e.key === "Enter") { e.preventDefault(); applyLink(); } }} />
          <button type="button" onClick={applyLink}>Apply</button>
          {active.link && <button type="button" onClick={() => { setLinking(null); run("unlink"); }}><Unlink size={14} aria-hidden="true" /> Remove</button>}
          <button type="button" onClick={() => { setLinking(null); restore(); }}>Cancel</button>
        </div>
      )}
      <div
        ref={box}
        id={`${id}-box`}
        className={styles.richBox}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-hint` : undefined}
        aria-invalid={error ? true : undefined}
        onInput={sync}
        onBlur={sync}
        onPaste={paste}
        onKeyDown={keys}
      />
      {description && <p className={styles.richHint} id={`${id}-hint`}>{description}</p>}
      {error && <p className={styles.richError} role="alert">{error}</p>}
    </div>
  );
}
