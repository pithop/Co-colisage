import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCheck,
  Lock,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Square,
  Upload,
  UserCheck,
  Video,
  X,
} from "lucide-react";
import { useModalFocus } from "../../hooks/useModalFocus";
import { CameraCapture } from "../common/CameraCapture";

export interface DepartureInspectionProof {
  sha256: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  capturedAt: string;
  previewUrl?: string;
}

interface DepartureInspectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  missionSubject?: string;
  meetingPlace?: string;
  participantName?: string;
  onInspectionComplete?: (proof: DepartureInspectionProof) => void;
}

const MAX_RECORDING_SECONDS = 15;

async function computeSha256Hex(blob: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "WebCrypto SHA-256 indisponible dans ce contexte (HTTPS requis).",
    );
  }
  const buffer = await blob.arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function pickSupportedVideoMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export const DepartureInspectionModal: React.FC<
  DepartureInspectionModalProps
> = ({
  isOpen,
  onClose,
  missionSubject,
  meetingPlace,
  participantName,
  onInspectionComplete,
}) => {
  const fileUploadId = useId();
  const sealInputId = useId();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Real checklist + optional snapshot
  const [idMatched, setIdMatched] = useState(false);
  const [parcelInspected, setParcelInspected] = useState(false);
  const [noProhibitedItems, setNoProhibitedItems] = useState(false);
  const [idSnapshot, setIdSnapshot] = useState<{
    fileName: string;
    previewUrl: string;
  } | null>(null);

  // Step 2: Real MediaRecorder + SHA-256
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordSessionRef = useRef(0);
  const objectUrlsRef = useRef<string[]>([]);
  const completedRef = useRef(false);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hashing, setHashing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaRecorderUnavailable, setMediaRecorderUnavailable] =
    useState(false);
  const [proof, setProof] = useState<DepartureInspectionProof | null>(null);

  // Step 3: Seal & digital handover
  const [sealNumber, setSealNumber] = useState("");
  const [signed, setSigned] = useState(false);

  const stopRecordingResources = useCallback(() => {
    recordSessionRef.current += 1;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore if already stopping
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setIsRecording(false);
  }, []);

  const handleClose = useCallback(() => {
    stopRecordingResources();
    onClose();
  }, [onClose, stopRecordingResources]);

  const dialogRef = useModalFocus(isOpen, handleClose);

  useEffect(() => {
    if (!isOpen) {
      stopRecordingResources();
      return;
    }
    completedRef.current = false;
    setStep(1);
    setIdMatched(false);
    setParcelInspected(false);
    setNoProhibitedItems(false);
    setIdSnapshot(null);
    setProof(null);
    setMediaError(null);
    setMediaRecorderUnavailable(
      typeof window === "undefined" ||
        typeof MediaRecorder === "undefined" ||
        !navigator.mediaDevices?.getUserMedia,
    );
    setSealNumber("");
    setSigned(false);
    setElapsedSeconds(0);

    return () => {
      stopRecordingResources();
      if (!completedRef.current) {
        objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
        objectUrlsRef.current = [];
      }
    };
  }, [isOpen, stopRecordingResources]);

  const registerProofFromFile = useCallback(
    async (file: File, existingPreviewUrl?: string) => {
      setHashing(true);
      setMediaError(null);
      try {
        const sha256 = await computeSha256Hex(file);
        let previewUrl = existingPreviewUrl;
        if (!previewUrl) {
          previewUrl = URL.createObjectURL(file);
          objectUrlsRef.current.push(previewUrl);
        }
        setProof({
          sha256,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          capturedAt: new Date().toISOString(),
          previewUrl,
        });
      } catch (err) {
        setMediaError(
          err instanceof Error
            ? err.message
            : "Impossible de calculer l’empreinte SHA-256 du fichier.",
        );
      } finally {
        setHashing(false);
      }
    },
    [],
  );

  const stopVideoRecording = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopRecordingResources();
    }
  }, [stopRecordingResources]);

  const startVideoRecording = async () => {
    stopRecordingResources();
    setMediaError(null);
    setProof(null);
    setElapsedSeconds(0);

    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMediaRecorderUnavailable(true);
      setMediaError(
        "L’enregistrement vidéo MediaRecorder n’est pas disponible sur ce navigateur. Utilisez la capture photo ou l’import de fichier ci-dessous.",
      );
      return;
    }

    const session = ++recordSessionRef.current;

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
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

      if (recordSessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const videoEl = videoPreviewRef.current;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play();
      }

      if (recordSessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const preferredMime = pickSupportedVideoMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        stopRecordingResources();
        setMediaRecorderUnavailable(true);
        setMediaError(
          "Erreur lors de l’enregistrement vidéo. Utilisez la capture photo ou l’import de fichier.",
        );
      };

      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = null;
        }
        recorderRef.current = null;
        setIsRecording(false);

        if (recordSessionRef.current !== session) return;

        const actualMime =
          recorder.mimeType || preferredMime || "video/webm";
        const blob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setMediaError(
            "La vidéo capturée est vide. Réessayez ou importez un fichier.",
          );
          return;
        }

        const ext = actualMime.includes("mp4") ? "mp4" : "webm";
        const file = new File([blob], `inspection-${Date.now()}.${ext}`, {
          type: actualMime,
        });
        void registerProofFromFile(file);
      };

      recorder.start(250);
      setIsRecording(true);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const secs = Math.min(
          MAX_RECORDING_SECONDS,
          Math.floor((Date.now() - startedAt) / 1000),
        );
        setElapsedSeconds(secs);
        if (secs >= MAX_RECORDING_SECONDS) {
          stopVideoRecording();
        }
      }, 250);
    } catch (err) {
      stopRecordingResources();
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setMediaError(
          "Accès caméra refusé. Autorisez la caméra ou importez une vidéo / photo depuis votre appareil.",
        );
      } else {
        setMediaRecorderUnavailable(true);
        setMediaError(
          "Caméra ou MediaRecorder indisponible. Utilisez la capture photo ou l’import de fichier.",
        );
      }
    }
  };

  const handleFallbackFileUpload = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    stopRecordingResources();
    void registerProofFromFile(file);
  };

  const handleResetProof = () => {
    stopRecordingResources();
    setProof(null);
    setElapsedSeconds(0);
    setMediaError(null);
  };

  const handleComplete = () => {
    if (!proof || !sealNumber.trim() || !signed) return;
    completedRef.current = true;
    onInspectionComplete?.(proof);
    handleClose();
  };

  if (!isOpen) return null;

  const step1Complete = idMatched && parcelInspected && noProhibitedItems;
  const remainingSeconds = Math.max(0, MAX_RECORDING_SECONDS - elapsedSeconds);
  const progressPct = Math.min(
    100,
    Math.round((elapsedSeconds / MAX_RECORDING_SECONDS) * 100),
  );
  const displayPlace = meetingPlace?.trim() || "Lieu de rendez-vous convenu";
  const displayParticipant =
    participantName?.trim() || "le participant présent";

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspection-title"
        className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-[28px] shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Brand Header */}
        <div className="relative bg-slate-900 px-6 py-5 text-white flex items-center justify-between border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Camera className="w-4 h-4 text-blue-400" />
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-400">
                Protocole de Prise en Charge
              </span>
            </div>
            <h3 id="inspection-title" className="font-black text-lg text-white">
              Inspection Physique &amp; Vidéo au RDV
            </h3>
            <p className="text-xs text-slate-400 font-medium">
              {missionSubject?.trim()
                ? missionSubject
                : "Contrôle contradictoire de sécurité entre l’expéditeur et le voyageur"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer"
            className="p-1.5 rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Location info */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>RDV : {displayPlace}</span>
            </div>
            <span className="text-[10px] bg-blue-600 text-white font-bold px-2.5 py-0.5 rounded-full shadow-xs">
              {participantName?.trim()
                ? `Avec ${participantName}`
                : "Contrôle sur place"}
            </span>
          </div>

          {/* 3-Step Progress Bar */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                stopRecordingResources();
                setStep(1);
              }}
              className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all ${
                step === 1
                  ? "bg-blue-50 dark:bg-blue-950/40 border-blue-600 text-blue-600 dark:text-blue-300 ring-2 ring-blue-500/20"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                  step === 1
                    ? "bg-blue-600 text-white"
                    : step1Complete
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                1
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">Identité</div>
                <div className="text-[9px] text-slate-400 truncate">
                  Contrôle CNI
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={!step1Complete}
              onClick={() => setStep(2)}
              className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                step === 2
                  ? "bg-blue-50 dark:bg-blue-950/40 border-blue-600 text-blue-600 dark:text-blue-300 ring-2 ring-blue-500/20"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                  step === 2
                    ? "bg-blue-600 text-white"
                    : proof
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                2
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">Vidéo 15s</div>
                <div className="text-[9px] text-slate-400 truncate">
                  Empreinte SHA-256
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={!step1Complete || !proof}
              onClick={() => {
                stopRecordingResources();
                setStep(3);
              }}
              className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                step === 3
                  ? "bg-blue-50 dark:bg-blue-950/40 border-blue-600 text-blue-600 dark:text-blue-300 ring-2 ring-blue-500/20"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                  step === 3
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                3
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">Décharge</div>
                <div className="text-[9px] text-slate-400 truncate">
                  Scellé STEB
                </div>
              </div>
            </button>
          </div>

          {/* Step 1: Real Interactive Checklist + Optional Photo */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-bold text-xs text-slate-900 dark:text-white">
                    Liste de contrôle contradictoire obligatoire
                  </span>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={idMatched}
                    onChange={(e) => setIdMatched(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Concordance visuelle confirmée : la pièce d’identité
                    originale (CNI ou passeport) présentée par{" "}
                    {displayParticipant} correspond au titulaire.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={parcelInspected}
                    onChange={(e) => setParcelInspected(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Contenu du colis ouvert et vérifié physiquement devant{" "}
                    {displayParticipant}.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noProhibitedItems}
                    onChange={(e) => setNoProhibitedItems(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Absence d’articles prohibés ou dangereux (batteries lithium
                    non déclarées, aérosols, marchandises illicites).
                  </span>
                </label>
              </div>

              <CameraCapture
                mode="environment"
                label="Photo de contrôle visuel (optionnel)"
                captureLabel="Capturer photo"
                acceptFiles="image/jpeg,image/png,image/webp"
                onCapture={(file, previewUrl) =>
                  setIdSnapshot({ fileName: file.name, previewUrl })
                }
              />

              {idSnapshot && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Photo jointe : {idSnapshot.fileName}</span>
                </p>
              )}

              <button
                type="button"
                disabled={!step1Complete}
                onClick={() => setStep(2)}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs active:scale-95 transition-all shadow-xs"
              >
                Valider l’identité et passer à l’enregistrement preuve
              </button>
            </div>
          )}

          {/* Step 2: Real MediaRecorder Video + Fallback + SHA-256 */}
          {step === 2 && (
            <div className="space-y-4">
              {!proof ? (
                <>
                  <div className="relative w-full min-h-[220px] bg-slate-950 rounded-2xl overflow-hidden flex flex-col items-center justify-center text-white border border-slate-800">
                    <video
                      ref={videoPreviewRef}
                      muted
                      playsInline
                      autoPlay
                      aria-label="Aperçu caméra pour enregistrement vidéo d’inspection"
                      className={
                        isRecording
                          ? "absolute inset-0 w-full h-full object-cover"
                          : "hidden"
                      }
                    />

                    {isRecording ? (
                      <div className="relative z-10 w-full h-full min-h-[220px] flex flex-col justify-between p-4 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/60">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold">
                            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                            REC · {elapsedSeconds}s / {MAX_RECORDING_SECONDS}s
                          </span>
                          <span className="text-[11px] font-mono text-slate-200 bg-slate-900/75 px-2 py-0.5 rounded-md">
                            -{remainingSeconds}s
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          <div className="w-full bg-slate-800/90 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-red-500 h-full transition-all duration-200"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={stopVideoRecording}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-slate-900 font-bold text-xs shadow-lg hover:bg-slate-100 active:scale-95 transition-all"
                            >
                              <Square className="w-3.5 h-3.5 fill-red-600 text-red-600" />
                              <span>Arrêter l’enregistrement</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 text-center space-y-3">
                        <Video className="w-10 h-10 text-blue-400 mx-auto" />
                        <p className="font-bold text-xs text-slate-100 max-w-sm mx-auto">
                          Filmez l’ouverture, la fermeture et le scellé du colis
                          (15 secondes max) pour calculer son empreinte SHA-256.
                        </p>
                        <button
                          type="button"
                          disabled={hashing}
                          onClick={() => void startVideoRecording()}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95"
                        >
                          <Video className="w-4 h-4" />
                          <span>
                            {hashing
                              ? "Calcul SHA-256..."
                              : "Démarrer l’enregistrement (15s)"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {mediaError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200"
                    >
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>{mediaError}</span>
                    </div>
                  )}

                  {mediaRecorderUnavailable && (
                    <CameraCapture
                      mode="environment"
                      label="Capture photo de secours (JPEG)"
                      captureLabel="Capturer photo preuve"
                      acceptFiles="image/jpeg,image/png,image/webp"
                      onCapture={(file, previewUrl) =>
                        void registerProofFromFile(file, previewUrl)
                      }
                    />
                  )}

                  {/* File upload fallback for video or photo */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Ou importer une vidéo / photo locale
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        WebM, MP4, JPEG, PNG ou WebP · Empreinte SHA-256 calculée
                        localement
                      </p>
                    </div>
                    <div>
                      <input
                        id={fileUploadId}
                        type="file"
                        accept="video/*,image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={handleFallbackFileUpload}
                        disabled={isRecording || hashing}
                      />
                      <label
                        htmlFor={fileUploadId}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Importer vidéo / photo</span>
                      </label>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Preuve multimédia scellée par SHA-256</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetProof}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Refaire</span>
                    </button>
                  </div>

                  {proof.previewUrl &&
                    (proof.mimeType.startsWith("video/") ? (
                      <video
                        src={proof.previewUrl}
                        controls
                        playsInline
                        className="w-full max-h-52 rounded-xl bg-slate-950 border border-slate-800"
                      />
                    ) : (
                      <img
                        src={proof.previewUrl}
                        alt="Preuve d’inspection capturée"
                        className="w-full max-h-52 object-contain rounded-xl bg-slate-950 border border-slate-800"
                      />
                    ))}

                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span className="font-semibold truncate">
                        {proof.fileName}
                      </span>
                      <span>
                        {proof.mimeType} · {formatBytes(proof.sizeBytes)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Empreinte SHA-256 (WebCrypto)
                      </span>
                      <code className="font-mono text-[11px] text-slate-900 dark:text-slate-100 break-all select-all">
                        {proof.sha256}
                      </code>
                    </div>
                  </div>
                </div>
              )}

              {proof && (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs active:scale-95 transition-all shadow-xs"
                >
                  Continuer vers la signature de décharge
                </button>
              )}
            </div>
          )}

          {/* Step 3: Seal number + Legal Liability Signature */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Transfert de responsabilité légale douanière</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  En validant cette prise en charge, vous confirmez avoir
                  inspecté personnellement le colis en présence de{" "}
                  {displayParticipant}. Le fichier horodaté et son empreinte
                  SHA-256 constituent le justificatif d’inspection au départ.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={sealInputId}
                  className="block text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  Numéro de scellé STEB apposé sur le colis
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id={sealInputId}
                    type="text"
                    required
                    value={sealNumber}
                    onChange={(e) => setSealNumber(e.target.value)}
                    placeholder="Saisissez le numéro imprimé sur le scellé (ex. STEB-2026-0412)"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {proof && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-[11px] space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-200 block">
                    Preuve liée à cette décharge :
                  </span>
                  <code className="font-mono text-[10px] text-slate-600 dark:text-slate-300 break-all block">
                    SHA-256 : {proof.sha256}
                  </code>
                </div>
              )}

              <label
                className={`p-4 rounded-2xl border-2 border-dashed flex items-center justify-between cursor-pointer transition-colors ${
                  signed
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                    : "border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-slate-50/50 dark:bg-slate-800/40 text-slate-800 dark:text-slate-200"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={signed}
                    onChange={(e) => setSigned(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <p className="font-bold text-xs">
                      Confirmation électronique de prise en charge
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {signed
                        ? "Décharge confirmée et prête à être horodatée"
                        : "Cochez pour attester la remise contradictoire"}
                    </p>
                  </div>
                </div>
                {signed && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </label>

              <button
                type="button"
                disabled={!signed || !sealNumber.trim() || !proof}
                onClick={handleComplete}
                className={`w-full py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
                  signed && sealNumber.trim() && proof
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs active:scale-95"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                }`}
              >
                <CheckCircle2 size={16} />
                <span>Finaliser la prise en charge du colis</span>
              </button>
            </div>
          )}

          {/* 3 Reassurance Guarantee Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <ShieldCheck
                size={16}
                className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                  Empreinte SHA-256
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Calcul cryptographique WebCrypto sur la preuve capturée.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <FileCheck
                size={16}
                className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                  Scellé STEB Numéroté
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Numéro de scellé anti-effraction enregistré à la remise.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <UserCheck
                size={16}
                className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                  Décharge Douanière
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Protection juridique voyageur aux frontières.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
