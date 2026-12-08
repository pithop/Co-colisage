import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Luggage,
  Mail,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  User,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import type {
  Registration,
  RegistrationAttachment,
} from "../../lib/localAuth";
import type { KycDocumentType, UserRole } from "../../types/auth";
import { AuthPageShell } from "./LoginPage";
import { Dialog } from "../marketplace/Dialog";
import { CameraCapture } from "../common/CameraCapture";
import { CountrySelect, PhoneInput } from "../common/PhoneInput";
import { DEFAULT_COUNTRY_ISO } from "../../data/countries";
import {
  apiSendEmailCode,
  apiSendSmsCode,
  apiVerifyEmailCode,
  apiVerifySmsCode,
} from "../../utils/apiSync";

const MAX_DATA_URL_BYTES = 2_800_000;

async function prepareKycAttachment(
  file: File,
  previewUrl: string,
  docType: KycDocumentType,
): Promise<RegistrationAttachment> {
  let dataUrl = previewUrl;
  if (!dataUrl || !dataUrl.startsWith("data:")) {
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () =>
        reject(new Error("Impossible de lire le fichier capturé."));
      reader.readAsDataURL(file);
    });
  }
  if (dataUrl.length > MAX_DATA_URL_BYTES) {
    throw new Error(
      `Le fichier "${file.name}" est trop volumineux (max ~2 Mo). Prenez une photo plus légère.`,
    );
  }
  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || "image/jpeg",
    data: dataUrl,
    docType,
  };
}

const roles = [
  {
    id: "traveler",
    role: "voyageur",
    label: "Voyageur Particulier",
    detail: "Valorisez les kilos libres de votre valise.",
    Icon: Luggage,
  },
  {
    id: "sender",
    role: "expediteur",
    label: "Expéditeur de Colis",
    detail: "Confiez vos colis à un voyageur de confiance.",
    Icon: Package,
  },
  {
    id: "buyer",
    role: "expediteur",
    label: "Acheteur Shop & Go",
    detail: "Faites acheter et livrer vos envies.",
    Icon: ShoppingBag,
  },
  {
    id: "professional",
    role: "transporteur_pro",
    label: "Transporteur Flotte Pro",
    detail: "Développez votre activité de transport.",
    Icon: Truck,
  },
] satisfies {
  id: string;
  role: UserRole;
  label: string;
  detail: string;
  Icon: typeof Luggage;
}[];

export const passwordCriteria = (password: string) => [
  { label: "Au moins 12 caractères", met: password.length >= 12 },
  {
    label: "Minuscules et majuscules",
    met: /[a-z]/.test(password) && /[A-Z]/.test(password),
  },
  { label: "Au moins un chiffre", met: /[0-9]/.test(password) },
  {
    label: "Au moins un caractère spécial",
    met: /[^\p{L}\p{N}\s]/u.test(password),
  },
];

