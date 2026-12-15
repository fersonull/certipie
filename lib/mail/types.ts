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
  /** Saving copies to the signed-in person's own file storage. Only some providers have it. */
  drive?: Drive;
}

export interface DriveFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}
export interface Folder {
  id: string;
  name: string;
  link?: string;
}
/** A file the person chose in Drive's own picker. */
export interface DriveSource {
  id: string;
  name: string;
  mime: string;
}
export interface Drive {
  /** Opens the provider's consent for saving files this app creates, for the account named by the hint. */
  connect(hint?: string): Promise<{ token: string; expires: number }>;
  /** Whether choosing an existing folder is set up on this site. */
  canPick: boolean;
  pickFolder(token: string): Promise<Folder | null>;
  /** A new folder, inside the chosen one when there is one, otherwise at the top. */
  createFolder(name: string, token: string, parentId?: string): Promise<Folder>;
  upload(file: DriveFile, folderId: string, token: string): Promise<void>;
  /** Lets the person choose a design (an image or PDF) or a spreadsheet already in their Drive. */
  pickFile(token: string, kind: "design" | "data"): Promise<DriveSource | null>;
  /** The chosen file's contents. A Google Sheet comes back as an Excel file. */
  download(source: DriveSource, token: string): Promise<DriveFile>;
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
  /** True when a folder that was chosen earlier can no longer be reached. */
  missing: boolean;
  constructor(message: string, expired = false, missing = false) {
    super(message);
    this.expired = expired;
    this.missing = missing;
  }
}

export interface Job {
  id: number;
  name: string;
  message: () => Promise<Outgoing>;
}

/** A copy saved beside the email: "yes", or "no" with the reason. Absent when nothing was to be saved. */
export type Result = { id: number; name: string; to: string; status: "sent" | "failed"; error?: string; saved?: "yes" | "no"; saveError?: string };
