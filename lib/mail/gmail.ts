import { multipartBody, newBoundary } from "./drive.ts";
import { buildMime, toBase64Url } from "./mime.ts";
import { MailError, type Drive, type DriveSource, type Folder, type Mailer, type Outgoing } from "./types.ts";

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(options?: { prompt?: string }): void }
interface PickerData { action: string; docs?: { id: string; name: string }[] }
interface PickerView { setSelectFolderEnabled(on: boolean): PickerView; setMimeTypes(types: string): PickerView; setIncludeFolders(on: boolean): PickerView }
interface PickerBuilder {
  addView(view: PickerView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setTitle(title: string): PickerBuilder;
  setCallback(callback: (data: PickerData) => void): PickerBuilder;
  build(): { setVisible(on: boolean): void; dispose?(): void };
}
interface Google {
  accounts: { oauth2: { initTokenClient(config: { client_id: string; scope: string; hint?: string; callback: (r: TokenResponse) => void; error_callback: (e: { type: string }) => void }): TokenClient; revoke(token: string): void } };
  picker?: {
    PickerBuilder: new () => PickerBuilder;
    DocsView: new (viewId: unknown) => PickerView;
    ViewId: { FOLDERS: unknown; DOCS: unknown };
    Action: { PICKED: string; CANCEL: string };
  };
}

const SCOPE = "https://www.googleapis.com/auth/gmail.send email profile";
/** Only files this app makes, or that the person hands it through Google's own picker. Not the rest of Drive. */
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
const SHEET_TYPE = "application/vnd.google-apps.spreadsheet";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const KINDS = {
  design: "image/png,image/jpeg,application/pdf",
  data: `text/csv,application/vnd.ms-excel,${XLSX_TYPE},${SHEET_TYPE}`,
};

let loading: Promise<Google> | undefined;
function library() {
  loading ??= new Promise<Google>((resolve, reject) => {
    const existing = (window as unknown as { google?: Google }).google;
    if (existing?.accounts?.oauth2) return resolve(existing);
    const script = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true });
    script.onload = () => resolve((window as unknown as { google: Google }).google);
    script.onerror = () => { loading = undefined; reject(new MailError("Could not reach Google. Check the connection and try again.")); };
    document.head.append(script);
  });
  return loading;
}

let pickerLoading: Promise<NonNullable<Google["picker"]>> | undefined;
/** Google's folder picker is a separate script, loaded only when someone chooses a folder. */
function pickerLibrary() {
  pickerLoading ??= new Promise((resolve, reject) => {
    const fail = () => { pickerLoading = undefined; reject(new MailError("Could not reach Google's folder picker. Check the connection and try again.")); };
    const script = Object.assign(document.createElement("script"), { src: "https://apis.google.com/js/api.js", async: true });
    script.onload = () => {
      const gapi = (window as unknown as { gapi?: { load(name: string, done: { callback: () => void; onerror: () => void }): void } }).gapi;
      if (!gapi) return fail();
      gapi.load("picker", { callback: () => { const p = (window as unknown as { google?: Google }).google?.picker; return p ? resolve(p) : fail(); }, onerror: fail });
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return pickerLoading;
}

/**
 * Opens one of Google's pickers and waits for it. Google's window has no way out when it only shows "Sign in",
 * so a Close button of ours sits above it, and Escape or a click on the dimmed page closes it too.
 */
function show<T>(open: (done: (value: T | null) => void) => ReturnType<PickerBuilder["build"]>) {
  return new Promise<T | null>((resolve) => {
    const close = Object.assign(document.createElement("button"), { type: "button", textContent: "Close", ariaLabel: "Close the Google window" });
    Object.assign(close.style, { position: "fixed", top: "16px", right: "16px", zIndex: "2147483647", padding: "10px 18px", border: "0", background: "#1f2b4d", color: "#fff", font: "600 14px sans-serif", cursor: "pointer" });
    const held: { picker?: ReturnType<PickerBuilder["build"]> } = {};
    const finish = (value: T | null) => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("click", onClick, true);
      close.remove();
      try { held.picker?.dispose?.(); } catch { /* Already closed. */ }
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(null); };
    const onClick = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.(".picker-dialog-bg")) finish(null); };
    close.onclick = () => finish(null);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("click", onClick, true);
    document.body.append(close);
    held.picker = open(finish);
    held.picker.setVisible(true);
  });
}

