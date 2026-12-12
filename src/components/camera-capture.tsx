"use client";

import { useEffect, useId, useState } from "react";
import { Camera, Check, LoaderCircle, RotateCcw, X } from "lucide-react";
import Image from "next/image";
import { CameraFacingMode, useCameraStream } from "@/hooks/use-camera-stream";

type CameraCaptureProps = {
  label: string;
  facingMode: CameraFacingMode;
  allowFacingModeSwitch?: boolean;
  onCapture: (file: File) => void;
};

export function CameraCapture({
  label,
  facingMode,
  allowFacingModeSwitch = true,
  onCapture,
}: CameraCaptureProps) {
  const [open, setOpen] = useState(false);
  const [activeFacingMode, setActiveFacingMode] = useState(facingMode);
  const [previewUrl, setPreviewUrl] = useState("");
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedSize, setCapturedSize] = useState<{ width: number; height: number } | null>(null);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  const [captureError, setCaptureError] = useState("");
  const titleId = useId();
  const cameraChoiceId = useId();
  const { videoRef, cameraCount, error: cameraError, starting } = useCameraStream(
    open && !previewUrl,
    activeFacingMode,
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function close() {
    setOpen(false);
    setPreviewUrl("");
    setCapturedFile(null);
    setCapturedSize(null);
    setFrameSize(null);
    setCaptureError("");
  }

  async function capture() {
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
      setCaptureError("The camera is not ready yet. Wait for the preview, then try again.");
      return;
    }

    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the captured image.");

      if (activeFacingMode === "user") {
        context.translate(canvas.width, 0);
        context.scale(-1, 1);
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => result
            ? resolve(result)
            : reject(new Error("Could not create the captured image.")),
          "image/jpeg",
          0.96,
        );
      });
      const file = new File([blob], `camera-capture-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      setCapturedFile(file);
      setFrameSize({ width: canvas.width, height: canvas.height });
      setCapturedSize({ width: canvas.width, height: canvas.height });
      setPreviewUrl(URL.createObjectURL(file));
      setCaptureError("");
    } catch (caught) {
      setCaptureError(caught instanceof Error ? caught.message : "Could not capture the image. Please try again.");
    }
  }

  function retake() {
    setPreviewUrl("");
    setCapturedFile(null);
    setCapturedSize(null);
    setCaptureError("");
  }

  function onVideoMetadata(event: React.SyntheticEvent<HTMLVideoElement>) {
    const { videoWidth, videoHeight } = event.currentTarget;
    if (videoWidth > 0 && videoHeight > 0) setFrameSize({ width: videoWidth, height: videoHeight });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setCaptureError("");
        }}
        className="inline-flex min-h-11 items-center rounded-xl bg-[#26744d] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]"
      >
        <Camera size={17} className="mr-2" />
        {label}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/70 p-3 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="my-auto max-h-[calc(100dvh-24px)] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl sm:max-h-[calc(100dvh-48px)]"
          >
            <header className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
              <h2 id={titleId} className="font-bold">{label}</h2>
              <button type="button" onClick={close} aria-label="Close camera" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={20} />
              </button>
            </header>
            <div className="p-4 sm:p-5">
              <div
                className="relative mx-auto grid w-full place-items-center overflow-hidden rounded-xl bg-slate-950"
                style={{
                  aspectRatio: frameSize ? frameSize.width / frameSize.height : 4 / 3,
                  maxHeight: "60dvh",
                }}
              >
                {!previewUrl && (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={onVideoMetadata}
                    aria-label="Live camera preview"
                    className="absolute inset-0 h-full w-full object-contain"
                    style={{ transform: activeFacingMode === "user" ? "scaleX(-1)" : undefined }}
                  />
                )}
                {previewUrl && capturedSize && (
                  <Image
                    src={previewUrl}
                    alt="Captured photo preview"
                    width={capturedSize.width}
                    height={capturedSize.height}
                    unoptimized
                    className="absolute inset-0 h-full w-full object-contain"
                  />
                )}
                {starting && !previewUrl && (
                  <div className="absolute inset-0 grid place-items-center bg-slate-950/80 text-white">
                    <span className="flex items-center gap-2 text-sm"><LoaderCircle size={18} className="animate-spin" />Starting camera…</span>
                  </div>
                )}
                {cameraError && !previewUrl && (
                  <div role="alert" className="absolute inset-0 grid place-items-center bg-slate-950 px-6 text-center text-sm text-white">
                    <p>{cameraError}</p>
                  </div>
                )}
              </div>
              {captureError && <p role="alert" className="mt-3 text-sm text-red-700">{captureError}</p>}
              {!previewUrl && allowFacingModeSwitch && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor={cameraChoiceId} className="text-xs font-semibold text-slate-600">Camera</label>
                  <select
                    id={cameraChoiceId}
                    value={activeFacingMode}
                    onChange={(event) => {
                      setFrameSize(null);
                      setCaptureError("");
                      setActiveFacingMode(event.target.value as CameraFacingMode);
                    }}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="user">Front Camera (Selfie Camera)</option>
                    <option value="environment">Rear Camera (Back Camera)</option>
                  </select>
                  {cameraCount === 1 && <span className="w-full text-xs text-slate-500">Only one camera is available; this device may not support switching.</span>}
                </div>
              )}
              <p className="mt-3 text-xs text-slate-500">
                {activeFacingMode === "user"
                  ? "The selfie preview and captured photo use the same mirrored orientation."
                  : "The full camera frame is preserved without cropping or resizing."}
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                {previewUrl ? (
                  <>
                    <button type="button" onClick={retake} className="inline-flex h-11 items-center rounded-xl border px-4 text-sm font-bold hover:bg-slate-50"><RotateCcw size={16} className="mr-2" />Retake</button>
                    <button
                      type="button"
                      disabled={!capturedFile}
                      onClick={() => {
                        if (!capturedFile) return;
                        onCapture(capturedFile);
                        close();
                      }}
                      className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50"
                    >
                      <Check size={16} className="mr-2" />Use photo
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => void capture()} disabled={starting || Boolean(cameraError)} className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50">
                    {starting ? <LoaderCircle size={16} className="mr-2 animate-spin" /> : <Camera size={16} className="mr-2" />}
                    Capture
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
