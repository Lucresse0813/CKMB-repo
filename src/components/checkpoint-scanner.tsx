"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Camera, CircleCheck, CircleX, LoaderCircle, RotateCcw, ScanLine, ShieldAlert, UserRound, X } from "lucide-react";

type Checkpoint = { id: string; name: string; location: string };
type ScannedClientDetails = {
  full_name: string;
  profile_image_url: string | null;
  contact_number: string | null;
  gender: string | null;
  address: string | null;
  forest_product_type: string | null;
  quantity: number | string | null;
  measurement_unit: string;
  approved_by_name: string | null;
};
type ScanResult = {
  id: string;
  status: "successful" | "invalid" | "already_recorded";
  client_id: string | null;
  client_name: string | null;
  qr_code_id: string | null;
  checkpoint_name: string;
  checkpoint_location: string;
  scanned_by_name: string;
  scanned_at: string;
  client_details?: ScannedClientDetails;
  client_details_error?: string;
};

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "The camera could not be started.";
}

function getScanValue(value: string) {
  if (/^[a-f0-9]{64}$/i.test(value)) return value;
  try {
    const url = new URL(value);
    const match = url.pathname.match(/^\/qr\/([a-f0-9]{64})\/?$/i);
    if (match) return match[1];
  } catch {
    return value;
  }
  return value;
}

