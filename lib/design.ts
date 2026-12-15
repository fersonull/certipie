import { PDFDocument } from "pdf-lib";
import type { DesignSource } from "./pdf.ts";

export interface Design extends DesignSource {
  name: string;
  /** A screen-sized picture of the design, and its object URL. The URL is made again after a reload. */
  picture: Blob;
  preview: string;
}

/** Long side of the page, in points, for image designs (A4). */
const LONG_SIDE = 842;

async function pdfjs() {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

export async function renderPdf(bytes: Uint8Array, canvas: HTMLCanvasElement, longSide: number) {
  const { getDocument } = await pdfjs();
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  const task = getDocument({ data: bytes.slice() });
  try {
    const page = await (await task.promise).getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: longSide / Math.max(base.width, base.height) });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
  } finally {
    await task.destroy();
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image is too large for this device."))), type, quality));

function drawn(source: ImageBitmap, scale: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function loadDesign(file: File): Promise<Design> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Phones run out of memory on very large canvases; this only affects the preview.
  const previewSide = window.matchMedia("(max-width: 767px)").matches ? 1400 : 2400;

  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const page = (await PDFDocument.load(bytes)).getPage(0);
    if (page.getRotation().angle % 360) throw new Error("This PDF page is rotated. Export the design again without rotation.");
    const { width, height } = page.getCropBox();
    const canvas = document.createElement("canvas");
    await renderPdf(bytes, canvas, previewSide);
    const picture = await toBlob(canvas, "image/png");
    return { name: file.name, kind: "pdf", bytes, width, height, picture, preview: URL.createObjectURL(picture) };
  }

  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Upload a PNG, JPG or PDF file.");
  const bitmap = await createImageBitmap(file);
  const long = Math.max(bitmap.width, bitmap.height);
  const jpg = file.type === "image/jpeg";
  // JPEGs are redrawn so camera rotation and CMYK colour come out as they look on screen.
  const source = jpg ? new Uint8Array(await (await toBlob(drawn(bitmap, 1), "image/jpeg", 0.95)).arrayBuffer()) : bytes;
  const picture = await toBlob(drawn(bitmap, Math.min(1, previewSide / long)), "image/png");
  const scale = LONG_SIDE / long;
  return { name: file.name, kind: jpg ? "jpg" : "png", bytes: source, width: bitmap.width * scale, height: bitmap.height * scale, picture, preview: URL.createObjectURL(picture) };
}
