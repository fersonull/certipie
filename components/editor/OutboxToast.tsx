"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { outbox, type Outing } from "@/lib/mail/outbox";

const ID = "outbox";

const progress = (run: Outing) => {
  if (run.summing) return "Saving the results list…";
  const parts = [`${run.done} of ${run.total}`];
  if (run.failed) parts.push(`${run.failed} failed`);
  if (run.copy && run.kind === "emails") parts.push(`${run.copied} saved to Drive`);
  return parts.join(" · ");
};
const heading = (run: Outing) => run.kind === "copies" ? "Saving copies to Google Drive" : run.copy ? "Sending emails and saving copies" : "Sending emails";

const download = (text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "email-results.csv" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/**
 * Shows the progress of emails and Drive copies as a toast on every page, since they go out in the background.
 * It only reports; the sending carries on whether or not this is on screen.
 */
export function OutboxToast() {
  const run = useSyncExternalStore(outbox.subscribe, outbox.snapshot, () => null);
  const { toast, update } = useToastStack();
  const api = useRef({ toast, update });
  useEffect(() => { api.current = { toast, update }; });
  const shown = useRef(0);

  useEffect(() => {
    if (!run) return;
    const { toast, update } = api.current;
    if (run.status === "running") {
      const content = { title: heading(run), description: progress(run), action: { label: "Stop", onClick: () => { outbox.stop(); } } };
      // A toast that was closed stays closed while it runs; the result still appears at the end.
      if (shown.current !== run.id) { shown.current = run.id; toast({ id: ID, type: "loading", ...content }); }
      else update(ID, { type: "loading", ...content });
      return;
    }
    shown.current = run.id;
    toast({
      id: ID,
      type: run.status === "failed" ? "error" : run.attention || run.status === "stopped" ? "warning" : "success",
      title: run.title,
      description: run.description,
      action: run.csv ? { label: "Results as CSV", onClick: () => download(run.csv!) } : undefined,
      duration: 12_000,
    });
  }, [run]);

  // Reloading or closing the tab would stop what is still going out.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (outbox.running()) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);

  return null;
}
