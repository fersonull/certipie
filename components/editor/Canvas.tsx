"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Keyboard, Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import type { Design } from "@/lib/design";
import { pickFont, type FontInfo } from "@/lib/fonts";
import { layout } from "@/lib/layout";
import { toRuns, type Row, type Tag } from "@/lib/tags";
import styles from "./editor.module.css";

interface Props {
  design: Design;
  tags: Tag[];
  row: Row | undefined;
  headers: string[];
  fonts: Map<string, FontInfo>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  record: number;
  total: number;
  onRecord: (index: number) => void;
  onLongest: () => void;
  onMoveEnd: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoom: (next: (zoom: number) => number) => void;
  onFullscreen: () => void;
  onHelp: () => void;
}

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const zoomBy = (factor: number) => (zoom: number) => clamp(zoom * factor, 0.5, 5);

export function Canvas({ design, tags, row, headers, fonts, selected, onSelect, onMove, record, total, onRecord, onLongest, onMoveEnd, canUndo, canRedo, onUndo, onRedo, zoom, onZoom, onFullscreen, onHelp }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; pointer: number; dx: number; dy: number } | null>(null);
  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  // The spot of the design under the pointer, so zooming grows from there.
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  const pan = useRef<{ pointer: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const at = anchor.current;
    if (!at || !svg.current) return;
    anchor.current = null;
    const rect = svg.current.getBoundingClientRect();
    viewport.current!.scrollLeft += rect.left + at.fx * rect.width - at.x;
    viewport.current!.scrollTop += rect.top + at.fy * rect.height - at.y;
  }, [zoom]);

  // Scrolling zooms. Shift keeps the browser's sideways scroll.
  useEffect(() => {
    const node = viewport.current!;
    const wheel = (e: WheelEvent) => {
      if (e.shiftKey && !e.ctrlKey) return;
      e.preventDefault();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      const rect = svg.current!.getBoundingClientRect();
      anchor.current = { fx: (e.clientX - rect.left) / rect.width, fy: (e.clientY - rect.top) / rect.height, x: e.clientX, y: e.clientY };
      // A pinch on a trackpad arrives with Ctrl and much smaller steps.
      onZoom(zoomBy(Math.exp(clamp(-pixels * (e.ctrlKey ? 0.01 : 0.0015), -0.4, 0.4))));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [onZoom]);

  // Two fingers zoom the design; one finger still scrolls it.
  useEffect(() => {
    const node = viewport.current!;
    let start: { distance: number; zoom: number } | null = null;
    const distance = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const begin = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      drag.current = null;
      start = { distance: distance(e), zoom: zoomRef.current };
    };
    const move = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      const next = clamp((start.zoom * distance(e)) / start.distance, 0.5, 5);
      onZoom(() => next);
    };
    const end = () => { start = null; };
    node.addEventListener("touchstart", begin, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    return () => {
      node.removeEventListener("touchstart", begin);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
    };
  }, [onZoom]);

  const point = (e: PointerEvent) => {
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: at.x / design.width, y: at.y / design.height };
  };

  const down = (e: PointerEvent<SVGGElement>, tag: Tag) => {
    e.stopPropagation();
    onSelect(tag.id);
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = point(e);
    drag.current = { id: tag.id, pointer: e.pointerId, dx: tag.x - at.x, dy: tag.y - at.y };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const at = point(e);
    onMove(d.id, clamp(at.x + d.dx, 0, 1), clamp(at.y + d.dy, 0, 1));
  };
  const release = () => { drag.current = null; onMoveEnd(); };

  // Dragging the background with a mouse moves around a zoomed page; touch scrolls on its own.
  const grab = (e: PointerEvent<HTMLDivElement>) => {
    onSelect(null);
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pan.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const slide = (e: PointerEvent<HTMLDivElement>) => {
    const from = pan.current;
    if (!from || from.pointer !== e.pointerId) return;
    e.currentTarget.scrollLeft -= e.clientX - from.x;
    e.currentTarget.scrollTop -= e.clientY - from.y;
    pan.current = { pointer: from.pointer, x: e.clientX, y: e.clientY };
  };
  const drop = () => { pan.current = null; };

  return (
    <div className={styles.canvas}>
      <div className={styles.toolbar}>
        <Button variant="ghost" size="sm" aria-label="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={16} /></Button>
        <Button variant="ghost" size="sm" aria-label="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={16} /></Button>
        <span className={styles.divider} aria-hidden="true" />
        <Button variant="ghost" size="sm" aria-label="Zoom out" onClick={() => onZoom(zoomBy(0.8))}><Minus size={16} /></Button>
        <Button variant="ghost" size="sm" className={styles.zoom} onClick={() => onZoom(() => 1)}>{zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}</Button>
        <Button variant="ghost" size="sm" aria-label="Zoom in" onClick={() => onZoom(zoomBy(1.25))}><Plus size={16} /></Button>
        <span className={styles.divider} aria-hidden="true" />
        <Button variant="ghost" size="sm" aria-label="Full screen (F)" onClick={onFullscreen}><Maximize size={16} /></Button>
        <span className={styles.wide}><Button variant="ghost" size="sm" aria-label="Keyboard shortcuts (?)" onClick={onHelp}><Keyboard size={16} /></Button></span>
      </div>
      <div ref={viewport} className={styles.viewport} data-pan={zoom > 1 || undefined} onPointerDown={grab} onPointerMove={slide} onPointerUp={drop} onPointerCancel={drop}>
        <svg
          ref={svg}
          className={styles.page}
          viewBox={`0 0 ${design.width} ${design.height}`}
          style={{ width: `calc(min(100cqw, 100cqh * ${design.width / design.height}) * ${zoom})`, aspectRatio: `${design.width} / ${design.height}` }}
        >
          <image href={design.preview} width={design.width} height={design.height} preserveAspectRatio="none" />
          {tags.map((tag) => {
            // A tag appears once its font family has loaded.
            if (!pickFont(fonts, tag.font, false, false)) return null;
            const filled = toRuns(tag, row, headers);
            const runs = filled.some((r) => r.text.trim()) ? filled : [{ text: tag.text || "Empty tag", bold: false, italic: false, underline: false }];
            const box = layout(tag, runs, fonts, design);
            return (
              <g
                key={tag.id}
                tabIndex={0}
                role="button"
                aria-label={`Tag ${tag.text}. Arrow keys move it.`}
                className={styles.tag}
                onPointerDown={(e) => down(e, tag)}
                onPointerMove={move}
                onPointerUp={release}
                onPointerCancel={release}
                onFocus={() => onSelect(tag.id)}
              >
                {tag.id === selected && <line className={styles.guide} x1={0} x2={design.width} y1={box.baseline} y2={box.baseline} />}
                <rect className={styles.hit} data-active={tag.id === selected || undefined} x={box.left - 6} y={box.top} width={box.width + 12} height={box.height + box.size * 0.15} />
                {box.pieces.map((p, i) => (
                  <Fragment key={i}>
                    {p.text && <text x={p.x} y={p.y} fill={tag.color} style={{ fontFamily: `"cert-${p.font.id}"`, fontSize: box.size, letterSpacing: box.spacing }}>{p.text}</text>}
                    {p.underline && <rect x={p.x} y={p.y + box.size * 0.09} width={p.width} height={box.size * 0.06} fill={tag.color} />}
                  </Fragment>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      {total > 0 && (
        <div className={styles.toolbar}>
          <Button variant="ghost" size="sm" aria-label="Previous record" disabled={record <= 0} onClick={() => onRecord(record - 1)}><ChevronLeft size={16} /></Button>
          <span className={styles.counter}>Record {record + 1} of {total}</span>
          <Button variant="ghost" size="sm" aria-label="Next record" disabled={record >= total - 1} onClick={() => onRecord(record + 1)}><ChevronRight size={16} /></Button>
          <Button variant="secondary" size="sm" onClick={onLongest}>Longest</Button>
        </div>
      )}
    </div>
  );
}
