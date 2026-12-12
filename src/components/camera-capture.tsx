"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, LoaderCircle, RotateCcw, X } from "lucide-react";
import Image from "next/image";

type CameraCaptureProps = {
  label: string;
  facingMode: "environment" | "user";
  onCapture: (file: File) => void;
};

function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera access was denied. Allow camera permission in your browser settings, or choose a file instead.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device. Choose a file instead.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is already in use or unavailable. Close other apps using it and try again.";
    }
  }
  return "Could not start the camera. Check browser permissions or choose a file instead.";
}

export function CameraCapture({ label, facingMode, onCapture }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [open, setOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let disposed = false;

    async function startCamera() {
      setStarting(true);
      setError("");
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access is not available in this browser or page. Use a secure connection or choose a file instead.");
        setStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch (caught) {
        if (!disposed) setError(cameraErrorMessage(caught));
      } finally {
        if (!disposed) setStarting(false);
      }
    }

    void startCamera();
    return () => {
      disposed = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [facingMode, open]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function close() {
    setOpen(false);
    setPreviewUrl("");
    setCapturedFile(null);
    setError("");
  }

  async function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setError("The camera is not ready yet. Please wait a moment and try again.");
      return;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1920 / video.videoWidth, 1920 / video.videoHeight);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Could not prepare the captured image. Please try again.");
      return;
    }
    context.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    if (!blob) {
      setError("Could not create the captured image. Please try again.");
      return;
    }

    const file = new File([blob], `camera-capture-${Date.now()}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    setCapturedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError("");
  }

  function retake() {
    setPreviewUrl("");
    setCapturedFile(null);
    setError("");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center rounded-xl bg-[#26744d] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]"
      >
        <Camera size={17} className="mr-2" />
        {label}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-3 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="camera-dialog-title"
            className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
              <h2 id="camera-dialog-title" className="font-bold">{label}</h2>
              <button type="button" onClick={close} aria-label="Close camera" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={20} />
              </button>
            </header>
            <div className="p-4 sm:p-5">
              <div className="relative grid aspect-[4/3] max-h-[60vh] place-items-center overflow-hidden rounded-xl bg-slate-950">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Camera preview"
                  className={`h-full w-full object-contain ${previewUrl ? "hidden" : ""}`}
                />
                {previewUrl && <Image src={previewUrl} alt="Captured image preview" width={720} height={540} unoptimized className="h-full w-full object-contain" />}
                {starting && !previewUrl && (
                  <div className="absolute inset-0 grid place-items-center bg-slate-950 text-white">
                    <span className="flex items-center gap-2 text-sm"><LoaderCircle size={18} className="animate-spin" />Starting camera…</span>
                  </div>
                )}
                {error && !previewUrl && (
                  <div className="absolute inset-0 grid place-items-center bg-slate-950 px-6 text-center text-sm text-white">
                    <p>{error}</p>
                  </div>
                )}
              </div>
              {error && previewUrl && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
              <p className="mt-3 text-xs text-slate-500">Your camera image is only saved after you confirm it and save this client.</p>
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
                  <button type="button" onClick={() => void capture()} disabled={starting || Boolean(error)} className="inline-flex h-11 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white hover:bg-[#1d6040] disabled:opacity-50">
                    <Camera size={16} className="mr-2" />Capture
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
