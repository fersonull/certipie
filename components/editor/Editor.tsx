"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Download, Eye, Files, Minimize, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, SlidersHorizontal, Tags } from "lucide-react";
import { BottomSheet } from "@/components/arc/bottom-sheet/bottom-sheet";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { Drawer, DrawerContent } from "@/components/arc/drawer/drawer";
import { ToastStack, ToastStackProvider, useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { firstTab, readBook, type Tab } from "@/lib/data";
import { loadDesign, type Design } from "@/lib/design";
import { FAMILIES, fontId, measure, missingCharacters, parseFont, pickFont, type Family, type FontInfo, type Style } from "@/lib/fonts";
import { change, redo, seal, start, undo } from "@/lib/history";
import { anchorFor } from "@/lib/layout";
import { buildPdf } from "@/lib/pdf";
import { clear, load, save } from "@/lib/store";
import { MAIL_STORE } from "./useMail";
import { pdfName, plan, typeKey, typeValues, type Planned, type TypeValue } from "@/lib/templates";
import { plainText, TAG_DEFAULTS, toRuns, unmatched, upgrade, usableRows, type Row, type Tag } from "@/lib/tags";
import { Canvas, clamp } from "./Canvas";
import { GenerateDialog, type ReviewPage } from "./GenerateDialog";
import { PdfPage } from "./PdfPage";
import { SHORTCUTS, useShortcuts } from "./useShortcuts";
import { FilesPanel, TagSettings, TagsPanel } from "./panels";
import { Logo } from "./Logo";
import { Scene } from "./Scene";
import styles from "./editor.module.css";

const STORE = "certi.tags.v2";
/** Where earlier versions saved their single list of tags. */
const OLD_STORE = "certi.tags.v1";
const UI_STORE = "certi.ui.v1";
type Slots = Record<string, Tag[]>;
type Side = "left" | "right";
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
type Sheet = "files" | "tags" | "settings" | null;
/** The tab in use is spread into headers and rows; the others wait in tabs, so switching needs no new upload. Older saved work has no tabs. */
type Data = { name: string; headers: string[]; rows: Row[]; tab?: string; tabs?: Tab[]; empty?: number };
type SavedFont = { id: string; label: string; file: string; bytes: Uint8Array };
const SHEETS = /\.(xlsx|xls|csv)$/i;
const DESIGNS = /\.(png|jpe?g|pdf)$/i;

async function register(font: FontInfo) {
  const face = new FontFace(`cert-${font.id}`, font.source.slice().buffer);
  document.fonts.add(await face.load());
}

const message = (error: unknown) => {
  // Kept in the console so a failure can be traced; the notification says what to do.
  console.warn(error);
  if (error instanceof RangeError) return "A font or file could not be read. Reload the page and try again.";
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
};

export default function Editor() {
  return (
    <ToastStackProvider>
      <Workspace />
      <ToastStack />
    </ToastStackProvider>
  );
}

function Workspace() {
  const { toast, update, dismiss } = useToastStack();
  // The same message again refreshes its toast; different ones stack.
  const [setError] = useState(() => (text: string) => { toast({ id: text, type: "error", title: text }); });
  /** One design per slot. The slot is "" when everyone shares a design. */
  const [designs, setDesigns] = useState<Record<string, Design>>({});
  const [data, setData] = useState<Data>();
  const [chosenColumn, setColumn] = useState("");
  const [picked, setPicked] = useState("");
  const [history, setHistory] = useState(() => start<Slots>({}));

  const headers = data?.headers ?? [];
  const column = headers.includes(chosenColumn) ? chosenColumn : "";
  const values = column ? typeValues(data!.rows, column) : [];
  const slot = column ? (values.find((v) => v.key === picked) ?? values.find((v) => designs[v.key]) ?? values[0])?.key ?? "" : "";
  const design = designs[slot];
  const tags = history.present[slot] ?? [];
  const typeLabel = values.find((v) => v.key === slot)?.label ?? "";
  const columns = useMemo(() => (data?.headers ?? []).filter((h) => {
    const count = typeValues(data!.rows, h).length;
    return count > 1 && count <= 12;
  }), [data]);

  /** Records a change to one slot's tags. Changes with the same key in quick succession undo together. */
  const setTagsIn = (target: string, next: (all: Tag[]) => Tag[], key = "") => {
    const at = Date.now();
    setHistory((h) => change(h, { ...h.present, [target]: next(h.present[target] ?? []) }, key && `${target}:${key}`, at));
  };
  const setTags = (next: (all: Tag[]) => Tag[], key = "") => setTagsIn(slot, next, key);
  const [own, setOwn] = useState<Family[]>([]);
  const loading = useRef(new Map<string, Promise<void>>());
  const [selected, setSelected] = useState<string | null>(null);
  const [fonts, setFonts] = useState<Map<string, FontInfo>>(new Map());
  const [record, setRecord] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [closed, setClosed] = useState({ left: false, right: false });
  const [full, setFull] = useState(false);
  const [help, setHelp] = useState(false);
  const clip = useRef<Tag | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [fileName, setFileName] = useState("");
  const [clearing, setClearing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [ownFiles, setOwnFiles] = useState<SavedFont[]>([]);
  const started = useRef(false);

  const families = [...FAMILIES, ...own];

  const loadFamily = (id: string) => {
    const family = FAMILIES.find((f) => f.id === id);
    if (!family) return Promise.resolve();
    let pending = loading.current.get(id);
    if (!pending) {
      pending = Promise.all(Object.entries(family.files).map(async ([style, file]) => {
        const res = await fetch(`/fonts/${file}`);
        if (!res.ok) throw new Error(`${family.label} did not load. Check your connection and try again.`);
        const font = parseFont(fontId(id, style as Style), new Uint8Array(await res.arrayBuffer()));
        await register(font);
        return font;
      })).then((loaded) => setFonts((all) => new Map([...all, ...loaded.map((f) => [f.id, f] as const)])));
      pending.catch(() => loading.current.delete(id));
      loading.current.set(id, pending);
    }
    return pending;
  };

  const addOwnFont = async ({ id, label, file, bytes }: SavedFont) => {
    const font = parseFont(id, bytes);
    // An uploaded font is its own family with one style.
    const regular = { ...font, id: fontId(id, "regular") };
    await register(regular);
    setFonts((all) => new Map(all).set(regular.id, regular));
    setOwn((all) => [...all.filter((f) => f.id !== id), { id, label, files: { regular: file } }]);
    setOwnFiles((all) => [...all.filter((f) => f.id !== id), { id, label, file, bytes }]);
  };

  /** Brings back the work saved in this browser. */
  const restore = async () => {
    const known = new Set(FAMILIES.map((f) => f.id));
    try {
      const [savedDesigns, savedData, savedFonts] = await Promise.all([load<Record<string, Design>>("designs"), load<Data>("data"), load<SavedFont[]>("fonts")]);
      for (const font of savedFonts ?? []) {
        await addOwnFont(font);
        known.add(font.id);
      }
      // One design may serve several slots, and stays one object with one picture.
      for (const item of new Set(Object.values(savedDesigns ?? {}))) item.preview = URL.createObjectURL(item.picture);
      // Anything uploaded while this was loading wins.
      setDesigns((now) => ({ ...savedDesigns, ...now }));
      setData((now) => now ?? savedData);
    } catch {
      toast({ id: "save", type: "warning", title: "Saved files could not be read", description: "Upload them again. This browser may be blocking storage." });
    }
    try {
      const clean = (saved: Tag[]) => saved.map(upgrade).map((t) => (known.has(t.font) ? t : { ...t, font: "lato" }));
      const stored = JSON.parse(localStorage.getItem(STORE) ?? "null") as { column: string; slots: Slots } | null;
      const slots = stored?.slots ?? { "": JSON.parse(localStorage.getItem(OLD_STORE) ?? "[]") as Tag[] };
      const ui = JSON.parse(localStorage.getItem(UI_STORE) ?? "{}");
      setColumn(stored?.column ?? "");
      setHistory(start(Object.fromEntries(Object.entries(slots).map(([key, saved]) => [key, clean(saved)]))));
      setClosed({ left: !!ui.left, right: !!ui.right });
      setPicked(ui.picked ?? "");
      setFileName(ui.fileName ?? "");
    } catch { /* A damaged or blocked store just means starting fresh. */ }
    setReady(true);
  };

  useEffect(() => {
    // Once only: coming back from another page keeps the state and runs effects again.
    if (started.current) return;
    started.current = true;
    queueMicrotask(restore);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const used = [...new Set(Object.values(history.present).flat().map((t) => t.font))].join();
  useEffect(() => {
    for (const id of used.split(",").filter(Boolean)) loadFamily(id).catch((e) => setError(message(e)));
  }, [used, setError]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ column: chosenColumn, slots: history.present }));
      localStorage.setItem(UI_STORE, JSON.stringify({ ...closed, picked, fileName }));
    } catch { /* Storage can be unavailable in private windows. */ }
  }, [ready, history.present, chosenColumn, closed, picked, fileName]);

  // Files are too large for localStorage, so they go to IndexedDB.
  const [keep] = useState(() => (key: string, value: unknown) => {
    save(key, value).catch(() => toast({ id: "save", type: "warning", title: "Could not save on this device", description: "This work will be lost if the page reloads." }));
  });
  useEffect(() => { if (ready) keep("designs", Object.keys(designs).length ? designs : undefined); }, [ready, designs, keep]);
  useEffect(() => { if (ready) keep("data", data); }, [ready, data, keep]);
  useEffect(() => { if (ready) keep("fonts", ownFiles.length ? ownFiles : undefined); }, [ready, ownFiles, keep]);

  // A file dropped beside a drop target would otherwise make the browser open it and lose the work.
  useEffect(() => {
    const ignore = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);

  // The browser leaves its own full screen on Esc; this brings the controls back with it.
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFull = () => {
    setFull(!full);
    // Phones without full screen still get the controls hidden.
    if (full) { if (document.fullscreenElement) document.exitFullscreen(); }
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const rows = data ? usableRows(tags, column ? data.rows.filter((r) => typeKey(r[column] ?? "") === slot) : data.rows, headers) : [];
  const index = Math.min(record, Math.max(0, rows.length - 1));
  const tag = tags.find((t) => t.id === selected);
  const toggleSide = (side: Side) => setClosed((now) => ({ ...now, [side]: !now[side] }));
  const patch = (id: string, edits: Partial<Tag>) =>
    setTags((all) => all.map((t) => {
      if (t.id !== id) return t;
      // A new alignment keeps the box where it is, unless the change also moves it.
      const x = edits.align && edits.x === undefined ? anchorFor(t, edits.align) : edits.x ?? t.x;
      return { ...t, ...edits, x };
    }), `${id}:${Object.keys(edits).sort().join()}`);

  const [showError] = useState(() => (e: unknown) => setError(message(e)));
  const attempt = async (work: () => Promise<void>) => {
    try { await work(); } catch (e) { setError(message(e)); }
  };

  /** Frees a design's picture once no slot shows it. */
  const drop = (all: Record<string, Design>, key: string) => {
    const { [key]: gone, ...rest } = all;
    if (gone && !Object.values(rest).some((d) => d.preview === gone.preview)) URL.revokeObjectURL(gone.preview);
    return rest;
  };
  /** Gives the work done so far to the first type that gets a certificate. */
  const adopt = (found: TypeValue[]) => {
    const first = found.find((v) => !v.key.startsWith("no ")) ?? found[0];
    if (!first) return;
    setDesigns((all) => (all[""] && !found.some((v) => all[v.key]) ? { ...all, [first.key]: all[""] } : all));
    setHistory((h) => (h.present[""]?.length && !h.present[first.key]?.length ? change(h, { ...h.present, [first.key]: h.present[""] }, "", Date.now()) : h));
    setPicked(first.key);
  };
  const chooseColumn = (next: string) => {
    setColumn(next);
    setSelected(null);
    setRecord(0);
    if (next && data) adopt(typeValues(data.rows, next));
  };
  const chooseType = (key: string) => {
    setPicked(key);
    setSelected(null);
    setRecord(0);
  };

  const openDesign = (file: File) => attempt(async () => {
    const next = await loadDesign(file);
    setDesigns((all) => ({ ...drop(all, slot), [slot]: next }));
    setSheet(null);
  });
  const showTab = (next: Data) => {
    setData(next);
    setRecord(0);
    setSheet(null);
    if (next.headers.includes(chosenColumn)) adopt(typeValues(next.rows, chosenColumn));
  };
  const openData = (file: File) => attempt(async () => {
    const { tabs, empty } = await readBook(file);
    const first = firstTab(tabs);
    showTab({ name: file.name, headers: first.headers, rows: first.rows, tab: first.name, tabs: tabs.length > 1 ? tabs : undefined, empty });
  });
  const chooseTab = (tab: string) => {
    const next = data?.tabs?.find((t) => t.name === tab);
    if (data && next) showTab({ ...data, headers: next.headers, rows: next.rows, tab });
  };
  const addFont = (file: File) => attempt(async () => {
    const id = `own-${file.name.replace(/\W+/g, "-")}`;
    const font = { id, label: file.name.replace(/\.[^.]+$/, ""), file: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
    try {
      await addOwnFont(font);
    } catch {
      throw new Error(`${file.name} is not a font this app can read. Use a .ttf or .otf file.`);
    }
    if (selected) patch(selected, { font: id });
  });
  /** Takes files dropped on the middle of the page, each to where its kind belongs. */
  const dropFiles = (dropped: FileList) => {
    for (const file of dropped) {
      if (SHEETS.test(file.name)) openData(file);
      else if (DESIGNS.test(file.name)) openDesign(file);
      else setError(`${file.name} is not a design or a spreadsheet. Use PNG, JPG, PDF, XLSX, XLS or CSV.`);
    }
  };
  const clearSaved = () => attempt(async () => {
    await clear();
    for (const key of [STORE, OLD_STORE, MAIL_STORE]) localStorage.removeItem(key);
    for (const url of new Set(Object.values(designs).map((d) => d.preview))) URL.revokeObjectURL(url);
    setDesigns({});
    setData(undefined);
    setOwn([]);
    setOwnFiles([]);
    setColumn("");
    setPicked("");
    setFileName("");
    setSelected(null);
    setRecord(0);
    setHistory(start<Slots>({}));
    setClearing(false);
    setSheet(null);
  });

  const add = (text: string) => {
    const id = newId();
    setTags((all) => [...all, { ...TAG_DEFAULTS, id, text, y: Math.min(0.9, 0.5 + all.length * 0.08) }]);
    setSelected(id);
    setSheet(null);
  };
  const remove = () => {
    setTags((all) => all.filter((t) => t.id !== selected));
    setSelected(null);
    setSheet(null);
  };
  /** Adds a copy of a tag, shifted when it would land exactly on another. */
  const place = (source: Tag) => {
    const id = newId();
    setTags((all) => {
      const taken = all.some((t) => t.x === source.x && t.y === source.y);
      return [...all, { ...source, id, x: clamp(source.x + (taken ? 0.02 : 0), 0, 1), y: clamp(source.y + (taken ? 0.03 : 0), 0, 1) }];
    });
    setSelected(id);
  };

  const loose = data ? unmatched(tags, headers).join(", ") : "";
  useEffect(() => {
    if (loose) toast({ id: "unmatched", type: "warning", title: "Not matched to a column", description: loose, duration: Infinity });
    else dismiss("unmatched");
  }, [loose, toast, dismiss]);

  const longest = () => {
    if (!design) return;
    const length = (row: Row) => tags.reduce((sum, t) => sum + toRuns(t, row, headers).reduce((width, run) => {
      const font = pickFont(fonts, t.font, run.bold, run.italic);
      return font ? width + measure(font, run.text, t.size * design.height, t.spacing) : width;
    }, 0), 0);
    setRecord(rows.reduce((best, row, i) => (length(row) > length(rows[best]) ? i : best), 0));
  };

  /** Everything that would make these certificates come out wrong. */
  const problem = (pages: Planned[]) => {
    for (const { row, slot: key } of pages) {
      const own = history.present[key] ?? [];
      const of = column ? ` to the ${values.find((v) => v.key === key)?.label} design` : " to the design";
      if (!own.length) return `Add at least one tag${of}.`;
      const loose = unmatched(own, headers);
      if (loose.length) return `No column matches ${loose.map((p) => `{{ ${p} }}`).join(", ")}. Select the tag and pick a column.`;
      for (const t of own) {
        const runs = toRuns(t, row, headers);
        for (const run of runs) {
          const font = pickFont(fonts, t.font, run.bold, run.italic);
          if (!font) return "The fonts are still loading. Try again in a moment.";
          const missing = missingCharacters(font, run.text);
          const label = families.find((f) => f.id === t.font)?.label ?? "This font";
          if (missing.length) return `${label} cannot draw "${missing[0]}" in "${plainText(runs)}". Choose another font or add your own.`;
        }
      }
    }
    return "";
  };
  const job = ({ row, slot: key }: Planned) => ({ design: designs[key], tags: history.present[key] ?? [], row });
  const planned = () => plan(data!.rows, column, history.present, headers, (key) => !!designs[key]);
  const person = headers.find((h) => /name/i.test(h)) ?? headers[0];

  const review = () => {
    if (!Object.keys(designs).length) return setError("Upload a certificate design first.");
    if (!data) return setError("Upload your Excel data first.");
    if (!planned().pages.length) return setError("No row has a design to go with it. Upload a design for at least one type.");
    setReviewing(true);
  };
  const made = reviewing && data ? planned() : undefined;
  const reviewPages: ReviewPage[] = made?.pages.map((p) => ({ ...job(p), slot: p.slot, name: p.row[person] || "(no name)", type: column ? p.row[column] : "" })) ?? [];

  const download = (pages: ReviewPage[]) => {
    const found = problem(pages.map((p) => ({ row: p.row, slot: typeKey(p.type) })));
    if (found) return setError(found);
    return attempt(async () => {
      setBusy(true);
      toast({ id: "progress", type: "loading", title: "Making certificates", description: `0 of ${pages.length}` });
      try {
        const bytes = await buildPdf(pages, headers, fonts, (done) => update("progress", { description: `${done} of ${pages.length}` }));
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
        const link = Object.assign(document.createElement("a"), { href: url, download: pdfName(fileName) });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        update("progress", { type: "success", title: `${pdfName(fileName)} downloaded`, description: pages.length === 1 ? "1 certificate" : `${pages.length} certificates` });
        setReviewing(false);
      } catch (e) {
        dismiss("progress");
        throw e;
      } finally {
        setBusy(false);
      }
    });
  };

  const showPage = () => {
    if (!design) return setError("Upload a certificate design first.");
    if (!data) return setError("Upload your Excel data first.");
    if (!rows.length) return setError("There is no row to preview for this design.");
    const current = { row: rows[index], slot };
    const found = problem([current]);
    if (found) return setError(found);
    return attempt(async () => setPreview(await buildPdf([job(current)], headers, fonts)));
  };

  useShortcuts({
    hasTag: !!tag,
    remove,
    deselect: () => setSelected(null),
    nudge: (dx, dy) => tag && patch(tag.id, { x: clamp(tag.x + dx, 0, 1), y: clamp(tag.y + dy, 0, 1) }),
    copy: () => { clip.current = tag ?? null; },
    paste: () => {
      if (!clip.current || !design) return false;
      place(clip.current);
      return true;
    },
    duplicate: () => tag && place(tag),
    format: (style) => {
      const family = families.find((f) => f.id === tag?.font);
      if (tag && (style === "underline" || family?.files[style])) patch(tag.id, { [style]: !tag[style] });
    },
    undo: () => setHistory(undo),
    redo: () => setHistory(redo),
    record: (step) => setRecord(clamp(index + step, 0, Math.max(0, rows.length - 1))),
    toggleSide,
    fullscreen: toggleFull,
    help: () => setHelp(true),
  });
  // Without browser full screen, Esc has to bring the controls back itself.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const designLabel = column ? `Design for ${typeLabel}` : "Certificate design";
  const files = <FilesPanel design={design} designLabel={designLabel} data={data} columns={columns} column={column} onColumn={chooseColumn} onDesign={openDesign} onData={openData} onTab={chooseTab} onRemoveDesign={() => setDesigns((all) => drop(all, slot))} onRemoveData={() => { setData(undefined); setRecord(0); }} onClear={Object.keys(designs).length || data || tags.length ? () => { setSheet(null); setClearing(true); } : undefined} onError={setError} />;
  const copyFrom = values.filter((v) => v.key !== slot && history.present[v.key]?.length).map((v) => ({ value: v.key, label: v.label }));
  const copyTags = (from: string) => { setTags(() => history.present[from].map((t) => ({ ...t }))); setSelected(null); };
  const tagList = <TagsPanel headers={headers} tags={tags} selected={selected} hasDesign={!!design} copyFrom={copyFrom} onCopy={copyTags} onAdd={add} onSelect={(id) => { setSelected(id); setSheet(null); }} />;
  const settings = <TagSettings key={tag?.id} tag={tag} headers={headers} families={families} pageHeight={design?.height ?? 595} onChange={(c) => tag && patch(tag.id, c)} onDelete={remove} onFont={addFont} />;

  return (
    <div className={styles.app} data-settings={sheet === "settings" || undefined} data-left={closed.left ? "closed" : undefined} data-right={closed.right ? "closed" : undefined} data-full={full || undefined}>
      <header className={styles.header}>
        <h1><Link href="/" aria-label="certipie home" className={styles.home}><Logo /></Link></h1>
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" aria-label="Preview page" disabled={busy} onClick={showPage}><Eye size={16} /> <span className={styles.wide}>Preview page</span></Button>
          <Button size="sm" loading={busy} onClick={review}><Download size={16} /> Generate PDF</Button>
        </div>
      </header>

      <div className={styles.columns}>
        <aside className={styles.left}>
          <span className={styles.collapse}>
            <Button variant="ghost" size="sm" aria-label={closed.left ? "Show left sidebar ([)" : "Hide left sidebar ([)"} aria-expanded={!closed.left} onClick={() => toggleSide("left")}>
              {closed.left ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </Button>
          </span>
          {files}{tagList}
        </aside>
        <main
          className={styles.main}
          onDragOver={(e) => { if (!e.dataTransfer.types.includes("Files")) return; e.preventDefault(); setDragging(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); dropFiles(e.dataTransfer.files); }}
        >
          {dragging && <div className={styles.dropHere}><Scene kind="drop" />Drop to add a design or a spreadsheet</div>}
          {column && (
            <div className={styles.types} role="group" aria-label="Certificate type">
              {values.map((v) => (
                <Button key={v.key} size="sm" variant={v.key === slot ? "primary" : "secondary"} aria-pressed={v.key === slot} onClick={() => chooseType(v.key)}>
                  {designs[v.key] && <Check size={14} />} {v.label} ({v.count})
                </Button>
              ))}
            </div>
          )}
          {design ? (
            <Canvas design={design} tags={tags} row={rows[index]} headers={headers} fonts={fonts} selected={selected} onSelect={setSelected} onMove={(id, x, y) => patch(id, { x, y })} onMoveEnd={() => setHistory(seal)} canUndo={history.past.length > 0} canRedo={history.future.length > 0} onUndo={() => setHistory(undo)} onRedo={() => setHistory(redo)} record={index} total={rows.length} onRecord={setRecord} onLongest={longest} zoom={zoom} onZoom={setZoom} onFullscreen={toggleFull} onHelp={() => setHelp(true)} />
          ) : (
            <div className={styles.empty}>
              <Scene kind="design" />
              <h2>{column ? `Add the design for ${typeLabel}` : "Upload your certificate design"}</h2>
              <p>{column ? "Drop a file here. A type without a design is skipped." : "Drop a PNG, JPG or PDF here, with the name area left blank. Your files stay on this device."}</p>
              <Button onClick={() => picker.current?.click()}>Choose design</Button>
              <input ref={picker} type="file" accept=".png,.jpg,.jpeg,.pdf" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) openDesign(file); e.target.value = ""; }} />
            </div>
          )}
        </main>
        <aside className={styles.right}>
          <span className={styles.collapse}>
            <Button variant="ghost" size="sm" aria-label={closed.right ? "Show settings sidebar (])" : "Hide settings sidebar (])"} aria-expanded={!closed.right} onClick={() => toggleSide("right")}>
              {closed.right ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />}
            </Button>
          </span>
          <span className={styles.drawerOpen}>
            <Button variant="ghost" size="sm" aria-label="Open tag settings" onClick={() => setSheet("settings")}><PanelRightOpen size={18} /></Button>
          </span>
          {settings}
        </aside>
      </div>

      <nav className={styles.bar} aria-label="Panels">
        <Button variant="ghost" onClick={() => setSheet("files")}><Files size={18} /> Files</Button>
        <Button variant="ghost" onClick={() => setSheet("tags")}><Tags size={18} /> Tags</Button>
        <Button variant="ghost" onClick={() => setSheet("settings")}><SlidersHorizontal size={18} /> Settings</Button>
      </nav>

      {full && (
        <div className={styles.fullBar}>
          <span>Press Esc to exit</span>
          <Button variant="secondary" size="sm" aria-label="Exit full screen" onClick={toggleFull}><Minimize size={16} /></Button>
        </div>
      )}

      <GenerateDialog open={reviewing} pages={reviewPages} skipped={made?.skipped.map((x) => ({ name: x.row[person], reason: x.reason })) ?? []} headers={headers} fonts={fonts} busy={busy} fileName={fileName} onFileName={setFileName} onDownload={download} onClose={() => setReviewing(false)} onError={showError} />

      <Dialog open={clearing} onOpenChange={setClearing}>
        <DialogContent title="Clear saved work?" description="Removes the designs, spreadsheet, fonts and tags saved in this browser. It cannot be undone.">
          <div className={styles.confirm}>
            <Button variant="secondary" onClick={() => setClearing(false)}>Keep it</Button>
            <Button variant="danger" onClick={clearSaved}>Clear everything</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent title="Keyboard shortcuts">
          <dl className={styles.keys}>
            {SHORTCUTS.map(([keys, what]) => <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}
          </dl>
        </DialogContent>
      </Dialog>

      <Panel sheet={sheet} onClose={() => setSheet(null)} files={files} tags={tagList} settings={settings} />

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent title="Page preview" description={`Record ${index + 1}, exactly as it will print.`} className={styles.dialog}>
          {preview && <PdfPage bytes={preview} onError={showError} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Below desktop width the side panels open on demand: bottom sheets on phones, a drawer on tablets. */
function Panel({ sheet, onClose, files, tags, settings }: { sheet: Sheet; onClose: () => void; files: ReactNode; tags: ReactNode; settings: ReactNode }) {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (phone) {
    const title = sheet === "files" ? "Files" : sheet === "tags" ? "Tags" : "Settings";
    return (
      <BottomSheet open={sheet !== null} onOpenChange={(open) => !open && onClose()} title={title} detents={[0.55, 0.92]}>
        {sheet === "files" ? files : sheet === "tags" ? tags : settings}
      </BottomSheet>
    );
  }
  return (
    <Drawer open={sheet === "settings"} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent title="Tag settings" side="right">{settings}</DrawerContent>
    </Drawer>
  );
}