export function CheckpointScanner({
  checkpoints,
  assignedCheckpointId,
}: {
  checkpoints: Checkpoint[];
  assignedCheckpointId: string | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const mountedRef = useRef(false);
  const processingRef = useRef(false);
  const [checkpointId, setCheckpointId] = useState(assignedCheckpointId || checkpoints[0]?.id || "");
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [profileImageUnavailable, setProfileImageUnavailable] = useState(false);

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    const stream = videoRef.current?.srcObject;
    if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setScanning(false);
  }

  useEffect(() => {
    mountedRef.current = true;
    const video = videoRef.current;
    return () => {
      mountedRef.current = false;
      controlsRef.current?.stop();
      const stream = video?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function submitScan(value: string) {
    if (processingRef.current) return;
    processingRef.current = true;
    stopCamera();
    setSaving(true);
    setError("");

    try {
      const response = await fetch("/api/checkpoint/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qrValue: getScanValue(value),
          requestId: crypto.randomUUID(),
          checkpointId,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The scan could not be recorded.");
      setProfileImageUnavailable(false);
      setResult(body as ScanResult);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      processingRef.current = false;
      setSaving(false);
    }
  }

  async function startCamera() {
    if (!checkpointId) {
      setError("Select an active checkpoint first.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support camera access. Open this page in a current browser over HTTPS.");
      return;
    }

    setError("");
    setResult(null);
    setStarting(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      const video = videoRef.current;
      if (!video) throw new Error("The camera preview is unavailable.");

      const controls = await reader.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        video,
        (decoded, _decodeError, scannerControls) => {
          if (!decoded || processingRef.current) return;
          controlsRef.current = scannerControls;
          void submitScan(decoded.getText());
        },
      );
      if (!mountedRef.current) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      setScanning(true);
    } catch (caught) {
      if (mountedRef.current) {
        setError(`${messageFrom(caught)} Check camera permission and try again.`);
      }
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }

  const activeCheckpoint = checkpoints.find((checkpoint) => checkpoint.id === checkpointId);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-[#26744d]">
            <ScanLine size={21} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">Scan a client QR code</h2>
            <p className="mt-1 text-sm text-slate-500">Point the rear camera at the office-issued QR code. The scan is verified and logged securely.</p>
          </div>
        </div>
        {assignedCheckpointId ? (
          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned checkpoint</p>
            <p className="mt-1 font-semibold">{activeCheckpoint?.name}</p>
            <p className="text-sm text-slate-500">{activeCheckpoint?.location}</p>
          </div>
        ) : (
          <label className="mt-4 block text-sm font-semibold text-slate-700">
            Checkpoint
            <select
              value={checkpointId}
              onChange={(event) => setCheckpointId(event.target.value)}
              disabled={scanning || starting || saving}
              className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3"
            >
              {checkpoints.map((checkpoint) => (
                <option key={checkpoint.id} value={checkpoint.id}>
                  {checkpoint.name} — {checkpoint.location}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="p-5 sm:p-6">
        <div className="relative overflow-hidden rounded-xl bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            aria-label="Live rear camera preview for QR scanning"
            className={`aspect-[4/3] max-h-[60vh] w-full object-contain ${scanning ? "block" : "hidden"}`}
          />
          {!scanning && (
            <div className="grid aspect-[4/3] place-items-center px-6 text-center text-white">
              <div>
                <Camera className="mx-auto text-emerald-300" size={38} />
                <p className="mt-3 text-sm text-white/75">Camera preview appears here when scanning starts.</p>
              </div>
            </div>
          )}
          {scanning && <div aria-hidden className="pointer-events-none absolute inset-[14%] rounded-2xl border-2 border-emerald-300/90 shadow-[0_0_0_999px_rgba(0,0,0,.18)]" />}
        </div>

        {error && (
          <div role="alert" className="mt-4 flex gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <ShieldAlert className="mt-0.5 shrink-0" size={17} />{error}
          </div>
        )}

        {result && (
          <div
            role="status"
            className={`mt-4 rounded-xl border p-4 text-slate-900 ${
              result.status === "successful"
                ? "border-emerald-200 bg-emerald-50"
                : result.status === "already_recorded"
                  ? "border-amber-200 bg-amber-50"
                  : "border-red-200 bg-red-50"
            }`}
          >
            <div className="flex items-start gap-3">
              {result.status === "successful" ? (
                <CircleCheck size={21} className="mt-0.5 shrink-0 text-emerald-700" />
              ) : (
                <CircleX size={21} className="mt-0.5 shrink-0 text-amber-700" />
              )}
              <div className="min-w-0">
                <p className="font-bold">
                  {result.status === "successful"
                    ? "Scan successful"
                    : result.status === "already_recorded"
                      ? "Already recorded"
                      : "QR code invalid or inactive"}
                </p>
                {result.client_name && <p className="mt-1 text-sm">Client: <strong>{result.client_name}</strong></p>}
                <p className="mt-1 text-sm">Checkpoint: {result.checkpoint_name} · {result.checkpoint_location}</p>
                {result.qr_code_id && <p className="mt-1 break-all text-xs text-slate-600">QR Code ID: {result.qr_code_id}</p>}
                {result.status === "invalid" && <p className="mt-1 text-sm">This code is not valid, active, or linked to a client.</p>}
                {result.client_details_error && <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">{result.client_details_error}</p>}
              </div>
              <button type="button" onClick={() => setResult(null)} aria-label="Dismiss scan result" className="ml-auto rounded-lg p-1 text-slate-500 hover:bg-black/5">
                <X size={17} />
              </button>
            </div>
            {result.client_details && (
              <section className="mt-4 rounded-xl border border-emerald-200 bg-white p-4 text-black">
                <h3 className="mb-3 text-sm font-bold text-black">Client information shared by this QR code</h3>
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-emerald-50 text-[#26744d]">
                    {result.client_details.profile_image_url && !profileImageUnavailable ? (
                      <Image
                        src={result.client_details.profile_image_url}
                        alt={`Profile photo of ${result.client_details.full_name}`}
                        width={80}
                        height={80}
                        unoptimized
                        className="h-full w-full object-cover"
                        onError={() => setProfileImageUnavailable(true)}
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <UserRound size={28} aria-hidden />
                        <span className="text-[10px] font-semibold">No photo</span>
                      </div>
                    )}
                  </div>
                  <dl className="grid w-full min-w-0 flex-1 gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-semibold uppercase text-black">Full Name</dt>
                      <dd className="mt-1 font-semibold text-black">{result.client_details.full_name}</dd>
                    </div>
                    {result.client_details.contact_number && <div><dt className="text-xs font-semibold uppercase text-black">Contact Number</dt><dd className="mt-1 text-black">{result.client_details.contact_number}</dd></div>}
                    {result.client_details.gender && <div><dt className="text-xs font-semibold uppercase text-black">Gender</dt><dd className="mt-1 text-black">{result.client_details.gender}</dd></div>}
                    {result.client_details.address && <div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-black">Address</dt><dd className="mt-1 break-words text-black">{result.client_details.address}</dd></div>}
                    {result.client_details.forest_product_type && <div><dt className="text-xs font-semibold uppercase text-black">Forest Product</dt><dd className="mt-1 text-black">{result.client_details.forest_product_type}</dd></div>}
                    {result.client_details.quantity !== null && <div><dt className="text-xs font-semibold uppercase text-black">Quantity</dt><dd className="mt-1 text-black">{Number(result.client_details.quantity).toLocaleString()} {result.client_details.measurement_unit === "M3" ? "Cubic Meter (m³)" : "Board Feet (BF)"}</dd></div>}
                    {result.client_details.approved_by_name && <div><dt className="text-xs font-semibold uppercase text-black">Approved By</dt><dd className="mt-1 text-black">{result.client_details.approved_by_name}</dd></div>}
                  </dl>
                </div>
              </section>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {!scanning ? (
            <button
              type="button"
              onClick={startCamera}
              disabled={starting || saving || !checkpointId}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:opacity-60 sm:flex-none"
            >
              {starting ? <LoaderCircle size={17} className="animate-spin" /> : <Camera size={17} />}
              {starting ? "Opening camera…" : "Scan QR Code"}
            </button>
          ) : (
            <button type="button" onClick={stopCamera} className="flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold hover:bg-slate-50">
              <X size={17} /> Stop camera
            </button>
          )}
          {result && (
            <button
              type="button"
              onClick={() => { setResult(null); setError(""); void startCamera(); }}
              disabled={saving || starting}
              className="flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-60"
            >
              <RotateCcw size={16} /> Scan another
            </button>
          )}
          {saving && <p className="flex items-center gap-2 px-2 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin" />Recording scan…</p>}
        </div>
      </div>
    </section>
  );
}
