import { Outfit } from "next/font/google";
import styles from "./editor.module.css";

const wordmark = Outfit({ subsets: ["latin"], weight: "800" });

export function Seal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 38" className={className} width="28" height="33" aria-hidden="true">
      <path className={styles.ribbon} d="M8 24 5.500 37l5-3 4.500 3 1.500-9zM22 24l2.500 13-5-3-4.500 3-1.500-9z" />
      <path fill="currentColor" d="M15 17L27 17A3.48 3.48 0 0 1 25.39 23A3.48 3.48 0 0 1 21 27.39A3.48 3.48 0 0 1 15 29A3.48 3.48 0 0 1 9 27.39A3.48 3.48 0 0 1 4.61 23A3.48 3.48 0 0 1 3 17A3.48 3.48 0 0 1 4.61 11A3.48 3.48 0 0 1 9 6.61A3.48 3.48 0 0 1 15 5Z" />
      <path className={styles.slice} d="M17.4 14.6L17.4 2.6A3.48 3.48 0 0 1 23.4 4.21A3.48 3.48 0 0 1 27.79 8.6A3.48 3.48 0 0 1 29.4 14.6Z" />
      <circle className={styles.core} cx="15" cy="17" r="4" />
    </svg>
  );
}

/** An award seal drawn as a pie with one slice lifted out, then the name. */
export function Logo() {
  return (
    <span className={`${styles.logo} ${wordmark.className}`}>
      <Seal />
      <span>certipie<span className={styles.dot}>.</span></span>
    </span>
  );
}
