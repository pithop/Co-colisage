import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
  SwitchCamera,
  Upload,
  VideoOff,
} from "lucide-react";

export interface CameraCaptureProps {
  mode?: "user" | "environment";
  label?: string;
  captureLabel?: string;
  acceptFiles?: string;
  onCapture: (file: File, previewUrl: string) => void;
  onError?: (msg: string) => void;
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  mode = "environment",
  label = "Capture caméra",
  captureLabel = "Prendre une photo",
  acceptFiles = "image/jpeg,image/png,image/webp,application/pdf",
  onCapture,
  onError,
}) => {
  const inputId = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountIdRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [facingMode, setFacingMode] = useState<"user" | "environment">(mode);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [capturedName, setCapturedName] = useState<string | null>(null);

  useEffect(() => {
    setFacingMode(mode);
  }, [mode]);

  const stopStream = useCallback(() => {
    mountIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraReady(false);
    setStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      mountIdRef.current += 1;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const reportError = useCallback((message: string) => {
    setErrorMsg(message);
    onErrorRef.current?.(message);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: "user" | "environment" = facingMode) => {
      stopStream();
      const requestId = ++mountIdRef.current;
      setErrorMsg(null);
      setStarting(true);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("UNSUPPORTED");
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1280 },
            },
            audio: false,
          });
        } catch (primaryErr) {
          if (
            primaryErr instanceof DOMException &&
            primaryErr.name === "OverconstrainedError"
          ) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 1280 } },
              audio: false,
            });
          } else {
            throw primaryErr;
          }
        }

        if (mountIdRef.current !== requestId) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        setCameraActive(true);

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          setCameraActive(false);
          setStarting(false);
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();

        if (mountIdRef.current !== requestId) {
          stream.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          return;
        }

        setCameraReady(true);
        setStarting(false);
      } catch (err) {
        stopStream();
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          reportError(
            "Accès à la caméra refusé. Autorisez la caméra ou importez un fichier ci-dessous.",
          );
        } else if (err instanceof DOMException && err.name === "NotFoundError") {
          reportError(
            "Aucune caméra détectée sur cet appareil. Utilisez l’import de fichier.",
          );
        } else {
          reportError(
            "Caméra indisponible dans ce navigateur. Utilisez l’import de fichier.",
          );
        }
      }
    },
    [facingMode, reportError, stopStream],
  );

  const handleToggleFacing = () => {
    const nextFacing: "user" | "environment" =
      facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextFacing);
    if (cameraActive) {
      void startCamera(nextFacing);
    }
  };

  const handleCaptureFrame = () => {
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
      reportError("Flux vidéo non prêt pour la capture.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reportError("Impossible d’initialiser le canevas de capture.");
      return;
    }

    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const previewUrl = canvas.toDataURL("image/jpeg", 0.92);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reportError("Échec de l’encodage JPEG.");
          return;
        }
        const file = new File([blob], `capture-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setCapturedPreview(previewUrl);
        setCapturedName(file.name);
        setErrorMsg(null);
        stopStream();
        onCapture(file, previewUrl);
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const previewUrl =
        typeof reader.result === "string" ? reader.result : "";
      setCapturedPreview(file.type.startsWith("image/") ? previewUrl : null);
      setCapturedName(file.name);
      setErrorMsg(null);
      stopStream();
      onCapture(file, previewUrl);
    };
    reader.onerror = () => {
      reportError("Impossible de lire le fichier sélectionné.");
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          {label}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleFacing}
            aria-label={
              facingMode === "environment"
                ? "Passer à la caméra avant"
                : "Passer à la caméra arrière"
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
            <span>{facingMode === "environment" ? "Arrière" : "Avant"}</span>
          </button>

          {cameraActive ? (
            <button
              type="button"
              onClick={stopStream}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
            >
              <VideoOff className="w-3.5 h-3.5" />
              <span>Arrêter</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={starting}
              onClick={() => void startCamera(facingMode)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-[11px] font-semibold text-white transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{starting ? "Activation..." : "Ouvrir caméra"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live WebRTC viewfinder */}
      <div
        className={`relative w-full overflow-hidden rounded-xl bg-slate-950 border border-slate-800 ${
          cameraActive ? "h-56" : "hidden"
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label={label}
          className="w-full h-full object-cover"
        />
        {/* Alignment guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 border-2 border-dashed border-blue-400/70 rounded-lg"
        >
          <span className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-2 border-l-2 border-blue-400 rounded-tl" />
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-2 border-r-2 border-blue-400 rounded-tr" />
          <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-2 border-l-2 border-blue-400 rounded-bl" />
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-2 border-r-2 border-blue-400 rounded-br" />
        </div>

        {cameraReady && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <button
              type="button"
              onClick={handleCaptureFrame}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-slate-900 font-bold text-xs shadow-lg hover:bg-slate-100 active:scale-95 transition-all"
            >
              <Camera className="w-4 h-4 text-blue-600" />
              <span>{captureLabel}</span>
            </button>
          </div>
        )}
      </div>

      {/* Captured preview */}
      {!cameraActive && capturedName && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Aperçu capturé"
                className="w-12 h-12 rounded-lg object-cover border border-emerald-300 dark:border-emerald-700 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                Fichier prêt
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                {capturedName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void startCamera(facingMode)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reprendre</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-[11px] text-amber-900 dark:text-amber-200"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* File upload fallback */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept={acceptFiles}
          className="sr-only"
          onChange={handleFileChange}
        />
        <label
          htmlFor={inputId}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Importer un fichier</span>
        </label>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Caméra ou fichier local
        </span>
      </div>
    </div>
  );
};
