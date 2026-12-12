"use client";

import { useEffect, useRef, useState } from "react";

export type CameraFacingMode = "environment" | "user";

function facingFromLabel(label: string): CameraFacingMode | null {
  if (/\b(front|selfie|user|facetime)\b/i.test(label)) return "user";
  if (/\b(back|rear|world|environment)\b/i.test(label)) return "environment";
  return null;
}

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

export function useCameraStream(enabled: boolean, facingMode: CameraFacingMode) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraCount, setCameraCount] = useState(0);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;
    const mediaDevices = navigator.mediaDevices;

    async function startCamera() {
      setStarting(true);
      setError("");
      if (!mediaDevices?.getUserMedia) {
        setError("Camera access is not available in this browser or page. Use a secure connection or choose a file instead.");
        setStarting(false);
        return;
      }

      try {
        const knownCameras = await mediaDevices.enumerateDevices().catch(() => []);
        const preferredCamera = knownCameras.find(
          (device) => device.kind === "videoinput" && facingFromLabel(device.label) === facingMode,
        );
        const video: MediaTrackConstraints = {
          width: { ideal: 3840 },
          height: { ideal: 2160 },
          ...(preferredCamera?.deviceId
            ? { deviceId: { exact: preferredCamera.deviceId } }
            : { facingMode: { ideal: facingMode } }),
        };
        try {
          stream = await mediaDevices.getUserMedia({ video, audio: false });
        } catch (cameraError) {
          if (
            !preferredCamera?.deviceId ||
            (cameraError instanceof DOMException &&
              ["NotAllowedError", "SecurityError"].includes(cameraError.name))
          ) throw cameraError;
          stream = await mediaDevices.getUserMedia({
            video: {
              width: { ideal: 3840 },
              height: { ideal: 2160 },
              facingMode: { ideal: facingMode },
            },
            audio: false,
          });
        }
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (videoElement) {
          videoElement.srcObject = stream;
          await videoElement.play().catch(() => undefined);
        }
        const availableCameras = await mediaDevices.enumerateDevices().catch(() => []);
        if (!disposed) {
          setCameraCount(availableCameras.filter((device) => device.kind === "videoinput").length);
        }
      } catch (caught) {
        if (!disposed) setError(cameraErrorMessage(caught));
      } finally {
        if (!disposed) setStarting(false);
      }
    }

    void startCamera();
    return () => {
      disposed = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoElement) videoElement.srcObject = null;
    };
  }, [enabled, facingMode]);

  return { videoRef, cameraCount, error, starting };
}
