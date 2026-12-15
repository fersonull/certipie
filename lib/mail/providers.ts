import { gmail } from "./gmail.ts";
import { outlook } from "./outlook.ts";
import type { Mailer, Outgoing } from "./types.ts";

/** Only for trying the screen: no real mail leaves. An address containing "fail" is refused, to show what that looks like. */
function practice(): Mailer {
  return {
    id: "practice",
    label: "Practice (nothing is sent)",
    signIn: async () => ({ address: "you@example.test", name: "Practice Sender", token: "practice", expires: Date.now() + 3_600_000 }),
    async send(message: Outgoing) {
      await new Promise((r) => setTimeout(r, 120));
      if (message.to.includes("fail")) throw new Error("The server refused this address.");
      ((window as unknown as { __sent?: Outgoing[] }).__sent ??= []).push(message);
    },
    signOut() {},
  };
}

/** The ways to send that this site has been set up for. A provider with no client ID is left out. */
export function providers(): Mailer[] {
  const list: Mailer[] = [];
  // Written out in full so the build can put the values in.
  if (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) list.push(gmail(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID));
  if (process.env.NEXT_PUBLIC_MS_CLIENT_ID) list.push(outlook(process.env.NEXT_PUBLIC_MS_CLIENT_ID));
  if (process.env.NODE_ENV !== "production") list.push(practice());
  return list;
}
