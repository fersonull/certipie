// The printed ornaments of a certificate, drawn in code: security rosettes, a medal and corner scrolls.

/** A closed wavy ring. Several of them, turned a little each, make the lacework of banknotes. */
function ring(radius: number, wave: number, lobes: number, turn: number) {
  let d = "";
  for (let i = 0; i <= 360; i++) {
    const t = (i / 360) * Math.PI * 2;
    const r = radius + wave * Math.sin(lobes * t + turn);
    d += `${i ? "L" : "M"}${(100 + r * Math.cos(t)).toFixed(2)} ${(100 + r * Math.sin(t)).toFixed(2)}`;
  }
  return `${d}Z`;
}

const LACE = [
  [82, 12, 18],
  [58, 10, 14],
  [36, 8, 10],
].flatMap(([radius, wave, lobes]) => [0, 1, 2, 3].map((i) => ring(radius, wave, lobes, (i * Math.PI) / 2)));

export function Rosette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} fill="none" stroke="currentColor" strokeWidth="0.35" aria-hidden="true">
      {LACE.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

const SCALLOP = ring(44, 2.4, 28, 0);
const STAR = "M100 78l6.5 13.6 15 2-10.9 10.4 2.7 14.8L100 111.6 86.7 118.8l2.7-14.8-10.9-10.4 15-2z";

/** A gold award seal on two ribbon tails. */
export function Medal({ className }: { className?: string }) {
  return (
    <svg viewBox="52 52 96 128" className={className} aria-hidden="true">
      <path fill="var(--navy)" d="M76 126l-12 50 16-9 12 13 8-48zM124 126l12 50-16-9-12 13-8-48z" />
      <path fill="var(--gold)" d={SCALLOP} />
      <circle cx="100" cy="100" r="34" fill="none" stroke="var(--navy)" strokeWidth="1.6" />
      <circle cx="100" cy="100" r="29" fill="none" stroke="var(--navy)" strokeWidth="0.7" strokeDasharray="1 3" />
      <path fill="var(--navy)" d={STAR} />
    </svg>
  );
}

export function Corner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <path strokeWidth="2.4" d="M3 57V14C3 8 8 3 14 3h43" />
      <path strokeWidth="1.2" d="M10 44V20c0-6 4-10 10-10h24M10 30c10 2 18-6 18-17 0-6-9-7-9-1 0 4 5 4 6 2M10 30c2 6 9 7 12 3" />
      <circle cx="10" cy="10" r="3.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Flourish({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M8 8h70c6 0 10-5 6-6s-6 5 2 6M192 8h-70c-6 0-10 5-6 6s6-5-2-6" />
      <path fill="currentColor" stroke="none" d="M100 2l6 6-6 6-6-6z" />
    </svg>
  );
}
