import type { ReactElement } from "react";
import styles from "./scene.module.css";

/** Small drawings for the empty places, one for each, in the colours of the homepage. */
const SCENES = {
  /** No design yet: a blank certificate waiting for its picture. */
  design: (
    <>
      <rect className={styles.back} x="22" y="14" width="76" height="54" transform="rotate(-8 60 41)" />
      <rect className={styles.paper} x="20" y="16" width="80" height="56" />
      <rect className={styles.frame} x="25" y="21" width="70" height="46" />
      <rect className={styles.ink} x="43" y="28" width="34" height="5" />
      <path className={styles.gold} d="M38 45h44" />
      <circle className={styles.goldFill} cx="60" cy="58" r="5" />
      <g className={styles.float}>
        <rect className={styles.badge} x="76" y="4" width="28" height="22" />
        <path className={styles.onNavy} d="M80 22l7-8 5 5 4-4 5 7z" />
        <circle className={styles.goldFill} cx="97" cy="10" r="2.4" />
      </g>
    </>
  ),
  /** Tags need a design first: an empty frame with a pin. */
  picture: (
    <>
      <rect className={styles.paper} x="16" y="12" width="88" height="62" />
      <rect className={styles.hollow} x="22" y="18" width="76" height="50" />
      <path className={styles.mist} d="M22 68l22-24 14 14 12-12 28 22z" />
      <circle className={styles.goldFill} cx="78" cy="31" r="5" />
      <g className={styles.float}>
        <circle className={styles.pin} cx="60" cy="12" r="5" />
        <path className={styles.pinStem} d="M60 17v9" />
      </g>
    </>
  ),
  /** Tags need a spreadsheet: a table whose headers lift off as tags. */
  columns: (
    <>
      <rect className={styles.ink} x="14" y="34" width="92" height="12" />
      <rect className={styles.wash} x="14" y="46" width="92" height="10" />
      <rect className={styles.back} x="14" y="56" width="92" height="10" />
      <rect className={styles.wash} x="14" y="66" width="92" height="10" />
      <path className={styles.onNavyLine} d="M46 34v42M78 34v42" />
      <g className={styles.float}>
        <rect className={styles.goldFill} x="18" y="12" width="26" height="11" />
        <rect className={styles.goldFill} x="50" y="6" width="26" height="11" />
        <rect className={styles.goldFill} x="82" y="14" width="22" height="11" />
      </g>
    </>
  ),
  /** Nothing selected: a tag box with its handles, and a pointer on its way. */
  select: (
    <>
      <rect className={styles.hollowDash} x="24" y="14" width="72" height="26" />
      <rect className={styles.ink} x="36" y="23" width="34" height="8" />
      {[[24, 14], [96, 14], [24, 40], [96, 40]].map(([x, y]) => <rect key={`${x}${y}`} className={styles.handle} x={x - 3} y={y - 3} width="6" height="6" />)}
      <path className={styles.track} d="M24 56h72M24 68h72" />
      <circle className={styles.goldFill} cx="46" cy="56" r="4.5" />
      <circle className={styles.goldFill} cx="74" cy="68" r="4.5" />
      <path className={`${styles.cursor} ${styles.float}`} d="M84 38l0 20 5-5 4 9 3-1.500-4-9 7 0z" />
    </>
  ),
  /** Files hovering over the page: two sheets dropping into a tray. */
  drop: (
    <>
      <path className={styles.tray} d="M16 56h18l4 6h44l4-6h18v18H16z" />
      <g className={styles.fall}>
        <rect className={styles.back} x="32" y="14" width="30" height="38" transform="rotate(-9 47 33)" />
        <rect className={styles.paper} x="56" y="10" width="30" height="38" transform="rotate(7 71 29)" />
        <path className={styles.gold} d="M60 28l11 11 11-11M71 39V20" transform="translate(-9 10) rotate(7 71 29)" />
      </g>
    </>
  ),
} satisfies Record<string, ReactElement>;

export function Scene({ kind }: { kind: keyof typeof SCENES }) {
  return <svg className={styles.scene} viewBox="0 0 120 84" aria-hidden="true">{SCENES[kind]}</svg>;
}
