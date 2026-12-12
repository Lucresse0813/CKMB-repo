"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import Image from "next/image";
import { Camera, Check, FileImage, FileText, LoaderCircle, RotateCcw, RotateCw, X } from "lucide-react";
import { CameraFacingMode, useCameraStream } from "@/hooks/use-camera-stream";
import {
  detectDocumentCorners,
  renderScannedDocument,
  ScanFilter,
  ScanPoint,
  withJpegDensity,
} from "@/lib/document-scanning";

type DocumentScannerProps = {
  onScans: (files: File[]) => void;
};

const fullFrame: ScanPoint[] = [
  { x: 0.03, y: 0.03 },
  { x: 0.97, y: 0.03 },
  { x: 0.97, y: 0.97 },
  { x: 0.03, y: 0.97 },
];

function decodeImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    const url = URL.createObjectURL(file);
    image.onload = () => resolve(image);
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the captured document."));
    };
    image.src = url;
  });
}

function captureCameraFrame(video: HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("The camera is not ready yet. Please wait a moment and try again.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the document image.");
  context.drawImage(video, 0, 0);
  return new Promise<File>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not create the captured document image."));
        return;
      }
      resolve(new File([blob], `scan-${Date.now()}.jpg`, { type: "image/jpeg" }));
    }, "image/jpeg", 0.98);
  });
}

function createFileFromCanvas(canvas: HTMLCanvasElement, name: string) {
  return new Promise<File>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not prepare the rotated scan."));
        return;
      }
      void withJpegDensity(blob, 240).then((jpeg) => {
        resolve(new File([jpeg], name, { type: "image/jpeg", lastModified: Date.now() }));
      }).catch(reject);
    }, "image/jpeg", 0.96);
  });
}

async function createPdf(pages: File[]) {
  const { jsPDF } = await import("jspdf");
  const pageSizes: Array<{
    widthMm: number;
    heightMm: number;
    orientation: "landscape" | "portrait";
  }> = [];
  for (const page of pages) {
    const image = await createImageBitmap(page);
    try {
      const widthMm = image.width * 25.4 / 240;
      const heightMm = image.height * 25.4 / 240;
      pageSizes.push({
        widthMm,
        heightMm,
        orientation: widthMm > heightMm ? "landscape" as const : "portrait" as const,
      });
    } finally {
      image.close();
    }
  }

  const firstPage = pageSizes[0];
  if (!firstPage) throw new Error("Add at least one scanned page before exporting.");
  const pdf = new jsPDF({
    unit: "mm",
    format: [firstPage.widthMm, firstPage.heightMm],
    orientation: firstPage.orientation,
    compress: true,
  });

  for (const [index, page] of pages.entries()) {
    const size = pageSizes[index];
    if (index > 0) pdf.addPage([size.widthMm, size.heightMm], size.orientation);
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read scan for PDF export."));
      reader.onerror = () => reject(new Error("Could not read scan for PDF export."));
      reader.readAsDataURL(page);
    });
    pdf.addImage(dataUrl, "JPEG", 0, 0, size.widthMm, size.heightMm, undefined, "FAST");
  }

  return new File([pdf.output("arraybuffer")], `scanned-document-${Date.now()}.pdf`, {
    type: "application/pdf",
    lastModified: Date.now(),
  });
}

