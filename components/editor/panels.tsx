"use client";

import { useRef, type KeyboardEvent } from "react";
import { AlignCenter, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bold, Cloud, FileImage, FileSpreadsheet, Image as ImageIcon, Italic, Plus, Sheet, Trash2, Underline } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { ColorPicker } from "@/components/arc/color-picker/color-picker";
import { FileDropzone } from "@/components/arc/file-dropzone/file-dropzone";
import { NumberField } from "@/components/arc/number-field/number-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { Slider } from "@/components/arc/slider/slider";
import { Textarea } from "@/components/arc/textarea/textarea";
import type { Design } from "@/lib/design";
import type { Family } from "@/lib/fonts";
import { matchColumn, placeholders, toggleMark, type Align, type Row, type Tag, type TextCase } from "@/lib/tags";
import { FilePreview } from "./FilePreview";
import { Scene } from "./Scene";
import styles from "./editor.module.css";

export function FilesPanel({ design, designLabel, data, columns, column, onColumn, onDesign, onData, onTab, onRemoveDesign, onRemoveData, onClear, onError, drive }: {
  design?: Design;
  designLabel: string;
  data?: { name: string; headers: string[]; rows: Row[]; tab?: string; tabs?: { name: string; rows: Row[] }[]; empty?: number };
  /** Columns with few enough different values to have a design each. */
  columns: string[];
  column: string;
  onColumn: (column: string) => void;
  onDesign: (file: File) => void;
  onData: (file: File) => void;
  onTab: (name: string) => void;
  onRemoveDesign: () => void;
  onRemoveData: () => void;
  /** Given when there is saved work to remove. */
  onClear?: () => void;
  onError: (text: string) => void;
  /** Given when files can also be chosen from Google Drive. */
  drive?: { busy: boolean; onPick: (kind: "design" | "data") => void };
}) {
  return (
    <section className={styles.section}>
      <h2>Files</h2>
      {design ? (
        <FilePreview label={designLabel} name={design.name} icon={<FileImage size={18} aria-hidden="true" />} accept=".png,.jpg,.jpeg,.pdf" onFile={onDesign} onRemove={onRemoveDesign} onError={onError} />
      ) : (
        <>
          <FileDropzone key={designLabel} icon={<ImageIcon size={14} />} label={designLabel} description="PNG, JPG or PDF" note="Drop or click to choose from this computer" accept=".png,.jpg,.jpeg,.pdf" multiple={false} onFilesChange={(f) => f[0] && onDesign(f[0])} />
          {drive && <Button variant="secondary" size="sm" loading={drive.busy} onClick={() => drive.onPick("design")}><Cloud size={14} /> Or choose from Google Drive</Button>}
        </>
      )}
      {data ? (
        <FilePreview label="Excel data" name={data.name} icon={<FileSpreadsheet size={18} aria-hidden="true" />} accept=".xlsx,.xls,.csv" onFile={onData} onRemove={onRemoveData} onError={onError} />
      ) : (
        <>
          <FileDropzone icon={<Sheet size={14} />} label="Excel data" description="XLSX, XLS or CSV" note="First row is the headers" accept=".xlsx,.xls,.csv" multiple={false} onFilesChange={(f) => f[0] && onData(f[0])} />
          {drive && <Button variant="secondary" size="sm" loading={drive.busy} onClick={() => drive.onPick("data")}><Cloud size={14} /> Or choose from Google Drive</Button>}
        </>
      )}
      {data?.tabs && data.tab && (
        <Select label="Sheet" value={data.tab} onValueChange={onTab} options={data.tabs.map((t) => ({ value: t.name, label: `${t.name} (${t.rows.length})` }))}
          description={`${data.tabs.length} tabs have people in them${data.empty ? `; ${data.empty} empty ${data.empty === 1 ? "tab is" : "tabs are"} hidden` : ""}.`} />
      )}
      {data && columns.length > 0 && (
        <Select label="Different design by column" value={column || NONE} options={[{ value: NONE, label: "None, one design" }, ...columns.map((h) => ({ value: h, label: h }))]} onValueChange={(v) => onColumn(v === NONE ? "" : v)} />
      )}
      {onClear && <Button variant="ghost" size="sm" onClick={onClear}><Trash2 size={14} /> Clear saved work</Button>}
    </section>
  );
}

