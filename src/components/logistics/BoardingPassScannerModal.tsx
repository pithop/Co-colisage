import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Luggage,
  Plane,
  QrCode,
  Scan,
  ShieldCheck,
  Sparkles,
  Upload,
  VideoOff,
  X,
} from "lucide-react";
import { useModalFocus } from "../../hooks/useModalFocus";
import { readTicket } from "../../lib/ticketScanner";
import {
  parseIataBcbp,
  type ParsedBoardingPass,
} from "../../services/iataBcbpParser";
import type { TicketScanResult } from "../../types";

interface DetectedBarcodeLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcodeLike[]>;
}

interface BarcodeDetectorConstructorLike {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const DESIRED_BARCODE_FORMATS = [
  "pdf417",
  "aztec",
  "qr_code",
  "code_128",
  "data_matrix",
];

async function createBarcodeDetector(): Promise<BarcodeDetectorLike | null> {
  const ctor = (
    globalThis as unknown as {
      BarcodeDetector?: BarcodeDetectorConstructorLike;
    }
  ).BarcodeDetector;
  if (typeof window === "undefined" || !("BarcodeDetector" in window) || !ctor) {
    return null;
  }

  try {
    if (typeof ctor.getSupportedFormats === "function") {
      const supported = await ctor.getSupportedFormats();
      const formats = DESIRED_BARCODE_FORMATS.filter((fmt) =>
        supported.includes(fmt),
      );
      return formats.length > 0 ? new ctor({ formats }) : new ctor();
    }
    return new ctor({ formats: DESIRED_BARCODE_FORMATS });
  } catch {
    try {
      return new ctor();
    } catch {
      return null;
    }
  }
}

function ticketToParsedBoardingPass(
  ticket: TicketScanResult,
): ParsedBoardingPass {
  return {
    isValid: true,
    passengerName: ticket.passengerName,
    pnr: ticket.pnr,
    fromAirport: ticket.originCode,
    toAirport: ticket.destinationCode,
    carrier: ticket.airline,
    flightNumber: ticket.flightNumber,
    seat: "Vérifié sur billet",
    cabinClass:
      ticket.baggageType === "hold" ? "Bagage en soute" : "Bagage cabine",
    routeLabel: `${ticket.origin} -> ${ticket.destination}`,
    baggageAllowance: `${ticket.baggageAllowanceKg} kg (${ticket.baggageType === "hold" ? "Soute" : "Cabine"}) · Max partageable ${ticket.maxAllowedOfferKg} kg`,
    raw: "",
  };
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onFlightImported?: (flight: ParsedBoardingPass) => void;
}

export function BoardingPassScannerModal({
  isOpen,
  onClose,
  onFlightImported,
}: Props) {
  const containerRef = useModalFocus(isOpen, onClose);
  const fileInputId = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const sessionRef = useRef(0);
  const ticketAbortRef = useRef<AbortController | null>(null);

  const [barcodeInput, setBarcodeInput] = useState("");
  const [parsed, setParsed] = useState<ParsedBoardingPass | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fileScanning, setFileScanning] = useState(false);
  const [fileProgress, setFileProgress] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [imported, setImported] = useState(false);

  const stopCamera = useCallback(() => {
    sessionRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraReady(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      ticketAbortRef.current?.abort();
      ticketAbortRef.current = null;
      return;
    }
    return () => {
      stopCamera();
      ticketAbortRef.current?.abort();
      ticketAbortRef.current = null;
    };
  }, [isOpen, stopCamera]);

