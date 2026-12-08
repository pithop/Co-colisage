import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Delete,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  PackageCheck,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Star,
  Upload,
  UserCheck,
} from "lucide-react";
import { euro } from "../../data/marketplace";
import { BottomSheet } from "../common/BottomSheet";
import { QrImage } from "./QrImage";
import { QrScanner } from "./QrScanner";
import { createMessage, type ConversationData } from "./Conversation";
import {
  computeBlobSha256,
  formatHandoverTime,
  generateSealCode,
  handoverSummary,
  type HandoverRecord,
} from "./handover";
import { generateHandoverToken, verifyHandoverToken } from "../../services/cryptoHandover";
import { validateGeofence } from "../../services/geofenceValidator";
import { releaseEscrowToCarrier } from "../../services/stripeConnectService";
import { enqueueMutation } from "../../services/outboxQueue";
import {
  apiVerifyConversationPin,
  BackendApiError,
  checkBackendAvailable,
} from "../../utils/apiSync";

const criteria = [
  "Réactivité",
  "Ponctualité",
  "Échange clair",
  "Marchandise intacte",
];

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 300_000;
const QR_REFRESH_SECONDS = 90;

type HandoverRole = "sender" | "traveler";

type HandoverConversation = ConversationData & {
  myRole?: HandoverRole;
  senderName?: string;
  travelerName?: string;
  sealNumber?: string;
  pinSecurity?: {
    attempts?: number;
    lockedUntil?: string;
    type?: "pickup" | "delivery";
  };
};

interface PhotoEvidence {
  data: string;
  at: string;
  sha256?: string;
}

