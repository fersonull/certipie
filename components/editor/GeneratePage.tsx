"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { ToastStack, ToastStackProvider, useToastStack } from "@/components/arc/toast-stack/toast-stack";
import type { FontInfo } from "@/lib/fonts";
import { buildPdf } from "@/lib/pdf";
import { findProblem } from "@/lib/problem";
import { pdfName, plan, typeValues } from "@/lib/templates";
import { loadFonts, loadWork, saveFileName, type Work } from "@/lib/work";
import type { Family } from "@/lib/fonts";
import { GenerateView, type ReviewPage } from "./GenerateView";
import { Logo } from "./Logo";
import styles from "./editor.module.css";

interface Ready {
  work: Work;
  fonts: Map<string, FontInfo>;
  families: Family[];
  headers: string[];
  column: string;
  pages: ReviewPage[];
  skipped: { name: string; reason: string }[];
}
/** `visit` changes every time the page is opened, so what was chosen on an earlier visit is never carried over. */
type State = { status: "loading" } | { status: "empty"; reason: string } | ({ status: "ready"; visit: number } & Ready);

const failure = (error: unknown) => {
  console.warn(error);
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
};

/** Turns the saved work into the certificates to make, or says what is missing. */
async function prepare(visit: number): Promise<State> {
  const work = await loadWork();
  const { data } = work;
  if (!Object.keys(work.designs).length) return { status: "empty", reason: "There is no certificate design yet." };
  if (!data) return { status: "empty", reason: "There is no spreadsheet yet." };
  const headers = data.headers;
  const column = headers.includes(work.column) ? work.column : "";
  const planned = plan(data.rows, column, work.slots, headers, (key) => !!work.designs[key]);
  if (!planned.pages.length) return { status: "empty", reason: "No row has a design to go with it." };
  const person = headers.find((h) => /name/i.test(h)) ?? headers[0];
  const pages: ReviewPage[] = planned.pages.map((p) => ({
    design: work.designs[p.slot], tags: work.slots[p.slot] ?? [], row: p.row, slot: p.slot,
    name: p.row[person] || "(no name)", type: column ? p.row[column] : "",
  }));
  const skipped = planned.skipped.map((x) => ({ name: x.row[person], reason: x.reason }));
  const { fonts, families } = await loadFonts(work.slots, work.ownFonts);
  return { status: "ready", visit, work, fonts, families, headers, column, pages, skipped };
}

export default function GeneratePage() {
  return (
    <ToastStackProvider>
      <Screen />
      <ToastStack />
    </ToastStackProvider>
  );
}

function Screen() {
  const { toast, update, dismiss } = useToastStack();
  const [state, setState] = useState<State>({ status: "loading" });
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const sending = useRef(false);

  // Leaving this page keeps it in memory, so the work is read again each time it is shown, not once.
  useEffect(() => {
    let current = true;
    queueMicrotask(() => current && setState({ status: "loading" }));
    prepare(Date.now())
      .then((next) => {
        if (!current) return;
        setState(next);
        if (next.status === "ready") setFileName(next.work.fileName);
      })
      .catch((e) => current && setState({ status: "empty", reason: failure(e) }));
    return () => { current = false; };
  }, []);

  const onError = useCallback((error: unknown) => toast({ id: failure(error), type: "error", title: failure(error) }), [toast]);
  const onSending = useCallback((now: boolean) => { sending.current = now; }, []);
  const rename = (name: string) => { setFileName(name); saveFileName(name); };

  // A reload or closing the tab would stop emails that are still going out.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (sending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);

  const leave = (e?: React.MouseEvent) => {
    if (sending.current && !window.confirm("Emails are still being sent. Stop and leave?")) { e?.preventDefault(); return false; }
    return true;
  };
  const back = () => { if (leave()) router.push("/editor"); };

  const download = async (pages: ReviewPage[]) => {
    if (state.status !== "ready") return;
    const { work, fonts, families, headers, column } = state;
    const found = findProblem(pages.map((p) => ({ row: p.row, slot: p.slot })), { tags: work.slots, headers, fonts, families, column, values: column ? typeValues(work.data!.rows, column) : [] });
    if (found) return onError(new Error(found));
    setBusy(true);
    toast({ id: "progress", type: "loading", title: "Making certificates", description: `0 of ${pages.length}` });
    try {
      const bytes = await buildPdf(pages, headers, fonts, (done) => update("progress", { description: `${done} of ${pages.length}` }));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: pdfName(fileName) });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      update("progress", { type: "success", title: `${pdfName(fileName)} downloaded`, description: pages.length === 1 ? "1 certificate" : `${pages.length} certificates` });
    } catch (e) {
      dismiss("progress");
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.sheetPage}>
      <header className={styles.header}>
        <h1><Link href="/" aria-label="certipie home" className={styles.home} onClick={leave}><Logo /></Link></h1>
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" onClick={back}><ArrowLeft size={16} /> Back to the editor</Button>
        </div>
      </header>
      <main className={styles.generate}>
        <div className={styles.generateHead}>
          <h2>Generate certificates</h2>
          <p>Choose the rows, check any of them, then download one PDF or email each person their own.</p>
        </div>
        {state.status === "ready" ? (
          <GenerateView key={state.visit} pages={state.pages} skipped={state.skipped} headers={state.headers} fonts={state.fonts} busy={busy} fileName={fileName} onFileName={rename} onDownload={download} onSending={onSending} onError={onError} />
        ) : state.status === "empty" ? (
          <div className={styles.generateEmpty}>
            <p>{state.reason} Set it up in the editor first.</p>
            <Button onClick={back}><ArrowLeft size={16} /> Back to the editor</Button>
          </div>
        ) : (
          <p className={styles.generateEmpty} role="status">Getting your certificates ready…</p>
        )}
      </main>
    </div>
  );
}