const NONE = "__none";

export function TagsPanel({ headers, tags, selected, hasDesign, copyFrom, onCopy, onAdd, onSelect }: {
  /** Other types whose tags can be reused. */
  copyFrom: { value: string; label: string }[];
  onCopy: (slot: string) => void;
  headers: string[];
  tags: Tag[];
  selected: string | null;
  hasDesign: boolean;
  onAdd: (text: string) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <section className={styles.section}>
      <h2>Tags</h2>
      {headers.length > 0 && hasDesign ? (
        <>
          <p className={styles.note}>Tap a column to place it on the design.</p>
          <div className={styles.chips}>
            {headers.map((h) => (
              <Button key={h} variant="secondary" size="sm" onClick={() => onAdd(`{{ ${h} }}`)}><Plus size={14} /> {h}</Button>
            ))}
          </div>
        </>
      ) : (
        <div className={styles.blank}>
          <Scene kind={hasDesign ? "columns" : "picture"} />
          <p className={styles.note}>{!hasDesign ? "Upload a design first." : "Upload your spreadsheet to get a tag for each column."}</p>
        </div>
      )}
      {hasDesign && copyFrom.length > 0 && <Select key={tags.length} label="Copy tags from" placeholder="Choose a type" value="" options={copyFrom} onValueChange={onCopy} />}
      <ul className={styles.list}>
        {tags.map((tag) => (
          <li key={tag.id}>
            <button type="button" className={styles.row} aria-pressed={tag.id === selected} onClick={() => onSelect(tag.id)}>{tag.text || "Empty tag"}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ALIGN = [{ value: "start", label: "Left" }, { value: "middle", label: "Centre" }, { value: "end", label: "Right" }];
const JUSTIFY = [...ALIGN, { value: "justify", label: "Justify" }];
const LINES = [{ value: "one", label: "One line" }, { value: "wrap", label: "Paragraph" }];
const STYLES = [
  { key: "bold", mark: "**", label: "Bold", Icon: Bold },
  { key: "italic", mark: "*", label: "Italic", Icon: Italic },
  { key: "underline", mark: "__", label: "Underline", Icon: Underline },
] as const;
const CASE = [{ value: "none", label: "As typed" }, { value: "upper", label: "Upper" }, { value: "title", label: "Title" }];
const NUDGE = 0.002;

export function TagSettings({ tag, headers, families, pageHeight, onChange, onDelete, onFont }: {
  tag: Tag | undefined;
  headers: string[];
  families: Family[];
  pageHeight: number;
  onChange: (patch: Partial<Tag>) => void;
  onDelete: () => void;
  onFont: (file: File) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  if (!tag) {
    return (
      <section className={styles.section}>
        <h2>Settings</h2>
        <div className={styles.blank}>
          <Scene kind="select" />
          <p className={styles.note}>Select a tag to change its font, size, colour and position.</p>
        </div>
      </section>
    );
  }
  const percent = (n: number) => Math.round(n * 1000) / 10;
  const nudge = (dx: number, dy: number) => onChange({ x: Math.min(1, Math.max(0, tag.x + dx)), y: Math.min(1, Math.max(0, tag.y + dy)) });
  const family = families.find((f) => f.id === tag.font);
  const can = (key: string) => key === "underline" || !!family?.files[key as "bold" | "italic"];
  /** Styles the selected words, or the whole tag when nothing is selected. */
  const format = (style: (typeof STYLES)[number]) => {
    const field = input.current;
    if (!can(style.key)) return;
    if (!field || field.selectionStart === field.selectionEnd) return onChange({ [style.key]: !tag[style.key] });
    const next = toggleMark(tag.text, field.selectionStart, field.selectionEnd, style.mark);
    onChange({ text: next.text });
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(next.start, next.end); });
  };
  const shortcut = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const style = STYLES.find((s) => s.key[0] === e.key.toLowerCase());
    if (!style) return;
    e.preventDefault();
    format(style);
  };
  return (
    <section className={styles.section}>
      <h2>Settings</h2>
      <Textarea onKeyDown={shortcut} ref={input} label="Tag text" rows={3} value={tag.text} description="Columns go inside {{ }}. Select words to style only those." onChange={(e) => onChange({ text: e.target.value })} />
      <div className={styles.chips} role="group" aria-label="Text style">
        {STYLES.map((style) => (
          <Button key={style.key} variant={tag[style.key] ? "primary" : "secondary"} size="sm" aria-label={style.label} aria-pressed={tag[style.key]} disabled={!can(style.key)}
            // Keeps the words selected while the button is pressed.
            onMouseDown={(e) => e.preventDefault()} onClick={() => format(style)}><style.Icon size={16} /></Button>
        ))}
      </div>
      {headers.length > 0 && placeholders(tag.text).filter((p) => !matchColumn(p, headers)).map((p) => (
        <Select key={p} label={`Column for {{ ${p} }}`} placeholder="Not matched" value={tag.columns[p] ?? ""} options={headers.map((h) => ({ value: h, label: h }))} onValueChange={(column) => onChange({ columns: { ...tag.columns, [p]: column } })} />
      ))}
      <Select label="Font" value={tag.font} options={families.map((f) => ({ value: f.id, label: f.label }))} onValueChange={(font) => onChange({ font })} />
      <SegmentedControl label="Line breaks" fullWidth options={LINES} value={tag.wrap ? "wrap" : "one"} onValueChange={(v) => onChange({ wrap: v === "wrap", align: v === "one" && tag.align === "justify" ? "middle" : tag.align })} />
      <NumberField label="Size (pt)" min={4} max={400} value={Math.round(tag.size * pageHeight)} onValueChange={(v) => onChange({ size: v / pageHeight })} />
      <ColorPicker label="Colour" value={tag.color} onValueChange={(hex) => onChange({ color: hex.slice(0, 7) })} />
      <SegmentedControl label="Alignment" fullWidth options={tag.wrap ? JUSTIFY : ALIGN} value={tag.align} onValueChange={(v) => onChange({ align: v as Align })} />
      <SegmentedControl label="Letter case" fullWidth options={CASE} value={tag.textCase} onValueChange={(v) => onChange({ textCase: v as TextCase })} />
      <Slider label="Letter spacing" min={0} max={0.5} step={0.01} value={tag.spacing} format={(v) => `${v.toFixed(2)} em`} onValueChange={(spacing) => onChange({ spacing })} />
      {tag.wrap && <Slider label="Line spacing" min={1} max={2.5} step={0.05} value={tag.lineHeight} format={(v) => v.toFixed(2)} onValueChange={(lineHeight) => onChange({ lineHeight })} />}
      <Slider label={tag.wrap ? "Box width" : "Maximum width"} min={10} max={100} value={Math.round(tag.maxWidth * 100)} format={(v) => `${v}%`} onValueChange={(v) => onChange({ maxWidth: v / 100 })} />
      <div className={styles.pair}>
        <NumberField label="X (%)" min={0} max={100} step={0.1} value={percent(tag.x)} onValueChange={(v) => onChange({ x: v / 100 })} />
        <NumberField label="Y (%)" min={0} max={100} step={0.1} value={percent(tag.y)} onValueChange={(v) => onChange({ y: v / 100 })} />
      </div>
      <div className={styles.chips}>
        <Button variant="secondary" size="sm" aria-label="Nudge left" onClick={() => nudge(-NUDGE, 0)}><ArrowLeft size={16} /></Button>
        <Button variant="secondary" size="sm" aria-label="Nudge up" onClick={() => nudge(0, -NUDGE)}><ArrowUp size={16} /></Button>
        <Button variant="secondary" size="sm" aria-label="Nudge down" onClick={() => nudge(0, NUDGE)}><ArrowDown size={16} /></Button>
        <Button variant="secondary" size="sm" aria-label="Nudge right" onClick={() => nudge(NUDGE, 0)}><ArrowRight size={16} /></Button>
        <Button variant="secondary" size="sm" onClick={() => onChange({ x: 0.5, align: "middle" })}><AlignCenter size={16} /> Centre on page</Button>
      </div>
      <FileDropzone label="Add your own font" description=".ttf or .otf" accept=".ttf,.otf" multiple={false} onFilesChange={(f) => f[0] && onFont(f[0])} />
      <Button variant="danger" size="sm" onClick={onDelete}><Trash2 size={16} /> Delete tag</Button>
    </section>
  );
}
