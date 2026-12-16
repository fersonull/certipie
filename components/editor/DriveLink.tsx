"use client";

import { useState } from "react";
import { Cloud } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import type { LinkResult } from "./useDriveImport";
import styles from "./editor.module.css";

/** Paste a Google Drive link instead of choosing a file from this computer. */
export function DriveLink({ kind, onLink }: { kind: "design" | "data"; onLink: (kind: "design" | "data", text: string, allowRead: boolean) => Promise<LinkResult> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<LinkResult>({});

  const go = async (allowRead: boolean) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setState({});
    const out = await onLink(kind, text, allowRead);
    setBusy(false);
    if (out.error || out.needsAccess) setState(out);
    else { setOpen(false); setText(""); }
  };
  const cancel = () => { setOpen(false); setText(""); setState({}); };

  if (!open) return <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Cloud size={14} /> Or paste a Google Drive link</Button>;
  return (
    <div className={styles.driveLink}>
      <Input label="Google Drive link" value={text} placeholder="https://drive.google.com/file/d/…" autoFocus disabled={busy}
        onChange={(e) => { setText(e.target.value); setState({}); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void go(false); } if (e.key === "Escape") cancel(); }}
        error={state.error} description={state.needsAccess ? undefined : "Share the file with “Anyone with the link” first."} />
      {state.needsAccess && <p className={styles.note}>That file is private. To open it, certipie. needs read-only access to your Google Drive. It is asked for only now, and nothing in your Drive is changed.</p>}
      <div className={styles.pair}>
        <Button size="sm" loading={busy} disabled={!text.trim()} onClick={() => void go(state.needsAccess === true)}>{state.needsAccess ? "Allow read-only access" : "Get file"}</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={cancel}>Cancel</Button>
      </div>
    </div>
  );
}
