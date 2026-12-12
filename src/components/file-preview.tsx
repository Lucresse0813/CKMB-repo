"use client";

import { useState } from "react";
import { Download, ExternalLink, FileText, Minus, Plus, RotateCcw } from "lucide-react";
import Image from "next/image";

type FilePreviewProps = {
  name: string;
  mimeType: string | null;
  previewUrl: string;
  downloadUrl: string;
  unavailable?: boolean;
};

export function FilePreview({ name, mimeType, previewUrl, downloadUrl, unavailable = false }: FilePreviewProps) {
  const [zoom, setZoom] = useState(1);
  const lowercaseName = name.toLowerCase();
  const isImage =
    mimeType?.startsWith("image/") ||
    /\.(jpe?g|png)$/.test(lowercaseName);
  const isPdf = mimeType === "application/pdf" || lowercaseName.endsWith(".pdf");

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {unavailable ? (
        <div role="status" className="grid min-h-32 place-items-center bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
          <div>
            <FileText size={28} className="mx-auto" />
            <p className="mt-2 font-semibold">This file is missing from storage.</p>
            <p className="mt-1 text-xs">Edit the client record and upload the file again.</p>
          </div>
        </div>
      ) : isImage && (
        <div className="relative bg-slate-50">
          <div className="max-h-[min(65svh,420px)] overflow-auto">
            <div
              className="relative mx-auto"
              style={{
                width: `${zoom * 100}%`,
                height: `min(${zoom * 65}svh, ${zoom * 420}px)`,
              }}
            >
              <Image
                src={previewUrl}
                alt={name}
                unoptimized
                loading="lazy"
                decoding="async"
                sizes="100vw"
                fill
                className="object-contain"
              />
            </div>
          </div>
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-sm">
            <button type="button" onClick={() => setZoom((value) => Math.max(1, value - 0.5))} disabled={zoom === 1} aria-label={`Zoom out ${name}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><Minus size={16} /></button>
            <span aria-live="polite" className="min-w-10 text-center text-xs font-semibold text-slate-600">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((value) => Math.min(3, value + 0.5))} disabled={zoom === 3} aria-label={`Zoom in ${name}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={16} /></button>
            <button type="button" onClick={() => setZoom(1)} disabled={zoom === 1} aria-label={`Reset zoom ${name}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><RotateCcw size={15} /></button>
          </div>
        </div>
      )}
      {!unavailable && isPdf && (
        <iframe
          src={previewUrl}
          title={`PDF preview: ${name}`}
          loading="lazy"
          className="h-[420px] w-full bg-slate-50"
        />
      )}
      {!unavailable && !isImage && !isPdf && (
        <div className="grid h-32 place-items-center bg-slate-50 text-slate-400">
          <div className="text-center">
            <FileText size={28} className="mx-auto" />
            <p className="mt-2 text-xs">Preview unavailable for this file type</p>
          </div>
        </div>
      )}
      <div className="flex items-center gap-3 border-t px-4 py-3">
        <FileText size={18} className="shrink-0 text-[#26744d]" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={name}>{name}</p>
        {!unavailable && (
          <>
            <a href={previewUrl} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Open ${name}`}>
              <ExternalLink size={17} />
            </a>
            <a href={downloadUrl} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Download ${name}`}>
              <Download size={17} />
            </a>
          </>
        )}
      </div>
    </article>
  );
}