  const handleDecodedPayload = useCallback(
    (raw: string): boolean => {
      const cleaned = raw.trim();
      if (!cleaned) return false;
      setBarcodeInput(cleaned);
      const result = parseIataBcbp(cleaned);
      setParsed(result);
      setImported(false);
      setFileError(null);
      if (result.isValid) {
        stopCamera();
        return true;
      }
      return false;
    },
    [stopCamera],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    const session = ++sessionRef.current;
    setCameraError(null);
    setCameraActive(true);
    setCameraReady(false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("UNSUPPORTED");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
        },
        audio: false,
      });

      if (sessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const videoEl = videoRef.current;
      if (!videoEl) {
        stopCamera();
        return;
      }

      videoEl.srcObject = stream;
      await videoEl.play();

      if (sessionRef.current !== session) {
        stopCamera();
        return;
      }

      const [detector, jsqrModule] = await Promise.all([
        createBarcodeDetector(),
        import("jsqr"),
      ]);
      const jsQR = jsqrModule.default;

      if (sessionRef.current !== session) {
        stopCamera();
        return;
      }

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        throw new Error("CANVAS_UNAVAILABLE");
      }

      setCameraReady(true);

      let lastScanTime = 0;
      let detecting = false;

      const tick = (now: number) => {
        if (sessionRef.current !== session) return;

        if (
          !detecting &&
          videoEl.readyState >= 2 &&
          videoEl.videoWidth > 0 &&
          now - lastScanTime >= 180
        ) {
          lastScanTime = now;
          detecting = true;

          const scale = Math.min(1, 960 / videoEl.videoWidth);
          canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
          ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

          void (async () => {
            try {
              if (detector) {
                const barcodes = await detector.detect(canvas);
                for (const code of barcodes) {
                  if (code.rawValue && handleDecodedPayload(code.rawValue)) {
                    return;
                  }
                }
              }

              const imageData = ctx.getImageData(
                0,
                0,
                canvas.width,
                canvas.height,
              );
              const qr = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: "attemptBoth",
              });
              if (qr?.data) {
                handleDecodedPayload(qr.data);
              }
            } catch {
              // Ignore per-frame decode glitches and continue scanning.
            } finally {
              detecting = false;
            }
          })();
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setCameraError(
          "Accès à la caméra refusé. Autorisez la caméra ou importez une photo / un PDF du billet.",
        );
      } else if (err instanceof DOMException && err.name === "NotFoundError") {
        setCameraError(
          "Aucune caméra détectée. Utilisez l’import photo / PDF ou collez la chaîne IATA BCBP.",
        );
      } else {
        setCameraError(
          "Impossible d’activer la caméra sur cet appareil. Importez une photo ou un PDF du billet.",
        );
      }
    }
  }, [handleDecodedPayload, stopCamera]);

  const tryDecodeBarcodeFromImageFile = async (
    file: File,
  ): Promise<ParsedBoardingPass | null> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("IMAGE_LOAD_FAILED"));
        el.src = objectUrl;
      });

      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const detector = await createBarcodeDetector();
      if (detector) {
        const codes = await detector.detect(canvas);
        for (const code of codes) {
          if (code.rawValue) {
            const candidate = parseIataBcbp(code.rawValue);
            if (candidate.isValid) {
              setBarcodeInput(code.rawValue.trim());
              return candidate;
            }
          }
        }
      }

      const { default: jsQR } = await import("jsqr");
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth",
      });
      if (qr?.data) {
        const candidate = parseIataBcbp(qr.data);
        if (candidate.isValid) {
          setBarcodeInput(qr.data.trim());
          return candidate;
        }
      }

      return null;
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    stopCamera();
    ticketAbortRef.current?.abort();
    const controller = new AbortController();
    ticketAbortRef.current = controller;

    setFileScanning(true);
    setFileProgress(0);
    setFileError(null);
    setFileName(file.name);
    setImported(false);

    try {
      if (file.type.startsWith("image/")) {
        const barcodeMatch = await tryDecodeBarcodeFromImageFile(file);
        if (controller.signal.aborted) return;
        if (barcodeMatch) {
          setParsed(barcodeMatch);
          setFileProgress(100);
          return;
        }
      }

      const ticket = await readTicket(file, controller.signal, (value) => {
        setFileProgress(Math.round(value * 100));
      });
      if (controller.signal.aborted) return;
      setParsed(ticketToParsedBoardingPass(ticket));
      setFileProgress(100);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setFileError(
        err instanceof Error
          ? err.message
          : "Impossible d’analyser ce billet. Vérifiez le format ou collez la chaîne IATA BCBP.",
      );
    } finally {
      if (ticketAbortRef.current === controller) {
        ticketAbortRef.current = null;
      }
      setFileScanning(false);
    }
  };

  if (!isOpen) return null;

  const handleParse = (raw: string) => {
    setBarcodeInput(raw);
    if (!raw.trim()) {
      setParsed(null);
      setImported(false);
      return;
    }
    const result = parseIataBcbp(raw);
    setParsed(result);
    setImported(false);
  };

  const handleImport = () => {
    if (!parsed || !parsed.isValid) return;
    setImported(true);
    if (onFlightImported) {
      onFlightImported(parsed);
    }
  };

  return (
    <div
      className="market-dialog-backdrop modal-overlay-blur"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="iata-scanner-title"
        className="market-dialog-box bv-tool-modal iata-scanner-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bv-tool-header flex items-start justify-between gap-4">
          <div className="bv-tool-header-meta space-y-1">
            <span className="bv-tool-tag inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-bold tracking-wider uppercase text-blue-700 dark:text-blue-300">
              <Scan size={13} /> IATA RESOLUTION 792 (BCBP)
            </span>
            <h2 id="iata-scanner-title" className="bv-tool-title text-lg font-extrabold text-slate-900 dark:text-white">
              Scanner de Carte d’Embarquement
            </h2>
            <p className="bv-tool-subtitle text-xs text-slate-500 dark:text-slate-400">
              Validation automatique de vol, franchise bagage et PNR voyageur par
              code-barres 2D ou fichier billet.
            </p>
          </div>
          <button
            type="button"
            className="bv-tool-close-btn w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            aria-label="Fermer le scanner de carte d’embarquement"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="bv-tool-content">
          {/* Viseur WebRTC réel */}
          <div className="iata-scanner-viewfinder-card">
            <div className="iata-viewfinder-header">
              <span className="iata-viewfinder-status">
                <span
                  className={`status-dot ${cameraReady ? "dot-active" : "dot-idle"}`}
                />
                {cameraActive
                  ? cameraReady
                    ? "Caméra active · Analyse PDF417 / Aztec / QR en direct"
                    : "Initialisation du capteur vidéo..."
                  : "Viseur de numérisation WebRTC"}
              </span>
              <button
                type="button"
                className="btn-text-action"
                onClick={() => {
                  if (cameraActive) {
                    stopCamera();
                  } else {
                    void startCamera();
                  }
                }}
              >
                {cameraActive ? <VideoOff size={15} /> : <Camera size={15} />}
                {cameraActive ? "Désactiver la caméra" : "Activer la caméra"}
              </button>
            </div>

            <div
              className={`iata-viewfinder-screen ${cameraActive ? "camera-live" : ""}`}
              style={cameraActive ? { height: 240 } : undefined}
            >
              <video
                ref={videoRef}
                muted
                playsInline
                aria-label="Flux caméra pour scanner le code-barres IATA"
                className={
                  cameraActive
                    ? "absolute inset-0 w-full h-full object-cover"
                    : "hidden"
                }
              />
              <div className="viewfinder-frame relative z-10">
                <div className="viewfinder-corner top-left" />
                <div className="viewfinder-corner top-right" />
                <div className="viewfinder-corner bottom-left" />
                <div className="viewfinder-corner bottom-right" />
                {cameraReady && <div className="viewfinder-laser-line" />}
                {!cameraReady && (
                  <div className="viewfinder-instruction">
                    <QrCode size={28} className="viewfinder-instruction-icon" />
                    <p>
                      Activez la caméra et alignez le code-barres PDF417, Aztec
                      ou QR de votre carte d’embarquement
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {cameraError && (
            <div className="iata-error-banner mb-3" role="alert">
              <AlertCircle size={16} />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Import réel photo / PDF */}
          <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Numérisation depuis un fichier billet
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {fileScanning
                  ? `Analyse de ${fileName || "document"} (${fileProgress}%)...`
                  : fileName
                    ? `Dernier fichier analysé : ${fileName}`
                    : "Formats acceptés : JPG, PNG, WebP ou PDF"}
              </p>
            </div>
            <div>
              <input
                id={fileInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                onChange={(e) => void handleFileUpload(e)}
                disabled={fileScanning}
              />
              <label
                htmlFor={fileInputId}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  fileScanning
                    ? "bg-slate-200 dark:bg-slate-700 text-slate-500 border-slate-300 cursor-wait"
                    : "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                }`}
              >
                {fileScanning ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                <span>Importer photo / PDF du billet</span>
              </label>
            </div>
          </div>

          {fileError && (
            <div className="iata-error-banner mb-3" role="alert">
              <AlertCircle size={16} />
              <span>{fileError}</span>
            </div>
          )}

          {/* Saisie manuelle de chaîne brute IATA */}
          <div className="form-group">
            <label className="input-label" htmlFor="iata-raw-input">
              Données brutes de la carte (format standardisé IATA BCBP)
            </label>
            <textarea
              id="iata-raw-input"
              rows={2}
              className="iata-raw-textarea"
              value={barcodeInput}
              onChange={(e) => handleParse(e.target.value)}
              placeholder="Collez ici la chaîne brute encodée (commençant par M1 ou S1)..."
            />
          </div>

          {/* Résultat du parsing */}
          {parsed && parsed.isValid && (
            <div
              className="iata-result-card"
              role="region"
              aria-label="Détails du vol analysé"
            >
              <div className="iata-result-header">
                <div className="iata-flight-badge">
                  <Plane size={18} />
                  <span className="iata-flight-number">
                    {parsed.flightNumber}
                  </span>
                  <span className="iata-carrier-name">{parsed.carrier}</span>
                </div>
                <span className="iata-pnr-badge">
                  PNR : <strong>{parsed.pnr}</strong>
                </span>
              </div>

              <div className="iata-route-banner">
                <div className="route-node">
                  <span className="airport-code">{parsed.fromAirport}</span>
                  <span className="airport-tag">Départ</span>
                </div>
                <div className="route-separator-line">
                  <span className="flight-dot" />
                </div>
                <div className="route-node">
                  <span className="airport-code">{parsed.toAirport}</span>
                  <span className="airport-tag">Arrivée</span>
                </div>
              </div>

              <div className="iata-details-grid">
                <div className="iata-detail-item">
                  <span className="detail-label">Passager vérifié</span>
                  <span className="detail-value">{parsed.passengerName}</span>
                </div>
                <div className="iata-detail-item">
                  <span className="detail-label">Siège cabine</span>
                  <span className="detail-value font-mono">{parsed.seat}</span>
                </div>
                <div className="iata-detail-item">
                  <span className="detail-label">Classe de voyage</span>
                  <span className="detail-value">{parsed.cabinClass}</span>
                </div>
                <div className="iata-detail-item">
                  <span className="detail-label">
                    Franchise bagage officielle
                  </span>
                  <span className="detail-value highlight">
                    <Luggage size={14} /> {parsed.baggageAllowance}
                  </span>
                </div>
              </div>

              <div className="iata-compliance-note">
                <ShieldCheck size={16} />
                <span>
                  Vol vérifié conforme aux données détectées. Capacité bagage
                  prête pour publication de trajet.
                </span>
              </div>
            </div>
          )}

          {parsed && !parsed.isValid && (
            <div className="iata-error-banner" role="alert">
              <FileText size={16} />
              <span>
                {parsed.error || "Format de carte d’embarquement invalide."}
              </span>
            </div>
          )}

          {imported && (
            <div className="iata-success-banner" role="status">
              <CheckCircle2 size={16} />
              <span>
                Vol importé avec succès ! Les capacités de bagage (
                {parsed?.flightNumber}) sont enregistrées sur votre compte
                voyageur.
              </span>
            </div>
          )}
        </div>

        <div className="bv-tool-footer flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            className="btn-secondary px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            onClick={onClose}
          >
            Fermer
          </button>
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            disabled={!parsed || !parsed.isValid}
            onClick={handleImport}
          >
            <Sparkles size={16} />
            {imported ? "Vol validé et importé" : "Valider et importer le vol"}
          </button>
        </div>
      </div>
    </div>
  );
}
