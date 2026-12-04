import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  Activity,
  Plane,
  MessageSquare,
  FileCheck,
  Scale,
  ArrowUpRight,
  Search,
  Database,
  Download,
  Trash2,
  Eye,
  RefreshCw,
  KeyRound,
  Lock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogOut,
  Users,
  Server,
  Globe2,
  Mail,
  Smartphone,
  CreditCard,
} from "lucide-react";
import { useDatabaseQuery } from "../../hooks/useDatabaseQuery";
import { useAuth } from "../../context/AuthContext";
import {
  localAdminEnabled,
  sendOfficialMessage,
  reviewProApplication,
  reviewKyc,
  resolveEscrow,
} from "../../services/adminOperations";
import {
  exportDatabaseAsJson,
  exportDatabaseAsSql,
  deleteRecord,
  getRecord,
  saveRecord,
  type StoreName,
} from "../../services/productionDb";
import { money, walletBalances } from "../../data/wallet";
import type { Attachment } from "../../services/uploads";
import { Dialog } from "../marketplace/Dialog";
import { proDocumentLabels } from "../Modals/ProOnboardingModal";
import {
  apiGetAdminOverview,
  apiReviewKyc,
  apiSendChatMessage,
  BackendApiError,
  checkBackendAvailable,
  getBackendConfigStatus,
  mergeById,
  type AdminOverviewResponse,
  type AdminPendingKycItem,
  type BackendConfigStatus,
} from "../../utils/apiSync";

const ADMIN_KEY_STORAGE = "bv_admin_key";

