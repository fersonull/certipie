import Link from "next/link";
import { ArrowRight, Download, Image as ImageIcon, Lock, Sheet } from "lucide-react";
import { Illustration } from "@/components/editor/Illustration";
import { Logo } from "@/components/editor/Logo";
import styles from "./home.module.css";

const STEPS = [
  { icon: <ImageIcon size={18} />, title: "Add your design", text: "Upload the certificate you already made, as PNG, JPG or PDF, with the name area left blank." },
  { icon: <Sheet size={18} />, title: "Add your spreadsheet", text: "Put column headers in the first row. Place them on the design as tags such as {{\u00a0Name\u00a0}}." },
  { icon: <Download size={18} />, title: "Download one PDF", text: "Check any page, choose the rows, and get every certificate in a single file." },
];

export default function Home() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Logo />
        <Link href="/editor" className={styles.link}>Open editor</Link>
      </header>
      <main className={styles.main}>
        <section className={styles.hero}>
          <h1>Certificates for everyone on your list.</h1>
          <p>One design, one spreadsheet, one PDF. Completion and attendance can each have their own design.</p>
          <Link href="/editor" className={styles.cta}>Open editor <ArrowRight size={16} aria-hidden="true" /></Link>
        </section>
        <ol className={styles.steps}>
          {STEPS.map((step) => (
            <li key={step.title}>
              <Illustration icon={step.icon} />
              <h2>{step.title}</h2>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
      <footer className={styles.footer}>
        <Lock size={14} aria-hidden="true" /> Your files are processed and saved in this browser. Nothing is uploaded.
      </footer>
    </div>
  );
}
