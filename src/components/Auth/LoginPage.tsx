import { useState, type FormEvent, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  LockKeyhole,
  Mail,
  Plane,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { BrandMark } from "../BrandMark";
import { Dialog } from "../marketplace/Dialog";
import { apiForgotPassword, apiResetPassword } from "../../utils/apiSync";

export function AuthPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="bv-expansion bv-auth-shell">
      <aside className="bv-auth-brand">
        <a href="#explore" aria-label="BagVoyage, retour à l’accueil">
          <BrandMark />
        </a>
        <div className="bv-auth-brand-copy">
          <span className="bv-eyebrow">LA DISTANCE NOUS RAPPROCHE</span>
          <h1>
            Deux rives.
            <br />
            Des milliers
            <br />
            de liens.
          </h1>
          <p>
            Un voyage, une rencontre, un colis qui arrive. Votre prochain lien
            commence ici.
          </p>
        </div>
        <div className="bv-auth-orbit" aria-hidden="true">
          <div />
          <div />
          <span className="bv-orbit-city paris">PARIS</span>
          <span className="bv-orbit-city alger">ALGER</span>
          <Plane size={32} />
        </div>
        <div className="bv-brand-metrics">
          <div>
            <strong>18 400+</strong>
            <span>traversées sécurisées</span>
          </div>
          <div>
            <ShieldCheck size={20} />
            <span>
              Séquestre Stripe Connect
              <small>Intégration bancaire certifiée</small>
            </span>
          </div>
          <div>
            <LockKeyhole size={20} />
            <span>
              Chiffrement AES-256
              <small>Protection des échanges et des données</small>
            </span>
          </div>
        </div>
        <footer>
          <Globe2 size={15} /> France / Algérie{" "}
          <span>Chaque trajet compte.</span>
        </footer>
      </aside>
      <section className="bv-auth-form-panel">{children}</section>
    </div>
  );
}

