import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  checkBackendAvailable,
  getBackendConfigStatus,
  type BackendConfigStatus,
} from "../../utils/apiSync";

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GoogleIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      type?: "standard" | "icon";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      logo_alignment?: "left" | "center";
      width?: number | string;
      locale?: string;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdApi;
      };
    };
  }
}

interface GoogleSignInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

function isValidGoogleClientId(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("your-google-client-id")) return false;
  if (trimmed.includes("example") || trimmed === "undefined") return false;
  return trimmed.includes(".apps.googleusercontent.com");
}

function loadGisScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Environnement navigateur indisponible."));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${GIS_SCRIPT_SRC}"]`,
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Impossible de charger Google Identity Services.")),
        { once: true },
      );
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Impossible de charger le SDK Google Identity Services."));
    document.head.appendChild(script);
  });
}

export function GoogleSignInModal({
  isOpen,
  onClose,
  onSuccess,
}: GoogleSignInModalProps) {
  const { signInWithGoogleCredential, configStatus: ctxConfig } = useAuth();
  const buttonContainerRef = useRef<HTMLDivElement>(null);

  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gisReady, setGisReady] = useState(false);
  const [serverConfig, setServerConfig] = useState<BackendConfigStatus | null>(
    ctxConfig,
  );
  const [apiReachable, setApiReachable] = useState<boolean>(true);

  const clientId = (
    import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
  )?.trim();
  const hasValidClientId = isValidGoogleClientId(clientId);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setError("");
    setGisReady(false);

    const setup = async () => {
      setChecking(true);
      try {
        const reachable = await checkBackendAvailable();
        if (cancelled) return;
        setApiReachable(reachable);

        let cfg = ctxConfig;
        if (reachable && !cfg) {
          cfg = await getBackendConfigStatus();
        }
        if (cancelled) return;
        setServerConfig(cfg);

        const backendGoogleReady = reachable && cfg?.googleOAuth === true;
        if (!hasValidClientId || !backendGoogleReady) {
          return;
        }

        await loadGisScript();
        if (cancelled) return;

        const googleId = window.google?.accounts?.id;
        const container = buttonContainerRef.current;
        if (!googleId || !container) {
          throw new Error("Initialisation Google Identity Services impossible.");
        }

        container.innerHTML = "";
        googleId.initialize({
          client_id: clientId,
          callback: async (response: GoogleCredentialResponse) => {
            if (!response?.credential) {
              setError("Jeton d'identification Google non reçu.");
              return;
            }
            setBusy(true);
            setError("");
            try {
              await signInWithGoogleCredential(response.credential);
              onClose();
              onSuccess?.();
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "Échec de l'authentification Google côté serveur.",
              );
            } finally {
              setBusy(false);
            }
          },
          cancel_on_tap_outside: true,
        });

        googleId.renderButton(container, {
          theme: "outline",
          size: "large",
          type: "standard",
          text: "continue_with",
          shape: "pill",
          logo_alignment: "left",
          width: 340,
          locale: "fr",
        });
        setGisReady(true);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Google Sign-In indisponible pour le moment.",
          );
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    void setup();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    hasValidClientId,
    clientId,
    ctxConfig,
    signInWithGoogleCredential,
    onClose,
    onSuccess,
  ]);

  if (!isOpen) return null;

  const isFullyConfigured =
    hasValidClientId && apiReachable && serverConfig?.googleOAuth === true;

  const navigateTo = (hash: "login" | "register") => {
    onClose();
    window.location.hash = hash;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="google-signin-title"
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden relative"
      >
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shadow-xs">
              <svg
                width="22"
                height="22"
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
            </div>
            <div>
              <h3
                id="google-signin-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Connexion Google
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Google Identity Services (OAuth 2.0)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {checking ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 size={24} className="animate-spin text-blue-600" />
              <span className="text-xs font-medium">
                Vérification de la configuration Google OAuth…
              </span>
            </div>
          ) : isFullyConfigured ? (
            <>
              <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-800/60 p-3.5 flex items-start gap-3">
                <ShieldCheck
                  size={20}
                  className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
                />
                <p className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                  Authentification officielle Google Identity Services. Votre
                  jeton ID est vérifié côté serveur avant l’ouverture de votre
                  session.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center py-3 min-h-[60px]">
                <div ref={buttonContainerRef} className="flex justify-center" />
                {busy && (
                  <p className="mt-3 text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" />
                    Vérification du jeton Google en cours…
                  </p>
                )}
                {!gisReady && !error && !busy && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Chargement du bouton officiel Google…
                  </p>
                )}
              </div>

              {gisReady && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-1.5">
                  <CheckCircle2 size={13} />
                  Canal OAuth Google prêt
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-4 flex items-start gap-3">
                <AlertCircle
                  size={20}
                  className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                />
                <div className="space-y-1.5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                  <p className="font-bold">
                    Google OAuth n’est pas encore configuré sur cet
                    environnement.
                  </p>
                  <p>
                    Pour activer la connexion Google officielle, configurez{" "}
                    <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 font-mono text-[11px]">
                      VITE_GOOGLE_CLIENT_ID
                    </code>{" "}
                    (Vercel) et{" "}
                    <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 font-mono text-[11px]">
                      BAGVOYAGE_GOOGLE_CLIENT_ID
                    </code>{" "}
                    (backend <code className="font-mono text-[11px]">.env</code>
                    ).
                  </p>
                  {!apiReachable && (
                    <p className="text-[11px] opacity-85">
                      Le serveur API backend (<code className="font-mono">VITE_API_URL</code>) est actuellement hors ligne ou non configuré.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => navigateTo("login")}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <LogIn size={15} />
                  <span>Se connecter par e-mail</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo("register")}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <UserPlus size={15} />
                  <span>Créer un compte</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 p-3 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
