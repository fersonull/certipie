"use client";

import { useEffect, useRef } from "react";
import { renderPdf } from "@/lib/design";
import styles from "./editor.module.css";

export function PdfPage({ bytes, onError }: { bytes: Uint8Array; onError: (error: unknown) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    // pdf.js cannot draw twice into one canvas at once, so renders are queued.
    pending.current = pending.current.then(() => (canvas.current ? renderPdf(bytes, canvas.current, 1800) : undefined)).catch(onError);
  }, [bytes, onError]);
  return <canvas ref={canvas} className={styles.previewCanvas} />;
}
