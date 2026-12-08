import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  Check,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  User,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import type {
  Registration,
  RegistrationAttachment,
} from "../../lib/localAuth";
import type { KycDocumentType } from "../../types/auth";
import { Dialog } from "../marketplace/Dialog";
import { CameraCapture } from "../common/CameraCapture";
import { PhoneInput } from "../common/PhoneInput";

const MAX_DATA_URL_BYTES = 2_800_000;

const emptyProfile: Registration = {
  username: "",
  firstName: "",
  lastName: "",
  birthDate: "",
  city: "",
  phone: "",
  email: "",
  password: "",
  role: "voyageur",
};

async function buildAttachment(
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
        reject(new Error("Impossible de lire le fichier sélectionné."));
      reader.readAsDataURL(file);
    });
  }
  if (dataUrl.length > MAX_DATA_URL_BYTES) {
    throw new Error(
      `Le fichier "${file.name}" est trop volumineux (max ~2 Mo).`,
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

export function AuthModal({
  initialTab = "login",
  apple = false,
  onClose,
  onSuccess,
}: {
  initialTab?: "login" | "register";
  apple?: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const { signIn, register } = useAuth();
  const [tab, setTab] = useState(initialTab);
  const [step, setStep] = useState<"profile" | "identity">("profile");
  const [profile, setProfile] = useState(emptyProfile);
  const [selfieAttachment, setSelfieAttachment] =
    useState<RegistrationAttachment | null>(null);
  const [identityAttachment, setIdentityAttachment] =
    useState<RegistrationAttachment | null>(null);
  const [identityDeferred, setIdentityDeferred] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const stepHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (step === "identity") stepHeading.current?.focus();
  }, [step]);

  const passwordCriteria = [
    { label: "8+ caractères", passed: profile.password.length >= 8 },
    { label: "Majuscule", passed: /[A-ZÀ-ÖØ-Þ]/.test(profile.password) },
    { label: "Chiffre", passed: /[0-9]/.test(profile.password) },
    { label: "Symbole", passed: /[^\p{L}\p{N}\s]/u.test(profile.password) },
  ];
  const passwordScore = passwordCriteria.filter(
    (criterion) => criterion.passed,
  ).length;
  const passwordLabel = ["Faible", "Faible", "Moyen", "Fort", "Impénétrable"][
    passwordScore
  ];

  const change = (field: keyof Registration, value: string) => {
    setProfile((current) => ({ ...current, [field]: value }));
    setError("");
  };

  const handleCapturedFile = async (
    file: File,
    previewUrl: string,
    docType: KycDocumentType,
    setter: (att: RegistrationAttachment | null) => void,
  ) => {
    setError("");
    try {
      const att = await buildAttachment(file, previewUrl, docType);
      setter(att);
      setIdentityDeferred(false);
    } catch (err) {
      setter(null);
      setError(
        err instanceof Error ? err.message : "Fichier justificatif invalide.",
      );
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (tab === "register" && step === "profile") {
      setStep("identity");
      return;
    }
    if (
      tab === "register" &&
      !identityDeferred &&
      (!selfieAttachment || !identityAttachment)
    ) {
      setError(
        "Ajoutez un selfie et une pièce d’identité, ou cliquez sur « Fournir mes justificatifs plus tard ».",
      );
      return;
    }
    setBusy(true);
    try {
      if (tab === "login") {
        await signIn(profile.email, profile.password);
      } else {
        await register({
          ...profile,
          identityDocuments:
            !identityDeferred && identityAttachment && selfieAttachment
              ? [identityAttachment, selfieAttachment]
              : undefined,
        });
      }
      if (mounted.current) {
        onSuccess(
          tab === "login"
            ? "Connexion réussie."
            : !identityDeferred
              ? "Compte créé. Vos justificatifs KYC sont en attente de validation."
              : "Compte créé. Vous pourrez déposer vos justificatifs KYC depuis votre profil.",
        );
      }
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Connexion indisponible. Réessayez.",
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Dialog
      title={
        apple
          ? "Connexion / Inscription"
          : tab === "login"
            ? "Se connecter"
            : "Créer un compte"
      }
      onClose={onClose}
    >
      {apple && (
        <p className="info-box">
          <ShieldCheck size={18} />
          Apple Sign-In n’est pas encore configuré sur cette instance.
          Connectez-vous ou créez votre compte avec votre adresse e-mail
          ci-dessous.
        </p>
      )}
      <div className="segment auth-tabs" aria-label="Authentification">
        <button
          type="button"
          aria-pressed={tab === "login"}
          disabled={busy}
          onClick={() => {
            setTab("login");
            setError("");
          }}
        >
          Connexion
        </button>
        <button
          type="button"
          aria-pressed={tab === "register"}
          disabled={busy}
          onClick={() => {
            setTab("register");
            setError("");
          }}
        >
          Inscription
        </button>
      </div>
      <form className="publish-form auth-form" onSubmit={submit}>
        {tab === "register" && (
          <ol className="auth-steps" aria-label="Étapes de l’inscription">
            <li aria-current={step === "profile" ? "step" : undefined}>
              1. Votre profil
            </li>
            <li aria-current={step === "identity" ? "step" : undefined}>
              2. Vérification d’identité
            </li>
          </ol>
        )}
        {tab === "login" || step === "profile" ? (
          <>
            {tab === "register" && (
              <>
                <label>
                  Nom d’utilisateur
                  <div className="relative">
                    <User
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                    />
                    <input
                      required
                      minLength={3}
                      maxLength={40}
                      autoComplete="username"
                      value={profile.username}
                      onChange={(e) => change("username", e.target.value)}
                      className="!pl-9"
                    />
                  </div>
                </label>
                <div className="form-grid">
                  <label>
                    Prénom
                    <div className="relative">
                      <User
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                      />
                      <input
                        required
                        maxLength={80}
                        autoComplete="given-name"
                        value={profile.firstName}
                        onChange={(e) => change("firstName", e.target.value)}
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
                        required
                        maxLength={80}
                        autoComplete="family-name"
                        value={profile.lastName}
                        onChange={(e) => change("lastName", e.target.value)}
                        className="!pl-9"
                      />
                    </div>
                  </label>
                  <label>
                    Date de naissance
                    <div className="relative">
                      <Calendar
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                      />
                      <input
                        required
                        type="date"
                        autoComplete="bday"
                        max={new Date().toLocaleDateString("en-CA")}
                        value={profile.birthDate}
                        onChange={(e) => change("birthDate", e.target.value)}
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
                        required
                        maxLength={100}
                        autoComplete="address-level2"
                        value={profile.city}
                        onChange={(e) => change("city", e.target.value)}
                        className="!pl-9"
                      />
                    </div>
                  </label>
                </div>
                <PhoneInput
                  label="Téléphone"
                  required
                  value={profile.phone}
                  onChange={(e164) => change("phone", e164)}
                />
              </>
            )}
            <label>
              Adresse e-mail
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                />
                <input
                  required
                  name="email"
                  placeholder="vous@exemple.fr"
                  type="email"
                  autoComplete="email"
                  value={profile.email}
                  onChange={(e) => change("email", e.target.value)}
                  className="!pl-9"
                />
              </div>
            </label>
            <label>
              Mot de passe
              <div className="relative">
                <Lock
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 pointer-events-none"
                />
                <input
                  required
                  type="password"
                  minLength={tab === "register" ? 8 : undefined}
                  autoComplete={
                    tab === "register" ? "new-password" : "current-password"
                  }
                  value={profile.password}
                  onChange={(e) => change("password", e.target.value)}
                  className="!pl-9"
                />
              </div>
              {tab === "register" && <small>Au moins 8 caractères.</small>}
            </label>
            {tab === "register" && (
              <section
                className="password-strength"
                aria-label="Robustesse de votre secret"
              >
                <div>
                  <span>Force du mot de passe</span>
                  <strong aria-live="polite">{passwordLabel}</strong>
                </div>
                <div
                  className="password-bars"
                  role="meter"
                  aria-label="Critères de composition"
                  aria-valuemin={0}
                  aria-valuemax={4}
                  aria-valuenow={passwordScore}
                  aria-valuetext={passwordLabel}
                >
                  {passwordCriteria.map((_, index) => (
                    <span
                      key={index}
                      className={
                        index < passwordScore
                          ? `filled strength-${passwordScore}`
                          : ""
                      }
                    />
                  ))}
                </div>
                <ul>
                  {passwordCriteria.map(({ label, passed }) => (
                    <li key={label} className={passed ? "passed" : ""}>
                      <Check size={14} aria-hidden="true" />
                      {label}
                    </li>
                  ))}
                </ul>
                <small>
                  Indication des critères de composition ; privilégiez une
                  phrase longue et unique.
                </small>
              </section>
            )}

            {tab === "register" && (
              <div
                className="auth-role-picker"
                role="group"
                aria-label="Votre activité"
              >
                {(
                  [
                    { role: "voyageur", label: "Voyageur" },
                    { role: "expediteur", label: "Expéditeur" },
                    { role: "transporteur_pro", label: "Professionnel" },
                  ] as const
                ).map(({ role, label }) => (
                  <button
                    type="button"
                    key={role}
                    aria-pressed={profile.role === role}
                    onClick={() => change("role", role)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <h3 ref={stepHeading} tabIndex={-1}>
              Vérification d’identité KYC
            </h3>
            <p className="muted">
              Prenez un selfie et photographiez ou importez votre pièce
              d’identité. Votre dossier sera examiné par un administrateur.
            </p>
            <CameraCapture
              mode="user"
              label="Selfie de vérification"
              captureLabel="Prendre mon selfie"
              acceptFiles="image/jpeg,image/png,image/webp"
              onCapture={(file, url) =>
                void handleCapturedFile(
                  file,
                  url,
                  "selfie",
                  setSelfieAttachment,
                )
              }
              onError={(msg) => setError(msg)}
            />
            <CameraCapture
              mode="environment"
              label="Pièce d’identité (CNI ou Passeport)"
              captureLabel="Capturer ma pièce d’identité"
              onCapture={(file, url) =>
                void handleCapturedFile(
                  file,
                  url,
                  "cni",
                  setIdentityAttachment,
                )
              }
              onError={(msg) => setError(msg)}
            />
            <button
              type="button"
              className="outline-button"
              onClick={() => {
                setIdentityDeferred(true);
                setError("");
              }}
            >
              Fournir mes justificatifs plus tard
            </button>
            {identityDeferred && (
              <p role="status" className="info-box">
                <Check size={18} />
                Vous pourrez compléter vos justificatifs ultérieurement depuis
                votre profil.
              </p>
            )}
            <p className="demo-note">
              Votre identité reste en attente jusqu’à la validation manuelle de
              vos justificatifs.
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button
          className="primary-button"
          type="submit"
          disabled={
            busy ||
            (tab === "register" &&
              step === "identity" &&
              !identityDeferred &&
              (!selfieAttachment || !identityAttachment))
          }
        >
          {busy
            ? "Veuillez patienter…"
            : tab === "login"
              ? "Se connecter"
              : step === "profile"
                ? "Continuer vers la vérification"
                : "Valider mon inscription"}
          <ArrowRight size={18} />
        </button>
        {tab === "register" && step === "identity" && (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => {
              setStep("profile");
              setError("");
            }}
          >
            Retour au profil
          </button>
        )}
      </form>
    </Dialog>
  );
}
