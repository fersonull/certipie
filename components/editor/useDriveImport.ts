"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAccounts } from "@/components/useAccounts";
import { accountStore } from "@/lib/mail/accountStore";

/** Choosing a design or spreadsheet from the person's own Google Drive instead of from this computer. */
export function useDriveImport(onError: (text: string) => void) {
  const router = useRouter();
  const { mailers, accounts, active, signing } = useAccounts();
  const [busy, setBusy] = useState(false);

  const capable = (provider: string) => mailers.find((m) => m.id === provider)?.drive?.canPick === true;
  // The account in use if it can reach Drive, otherwise the first one that can.
  const account = active && active.available && capable(active.provider) ? active : accounts.find((a) => a.available && capable(a.provider));
  /**
   * Shown when an account can reach Drive, or when nobody has signed in yet and the site is set up for it (the button then leads to sign-in).
   * On the live site, an account that cannot choose files does not get a button that cannot work.
   */
  // While building the site, a signed-in Google account still gets the button when the picker is not set up, and clicking it says what is missing.
  const unfinished = process.env.NODE_ENV !== "production" && accounts.some((a) => a.available && mailers.find((m) => m.id === a.provider)?.drive);
  const offered = !!account || unfinished || (accounts.length === 0 && mailers.some((m) => m.drive?.canPick));

  /** Opens Drive's file picker and returns the chosen file, or nothing if it was closed or failed. */
  const pick = async (kind: "design" | "data"): Promise<File | null> => {
    if (busy) return null;
    if (!account && unfinished) {
      onError("Choosing from Drive needs a Google API key and project number. Add NEXT_PUBLIC_GOOGLE_API_KEY and NEXT_PUBLIC_GOOGLE_APP_ID, turn on the Picker API in Google Cloud, then restart the dev server.");
      return null;
    }
    if (!account) {
      onError("Sign in with Google on your profile first, then choose from Drive.");
      router.push("/profile");
      return null;
    }
    const drive = mailers.find((m) => m.id === account.provider)?.drive;
    if (!drive) return null;
    setBusy(true);
    try {
      let token = accountStore.snapshot().sessions[`${account.key}#drive`]?.token;
      if (!token) {
        const pass = await accountStore.connectDrive(account.key);
        if (!pass.token) { if (pass.error) onError(pass.error); return null; }
        token = pass.token;
      }
      const chosen = await drive.pickFile(token, kind);
      if (!chosen) return null;
      const file = await drive.download(chosen, token);
      return new File([file.bytes as BlobPart], file.name, { type: file.mime });
    } catch (e) {
      onError(e instanceof Error ? e.message : "That file could not be opened from Drive.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  return { offered, busy: busy || signing.startsWith("drive:"), pick };
}
