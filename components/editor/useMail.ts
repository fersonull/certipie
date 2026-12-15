"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAccounts } from "@/components/useAccounts";
import type { FontInfo } from "@/lib/fonts";
import { driveKey } from "@/lib/mail/accounts";
import { accountStore } from "@/lib/mail/accountStore";
import { folderName, resultsFileName } from "@/lib/mail/drive";
import { describe, outbox } from "@/lib/mail/outbox";
import { resultsCsv } from "@/lib/mail/results";
import { asHtml, fillHtml, toEmail, toText } from "@/lib/mail/rich";
import { sendAll } from "@/lib/mail/send";
import { attachmentName, defaultMessage, fill, findEmailColumn, isEmail, oneLine, unknownFields } from "@/lib/mail/template";
import { MailError, type Drive, type Folder, type Job, type Result } from "@/lib/mail/types";
import { buildPdf } from "@/lib/pdf";
import type { ReviewPage } from "./GenerateView";

export const MAIL_STORE = "certi.mail.v1";

interface Saved { subject?: string; body?: string; column?: string; subfolder?: string }
const readSaved = (): Saved => {
  try { return JSON.parse(localStorage.getItem(MAIL_STORE) ?? "{}"); } catch { return {}; }
};

/** Everything the Email tab needs: what is said, to whom, and how far the sending has got. Who it is sent as is kept on the profile page. */
export function useMail(pages: ReviewPage[], headers: string[], fonts: Map<string, FontInfo>, fileName: string, onError: (error: unknown) => void) {
  const { mailers, accounts, active, mailer, token, driveToken, signing } = useAccounts();
  const [saved] = useState(readSaved);
  const [notice, setNotice] = useState("");
  const [column, setColumn] = useState(() => (saved.column && headers.includes(saved.column) ? saved.column : findEmailColumn(headers)));
  const [subject, setSubject] = useState(saved.subject ?? defaultMessage(headers).subject);
  // Text saved before formatting existed is turned into paragraphs.
  const [body, setBody] = useState(() => asHtml(saved.body ?? defaultMessage(headers).body));
  const [results, setResults] = useState<Map<number, Result>>(new Map());
  const resultsRef = useRef(results);
  const [subfolder, setSubfolder] = useState(typeof saved.subfolder === "string" ? saved.subfolder : "");
  const [made, setMade] = useState<(Folder & { owner: string }) | null>(null);
  const [copying, setCopying] = useState(false);
  // The folder made for this send is kept so retries and late copies land in the same place.
  const folderRef = useRef<(Folder & { owner: string }) | null>(null);
  const making = useRef<Promise<Folder> | null>(null);
  const [working, setWorking] = useState(false);
  // Sending carries on after leaving the page, so a page opened later must know something is still going out.
  const going = useSyncExternalStore(outbox.subscribe, outbox.running, () => false);
  const progress = useSyncExternalStore(outbox.subscribe, outbox.snapshot, () => null);
  const sending = working || going;

  useEffect(() => {
    localStorage.setItem(MAIL_STORE, JSON.stringify({ subject, body, column, subfolder }));
  }, [subject, body, column, subfolder]);

  const activeKey = active?.key ?? "";
  const address = active?.address ?? "";
  const senderName = active?.senderName ?? "";
  const driveOn = active?.saveCopies === true;
  const parent = active?.folder ?? null;
  const saving = driveOn && !!mailer?.drive;
  const connecting = signing === `drive:${activeKey}`;
  const autoFolder = folderName(fileName, new Date());
  // A folder made while another account was in use is not this account's.
  const folder = made && made.owner === activeKey ? made : null;

  const putResult = (r: Result) => {
    resultsRef.current = new Map(resultsRef.current).set(r.id, r);
    setResults(resultsRef.current);
  };
  const dropFolder = () => { folderRef.current = null; making.current = null; setMade(null); };
  const setSession = accountStore.setSession;

  /** Asks Google for permission to save files, and keeps the short-lived pass for this tab. Returns the pass, or nothing. */
  const connectDrive = async () => {
    if (!mailer?.drive || !active || connecting) return "";
    setNotice("");
    const { token: pass, error } = await accountStore.connectDrive(active.key);
    if (error) setNotice(error);
    return pass;
  };
  /** Turning saving on asks for permission first; if that is refused it stays off. */
  const turnDrive = async (on: boolean) => {
    if (!active) return;
    setNotice("");
    const error = await accountStore.setSaveCopies(active.key, on);
    if (error) setNotice(error);
  };
  const setParent = (next: Folder | null) => {
    if (active) accountStore.change(active.key, { folder: next ? { id: next.id, name: next.name } : undefined });
    dropFolder();
  };
  const pickFolder = async () => {
    if (!active) return;
    setNotice("");
    const error = await accountStore.chooseFolder(active.key);
    if (error) setNotice(error);
    else dropFolder();
  };
  /** The folder for this send, made once, inside the chosen folder or at the top of Drive. A folder that cannot be reached is reported and forgotten. */
  const ensureFolder = (drive: Drive, pass: string) => {
    if (folderRef.current && folderRef.current.owner === activeKey) return Promise.resolve(folderRef.current);
    making.current ??= (async () => {
      try {
        const created = { ...(await drive.createFolder(subfolder.trim() || autoFolder, pass, parent?.id)), owner: activeKey };
        folderRef.current = created;
        setMade(created);
        return created;
      } catch (e) {
        if (e instanceof MailError && e.missing) { setParent(null); setNotice("That Drive folder can no longer be reached. Choose a folder again, then save the missing copies."); }
        throw e;
      }
    })();
    return making.current;
  };
  const upload = async (drive: Drive, pass: string, attachment: { name: string; bytes: Uint8Array }) => {
    try {
      await drive.upload({ name: attachment.name, mime: "application/pdf", bytes: attachment.bytes }, (await ensureFolder(drive, pass)).id, pass);
    } catch (e) {
      // A pass that ran out is dropped, so the screen asks to connect again instead of failing every later copy.
      if (e instanceof MailError && e.expired) setSession(driveKey(activeKey), null);
      throw e;
    }
  };

  const recipients = useMemo(() => pages.map((page, id) => ({ id, page, to: (page.row[column] ?? "").trim() })), [pages, column]);
  const valid = recipients.filter((r) => isEmail(r.to));
  const invalid = recipients.filter((r) => !isEmail(r.to));
  const unknown = unknownFields([subject, toText(body)], headers);

  const from = { name: senderName, address };
  const message = async (r: (typeof recipients)[number], to = r.to) => {
    const html = fillHtml(body, r.page.row, headers);
    return {
      from,
      to,
      subject: oneLine(fill(subject, r.page.row, headers)),
      text: toText(html),
      html: toEmail(html),
      attachment: { name: attachmentName(fileName, r.page.name), bytes: await buildPdf([r.page], headers, fonts) },
    };
  };
  const preview = valid[0] && {
    from: senderName.trim() ? `${senderName.trim()} <${address || "you@example.com"}>` : address || "you@example.com",
    to: valid[0].to, subject: oneLine(fill(subject, valid[0].page.row, headers)), html: fillHtml(body, valid[0].page.row, headers), file: attachmentName(fileName, valid[0].page.name),
  };

  const run = async (jobs: Job[]) => {
    if (!mailer || sending || !jobs.length) return;
    if (driveOn && mailer.drive && !driveToken) {
      setNotice("Connect Google Drive first, or turn off saving copies.");
      return;
    }
    const drive = saving ? mailer.drive : undefined;
    making.current = null;
    const control = new AbortController();
    const handle = outbox.begin({ kind: "emails", total: jobs.length, copy: !!drive, stop: () => control.abort() });
    const tally = () => {
      let sent = 0, failed = 0, copied = 0;
      for (const j of jobs) {
        const r = resultsRef.current.get(j.id);
        if (r?.status === "sent") { sent += 1; if (r.saved === "yes") copied += 1; } else if (r?.status === "failed") failed += 1;
      }
      return { done: sent + failed, sent, failed, copied };
    };
    setWorking(true);
    setNotice("");
    const cleared = new Map(resultsRef.current);
    for (const j of jobs) cleared.delete(j.id);
    resultsRef.current = cleared;
    setResults(cleared);
    try {
      const outcome = await sendAll(mailer, token, jobs, {
        signal: control.signal,
        afterSend: drive ? (message) => upload(drive, driveToken, message.attachment) : undefined,
        onResult: (r) => { putResult(r); handle.update(tally()); },
      });
      if (drive && folderRef.current) { handle.update({ summing: true }); await saveSummary(drive, driveToken); }
      if (outcome === "expired") { setSession(activeKey, null); setNotice("Your sign-in ran out. Sign in again, then retry the ones that failed."); }
      if (outcome === "cancelled") setNotice("Stopped. The rest were not sent.");
      const t = tally();
      const notSaved = drive ? t.sent - t.copied : 0;
      handle.finish({
        status: outcome === "cancelled" ? "stopped" : outcome === "expired" ? "failed" : "done",
        title: outcome === "expired" ? "Your sign-in ran out" : outcome === "cancelled" ? "Sending stopped" : `${t.sent} ${t.sent === 1 ? "email" : "emails"} sent`,
        description: outcome === "expired" ? `${t.sent} sent. Sign in again, then retry the rest.` : outcome === "cancelled" ? `${t.sent} of ${jobs.length} sent.` : describe([[t.failed, "failed"], [drive ? t.copied : 0, "saved to Drive"], [notSaved, "not saved to Drive"]]) || "Everything went out.",
        attention: t.failed > 0 || notSaved > 0,
        csv: csvText(),
      });
    } catch (e) {
      handle.finish({ status: "failed", title: "Sending stopped by an error", description: e instanceof Error ? e.message : "Something went wrong.", attention: true, csv: csvText() });
      onError(e);
    } finally {
      setWorking(false);
    }
  };

  /** The list of who got what, filed beside the certificates. A failure here is told, never hidden. */
  const saveSummary = async (drive: Drive, pass: string) => {
    try {
      await drive.upload({ name: resultsFileName(new Date()), mime: "text/csv", bytes: new TextEncoder().encode(`\ufeff${csvText()}`) }, folderRef.current!.id, pass);
    } catch (e) {
      setNotice(`The results file could not be saved to Drive: ${e instanceof Error ? e.message : "unknown error"}`);
    }
  };
  /** Files the certificates that were emailed but did not reach Drive, in the folder already made for this send. */
  const saveMissing = async () => {
    const drive = mailer?.drive;
    if (!drive || !driveToken || sending || copying) return;
    const todo = recipients.filter((r) => resultsRef.current.get(r.id)?.status === "sent" && resultsRef.current.get(r.id)?.saved !== "yes");
    if (!todo.length) return;
    const control = new AbortController();
    const handle = outbox.begin({ kind: "copies", total: todo.length, copy: true, stop: () => control.abort() });
    let done = 0, saved = 0;
    making.current = null;
    setCopying(true);
    setWorking(true);
    setNotice("");
    try {
      for (const r of todo) {
        if (control.signal.aborted) { setNotice("Stopped. The rest were not saved."); break; }
        const before = resultsRef.current.get(r.id)!;
        try {
          await upload(drive, driveToken, (await message(r)).attachment);
          putResult({ ...before, saved: "yes", saveError: undefined });
          saved += 1;
        } catch (e) {
          putResult({ ...before, saved: "no", saveError: e instanceof Error ? e.message : "Not saved." });
          if (e instanceof MailError && (e.expired || e.missing)) { done += 1; handle.update({ done, copied: saved }); break; }
        }
        done += 1;
        handle.update({ done, copied: saved });
      }
      if (folderRef.current) { handle.update({ summing: true }); await saveSummary(drive, driveToken); }
      handle.finish({
        status: control.signal.aborted ? "stopped" : "done",
        title: control.signal.aborted ? "Saving stopped" : `${saved} ${saved === 1 ? "copy" : "copies"} saved to Drive`,
        description: saved < todo.length ? `${todo.length - saved} not saved.` : "Everything is in your Drive.",
        attention: saved < todo.length,
        csv: csvText(),
      });
    } catch (e) {
      handle.finish({ status: "failed", title: "Saving copies stopped by an error", description: e instanceof Error ? e.message : "Something went wrong.", attention: true });
      onError(e);
    } finally {
      setCopying(false);
      setWorking(false);
    }
  };

  const job = (r: (typeof recipients)[number]): Job => ({ id: r.id, name: r.page.name, message: () => message(r) });
  const pending = valid.filter((r) => results.get(r.id)?.status !== "sent");
  const failed = recipients.filter((r) => results.get(r.id)?.status === "failed");
  const sent = recipients.filter((r) => results.get(r.id)?.status === "sent");
  const copied = sent.filter((r) => results.get(r.id)?.saved === "yes");
  const uncopied = sent.filter((r) => results.get(r.id)?.saved !== "yes");
  const csvText = () => resultsCsv(recipients.map((r) => ({ name: r.page.name, to: r.to, valid: isEmail(r.to), result: resultsRef.current.get(r.id) })), [...resultsRef.current.values()].some((r) => r.saved !== undefined));

  return {
    headers, progress, mailers, mailer, accounts, active, address, senderName, notice,
    column, setColumn, subject, setSubject, body, setBody,
    recipients, valid, invalid, unknown, preview, results, sending, sent, failed, pending, copied, uncopied, copying, saveMissing,
    drive: {
      can: !!mailer?.drive,
      on: saving,
      live: !!driveToken,
      connecting,
      canPick: !!mailer?.drive?.canPick,
      parent,
      folder,
      subfolder,
      auto: autoFolder,
      set: turnDrive,
      connect: () => void connectDrive(),
      pick: pickFolder,
      useMyDrive: () => setParent(null),
      setSubfolder,
    },
    sendAll: () => run(pending.map(job)),
    retry: () => run(failed.filter((r) => isEmail(r.to)).map(job)),
    /** The first certificate, to your own address, so you can see exactly what people will get. */
    test: async () => {
      if (!mailer || !valid[0]) return;
      setWorking(true);
      setNotice("");
      try {
        await mailer.send(await message(valid[0], address), token);
        setNotice(`A test for ${valid[0].page.name} was sent to ${address}.`);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "The test could not be sent.");
      } finally {
        setWorking(false);
      }
    },
    stop: () => outbox.stop(),
    reset: () => { resultsRef.current = new Map(); setResults(resultsRef.current); dropFolder(); },
    csv: csvText,
  };
}

export type Mail = ReturnType<typeof useMail>;