export function LoginPage() {
  const { signIn, user, logout, openGoogleModal, backendOnline } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [appleNotice, setAppleNotice] = useState(false);

  // Real password reset modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<"request" | "confirm" | "done">(
    "request",
  );
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordVisible, setResetPasswordVisible] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetStatus, setResetStatus] = useState("");

  const finish = () => {
    window.location.hash = "tracking";
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setAppleNotice(false);
    setBusy(true);
    try {
      await signIn(email, password, remember);
      finish();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "La connexion a échoué. Réessayez.",
      );
    } finally {
      setBusy(false);
    }
  };

  const openPasswordReset = () => {
    setResetEmail(email.trim());
    setResetCode("");
    setResetPasswordValue("");
    setResetError("");
    setResetStatus("");
    setResetStep("request");
    setResetOpen(true);
  };

  const handleRequestResetCode = async (e: FormEvent) => {
    e.preventDefault();
    if (resetBusy) return;
    setResetError("");
    setResetStatus("");
    if (!backendOnline) {
      setResetError(
        "La réinitialisation par e-mail nécessite une connexion au serveur API BagVoyage.",
      );
      return;
    }
    setResetBusy(true);
    try {
      await apiForgotPassword(resetEmail.trim());
      setResetStatus(
        "Si un compte correspond à cette adresse, un code à 6 chiffres vient d’être envoyé par e-mail.",
      );
      setResetStep("confirm");
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : "Impossible d’envoyer le code de réinitialisation.",
      );
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    if (resetBusy) return;
    setResetError("");
    if (resetPasswordValue.length < 8) {
      setResetError(
        "Le nouveau mot de passe doit contenir au moins 8 caractères.",
      );
      return;
    }
    setResetBusy(true);
    try {
      await apiResetPassword({
        email: resetEmail.trim(),
        code: resetCode.trim(),
        newPassword: resetPasswordValue,
      });
      setEmail(resetEmail.trim());
      setPassword("");
      setResetStep("done");
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : "Code invalide ou expiré. Réessayez.",
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <AuthPageShell>
      <div className="bv-auth-topline">
        <span>Pas encore de compte ?</span>
        <a href="#register">
          Rejoindre BagVoyage <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="bv-auth-content">
        <span className="bv-eyebrow">HEUREUX DE VOUS RETROUVER</span>
        <h2>
          Reprenons
          <br />
          le voyage.
        </h2>
        <p className="bv-muted">
          Vos trajets, vos colis, vos possibilités. Au même endroit.
        </p>
        {user ? (
          <div className="bv-session-card">
            <ShieldCheck size={26} />
            <h3>Connecté en tant que {user.name}</h3>
            <a className="bv-primary" href="#tracking">
              Voir mes expéditions
              <ArrowRight size={18} />
            </a>
            <button className="bv-secondary" onClick={logout}>
              Se déconnecter
            </button>
          </div>
        ) : (
          <>
            {/* OAuth Quick Connect */}
            <div className="bv-oauth-group">
              <button
                type="button"
                className="bv-oauth-btn apple"
                onClick={() => setAppleNotice((prev) => !prev)}
              >
                <svg
                  width="18"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M17.05 12.54c.03 3.19 2.8 4.25 2.83 4.27-.02.08-.44 1.52-1.46 3.01-.88 1.28-1.79 2.56-3.22 2.59-1.41.03-1.86-.83-3.47-.83-1.6 0-2.1.81-3.44.86-1.38.05-2.43-1.38-3.31-2.65-1.8-2.6-3.17-7.36-1.32-10.58a5.14 5.14 0 0 1 4.36-2.64c1.36-.02 2.65.92 3.47.92.83 0 2.38-1.14 4.02-.97.69.03 2.61.28 3.84 2.08-.1.06-2.29 1.34-2.27 3.94M14.4 4.8c.73-.88 1.22-2.1 1.09-3.31-1.05.04-2.33.7-3.09 1.58-.68.78-1.28 2.02-1.12 3.21 1.17.09 2.38-.6 3.12-1.48" />
                </svg>
                <span>Continuer avec Apple</span>
              </button>
              <button
                type="button"
                className="bv-oauth-btn google"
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

            {appleNotice && (
              <div
                role="status"
                className="mt-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Apple Sign-In n’est pas encore configuré sur cette instance.
                  Connectez-vous avec votre adresse e-mail et votre mot de passe
                  ou utilisez Google Sign-In.
                </span>
              </div>
            )}

            <div className="bv-auth-divider">
              <span>ou avec votre adresse e-mail</span>
            </div>
            <form className="bv-form" onSubmit={submit}>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                  Adresse e-mail
                </span>
                <div className="relative">
                  <Mail
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                  />
                  <input
                    type="email"
                    autoComplete="username"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vous@exemple.fr"
                    className="!h-11 !pl-10 !pr-3.5 !rounded-xl !border !border-neutral-200 dark:!border-neutral-800 !bg-white dark:!bg-neutral-900 !text-sm !text-neutral-900 dark:!text-neutral-100 placeholder:!text-neutral-400 dark:placeholder:!text-neutral-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/20 focus:!border-indigo-500 transition-colors"
                  />
                </div>
                <small className="text-[11px] text-neutral-500 dark:text-neutral-400 font-normal">
                  Saisissez l’adresse e-mail associée à votre compte.
                </small>
              </label>
              <label className="block space-y-1.5">
                <div className="bv-label-row">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Mot de passe
                  </span>
                  <a
                    href="#reset-password"
                    className="bv-forgot-link text-indigo-600 dark:text-indigo-400 hover:underline"
                    onClick={(e) => {
                      e.preventDefault();
                      openPasswordReset();
                    }}
                  >
                    Mot de passe oublié ?
                  </a>
                </div>
                <span className="bv-password-field relative">
                  <LockKeyhole
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 z-10"
                  />
                  <input
                    type={visible ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    className="!h-11 !pl-10 !pr-11 !rounded-xl !border !border-neutral-200 dark:!border-neutral-800 !bg-white dark:!bg-neutral-900 !text-sm !text-neutral-900 dark:!text-neutral-100 placeholder:!text-neutral-400 dark:placeholder:!text-neutral-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/20 focus:!border-indigo-500 transition-colors"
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
                    className="text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>
              <label className="bv-checkbox">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                Rester connecté sur cet appareil
              </label>
              {error && (
                <div
                  className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-medium text-rose-700 dark:text-rose-200 flex items-start gap-2"
                  role="alert"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              )}
              <button className="bv-primary !h-11 !rounded-xl" disabled={busy} type="submit">
                {busy ? "Connexion en cours…" : "Se connecter"}
                <ArrowRight size={18} />
              </button>
            </form>
            <p className="bv-fine-print">
              <LockKeyhole size={13} /> Authentification sécurisée BagVoyage.
              Jeton de session vérifié par le serveur.
            </p>
          </>
        )}
      </div>
      <footer className="bv-auth-footer">
        Un lien de confiance, d’une rive à l’autre.
        <a href="#explore">
          Explorer la plateforme
          <ArrowUpRight size={14} />
        </a>
      </footer>

      {resetOpen && (
        <Dialog
          title="Réinitialiser votre mot de passe"
          onClose={() => setResetOpen(false)}
        >
          <div className="space-y-4 text-neutral-900 dark:text-neutral-100">
            {resetStep === "request" && (
              <form onSubmit={handleRequestResetCode} className="space-y-4">
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Saisissez l’adresse e-mail associée à votre compte. Un code
                  de vérification à 6 chiffres valable 10 minutes vous sera
                  transmis.
                </p>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Adresse e-mail
                  </span>
                  <div className="relative">
                    <Mail
                      size={16}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                    />
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="vous@exemple.fr"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </label>

                {resetError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-medium text-rose-700 dark:text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{resetError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetOpen(false)}
                    className="h-11 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <KeyRound size={14} />
                    {resetBusy ? "Envoi…" : "Envoyer le code"}
                  </button>
                </div>
              </form>
            )}

            {resetStep === "confirm" && (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                {resetStatus && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2"
                  >
                    <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                    <span>{resetStatus}</span>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Code reçu par e-mail (6 chiffres)
                  </span>
                  <div className="relative">
                    <KeyRound
                      size={16}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm font-mono tracking-widest text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Nouveau mot de passe (min. 8 caractères)
                  </span>
                  <div className="relative flex items-center">
                    <LockKeyhole
                      size={16}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                    />
                    <input
                      type={resetPasswordVisible ? "text" : "password"}
                      required
                      minLength={8}
                      value={resetPasswordValue}
                      onChange={(e) => setResetPasswordValue(e.target.value)}
                      placeholder="Minimum 8 caractères"
                      className="w-full h-11 pl-10 pr-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setResetPasswordVisible(!resetPasswordVisible)
                      }
                      aria-label="Afficher le mot de passe"
                      className="absolute right-3 text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300 cursor-pointer"
                    >
                      {resetPasswordVisible ? (
                        <EyeOff size={17} />
                      ) : (
                        <Eye size={17} />
                      )}
                    </button>
                  </div>
                </label>

                {resetError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-medium text-rose-700 dark:text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{resetError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetStep("request");
                      setResetError("");
                    }}
                    className="h-11 px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    Renvoyer un code
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 size={14} />
                    {resetBusy
                      ? "Validation…"
                      : "Mettre à jour le mot de passe"}
                  </button>
                </div>
              </form>
            )}

            {resetStep === "done" && (
              <div className="space-y-4 py-2">
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
                  <CheckCircle2
                    size={20}
                    className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                  />
                  <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <p className="font-bold">
                      Mot de passe mis à jour avec succès.
                    </p>
                    <p>
                      Vous pouvez maintenant vous connecter avec votre nouveau
                      mot de passe.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Revenir à la connexion
                </button>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </AuthPageShell>
  );
}
