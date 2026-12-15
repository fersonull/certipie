import type { CSSProperties } from "react";
import { Great_Vibes } from "next/font/google";
import { Corner, Flourish, Medal, Rosette } from "./Ornaments";
import styles from "./certificate.module.css";

const script = Great_Vibes({ subsets: ["latin"], weight: "400" });

/** A sample certificate, one design per type. The name shrinks to fit its line, as it does in the editor. */
export function Certificate({ name, reason, kind = "completion", stamp }: {
  name: string;
  reason: string;
  kind?: "completion" | "attendance" | "none";
  stamp?: string;
}) {
  const attendance = kind === "attendance";
  return (
    <div className={styles.paper} data-kind={kind}>
      <div className={styles.art} aria-hidden="true">
        {attendance ? (
          <div className={styles.band}>
            <Rosette className={styles.bandLace} />
            <Medal className={styles.bandMedal} />
          </div>
        ) : (
          <>
            <Rosette className={styles.watermark} />
            {[0, 1, 2, 3].map((i) => <Corner key={i} className={styles.corner} />)}
          </>
        )}
      </div>

      <div className={styles.body}>
        <p className={styles.title}>Certificate</p>
        <p className={styles.of}>of {attendance ? "attendance" : "completion"}</p>
        <p className={styles.to}>proudly presented to</p>
        <p className={`${styles.name} ${script.className}`} style={{ "--chars": Math.max(name.length, 14) } as CSSProperties}>{name}</p>
        <Flourish className={styles.flourish} />
        <p className={styles.reason}>{reason}</p>
        <div className={styles.foot}>
          <p className={styles.signer}><span className={script.className}>R. Santiago</span><small>Programme director</small></p>
          {!attendance && <Medal className={styles.medal} />}
          <p className={styles.signer}><span className={script.className}>L. Mendoza</span><small>Instructor</small></p>
        </div>
      </div>

      {stamp && <span className={styles.stamp}>{stamp}</span>}
    </div>
  );
}
