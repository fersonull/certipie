import Link from "next/link";
import { Logo } from "@/components/editor/Logo";
import { Award } from "./Award";
import { Reveal } from "./Reveal";
import { Story } from "./Story";
import styles from "./home.module.css";

const SLIP = [
  { when: "First, bring", rows: [["Your design", "PNG, JPG, PDF"], ["Your list", "XLSX, XLS, CSV"]] },
  { when: "Then, place", rows: [["A {{ Name }} tag", "drag it"], ["Font, size, colour", "your call"], ["The longest name", "one tap to check"]] },
  { when: "Last, print", rows: [["Which rows", "any range"], ["What to call the file", "you name it"]] },
];

const MENU = [
  { group: "Lettering", items: [["Your own fonts", ".ttf or .otf", "Add the face your certificate already uses."], ["Bold, italic, underline", "included", "Mix them inside one line."], ["Long names", "shrink to fit", "Or wrap them into a paragraph."]] },
  { group: "Lists", items: [["A design per type", "included", "Completion and attendance from the same sheet."], ["Previews", "every page", "See exactly what will print."]] },
  { group: "Privacy", items: [["Uploads to a server", "none", "Your files are read and saved in this browser."], ["Accounts", "none", "Open the editor and start."]] },
];

const FAQ = [
  ["Are my files uploaded?", "No. The design and the list are read by your browser and never sent to us."],
  ["Can it email the certificates?", "Yes. Sign in with your own Google or Microsoft account, pick the email column, and each person gets their own certificate as a PDF. Only then does anything leave your browser, and it goes straight to your mail provider. You can also have a copy of each certificate saved to your own Google Drive, in a folder you choose; it goes nowhere else."],
  ["Do I need an account?", "No. Open the editor and add your files."],
  ["Can my design be a PDF?", "Yes. The first page is used. PNG and JPG work too."],
  ["Which column headers do I need?", "Any. The first row of your sheet becomes the tags you can place."],
  ["What happens to very long names?", "They shrink until they fit the width you set, or wrap if you turn wrapping on."],
  ["Can I print only some people?", "Yes. Choose a range of rows before you download."],
  ["Will my work still be there tomorrow?", "Yes, in the same browser, until you choose Clear saved work."],
  ["Does it work on a phone?", "Yes. The panels move to the bottom of the screen."],
];

export default function Home() {
  return (
    <Reveal className={styles.page}>
      <main className={styles.main}>
        <section className={styles.hero}>
          <header className={styles.header}>
            <Logo />
            <Link href="/editor" className={styles.headerLink}>Open editor</Link>
          </header>
          <Award />
        </section>

        <Story />

        <section className={styles.slipSection} aria-labelledby="how">
          <div className={styles.aside} data-reveal>
            <h2 id="how">The night before, sorted.</h2>
            <p>Nobody wants to retype two hundred names into two hundred copies. Here is the whole job instead.</p>
          </div>
          <div className={styles.slip} data-reveal>
            {SLIP.map((part) => (
              <div key={part.when}>
                <h3>{part.when}</h3>
                <ul>
                  {part.rows.map(([what, value]) => <li key={what}><span>{what}</span><i aria-hidden="true" /><b>{value}</b></li>)}
                </ul>
              </div>
            ))}
            <p className={styles.total}><span>You hold</span><b>one PDF, a page each</b></p>
          </div>
        </section>

        <section className={styles.menuSection} aria-labelledby="inside">
          <div className={styles.menu} data-reveal>
            <h2 id="inside">What&apos;s inside</h2>
            <div className={styles.groups}>
              {MENU.map((part) => (
                <div key={part.group}>
                  <h3>{part.group}</h3>
                  <ul>
                    {part.items.map(([name, value, detail]) => (
                      <li key={name}>
                        <p><span>{name}</span><i aria-hidden="true" /><b>{value}</b></p>
                        <small>{detail}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.faq} aria-labelledby="ask">
          <h2 id="ask" data-reveal>Before you ask</h2>
          <div className={styles.answers} data-reveal>
            {FAQ.map(([question, answer]) => <p key={question}><strong>{question}</strong> {answer}</p>)}
          </div>
        </section>

        <section className={styles.turn} aria-labelledby="turn">
          <div data-reveal>
            <h2 id="turn">Your turn.</h2>
            <p>Add your design and your list. The first certificate appears as soon as you place a tag.</p>
          </div>
          <div className={styles.start} data-reveal>
            <p>Have these two ready</p>
            <ul>
              <li>Your certificate, with the name left blank</li>
              <li>Your spreadsheet, headers in the first row</li>
            </ul>
            <Link href="/editor" className={styles.button}>Open the editor</Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.columns}>
          <p><strong>certipie.</strong>Certificates from a spreadsheet, made on your own device.</p>
          <p><strong>Takes</strong>PNG, JPG or PDF designs<br />XLSX, XLS or CSV lists</p>
          <p><strong>Gives</strong>One PDF<br />One page for each person</p>
          <p><strong>Go</strong><Link href="/editor">Open the editor</Link></p>
        </div>
        <p className={styles.wordmark} aria-hidden="true"><Logo /></p>
      </footer>
    </Reveal>
  );
}
