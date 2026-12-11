import { Download, ExternalLink, FileText } from "lucide-react";
import Image from "next/image";

type FilePreviewProps = {
  name: string;
  mimeType: string | null;
  previewUrl: string;
  downloadUrl: string;
};

export function FilePreview({ name, mimeType, previewUrl, downloadUrl }: FilePreviewProps) {
  const lowercaseName = name.toLowerCase();
  const isImage =
    mimeType?.startsWith("image/") ||
    /\.(jpe?g|png)$/.test(lowercaseName);
  const isPdf = mimeType === "application/pdf" || lowercaseName.endsWith(".pdf");

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {isImage && (
        <a href={previewUrl} target="_blank" rel="noreferrer" aria-label={`Open ${name} image`}>
          <Image
            src={previewUrl}
            alt={name}
            width={1200}
            height={800}
            unoptimized
            loading="lazy"
            decoding="async"
            className="max-h-[420px] w-full bg-slate-50 object-contain"
          />
        </a>
      )}
      {isPdf && (
        <iframe
          src={previewUrl}
          title={`PDF preview: ${name}`}
          loading="lazy"
          className="h-[420px] w-full bg-slate-50"
        />
      )}
      {!isImage && !isPdf && (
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
        <a href={previewUrl} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Open ${name}`}>
          <ExternalLink size={17} />
        </a>
        <a href={downloadUrl} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Download ${name}`}>
          <Download size={17} />
        </a>
      </div>
    </article>
  );
}
