"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FontInfo } from "@/lib/fonts";
import { accountKey, choose, defaultSenderName, forget, readSessions, readStore, remember, rename, writeSession, writeStore, type Account, type Session, type Store } from "@/lib/mail/accounts";
import { providers } from "@/lib/mail/providers";
import { asHtml, fillHtml, toEmail, toText } from "@/lib/mail/rich";
import { sendAll } from "@/lib/mail/send";
import { attachmentName, defaultMessage, fill, findEmailColumn, isEmail, oneLine, unknownFields } from "@/lib/mail/template";
import type { Job, Mailer, Result } from "@/lib/mail/types";
import { buildPdf } from "@/lib/pdf";
import type { ReviewPage } from "./GenerateView";

export const MAIL_STORE = "certi.mail.v1";

interface Saved { subject?: string; body?: string; column?: string }
const readSaved = (): Saved => {
  try { return JSON.parse(localStorage.getItem(MAIL_STORE) ?? "{}"); } catch { return {}; }
};
const readAccounts = (): Store => {
  try { return readStore(localStorage); } catch { return { accounts: [], active: "" }; }
};
const readLive = (): Record<string, Session> => {
  try { return readSessions(sessionStorage, Date.now()); } catch { return {}; }
};
const keep = (change: () => void) => { try { change(); } catch { /* Storage can be unavailable in private windows. */ } };

/** Everything the Email tab needs: who it is sent as, what is said, and how far the sending has got. */
export function useMail(pages: ReviewPage[], headers: string[], fonts: Map<string, FontInfo>, fileName: string, onError: (error: unknown) => void) {
  const [mailers] = useState<Mailer[]>(() => providers());
  const [saved] = useState(readSaved);
  const [store, setStore] = useState(readAccounts);
  // Signed-in accounts survive a refresh because their short-lived token is kept for this tab only.
  const [sessions, setSessions] = useState(readLive);
  const [signing, setSigning] = useState("");
  const [notice, setNotice] = useState("");
  const [column, setColumn] = useState(() => (saved.column && headers.includes(saved.column) ? saved.column : findEmailColumn(headers)));
  const [subject, setSubject] = useState(saved.subject ?? defaultMessage(headers).subject);
  // Text saved before formatting existed is turned into paragraphs.
  const [body, setBody] = useState(() => asHtml(saved.body ?? defaultMessage(headers).body));
  const [results, setResults] = useState<Map<number, Result>>(new Map());
  const [sending, setSending] = useState(false);
  const [batch, setBatch] = useState<number[]>([]);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    localStorage.setItem(MAIL_STORE, JSON.stringify({ subject, body, column }));
  }, [subject, body, column]);
  // Closing the window ends the sending.
  useEffect(() => () => { stop.current?.abort(); }, []);

  const accounts = store.accounts.map((a) => ({ ...a, key: accountKey(a), live: !!sessions[accountKey(a)] && mailers.some((m) => m.id === a.provider), available: mailers.some((m) => m.id === a.provider) }));
  const active = accounts.find((a) => a.key === store.active);
  const mailer = active?.live ? mailers.find((m) => m.id === active.provider) ?? null : null;
  const token = active ? sessions[active.key]?.token ?? "" : "";
  const address = active?.address ?? "";
  const senderName = active?.senderName ?? "";

  const commit = (next: Store) => { setStore(next); keep(() => writeStore(localStorage, next)); };
  const setSession = (key: string, session: Session | null) => {
    setSessions((all) => {
      const next = { ...all };
      if (session) next[key] = session;
      else delete next[key];
      return next;
    });
    keep(() => writeSession(sessionStorage, key, session, Date.now()));
  };

  /** Signs in with a provider, as a new account or to bring a remembered one back. */
  const signIn = async (choice: Mailer, hint?: string) => {
    setSigning(hint ? `${choice.id}:${hint}` : choice.id);
    setNotice("");
    try {
      const profile = await choice.signIn(hint);
      const account: Account = { provider: choice.id, address: profile.address, name: profile.name, senderName: defaultSenderName(profile.name, profile.address) };
      setSession(accountKey(account), { token: profile.token, expires: profile.expires });
      commit(remember(store, account));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setSigning("");
    }
  };
  /** Switches to a remembered account, signing in again if its pass has run out. */
  const use = (key: string) => {
    const account = accounts.find((a) => a.key === key);
    const provider = account && mailers.find((m) => m.id === account.provider);
    if (!account || !provider || sending) return;
    if (account.live) commit(choose(store, key));
    else void signIn(provider, account.address);
  };
  const signOut = (key = store.active) => {
    const account = accounts.find((a) => a.key === key);
    const provider = account && mailers.find((m) => m.id === account.provider);
    if (account && provider && sessions[key]) provider.signOut(sessions[key].token);
    setSession(key, null);
  };
  const remove = (key: string) => {
    signOut(key);
    commit(forget(store, key));
  };
  const setSenderName = (name: string) => { if (active) commit(rename(store, active.key, name)); };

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
    const control = new AbortController();
    stop.current = control;
    setSending(true);
    setNotice("");
    setBatch(jobs.map((j) => j.id));
    setResults((all) => { const next = new Map(all); for (const j of jobs) next.delete(j.id); return next; });
    try {
      const outcome = await sendAll(mailer, token, jobs, { signal: control.signal, onResult: (r) => setResults((all) => new Map(all).set(r.id, r)) });
      if (outcome === "expired") { setSession(store.active, null); setNotice("Your sign-in ran out. Sign in again, then retry the ones that failed."); }
      if (outcome === "cancelled") setNotice("Stopped. The rest were not sent.");
    } catch (e) {
      onError(e);
    } finally {
      setSending(false);
    }
  };

  const job = (r: (typeof recipients)[number]): Job => ({ id: r.id, name: r.page.name, message: () => message(r) });
  const pending = valid.filter((r) => results.get(r.id)?.status !== "sent");
  const failed = recipients.filter((r) => results.get(r.id)?.status === "failed");
  const sent = recipients.filter((r) => results.get(r.id)?.status === "sent");

  return {
    headers, batch, mailers, mailer, accounts, active, address, senderName, setSenderName, signing, notice, signIn, use, signOut, remove,
    column, setColumn, subject, setSubject, body, setBody,
    recipients, valid, invalid, unknown, preview, results, sending, sent, failed, pending,
    sendAll: () => run(pending.map(job)),
    retry: () => run(failed.filter((r) => isEmail(r.to)).map(job)),
    /** The first certificate, to your own address, so you can see exactly what people will get. */
    test: async () => {
      if (!mailer || !valid[0]) return;
      setSending(true);
      setNotice("");
      try {
        await mailer.send(await message(valid[0], address), token);
        setNotice(`A test for ${valid[0].page.name} was sent to ${address}.`);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "The test could not be sent.");
      } finally {
        setSending(false);
      }
    },
    stop: () => stop.current?.abort(),
    reset: () => setResults(new Map()),
    csv: () => {
      const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
      const rows = recipients.map((r) => {
        const result = results.get(r.id);
        return [r.page.name, r.to, result?.status ?? (isEmail(r.to) ? "not sent" : "no valid email"), result?.error ?? ""].map(cell).join(",");
      });
      return ["Name,Email,Status,Reason", ...rows].join("\r\n");
    },
  };
}

export type Mail = ReturnType<typeof useMail>;
