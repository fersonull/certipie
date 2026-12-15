"use client";

import Link from "next/link";
import { useState } from "react";
import { Certificate } from "./Certificate";
import styles from "./home.module.css";

/** The first screen is a certificate the visitor can write their own name on. */
export function Award() {
  const [name, setName] = useState("");
  return (
    <div className={styles.award}>
      <Certificate title={<h1 className={styles.headline}>A certificate for every name.</h1>} name={name.trim() || "Your name here"} note="Make them all from one design and one spreadsheet, as a single PDF." />
      <div className={styles.try}>
        <label className={styles.field}>
          <span>Try it with your name</span>
          <input value={name} maxLength={48} placeholder="Type it here" autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <Link href="/editor" className={styles.button}>Make your certificates</Link>
      </div>
    </div>
  );
}
