"use client";

import { useEffect, useRef, useState } from "react";
import { Certificate } from "./Certificate";
import styles from "./home.module.css";

// Invented people, to show what happens to each kind of row.
const PEOPLE = [
  { name: "Ana Reyes", type: "Completion" },
  { name: "Marco Villanueva", type: "Attendance" },
  { name: "Maria Cristina de la Cruz-Santos", type: "Completion" },
  { name: "Paolo Lim", type: "None" },
];

const STEPS = [
  { title: "Ana finished the course.", text: "Her row says Completion, so she gets the completion design, with her name where you put the {{ Name }} tag." },
  { title: "Marco came, and that counts.", text: "Attendance can have a design of its own. It is the same list, printed on different paper." },
  { title: "Then comes the long name.", text: "It gets smaller until it fits the space you gave it, so nobody's name runs off the edge." },
  { title: "Paolo gets none this time.", text: "A row without a design is left out, and you see how many were skipped before you download." },
  { title: "Three pages, one file.", text: "Everyone who earned one is in a single PDF, in the order of your list, ready for the printer." },
];

const TITLES = { Completion: "Certificate of completion", Attendance: "Certificate of attendance", None: "No certificate" };

function page(person: (typeof PEOPLE)[number]) {
  const none = person.type === "None";
  return (
    <Certificate
      kind={none ? "none" : person.type === "Completion" ? "completion" : "attendance"}
      title={<p className={styles.certTitle}>{TITLES[person.type as keyof typeof TITLES]}</p>}
      name={person.name}
      note="Introduction to Ethical Hacking"
      stamp={none ? "Skipped" : undefined}
    />
  );
}

export function Story() {
  const steps = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    // The step crossing the middle of the screen is the current one.
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setStep(Number((entry.target as HTMLElement).dataset.step));
    }, { rootMargin: "-50% 0px -50% 0px" });
    for (const child of steps.current?.querySelectorAll("[data-step]") ?? []) watch.observe(child);
    return () => watch.disconnect();
  }, []);

  const last = step === STEPS.length - 1;

  return (
    <section className={styles.story} aria-labelledby="story">
      <div className={styles.telling} ref={steps}>
        <h2 id="story" data-reveal>It starts with a list.</h2>
        {STEPS.map((item, i) => (
          <div key={item.title} className={styles.step} data-step={i} data-current={i === step || undefined}>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        ))}
      </div>
      <div className={styles.stage}>
        <table className={styles.sheet} data-ui>
          <caption>attendance.xlsx</caption>
          <thead><tr><th>Name</th><th>Certificate</th></tr></thead>
          <tbody>
            {PEOPLE.map((person, i) => (
              <tr key={person.name} data-current={i === step || undefined} data-done={(last && person.type !== "None") || undefined}>
                <td>{person.name}</td>
                <td>{person.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={styles.output} data-ui data-stacked={last || undefined}>
          {(last ? PEOPLE.slice(0, 3) : [PEOPLE[step]]).map((person) => <div key={person.name} className={styles.sheetPage}>{page(person)}</div>)}
        </div>
      </div>
    </section>
  );
}
