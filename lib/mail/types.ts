export interface Outgoing {
  /** Who it appears to come from: the signed-in address, with the sender name chosen. */
  from: { name: string; address: string };
  to: string;
  subject: string;
  /** The same message twice: for mail apps that show only text, and the formatted one. */
  text: string;
  html: string;
  attachment: { name: string; bytes: Uint8Array };
}

/** A way of sending mail as the person who signed in. The provider holds the account; this browser holds only a short-lived token. */
export interface Mailer {
  id: string;
  label: string;
  /** Opens the provider's own sign-in window. The hint names the account to sign in to again. */
  signIn(hint?: string): Promise<Profile>;
  send(message: Outgoing, token: string): Promise<void>;
  /** Tells the provider the token is no longer wanted. */
  signOut(token: string): void;
}

/** Who signed in, and the pass that lets this browser send as them until it runs out (a time in milliseconds). */
export interface Profile {
  address: string;
  name: string;
  token: string;
  expires: number;
}

export class MailError extends Error {
  /** True when signing in again would fix it. */
  expired: boolean;
  constructor(message: string, expired = false) {
    super(message);
    this.expired = expired;
  }
}

export interface Job {
  id: number;
  name: string;
  message: () => Promise<Outgoing>;
}

export type Result = { id: number; name: string; to: string; status: "sent" | "failed"; error?: string };
