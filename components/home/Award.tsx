"use client";

import Link from "next/link";
import { useState } from "react";
import { Certificate } from "./Certificate";
import { Medal, Rosette } from "./Ornaments";
import styles from "./home.module.css";

/** The first screen is a small pile of certificates; the top one takes whatever name the visitor types. */
export function Award() {
  const [name, setName] = useState("");
  return (
    <div className={styles.award}>
      <Rosette className={styles.lace} />

      <div className={styles.pitch}>
        <h1>Every name, certified.</h1>
        <p>One design and one spreadsheet become a certificate for each person, together in a single PDF.</p>
        <div className={styles.try}>
          <label className={styles.field}>
            <span>Try it with your name</span>
            <input value={name} maxLength={48} placeholder="Type it here" autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
          <Link href="/editor" className={styles.button}>Make your certificates</Link>
        </div>
      </div>

      <div className={styles.pile}>
        <div className={styles.under} data-ui aria-hidden="true">
          <Certificate name="Marco Villanueva" reason="Introduction to Ethical Hacking" kind="attendance" />
        </div>
        <div className={styles.under} data-ui aria-hidden="true">
          <Certificate name="Ana Reyes" reason="Introduction to Ethical Hacking" />
        </div>
        <div className={styles.top} data-ui>
          <Certificate name={name.trim() || "Your Name Here"} reason="for finishing Introduction to Ethical Hacking" />
        </div>
        <Medal className={styles.rosetteBadge} />
      </div>
    </div>
  );
}
