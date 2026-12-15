import type { ReactNode } from "react";
import styles from "./illustration.module.css";

/** Three fanned sheets with an icon saying what belongs there, matching the upload zones. */
export function Illustration({ icon }: { icon: ReactNode }) {
  return (
    <span className={styles.sheets} aria-hidden="true">
      <span className={styles.sheet} />
      <span className={styles.sheet} />
      <span className={styles.sheet}>{icon}</span>
    </span>
  );
}
