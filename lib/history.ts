export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** What the last change touched and when, so one drag or one burst of typing is a single step. */
  key: string;
  at: number;
}

const LIMIT = 100;
const MERGE_MS = 800;

export const start = <T>(present: T): History<T> => ({ past: [], present, future: [], key: "", at: 0 });

export function change<T>(h: History<T>, present: T, key: string, at: number): History<T> {
  if (key && key === h.key && at - h.at < MERGE_MS) return { ...h, present, at };
  return { past: [...h.past, h.present].slice(-LIMIT), present, future: [], key, at };
}

/** Ends the current step, e.g. when a drag is released. */
export const seal = <T>(h: History<T>): History<T> => ({ ...h, key: "" });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], key: "", at: 0 };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), key: "", at: 0 };
}
