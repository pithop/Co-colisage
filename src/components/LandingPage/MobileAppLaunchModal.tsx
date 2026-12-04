import { useId, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Smartphone,
  X,
} from "lucide-react";
import { useModalFocus } from "../../hooks/useModalFocus";

export function MobileWaitlistForm({
  language = "fr",
}: {
  language?: "fr" | "en";
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [savedEmail, setSavedEmail] = useState("");
  const [error, setError] = useState("");
  const text = (fr: string, en: string) => (language === "fr" ? fr : en);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const normalized = email.trim().toLowerCase();
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("bv_mobile_waitlist") || "[]",
      );
      if (
        !Array.isArray(stored) ||
        !stored.every((entry: unknown) => typeof entry === "string")
      ) {
        throw new Error("Invalid waitlist data");
      }
      localStorage.setItem(
        "bv_mobile_waitlist",
        JSON.stringify([...new Set([...stored, normalized])]),
      );
      setSavedEmail(normalized);
    } catch {
      setError(
        text(
          "L’inscription n’a pas pu être enregistrée. Autorisez le stockage dans votre navigateur puis réessayez.",
          "Your registration could not be saved. Allow browser storage and try again.",
        ),
      );
    }
  }
  return (
    <form className="mobile-waitlist space-y-2.5" onSubmit={submit}>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2"
      >
        {text("Votre e-mail pour le lancement", "Your email for launch")}
      </label>
      <div className="mobile-waitlist-fields flex flex-wrap gap-2">
        <input
          id={id}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          maxLength={254}
          placeholder="vous@exemple.fr"
          value={email}
          aria-describedby={`${id}-privacy`}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setSavedEmail("");
            setError("");
          }}
          className="flex-1 min-w-0 min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base sm:text-sm outline-none focus:border-[#2563EB] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>
            {text(
              "M’inscrire sur la liste prioritaire",
              "Join the priority list",
            )}
          </span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </button>
      </div>
      <p
        id={`${id}-privacy`}
        className="mobile-waitlist-note text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0"
      >
        {text(
          "Accédez dès aujourd’hui à l’application Web complète (PWA) ou inscrivez votre e-mail pour les sorties iOS & Android.",
          "Access the full Web app (PWA) today or enter your email for the iOS & Android store releases.",
        )}
      </p>
      <div
        role="status"
        className="mobile-waitlist-success dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300"
      >
        {savedEmail && (
          <>
            <CheckCircle2 size={19} aria-hidden="true" />
            <span>
              {text("Inscription confirmée pour", "Registration confirmed for")}{" "}
              <strong>{savedEmail}</strong>.{" "}
              {text(
                "Vous recevrez votre accès prioritaire dès l’ouverture des stores.",
                "You will receive priority access as soon as the stores launch.",
              )}
            </span>
          </>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="mobile-waitlist-error dark:bg-rose-950/60 dark:text-rose-300"
        >
          {error}
        </p>
      )}
    </form>
  );
}

export function MobileAppLaunchModal({
  onClose,
  language = "fr",
}: {
  onClose: () => void;
  language?: "fr" | "en";
}) {
  const ref = useModalFocus(true, onClose);
  const titleId = useId();
  const descriptionId = useId();
  const text = (fr: string, en: string) => (language === "fr" ? fr : en);
  return (
    <div
      className="mobile-launch-backdrop dark:bg-slate-950/80"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="mobile-launch-modal bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        lang={language}
      >
        <div
          className="mobile-launch-handle dark:bg-slate-700"
          aria-hidden="true"
        />
        <button
          type="button"
          className="mobile-launch-close bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          onClick={onClose}
          aria-label={text("Fermer le lancement mobile", "Close mobile launch")}
        >
          <X size={22} />
        </button>
        <div className="mobile-launch-symbol bg-blue-50 dark:bg-blue-950/60 border-blue-200/70 dark:border-blue-800/60 text-[#2563EB] dark:text-blue-400">
          <Smartphone size={30} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <span className="mobile-launch-kicker text-[#2563EB] dark:text-blue-400">
          {text(
            "VOTRE PROCHAIN COMPAGNON DE VOYAGE",
            "YOUR NEXT TRAVEL COMPANION",
          )}
        </span>
        <h2 id={titleId} className="text-slate-900 dark:text-white">
          {text(
            "BagVoyage sur iPhone & Android",
            "BagVoyage on iPhone & Android",
          )}
          <span className="text-slate-500 dark:text-slate-400">
            {text(
              "Bientôt disponible sur l’App Store et Google Play",
              "Coming soon to the App Store and Google Play",
            )}
          </span>
        </h2>
        <p id={descriptionId} className="text-slate-600 dark:text-slate-300">
          {text(
            "L’application native iOS et Android est en cours de finalisation et de validation auprès d’Apple et Google. En attendant la publication officielle sur les stores, profitez dès maintenant de la version Web Progressive (PWA) : ultra-rapide, responsive et sécurisée.",
            "The native iOS and Android app is being finalized and validated with Apple and Google. While we prepare the official store release, enjoy our Progressive Web App (PWA): fast, responsive, and available right now.",
          )}
        </p>
        <a
          className="mobile-web-cta bg-[#2563EB] hover:bg-[#1D4ED8] text-white no-underline"
          href="/#explore"
        >
          {text("Ouvrir l’application Web maintenant", "Open the Web app now")}
          <ArrowUpRight size={20} aria-hidden="true" />
        </a>
        <section
          className="mobile-pwa-guide bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80"
          aria-labelledby={`${titleId}-pwa`}
        >
          <Download
            size={22}
            className="text-[#2563EB] dark:text-blue-400 shrink-0"
            aria-hidden="true"
          />
          <div>
            <h3
              id={`${titleId}-pwa`}
              className="text-slate-900 dark:text-white"
            >
              {text(
                "Installer la PWA sur votre téléphone en 10 secondes",
                "Install the PWA on your phone in 10 seconds",
              )}
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">
                iPhone · Safari
              </strong>
              <span>
                {text(
                  "Partager > Sur l’écran d’accueil",
                  "Share > Add to Home Screen",
                )}
              </span>
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">
                Android · Chrome
              </strong>
              <span>
                {text("Menu > Installer l’application", "Menu > Install app")}
              </span>
            </p>
          </div>
        </section>
        <div className="mobile-launch-waitlist">
          <h3 className="text-slate-900 dark:text-white">
            {text(
              "Les premiers informés. Les premiers à bord.",
              "First to know. First on board.",
            )}
          </h3>
          <MobileWaitlistForm language={language} />
        </div>
      </div>
    </div>
  );
}