export function DocumentScanner({ onScans }: DocumentScannerProps) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<"camera" | "edit">("camera");
  const [facingMode, setFacingMode] = useState<CameraFacingMode>("environment");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceDimensions, setSourceDimensions] = useState<{ width: number; height: number } | null>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const [corners, setCorners] = useState<ScanPoint[]>(fullFrame);
  const [autoDetected, setAutoDetected] = useState(false);
  const dragCornerRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [filter, setFilter] = useState<ScanFilter>("enhanced");
  const [finalFile, setFinalFile] = useState<File | null>(null);
  const [finalUrl, setFinalUrl] = useState("");
  const [pixelSize, setPixelSize] = useState<{ width: number; height: number } | null>(null);
  const [pages, setPages] = useState<File[]>([]);
  const [saveAs, setSaveAs] = useState<"pdf" | "images">("pdf");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { videoRef, cameraCount, error: cameraError, starting } = useCameraStream(
    open && stage === "camera",
    facingMode,
  );

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      if (finalUrl) URL.revokeObjectURL(finalUrl);
    };
  }, [finalUrl]);

  function clearCurrentPage() {
    sourceImageRef.current = null;
    setSourceUrl("");
    setSourceDimensions(null);
    setCorners(fullFrame);
    setAutoDetected(false);
    setFinalFile(null);
    setFinalUrl("");
    setPixelSize(null);
    setFilter("enhanced");
    setError("");
  }

  function closeScanner() {
    setOpen(false);
    setStage("camera");
    setPages([]);
    clearCurrentPage();
  }

  async function capture() {
    const video = videoRef.current;
    if (!video) {
      setError("The camera is not ready. Please try again.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const file = await captureCameraFrame(video);
      const image = await decodeImage(file);
      sourceImageRef.current = image;
      setSourceUrl(image.src);
      setSourceDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      setStage("edit");
      try {
        const detected = await detectDocumentCorners(image);
        setCorners(detected || fullFrame);
        setAutoDetected(Boolean(detected));
        if (!detected) {
          setError("Document edges were not detected confidently. Drag the four corner handles to outline the page.");
        }
      } catch (caught) {
        setCorners(fullFrame);
        setAutoDetected(false);
        setError(caught instanceof Error ? `Automatic edge detection failed: ${caught.message}` : "Automatic edge detection failed. Adjust the page corners manually.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not capture the document.");
    } finally {
      setBusy(false);
    }
  }

  async function previewFinalScan() {
    const image = sourceImageRef.current;
    if (!image) {
      setError("Capture a document before previewing the scan.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await renderScannedDocument(image, corners, filter);
      const file = new File([result.blob], `scan-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      setFinalFile(file);
      setFinalUrl(URL.createObjectURL(file));
      setPixelSize({ width: result.width, height: result.height });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not process the document scan.");
    } finally {
      setBusy(false);
    }
  }

  async function rotateFinalScan() {
    if (!finalFile) return;
    setBusy(true);
    setError("");
    try {
      const image = await createImageBitmap(finalFile);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = image.height;
        canvas.height = image.width;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not rotate the scan.");
        context.translate(canvas.width, 0);
        context.rotate(Math.PI / 2);
        context.drawImage(image, 0, 0);
        const rotated = await createFileFromCanvas(canvas, finalFile.name);
        setFinalFile(rotated);
        setFinalUrl(URL.createObjectURL(rotated));
        setPixelSize({ width: canvas.width, height: canvas.height });
      } finally {
        image.close();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not rotate the scan.");
    } finally {
      setBusy(false);
    }
  }

  function retake() {
    clearCurrentPage();
    setStage("camera");
  }

  function adjustCrop() {
    setFinalFile(null);
    setFinalUrl("");
    setPixelSize(null);
  }

  function addAnotherPage() {
    if (!finalFile) return;
    setPages((current) => [...current, finalFile]);
    clearCurrentPage();
    setStage("camera");
  }

  async function finishScan(pendingPages: File[]) {
    if (!pendingPages.length) return;
    setBusy(true);
    setError("");
    try {
      onScans(saveAs === "pdf" ? [await createPdf(pendingPages)] : pendingPages);
      closeScanner();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not export the scanned pages.");
    } finally {
      setBusy(false);
    }
  }

  function moveCorner(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragCornerRef.current === null || !svgRef.current) return;
    const bounds = svgRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    const index = dragCornerRef.current;
    setCorners((current) => current.map((corner, cornerIndex) =>
      cornerIndex === index ? { x, y } : corner,
    ));
  }

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setError(""); }} className="inline-flex min-h-11 items-center rounded-xl bg-[#26744d] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]">
        <Camera size={17} className="mr-2" />Scan Document
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-2 sm:items-center sm:p-5">
          <section role="dialog" aria-modal="true" aria-labelledby="document-scanner-title" className="my-auto w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
              <div>
                <h2 id="document-scanner-title" className="font-bold">Document Scanner</h2>
                {pages.length > 0 && <p className="mt-1 text-xs text-slate-500">{pages.length} page{pages.length === 1 ? "" : "s"} ready</p>}
              </div>
              <button type="button" onClick={closeScanner} aria-label="Close document scanner" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
            </header>
            <div className="max-h-[calc(100dvh-72px)] overflow-y-auto p-3 sm:p-5">
              {stage === "camera" ? (
                <div>
                  <div className="relative grid aspect-[4/3] max-h-[55dvh] place-items-center overflow-hidden rounded-xl bg-slate-950">
                    <video ref={videoRef} autoPlay playsInline muted aria-label="Live document camera preview" className="h-full w-full object-contain" />
                    {starting && <div className="absolute inset-0 grid place-items-center bg-slate-950/80 text-white"><span className="flex items-center gap-2 text-sm"><LoaderCircle size={18} className="animate-spin" />Starting camera…</span></div>}
                    {cameraError && <div className="absolute inset-0 grid place-items-center bg-slate-950 px-6 text-center text-sm text-white">{cameraError}</div>}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label htmlFor="scanner-camera-choice" className="text-xs font-semibold text-slate-600">Camera</label>
                    <select id="scanner-camera-choice" value={facingMode} onChange={(event) => setFacingMode(event.target.value as CameraFacingMode)} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                      <option value="environment">Rear Camera (Back Camera)</option>
                      <option value="user">Front Camera (Selfie Camera)</option>
                    </select>
                    {cameraCount === 1 && <span className="w-full text-xs text-slate-500">Only one camera is available; this device may not support switching.</span>}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Use bright, even light and keep all four document edges in frame. Scans are processed locally in your browser.</p>
                  {pages.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2">{pages.map((page, index) => <span key={`${page.name}-${index}`} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">Page {index + 1}</span>)}</div>}
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    {pages.length > 0 && <button type="button" onClick={() => void finishScan(pages)} disabled={busy} className="inline-flex h-11 items-center rounded-xl border px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50"><Check size={16} className="mr-2" />Finish {pages.length} page{pages.length === 1 ? "" : "s"}</button>}
                    <button type="button" onClick={() => void capture()} disabled={starting || Boolean(cameraError) || busy} className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50">{busy ? <LoaderCircle size={16} className="mr-2 animate-spin" /> : <Camera size={16} className="mr-2" />}Capture page</button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-xl bg-slate-100 p-2">
                    {finalUrl ? (
                      <Image src={finalUrl} alt="Processed document scan preview" width={pixelSize?.width || 1200} height={pixelSize?.height || 1600} unoptimized className="max-h-[50dvh] w-auto max-w-full object-contain" />
                    ) : (
                      <div className="relative mx-auto flex max-h-[50dvh] w-fit max-w-full items-center justify-center">
                        {sourceUrl && <Image src={sourceUrl} alt="Captured document with detected corners" width={sourceDimensions?.width || 1200} height={sourceDimensions?.height || 1600} unoptimized className="max-h-[50dvh] w-auto max-w-full select-none object-contain" />}
                        {sourceUrl && (
                          <svg
                            ref={svgRef}
                            viewBox="0 0 1000 1000"
                            preserveAspectRatio="none"
                            className="absolute inset-0 h-full w-full touch-none"
                            onPointerMove={moveCorner}
                            onPointerUp={() => { dragCornerRef.current = null; }}
                            onPointerCancel={() => { dragCornerRef.current = null; }}
                          >
                            <polygon points={corners.map((point) => `${point.x * 1000},${point.y * 1000}`).join(" ")} fill="rgba(38,116,77,.12)" stroke="#38b66b" strokeWidth="5" />
                            {corners.map((point, index) => (
                              <circle
                                key={index}
                                cx={point.x * 1000}
                                cy={point.y * 1000}
                                r="24"
                                fill="#ffffff"
                                stroke="#26744d"
                                strokeWidth="8"
                                className="cursor-grab touch-none"
                                onPointerDown={(event) => {
                                  event.stopPropagation();
                                  dragCornerRef.current = index;
                                  event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                                }}
                                onKeyDown={(event) => {
                                  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
                                  event.preventDefault();
                                  const offsets = {
                                    ArrowUp: { x: 0, y: -0.01 },
                                    ArrowDown: { x: 0, y: 0.01 },
                                    ArrowLeft: { x: -0.01, y: 0 },
                                    ArrowRight: { x: 0.01, y: 0 },
                                  };
                                  const offset = offsets[event.key as keyof typeof offsets];
                                  setCorners((current) => current.map((corner, cornerIndex) =>
                                    cornerIndex === index
                                      ? { x: Math.max(0, Math.min(1, corner.x + offset.x)), y: Math.max(0, Math.min(1, corner.y + offset.y)) }
                                      : corner,
                                  ));
                                }}
                                role="slider"
                                aria-label={`Document corner ${index + 1}`}
                                aria-valuetext={`${Math.round(point.x * 100)}% from left, ${Math.round(point.y * 100)}% from top`}
                                tabIndex={0}
                              />
                            ))}
                          </svg>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600">Scan filter
                      <select value={filter} onChange={(event) => { setFilter(event.target.value as ScanFilter); setFinalFile(null); setFinalUrl(""); setPixelSize(null); }} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="original">Original Color</option>
                        <option value="enhanced">Enhanced Color</option>
                        <option value="grayscale">Grayscale</option>
                        <option value="black-white">Black and White</option>
                      </select>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void rotateFinalScan()} disabled={!finalFile || busy} className="inline-flex h-10 items-center rounded-lg border px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"><RotateCw size={15} className="mr-2" />Rotate 90°</button>
                      <button type="button" onClick={adjustCrop} disabled={!finalFile} className="inline-flex h-10 items-center rounded-lg border px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">Adjust cropping</button>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{autoDetected ? "Document edges detected automatically; drag corners to refine." : "Adjust the four handles to outline the document."}</span>
                    {pixelSize && <span>{pixelSize.width} × {pixelSize.height} px · 240 DPI</span>}
                  </div>
                  {pages.length > 0 && <p className="mt-2 text-xs font-medium text-emerald-800">{pages.length} earlier page{pages.length === 1 ? "" : "s"} queued for this scan.</p>}
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={retake} disabled={busy} className="inline-flex h-11 items-center rounded-xl border px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50"><RotateCcw size={16} className="mr-2" />Retake Scan</button>
                    {!finalFile ? (
                      <button type="button" onClick={() => void previewFinalScan()} disabled={busy} className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50">{busy ? <LoaderCircle size={16} className="mr-2 animate-spin" /> : <FileImage size={16} className="mr-2" />}Preview Final Scan</button>
                    ) : (
                      <>
                        <button type="button" onClick={addAnotherPage} disabled={busy} className="inline-flex h-11 items-center rounded-xl border px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50"><FileText size={16} className="mr-2" />Add Page</button>
                        <label className="flex h-11 items-center gap-2 rounded-xl border px-3 text-xs font-semibold text-slate-600">Save as
                          <select value={saveAs} onChange={(event) => setSaveAs(event.target.value as "pdf" | "images")} className="h-9 rounded-lg border-0 bg-transparent text-sm font-bold text-slate-800">
                            <option value="pdf">PDF</option>
                            <option value="images">Images</option>
                          </select>
                        </label>
                        <button type="button" onClick={() => void finishScan([...pages, finalFile])} disabled={busy} className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50"><Check size={16} className="mr-2" />Confirm and Save</button>
                      </>
                    )}
                  </div>
                </div>
              )}
              {error && <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
              <p className="mt-3 text-xs text-slate-500">Scans are processed on this device. Image dimensions are preserved (up to 3500 px per side) and JPEG output is tagged at 240 DPI; no pixels are invented to meet the DPI target.</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
