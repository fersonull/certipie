"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Lets marked parts rise into place as they are reached. Without script they are simply there. */
export function Reveal({ className, children }: { className: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = root.current!;
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-seen", "");
        watch.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    for (const part of page.querySelectorAll("[data-reveal]:not([data-seen])")) watch.observe(part);
    page.setAttribute("data-motion", "");
    return () => watch.disconnect();
  }, []);
  return <div ref={root} className={className}>{children}</div>;
}