export function DeliveryModal({
  conversation,
  onUpdate,
  onClose,
}: {
  conversation: ConversationData;
  onUpdate: (c: ConversationData) => void;
  onClose: () => void;
}) {
  const c = conversation as HandoverConversation;
  const pickup = c.stage === "secured";
  const stageType: "pickup" | "delivery" = pickup ? "pickup" : "delivery";
  const expected = pickup ? c.pickupCode : c.deliveryCode;
  const payload = `entre-particuliers:${c.id}:${stageType}:${expected}`;
  const suggestedSeal = generateSealCode(c.id);

  const [role, setRole] = useState<HandoverRole>(
    c.myRole === "traveler" ? "traveler" : "sender",
  );
  const [validatorTab, setValidatorTab] = useState<"scan" | "pin">("scan");
  const [pinVisible, setPinVisible] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(QR_REFRESH_SECONDS);
  const [qrRefreshTick, setQrRefreshTick] = useState(0);
  const [cryptoPayload, setCryptoPayload] = useState("");

  const [code, setCode] = useState("");
  const [scannedToken, setScannedToken] = useState<string | null>(null);
  const [verifiedMethod, setVerifiedMethod] = useState<"camera" | "import">("camera");
  const [verified, setVerified] = useState(false);

  const [checklist, setChecklist] = useState({
    idChecked: false,
    contentChecked: false,
    sealIntact: false,
  });
  const [sealInput, setSealInput] = useState(
    pickup ? c.sealNumber || suggestedSeal : "",
  );
  const [photo, setPhoto] = useState<PhotoEvidence>();
  const [place, setPlace] = useState("");
  const [location, setLocation] = useState<HandoverRecord["location"]>();
  const [geoStatus, setGeoStatus] = useState("");

  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ratings, setRatings] = useState(c.ratings || [0, 0, 0, 0]);
  const [busy, setBusy] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const filePurpose = useRef<"qr" | "photo">("qr");
  const currentStage = useRef(c.stage);
  currentStage.current = c.stage;
  const mounted = useRef(true);
  const completed = useRef(false);
  const geoRequest = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Sync default role when conversation changes
  useEffect(() => {
    setRole(c.myRole === "traveler" ? "traveler" : "sender");
  }, [c.id, c.myRole]);

  // Regenerate dynamic HMAC-SHA256 QR token every 90s for the Expéditeur screen
  useEffect(() => {
    if (c.stage === "delivered") return;
    let active = true;
    const refresh = () => {
      generateHandoverToken(c.id, stageType).then((token) => {
        if (active) {
          setCryptoPayload(token);
          setQrCountdown(QR_REFRESH_SECONDS);
        }
      });
    };
    refresh();
    const regenInterval = window.setInterval(refresh, QR_REFRESH_SECONDS * 1000);
    const countdownInterval = window.setInterval(() => {
      setQrCountdown((prev) => (prev > 1 ? prev - 1 : QR_REFRESH_SECONDS));
    }, 1000);
    return () => {
      active = false;
      clearInterval(regenInterval);
      clearInterval(countdownInterval);
    };
  }, [c.id, stageType, c.stage, qrRefreshTick]);

  // Reset stage-specific state on stage transition
  useEffect(() => {
    completed.current = false;
    geoRequest.current += 1;
    setCode("");
    setScannedToken(null);
    setVerified(false);
    setVerifiedMethod("camera");
    setPinVisible(false);
    setError("");
    setPhoto(undefined);
    setLocation(undefined);
    setPlace("");
    setGeoStatus("");
    setChecklist({
      idChecked: false,
      contentChecked: false,
      sealIntact: false,
    });
    setSealInput(c.stage === "secured" ? c.sealNumber || generateSealCode(c.id) : "");

    const sec = c.pinSecurity;
    if (sec && (!sec.type || sec.type === stageType)) {
      const lockEpoch = sec.lockedUntil ? Date.parse(sec.lockedUntil) : 0;
      if (lockEpoch > Date.now()) {
        setLockedUntilMs(lockEpoch);
        setFailedAttempts(MAX_PIN_ATTEMPTS);
      } else {
        setLockedUntilMs(0);
        setFailedAttempts(Math.min(MAX_PIN_ATTEMPTS - 1, Number(sec.attempts || 0)));
      }
    } else {
      setLockedUntilMs(0);
      setFailedAttempts(0);
    }
  }, [c.id, c.stage, c.sealNumber, c.pinSecurity, stageType]);

  // Live lock countdown timer
  useEffect(() => {
    if (lockedUntilMs <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockedUntilMs) {
        setLockedUntilMs(0);
        setFailedAttempts(0);
        setError("");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockedUntilMs]);

  const isLocked = lockedUntilMs > nowMs;
  const lockSecondsLeft = Math.max(0, Math.ceil((lockedUntilMs - nowMs) / 1000));
  const remainingAttempts = Math.max(0, MAX_PIN_ATTEMPTS - failedAttempts);

  const checklistComplete = pickup
    ? checklist.idChecked && checklist.contentChecked && checklist.sealIntact
    : checklist.sealIntact && checklist.idChecked;

  const expectedDeliverySeal = !pickup ? c.sealNumber?.trim() || "" : "";
  const normalizedObservedSeal = sealInput.trim().toUpperCase();
  const normalizedExpectedSeal = expectedDeliverySeal.toUpperCase();
  const sealMismatch =
    !pickup &&
    Boolean(expectedDeliverySeal) &&
    Boolean(normalizedObservedSeal) &&
    normalizedObservedSeal !== normalizedExpectedSeal;
  const sealMissingAtDelivery =
    !pickup && Boolean(expectedDeliverySeal) && !normalizedObservedSeal;

  const effectiveChecklist = pickup
    ? checklist
    : {
        idChecked: checklist.idChecked,
        contentChecked: checklist.idChecked,
        sealIntact: checklist.sealIntact,
      };

  const recordFailure = (customMessage?: string, explicitRemaining?: number, explicitLockIso?: string) => {
    if (explicitLockIso) {
      const lockMs = Date.parse(explicitLockIso);
      if (!Number.isNaN(lockMs) && lockMs > Date.now()) {
        setLockedUntilMs(lockMs);
        setNowMs(Date.now());
        setFailedAttempts(MAX_PIN_ATTEMPTS);
        setError(
          customMessage ||
            "Trop de tentatives erronées. Nouvel essai possible dans quelques minutes.",
        );
        return;
      }
    }
    const nextAttempts =
      typeof explicitRemaining === "number"
        ? Math.max(0, MAX_PIN_ATTEMPTS - explicitRemaining)
        : failedAttempts + 1;
    setFailedAttempts(nextAttempts);
    if (nextAttempts >= MAX_PIN_ATTEMPTS) {
      const lockAt = Date.now() + PIN_LOCK_MS;
      setLockedUntilMs(lockAt);
      setNowMs(Date.now());
      setError(
        customMessage ||
          "Trop de tentatives erronées. Nouvel essai possible dans quelques minutes.",
      );
    } else {
      const left = MAX_PIN_ATTEMPTS - nextAttempts;
      setError(
        customMessage ||
          `Code incorrect. Tentatives restantes : ${left}/${MAX_PIN_ATTEMPTS}.`,
      );
    }
  };

  const verifyLocally = async (value: string, qrOnly = false): Promise<boolean> => {
    const val = value.trim();
    if (!val) {
      setError("Saisissez le code PIN ou scannez le QR code.");
      return false;
    }
    if (val.startsWith("BV-SEC1:")) {
      const result = await verifyHandoverToken(val, c.id, stageType);
      if (result.valid) {
        setError("");
        return true;
      }
      recordFailure(result.error || "Jeton de sécurité invalide.");
      return false;
    }
    if (val !== payload && (qrOnly || val !== expected)) {
      recordFailure();
      return false;
    }
    setError("");
    return true;
  };

  const validate = async (value: string, method: HandoverRecord["method"]) => {
    if (completed.current || busy) return;
    if (c.stage !== "secured" && c.stage !== "collected") return;

    if (isLocked) {
      setError(
        `Saisie temporairement verrouillée. Nouvel essai dans ${lockSecondsLeft} s.`,
      );
      return;
    }

    if (!checklistComplete) {
      setError(
        "Cochez toutes les vérifications physiques obligatoires avant de valider.",
      );
      return;
    }

    if (sealMissingAtDelivery) {
      setError(
        `Saisissez le numéro de scellé STEB lu sur le colis (attendu : ${expectedDeliverySeal}).`,
      );
      return;
    }

    if (sealMismatch) {
      setError(
        `Alerte scellé : le numéro saisi ne correspond pas au scellé de départ (${expectedDeliverySeal}).`,
      );
      return;
    }

    if (method === "camera" && !photo) {
      setError(
        "Ajoutez une photo de conformité du colis pour valider un scan caméra.",
      );
      return;
    }

    const trimmedValue = value.trim();
    if (!trimmedValue) {
      setError(
        method === "pin"
          ? "Saisissez le code PIN à 4 chiffres fourni par votre partenaire."
          : "Scannez ou importez le QR code de votre partenaire.",
      );
      return;
    }

    const effectiveSeal =
      sealInput.trim().toUpperCase() ||
      c.sealNumber ||
      (pickup ? suggestedSeal : undefined);

    setBusy(true);
    setError("");

    try {
      const photoSha256 =
        photo?.sha256 ||
        (photo?.data ? await computeBlobSha256(photo.data) : undefined);

      const backendUp = await checkBackendAvailable();
      let backendConversation: HandoverConversation | undefined;

      if (backendUp) {
        try {
          const res = await apiVerifyConversationPin(c.id, {
            pin: method === "pin" ? trimmedValue : undefined,
            code: trimmedValue,
            type: stageType,
            method,
            sealNumber: effectiveSeal,
            place: place.trim() || undefined,
            location,
            photoSha256,
            checklist: effectiveChecklist,
          });
          backendConversation = res.conversation as HandoverConversation;
        } catch (err) {
          if (err instanceof BackendApiError) {
            const isUnsyncedOrOffline =
              err.status === 404 ||
              err.code === "conversation_not_found" ||
              err.code === "network_error";
            if (isUnsyncedOrOffline) {
              const isMatching = await verifyLocally(
                trimmedValue,
                method === "camera" || method === "import",
              );
              if (!isMatching) return;
            } else {
              const rem =
                typeof err.details?.remainingAttempts === "number"
                  ? err.details.remainingAttempts
                  : undefined;
              const lockIso =
                typeof err.details?.lockedUntil === "string"
                  ? err.details.lockedUntil
                  : undefined;
              if (err.status === 429 || err.code === "pin_locked") {
                recordFailure(err.message, 0, lockIso);
                return;
              }
              if (
                err.status === 400 &&
                (err.code === "invalid_pin" || err.code === "invalid_code")
              ) {
                recordFailure(err.message, rem);
                return;
              }
              setError(err.message);
              return;
            }
          } else {
            setError("Impossible de vérifier le code pour le moment.");
            return;
          }
        }
      } else {
        const isMatching = await verifyLocally(
          trimmedValue,
          method === "camera" || method === "import",
        );
        if (!isMatching) return;
      }

      completed.current = true;
      setFailedAttempts(0);
      setLockedUntilMs(0);

      const record: HandoverRecord = {
        stage: stageType,
        at: new Date().toISOString(),
        method,
        photo: photo?.data,
        photoAt: photo?.at,
        photoSha256,
        sealNumber: effectiveSeal,
        place: place.trim() || undefined,
        location,
        checklist: effectiveChecklist,
      };
      const summary = handoverSummary(record);

      if (!pickup) {
        releaseEscrowToCarrier(c.id).catch(() => {});
      }

      enqueueMutation("HANDOVER_CONFIRMED", {
        orderId: c.id,
        stage: pickup ? "collected" : "delivered",
        record,
      });

      const systemMsgText = `${
        pickup
          ? "Prise en charge validée : le voyageur a récupéré l’article."
          : "Livraison confirmée : colis remis au destinataire et séquestre libéré."
      } ${summary} ${
        photo
          ? `Photo horodatée${photoSha256 ? ` (SHA-256 ${photoSha256.slice(0, 10)})` : ""}.`
          : "Aucune photo jointe."
      }`;

      const structuredMessage = {
        ...createMessage(systemMsgText, false),
        system: true as const,
        eventType: stageType,
        meta: {
          sealNumber: effectiveSeal,
          place: place.trim() || undefined,
          photo: photo?.data,
          photoSha256,
        },
      };

      const baseConv = backendConversation || c;
      const updatedConv: HandoverConversation = {
        ...baseConv,
        stage: pickup ? "collected" : "delivered",
        sealNumber: effectiveSeal || baseConv.sealNumber,
        pinSecurity: { attempts: 0 },
        handovers: [...(c.handovers || []), record],
        messages: [...c.messages, structuredMessage],
      };

      onUpdate(updatedConv);
      setNotice(
        `${pickup ? "Prise en charge confirmée." : "Livraison confirmée."} ${summary}`,
      );
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const chooseFile = (purpose: "qr" | "photo", capture = false) => {
    filePurpose.current = purpose;
    const input = fileRef.current;
    if (!input) return;
    if (capture) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  };

  const readFile = async (file: File) => {
    const stage = c.stage;
    const purpose = filePurpose.current;
    if (
      !/^image\/(jpeg|png|webp)$/.test(file.type) ||
      file.size > 12 * 1024 * 1024
    ) {
      setError("Choisissez une image JPG, PNG ou WebP de moins de 12 Mo.");
      return;
    }
    setBusy(true);
    setError("");
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(
        1,
        (purpose === "photo" ? 960 : 1600) /
          Math.max(bitmap.width, bitmap.height),
      );
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      if (purpose === "photo") {
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        const sha256 = await computeBlobSha256(dataUrl);
        if (!mounted.current || currentStage.current !== stage) return;
        setPhoto({
          data: dataUrl,
          at: new Date().toISOString(),
          sha256,
        });
      } else {
        const { default: jsQR } = await import("jsqr");
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(pixels.data, pixels.width, pixels.height);
        if (!mounted.current || currentStage.current !== stage) return;
        if (!result) {
          setError(
            "QR code illisible. Essayez une image nette ou saisissez le PIN.",
          );
          return;
        }
        const ok = await verifyLocally(result.data, true);
        if (!ok) return;
        setScannedToken(result.data);
        setVerifiedMethod("import");
        setVerified(true);
        if (checklistComplete && !sealMissingAtDelivery && !sealMismatch) {
          setBusy(false);
          void validate(result.data, "import");
          return;
        }
        setNotice(
          "QR code reconnu. Complétez les vérifications ci-dessous puis validez.",
        );
      }
    } catch {
      if (mounted.current) {
        setError(
          "Cette image ne peut pas être lue. Utilisez une photo JPG ou PNG.",
        );
      }
    } finally {
      bitmap?.close();
      if (mounted.current) setBusy(false);
      filePurpose.current = "qr";
    }
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setGeoStatus(
        "Géolocalisation indisponible. Vous pouvez préciser le lieu.",
      );
      return;
    }
    const request = ++geoRequest.current;
    setGeoStatus("Localisation en cours…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mounted.current || geoRequest.current !== request) return;
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        const geofence = validateGeofence(
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
          place || c.subject || "ALG",
        );
        setGeoStatus(geofence.statusMessage);
      },
      () => {
        if (mounted.current && geoRequest.current === request) {
          setGeoStatus(
            "Position indisponible ou accès refusé. Vous pouvez préciser le lieu.",
          );
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  };

  const shareDeliveryPass = async () => {
    const shareText = `Pass de livraison BagVoyage pour "${c.subject}" : communiquez le code PIN ${expected} au voyageur uniquement après avoir vérifié l'état du colis et le scellé${c.sealNumber ? ` ${c.sealNumber}` : ""}.`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Pass de livraison BagVoyage",
          text: shareText,
        });
        setNotice("Pass de livraison partagé avec le destinataire.");
        return;
      } catch {
        // Fallback to clipboard when share sheet is dismissed or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setNotice("Message avec le code d'arrivée copié pour le destinataire.");
    } catch {
      setNotice("Copie indisponible. Transmettez le code affiché au destinataire.");
    }
  };

  return (
    <BottomSheet
      isOpen={true}
      title={
        c.stage === "delivered"
          ? "Livraison confirmée"
          : "Protocole de remise sécurisée"
      }
      subtitle={
        pickup
          ? "Étape 1 · Prise en charge au départ & scellé STEB"
          : c.stage === "collected"
            ? "Étape 2 · Remise au destinataire & déblocage des fonds"
            : "Étape 3 · Avis bilatéral et clôture"
      }
      onClose={onClose}
    >
      <div className="space-y-4 text-neutral-900 dark:text-neutral-100">
        {/* Stepper */}
        <div
          className="delivery-steps grid grid-cols-3 gap-2"
          aria-label="Étapes de validation"
        >
          {["1. Prise en charge", "2. Livraison", "3. Avis"].map((label, i) => {
            const step = pickup ? 0 : c.stage === "collected" ? 1 : 2;
            return (
              <span
                key={label}
                aria-current={step === i ? "step" : undefined}
                className={i < step ? "complete" : i === step ? "current" : ""}
              >
                {label}
              </span>
            );
          })}
        </div>

        {notice && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <Check size={18} className="mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {c.stage !== "delivered" ? (
          <>
            {/* Role Clarity Bar */}
            <section
              aria-label="Sélection du rôle"
              className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/70"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-neutral-600 dark:text-neutral-400">
                  Qui êtes-vous sur cette remise ?
                </span>
                {c.myRole && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    Rôle attribué : {c.myRole === "traveler" ? "Voyageur" : "Expéditeur"}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setRole("sender");
                    setError("");
                  }}
                  aria-pressed={role === "sender"}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                    role === "sender"
                      ? "border-indigo-500 bg-white shadow-sm dark:border-indigo-400 dark:bg-neutral-800"
                      : "border-neutral-200 bg-transparent opacity-80 hover:opacity-100 dark:border-neutral-800"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    <QrCode size={15} className="text-indigo-600 dark:text-indigo-400" />
                    Expéditeur (je présente le code)
                  </span>
                  <span className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    {c.senderName
                      ? `${c.senderName} · Affiche le QR & PIN`
                      : pickup
                        ? "Présente le QR au voyageur"
                        : "Transmet le pass au destinataire"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRole("traveler");
                    setError("");
                  }}
                  aria-pressed={role === "traveler"}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                    role === "traveler"
                      ? "border-indigo-500 bg-white shadow-sm dark:border-indigo-400 dark:bg-neutral-800"
                      : "border-neutral-200 bg-transparent opacity-80 hover:opacity-100 dark:border-neutral-800"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    <UserCheck size={15} className="text-emerald-600 dark:text-emerald-400" />
                    Voyageur (je contrôle & valide)
                  </span>
                  <span className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    {c.travelerName
                      ? `${c.travelerName} · Contrôle & scanne`
                      : pickup
                        ? "Vérifie le colis et scanne le pass"
                        : "Remet le colis et valide le pass"}
                  </span>
                </button>
              </div>
            </section>

            {role === "sender" ? (
              /* EXPÉDITEUR VIEW */
              <div className="space-y-4">
                <div className="rounded-2xl border border-neutral-200 bg-white p-4 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <ShieldCheck size={14} />
                      Pass Secret à présenter
                    </span>
                    <button
                      type="button"
                      onClick={() => setQrRefreshTick((t) => t + 1)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    >
                      <RefreshCw size={13} />
                      Actualiser ({qrCountdown}s)
                    </button>
                  </div>

                  <div className="mx-auto inline-block rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-700">
                    <QrImage
                      key={cryptoPayload || payload}
                      value={cryptoPayload || payload}
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck size={14} />
                    <span>Jeton cryptographique HMAC-SHA256 actif</span>
                  </div>

                  {/* Masked PIN Box */}
                  <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                    <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      {pickup
                        ? "Code PIN de prise en charge (masqué par sécurité)"
                        : "Code PIN de livraison pour le destinataire"}
                    </p>
                    <div className="mt-1.5 font-mono text-3xl font-bold tracking-[0.35em] text-neutral-900 dark:text-neutral-100">
                      {pinVisible ? expected : "••••"}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPinVisible((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                      >
                        {pinVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                        {pinVisible ? "Masquer le code PIN" : "Afficher le code PIN"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(expected);
                            setNotice("Code PIN copié.");
                          } catch {
                            setNotice(
                              "Copie indisponible. Affichez le PIN pour le recopier.",
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                      >
                        <Copy size={14} />
                        Copier le PIN
                      </button>
                      {!pickup && (
                        <button
                          type="button"
                          onClick={shareDeliveryPass}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <Share2 size={14} />
                          Partager le pass au destinataire
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3-step instructions */}
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Consignes de sécurité ({pickup ? "départ" : "arrivée"})
                  </h3>
                  <ol className="mt-2.5 space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <li className="flex items-start gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                        1
                      </span>
                      <span>
                        {pickup
                          ? "Vérifiez la pièce d’identité du voyageur avant la remise."
                          : "Confirmez avec le destinataire que le rendez-vous a bien lieu."}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                        2
                      </span>
                      <span>
                        {pickup
                          ? `Posez le scellé STEB (ex : ${c.sealNumber || suggestedSeal}) sur le colis fermé.`
                          : `Demandez au destinataire de vérifier le scellé${c.sealNumber ? ` (${c.sealNumber})` : ""} avant validation.`}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                        3
                      </span>
                      <span>
                        Faites scanner ce QR ou dictez le PIN uniquement devant le colis.
                      </span>
                    </li>
                  </ol>
                </div>
              </div>
            ) : (
              /* VOYAGEUR VIEW — NEVER reveals expected PIN or QR token */
              <div className="space-y-4">
                {/* 1. Mandatory Checklist */}
                <section
                  aria-labelledby="checklist-heading"
                  className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <h3
                      id="checklist-heading"
                      className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100"
                    >
                      <PackageCheck size={17} className="text-indigo-600 dark:text-indigo-400" />
                      Contrôle physique obligatoire
                    </h3>
                    <span
                      className={`text-xs font-semibold ${
                        checklistComplete
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {checklistComplete ? "Complet" : "Requis"}
                    </span>
                  </div>

                  <div className="space-y-2 text-sm">
                    {pickup ? (
                      <>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600"
                            checked={checklist.idChecked}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                idChecked: e.target.checked,
                              }))
                            }
                          />
                          <span className="text-neutral-800 dark:text-neutral-200">
                            Identité de l’expéditeur vérifiée
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600"
                            checked={checklist.contentChecked}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                contentChecked: e.target.checked,
                              }))
                            }
                          />
                          <span className="text-neutral-800 dark:text-neutral-200">
                            Contenu ouvert inspecté, aucun objet interdit
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600"
                            checked={checklist.sealIntact}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                sealIntact: e.target.checked,
                              }))
                            }
                          />
                          <span className="text-neutral-800 dark:text-neutral-200">
                            Emballage fermé et scellé STEB apposé
                          </span>
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600"
                            checked={checklist.sealIntact}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                sealIntact: e.target.checked,
                              }))
                            }
                          />
                          <span className="text-neutral-800 dark:text-neutral-200">
                            Scellé STEB intact vérifié (aucune effraction)
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600"
                            checked={checklist.idChecked}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                idChecked: e.target.checked,
                                contentChecked: e.target.checked,
                              }))
                            }
                          />
                          <span className="text-neutral-800 dark:text-neutral-200">
                            Colis remis en main propre au destinataire
                          </span>
                        </label>
                      </>
                    )}
                  </div>
                </section>

                {/* 2. STEB Seal Number */}
                <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="steb-seal-input"
                      className="text-sm font-semibold text-neutral-900 dark:text-neutral-100"
                    >
                      Numéro de scellé STEB
                    </label>
                    {!pickup && expectedDeliverySeal && (
                      <span className="rounded-lg bg-neutral-100 px-2 py-0.5 font-mono text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        Attendu : {expectedDeliverySeal}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      id="steb-seal-input"
                      value={sealInput}
                      onChange={(e) => {
                        setSealInput(e.target.value.toUpperCase());
                        setError("");
                      }}
                      placeholder={
                        pickup
                          ? `Ex. ${suggestedSeal}`
                          : expectedDeliverySeal
                            ? `Recopiez ${expectedDeliverySeal}`
                            : `Ex. ${suggestedSeal}`
                      }
                      maxLength={24}
                      className="w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 font-mono text-sm uppercase text-neutral-900 focus:border-indigo-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                    {pickup && (
                      <button
                        type="button"
                        onClick={() => setSealInput(suggestedSeal)}
                        className="shrink-0 rounded-xl border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      >
                        Suggérer
                      </button>
                    )}
                  </div>
                  {sealMismatch && (
                    <p
                      role="alert"
                      className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                      <span>
                        Alerte sécurité : ce scellé ne correspond pas au scellé enregistré au départ ({expectedDeliverySeal}). Ne validez pas un colis échangé.
                      </span>
                    </p>
                  )}
                </section>

                {/* 3. Photo Proof + SHA-256 + Location */}
                <section
                  className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
                  aria-labelledby="proof-title"
                >
                  <h4
                    id="proof-title"
                    className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100"
                  >
                    <Camera size={17} />
                    Preuve photo horodatée & localisation
                  </h4>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {pickup
                      ? "Photographiez le colis fermé avec son scellé STEB. Empreinte SHA-256 calculée automatiquement."
                      : "Photographiez le colis intact remis au destinataire."}
                  </p>

                  {photo && (
                    <div className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <img
                        src={photo.data}
                        alt={
                          pickup
                            ? "Photo de conformité à la prise en charge"
                            : "Photo de conformité à la livraison"
                        }
                        className="h-16 w-16 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                          Photo enregistrée · {formatHandoverTime(photo.at)}
                        </p>
                        {photo.sha256 && (
                          <p className="truncate font-mono text-[11px] text-neutral-600 dark:text-neutral-400">
                            SHA-256 : {photo.sha256.slice(0, 16)}…
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => setPhoto(undefined)}
                          className="mt-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          Retirer la photo
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => chooseFile("photo", true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                    >
                      <Camera size={15} />
                      Prendre une photo
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => chooseFile("photo")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                    >
                      <Upload size={15} />
                      Importer une photo
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex gap-2">
                      <input
                        value={place}
                        onChange={(e) => setPlace(e.target.value)}
                        placeholder="Lieu de remise (facultatif, ex. CDG Terminal 2)"
                        maxLength={160}
                        aria-label="Lieu de remise"
                        className="w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={locate}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                      >
                        <MapPin size={14} />
                        GPS
                      </button>
                    </div>
                    {geoStatus && (
                      <p
                        role="status"
                        className="text-xs text-neutral-600 dark:text-neutral-400"
                      >
                        {geoStatus}
                      </p>
                    )}
                  </div>
                </section>

                {/* 4. Validation Tabs: QR vs PIN */}
                <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                  <div
                    role="tablist"
                    aria-label="Méthode de validation"
                    className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={validatorTab === "scan"}
                      onClick={() => {
                        setValidatorTab("scan");
                        setError("");
                      }}
                      className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                        validatorTab === "scan"
                          ? "bg-white text-indigo-600 shadow-sm dark:bg-neutral-900 dark:text-indigo-400"
                          : "text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      Scanner le QR de mon partenaire
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={validatorTab === "pin"}
                      onClick={() => {
                        setValidatorTab("pin");
                        setError("");
                      }}
                      className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                        validatorTab === "pin"
                          ? "bg-white text-indigo-600 shadow-sm dark:bg-neutral-900 dark:text-indigo-400"
                          : "text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      Saisir le code PIN (4 chiffres)
                    </button>
                  </div>

                  {/* Anti-bruteforce status */}
                  {isLocked ? (
                    <div
                      role="alert"
                      className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <Lock size={16} className="mt-0.5 shrink-0" />
                      <span>
                        Trop de tentatives erronées. Saisie verrouillée pendant{" "}
                        {lockSecondsLeft} s.
                      </span>
                    </div>
                  ) : (
                    failedAttempts > 0 && (
                      <p className="mb-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        Tentatives restantes : {remainingAttempts}/{MAX_PIN_ATTEMPTS}
                      </p>
                    )
                  )}

                  {validatorTab === "scan" ? (
                    <div className="space-y-3">
                      <QrScanner
                        matched={verified}
                        onRead={async (value) => {
                          if (isLocked) return false;
                          const ok = await verifyLocally(value, true);
                          if (!ok) return false;
                          setScannedToken(value);
                          setVerifiedMethod("camera");
                          setVerified(true);
                          try {
                            navigator.vibrate?.(100);
                          } catch {
                            /* optional */
                          }
                          return true;
                        }}
                      />

                      {verified && (
                        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                          <CheckCircle2 size={16} />
                          <span>
                            Pass cryptographique vérifié. Confirmez la remise ci-dessous.
                          </span>
                        </div>
                      )}

                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          disabled={busy || isLocked}
                          onClick={() => chooseFile("qr")}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                        >
                          <QrCode size={16} />
                          Importer une capture QR code
                        </button>

                        <button
                          type="button"
                          disabled={
                            busy ||
                            isLocked ||
                            !verified ||
                            !checklistComplete ||
                            sealMismatch ||
                            sealMissingAtDelivery
                          }
                          onClick={() =>
                            void validate(scannedToken || "", verifiedMethod)
                          }
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ShieldCheck size={17} />
                          {pickup
                            ? "Valider la prise en charge"
                            : "Valider la livraison"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void validate(code, "pin");
                      }}
                    >
                      <div
                        className="pin-display"
                        aria-label={`${Math.min(code.length, 4)} chiffres saisis sur 4`}
                      >
                        {[0, 1, 2, 3].map((index) => (
                          <span
                            key={`${index}-${code[index] || "empty"}`}
                            className={
                              /^\d{1,4}$/.test(code) && code[index]
                                ? "pin-digit filled"
                                : "pin-digit"
                            }
                            aria-hidden="true"
                          >
                            {/^\d{1,4}$/.test(code) ? code[index] : ""}
                          </span>
                        ))}
                      </div>

                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Code PIN à 4 chiffres communiqué par{" "}
                        {pickup ? "l’expéditeur" : "le destinataire"}
                        <input
                          value={code}
                          disabled={isLocked}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                            setCode(digits);
                            setError("");
                          }}
                          placeholder="0000"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength={4}
                          className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-center font-mono text-lg tracking-[0.4em] text-neutral-900 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                        />
                      </label>

                      <div
                        className="tactile-pin-pad"
                        role="group"
                        aria-label="Clavier numérique du code PIN"
                      >
                        {[
                          "1",
                          "2",
                          "3",
                          "4",
                          "5",
                          "6",
                          "7",
                          "8",
                          "9",
                          "clear",
                          "0",
                          "backspace",
                        ].map((key) => (
                          <button
                            key={key}
                            type="button"
                            disabled={isLocked}
                            aria-label={
                              key === "clear"
                                ? "Effacer le code"
                                : key === "backspace"
                                  ? "Effacer le dernier chiffre"
                                  : key
                            }
                            onClick={() => {
                              setCode((current) =>
                                key === "clear"
                                  ? ""
                                  : key === "backspace"
                                    ? current.slice(0, -1)
                                    : /^\d{0,3}$/.test(current)
                                      ? current + key
                                      : current,
                              );
                              setError("");
                            }}
                          >
                            {key === "clear" ? (
                              <span>Effacer</span>
                            ) : key === "backspace" ? (
                              <Delete size={20} />
                            ) : (
                              key
                            )}
                          </button>
                        ))}
                      </div>

                      <button
                        type="submit"
                        disabled={
                          busy ||
                          isLocked ||
                          code.length !== 4 ||
                          !checklistComplete ||
                          sealMismatch ||
                          sealMissingAtDelivery
                        }
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <ShieldCheck size={17} />
                        {pickup
                          ? "Valider la prise en charge"
                          : "Valider la livraison"}
                      </button>
                    </form>
                  )}

                  {error && (
                    <p
                      role="alert"
                      className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {error}
                    </p>
                  )}

                  {busy && (
                    <p
                      role="status"
                      className="mt-2 text-center text-xs text-neutral-500 dark:text-neutral-400"
                    >
                      Vérification sécurisée en cours…
                    </p>
                  )}
                </section>

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  ref={fileRef}
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Importer une image de remise"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void readFile(file);
                    e.target.value = "";
                  }}
                />
              </div>
            )}
          </>
        ) : (
          /* DELIVERED / RATINGS VIEW */
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <ShieldCheck
                size={36}
                className="mx-auto text-emerald-600 dark:text-emerald-400"
              />
              <h3 className="mt-2 text-lg font-bold text-neutral-900 dark:text-neutral-100">
                Article remis, merci !
              </h3>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                Caution de {euro(c.amount)} : remise enregistrée
                {c.sealNumber ? ` · Scellé ${c.sealNumber}` : ""}.
              </p>
            </div>

            {c.ratings ? (
              <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                <Check size={18} className="text-emerald-600 dark:text-emerald-400" />
                <span>Votre avis a été enregistré. Merci !</span>
              </div>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (ratings.every((r) => r > 0)) onUpdate({ ...c, ratings });
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    Comment s’est passée la livraison ?
                  </h3>
                  <button
                    type="button"
                    onClick={() => setRatings([5, 5, 5, 5])}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <Star size={14} />
                    Tout noter 5/5
                  </button>
                </div>

                <div className="rating-criteria">
                  {criteria.map((criterion, index) => (
                    <fieldset key={criterion}>
                      <legend>{criterion}</legend>
                      <div>
                        {[1, 2, 3, 4, 5].map((value) => (
                          <label key={value}>
                            <input
                              className="rating-input"
                              type="radio"
                              name={`rating-${index}`}
                              checked={ratings[index] === value}
                              onChange={() =>
                                setRatings(
                                  ratings.map((r, i) =>
                                    i === index ? value : r,
                                  ),
                                )
                              }
                              aria-label={`${criterion} : ${value} sur 5`}
                            />
                            <Star
                              size={23}
                              fill={value <= ratings[index] ? "#e1a32c" : "none"}
                              color={
                                value <= ratings[index] ? "#b87c0f" : "#9aa2ad"
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={ratings.some((r) => r === 0)}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Envoyer mon avis
                </button>
              </form>
            )}
          </div>
        )}

        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
          Preuves horodatées et empreintes SHA-256 conservées pour l’audit. La validation de remise déclenche le protocole de clôture du séquestre.
        </p>
      </div>
    </BottomSheet>
  );
}
