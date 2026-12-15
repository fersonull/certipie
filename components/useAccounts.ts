"use client";

import { useSyncExternalStore } from "react";
import { accountKey, driveKey } from "@/lib/mail/accounts";
import { accountStore } from "@/lib/mail/accountStore";

/** The remembered accounts, which one is in use, and whether each is signed in in this tab. */
export function useAccounts() {
  const snap = useSyncExternalStore(accountStore.subscribe, accountStore.snapshot, accountStore.server);
  const mailers = accountStore.mailers();
  const accounts = snap.store.accounts.map((a) => {
    const key = accountKey(a);
    const available = mailers.some((m) => m.id === a.provider);
    return { ...a, key, available, live: available && !!snap.sessions[key], driveLive: available && !!snap.sessions[driveKey(key)] };
  });
  const active = accounts.find((a) => a.key === snap.store.active);
  const mailer = active?.live ? mailers.find((m) => m.id === active.provider) ?? null : null;
  return {
    mailers, accounts, active, mailer,
    token: active ? snap.sessions[active.key]?.token ?? "" : "",
    driveToken: active ? snap.sessions[driveKey(active.key)]?.token ?? "" : "",
    signing: snap.signing,
  };
}
