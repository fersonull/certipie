import { buildMime, toBase64Url } from "./mime.ts";
import { MailError, type Mailer, type Outgoing } from "./types.ts";

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(options?: { prompt?: string }): void }
interface Google {
  accounts: { oauth2: { initTokenClient(config: { client_id: string; scope: string; hint?: string; callback: (r: TokenResponse) => void; error_callback: (e: { type: string }) => void }): TokenClient; revoke(token: string): void } };
}

const SCOPE = "https://www.googleapis.com/auth/gmail.send email profile";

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

/** Sends through the signed-in person's own Gmail, straight from this browser. */
export function gmail(clientId: string): Mailer {
  return {
    id: "google",
    label: "Google",
    async signIn(hint) {
      const google = await library();
      const granted = await new Promise<TokenResponse>((resolve, reject) => {
        google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          hint,
          callback: (r) => (r.access_token ? resolve(r) : reject(new MailError(r.error_description || r.error || "Google sign-in failed."))),
          error_callback: (e) => reject(new MailError(e.type === "popup_closed" ? "The sign-in window was closed." : "Google sign-in failed.")),
        }).requestAccessToken();
      });
      const token = granted.access_token!;
      const profile = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token}` } });
      if (!profile.ok) throw new MailError("Google signed you in but did not share your address.");
      const { email, name } = (await profile.json()) as { email: string; name?: string };
      // Google allows one account per sign-in; asking for another when a hint was given means the wrong one was chosen.
      if (hint && email.toLowerCase() !== hint.toLowerCase()) {
        google.accounts.oauth2.revoke(token);
        throw new MailError(`You signed in as ${email}, not ${hint}. Try again with ${hint}.`);
      }
      return { address: email, name: name ?? "", token, expires: Date.now() + (Number(granted.expires_in) || 3600) * 1000 };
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
  };
}
