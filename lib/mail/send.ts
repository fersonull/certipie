import { MailError, type Job, type Mailer, type Outgoing, type Result } from "./types.ts";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends one message at a time, so providers are never hit in a burst, and reports each result as it happens.
 * Stops at once when cancelled or when signing in again is needed.
 */
export async function sendAll(mailer: Mailer, token: string, jobs: Job[], options: { signal?: AbortSignal; delay?: number; /** Runs after each email that went; if it throws, only the copy is marked as not saved. */ afterSend?: (message: Outgoing, job: Job) => Promise<void>; onResult: (result: Result) => void }) {
  for (const [i, job] of jobs.entries()) {
    if (options.signal?.aborted) return "cancelled" as const;
    let to = "";
    try {
      const message = await job.message();
      to = message.to;
      await mailer.send(message, token);
      let saved: Result["saved"];
      let saveError: string | undefined;
      if (options.afterSend) {
        try {
          await options.afterSend(message, job);
          saved = "yes";
        } catch (e) {
          saved = "no";
          saveError = e instanceof Error ? e.message : String(e);
        }
      }
      options.onResult({ id: job.id, name: job.name, to, status: "sent", saved, saveError });
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      options.onResult({ id: job.id, name: job.name, to, status: "failed", error });
      if (e instanceof MailError && e.expired) return "expired" as const;
    }
    if (i < jobs.length - 1) await pause(options.delay ?? 350);
  }
  return "done" as const;
}
