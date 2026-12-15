"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { NumberField } from "@/components/arc/number-field/number-field";
import type { FontInfo } from "@/lib/fonts";
import { buildPdf, type PageJob } from "@/lib/pdf";
import { pdfName } from "@/lib/templates";
import { MailActions, MailFields, MailPreview } from "./MailPanel";
import { PdfPage } from "./PdfPage";
import { useMail } from "./useMail";
import styles from "./editor.module.css";

export interface ReviewPage extends PageJob {
  slot: string;
  name: string;
  type: string;
}

interface Props {
  pages: ReviewPage[];
  skipped: { name: string; reason: string }[];
  headers: string[];
  fonts: Map<string, FontInfo>;
  busy: boolean;
  fileName: string;
  onFileName: (name: string) => void;
  onDownload: (pages: ReviewPage[]) => void;
  /** Tells the page whether emails are going out, so leaving can ask first. */
  onSending: (sending: boolean) => void;
  onError: (error: unknown) => void;
}

/** Choose which rows to make, and look at any of them, before handing them out. */
export function GenerateView({ pages, skipped, headers, fonts, busy, fileName, onFileName, onDownload, onSending, onError }: Props) {
  const [mode, setMode] = useState("download");
  const total = pages.length;
  const [range, setRange] = useState({ from: 1, to: total });
  const [focus, setFocus] = useState(0);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);

  const from = Math.min(Math.max(1, range.from), total);
  const to = Math.min(Math.max(from, range.to), total);
  const chosen = pages.slice(from - 1, to);
  const shown = pages[Math.min(Math.max(focus, from - 1), to - 1)];

  useEffect(() => {
    if (!shown) return;
    let current = true;
    buildPdf([shown], headers, fonts).then((out) => current && setBytes(out)).catch(onError);
    return () => { current = false; };
    // The page is identified by its row; the other inputs do not change while this is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown?.row]);

  const mail = useMail(chosen, headers, fonts, fileName, onError);
  useEffect(() => { onSending(mail.sending); }, [onSending, mail.sending]);

  const count = (names: string[]) => [...new Set(names)].map((name) => [name, names.filter((n) => n === name).length] as const);

  return (
    <form className={styles.reviewForm} data-mode={mode} onSubmit={(e) => { e.preventDefault(); if (chosen.length && !busy) onDownload(chosen); }}>
      <div className={styles.reviewBody}>
        <div className={styles.previews}>
          <div className={styles.reviewPage}>{bytes && <PdfPage bytes={bytes} onError={onError} />}</div>
          {mode === "email" && <MailPreview mail={mail} />}
        </div>
        <div className={styles.reviewSide}>
          <section className={styles.block}>
            <SegmentedControl label="How to hand them out" fullWidth value={mode} onValueChange={setMode} options={[{ value: "download", label: "Download PDF" }, { value: "email", label: "Email each person" }]} />
          </section>
          <section className={styles.block}>
            <h3 className={styles.blockTitle}>Which rows</h3>
            <div className={styles.pair}>
              <NumberField label="From row" min={1} max={total} value={from} onValueChange={(v) => setRange((r) => ({ from: v, to: Math.max(v, r.to) }))} />
              <NumberField label="To row" min={1} max={total} value={to} onValueChange={(v) => setRange((r) => ({ from: Math.min(v, r.from), to: v }))} />
            </div>
            <p className={styles.note}>
              {chosen.length} of {total}
              {count(chosen.map((p) => p.type)).filter(([type]) => type).map(([type, n]) => `, ${type}: ${n}`)}
            </p>
            {mode === "download" && (
              <ol className={styles.people}>
                {chosen.map((page, i) => (
                  <li key={from + i}>
                    <button type="button" className={styles.row} aria-pressed={page === shown} onClick={() => setFocus(from - 1 + i)}>
                      <span className={styles.number}>{from + i}</span>
                      <span>{page.name}</span>
                      {page.type && <small>{page.type}</small>}
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {mode === "download" && skipped.length > 0 && (
              <details className={styles.note}>
                <summary>{skipped.length} skipped</summary>
                <ul>
                  {count(skipped.map((s) => s.reason)).map(([reason, n]) => <li key={reason}>{reason}: {n}</li>)}
                </ul>
              </details>
            )}
          </section>
          {mode === "email" && <MailFields mail={mail} />}
          {mode === "email" ? <MailActions mail={mail} /> : (
            <div className={styles.actions}>
              <Input label="PDF name" value={fileName} placeholder="certificates" description={`Saves as ${pdfName(fileName)}`} onChange={(e) => onFileName(e.target.value)} />
              <Button type="submit" loading={busy} disabled={!chosen.length}><Download size={16} /> Download {chosen.length === 1 ? "1 certificate" : `${chosen.length} certificates`}</Button>
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
