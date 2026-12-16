"use client";

import { useAccounts } from "@/components/useAccounts";
import { accountStore } from "@/lib/mail/accountStore";
import { readKey } from "@/lib/mail/accounts";
import { kindOfFile, parseDriveLink, withExtension } from "@/lib/mail/drive";
import { MailError } from "@/lib/mail/types";

export interface LinkResult {
  /** The file, when it was fetched. */
  file?: File;
  error?: string;
  /** The file is private: it can be opened once the person allows read-only access. */
  needsAccess?: boolean;
}

/** Getting a design or spreadsheet from a pasted Google Drive link instead of from this computer. */
export function useDriveImport() {
  const { mailers, accounts, active } = useAccounts();
  const hasDrive = (provider: string) => !!mailers.find((m) => m.id === provider)?.drive;
  // The account in use if it works with Drive, otherwise the first one that does.
  const account = active && active.available && hasDrive(active.provider) ? active : accounts.find((a) => a.available && hasDrive(a.provider));
  const drive = account ? mailers.find((m) => m.id === account.provider)?.drive : mailers.find((m) => m.drive)?.drive;

  /**
   * Fetches what the link points to. A file shared with "anyone with the link" needs no sign-in. A private one needs read-only access,
   * which is asked for only when the person allows it (allowRead), from a click, so the browser lets the Google window open.
   */
  const fetchLink = async (kind: "design" | "data", text: string, allowRead = false): Promise<LinkResult> => {
    const link = parseDriveLink(text);
    if (!link) return { error: "That does not look like a Google Drive link. Copy it with Share, or from the address bar." };
    if (link.folder) return { error: "That link is a folder. Paste the link to the file itself." };
    if (!drive) return { error: "Google Drive is not set up on this site." };
    try {
      let token = account ? accountStore.snapshot().sessions[readKey(account.key)]?.token : undefined;
      if (!token && allowRead) {
        if (!account) return { error: "Sign in with Google on your profile first, then try again." };
        const pass = await accountStore.connectDrive(account.key, "read");
        if (!pass.token) return { error: pass.error };
        token = pass.token;
      }
      let got;
      try {
        got = await drive.fetchFile(link.id, token);
      } catch (e) {
        if (!(e instanceof MailError && e.missing)) throw e;
        if (token) return { error: "This account cannot open that file. Check that it is shared with you." };
        return account ? { needsAccess: true } : { error: "That file is private. Share it with “Anyone with the link”, or sign in with Google on your profile to open it." };
      }
      const found = kindOfFile(got.name, got.mime);
      if (!found) return { error: "That is not a design or a spreadsheet. Use a PNG, JPG or PDF, or a spreadsheet." };
      if (found !== kind) return { error: found === "data" ? "That is a spreadsheet, not a design." : "That is a design, not a spreadsheet." };
      return { file: new File([got.bytes as BlobPart], withExtension(got.name, got.mime), { type: got.mime }) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "That file could not be opened from Drive." };
    }
  };

  return { offered: !!drive, fetchLink };
}
