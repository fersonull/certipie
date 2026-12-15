import type { CSSProperties, ReactNode } from "react";
import { Seal } from "@/components/editor/Logo";
import styles from "./home.module.css";

/** A sample certificate. The name shrinks to fit its line, as it does in the editor. */
export function Certificate({ title, name, note, kind = "completion", stamp, children }: {
  title: ReactNode;
  name: string;
  note: string;
  kind?: "completion" | "attendance" | "none";
  stamp?: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.paper} data-kind={kind}>
      <Seal className={styles.seal} />
      {title}
      <p className={styles.name} style={{ "--chars": Math.max(name.length, 12) } as CSSProperties}>{name}</p>
      <p className={styles.reason}>{note}</p>
      {stamp && <span className={styles.stamp}>{stamp}</span>}
      {children}
    </div>
  );
}
