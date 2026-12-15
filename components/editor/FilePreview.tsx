"use client";

import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import styles from "./editor.module.css";

/** An uploaded file, shown by its name. Drop another on it, or click it, to replace it. */
export function FilePreview({ label, name, icon, accept, onFile, onRemove, onError }: {
  label: string;
  name: string;
  icon: ReactNode;
  accept: string;
  onFile: (file: File) => void;
  onRemove: () => void;
  onError: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (file: File | undefined) => {
    if (!file) return;
    if (!accept.split(",").some((end) => file.name.toLowerCase().endsWith(end))) return onError(`${file.name} is not a ${accept.replaceAll(".", "").replaceAll(",", ", ")} file.`);
    onFile(file);
  };

  return (
    <div
      className={styles.file}
      data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      // Stops here so the drop is not also taken by an area around it.
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); take(e.dataTransfer.files[0]); }}
    >
      <button type="button" className={styles.fileBody} title="Drop or click to replace" aria-label={`Replace ${label.toLowerCase()}, ${name}`} onClick={() => input.current?.click()}>
        {icon}
        <span>{name}</span>
      </button>
      <Button variant="ghost" size="sm" aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}><X size={14} /></Button>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}
