import { accountKey, adjust, choose, defaultSenderName, driveKey, forget, readKey, readSessions, readStore, remember, writeSession, writeStore, type Account, type Session, type Store } from "./accounts.ts";
import { providers } from "./providers.ts";
import type { Mailer } from "./types.ts";

/**
 * The accounts that emails are sent from, kept outside any page so the profile page, the Generate page and the editor all agree.
 * Accounts and their settings are remembered on this device. Sign-in passes live in this tab's session storage only.
 */
export interface Snapshot {
  store: Store;
  sessions: Record<string, Session>;
  /** What is being signed in right now: a provider, "provider:address", or "drive:key". Empty when idle. */
  signing: string;
}

const EMPTY: Snapshot = { store: { accounts: [], active: "" }, sessions: {}, signing: "" };
let state: Snapshot | undefined;
let ways: Mailer[] | undefined;
const listeners = new Set<() => void>();

const keep = (change: () => void) => { try { change(); } catch { /* Storage can be unavailable in private windows. */ } };
const load = (): Snapshot => {
  let store = EMPTY.store;
  let sessions: Snapshot["sessions"] = {};
  keep(() => { store = readStore(localStorage); });
  keep(() => { sessions = readSessions(sessionStorage, Date.now()); });
  return { store, sessions, signing: "" };
};
const current = () => (typeof window === "undefined" ? EMPTY : (state ??= load()));
const set = (patch: Partial<Snapshot>) => {
  state = { ...current(), ...patch };
  listeners.forEach((l) => l());
};
const saveStore = (store: Store) => { keep(() => writeStore(localStorage, store)); set({ store }); };
const saveSession = (key: string, session: Session | null) => {
  keep(() => writeSession(sessionStorage, key, session, Date.now()));
  const sessions = { ...current().sessions };
  if (session) sessions[key] = session;
  else delete sessions[key];
  set({ sessions });
};
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export const accountStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  snapshot: current,
  server: () => EMPTY,
  /** The ways to sign in that this site is set up for. */
  mailers: () => (ways ??= providers()),
  setSession: saveSession,

  /** Signs in with a provider, as a new account or to bring a remembered one back. Returns what went wrong, or nothing. */
  async signIn(mailer: Mailer, hint?: string) {
    set({ signing: hint ? `${mailer.id}:${hint}` : mailer.id });
    try {
      const profile = await mailer.signIn(hint);
      const account: Account = { provider: mailer.id, address: profile.address, name: profile.name, senderName: defaultSenderName(profile.name, profile.address) };
      saveSession(accountKey(account), { token: profile.token, expires: profile.expires });
      saveStore(remember(current().store, account));
      return "";
    } catch (e) {
      return message(e, "Sign-in failed.");
    } finally {
      set({ signing: "" });
    }
  },
  /** Makes a remembered account the one in use, signing in again first if its pass has run out. */
  async use(key: string) {
    const { store, sessions } = current();
    const account = store.accounts.find((a) => accountKey(a) === key);
    const mailer = account && accountStore.mailers().find((m) => m.id === account.provider);
    if (!account || !mailer) return "";
    if (sessions[key]) { saveStore(choose(store, key)); return ""; }
    return accountStore.signIn(mailer, account.address);
  },
  signOut(key: string) {
    const { store, sessions } = current();
    const account = store.accounts.find((a) => accountKey(a) === key);
    const mailer = account && accountStore.mailers().find((m) => m.id === account.provider);
    for (const k of [key, driveKey(key), readKey(key)]) {
      if (mailer && sessions[k]) mailer.signOut(sessions[k].token);
      saveSession(k, null);
    }
  },
  remove(key: string) {
    accountStore.signOut(key);
    saveStore(forget(current().store, key));
  },
  /** Changes what is remembered about an account: its sender name, and whether and where Drive copies go. */
  change(key: string, change: Partial<Account>) { saveStore(adjust(current().store, key, change)); },

  /** Turns saving copies to Drive on or off. Turning it on asks for permission first; if that is refused it stays off. Returns what went wrong, or nothing. */
  async setSaveCopies(key: string, on: boolean) {
    if (on && !current().sessions[driveKey(key)]) {
      const { token, error } = await accountStore.connectDrive(key);
      if (!token) return error;
    }
    accountStore.change(key, { saveCopies: on });
    return "";
  },
  /** Lets the person choose the Drive folder copies go into. Returns what went wrong, or nothing. */
  async chooseFolder(key: string) {
    const account = current().store.accounts.find((a) => accountKey(a) === key);
    const drive = account && accountStore.mailers().find((m) => m.id === account.provider)?.drive;
    if (!drive) return "This account cannot save to Drive.";
    let token = current().sessions[driveKey(key)]?.token;
    if (!token) {
      const pass = await accountStore.connectDrive(key);
      if (!pass.token) return pass.error;
      token = pass.token;
    }
    try {
      const chosen = await drive.pickFolder(token);
      if (chosen) accountStore.change(key, { folder: { id: chosen.id, name: chosen.name } });
      return "";
    } catch (e) {
      return message(e, "The folder picker could not open.");
    }
  },

  /** Asks for permission to save files to the account's Drive, and keeps the short-lived pass. */
  async connectDrive(key: string, access: "files" | "read" = "files"): Promise<{ token: string; error: string }> {
    const { store } = current();
    const account = store.accounts.find((a) => accountKey(a) === key);
    const drive = account && accountStore.mailers().find((m) => m.id === account.provider)?.drive;
    if (!account || !drive) return { token: "", error: "This account cannot save to Drive." };
    set({ signing: `drive:${key}` });
    try {
      const pass = await drive.connect(account.address, access);
      saveSession(access === "read" ? readKey(key) : driveKey(key), { token: pass.token, expires: pass.expires });
      return { token: pass.token, error: "" };
    } catch (e) {
      return { token: "", error: message(e, "Google Drive could not be connected.") };
    } finally {
      set({ signing: "" });
    }
  },
};