/** Asks Google for a short-lived pass for the scope. Nothing is stored here. */
async function pass(clientId: string, scope: string, hint?: string) {
  const google = await library();
  const granted = await new Promise<TokenResponse>((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      hint,
      callback: (r) => (r.access_token ? resolve(r) : reject(new MailError(r.error_description || r.error || "Google sign-in failed."))),
      error_callback: (e) => reject(new MailError(e.type === "popup_closed" ? "The sign-in window was closed." : "Google sign-in failed.")),
    }).requestAccessToken();
  });
  return { google, token: granted.access_token!, expires: Date.now() + (Number(granted.expires_in) || 3600) * 1000 };
}

/** The plain-words reason for a refused Drive request. A chosen folder that cannot be reached is reported as missing. */
async function refused(response: Response, what: "folder" | "file" | "") {
  const error = ((await response.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } }).error;
  const reason = error?.errors?.[0]?.reason;
  if (response.status === 401) return new MailError("Your Google Drive access ran out. Connect Drive again, then save the missing copies.", true);
  if (reason === "accessNotConfigured" || reason === "SERVICE_DISABLED") return new MailError("Google Drive is not turned on for this site's Google project yet. The owner enables the Drive API to use this.");
  if (what === "folder" && (response.status === 404 || response.status === 403)) return new MailError("That Drive folder can no longer be reached. Choose a folder again.", false, true);
  if (what === "file" && (response.status === 404 || response.status === 403)) return new MailError("That file could not be opened from Drive. Choose it again.");
  if (response.status === 429 || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") return new MailError("Google Drive says there were too many requests. Wait a moment, then save the missing copies.");
  if (reason === "storageQuotaExceeded") return new MailError("Your Google Drive is full.");
  return new MailError(error?.message || `Google Drive refused it (${response.status}).`);
}

