/**
 * Remembered sender accounts, and their sign-in for this browser tab.
 * An account (address, name, sender name) is remembered on this device. Its access token lives only in the
 * tab's session storage, so it survives a refresh and is gone when the tab closes or the token runs out.
 */
export interface Account {
  provider: string;
  address: string;
  /** The name on the provider's account. */
  name: string;
  /** The name recipients see beside the address. */
  senderName: string;
  /** Whether to also save each emailed certificate to this account's Google Drive. */
  saveCopies?: boolean;
  /** The Drive folder the copies go into. Not reachable by another account, so it belongs to this one. */
  folder?: { id: string; name: string };
}
export interface Store { accounts: Account[]; active: string }
export interface Session { token: string; expires: number }
type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const ACCOUNTS_KEY = "certi.accounts.v1";
export const SESSIONS_KEY = "certi.session.v1";
/** A token this close to running out is not worth starting a batch with. */
const MARGIN = 60_000;

/** Where a signed-in account's pass for saving to Drive is kept, beside its pass for sending. */
export const driveKey = (key: string) => `${key}#drive`;

/** Where a pass to read files from Drive is kept. It is asked for only to open a private file from a link. */
export const readKey = (key: string) => `${key}#read`;

export const accountKey = (account: Pick<Account, "provider" | "address">) => `${account.provider}:${account.address.trim().toLowerCase()}`;

const parse = <T>(text: string | null, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

export function readStore(storage: Reader): Store {
  const saved = parse<Partial<Store>>(storage.getItem(ACCOUNTS_KEY), {});
  const accounts = (Array.isArray(saved.accounts) ? saved.accounts : []).filter((a) => a && typeof a.provider === "string" && typeof a.address === "string")
    .map((a): Account => ({
      provider: a.provider, address: a.address, name: String(a.name ?? ""), senderName: String(a.senderName ?? a.name ?? ""),
      ...(a.saveCopies === true ? { saveCopies: true } : {}),
      ...(a.folder && typeof a.folder.id === "string" && typeof a.folder.name === "string" ? { folder: { id: a.folder.id, name: a.folder.name } } : {}),
    }));
  const active = accounts.some((a) => accountKey(a) === saved.active) ? String(saved.active) : "";
  return { accounts, active };
}
export const writeStore = (storage: Writer, store: Store) => storage.setItem(ACCOUNTS_KEY, JSON.stringify(store));

/** Adds an account, or refreshes the name of one already there. The sender name and Drive choices already made are kept. */
export function remember(store: Store, account: Account): Store {
  const key = accountKey(account);
  const known = store.accounts.find((a) => accountKey(a) === key);
  const next = known ? { ...account, senderName: known.senderName || account.senderName, saveCopies: known.saveCopies, folder: known.folder } : account;
  return { accounts: known ? store.accounts.map((a) => (accountKey(a) === key ? next : a)) : [...store.accounts, next], active: key };
}
export function forget(store: Store, key: string): Store {
  const accounts = store.accounts.filter((a) => accountKey(a) !== key);
  return { accounts, active: store.active === key ? "" : store.active };
}
export const rename = (store: Store, key: string, senderName: string): Store => ({ ...store, accounts: store.accounts.map((a) => (accountKey(a) === key ? { ...a, senderName } : a)) });
/** Changes settings of one account. */
export const adjust = (store: Store, key: string, change: Partial<Account>): Store => ({ ...store, accounts: store.accounts.map((a) => (accountKey(a) === key ? { ...a, ...change } : a)) });
export const choose = (store: Store, key: string): Store => (store.accounts.some((a) => accountKey(a) === key) ? { ...store, active: key } : store);

export function readSessions(storage: Reader, now: number): Record<string, Session> {
  const all = parse<Record<string, Session>>(storage.getItem(SESSIONS_KEY), {});
  return Object.fromEntries(Object.entries(all).filter(([, s]) => s && typeof s.token === "string" && s.token && s.expires - MARGIN > now));
}
export function writeSession(storage: Writer, key: string, session: Session | null, now: number) {
  const all = readSessions(storage, now);
  if (session) all[key] = session;
  else delete all[key];
  storage.setItem(SESSIONS_KEY, JSON.stringify(all));
}

/** A first name is a friendlier default than an address when the provider shares none. */
export const defaultSenderName = (name: string, address: string) => name.trim() || address.split("@")[0];
