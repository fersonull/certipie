export interface Outgoing {
  to: string;
  subject: string;
  /** The same message twice: for mail apps that show only text, and the formatted one. */
  text: string;
  html: string;
  attachment: { name: string; bytes: Uint8Array };
}

/** A way of sending mail as the person who signed in. Tokens stay in memory and are never saved. */
export interface Mailer {
  id: string;
  label: string;
  /** Opens the provider's own sign-in window and returns the address mail will be sent from. */
  signIn(): Promise<string>;
  send(message: Outgoing): Promise<void>;
  signOut(): void;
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
