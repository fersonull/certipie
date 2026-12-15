"use client";

import { useState } from "react";
import { Download, ExternalLink, FolderOpen, LogOut, RotateCcw, Send, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Select } from "@/components/arc/select/select";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { RichText } from "./RichText";
import type { Mail } from "./useMail";
import styles from "./editor.module.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Who it is sent from, to whom, and what it says. */
export function MailFields({ mail }: { mail: Mail }) {
  const { mailers, mailer, address, signing, notice, drive } = mail;
  const done = mail.sent.length + mail.failed.length;

  const saveCsv = () => {
    const url = URL.createObjectURL(new Blob([mail.csv()], { type: "text/csv" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "email-results.csv" });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <>
      <section className={styles.block}>
        <h3 className={styles.blockTitle}>Send from</h3>
        {mail.accounts.length > 0 && (
          <ul className={styles.accounts}>
            {mail.accounts.map((a) => (
              <li key={a.key} data-active={a.key === mail.active?.key || undefined}>
                <button type="button" className={styles.accountPick} aria-pressed={a.key === mail.active?.key} disabled={mail.sending || !a.available || !!signing} onClick={() => mail.use(a.key)}>
                  <span className={styles.avatar} aria-hidden="true">{(a.senderName || a.address).charAt(0).toUpperCase()}</span>
                  <span className={styles.accountText}>
                    <strong>{a.senderName || a.address}</strong>
                    <small>{a.address} · {mailers.find((m) => m.id === a.provider)?.label ?? a.provider} · {signing === `${a.provider}:${a.address}` ? "Signing in…" : !a.available ? "Not set up on this site" : a.live ? "Signed in" : "Sign in again"}</small>
                  </span>
                </button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${a.address}`} disabled={mail.sending} onClick={() => mail.remove(a.key)}><Trash2 size={14} /></Button>
              </li>
            ))}
          </ul>
        )}
        {mailer ? (
          <>
            <Input label="Sender name" value={mail.senderName} onChange={(e) => mail.setSenderName(e.target.value)} disabled={mail.sending}
              description={`People see ${mail.senderName.trim() ? `"${mail.senderName.trim()}" next to ` : ""}${address}. It is saved for this account.`} />
            <div>
              <Button type="button" variant="ghost" size="sm" disabled={mail.sending} onClick={() => mail.signOut()}><LogOut size={14} /> Sign out of {address}</Button>
            </div>
          </>
        ) : mail.active ? (
          <p className={styles.note}>Choose {mail.active.address} above to sign in again, or add another account.</p>
        ) : null}
        {mailers.length ? (
          <div className={styles.signin}>
            {!mail.accounts.length && <p className={styles.note}>Sign in to the account the emails should come from. Your files go straight from this browser to your provider, not through us.</p>}
            {mailers.map((m) => (
              <Button key={m.id} type="button" variant="secondary" loading={signing === m.id} disabled={!!signing || mail.sending} onClick={() => mail.signIn(m)}>
                {m.id === "practice" ? m.label : mail.accounts.length ? `Add another ${m.label} account` : `Sign in with ${m.label}`}
              </Button>
            ))}
          </div>
        ) : (
          <p className={styles.note}>Email sending has not been set up on this site yet. The owner adds a Google or Microsoft client ID to turn it on.</p>
        )}
      </section>

      <section className={styles.block}>
        <h3 className={styles.blockTitle}>Send to</h3>
        <Select label="Email column" value={mail.column} onValueChange={mail.setColumn} placeholder="Choose the column" options={mail.headers.map((h) => ({ value: h, label: h }))}
          description={mail.column ? `${plural(mail.valid.length, "person", "people")} with a valid address${mail.invalid.length ? `, ${mail.invalid.length} without` : ""}.` : "Pick the column that holds the addresses."} />
        {mail.invalid.length > 0 && mail.column && (
          <details className={styles.note}>
            <summary>{plural(mail.invalid.length, "row")} will be skipped</summary>
            <ul>{mail.invalid.slice(0, 30).map((r) => <li key={r.id}>{r.page.name}: {r.to || "no address"}</li>)}{mail.invalid.length > 30 && <li>and {mail.invalid.length - 30} more</li>}</ul>
          </details>
        )}
      </section>

      <section className={styles.block}>
        <h3 className={styles.blockTitle}>Write the email</h3>
        <Input label="Subject" value={mail.subject} onChange={(e) => mail.setSubject(e.target.value)} disabled={mail.sending} />
        <RichText label="Message" value={mail.body} onChange={mail.setBody} fields={mail.headers} disabled={mail.sending}
          description="Use Field to put each person's details in. The certificate is attached as a PDF."
          error={mail.unknown.length ? `No column matches ${mail.unknown.map((u) => `{{ ${u} }}`).join(", ")}.` : undefined} />
      </section>

      {mailer?.drive && (
        <section className={styles.block}>
          <h3 className={styles.blockTitle}>Keep a copy</h3>
          <SegmentedControl label="Save each certificate to Google Drive" fullWidth value={drive.on ? "drive" : "off"}
            onValueChange={(v) => { if (!mail.sending && !drive.connecting) void drive.set(v === "drive"); }}
            options={[{ value: "off", label: "Don't save" }, { value: "drive", label: "Save to Google Drive" }]} />
          {drive.on && (
            <>
              {!drive.live && (
                <>
                  <p className={styles.note}>Google Drive is not connected in this tab. Connect it again to save copies.</p>
                  <div><Button type="button" variant="secondary" size="sm" loading={drive.connecting} disabled={mail.sending} onClick={drive.connect}>Connect Google Drive</Button></div>
                </>
              )}
              <div className={styles.folderRow}>
                <span className={styles.folderName}><FolderOpen size={16} aria-hidden="true" /><span><small>Save into</small><strong>{drive.parent?.name ?? "My Drive"}</strong></span></span>
                {drive.canPick && <Button type="button" variant="secondary" size="sm" disabled={mail.sending || drive.connecting} onClick={() => void drive.pick()}>{drive.parent ? "Change folder" : "Choose folder"}</Button>}
                {drive.parent && <Button type="button" variant="ghost" size="sm" disabled={mail.sending} onClick={drive.useMyDrive}>Use My Drive</Button>}
              </div>
              <Input label="Subfolder name" value={drive.subfolder} placeholder={drive.auto} onChange={(e) => drive.setSubfolder(e.target.value)} disabled={mail.sending}
                description="A new subfolder with this name is made for each send, with every certificate and a results list inside. This app can only see the folder you pick and what it makes, not the rest of your Drive." />
            </>
          )}
        </section>
      )}

      {(notice || done > 0) && (
        <section className={styles.block} aria-live="polite">
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          {done > 0 && (
            <div className={styles.results} role="status">
              <p><strong>{plural(mail.sent.length, "email")} sent</strong>{mail.failed.length > 0 && `, ${mail.failed.length} failed`}</p>
              {mail.failed.length > 0 && (
                <ul>{mail.failed.map((r) => <li key={r.id}><b>{r.page.name}</b> {mail.results.get(r.id)?.error}</li>)}</ul>
              )}
              {drive.on && mail.sent.length > 0 && (
                <>
                  <p>
                    <strong>{mail.copied.length} of {mail.sent.length} saved to Google Drive</strong>
                    {drive.folder?.link && <> · <a href={drive.folder.link} target="_blank" rel="noopener noreferrer">Open folder <ExternalLink size={12} aria-hidden="true" /></a></>}
                  </p>
                  {mail.uncopied.length > 0 && (
                    <ul>{mail.uncopied.map((r) => <li key={r.id}><b>{r.page.name}</b> {mail.results.get(r.id)?.saveError ?? "was not saved to Drive."}</li>)}</ul>
                  )}
                </>
              )}
              <div className={styles.pair}>
                {drive.on && mail.uncopied.length > 0 && <Button type="button" size="sm" variant="secondary" disabled={mail.sending || !drive.live} onClick={() => void mail.saveMissing()}><FolderOpen size={14} /> Save missing copies</Button>}
                {mail.failed.length > 0 && <Button type="button" size="sm" variant="secondary" disabled={mail.sending || !mailer} onClick={mail.retry}><RotateCcw size={14} /> Retry failed</Button>}
                <Button type="button" size="sm" variant="secondary" onClick={saveCsv}><Download size={14} /> Results as CSV</Button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** The first email as the person will see it. */
export function MailPreview({ mail }: { mail: Mail }) {
  if (!mail.preview) return null;
  return (
    <section className={styles.block}>
      <h3 className={styles.blockTitle}>What the first person gets</h3>
      <div className={styles.letter} aria-label="Preview of the first email">
        <dl>
          <div><dt>From</dt><dd>{mail.preview.from}</dd></div>
          <div><dt>To</dt><dd>{mail.preview.to}</dd></div>
          <div><dt>Subject</dt><dd>{mail.preview.subject}</dd></div>
          <div><dt>Attached</dt><dd>{mail.preview.file}</dd></div>
        </dl>
        <div className={styles.letterBody} dangerouslySetInnerHTML={{ __html: mail.preview.html }} />
      </div>
    </section>
  );
}

/** What to do next, at the end of the form. It scrolls with the page. */
export function MailActions({ mail }: { mail: Mail }) {
  const [asking, setAsking] = useState(false);
  const count = mail.pending.length;
  const driveReady = !mail.drive.on || mail.drive.live;
  const ready = !!mail.mailer && count > 0 && !mail.unknown.length && !!mail.subject.trim() && driveReady;
  const where = mail.drive.parent?.name ?? "My Drive";

  if (mail.sending) {
    const run = mail.progress;
    return (
      <div className={styles.handout}>
        <p className={styles.footText} role="status">{!run || run.status !== "running" ? "Working…" : run.summing ? "Saving the results list…" : run.kind === "copies" ? `Saving copies to Google Drive… ${run.done} of ${run.total}` : `Sending… ${run.done} of ${run.total}${run.copy ? ", saving a copy of each" : ""}`}</p>
        <p className={styles.footText}>It carries on in the background, so you can leave this page. Progress shows in the corner.</p>
        <Button type="button" variant="secondary" onClick={mail.stop}><Square size={14} /> Stop</Button>
      </div>
    );
  }
  if (asking) {
    return (
      <div className={styles.handout}>
        <p className={styles.footText}>This sends {plural(count, "email")} from {mail.address}{mail.drive.on && <>, and saves a copy of each in a new folder inside {where} on your Google Drive</>}. The emails cannot be unsent.</p>
        <div className={styles.footButtons}>
          <Button type="button" variant="secondary" onClick={() => setAsking(false)}>Back</Button>
          <Button type="button" onClick={() => { setAsking(false); mail.sendAll(); }}><Send size={16} /> Yes, send {count}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.handout}>
      <p className={styles.footText}>{!mail.mailer ? "Sign in to send." : !mail.column ? "Choose the email column." : mail.unknown.length ? "Fix the unknown fields first." : !driveReady ? "Connect Google Drive, or turn off saving copies." : count ? "Send yourself a test first." : "Nothing left to send."}</p>
      <div className={styles.footButtons}>
        <Button type="button" variant="secondary" disabled={!mail.mailer || !mail.valid.length || !!mail.unknown.length} onClick={mail.test}>Send test to me</Button>
        <Button type="button" disabled={!ready} onClick={() => setAsking(true)}><Send size={16} /> Send {plural(count, "email")}</Button>
      </div>
    </div>
  );
}
