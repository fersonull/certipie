import { useEffect, useRef } from "react";

export interface Actions {
  /** Whether a tag is selected, so keys that act on one are only taken then. */
  hasTag: boolean;
  remove: () => void;
  deselect: () => void;
  nudge: (dx: number, dy: number) => void;
  copy: () => void;
  paste: () => boolean;
  duplicate: () => void;
  format: (style: "bold" | "italic" | "underline") => void;
  undo: () => void;
  redo: () => void;
  zoom: (factor: number | "fit") => void;
  record: (step: number) => void;
  toggleSide: (side: "left" | "right") => void;
  fullscreen: () => void;
  help: () => void;
}

export const SHORTCUTS: [string, string][] = [
  ["Backspace or Delete", "Delete the selected tag"],
  ["Arrows (with Shift: further)", "Move the selected tag"],
  ["Ctrl + C, V, D", "Copy, paste, duplicate a tag"],
  ["Ctrl + B, I, U", "Bold, italic, underline"],
  ["Ctrl + Z, Ctrl + Shift + Z", "Undo, redo"],
  ["Scroll wheel or trackpad", "Zoom the design"],
  ["Drag the background", "Move around a zoomed design"],
  ["Ctrl + plus, minus, 0", "Zoom in, out, fit"],
  ["Page Up, Page Down", "Previous or next record"],
  ["[ and ]", "Show or hide the left or right sidebar"],
  ["F", "Full screen"],
  ["Esc", "Leave full screen, or deselect"],
  ["?", "Show this list"],
];

/** Controls that use the same keys themselves. */
const OWN_KEYS = "input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=slider], [role=spinbutton], [role=radio], [role=radiogroup], [role=tablist]";
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function useShortcuts(actions: Actions) {
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = latest.current;
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      // A dialog, sheet or menu has the keyboard while it is open.
      if (e.defaultPrevented || document.querySelector("[role=dialog], [role=menu]")) return;
      const run = (work: () => void) => { e.preventDefault(); work(); };

      // Undo works everywhere, because the fields edit the same tags.
      if (mod && (key === "z" || key === "y")) return run(key === "y" || e.shiftKey ? a.redo : a.undo);
      if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return;

      if (mod) {
        if (key === "=" || key === "+") return run(() => a.zoom(1.25));
        if (key === "-") return run(() => a.zoom(0.8));
        if (key === "0") return run(() => a.zoom("fit"));
        if (key === "v") { if (a.paste()) e.preventDefault(); return; }
        if (!a.hasTag) return;
        // Leave a normal text copy alone.
        if (key === "c") { if (!window.getSelection()?.toString()) run(a.copy); return; }
        if (key === "d") return run(a.duplicate);
        if (key === "b") return run(() => a.format("bold"));
        if (key === "i") return run(() => a.format("italic"));
        if (key === "u") return run(() => a.format("underline"));
        return;
      }
      if (e.altKey) return;
      if (key === "backspace" || key === "delete") { if (a.hasTag) run(a.remove); return; }
      if (e.key in ARROWS) {
        if (!a.hasTag) return;
        const step = e.shiftKey ? 0.01 : 0.001;
        return run(() => a.nudge(ARROWS[e.key][0] * step, ARROWS[e.key][1] * step));
      }
      if (key === "escape") return a.deselect();
      if (key === "pageup") return run(() => a.record(-1));
      if (key === "pagedown") return run(() => a.record(1));
      if (key === "[") return run(() => a.toggleSide("left"));
      if (key === "]") return run(() => a.toggleSide("right"));
      if (key === "f") return run(a.fullscreen);
      if (key === "?") return run(a.help);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