export function RegisterPage() {
  const {
    register,
    user,
    openGoogleModal,
    backendOnline,
    refreshSession,
  } = useAuth();
  const [step, setStep] = useState(0);
  const [roleId, setRoleId] = useState("traveler");
  const [input, setInput] = useState<Registration>({
    username: "",
    firstName: "",
    lastName: "",
    birthDate: "",
    city: "",
    phone: "",
    email: "",
    password: "",
    role: "voyageur",
  });
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [consent, setConsent] = useState(false);
  const [terms, setTerms] = useState(false);

  // Real Camera / File KYC capture state
  const [idDocType, setIdDocType] = useState<"passport" | "cni">("cni");
  const [idCapture, setIdCapture] = useState<RegistrationAttachment | null>(
    null,
  );
  const [selfieCapture, setSelfieCapture] =
    useState<RegistrationAttachment | null>(null);
  const [deferred, setDeferred] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Post-registration OTP verification state
  const [justRegistered, setJustRegistered] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpBusy, setEmailOtpBusy] = useState(false);
  const [emailOtpMsg, setEmailOtpMsg] = useState("");
  const [emailOtpError, setEmailOtpError] = useState("");

  const [smsOtpCode, setSmsOtpCode] = useState("");
  const [smsOtpSent, setSmsOtpSent] = useState(false);
  const [smsOtpBusy, setSmsOtpBusy] = useState(false);
  const [smsOtpMsg, setSmsOtpMsg] = useState("");
  const [smsOtpError, setSmsOtpError] = useState("");

  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const criteria = passwordCriteria(input.password);
  const strength = criteria.filter((c) => c.met).length;

  const set = (field: keyof Registration, value: string) =>
    setInput((current) => ({ ...current, [field]: value }));

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const handleCapture = async (
    file: File,
    previewUrl: string,
    docType: KycDocumentType,
    setter: (att: RegistrationAttachment | null) => void,
  ) => {
    setError("");
    try {
      const att = await prepareKycAttachment(file, previewUrl, docType);
      setter(att);
      setDeferred(false);
    } catch (err) {
      setter(null);
      setError(
        err instanceof Error ? err.message : "Fichier justificatif invalide.",
      );
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (step === 1) {
      if (!/^\+[1-9]\d{6,14}$/.test(input.phone.trim())) {
        setError("Saisissez un numéro de téléphone valide.");
        return;
      }
      if (
        !input.firstName.trim() ||
        !input.lastName.trim() ||
        !input.username.trim() ||
        !input.city.trim()
      ) {
        setError("Complétez tous les champs de votre identité.");
        return;
      }
      const birthday = new Date(`${input.birthDate}T00:00:00`);
      if (!Number.isFinite(birthday.getTime()) || birthday >= new Date()) {
        setError("Indiquez une date de naissance dans le passé.");
        return;
      }
    }
    if (step === 2 && (strength < 4 || input.password !== confirmation)) {
      setError(
        strength < 4
          ? "Respectez les quatre critères du mot de passe."
          : "Les mots de passe ne correspondent pas.",
      );
      return;
    }
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (!consent) return;
    if (!deferred && (!idCapture || !selfieCapture)) {
      setError(
        "Capturez votre pièce d’identité et votre selfie, ou cochez « Fournir mes justificatifs plus tard ».",
      );
      return;
    }

    setBusy(true);
    try {
      const selected = roles.find((r) => r.id === roleId) || roles[0];
      const docs: RegistrationAttachment[] | undefined =
        !deferred && idCapture && selfieCapture
          ? [{ ...idCapture, docType: idDocType }, selfieCapture]
          : undefined;

      await register({
        ...input,
        role: selected.role,
        roles: [
          roleId === "buyer"
            ? "buyer"
            : roleId === "sender"
              ? "sender"
              : "carrier",
        ],
        phone: input.phone.trim(),
        identityDocuments: docs,
      });

      if (backendOnline) {
        setJustRegistered(true);
      } else {
        window.location.hash = "tracking";
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "La création du compte a échoué. Réessayez.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (emailOtpBusy) return;
    setEmailOtpError("");
    setEmailOtpMsg("");
    setEmailOtpBusy(true);
    try {
      await apiSendEmailCode({ purpose: "verify_email" });
      setEmailOtpSent(true);
      setEmailOtpMsg("Code à 6 chiffres envoyé à votre adresse e-mail.");
    } catch (err) {
      setEmailOtpError(
        err instanceof Error
          ? err.message
          : "Impossible d’envoyer le code e-mail.",
      );
    } finally {
      setEmailOtpBusy(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (emailOtpBusy || !emailOtpCode.trim()) return;
    setEmailOtpError("");
    setEmailOtpMsg("");
    setEmailOtpBusy(true);
    try {
      await apiVerifyEmailCode({ code: emailOtpCode.trim() });
      await refreshSession();
      setEmailOtpMsg("Adresse e-mail vérifiée.");
    } catch (err) {
      setEmailOtpError(
        err instanceof Error ? err.message : "Code e-mail invalide.",
      );
    } finally {
      setEmailOtpBusy(false);
    }
  };

  const handleSendSmsOtp = async () => {
    if (smsOtpBusy) return;
    setSmsOtpError("");
    setSmsOtpMsg("");
    setSmsOtpBusy(true);
    try {
      await apiSendSmsCode({});
      setSmsOtpSent(true);
      setSmsOtpMsg("Code SMS envoyé sur votre numéro.");
    } catch (err) {
      setSmsOtpError(
        err instanceof Error ? err.message : "Impossible d’envoyer le SMS.",
      );
    } finally {
      setSmsOtpBusy(false);
    }
  };

  const handleVerifySmsOtp = async () => {
    if (smsOtpBusy || !smsOtpCode.trim()) return;
    setSmsOtpError("");
    setSmsOtpMsg("");
    setSmsOtpBusy(true);
    try {
      await apiVerifySmsCode({ code: smsOtpCode.trim() });
      await refreshSession();
      setSmsOtpMsg("Numéro de téléphone vérifié.");
    } catch (err) {
      setSmsOtpError(
        err instanceof Error ? err.message : "Code SMS invalide.",
      );
    } finally {
      setSmsOtpBusy(false);
    }
  };

  const labels = ["Votre rôle", "Votre identité", "Sécurité", "Vérification"];

  return (
    <AuthPageShell>
      <div className="bv-auth-topline">
        <span>Déjà membre ?</span>
        <a href="#login">
          Se connecter
          <ArrowRight size={15} />
        </a>
      </div>
      <div className="bv-auth-content bv-register-content">
        {justRegistered && user ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
              <CheckCircle2
                size={22}
                className="text-emerald-600 shrink-0 mt-0.5"
              />
              <div className="space-y-1 text-xs text-emerald-950 dark:text-emerald-100">
                <h3 className="text-sm font-bold">
                  Bienvenue sur BagVoyage, {user.name}
                </h3>
                <p>
                  Votre compte est créé.{" "}
                  {user.kycStatus === "pending"
                    ? "Vos documents KYC ont été transmis et sont en attente de validation par un administrateur."
                    : "Vous pourrez compléter votre dossier KYC à tout moment depuis votre profil."}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Mail size={15} className="text-blue-600" />
                  Vérifier votre e-mail ({user.email})
                </span>
                {user.emailVerified ? (
                  <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                    <Check size={13} /> Vérifié
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={emailOtpBusy}
                    onClick={handleSendEmailOtp}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-semibold"
                  >
                    {emailOtpBusy
                      ? "Envoi…"
                      : emailOtpSent
                        ? "Renvoyer le code"
                        : "Envoyer un code"}
                  </button>
                )}
              </div>

              {emailOtpSent && !user.emailVerified && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Code à 6 chiffres"
                    value={emailOtpCode}
                    onChange={(e) => setEmailOtpCode(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={emailOtpBusy || !emailOtpCode.trim()}
                    onClick={handleVerifyEmailOtp}
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    Valider
                  </button>
                </div>
              )}

              {emailOtpMsg && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {emailOtpMsg}
                </p>
              )}
              {emailOtpError && (
                <p
                  role="alert"
                  className="text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5"
                >
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  <span>{emailOtpError}</span>
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Smartphone size={15} className="text-blue-600" />
                  Vérifier votre téléphone ({user.phone || "non renseigné"})
                </span>
                {user.phoneVerified ? (
                  <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                    <Check size={13} /> Vérifié
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={smsOtpBusy || !user.phone}
                    onClick={handleSendSmsOtp}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-semibold"
                  >
                    {smsOtpBusy
                      ? "Envoi…"
                      : smsOtpSent
                        ? "Renvoyer SMS"
                        : "Envoyer code SMS"}
                  </button>
                )}
              </div>

              {smsOtpSent && !user.phoneVerified && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Code SMS à 6 chiffres"
                    value={smsOtpCode}
                    onChange={(e) => setSmsOtpCode(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={smsOtpBusy || !smsOtpCode.trim()}
                    onClick={handleVerifySmsOtp}
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    Valider
                  </button>
                </div>
              )}

              {smsOtpMsg && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {smsOtpMsg}
                </p>
              )}
              {smsOtpError && (
                <p
                  role="alert"
                  className="text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5"
                >
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  <span>{smsOtpError}</span>
                </p>
              )}
            </div>

            <button
              type="button"
              className="bv-primary w-full"
              onClick={() => {
                window.location.hash = "tracking";
              }}
            >
              Accéder à mon espace
              <ArrowRight size={18} />
            </button>
          </div>
        ) : (
          <>
            <ol
              className="bv-registration-steps"
              aria-label="Étapes de création du compte"
            >
              {labels.map((label, i) => (
                <li
                  key={label}
                  aria-current={step === i ? "step" : undefined}
                  className={i <= step ? "active" : ""}
                >
                  <span>{i < step ? <Check size={14} /> : i + 1}</span>
                  <small>{label}</small>
                </li>
              ))}
            </ol>
            <span className="bv-eyebrow">ÉTAPE {step + 1} SUR 4</span>
            <h2 ref={heading} tabIndex={-1}>
              {
                [
                  "Votre voyage\ncommence ici.",
                  "Faisons\nconnaissance.",
                  "La confiance\nse protège.",
                  "Vérification\nd’identité.",
                ][step]
              }
            </h2>
            <p className="bv-muted">
              {
                [
                  "Comment souhaitez-vous utiliser BagVoyage ?",
                  "Les bonnes coordonnées pour les bonnes rencontres.",
                  "Choisissez un mot de passe unique pour votre compte.",
                  "Capturez vos justificatifs ou complétez votre dossier plus tard.",
                ][step]
              }
            </p>
            {user ? (
              <div className="bv-session-card">
                <h3>Vous êtes déjà connecté, {user.name}.</h3>
                <a className="bv-primary" href="#tracking">
                  Voir mes expéditions
                  <ArrowRight size={18} />
                </a>
              </div>
            ) : (
              <form className="bv-form" onSubmit={submit}>
                {step === 0 && (
                  <>
                    <div className="mb-4">
                      <button
                        type="button"
                        className="bv-oauth-btn google w-full"
                        onClick={() => openGoogleModal()}
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                            fill="#4285F4"
                          />
                          <path
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                            fill="#34A853"
                          />
                          <path
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                            fill="#FBBC05"
                          />
                          <path
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                            fill="#EA4335"
                          />
                        </svg>
                        <span>Continuer avec Google</span>
                      </button>
                    </div>
                    <div className="bv-auth-divider mb-4">
                      <span>ou créez votre compte étape par étape</span>
                    </div>
                    <fieldset className="bv-role-options">
                      <legend className="sr-only">Choisissez votre rôle</legend>
                      {roles.map(({ id, label, detail, Icon }) => (
                        <label
                          key={id}
                          className={roleId === id ? "selected" : ""}
                        >
                          <input
                            type="radio"
                            name="account-role"
                            value={id}
                            checked={roleId === id}
                            onChange={() => setRoleId(id)}
                          />
                          <Icon size={23} />
                          <span>
                            <strong>{label}</strong>
                            <small>{detail}</small>
                          </span>
                          <span className="bv-role-check">
                            {roleId === id && <Check size={14} />}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </>
                )}
                {step === 1 && (
                  <>
                    <div className="bv-form-grid">
                      <label>
                        Prénom
                        <div className="relative">
                          <User
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                          />
                          <input
                            autoComplete="given-name"
                            required
                            maxLength={80}
                            placeholder="Amine"
                            value={input.firstName}
                            onChange={(e) => set("firstName", e.target.value)}
                            className="!pl-9"
                          />
                        </div>
                      </label>
                      <label>
                        Nom
                        <div className="relative">
                          <User
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                          />
                          <input
                            autoComplete="family-name"
                            required
                            maxLength={80}
                            placeholder="Benali"
                            value={input.lastName}
                            onChange={(e) => set("lastName", e.target.value)}
                            className="!pl-9"
                          />
                        </div>
                      </label>
                    </div>
                    <label>
                      Nom d’utilisateur
                      <div className="relative">
                        <User
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                        />
                        <input
                          autoComplete="username"
                          required
                          minLength={3}
                          maxLength={40}
                          placeholder="amine.benali"
                          value={input.username}
                          onChange={(e) => set("username", e.target.value)}
                          className="!pl-9"
                        />
                      </div>
                    </label>
                    <label>
                      Adresse e-mail
                      <div className="relative">
                        <Mail
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                        />
                        <input
                          type="email"
                          autoComplete="email"
                          required
                          maxLength={254}
                          placeholder="vous@exemple.fr"
                          value={input.email}
                          onChange={(e) => set("email", e.target.value)}
                          className="!pl-9"
                        />
                      </div>
                    </label>
                    <div className="bv-form-grid">
                      <label>
                        Date de naissance
                        <div className="relative">
                          <Calendar
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                          />
                          <input
                            type="date"
                            autoComplete="bday"
                            max={new Date(Date.now() - 86400000)
                              .toISOString()
                              .slice(0, 10)}
                            required
                            value={input.birthDate}
                            onChange={(e) => set("birthDate", e.target.value)}
                            className="!pl-9"
                          />
                        </div>
                      </label>
                      <label>
                        Ville
                        <div className="relative">
                          <MapPin
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                          />
                          <input
                            autoComplete="address-level2"
                            required
                            maxLength={100}
                            placeholder="Paris, Alger, Lyon…"
                            value={input.city}
                            onChange={(e) => set("city", e.target.value)}
                            className="!pl-9"
                          />
                        </div>
                      </label>
                    </div>
                    <CountrySelect
                      label="Pays de résidence"
                      value={countryIso}
                      onChange={(country) => setCountryIso(country.iso)}
                      required
                    />
                    <PhoneInput
                      label="Téléphone mobile"
                      countryIso={countryIso}
                      value={input.phone}
                      onChange={(e164) => set("phone", e164)}
                      onCountryChange={(country) => setCountryIso(country.iso)}
                      required
                      error={
                        error && !/^\+[1-9]\d{6,14}$/.test(input.phone.trim())
                          ? "Numéro requis au format international."
                          : undefined
                      }
                    />
                  </>
                )}
                {step === 2 && (
                  <>
                    <label>
                      Mot de passe
                      <span className="bv-password-field relative">
                        <Lock
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none z-10"
                        />
                        <input
                          type={visible ? "text" : "password"}
                          autoComplete="new-password"
                          required
                          value={input.password}
                          onChange={(e) => set("password", e.target.value)}
                          aria-describedby="bv-password-criteria"
                          className="!pl-9"
                        />
                        <button
                          type="button"
                          aria-label={
                            visible
                              ? "Masquer le mot de passe"
                              : "Afficher le mot de passe"
                          }
                          aria-pressed={visible}
                          onClick={() => setVisible(!visible)}
                        >
                          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </span>
                    </label>
                    <div
                      className="bv-password-strength"
                      role="meter"
                      aria-label="Force du mot de passe"
                      aria-valuemin={0}
                      aria-valuemax={4}
                      aria-valuenow={strength}
                      aria-valuetext={`${strength} critères sur 4`}
                    >
                      {criteria.map((c, i) => (
                        <span
                          key={c.label}
                          className={i < strength ? "filled" : ""}
                        />
                      ))}
                    </div>
                    <ul
                      id="bv-password-criteria"
                      className="bv-password-criteria"
                    >
                      {criteria.map((c) => (
                        <li key={c.label} className={c.met ? "met" : ""}>
                          <Check size={15} />
                          <span>{c.label}</span>
                          <span className="sr-only">
                            {c.met ? "Respecté" : "Non respecté"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <label>
                      Confirmer le mot de passe
                      <span className="bv-password-field relative">
                        <Lock
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none z-10"
                        />
                        <input
                          type={confirmVisible ? "text" : "password"}
                          autoComplete="new-password"
                          required
                          value={confirmation}
                          onChange={(e) => setConfirmation(e.target.value)}
                          className="!pl-9"
                        />
                        <button
                          type="button"
                          aria-label={
                            confirmVisible
                              ? "Masquer la confirmation du mot de passe"
                              : "Afficher la confirmation du mot de passe"
                          }
                          aria-pressed={confirmVisible}
                          onClick={() => setConfirmVisible(!confirmVisible)}
                        >
                          {confirmVisible ? (
                            <EyeOff size={19} />
                          ) : (
                            <Eye size={19} />
                          )}
                        </button>
                      </span>
                      {confirmation && input.password !== confirmation && (
                        <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                          Les mots de passe ne correspondent pas.
                        </span>
                      )}
                    </label>
                  </>
                )}
                {step === 3 && (
                  <>
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIdDocType("cni")}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            idDocType === "cni"
                              ? "bg-blue-600 text-white border-blue-600"
                              : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          Carte Nationale d’Identité
                        </button>
                        <button
                          type="button"
                          onClick={() => setIdDocType("passport")}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            idDocType === "passport"
                              ? "bg-blue-600 text-white border-blue-600"
                              : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          Passeport biométrique
                        </button>
                      </div>

                      <CameraCapture
                        mode="environment"
                        label={
                          idDocType === "passport"
                            ? "Passeport (page photo)"
                            : "Pièce d’identité (CNI)"
                        }
                        captureLabel="Capturer le document"
                        onCapture={(file, url) =>
                          void handleCapture(file, url, idDocType, setIdCapture)
                        }
                        onError={(msg) => setError(msg)}
                      />

                      <CameraCapture
                        mode="user"
                        label="Selfie de vérification"
                        captureLabel="Prendre mon selfie"
                        acceptFiles="image/jpeg,image/png,image/webp"
                        onCapture={(file, url) =>
                          void handleCapture(
                            file,
                            url,
                            "selfie",
                            setSelfieCapture,
                          )
                        }
                        onError={(msg) => setError(msg)}
                      />
                    </div>

                    <label className="bv-checkbox">
                      <input
                        type="checkbox"
                        checked={deferred}
                        onChange={(e) => setDeferred(e.target.checked)}
                      />
                      Fournir mes justificatifs plus tard
                    </label>
                    <label className="bv-checkbox">
                      <input
                        type="checkbox"
                        required
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      <span>
                        J’accepte les{" "}
                        <button
                          type="button"
                          className="bv-text-button"
                          onClick={() => setTerms(true)}
                        >
                          conditions générales d’utilisation de BagVoyage
                        </button>
                        .
                      </span>
                    </label>
                    <p className="bv-fine-print">
                      <ShieldCheck size={15} />
                      Vos justificatifs sont transmis en statut « En attente » et
                      vérifiés par un administrateur avant certification KYC.
                    </p>
                  </>
                )}
                {error && (
                  <p className="bv-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="bv-step-actions">
                  {step > 0 && (
                    <button
                      type="button"
                      className="bv-secondary"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setStep(step - 1);
                      }}
                    >
                      <ArrowLeft size={17} />
                      Retour
                    </button>
                  )}
                  <button
                    className="bv-primary"
                    type="submit"
                    disabled={
                      busy ||
                      (step === 3 &&
                        !deferred &&
                        (!idCapture || !selfieCapture))
                    }
                  >
                    {busy
                      ? "Création du compte…"
                      : step === 3
                        ? "Créer mon compte"
                        : "Continuer"}
                    <ArrowRight size={18} />
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
      {terms && (
        <Dialog
          title="Conditions Générales d’Utilisation (CGU)"
          onClose={() => setTerms(false)}
        >
          <p>
            BagVoyage sécurise chaque mise en relation par séquestre bancaire et
            scellé inviolable OACI STEB. Déclarez fidèlement le contenu et la
            valeur marchande de vos biens. Respectez la réglementation douanière
            en vigueur.
          </p>
        </Dialog>
      )}
    </AuthPageShell>
  );
}
