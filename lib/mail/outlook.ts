import { toBase64 } from "./mime.ts";
import { MailError, type Mailer, type Outgoing } from "./types.ts";

const AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";
const SCOPE = "Mail.Send User.Read";
export const OUTLOOK_REDIRECT = "/auth/outlook";

const random = (bytes: number) => toUrl(crypto.getRandomValues(new Uint8Array(bytes)));
const toUrl = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Sends through the signed-in person's own Outlook or Microsoft 365 mailbox. Uses the code flow with PKCE, so there is no secret. */
export function outlook(clientId: string): Mailer {
  const redirect = () => `${location.origin}${OUTLOOK_REDIRECT}`;

  return {
    id: "microsoft",
    label: "Microsoft",
    async signIn(hint) {
      const verifier = random(48);
      const state = random(16);
      const challenge = toUrl(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      const url = `${AUTHORITY}/authorize?${new URLSearchParams({ client_id: clientId, response_type: "code", redirect_uri: redirect(), scope: SCOPE, state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account", ...(hint ? { login_hint: hint } : {}) })}`;
      const popup = window.open(url, "certipie-microsoft", "width=520,height=680");
      if (!popup) throw new MailError("The sign-in window was blocked. Allow pop-ups for this site and try again.");

      const code = await new Promise<string>((resolve, reject) => {
        const finish = (fn: () => void) => { window.removeEventListener("message", listen); clearInterval(watch); fn(); };
        const listen = (e: MessageEvent) => {
          if (e.origin !== location.origin || e.data?.certipie !== "microsoft") return;
          if (e.data.state !== state) return finish(() => reject(new MailError("The sign-in did not match. Try again.")));
          finish(() => (e.data.code ? resolve(e.data.code) : reject(new MailError(e.data.error || "Microsoft sign-in failed."))));
        };
        const watch = setInterval(() => popup.closed && finish(() => reject(new MailError("The sign-in window was closed."))), 500);
        window.addEventListener("message", listen);
      });

      const exchange = await fetch(`${AUTHORITY}/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code, redirect_uri: redirect(), code_verifier: verifier, scope: SCOPE }),
      });
      const granted = (await exchange.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
      if (!exchange.ok || !granted.access_token) throw new MailError(granted.error_description?.split("\r\n")[0] || "Microsoft sign-in failed.");
      const token = granted.access_token;

      const me = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName", { headers: { Authorization: `Bearer ${token}` } });
      if (!me.ok) throw new MailError("Microsoft signed you in but did not share your address.");
      const profile = (await me.json()) as { mail?: string; userPrincipalName: string; displayName?: string };
      return { address: profile.mail || profile.userPrincipalName, name: profile.displayName ?? "", token, expires: Date.now() + (granted.expires_in ?? 3600) * 1000 };
    },
    async send(message: Outgoing, token: string) {
      if (!token) throw new MailError("Sign in first.", true);
      const response = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            subject: message.subject,
            from: { emailAddress: { name: message.from.name, address: message.from.address } },
            body: { contentType: "HTML", content: message.html },
            toRecipients: [{ emailAddress: { address: message.to } }],
            attachments: [{ "@odata.type": "#microsoft.graph.fileAttachment", name: message.attachment.name, contentType: "application/pdf", contentBytes: toBase64(message.attachment.bytes) }],
          },
          saveToSentItems: true,
        }),
      });
      if (response.ok) return;
      if (response.status === 401) throw new MailError("Your Microsoft sign-in ran out. Sign in again, then retry the failed ones.", true);
      const reason = ((await response.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message;
      throw new MailError(response.status === 429 ? "Microsoft says too many emails were sent. Wait a while, then retry." : reason || `Microsoft refused it (${response.status}).`);
    },
    signOut() {
      // Microsoft offers no way to revoke an access token; it simply runs out.
    },
  };
}
