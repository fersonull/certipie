"use client";

import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import styles from "./editor.module.css";

/** An uploaded file shown by its content. Drop another on it, or click it, to replace it. */
export function FilePreview({ label, name, detail, accept, onFile, onRemove, onError, children }: {
  label: string;
  name: string;
  detail: string;
  accept: string;
  onFile: (file: File) => void;
  onRemove: () => void;
  onError: (text: string) => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (file: File | undefined) => {
    if (!file) return;
    if (!accept.split(",").some((end) => file.name.toLowerCase().endsWith(end))) return onError(`${file.name} is not a ${accept.replaceAll(".", "").replaceAll(",", ", ")} file.`);
    onFile(file);
  };

  return (
    <figure
      className={styles.file}
      data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
    >
      <button type="button" className={styles.fileBody} aria-label={`Replace ${label.toLowerCase()}, ${name}`} onClick={() => input.current?.click()}>
        {children}
        <span className={styles.fileHint}>{over ? "Drop to replace" : "Drop or click to replace"}</span>
      </button>
      <figcaption className={styles.fileCaption}>
        <span><strong>{name}</strong><small>{detail}</small></span>
        <Button variant="ghost" size="sm" aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}><X size={14} /></Button>
      </figcaption>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </figure>
  );
}
