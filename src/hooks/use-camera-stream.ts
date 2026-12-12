"use client";

import { useEffect, useRef, useState } from "react";

export type CameraFacingMode = "environment" | "user";

function errorName(error: unknown) {
  if (error instanceof DOMException) return error.name;
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    typeof error.name === "string"
  ) {
    return error.name;
  }
  return "";
}

function cameraErrorMessage(error: unknown) {
  const name = errorName(error);
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera access was denied. Allow camera permission in your browser settings, or choose a file instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found on this device. Choose a file instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is already in use or unavailable. Close other apps using it and try again.";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "This camera cannot provide a compatible video stream. Try the other camera or choose a file instead.";
  }
  return "Could not start the camera. Check browser permissions or choose a file instead.";
}

function mayRetryWithoutExactFacingMode(error: unknown) {
  return [
    "OverconstrainedError",
    "ConstraintNotSatisfiedError",
    "NotFoundError",
    "DevicesNotFoundError",
    "TypeError",
  ].includes(errorName(error));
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
      setCameraCount(0);
      if (!mediaDevices?.getUserMedia) {
        setError("Camera access is not available in this browser or page. Use a secure connection or choose a file instead.");
        setStarting(false);
        return;
      }

      const baseConstraints: MediaTrackConstraints = {
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        aspectRatio: { ideal: 16 / 9 },
      };

      try {
        try {
          stream = await mediaDevices.getUserMedia({
            video: { ...baseConstraints, facingMode: { exact: facingMode } },
            audio: false,
          });
        } catch (caught) {
          if (!mayRetryWithoutExactFacingMode(caught)) throw caught;
          stream = await mediaDevices.getUserMedia({
            video: { ...baseConstraints, facingMode: { ideal: facingMode } },
            audio: false,
          });
        }

        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (!videoElement) throw new Error("The camera preview is unavailable. Close and reopen the camera.");
        videoElement.srcObject = stream;
        await videoElement.play();

        const availableCameras = await mediaDevices.enumerateDevices().catch(() => []);
        if (!disposed) {
          setCameraCount(availableCameras.filter((device) => device.kind === "videoinput").length);
        }
      } catch (caught) {
        stream?.getTracks().forEach((track) => track.stop());
        if (videoElement) videoElement.srcObject = null;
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
