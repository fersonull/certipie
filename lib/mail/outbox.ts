/**
 * What is going out right now, kept outside any page so it carries on when someone leaves the Generate page.
 * One send at a time. The screen only reads this; the sending itself is done by whoever called begin().
 */
export interface Outing {
  id: number;
  /** Emails going out, or copies being filed into Drive afterwards. */
  kind: "emails" | "copies";
  status: "running" | "done" | "stopped" | "failed";
  total: number;
  done: number;
  sent: number;
  failed: number;
  /** Whether each email is also saved to Drive. */
  copy: boolean;
  copied: number;
  /** True while the results list is being filed, after the last email. */
  summing: boolean;
  /** Set when it ends: what to tell the person. */
  title: string;
  description: string;
  /** The results as CSV text, offered to download when it ends. */
  csv?: string;
  /** True when something needs a second look: a failure, or a copy that did not reach Drive. */
  attention: boolean;
}

export interface Handle {
  update(patch: Partial<Omit<Outing, "id" | "kind" | "status">>): void;
  finish(end: { status: "done" | "stopped" | "failed"; title: string; description: string; attention: boolean; csv?: string }): void;
}

let current: Outing | null = null;
let stopper: (() => void) | null = null;
let counter = 0;
const listeners = new Set<() => void>();
const publish = (next: Outing) => { current = next; listeners.forEach((l) => l()); };

export const outbox = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  snapshot: () => current,
  running: () => current?.status === "running",
  /** Stops whatever is going out. Anything already sent stays sent. */
  stop() { if (current?.status === "running") stopper?.(); },
  begin(start: { kind: Outing["kind"]; total: number; copy: boolean; stop: () => void }): Handle {
    counter += 1;
    const id = counter;
    stopper = start.stop;
    publish({ id, kind: start.kind, status: "running", total: start.total, done: 0, sent: 0, failed: 0, copy: start.copy, copied: 0, summing: false, title: "", description: "", attention: false });
    // A run that was replaced can no longer change what is shown.
    const live = () => current?.id === id;
    return {
      update: (patch) => { if (live()) publish({ ...current!, ...patch }); },
      finish: (end) => { if (live()) publish({ ...current!, ...end, summing: false }); },
    };
  },
};

/** "3 sent, 1 failed": the parts that are not zero. */
export function describe(parts: [number, string][]) {
  return parts.filter(([n]) => n > 0).map(([n, text]) => `${n} ${text}`).join(", ");
}
