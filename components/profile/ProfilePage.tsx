"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FolderOpen, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Logo } from "@/components/editor/Logo";
import editor from "@/components/editor/editor.module.css";
import { useAccounts } from "@/components/useAccounts";
import { accountStore } from "@/lib/mail/accountStore";
import { outbox } from "@/lib/mail/outbox";
import styles from "./profile.module.css";

const never = () => () => {};

/** Who the emails come from and where copies go: signing in, the sender name, and Google Drive. */
export default function ProfilePage() {
  const router = useRouter();
  const { mailers, accounts, active, signing } = useAccounts();
  // Accounts live on this device, so the page waits for the browser before showing them.
  const ready = useSyncExternalStore(never, () => true, () => false);
  const going = useSyncExternalStore(outbox.subscribe, outbox.running, () => false);
  const [notice, setNotice] = useState("");
  const busy = !!signing || going;
  const provider = active && mailers.find((m) => m.id === active.provider);

  const run = async (task: Promise<string>) => {
    setNotice("");
    const error = await task;
    if (error) setNotice(error);
  };
  const back = () => { if (window.history.length > 1) router.back(); else router.push("/editor"); };
  const label = (id: string) => mailers.find((m) => m.id === id)?.label ?? id;

  const signInButtons = (
    <div className={styles.providers}>
      {mailers.map((m) => (
        <Button key={m.id} type="button" variant={accounts.length ? "secondary" : "primary"} loading={signing === m.id} disabled={busy} onClick={() => run(accountStore.signIn(m))}>
          {m.id === "practice" ? m.label : `${accounts.length ? "Add a" : "Sign in with"} ${m.label}${accounts.length ? " account" : ""}`}
        </Button>
      ))}
    </div>
  );

  return (
    <div className={editor.sheetPage}>
      <header className={editor.header}>
        <h1><Link href="/" aria-label="certipie home" className={editor.home}><Logo /></Link></h1>
        <div className={editor.actions}>
          <Button variant="secondary" size="sm" onClick={back}><ArrowLeft size={16} /> Back</Button>
        </div>
      </header>
      <main className={styles.page}>
        {!ready ? <p className={editor.generateEmpty} role="status">Getting your profile…</p> : (
          <>
            <div className={styles.head}>
              <h2>{accounts.length ? "Profile" : "Sign in"}</h2>
              <p>{accounts.length ? "Who your emails come from, and where copies of the certificates go. This is kept on this device." : "Sign in to the account your certificates should be emailed from. It happens in Google's or Microsoft's own window, and your files go straight from this browser to them, never through us."}</p>
            </div>
            {notice && <p className={editor.notice} role="status">{notice}</p>}
            {going && <p className={editor.note}>Emails are going out. Accounts are locked until they finish.</p>}

            {accounts.length > 0 && (
              <section className={styles.section}>
                <h3>Accounts</h3>
                <ul className={styles.list}>
                  {accounts.map((a) => {
                    const here = a.key === active?.key;
                    const status = signing === `${a.provider}:${a.address}` ? "Signing in…" : !a.available ? "Not set up on this site" : a.live ? "Signed in" : "Signed out";
                    return (
                      <li key={a.key} data-active={here || undefined}>
                        <span className={editor.avatar} aria-hidden="true">{(a.senderName || a.address).charAt(0).toUpperCase()}</span>
                        <span className={editor.accountText}>
                          <strong>{a.senderName || a.address}{here && <em> · used for emails</em>}</strong>
                          <small>{a.address} · {label(a.provider)} · {status}</small>
                        </span>
                        <span className={styles.rowActions}>
                          {!here && a.available && <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => run(accountStore.use(a.key))}>Use</Button>}
                          {here && !a.live && a.available && <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => run(accountStore.use(a.key))}>Sign in again</Button>}
                          {a.live && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => accountStore.signOut(a.key)}><LogOut size={14} /> Sign out</Button>}
                          <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${a.address}`} disabled={busy} onClick={() => accountStore.remove(a.key)}><Trash2 size={14} /></Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {active && (
              <section className={styles.section}>
                <h3>Sender</h3>
                <Input label="Sender name" value={active.senderName} onChange={(e) => accountStore.change(active.key, { senderName: e.target.value })} disabled={going}
                  description={`People see ${active.senderName.trim() ? `"${active.senderName.trim()}" next to ` : ""}${active.address}. It is saved for this account.`} />
              </section>
            )}

            {active && provider?.drive && (
              <section className={styles.section}>
                <h3>Google Drive</h3>
                <p className={editor.note}>Keep a copy of every certificate you email. This app can only see the folder you pick and the files it makes, not the rest of your Drive.</p>
                {!active.live ? (
                  <p className={editor.note}>Sign in again to change these.</p>
                ) : (
                  <>
                    <SegmentedControl label="Save each emailed certificate to Google Drive" fullWidth value={active.saveCopies ? "drive" : "off"}
                      onValueChange={(v) => { if (!busy) void run(accountStore.setSaveCopies(active.key, v === "drive")); }}
                      options={[{ value: "off", label: "Don't save" }, { value: "drive", label: "Save to Google Drive" }]} />
                    {active.saveCopies && (
                      <>
                        {!active.driveLive && (
                          <div className={styles.inline}>
                            <p className={editor.note}>Drive is not connected in this tab.</p>
                            <Button type="button" size="sm" variant="secondary" loading={signing === `drive:${active.key}`} disabled={busy} onClick={() => run(accountStore.connectDrive(active.key).then((r) => r.error))}>Connect Google Drive</Button>
                          </div>
                        )}
                        <div className={editor.folderRow}>
                          <span className={editor.folderName}><FolderOpen size={16} aria-hidden="true" /><span><small>Save into</small><strong>{active.folder?.name ?? "My Drive"}</strong></span></span>
                          {provider.drive.canPick && <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => run(accountStore.chooseFolder(active.key))}>{active.folder ? "Change folder" : "Choose folder"}</Button>}
                          {active.folder && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => accountStore.change(active.key, { folder: undefined })}>Use My Drive</Button>}
                        </div>
                        <p className={editor.note}>Each send makes its own subfolder inside it, with every certificate and a results list.</p>
                      </>
                    )}
                  </>
                )}
              </section>
            )}

            <section className={styles.section}>
              <h3>{accounts.length ? "Add another account" : "Choose where to sign in"}</h3>
              {mailers.length ? signInButtons : <p className={editor.note}>Email sending has not been set up on this site yet. The owner adds a Google or Microsoft client ID to turn it on.</p>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
