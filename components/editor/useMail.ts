"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FontInfo } from "@/lib/fonts";
import { providers } from "@/lib/mail/providers";
import { sendAll } from "@/lib/mail/send";
import { asHtml, fillHtml, toEmail, toText } from "@/lib/mail/rich";
import { attachmentName, defaultMessage, fill, findEmailColumn, isEmail, oneLine, unknownFields } from "@/lib/mail/template";
import type { Job, Mailer, Result } from "@/lib/mail/types";
import { buildPdf } from "@/lib/pdf";
import type { ReviewPage } from "./GenerateView";

export const MAIL_STORE = "certi.mail.v1";

interface Saved { subject?: string; body?: string; column?: string }
const readSaved = (): Saved => {
  try { return JSON.parse(localStorage.getItem(MAIL_STORE) ?? "{}"); } catch { return {}; }
};

/** Everything the Email tab needs: who it is sent as, what is said, and how far the sending has got. */
export function useMail(pages: ReviewPage[], headers: string[], fonts: Map<string, FontInfo>, fileName: string, onError: (error: unknown) => void) {
  const [mailers] = useState<Mailer[]>(() => providers());
  const [saved] = useState(readSaved);
  const [mailer, setMailer] = useState<Mailer | null>(null);
  const [address, setAddress] = useState("");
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
  // Closing the window ends the sending, and signs out.
  useEffect(() => () => { stop.current?.abort(); }, []);
  const active = useRef<Mailer | null>(null);
  useEffect(() => { active.current = mailer; }, [mailer]);
  useEffect(() => () => active.current?.signOut(), []);

  const recipients = useMemo(() => pages.map((page, id) => ({ id, page, to: (page.row[column] ?? "").trim() })), [pages, column]);
  const valid = recipients.filter((r) => isEmail(r.to));
  const invalid = recipients.filter((r) => !isEmail(r.to));
  const unknown = unknownFields([subject, toText(body)], headers);

  const message = async (r: (typeof recipients)[number], to = r.to) => {
    const html = fillHtml(body, r.page.row, headers);
    return {
      to,
      subject: oneLine(fill(subject, r.page.row, headers)),
      text: toText(html),
      html: toEmail(html),
      attachment: { name: attachmentName(fileName, r.page.name), bytes: await buildPdf([r.page], headers, fonts) },
    };
  };
  const preview = valid[0] && { to: valid[0].to, subject: oneLine(fill(subject, valid[0].page.row, headers)), html: fillHtml(body, valid[0].page.row, headers), file: attachmentName(fileName, valid[0].page.name) };

  const signIn = async (choice: Mailer) => {
    setSigning(choice.id);
    setNotice("");
    try {
      setAddress(await choice.signIn());
      setMailer(choice);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setSigning("");
    }
  };
  const signOut = () => { mailer?.signOut(); setMailer(null); setAddress(""); };

  const run = async (jobs: Job[]) => {
    if (!mailer || sending || !jobs.length) return;
    const control = new AbortController();
    stop.current = control;
    setSending(true);
    setNotice("");
    setBatch(jobs.map((j) => j.id));
    setResults((all) => { const next = new Map(all); for (const j of jobs) next.delete(j.id); return next; });
    try {
      const outcome = await sendAll(mailer, jobs, { signal: control.signal, onResult: (r) => setResults((all) => new Map(all).set(r.id, r)) });
      if (outcome === "expired") { signOut(); setNotice("Your sign-in ran out. Sign in again, then retry the ones that failed."); }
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
    headers, batch, mailers, mailer, address, signing, notice, signIn, signOut,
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
        await mailer.send(await message(valid[0], address));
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
