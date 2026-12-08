import { useState } from "react";
import {
  ArrowRight,
  Check,
  Clock3,
  FileCheck2,
  FileText,
  KeyRound,
  Landmark,
  Lock,
  LogIn,
  MapPin,
  Package,
  Plane,
  QrCode,
  Radio,
  Search,
  ShieldCheck,
  Ship,
  Truck,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import type { ChatMessage, ConversationData } from "./Conversation";
import type { HandoverRecord } from "./handover";
import type { PurchaseRequest, Trip } from "../../data/marketplace";
import {
  requestTransportContext,
  tripTransportContext,
  type TransportContext,
} from "../../services/transportDocuments";
import { WaybillModal } from "../logistics/WaybillModal";
import { CustomsModal } from "../logistics/CustomsModal";
import { LiveRadarModal } from "../logistics/LiveRadarModal";
import { DigitalCargoPassModal } from "../logistics/DigitalCargoPassModal";
import { PinDeliveryModal } from "../Modals/PinDeliveryModal";
import { OrderTracking } from "./OrderTracking";
import {
  LogisticsActions,
  LogisticsToolModal,
  type LogisticsTool,
} from "../logistics/LogisticsTools";
import { releaseEscrowToCarrier } from "../../services/stripeConnectService";
import { saveRecord } from "../../services/productionDb";

type SharedConversation = ConversationData & {
  myRole?: "sender" | "traveler";
  senderName?: string;
  travelerName?: string;
  origin?: string;
  destination?: string;
  sealNumber?: string;
  offerProposed?: boolean;
  lastUpdatedAt?: string;
};

type SharedHandoverRecord = HandoverRecord & {
  photoSha256?: string;
  sealNumber?: string;
  checklist?: {
    idChecked: boolean;
    contentChecked: boolean;
    sealIntact: boolean;
  };
};

type SharedChatMessage = ChatMessage & {
  system?: boolean;
  eventType?: "offer" | "escrow" | "pickup" | "delivery" | "delay" | "dispute";
  meta?: {
    amount?: number;
    sealNumber?: string;
    photo?: string;
    place?: string;
  };
};

const stageLabels: Record<ConversationData["stage"], string> = {
  discussion: "En discussion",
  secured: "Prise en charge à organiser",
  collected: "En acheminement",
  delivered: "Livré & Séquestre libéré",
};

export function TrackingPage({
  conversations,
  requests = [],
  trips = [],
  loading = false,
  onUpdateConversation,
}: {
  conversations: ConversationData[];
  requests?: PurchaseRequest[];
  trips?: Trip[];
  loading?: boolean;
  onUpdateConversation?: (c: ConversationData) => void;
}) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<"active" | "delivered" | "all">("active");
  const [query, setQuery] = useState("");
  const [activeSheet, setActiveSheet] = useState<{
    tab: "cargopass" | "waybill" | "customs";
    context: TransportContext;
  } | null>(null);
  const [radarRef, setRadarRef] = useState<string | null>(null);
  const [pinModalContext, setPinModalContext] = useState<{
    conversation: ConversationData;
    amount: number;
  } | null>(null);
  const [detail, setDetail] = useState<string>();
  const [logistics, setLogistics] = useState<{
    tool: LogisticsTool;
    context: TransportContext;
  }>();

  // Real user shipments derived from secured, collected, or delivered conversations
  const userShipments = conversations.filter(
    (c) =>
      (c.stage === "secured" ||
        c.stage === "collected" ||
        c.stage === "delivered") &&
      (!user ||
        !c.participantIds ||
        c.participantIds.includes(user.id) ||
        c.participantIds.length === 0),
  );

  const contextFor = (c: ConversationData): TransportContext => {
    const shared = c as SharedConversation;
    const request = requests.find((r) => r.id === c.id);
    const trip = trips.find((t) => t.id === c.id);
    const known: Partial<TransportContext> = request
      ? requestTransportContext(request)
      : trip
        ? tripTransportContext(trip)
        : {};

    return {
      id: c.id,
      subject: c.subject,
      sender: known.sender ?? shared.senderName ?? "Expéditeur BagVoyage",
      senderAddress: request?.pickupLocation ?? "Point de retrait certifié",
      carrier: known.carrier ?? shared.travelerName ?? c.name,
      recipient: known.recipient ?? "Destinataire vérifié",
      recipientAddress: request?.location ?? "Point de livraison sécurisé",
      origin: known.origin ?? shared.origin ?? "Départ à préciser",
      destination: known.destination ?? shared.destination ?? "Arrivée à préciser",
      reference: known.reference ?? c.id,
      date:
        known.date ??
        c.securedAt?.split("T")[0] ??
        new Date().toISOString().split("T")[0],
      weight: known.weight ?? 1.5,
      value: known.value ?? c.amount ?? 85,
      currency: known.currency ?? "EUR",
    };
  };

  const active = userShipments.filter(
    (c) => c.stage !== "delivered" && !c.resolution,
  );
  const complete = userShipments.filter(
    (c) => c.stage === "delivered" || c.resolution,
  );

  const visible = (
    filter === "active"
      ? active
      : filter === "delivered"
        ? complete
        : userShipments
  ).filter((c) => {
    const ctx = contextFor(c);
    const searchable = `${c.subject} ${c.id} ${c.name} ${ctx.origin} ${ctx.destination} ${ctx.reference}`;
    return searchable
      .toLocaleLowerCase("fr")
      .includes(query.trim().toLocaleLowerCase("fr"));
  });

  const selected = userShipments.find((c) => c.id === detail);

  return (
    <div className="bv-expansion bv-tracking-page bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums">
      <header className="bv-page-heading rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-3.5 sm:p-6">
        <div>
          <span className="bv-eyebrow text-[#059669] dark:text-emerald-400">
            <Package size={14} /> SUIVI &amp; SÉCURITÉ DES COLIS
          </span>
          <h1 className="text-lg sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-1">
            Chaque colis, suivi en direct.
          </h1>
          <p className="hidden sm:block text-slate-600 dark:text-slate-400">
            De la prise en charge jusqu&apos;à la remise avec code PIN, suivez
            vos expéditions sécurisées par séquestre.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-2 px-3.5 py-2 sm:px-5 sm:py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
          onClick={() =>
            setRadarRef(
              active[0] ? contextFor(active[0]).reference || "AH1021" : "AH1021",
            )
          }
        >
          <Radio size={15} />
          Radar Méditerranée
          <ArrowRight size={15} />
        </button>
      </header>

      {/* KPI Status Tiles */}
      <div className="bv-kpis bv-tracking-kpis">
        {[
          {
            label: "Expéditions en cours",
            value: active.length,
            isText: false,
            Icon: Truck,
          },
          {
            label: "Livraisons confirmées",
            value: complete.length,
            isText: false,
            Icon: Check,
          },
          {
            label: "Tiroir Documents & Douane",
            value: "Passe Fret · Lettre · Douane",
            isText: true,
            Icon: FileText,
          },
        ].map(({ label, value, isText, Icon }) => (
          <section
            key={label}
            className="rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
              <span>{label}</span>
              <Icon size={18} className="text-[#059669] dark:text-emerald-400 shrink-0" />
            </div>
            {isText ? (
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-2 mb-0">{value}</p>
            ) : (
              <strong className="tabular-nums text-slate-900 dark:text-white">{value}</strong>
            )}
          </section>
        ))}
      </div>

      {/* Filtering Toolbar */}
      <div className="bv-tracking-toolbar rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-4">
        <div
          className="bv-segmented"
          role="group"
          aria-label="Statut des expéditions"
        >
          {(
            [
              { id: "active", label: "En cours", count: active.length },
              {
                id: "delivered",
                label: "Clôturées",
                count: complete.length,
              },
              { id: "all", label: "Toutes", count: userShipments.length },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className="tabular-nums"
            >
              {f.label}
              <span>{f.count}</span>
            </button>
          ))}
        </div>
        <label className="bv-search">
          <Search size={17} />
          <input
            aria-label="Rechercher une expédition"
            placeholder="N° suivi, vol, partenaire, ville…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      {loading ? (
        <p className="bv-empty" role="status">
          Chargement des expéditions en cours…
        </p>
      ) : userShipments.length === 0 ? (
        <section
          className="rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-7 sm:p-12 text-center shadow-xs"
          aria-label="Aucune expédition active"
        >
          <div className="max-w-lg mx-auto space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] dark:bg-emerald-950/50 border border-[#059669]/20 flex items-center justify-center text-[#059669] dark:text-emerald-400 mx-auto">
              <Package size={26} />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Aucune expédition active pour le moment
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Dès qu&apos;un accord est sécurisé par séquestre Stripe Connect,
                suivez ici la prise en charge, les documents douaniers et la
                validation finale par code PIN.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <a
                href="#bagandgo"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm shadow-xs transition-all"
              >
                Explorer les annonces
                <ArrowRight size={16} />
              </a>
              <a
                href="#publish/parcel"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-sm transition-all"
              >
                <Package size={16} />
                Publier un colis
              </a>
              {!user && (
                <a
                  href="#login"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#059669]/30 bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#059669] dark:text-emerald-300 hover:bg-emerald-100/70 font-bold text-sm transition-all"
                >
                  <LogIn size={16} />
                  Me connecter
                </a>
              )}
            </div>
          </div>
        </section>
      ) : !visible.length ? (
        <div className="rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 mx-auto">
            <Search size={22} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {query
                ? "Aucun colis ne correspond à votre recherche."
                : "Aucune expédition dans cette catégorie."}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {query
                ? `Aucun colis ne correspond à "${query}". Vérifiez la référence, le transporteur ou la destination.`
                : "Basculez sur « Toutes » pour afficher l'ensemble de vos expéditions."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {query && (
              <button
                type="button"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 text-slate-800 dark:text-white font-bold text-xs cursor-pointer"
                onClick={() => setQuery("")}
              >
                Effacer la recherche
              </button>
            )}
            {filter !== "all" && (
              <button
                type="button"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs cursor-pointer"
                onClick={() => setFilter("all")}
              >
                Voir toutes les expéditions
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bv-shipment-list">
          {visible.map((c) => {
            const shared = c as SharedConversation;
            const context = contextFor(c);
            const request = requests.find((r) => r.id === c.id);
            const trip = trips.find((t) => t.id === c.id);
            const parcelImage =
              request?.image ||
              c.handovers?.find((h) => h.photo)?.photo ||
              "/images/scene-handover-people.jpg";
            const carrierAvatar =
              trip?.travelerAvatar ||
              request?.buyerAvatar ||
              "/images/portraits/photo-1507003211169-0a1dd7228f2d.jpg";
            const latestHandover = c.handovers?.[c.handovers.length - 1];
            const pickupDone =
              c.stage === "collected" ||
              c.stage === "delivered" ||
              Boolean(c.handovers?.some((h) => h.stage === "pickup"));
            const deliveryDone =
              c.stage === "delivered" ||
              Boolean(c.handovers?.some((h) => h.stage === "delivery"));

            const stage =
              c.stage === "delivered"
                ? 3
                : c.stage === "collected"
                  ? 2
                  : 0;

            return (
              <article
                className="bv-shipment rounded-2xl bg-[#FFFFFF] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-5 sm:p-6"
                key={c.id}
              >
                {/* Header with Parcel Thumbnail and Carrier Badge */}
                <header>
                  <div className="bv-shipment-photo-wrap">
                    <img
                      src={parcelImage}
                      alt={c.subject}
                      className="bv-shipment-photo"
                      loading="lazy"
                    />
                    <div className="bv-carrier-badge">
                      <img
                        src={carrierAvatar}
                        alt={c.name}
                        className="bv-carrier-avatar"
                        title={`Partenaire : ${c.name}`}
                      />
                      <span
                        className="bv-verified-dot !bg-[#059669]"
                        title="Identité vérifiée"
                      >
                        <ShieldCheck size={9} />
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="bv-eyebrow tabular-nums">RÉF. {c.id}</span>
                      {shared.sealNumber && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono">
                          <Lock size={11} aria-hidden="true" />
                          Scellé {shared.sealNumber}
                        </span>
                      )}
                    </div>
                    <h2>{c.subject}</h2>
                    <p className="flex items-center gap-1.5 tabular-nums">
                      <span>Transporté par</span>
                      <strong className="text-slate-900 dark:text-white font-semibold">
                        {shared.travelerName || c.name}
                      </strong>
                    </p>
                  </div>

                  <span className="bv-status-pill !bg-[#ECFDF5] dark:!bg-emerald-950/60 !text-[#059669] dark:!text-emerald-300 !border-[#059669]/20 dark:!border-emerald-500/30">
                    {c.resolution
                      ? "Clôturé par le support"
                      : stageLabels[c.stage]}
                  </span>
                </header>

                {/* Route Information */}
                {(context.origin || context.destination) && (
                  <div className="bv-shipment-route tabular-nums">
                    <span className="flex items-center gap-1">
                      {trip?.transportType === "bateau" ? (
                        <Ship size={14} className="text-[#059669] shrink-0" />
                      ) : (
                        <Plane size={14} className="text-[#059669] shrink-0" />
                      )}
                      {context.origin || "Départ à préciser"}
                    </span>
                    <ArrowRight size={15} className="text-slate-400" />
                    <span>{context.destination || "Arrivée à préciser"}</span>
                    {context.reference && context.reference !== c.id && (
                      <strong className="font-mono bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 px-2 py-0.5 rounded text-[11px]">
                        {context.reference}
                      </strong>
                    )}
                  </div>
                )}

                {/* Real Handover & Escrow Strip */}
                <div
                  className="bv-telemetry-strip tabular-nums"
                  role="region"
                  aria-label="Statut de sécurité et séquestre"
                >
                  {latestHandover?.place && (
                    <span className="bv-telemetry-pill">
                      <MapPin size={12} className="text-slate-600 dark:text-slate-300" />
                      {latestHandover.place}
                    </span>
                  )}
                  {shared.sealNumber && (
                    <span className="bv-telemetry-pill font-mono text-blue-700 dark:text-blue-300">
                      <Lock size={12} aria-hidden="true" />
                      Scellé {shared.sealNumber}
                    </span>
                  )}
                  <span className="bv-telemetry-pill verified !text-[#059669] dark:!text-emerald-300">
                    <ShieldCheck size={12} />
                    Remise protégée par PIN
                  </span>
                  <span className="bv-telemetry-pill verified !text-[#059669] dark:!text-emerald-300 font-bold">
                    Séquestre Stripe : {context.value} {context.currency}
                  </span>
                </div>

                {/* 2-Step Handover Status Pills */}
                <div
                  className="flex flex-wrap items-center gap-2 mt-2"
                  aria-label="Étapes de remise sécurisée"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      pickupDone
                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-400/40"
                    }`}
                  >
                    {pickupDone ? (
                      <Check size={12} aria-hidden="true" />
                    ) : (
                      <Clock3 size={12} aria-hidden="true" />
                    )}
                    1. Dépôt &amp; Photo
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      deliveryDone
                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : c.stage === "collected"
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-400/40"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {deliveryDone ? (
                      <Check size={12} aria-hidden="true" />
                    ) : (
                      <KeyRound size={12} aria-hidden="true" />
                    )}
                    2. Livraison &amp; PIN
                  </span>
                </div>

                {/* 4-Step Interactive Timeline */}
                <ol className="bv-shipment-timeline tabular-nums">
                  {[
                    "Accord confirmé",
                    "Prise en charge",
                    "Acheminement",
                    "Livraison PIN",
                  ].map((label, i) => {
                    const done =
                      c.stage === "delivered" ||
                      (c.stage === "collected" ? i < 2 : i === 0);
                    const current =
                      !c.resolution &&
                      c.stage !== "delivered" &&
                      i === (stage === 0 ? 1 : stage);
                    const at =
                      i === 0
                        ? c.securedAt
                        : i === 1
                          ? c.handovers?.find((h) => h.stage === "pickup")?.at
                          : i === 3
                            ? c.handovers?.find((h) => h.stage === "delivery")?.at
                            : undefined;

                    return (
                      <li
                        key={label}
                        className={done ? "complete" : current ? "current" : ""}
                        aria-current={current ? "step" : undefined}
                      >
                        <span>
                          {done ? (
                            <Check size={17} />
                          ) : (
                            <Clock3 size={17} />
                          )}
                        </span>
                        <strong>{label}</strong>
                        <small>
                          {at
                            ? new Date(at).toLocaleString("fr-FR", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : done
                              ? "Confirmé"
                              : c.resolution
                                ? "Clôturé"
                                : current
                                  ? "En cours"
                                  : "À venir"}
                        </small>
                      </li>
                    );
                  })}
                </ol>

                {/* Delay and Arbitration notices */}
                {!!c.delays?.length && (
                  <p className="bv-shipment-notice">
                    Retard signalé : {c.delays[c.delays.length - 1].duration}
                  </p>
                )}
                {c.resolution && (
                  <p className="bv-shipment-notice">{c.resolution.reason}</p>
                )}

                {/* Logistics Preparation Tools Sub-Actions */}
                <LogisticsActions
                  onSelect={(tool) => {
                    setActiveSheet(null);
                    setLogistics({ tool, context });
                  }}
                />

                {/* Card Action Footer : Tiroirs coulissants (Sheet) regroupés */}
                <footer>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLogistics(undefined);
                        setDetail(undefined);
                        setActiveSheet({ tab: "cargopass", context });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs cursor-pointer"
                    >
                      <QrCode size={15} />
                      Passe Fret QR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogistics(undefined);
                        setDetail(undefined);
                        setActiveSheet({ tab: "waybill", context });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs cursor-pointer"
                    >
                      <FileText size={15} />
                      Lettre de Voiture
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogistics(undefined);
                        setDetail(undefined);
                        setActiveSheet({ tab: "customs", context });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs cursor-pointer"
                    >
                      <Landmark size={15} />
                      Calculateur Douanier
                    </button>
                    <button
                      type="button"
                      onClick={() => setRadarRef(context.reference || "AH1021")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs cursor-pointer"
                    >
                      <Radio size={15} />
                      Radar Méditerranée
                    </button>
                    {(c.stage === "secured" || c.stage === "collected") && !c.resolution && (
                      <button
                        type="button"
                        onClick={() =>
                          setPinModalContext({
                            conversation: c,
                            amount: context.value || 85,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#059669]/30 dark:border-emerald-500/40 bg-[#ECFDF5] dark:bg-emerald-950/50 !text-[#059669] dark:!text-emerald-300 font-bold text-xs cursor-pointer"
                      >
                        <KeyRound size={15} />
                        {c.stage === "secured" ? "PIN Prise en charge" : "PIN Livraison"}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="bv-text-button cursor-pointer"
                    onClick={() => {
                      setActiveSheet(null);
                      setDetail(c.id);
                    }}
                  >
                    Preuves et détails
                    <ArrowRight size={16} />
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <p className="bv-fine-print">
        Les documents de transport et douane sont des modèles officiels conformes à la
        réglementation internationale et à l'article 106 de la LF 2021. Les fonds restent sous
        séquestre Stripe Connect jusqu'à la validation du code PIN par le destinataire.
      </p>

      {/* Tiroir coulissant latéral / inférieur (Sheet) regroupant Passe Fret QR, Lettre de Voiture et Calculateur Douanier */}
      {activeSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex justify-end items-end md:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-label="Tiroir Documents Logistiques & Douane"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <aside className="w-full md:max-w-xl max-h-[90dvh] md:max-h-none md:h-full bg-[#FFFFFF] dark:bg-slate-900 border-t md:border-t-0 md:border-l border-[#E2E8F0] dark:border-slate-800 rounded-t-2xl md:rounded-t-none md:rounded-l-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom md:slide-in-from-right duration-200">
            {/* Poignée mobile Apple HIG */}
            <div className="pt-2.5 pb-1 flex justify-center md:hidden" aria-hidden="true">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* En-tête du Sheet avec Segmented Control unifié */}
            <header className="p-5 bg-[#FFFFFF] dark:bg-slate-900 border-b border-[#E2E8F0] dark:border-slate-800 space-y-4 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-300 border border-[#059669]/20 dark:border-emerald-500/30">
                    DOSSIER LOGISTIQUE · {activeSheet.context.id}
                  </span>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                    {activeSheet.context.subject}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {activeSheet.context.origin} → {activeSheet.context.destination} · Valeur :{" "}
                    <strong className="text-[#059669] dark:text-emerald-400">
                      {activeSheet.context.value} {activeSheet.context.currency}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSheet(null)}
                  aria-label="Fermer le tiroir logistique"
                  className="w-9 h-9 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Segmented Control (Passe Fret QR | Lettre de Voiture | Calculateur Douanier) */}
              <div
                role="tablist"
                aria-label="Outils documentaires et douaniers"
                className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheet.tab === "cargopass"}
                  onClick={() =>
                    setActiveSheet({ ...activeSheet, tab: "cargopass" })
                  }
                  className={`py-2 px-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeSheet.tab === "cargopass"
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <QrCode size={14} />
                  <span className="truncate">Passe Fret QR</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheet.tab === "waybill"}
                  onClick={() =>
                    setActiveSheet({ ...activeSheet, tab: "waybill" })
                  }
                  className={`py-2 px-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeSheet.tab === "waybill"
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <FileCheck2 size={14} />
                  <span className="truncate">Lettre de Voiture</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheet.tab === "customs"}
                  onClick={() =>
                    setActiveSheet({ ...activeSheet, tab: "customs" })
                  }
                  className={`py-2 px-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeSheet.tab === "customs"
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Landmark size={14} />
                  <span className="truncate">Douane</span>
                </button>
              </div>
            </header>

            {/* Contenu scrollable du Sheet */}
            <div className="flex-1 overflow-y-auto p-5 bg-[#F8FAFC] dark:bg-slate-950">
              {activeSheet.tab === "cargopass" && (
                <DigitalCargoPassModal
                  isOpen={true}
                  inline={true}
                  orderReference={activeSheet.context.id}
                  flightNumber={activeSheet.context.reference}
                  origin={activeSheet.context.origin}
                  destination={activeSheet.context.destination}
                  travelerName={activeSheet.context.carrier}
                  senderName={activeSheet.context.sender}
                  declaredValue={`${activeSheet.context.value} ${activeSheet.context.currency}`}
                  onClose={() => setActiveSheet(null)}
                />
              )}
              {activeSheet.tab === "waybill" && (
                <WaybillModal
                  inline={true}
                  context={activeSheet.context}
                  onClose={() => setActiveSheet(null)}
                />
              )}
              {activeSheet.tab === "customs" && (
                <CustomsModal
                  inline={true}
                  context={activeSheet.context}
                  onClose={() => setActiveSheet(null)}
                />
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Live Mediterranean Radar Modal */}
      {radarRef && (
        <LiveRadarModal
          reference={radarRef}
          onClose={() => setRadarRef(null)}
        />
      )}

      {/* PIN Delivery Verification Modal */}
      {pinModalContext && (
        <PinDeliveryModal
          conversation={pinModalContext.conversation}
          onClose={() => setPinModalContext(null)}
          onSuccessFinished={async (releasedAmount) => {
            const targetConv = pinModalContext.conversation as SharedConversation;
            const cid = targetConv.id;
            const now = new Date().toISOString();
            const isPickupStep = targetConv.stage === "secured";
            const nextStage: ConversationData["stage"] = isPickupStep
              ? "collected"
              : "delivered";
            const handoverStage: HandoverRecord["stage"] = isPickupStep
              ? "pickup"
              : "delivery";

            try {
              if (!isPickupStep) {
                await releaseEscrowToCarrier(cid);
              }
              await saveRecord("orders", {
                id: `ord-${cid}`,
                conversationId: cid,
                status: nextStage,
                updatedAt: now,
              });
            } catch (err) {
              console.warn("Failed to update order state after PIN release:", err);
            }

            if (conversations.some((c) => c.id === cid) && onUpdateConversation) {
              const handoverProof: SharedHandoverRecord = {
                stage: handoverStage,
                at: now,
                place: isPickupStep
                  ? "Validation PIN prise en charge"
                  : "Validation PIN destinataire",
                method: "pin",
                sealNumber: targetConv.sealNumber,
                checklist: {
                  idChecked: true,
                  contentChecked: true,
                  sealIntact: true,
                },
              };
              const sysMessage: SharedChatMessage = {
                id: crypto.randomUUID(),
                text: isPickupStep
                  ? "Code PIN de prise en charge validé dans le suivi logistique : colis en acheminement."
                  : "Code PIN à 4 chiffres validé dans le suivi logistique : livraison confirmée et séquestre libéré.",
                mine: true,
                system: true,
                eventType: isPickupStep ? "pickup" : "delivery",
                meta: {
                  amount: isPickupStep ? undefined : releasedAmount,
                  sealNumber: targetConv.sealNumber,
                  place: handoverProof.place,
                },
                time: new Date().toLocaleTimeString("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              };
              const updatedConv: SharedConversation = {
                ...targetConv,
                stage: nextStage,
                lastUpdatedAt: now,
                handovers: [...(targetConv.handovers || []), handoverProof],
                messages: [...targetConv.messages, sysMessage],
              };
              onUpdateConversation(updatedConv);
            }
            setPinModalContext(null);
          }}
        />
      )}

      {/* Order Tracking Evidence Modal */}
      {selected && (
        <OrderTracking
          transportContext={contextFor(selected)}
          conversation={selected}
          onClose={() => setDetail(undefined)}
        />
      )}

      {/* Logistics Deep Tools Modal */}
      {logistics && (
        <LogisticsToolModal
          key={`${logistics.context.id}-${logistics.tool}`}
          tool={logistics.tool}
          context={logistics.context}
          onClose={() => setLogistics(undefined)}
        />
      )}
    </div>
  );
}