function driveFor(clientId: string, picker?: { apiKey: string; appId: string }): Drive {
  return {
    canPick: !!picker,
    async connect(hint) {
      const { google, token, expires } = await pass(clientId, DRIVE_SCOPE, hint);
      // The pass belongs to whichever account was chosen in the window; it must be the one that is sending.
      const about = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { Authorization: `Bearer ${token}` } });
      const email = about.ok ? ((await about.json()) as { user?: { emailAddress?: string } }).user?.emailAddress : undefined;
      if (hint && email && email.toLowerCase() !== hint.toLowerCase()) {
        google.accounts.oauth2.revoke(token);
        throw new MailError(`You chose ${email}, not ${hint}. Connect Drive again with ${hint}.`);
      }
      if (!about.ok && about.status !== 403) throw await refused(about, "");
      return { token, expires };
    },
    async pickFolder(token) {
      if (!picker) throw new MailError("Choosing a folder is not set up on this site.");
      const lib = await pickerLibrary();
      return show<Folder>((done) => {
        const view = new lib.DocsView(lib.ViewId.FOLDERS).setSelectFolderEnabled(true).setMimeTypes(FOLDER_TYPE);
        return new lib.PickerBuilder()
          .addView(view)
          .setOAuthToken(token)
          .setDeveloperKey(picker.apiKey)
          .setAppId(picker.appId)
          .setTitle("Choose a folder for the certificates")
          .setCallback((data) => {
            if (data.action === lib.Action.PICKED && data.docs?.[0]) done({ id: data.docs[0].id, name: data.docs[0].name });
            else if (data.action === lib.Action.CANCEL) done(null);
          })
          .build();
      });
    },
    async createFolder(name, token, parentId) {
      const response = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name, mimeType: FOLDER_TYPE, ...(parentId ? { parents: [parentId] } : {}) }),
      });
      if (!response.ok) throw await refused(response, parentId ? "folder" : "");
      const made = (await response.json()) as { id: string; name: string; webViewLink?: string };
      return { id: made.id, name: made.name, link: made.webViewLink };
    },
    async upload(file, folderId, token) {
      const boundary = newBoundary();
      const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
        body: multipartBody({ name: file.name, parents: [folderId] }, file.bytes, file.mime, boundary),
      });
      if (!response.ok) throw await refused(response, "folder");
    },
    async pickFile(token, kind) {
      if (!picker) throw new MailError("Choosing a file is not set up on this site.");
      const lib = await pickerLibrary();
      return show<DriveSource>((done) => {
        const view = new lib.DocsView(lib.ViewId.DOCS).setIncludeFolders(true).setMimeTypes(KINDS[kind]);
        return new lib.PickerBuilder()
          .addView(view)
          .setOAuthToken(token)
          .setDeveloperKey(picker.apiKey)
          .setAppId(picker.appId)
          .setTitle(kind === "design" ? "Choose the certificate design" : "Choose the spreadsheet")
          .setCallback((data) => {
            const doc = data.docs?.[0] as { id: string; name: string; mimeType?: string } | undefined;
            if (data.action === lib.Action.PICKED && doc) done({ id: doc.id, name: doc.name, mime: doc.mimeType ?? "" });
            else if (data.action === lib.Action.CANCEL) done(null);
          })
          .build();
      });
    },
    async download(source, token) {
      const sheet = source.mime === SHEET_TYPE;
      const url = sheet ? `https://www.googleapis.com/drive/v3/files/${source.id}/export?mimeType=${encodeURIComponent(XLSX_TYPE)}` : `https://www.googleapis.com/drive/v3/files/${source.id}?alt=media`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw await refused(response, "file");
      return { name: sheet && !/\.xlsx$/i.test(source.name) ? `${source.name}.xlsx` : source.name, mime: sheet ? XLSX_TYPE : source.mime, bytes: new Uint8Array(await response.arrayBuffer()) };
    },
  };
}

/** Sends through the signed-in person's own Gmail, straight from this browser. */
export function gmail(clientId: string, picker?: { apiKey: string; appId: string }): Mailer {
  return {
    id: "google",
    label: "Google",
    async signIn(hint) {
      const { google, token, expires } = await pass(clientId, SCOPE, hint);
      const profile = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token}` } });
      if (!profile.ok) throw new MailError("Google signed you in but did not share your address.");
      const { email, name } = (await profile.json()) as { email: string; name?: string };
      // Google allows one account per sign-in; asking for another when a hint was given means the wrong one was chosen.
      if (hint && email.toLowerCase() !== hint.toLowerCase()) {
        google.accounts.oauth2.revoke(token);
        throw new MailError(`You signed in as ${email}, not ${hint}. Try again with ${hint}.`);
      }
      return { address: email, name: name ?? "", token, expires };
    },
    async send(message: Outgoing, token: string) {
      if (!token) throw new MailError("Sign in first.", true);
      const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: toBase64Url(buildMime(message)) }),
      });
      if (response.ok) return;
      if (response.status === 401) throw new MailError("Your Google sign-in ran out. Sign in again, then retry the failed ones.", true);
      const reason = ((await response.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message;
      throw new MailError(response.status === 429 ? "Google says too many emails were sent. Wait a while, then retry." : reason || `Google refused it (${response.status}).`);
    },
    signOut(token) {
      if (token) void library().then((g) => g.accounts.oauth2.revoke(token));
    },
    drive: driveFor(clientId, picker),
  };
}