function readStoredAdminKey(): string {
  try {
    return sessionStorage.getItem(ADMIN_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function writeStoredAdminKey(key: string): void {
  try {
    if (key.trim()) {
      sessionStorage.setItem(ADMIN_KEY_STORAGE, key.trim());
    } else {
      sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export function moderationSignals(text: string) {
  const signals: string[] = [];
  if (/(?:\+?\d[\s().-]*){9,15}/.test(text)) signals.push("Téléphone");
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text))
    signals.push("E-mail");
  if (
    /whats\s?app|paypal|hors appli|payer en direct|virement perso|\biban\b|\bliquide\b|telegram/i.test(
      text,
    )
  )
    signals.push("Paiement ou contact externe");
  return signals;
}

const sections = [
  ["overview", "Vue d’ensemble", Activity],
  ["trips", "Vols et trajets", Plane],
  ["chats", "Conversations", MessageSquare],
  ["kyc", "Dossiers KYC & Pro", FileCheck],
  ["escrow", "Litiges & Séquestre", Scale],
  ["database", "Studio Base de Données", Database],
] as const;

export function AdminDashboard() {
  if (!localAdminEnabled)
    return (
      <section className="admin-locked">
        <ShieldCheck size={40} />
        <h1>Administration sécurisée</h1>
        <p>
          Le service administrateur authentifié n’est pas configuré sur cette
          installation.
        </p>
        <a className="primary-button" href="/#explore">
          Retour à l’application
        </a>
      </section>
    );
  return <ProductionAdminDashboard />;
}

function ProductionAdminDashboard() {
  const { user: currentUser, refreshSession } = useAuth();
  const trips = useDatabaseQuery("trips");
  const conversations = useDatabaseQuery("conversations");
  const users = useDatabaseQuery("users");
  const profiles = useDatabaseQuery("profiles");
  const requests = useDatabaseQuery("purchase_requests");
  const orders = useDatabaseQuery("orders");
  const applications = useDatabaseQuery("pro_applications");
  const kyc = useDatabaseQuery("kyc_records");
  const ledger = useDatabaseQuery("wallet_transactions");
  const adminMsgs = useDatabaseQuery("admin_messages");

  // Remote backend console state
  const [backendLive, setBackendLive] = useState(false);
  const [adminKeyInput, setAdminKeyInput] = useState(() => readStoredAdminKey());
  const [adminKeyActive, setAdminKeyActive] = useState(() =>
    readStoredAdminKey(),
  );
  const [remoteOverview, setRemoteOverview] =
    useState<AdminOverviewResponse | null>(null);
  const [remoteConfig, setRemoteConfig] = useState<BackendConfigStatus | null>(
    null,
  );
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteAuthRequired, setRemoteAuthRequired] = useState(false);
  const [remoteError, setRemoteError] = useState("");

  const [tab, setTab] = useState<(typeof sections)[number][0]>("overview");
  const [status, setStatus] = useState("all");
  const [airline, setAirline] = useState("all");
  const [search, setSearch] = useState("");
  const [chatId, setChatId] = useState("");
  const [targetType, setTargetType] = useState("conversation");
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [document, setDocument] = useState<Attachment | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<{
    id: string;
    outcome: "release" | "refund";
    subject: string;
    amount: number;
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState("");

  // Database Studio State
  const [selectedTable, setSelectedTable] = useState<StoreName>("users");
  const [selectedRecord, setSelectedRecord] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [dbSearch, setDbSearch] = useState("");

  const loadRemoteOverview = useCallback(
    async (explicitKey?: string) => {
      const keyToUse = explicitKey !== undefined ? explicitKey : adminKeyActive;
      setRemoteLoading(true);
      setRemoteError("");
      try {
        const up = await checkBackendAvailable();
        setBackendLive(up);
        if (!up) {
          setRemoteOverview(null);
          setRemoteConfig(null);
          setRemoteAuthRequired(false);
          return;
        }
        const cfg = await getBackendConfigStatus();
        if (cfg) {
          setRemoteConfig(cfg);
        }
        const overview = await apiGetAdminOverview(keyToUse || undefined);
        setRemoteOverview(overview);
        setRemoteConfig(overview.configStatus || cfg);
        setRemoteAuthRequired(false);
      } catch (err) {
        if (
          err instanceof BackendApiError &&
          (err.status === 401 || err.status === 403)
        ) {
          setRemoteOverview(null);
          setRemoteAuthRequired(true);
          if (explicitKey) {
            setRemoteError(
              "Clé administrateur ou session insuffisante (accès refusé).",
            );
          }
        } else {
          setRemoteError(
            err instanceof Error
              ? err.message
              : "Impossible de charger la vue administrateur distante.",
          );
        }
      } finally {
        setRemoteLoading(false);
      }
    },
    [adminKeyActive],
  );

  useEffect(() => {
    void loadRemoteOverview();
  }, [loadRemoteOverview, currentUser?.id]);

  const handleUnlockAdminKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = adminKeyInput.trim();
    writeStoredAdminKey(cleaned);
    setAdminKeyActive(cleaned);
    await loadRemoteOverview(cleaned);
  };

  const handleClearAdminKey = () => {
    writeStoredAdminKey("");
    setAdminKeyInput("");
    setAdminKeyActive("");
    setRemoteOverview(null);
    void loadRemoteOverview("");
  };

  const mergedTrips = remoteOverview
    ? mergeById(remoteOverview.trips || [], trips.rows)
    : trips.rows;
  const mergedConversations = remoteOverview
    ? mergeById(remoteOverview.conversations || [], conversations.rows)
    : conversations.rows;
  const mergedUsers = remoteOverview
    ? mergeById(remoteOverview.users || [], users.rows)
    : users.rows;

  const chat =
    mergedConversations.find((row) => row.id === chatId) ||
    mergedConversations[0];
  const balance = walletBalances(ledger.rows);
  const deposits = ledger.rows.filter((row) => row.id.startsWith("deposit-"));
  const gmv = deposits.reduce((total, row) => total + row.cents, 0);
  const released = mergedConversations.filter(
    (row) =>
      row.resolution?.outcome === "release" ||
      (!row.resolution && row.stage === "delivered"),
  );
  const commissions = released.reduce(
    (total, row) => total + Math.round((row.serviceAmount || 0) * 100 * 0.15),
    0,
  );
  const kg = mergedTrips.reduce(
    (total, row) => total + (row.transportedKg || 0),
    0,
  );
  const remotePendingKycCount = remoteOverview?.pendingKyc?.length || 0;
  const localPendingCount =
    applications.rows.filter((row) => row.status === "pending").length +
    kyc.rows.filter((row) => row.status === "pending").length;
  const pending = remotePendingKycCount + localPendingCount;

  const signals = mergedConversations.reduce(
    (total, row) =>
      total +
      row.messages.filter(
        (message) =>
          !message.official && moderationSignals(message.text).length,
      ).length,
    0,
  );

  const run = async (action: () => Promise<void>, success: string) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Action impossible. Réessayez.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRemoteKycDecision = async (
    item: AdminPendingKycItem,
    decisionChoice: "verified" | "rejected",
  ) => {
    const reason = (reasons[item.id] || "").trim();
    if (decisionChoice === "rejected" && !reason) {
      setError("Saisissez un motif de rejet avant de refuser ce dossier.");
      return;
    }
    await run(async () => {
      await apiReviewKyc(
        {
          userId: item.userId,
          submissionId: item.id,
          decision: decisionChoice,
          reason:
            reason ||
            (decisionChoice === "verified"
              ? "Justificatif conforme et validé"
              : "Document non conforme"),
        },
        adminKeyActive || undefined,
      );

      // Sync local IndexedDB copy if user exists locally
      const localUser = await getRecord("users", item.userId).catch(
        () => undefined,
      );
      if (localUser) {
        await saveRecord("users", {
          ...localUser,
          kycStatus: decisionChoice === "verified" ? "verified" : "unverified",
        }).catch(() => undefined);
      }

      if (currentUser?.id === item.userId) {
        await refreshSession();
      }
      await loadRemoteOverview();
    }, decisionChoice === "verified" ? `Dossier KYC de ${item.userName || item.userEmail} approuvé.` : `Dossier KYC de ${item.userName || item.userEmail} refusé.`);
  };

  const renderDocuments = (docs: Attachment[]) => (
    <div className="admin-documents">
      {docs.map((file) => (
        <button
          type="button"
          key={file.id}
          className="outline-button"
          onClick={() => setDocument(file)}
        >
          <FileCheck size={16} />
          {file.name}
        </button>
      ))}
    </div>
  );

  const dataError = [
    trips,
    conversations,
    users,
    applications,
    kyc,
    ledger,
  ].find((query) => query.error);

  return (
    <section className="admin-dashboard">
      <header className="admin-heading">
        <div>
          <span className="eyebrow">BAGVOYAGE / CONTROL ROOM</span>
          <h1>Console d’administration &amp; conformité.</h1>
          <p>
            Validation KYC, supervision des trajets, modération et séquestre.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="admin-session">
            <ShieldCheck size={17} />
            {backendLive && remoteOverview
              ? "Backend SQLite · Mini-Serveur Connecté"
              : backendLive
                ? "API SQLite détectée · Clé Admin requise"
                : "Mode local IndexedDB (hors-ligne)"}
          </span>
          {backendLive && (
            <button
              type="button"
              onClick={() => void loadRemoteOverview()}
              disabled={remoteLoading}
              className="outline-button inline-flex items-center gap-1.5 text-xs"
            >
              <RefreshCw
                size={14}
                className={remoteLoading ? "animate-spin" : ""}
              />
              Actualiser
            </button>
          )}
          {adminKeyActive && (
            <button
              type="button"
              onClick={handleClearAdminKey}
              className="outline-button inline-flex items-center gap-1.5 text-xs"
              title="Verrouiller la session clé admin"
            >
              <LogOut size={14} />
              Verrouiller
            </button>
          )}
        </div>
      </header>

      {/* Backend Admin Authentication / Key Gate */}
      {backendLive && remoteAuthRequired && (
        <div className="mb-5 p-5 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 space-y-3">
          <div className="flex items-start gap-3">
            <Lock
              size={20}
              className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
            />
            <div className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Authentification requise pour la base de données serveur
              </h2>
              <p>
                Connectez-vous avec un compte administrateur (
                <a href="#login" className="underline font-semibold text-blue-600">
                  page de connexion
                </a>
                ) ou saisissez votre clé serveur{" "}
                <code className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                  X-Admin-Key
                </code>{" "}
                pour inspecter et valider les dossiers KYC en attente.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleUnlockAdminKey}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <KeyRound
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="password"
                required
                placeholder="Clé d'accès administrateur (BAGVOYAGE_ADMIN_KEY)"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={remoteLoading}
              className="primary-button shrink-0"
            >
              {remoteLoading ? "Vérification…" : "Déverrouiller la console"}
            </button>
          </form>

          {remoteError && (
            <p
              role="alert"
              className="text-xs text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5"
            >
              <AlertCircle size={14} />
              {remoteError}
            </p>
          )}
        </div>
      )}

      {/* Backend Provider Status Strip when connected */}
      {remoteConfig && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Services serveur :
          </span>
          {[
            { key: "googleOAuth" as const, label: "Google OAuth" },
            { key: "email" as const, label: "E-mail / SMTP" },
            { key: "sms" as const, label: "SMS OTP" },
            { key: "stripe" as const, label: "Stripe" },
          ].map((svc) => {
            const ok = remoteConfig[svc.key];
            return (
              <span
                key={svc.key}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold border ${
                  ok
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                }`}
              >
                {ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                {svc.label} : {ok ? "Actif" : "Non configuré"}
              </span>
            );
          })}
        </div>
      )}

      <nav className="admin-tabs" aria-label="Sections administrateur">
        {sections.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setNotice("");
              setError("");
            }}
          >
            <Icon size={18} />
            {label}
            {id === "kyc" && pending > 0 && <span>{pending}</span>}
          </button>
        ))}
      </nav>

      {dataError && (
        <p role="alert">
          {dataError.error}
          <button onClick={dataError.retry}>Réessayer</button>
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}

      {tab === "overview" && (
        <>
          <div className="admin-section-title">
            <h2>L’activité, en direct du registre</h2>
            <span>
              {remoteOverview
                ? "SQLite serveur + IndexedDB"
                : "EUR / registre local"}
            </span>
          </div>
          <div className="admin-kpis">
            {[
              [
                "Comptes enregistrés",
                String(
                  remoteOverview
                    ? remoteOverview.counts.users
                    : users.rows.length,
                ),
                remoteOverview
                  ? `${remoteOverview.counts.sessions} session(s) active(s)`
                  : "Utilisateurs locaux",
              ],
              [
                "Dossiers KYC soumis",
                String(
                  remoteOverview
                    ? remoteOverview.counts.kycSubmissions
                    : kyc.rows.length,
                ),
                `${pending} dossier(s) en attente de validation`,
              ],
              [
                "Trajets publiés",
                String(
                  remoteOverview
                    ? remoteOverview.counts.trips
                    : trips.rows.length,
                ),
                `${kg.toLocaleString("fr-FR")} kg transportés`,
              ],
              [
                "GMV en séquestre",
                money(balance.escrow),
                `GMV totale : ${money(gmv)}`,
              ],
              [
                "Commissions plateforme (15 %)",
                money(commissions),
                "Sur les prestations libérées",
              ],
              [
                "Conversations actives",
                String(mergedConversations.length),
                `${signals} signal(s) de modération`,
              ],
            ].map(([label, value, detail]) => (
              <article key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <small>{detail}</small>
              </article>
            ))}
          </div>
          <div className="admin-queue">
            <div>
              <h2>À votre attention</h2>
              <p>Les dossiers nécessitant une décision manuelle.</p>
            </div>
            <button onClick={() => setTab("kyc")}>
              <FileCheck size={22} />
              <strong>{pending}</strong>
              <span>dossiers KYC / Pro à valider</span>
              <ArrowUpRight size={18} />
            </button>
            <button onClick={() => setTab("chats")}>
              <MessageSquare size={22} />
              <strong>{signals}</strong>
              <span>messages à relire</span>
              <ArrowUpRight size={18} />
            </button>
            <button onClick={() => setTab("escrow")}>
              <Scale size={22} />
              <strong>
                {
                  mergedConversations.filter(
                    (row) => row.dispute && !row.resolution,
                  ).length
                }
              </strong>
              <span>litiges ouverts</span>
              <ArrowUpRight size={18} />
            </button>
          </div>

          {(() => {
            const hasViteApiUrl = Boolean(
              (import.meta.env.VITE_API_URL as string | undefined)?.trim(),
            );
            const hasGoogleClientId = Boolean(
              (
                import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
              )?.trim(),
            );
            const hasStripePublishable = Boolean(
              (
                import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as
                  | string
                  | undefined
              )?.trim(),
            );

            const integrations = [
              {
                id: "sqlite",
                title: "Base de données SQLite",
                envHint: "mini-server-1",
                configured: backendLive,
                detail: backendLive
                  ? hasViteApiUrl
                    ? "Connecté via VITE_API_URL"
                    : "Mini-serveur SQLite actif (/api)"
                  : hasViteApiUrl
                    ? "VITE_API_URL défini mais serveur injoignable"
                    : "VITE_API_URL absent · repli IndexedDB",
                Icon: Server,
              },
              {
                id: "google",
                title: "Google OAuth",
                envHint: "VITE_GOOGLE_CLIENT_ID + BAGVOYAGE_GOOGLE_CLIENT_ID",
                configured:
                  hasGoogleClientId && Boolean(remoteConfig?.googleOAuth),
                detail: `Client Vite : ${hasGoogleClientId ? "présent" : "manquant"} · Serveur : ${remoteConfig ? (remoteConfig.googleOAuth ? "actif" : "manquant") : "hors-ligne"}`,
                Icon: Globe2,
              },
              {
                id: "email",
                title: "E-mails transactionnels & OTP",
                envHint: "RESEND_API_KEY ou SMTP",
                configured: Boolean(remoteConfig?.email),
                detail: remoteConfig
                  ? remoteConfig.email
                    ? "Transport e-mail opérationnel"
                    : "Fournisseur e-mail serveur non configuré"
                  : "En attente de connexion mini-server-1",
                Icon: Mail,
              },
              {
                id: "sms",
                title: "SMS OTP téléphone",
                envHint: "TWILIO_* ou Webhook",
                configured: Boolean(remoteConfig?.sms),
                detail: remoteConfig
                  ? remoteConfig.sms
                    ? "Passerelle SMS OTP active"
                    : "Passerelle SMS serveur non configurée"
                  : "En attente de connexion mini-server-1",
                Icon: Smartphone,
              },
              {
                id: "stripe",
                title: "Paiements Stripe Connect",
                envHint: "STRIPE_SECRET_KEY + VITE_STRIPE_PUBLISHABLE_KEY",
                configured:
                  Boolean(remoteConfig?.stripe) && hasStripePublishable,
                detail: `Clé publique Vite : ${hasStripePublishable ? "présente" : "manquante"} · Clé secrète : ${remoteConfig ? (remoteConfig.stripe ? "active" : "manquante") : "hors-ligne"}`,
                Icon: CreditCard,
              },
            ];
            const configuredCount = integrations.filter(
              (item) => item.configured,
            ).length;

            return (
              <section
                aria-labelledby="admin-prod-integrations-title"
                className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3
                      id="admin-prod-integrations-title"
                      className="text-base font-bold text-slate-900 dark:text-white"
                    >
                      État des Intégrations Production
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Diagnostic en temps réel des variables Vite et des
                      services exposés par{" "}
                      <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">
                        GET /api/config/status
                      </code>
                      .
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border self-start sm:self-auto ${
                      configuredCount === integrations.length
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {configuredCount === integrations.length ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <AlertCircle size={13} />
                    )}
                    {configuredCount}/{integrations.length} actifs
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {integrations.map((item) => {
                    const ServiceIcon = item.Icon;
                    return (
                      <article
                        key={item.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
                              <ServiceIcon size={16} />
                            </span>
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                                {item.title}
                              </h4>
                              <code className="block text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                                {item.envHint}
                              </code>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                              item.configured
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {item.configured ? (
                              <CheckCircle2 size={11} />
                            ) : (
                              <AlertCircle size={11} />
                            )}
                            {item.configured ? "Configuré" : "À configurer"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {item.detail}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })()}
        </>
      )}

      {tab === "trips" && (
        <section>
          <div className="admin-section-title">
            <h2>Supervision des vols et trajets</h2>
            <span>{mergedTrips.length} trajets</span>
          </div>
          <div className="admin-filters">
            <div className="admin-status-pills-filter">
              <span className="admin-filter-label">Statut du trajet</span>
              <div
                className="admin-pills-group"
                role="group"
                aria-label="Filtre par statut"
              >
                {[
                  { value: "all", label: "Tous" },
                  { value: "scheduled", label: "Planifié" },
                  { value: "in_transit", label: "En cours" },
                  { value: "completed", label: "Terminé" },
                  { value: "cancelled", label: "Annulé" },
                  { value: "delayed", label: "Retard" },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`admin-pill-btn ${status === item.value ? "active" : ""}`}
                    onClick={() => setStatus(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="admin-status-pills-filter">
              <span className="admin-filter-label">Compagnie ou véhicule</span>
              <div
                className="admin-pills-group admin-pills-scroll"
                role="group"
                aria-label="Filtrer par compagnie"
              >
                <button
                  type="button"
                  aria-pressed={airline === "all"}
                  className={`admin-pill-btn ${airline === "all" ? "active" : ""}`}
                  onClick={() => setAirline("all")}
                >
                  Toutes
                </button>
                {[...new Set(mergedTrips.map((row) => row.transportLabel))].map(
                  (name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={airline === name}
                      className={`admin-pill-btn ${airline === name ? "active" : ""}`}
                      onClick={() => setAirline(name)}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
            </div>
          </div>
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Trajet</th>
                  <th>Transporteur</th>
                  <th>Compagnie / vol</th>
                  <th>Départ</th>
                  <th>Capacité</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                {mergedTrips
                  .filter(
                    (row) =>
                      (airline === "all" || row.transportLabel === airline) &&
                      (status === "all" ||
                        (status === "delayed"
                          ? (row.delayMinutes || 0) > 0
                          : (row.status || "scheduled") === status)),
                  )
                  .map((row) => (
                    <tr key={row.id}>
                      <td>
                        <a href={`/#trip/${row.id}`}>
                          {row.origin} → {row.destination}
                        </a>
                      </td>
                      <td>{row.travelerName}</td>
                      <td>
                        {row.transportLabel}
                        <small>
                          {row.flightNumber || "Sans référence de vol"}
                        </small>
                      </td>
                      <td>
                        {row.departureDate}
                        <small>{row.departureTime}</small>
                      </td>
                      <td>{row.availableKg} kg</td>
                      <td>
                        {row.delayMinutes ? (
                          <span className="risk-badge">
                            Retard : {row.delayMinutes} min
                          </span>
                        ) : (
                          {
                            scheduled: "Planifié",
                            in_transit: "En cours",
                            completed: "Terminé",
                            cancelled: "Annulé",
                          }[row.status || "scheduled"]
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "chats" && (
        <section>
          <div className="admin-section-title">
            <h2>Modération des conversations</h2>
            <span>{signals} signaux à examiner</span>
          </div>
          <div className="admin-chat-grid">
            <aside>
              <label className="admin-search">
                <Search size={17} />
                <input
                  aria-label="Rechercher une conversation"
                  placeholder="Nom, annonce, message…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="admin-chat-list">
                {mergedConversations
                  .filter((row) =>
                    `${row.name} ${row.subject} ${row.messages.map((message) => message.text).join(" ")}`
                      .toLocaleLowerCase()
                      .includes(search.toLocaleLowerCase()),
                  )
                  .map((row) => (
                    <button
                      key={row.id}
                      aria-pressed={chat?.id === row.id}
                      onClick={() => setChatId(row.id)}
                    >
                      <strong>{row.name}</strong>
                      <span>{row.subject}</span>
                      <small>{row.messages.length} messages</small>
                    </button>
                  ))}
              </div>
            </aside>
            <div className="admin-chat-detail">
              {chat ? (
                <>
                  <h3>
                    {chat.name} / {chat.subject}
                  </h3>
                  <div
                    role="log"
                    aria-label="Lecture administrateur"
                    className="admin-chat-log"
                  >
                    {chat.messages.map((message) => (
                      <article
                        key={message.id}
                        className={message.official ? "official-message" : ""}
                      >
                        <small>
                          {message.official
                            ? "Support Officiel BagVoyage"
                            : message.mine
                              ? "Expéditeur"
                              : chat.name}{" "}
                          · {message.time}
                        </small>
                        <p>{message.text}</p>
                        {!message.official &&
                          moderationSignals(message.text).map((signal) => (
                            <span className="risk-badge" key={signal}>
                              {signal}
                            </span>
                          ))}
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <p>Aucune conversation.</p>
              )}
              <form
                className="admin-message-form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const ok = await run(async () => {
                    if (
                      remoteOverview &&
                      targetType === "conversation" &&
                      chat?.id
                    ) {
                      await apiSendChatMessage(chat.id, {
                        id: crypto.randomUUID(),
                        text: draft.trim(),
                        mine: false,
                        official: true,
                        time: new Date().toLocaleTimeString("fr-FR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                      });
                      await loadRemoteOverview();
                    } else {
                      await sendOfficialMessage(
                        targetType === "user"
                          ? { userId }
                          : { conversationId: chat?.id },
                        draft,
                      );
                    }
                  }, "Message officiel envoyé.");
                  if (ok) setDraft("");
                }}
              >
                <h3>Message direct du support</h3>
                <div className="admin-target-type-selector">
                  <span className="admin-filter-label">
                    Type de destinataire
                  </span>
                  <div
                    className="admin-pills-group"
                    role="group"
                    aria-label="Type de destinataire"
                  >
                    <button
                      type="button"
                      className={`admin-pill-btn ${targetType === "conversation" ? "active" : ""}`}
                      onClick={() => setTargetType("conversation")}
                    >
                      Conversation affichée
                    </button>
                    <button
                      type="button"
                      className={`admin-pill-btn ${targetType === "user" ? "active" : ""}`}
                      onClick={() => setTargetType("user")}
                    >
                      Utilisateur
                    </button>
                  </div>
                </div>
                {targetType === "user" && (
                  <div className="admin-status-pills-filter">
                    <span className="admin-filter-label">
                      Destinataire utilisateur
                    </span>
                    <div
                      className="admin-pills-group admin-user-select-grid"
                      role="group"
                      aria-label="Choisir un utilisateur"
                    >
                      {mergedUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          aria-pressed={userId === u.id}
                          className={`admin-pill-btn ${userId === u.id ? "active" : ""}`}
                          onClick={() => setUserId(u.id)}
                        >
                          <span>{u.name}</span>
                          <span className="admin-pill-subtext">{u.email}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <label>
                  Message officiel
                  <textarea
                    value={draft}
                    required
                    maxLength={2000}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Votre message sera signé Support Officiel BagVoyage."
                  />
                </label>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={busy || (targetType === "conversation" && !chat)}
                >
                  Envoyer le message officiel
                </button>
              </form>
            </div>
          </div>
          <p className="admin-footnote">
            Les signaux sont des indices de relecture, pas des preuves de
            fraude.
          </p>
        </section>
      )}

      {tab === "kyc" && (
        <section>
          <div className="admin-section-title">
            <h2>Vérifier avant de certifier.</h2>
            <span>{pending} en attente</span>
          </div>

          {/* Server SQLite KYC Queue */}
          {remoteOverview && (
            <div className="mb-8 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="admin-subtitle">
                  Dossiers KYC Serveur (en attente de validation)
                </h3>
                <span className="text-xs font-semibold text-slate-500">
                  {remoteOverview.pendingKyc.length} soumission(s)
                </span>
              </div>

              {remoteOverview.pendingKyc.length === 0 ? (
                <p className="admin-empty">
                  Aucun dossier KYC en attente dans la base SQLite serveur.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {remoteOverview.pendingKyc.map((item) => (
                    <article
                      key={item.id}
                      className="admin-application space-y-3"
                    >
                      <header className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold">
                            {item.userName || item.userEmail}
                          </h3>
                          <small className="text-xs text-slate-500 block">
                            {item.userEmail}
                            {item.userCity ? ` · ${item.userCity}` : ""}
                          </small>
                        </div>
                        <span className="status-badge">
                          {item.docType.toUpperCase()} · En attente
                        </span>
                      </header>

                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold">
                            {item.title || item.fileName}
                          </span>
                          <span className="text-slate-500">
                            {item.submittedAt.slice(0, 10)}
                          </span>
                        </div>

                        {item.fileData &&
                          item.mimeType?.startsWith("image/") && (
                            <img
                              src={item.fileData}
                              alt={item.fileName || item.title}
                              className="w-full max-h-48 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          )}

                        {item.fileData && (
                          <button
                            type="button"
                            className="outline-button w-full justify-center text-xs"
                            onClick={() =>
                              setDocument({
                                id: item.id,
                                name:
                                  item.fileName ||
                                  `${item.docType}_${item.userId}`,
                                type: item.mimeType || "image/jpeg",
                                data: item.fileData,
                              })
                            }
                          >
                            <Eye size={14} />
                            Inspecter la pièce ({item.fileName || item.docType})
                          </button>
                        )}
                      </div>

                      <label>
                        Note / Motif de décision
                        <textarea
                          maxLength={1000}
                          value={reasons[item.id] || ""}
                          placeholder="Motif obligatoire en cas de refus, ou note de validation..."
                          onChange={(e) =>
                            setReasons((cur) => ({
                              ...cur,
                              [item.id]: e.target.value,
                            }))
                          }
                        />
                      </label>

                      <div className="admin-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busy}
                          onClick={() =>
                            void handleRemoteKycDecision(item, "verified")
                          }
                        >
                          <CheckCircle2 size={15} />
                          Approuver (KYC Vérifié)
                        </button>
                        <button
                          type="button"
                          className="outline-button"
                          disabled={busy}
                          onClick={() =>
                            void handleRemoteKycDecision(item, "rejected")
                          }
                        >
                          <XCircle size={15} />
                          Rejeter avec motif
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* Users summary */}
              {remoteOverview.users.length > 0 && (
                <div className="pt-2">
                  <h3 className="admin-subtitle flex items-center gap-2">
                    <Users size={16} />
                    Utilisateurs serveur ({remoteOverview.users.length})
                  </h3>
                  <div className="admin-table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Nom</th>
                          <th>E-mail</th>
                          <th>Rôle</th>
                          <th>Vérifications</th>
                          <th>Statut KYC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {remoteOverview.users.map((u) => (
                          <tr key={u.id}>
                            <td>{u.name}</td>
                            <td>{u.email}</td>
                            <td>{u.role}</td>
                            <td>
                              {u.emailVerified ? "E-mail OK" : "E-mail non vér."}
                              {" · "}
                              {u.phoneVerified ? "SMS OK" : "SMS non vér."}
                            </td>
                            <td>{u.kycStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          <h3 className="admin-subtitle">
            Dossiers transporteurs professionnels
          </h3>
          {!applications.rows.length && (
            <p className="admin-empty">
              Aucun dossier professionnel reçu. Le dépôt se fait depuis le
              profil.
            </p>
          )}
          <div className="admin-application-grid">
            {applications.rows.map((application) => (
              <article className="admin-application" key={application.id}>
                <header>
                  <BuildingMark />
                  <div>
                    <h3>{application.companyName}</h3>
                    <small>
                      {application.country} / {application.registration}
                    </small>
                  </div>
                  <span className="status-badge">
                    {
                      {
                        pending: "À examiner",
                        approved: "Approuvé",
                        rejected: "Rejeté",
                      }[application.status]
                    }
                  </span>
                </header>
                <p>
                  {users.rows.find((u) => u.id === application.userId)?.name ||
                    application.userId}
                </p>
                {Object.entries(proDocumentLabels).map(([key, label]) => (
                  <div className="admin-document-row" key={key}>
                    <span>{label}</span>
                    {application.documents[
                      key as keyof typeof application.documents
                    ] ? (
                      renderDocuments([
                        application.documents[
                          key as keyof typeof application.documents
                        ],
                      ])
                    ) : (
                      <strong>Manquant</strong>
                    )}
                  </div>
                ))}
                <ul>
                  {application.fleet.map((vehicle) => (
                    <li key={vehicle.id}>
                      {vehicle.type} / {vehicle.payloadKg} kg / {vehicle.volume}{" "}
                      m³
                    </li>
                  ))}
                </ul>
                {application.status === "pending" ? (
                  <>
                    <label>
                      Motif de décision pour {application.companyName}
                      <textarea
                        maxLength={1000}
                        value={reasons[application.id] || ""}
                        onChange={(event) =>
                          setReasons((current) => ({
                            ...current,
                            [application.id]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <div className="admin-actions">
                      <button
                        className="primary-button"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              reviewProApplication(
                                application.id,
                                "approved",
                                reasons[application.id] || "",
                              ),
                            "Dossier approuvé. Badge professionnel attribué.",
                          )
                        }
                      >
                        Approuver et certifier
                      </button>
                      <button
                        className="outline-button"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              reviewProApplication(
                                application.id,
                                "rejected",
                                reasons[application.id] || "",
                              ),
                            "Dossier rejeté avec motif.",
                          )
                        }
                      >
                        Rejeter avec motif
                      </button>
                    </div>
                  </>
                ) : (
                  <p>
                    {application.status === "approved"
                      ? "Transporteur Professionnel Vérifié"
                      : application.reason}
                  </p>
                )}
              </article>
            ))}
          </div>

          <h3 className="admin-subtitle">
            Dossiers KYC locaux (IndexedDB)
          </h3>
          {!kyc.rows.length && (
            <p className="admin-empty">Aucun dossier d’identité local.</p>
          )}
          {kyc.rows.map((record) => (
            <article className="admin-application" key={record.id}>
              <h3>
                {users.rows.find((u) => u.id === record.userId)?.name ||
                  record.userId}
              </h3>
              <p>
                Statut :{" "}
                {record.status === "verified"
                  ? "Vérifié"
                  : record.status === "pending"
                    ? "En attente"
                    : "Rejeté / Non vérifié"}
              </p>
              {record.documents &&
                record.documents.length > 0 &&
                renderDocuments(
                  record.documents.filter((d) => Boolean(d.data)),
                )}
              {record.status === "pending" && (
                <>
                  <label>
                    Motif KYC pour {record.userId}
                    <textarea
                      maxLength={1000}
                      value={reasons[record.id] || ""}
                      placeholder="Motif de validation KYC ou note administrative..."
                      onChange={(event) =>
                        setReasons((current) => ({
                          ...current,
                          [record.id]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <div className="admin-actions">
                    <button
                      className="primary-button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            reviewKyc(
                              record.id,
                              true,
                              reasons[record.id] || "Dossier vérifié et validé",
                            ),
                          "Identité approuvée.",
                        )
                      }
                    >
                      Approuver l’identité
                    </button>
                    <button
                      className="outline-button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            reviewKyc(
                              record.id,
                              false,
                              reasons[record.id] || "",
                            ),
                          "Identité rejetée avec motif.",
                        )
                      }
                    >
                      Rejeter l’identité
                    </button>
                  </div>
                </>
              )}
              {record.reason && <p>{record.reason}</p>}
            </article>
          ))}
        </section>
      )}

      {tab === "escrow" && (
        <section>
          <div className="admin-section-title">
            <h2>Litiges et décisions de séquestre</h2>
            <span>{money(balance.escrow)} en attente</span>
          </div>
          <p className="admin-footnote">
            Chaque décision clôt le séquestre enregistré. Les virements
            bancaires nécessitent la configuration Stripe Connect.
          </p>
          {mergedConversations
            .filter((row) => row.stage !== "discussion")
            .map((row) => (
              <article className="admin-application" key={row.id}>
                <header>
                  <div>
                    <h3>{row.subject}</h3>
                    <p>
                      {row.name} / {money(Math.round(row.amount * 100))}
                    </p>
                  </div>
                  <span className="status-badge">
                    {row.resolution
                      ? "Décision enregistrée"
                      : row.stage === "delivered"
                        ? "Livré"
                        : "Séquestré"}
                  </span>
                </header>
                {row.dispute && (
                  <p className="risk-badge">Litige : {row.dispute.reason}</p>
                )}
                {row.resolution ? (
                  <p>
                    {row.resolution.outcome === "release"
                      ? "Fonds débloqués au voyageur"
                      : "Expéditeur remboursé"}{" "}
                    / {row.resolution.reason}
                  </p>
                ) : (
                  row.stage !== "delivered" && (
                    <div className="admin-actions">
                      <button
                        className="primary-button"
                        onClick={() => {
                          setDecision({
                            id: row.id,
                            subject: row.subject,
                            amount: row.amount,
                            outcome: "release",
                          });
                          setDecisionReason("");
                        }}
                      >
                        Débloquer au voyageur
                      </button>
                      <button
                        className="outline-button"
                        onClick={() => {
                          setDecision({
                            id: row.id,
                            subject: row.subject,
                            amount: row.amount,
                            outcome: "refund",
                          });
                          setDecisionReason("");
                        }}
                      >
                        Rembourser l’expéditeur
                      </button>
                    </div>
                  )
                )}
              </article>
            ))}
        </section>
      )}

      {tab === "database" && (
        <section className="space-y-6 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Database
                  size={22}
                  className="text-blue-600 dark:text-blue-400"
                />
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Studio Base de Données
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                  {remoteOverview ? "SQLite + IndexedDB" : "IndexedDB v2"}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Explorez, inspectez et exportez les tables de votre application
                BagVoyage.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  const data = await exportDatabaseAsJson();
                  const blob = new Blob([JSON.stringify(data, null, 2)], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = window.document.createElement("a");
                  a.href = url;
                  a.download = `bagvoyage_database_${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors shadow-2xs"
              >
                <Download size={14} />
                Export JSON
              </button>

              <button
                type="button"
                onClick={async () => {
                  const sql = await exportDatabaseAsSql();
                  const blob = new Blob([sql], { type: "text/plain" });
                  const url = URL.createObjectURL(blob);
                  const a = window.document.createElement("a");
                  a.href = url;
                  a.download = `bagvoyage_schema_${new Date().toISOString().slice(0, 10)}.sql`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors shadow-2xs"
              >
                <Download size={14} />
                Export SQL (Postgres)
              </button>
            </div>
          </div>

          {/* Table Selector Chips */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Tables du schéma
            </span>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  name: "users" as const,
                  label: "users",
                  count: mergedUsers.length,
                },
                {
                  name: "profiles" as const,
                  label: "profiles",
                  count: profiles.rows.length,
                },
                {
                  name: "trips" as const,
                  label: "trips",
                  count: mergedTrips.length,
                },
                {
                  name: "purchase_requests" as const,
                  label: "purchase_requests",
                  count: remoteOverview
                    ? remoteOverview.requests.length
                    : requests.rows.length,
                },
                {
                  name: "orders" as const,
                  label: "orders",
                  count: orders.rows.length,
                },
                {
                  name: "conversations" as const,
                  label: "conversations",
                  count: mergedConversations.length,
                },
                {
                  name: "wallet_transactions" as const,
                  label: "wallet_transactions",
                  count: ledger.rows.length,
                },
                {
                  name: "admin_messages" as const,
                  label: "admin_messages",
                  count: adminMsgs.rows.length,
                },
                {
                  name: "kyc_records" as const,
                  label: "kyc_records",
                  count: kyc.rows.length,
                },
                {
                  name: "pro_applications" as const,
                  label: "pro_applications",
                  count: applications.rows.length,
                },
              ].map((tbl) => (
                <button
                  key={tbl.name}
                  type="button"
                  onClick={() => {
                    setSelectedTable(tbl.name);
                    setSelectedRecord(null);
                    setDbSearch("");
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                    selectedTable === tbl.name
                      ? "bg-blue-600 border-blue-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <span>{tbl.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      selectedTable === tbl.name
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {tbl.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Table Data Viewer */}
          {(() => {
            let currentRows: Record<string, unknown>[] = [];
            if (selectedTable === "users")
              currentRows = mergedUsers as unknown as Record<string, unknown>[];
            else if (selectedTable === "profiles")
              currentRows = profiles.rows as unknown as Record<
                string,
                unknown
              >[];
            else if (selectedTable === "trips")
              currentRows = mergedTrips as unknown as Record<string, unknown>[];
            else if (selectedTable === "purchase_requests")
              currentRows = (
                remoteOverview ? remoteOverview.requests : requests.rows
              ) as unknown as Record<string, unknown>[];
            else if (selectedTable === "orders")
              currentRows = orders.rows as unknown as Record<string, unknown>[];
            else if (selectedTable === "conversations")
              currentRows = mergedConversations as unknown as Record<
                string,
                unknown
              >[];
            else if (selectedTable === "wallet_transactions")
              currentRows = ledger.rows as unknown as Record<string, unknown>[];
            else if (selectedTable === "admin_messages")
              currentRows = adminMsgs.rows as unknown as Record<
                string,
                unknown
              >[];
            else if (selectedTable === "kyc_records")
              currentRows = kyc.rows as unknown as Record<string, unknown>[];
            else if (selectedTable === "pro_applications")
              currentRows = applications.rows as unknown as Record<
                string,
                unknown
              >[];

            const filteredRows = currentRows.filter((row) => {
              if (!dbSearch) return true;
              const text = JSON.stringify(row).toLowerCase();
              return text.includes(dbSearch.toLowerCase());
            });

            return (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden shadow-xs">
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/40">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      Table : {selectedTable}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      ({filteredRows.length}{" "}
                      {filteredRows.length === 1 ? "ligne" : "lignes"})
                    </span>
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      placeholder="Filtrer les enregistrements..."
                      value={dbSearch}
                      onChange={(e) => setDbSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Aucun enregistrement trouvé dans la table{" "}
                    <code className="font-mono">{selectedTable}</code>.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 uppercase tracking-wider font-semibold text-[10px] border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="p-3">ID Clé</th>
                          <th className="p-3">Attribut Principal</th>
                          <th className="p-3">Détail / Statut</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                        {filteredRows.map((row, idx) => {
                          const id = String(row.id || idx);
                          const mainAttr = String(
                            row.name ||
                              row.title ||
                              row.email ||
                              row.companyName ||
                              row.origin ||
                              "N/A",
                          );
                          const subAttr = String(
                            row.kycStatus ||
                              row.role ||
                              row.status ||
                              row.departureDate ||
                              row.type ||
                              row.updatedAt ||
                              "",
                          );

                          return (
                            <tr
                              key={id}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                            >
                              <td className="p-3 font-mono text-[11px] text-blue-600 dark:text-blue-400 max-w-[180px] truncate">
                                {id}
                              </td>
                              <td className="p-3 font-semibold text-slate-900 dark:text-white max-w-[240px] truncate">
                                {mainAttr}
                              </td>
                              <td className="p-3 text-slate-500 dark:text-slate-400">
                                {subAttr ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                                    {subAttr}
                                  </span>
                                ) : (
                                  "-"
                                )}
                              </td>
                              <td className="p-3 text-right space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedRecord(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition-colors"
                                >
                                  <Eye size={12} />
                                  Inspecter
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (
                                      confirm(
                                        `Supprimer l'enregistrement local ${id} de la table ${selectedTable} ?`,
                                      )
                                    ) {
                                      await deleteRecord(selectedTable, id);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold text-rose-600 dark:text-rose-400 transition-colors"
                                  title="Supprimer l'enregistrement local"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Record JSON Inspector Dialog */}
          {selectedRecord && (
            <Dialog
              title={`Inspecteur : ${selectedTable} [${selectedRecord.id || "N/A"}]`}
              onClose={() => setSelectedRecord(null)}
              wide
            >
              <div className="space-y-4 text-left p-1">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Schéma :{" "}
                    <code className="font-mono text-blue-600">
                      {selectedTable}
                    </code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        JSON.stringify(selectedRecord, null, 2),
                      );
                    }}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Copier le JSON
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-auto max-h-[380px] leading-relaxed border border-slate-800">
                  <pre>{JSON.stringify(selectedRecord, null, 2)}</pre>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRecord(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            </Dialog>
          )}
        </section>
      )}

      {document && (
        <Dialog title={document.name} onClose={() => setDocument(null)} wide>
          <div className="document-preview">
            {document.type === "application/pdf" ? (
              <iframe title={`Aperçu ${document.name}`} src={document.data} />
            ) : (
              <img src={document.data} alt={document.name} />
            )}
            <a
              className="outline-button"
              href={document.data}
              download={document.name}
            >
              Télécharger la pièce
            </a>
          </div>
        </Dialog>
      )}

      {decision && (
        <Dialog title="Confirmer la décision" onClose={() => setDecision(null)}>
          <form
            className="publish-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                await run(
                  () =>
                    resolveEscrow(
                      decision.id,
                      decision.outcome,
                      decisionReason,
                    ),
                  "Décision enregistrée.",
                )
              )
                setDecision(null);
            }}
          >
            <p>
              {decision.subject} / {money(Math.round(decision.amount * 100))}
            </p>
            <p>
              {decision.outcome === "release"
                ? "Déblocage au voyageur"
                : "Remboursement à l’expéditeur"}
              . Cette décision clôt le séquestre local.
            </p>
            <label>
              Motif de la décision
              <textarea
                required
                maxLength={1000}
                value={decisionReason}
                onChange={(event) => setDecisionReason(event.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary-button" disabled={busy} type="submit">
              Confirmer la décision
            </button>
          </form>
        </Dialog>
      )}
    </section>
  );
}

function BuildingMark() {
  return (
    <span className="admin-building">
      <ShieldCheck size={24} />
    </span>
  );
}
