import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  Info,
  KeyRound,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Mic,
  Plane,
  Search,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";

import { QrImage } from "./QrImage";
import { DeliveryModal } from "./DeliveryModal";
import { OrderTracking, FlightDelayDialog } from "./OrderTracking";
import type { HandoverRecord, FlightDelay } from "./handover";
import confetti from "canvas-confetti";
import { euro } from "../../data/marketplace";
import { Avatar } from "./Avatar";
import { AudioMessagePlayer, voiceTime, voiceWave } from "./AudioMessagePlayer";
import type { AudioTranscription } from "../../types/audio";
import { bundledVoiceTranscriptions } from "../../data/voiceTranscriptions";

export interface ChatMessage {
  id: string;
  text: string;
  mine: boolean;
  time: string;
  audio?: {
    url?: string;
    duration: number;
    transcription?: AudioTranscription;
    transcriptionStatus?: "pending" | "failed";
  };
  qr?: string;
  official?: boolean;
  system?: boolean;
  eventType?: "offer" | "escrow" | "pickup" | "delivery" | "delay" | "dispute";
  meta?: {
    amount?: number;
    sealNumber?: string;
    photo?: string;
    place?: string;
  };
}

export interface ConversationData {
  arbitrage?: {
    groupId: string;
    flightId: string;
    requestIds: string[];
    source: "estimate" | "live";
  };
  id: string;
  name: string;
  subject: string;
  amount: number;
  serviceAmount?: number;
  messages: ChatMessage[];
  stage: "discussion" | "secured" | "collected" | "delivered";
  pickupCode: string;
  deliveryCode: string;
  ratings?: number[];
  handovers?: HandoverRecord[];
  delays?: FlightDelay[];
  securedAt?: string;
  participantIds?: string[];
  resolution?: { outcome: "release" | "refund"; reason: string; at: string };
  dispute?: { reason: string; at: string };
  myRole?: "sender" | "traveler";
  senderName?: string;
  travelerName?: string;
  origin?: string;
  destination?: string;
  sealNumber?: string;
  offerProposed?: boolean;
  lastUpdatedAt?: string;
}

export const createMessage = (
  text: string,
  mine = true,
  qr?: string,
): ChatMessage => ({
  id: crypto.randomUUID(),
  text,
  mine,
  qr,
  time: new Date().toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }),
});

type StageFilter = "all" | "active" | "delivered";

const QUICK_REPLIES_BY_STAGE: Record<ConversationData["stage"], string[]> = {
  discussion: [
    "Le colis est prêt",
    "Quel est votre lieu de RDV ?",
    "Tarif validé, on sécurise",
  ],
  secured: [
    "Je suis au point de rendez-vous",
    "Colis & pièce d'identité prêts",
    "Scellé prêt à être posé",
  ],
  collected: [
    "Vol / trajet à l'heure",
    "Bien arrivé à destination",
    "Prêt pour la remise finale",
  ],
  delivered: ["Colis bien reçu, merci !", "Avis laissé"],
};

const LIFECYCLE_STEPS = [
  { id: "accord", label: "1. Accord" },
  { id: "sequestre", label: "2. Séquestre" },
  { id: "depot", label: "3. Dépôt QR/Photo" },
  { id: "livraison", label: "4. Livraison PIN" },
] as const;

function getStageMeta(c: ConversationData): {
  label: string;
  pillClass: string;
} {
  if (c.resolution) {
    return {
      label: "Clôturé",
      pillClass:
        c.resolution.outcome === "refund"
          ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
          : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700",
    };
  }
  switch (c.stage) {
    case "discussion":
      return {
        label: "Discussion",
        pillClass:
          "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
      };
    case "secured":
      return {
        label: "Séquestré",
        pillClass:
          "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60",
      };
    case "collected":
      return {
        label: "En transit",
        pillClass:
          "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
      };
    case "delivered":
      return {
        label: "Livré",
        pillClass:
          "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
      };
  }
}

function getSystemEventVisual(eventType?: ChatMessage["eventType"]) {
  switch (eventType) {
    case "escrow":
      return {
        Icon: LockKeyhole,
        badgeClass:
          "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60",
      };
    case "offer":
      return {
        Icon: Tag,
        badgeClass:
          "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800/60",
      };
    case "pickup":
      return {
        Icon: Camera,
        badgeClass:
          "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800/60",
      };
    case "delivery":
      return {
        Icon: CheckCircle2,
        badgeClass:
          "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60",
      };
    case "delay":
      return {
        Icon: Plane,
        badgeClass:
          "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/60",
      };
    case "dispute":
      return {
        Icon: AlertTriangle,
        badgeClass:
          "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800/60",
      };
    default:
      return {
        Icon: ShieldCheck,
        badgeClass:
          "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700",
      };
  }
}

export function Conversation({
  conversations,
  activeId,
  onSelect,
  onUpdate,
  onSend,
  pendingReplies,
  onNotice,
}: {
  conversations: ConversationData[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onUpdate: (c: ConversationData) => void;
  onSend: (id: string, text: string, qr?: string) => void;
  pendingReplies: string[];
  onNotice: (message: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const microphone = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState("");
  const [delivery, setDelivery] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [delay, setDelay] = useState(false);
  const [copiedPin, setCopiedPin] = useState<string | null>(null);
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});
  const [editingOffer, setEditingOffer] = useState(false);
  const [offerInput, setOfferInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<StageFilter>("all");

  const c = conversations.find((item) => item.id === activeId);
  const isOfferProposed = Boolean(
    c?.offerProposed || c?.messages.some((m) => m.eventType === "offer"),
  );

  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRecording(false);
    setRecordedSeconds(0);
    setDraft("");
    setDelivery(false);
    setTracking(false);
    setDelay(false);
    setEditingOffer(false);
    setOfferInput("");
    setRevealedPins({});
  }, [activeId]);

  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight });
  }, [c?.messages.length]);

  useEffect(() => {
    if (!recording) return;
    const started = performance.now();
    const timer = window.setInterval(
      () => setRecordedSeconds(Math.floor((performance.now() - started) / 1000)),
      250,
    );
    return () => window.clearInterval(timer);
  }, [recording]);

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return conversations.filter((item) => {
      const isDeliveredOrClosed =
        item.stage === "delivered" || Boolean(item.resolution);
      if (stageFilter === "active" && isDeliveredOrClosed) return false;
      if (stageFilter === "delivered" && !isDeliveredOrClosed) return false;
      if (!query) return true;
      const lastMsg = item.messages[item.messages.length - 1]?.text || "";
      const haystack = [
        item.name,
        item.subject,
        item.origin,
        item.destination,
        item.senderName,
        item.travelerName,
        lastMsg,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [conversations, searchQuery, stageFilter]);

  const stopRecording = () => {
    setRecording(false);
    setRecordedSeconds(0);
    microphone.current?.focus();
  };

  const sendVoice = () => {
    if (!c || !recording) return;
    onUpdate({
      ...c,
      lastUpdatedAt: new Date().toISOString(),
      messages: [
        ...c.messages,
        {
          ...createMessage("Note vocale (0:14)"),
          audio: {
            url: "/audio/voice-note-1.ogg",
            duration: 14,
            transcription:
              bundledVoiceTranscriptions["/audio/voice-note-1.ogg"],
          },
        },
      ],
    });
    stopRecording();
  };

  const send = (text: string, qr?: string) => {
    if (c && text.trim()) {
      onSend(c.id, text.trim(), qr);
      setDraft("");
    }
  };

  const fraudRegex =
    /whatsapp|06[\s.-]?\d{2}|07[\s.-]?\d{2}|\+33|\+213|\+212|\+216|paypal|liquide|payer en direct|hors appli|virement perso|iban|telegram|signal/i;
  const lastIncomingMsg = c
    ? [...c.messages].reverse().find((m) => !m.mine && !m.system)?.text || ""
    : "";
  const hasOffPlatformRisk =
    fraudRegex.test(draft) || fraudRegex.test(lastIncomingMsg);

  const secureAgreement = () => {
    if (!c || c.resolution || c.id.startsWith("support-")) return;
    if (c.stage !== "discussion") {
      setTracking(true);
      return;
    }
    const nowIso = new Date().toISOString();
    onUpdate({
      ...c,
      stage: "secured",
      offerProposed: true,
      securedAt: nowIso,
      lastUpdatedAt: nowIso,
      messages: [
        ...c.messages,
        {
          ...createMessage(
            "Accord enregistré sous séquestre Stripe Connect. La remise peut maintenant être organisée.",
            false,
          ),
          system: true,
          eventType: "escrow",
          meta: { amount: c.amount },
        },
      ],
    });
    onNotice("Accord enregistré sous séquestre Stripe Connect.");
    void confetti({
      particleCount: 90,
      spread: 65,
      origin: { y: 0.7 },
      colors: ["#2563eb", "#10b981", "#fbbf24"],
      disableForReducedMotion: true,
    });
  };

  const openOfferEditor = () => {
    if (!c || c.stage !== "discussion") return;
    setOfferInput(String(c.amount || 25));
    setEditingOffer(true);
  };

  const confirmOffer = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!c || c.stage !== "discussion") return;
    const newAmount =
      Math.round(Number(offerInput.replace(",", ".").trim()) * 100) / 100;
    if (!Number.isFinite(newAmount) || newAmount < 5) {
      onNotice("Saisissez un montant valide d'au moins 5 €.");
      return;
    }
    setEditingOffer(false);
    const nowIso = new Date().toISOString();
    onUpdate({
      ...c,
      amount: newAmount,
      serviceAmount: newAmount,
      offerProposed: true,
      lastUpdatedAt: nowIso,
      messages: [
        ...c.messages,
        {
          ...createMessage(
            `Nouvelle proposition de rémunération convenant aux deux parties : ${euro(newAmount)}.`,
            true,
          ),
          system: true,
          eventType: "offer",
          meta: { amount: newAmount },
        },
      ],
    });
    onNotice(
      `Montant de l'offre fixé à ${euro(newAmount)}. Vous pouvez maintenant séquestrer les fonds.`,
    );
  };

  const stepProgress = (() => {
    if (!c) return { completedCount: 0, activeIndex: 0 };
    if (c.resolution || c.stage === "delivered") {
      return { completedCount: 4, activeIndex: -1 };
    }
    if (c.stage === "collected") {
      return { completedCount: 3, activeIndex: 3 };
    }
    if (c.stage === "secured") {
      return { completedCount: 2, activeIndex: 2 };
    }
    if (isOfferProposed) {
      return { completedCount: 1, activeIndex: 1 };
    }
    return { completedCount: 0, activeIndex: 0 };
  })();

  const quickReplies = c
    ? c.id.startsWith("support-")
      ? [
          "Où en est mon dossier ?",
          "J'ai besoin d'une vérification",
          "Merci pour votre aide",
        ]
      : QUICK_REPLIES_BY_STAGE[c.stage]
    : [];

  return (
    <section
      className={`messages-page bg-neutral-50 dark:bg-neutral-950 ${c ? "has-conversation" : ""}`}
    >
      <aside className="conversation-list bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800">
        <div className="shrink-0 space-y-2.5 pb-3 border-b border-neutral-100 dark:border-neutral-800/80">
          <div className="px-1">
            <h1>Messages</h1>
            <p className="muted">Chaque échange sécurisé commence ici.</p>
          </div>
          {conversations.length > 0 && (
            <>
              <div className="relative">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un échange, objet ou contact…"
                  aria-label="Rechercher un échange, objet ou contact"
                  className="w-full h-9 pl-8 pr-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/70 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Effacer la recherche"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div
                className="flex items-center gap-1.5"
                role="group"
                aria-label="Filtrer les conversations par statut"
              >
                {(
                  [
                    { key: "all", label: "Toutes" },
                    { key: "active", label: "Actives" },
                    { key: "delivered", label: "Livrées" },
                  ] as const
                ).map(({ key, label }) => {
                  const active = stageFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStageFilter(key)}
                      className={`flex-1 h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        active
                          ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                          : "bg-neutral-50 dark:bg-neutral-800/70 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pt-2.5 space-y-2 pr-0.5">
          {!conversations.length && (
            <div className="empty-state rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-5">
              <MessageCircle size={30} />
              <h2>La conversation est ouverte</h2>
              <p>
                Choisissez une demande ou un trajet pour contacter son auteur.
              </p>
              <a
                href="#bagandgo"
                className="mt-3 inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors"
              >
                <span>Explorer les annonces</span>
                <ArrowRight size={14} />
              </a>
            </div>
          )}

          {conversations.length > 0 && filteredConversations.length === 0 && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 p-4 text-center space-y-2">
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Aucun échange ne correspond à votre recherche.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStageFilter("all");
                }}
                className="inline-flex items-center justify-center h-8 px-3 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
              >
                Réinitialiser les filtres
              </button>
            </div>
          )}

          {filteredConversations.map((t) => {
            const isSelected = t.id === activeId;
            const lastMsg = t.messages[t.messages.length - 1];
            const stageMeta = getStageMeta(t);
            return (
              <button
                type="button"
                className={`conversation-preview rounded-2xl border transition-all ${
                  isSelected
                    ? "selected border-indigo-600 dark:border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-600/20"
                    : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800/70"
                }`}
                key={t.id}
                onClick={() => onSelect(t.id)}
              >
                <Avatar name={t.name} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <strong className="truncate text-[13px] font-bold text-neutral-900 dark:text-neutral-100">
                        {t.name}
                      </strong>
                      {t.myRole && (
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                          {t.myRole === "sender" ? "Expéditeur" : "Voyageur"}
                        </span>
                      )}
                    </div>
                    {lastMsg?.time && (
                      <time className="shrink-0 text-[10px] font-medium text-neutral-400 dark:text-neutral-500 tabular-nums">
                        {lastMsg.time}
                      </time>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <small className="truncate text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                      {t.subject}
                    </small>
                    {!t.id.startsWith("support-") && (
                      <span className="shrink-0 text-[10px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
                        {euro(t.amount)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {lastMsg?.text || "Commencez la conversation"}
                    </p>
                    <span
                      className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${stageMeta.pillClass}`}
                    >
                      {stageMeta.label}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {c ? (
        <div className="conversation-detail bg-neutral-50 dark:bg-neutral-950">
          <header className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  className="icon-button chat-back text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
                  aria-label="Retour aux conversations"
                  onClick={() => onSelect(null)}
                >
                  <ArrowLeft size={19} />
                </button>
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="truncate max-w-[165px] sm:max-w-none text-sm sm:text-[15px] font-bold text-neutral-900 dark:text-neutral-100">
                      {c.name}
                    </h2>
                    {c.myRole && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 whitespace-nowrap">
                        {c.myRole === "sender" ? "Expéditeur" : "Voyageur"}
                      </span>
                    )}
                    {!c.id.startsWith("support-") && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 whitespace-nowrap">
                        <LockKeyhole size={10} aria-hidden="true" />
                        {euro(c.amount)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0 mt-0.5 flex-wrap">
                    <p className="truncate text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400">
                      {c.subject}
                    </p>
                    {(c.origin || c.destination) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 whitespace-nowrap">
                        <MapPin size={10} aria-hidden="true" />
                        <span>{c.origin || "Départ"}</span>
                        <ArrowRight size={10} aria-hidden="true" />
                        <span>{c.destination || "Arrivée"}</span>
                      </span>
                    )}
                  </div>
                  {c.arbitrage && (
                    <small className="demo-label tabular-nums block mt-0.5">
                      Groupe de {c.arbitrage.requestIds.length} missions ·
                      accords à confirmer
                    </small>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setTracking(true)}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  <FileCheck2 size={13} aria-hidden="true" />
                  <span>Suivi & Docs</span>
                </button>
                <button
                  type="button"
                  disabled={
                    !!c.resolution ||
                    c.id.startsWith("support-") ||
                    c.stage === "delivered"
                  }
                  onClick={() => setDelay(true)}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  <Plane size={13} aria-hidden="true" />
                  <span>Retard vol</span>
                </button>
              </div>
            </div>
          </header>

          {!c.id.startsWith("support-") && (
            <nav
              aria-label="Cycle de vie de la mission"
              className="shrink-0 bg-white/90 dark:bg-neutral-900/90 border-b border-neutral-200 dark:border-neutral-800 px-2.5 sm:px-5 py-1.5 sm:py-2"
            >
              <ol className="flex items-center justify-between gap-1 sm:gap-2 w-full">
                {LIFECYCLE_STEPS.map((step, idx) => {
                  const isCompleted = idx < stepProgress.completedCount;
                  const isActive = idx === stepProgress.activeIndex;
                  return (
                    <li
                      key={step.id}
                      className="flex items-center gap-1 sm:gap-1.5 min-w-0"
                      aria-current={isActive ? "step" : undefined}
                    >
                      <span
                        className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 text-[9px] font-bold transition-colors ${
                          isCompleted
                            ? "bg-emerald-500 text-white"
                            : isActive
                              ? "bg-indigo-600 text-white ring-2 ring-indigo-500/25 animate-pulse motion-reduce:animate-none"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700"
                        }`}
                      >
                        {isCompleted ? (
                          <Check size={10} strokeWidth={3} aria-hidden="true" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span
                        className={`text-[9.5px] sm:text-[11px] leading-tight whitespace-nowrap ${
                          isCompleted
                            ? "font-semibold text-emerald-700 dark:text-emerald-400"
                            : isActive
                              ? "font-bold text-indigo-700 dark:text-indigo-300"
                              : "font-medium text-neutral-400 dark:text-neutral-500"
                        }`}
                      >
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}

          {/* Contextual role-aware action banner */}
          {!c.id.startsWith("support-") && (
            <div
              role="region"
              aria-label="Action contextuelle de la mission"
              className="shrink-0 mx-2.5 sm:mx-3 mt-1.5 sm:mt-2.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-2 sm:px-4 sm:py-3 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-4 tabular-nums"
            >
              <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  {c.stage === "discussion" ? (
                    <LockKeyhole size={15} />
                  ) : c.stage === "secured" ? (
                    <Camera size={15} />
                  ) : c.stage === "collected" ? (
                    <KeyRound size={15} />
                  ) : (
                    <Check size={15} strokeWidth={2.5} />
                  )}
                </div>
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 whitespace-nowrap">
                      {c.resolution
                        ? c.resolution.outcome === "refund"
                          ? "Remboursé"
                          : "Fonds libérés"
                        : c.stage === "discussion" && !isOfferProposed
                          ? "Étape 1/4 · Offre"
                          : c.stage === "discussion" && isOfferProposed
                            ? "Étape 2/4 · Séquestre"
                            : c.stage === "secured"
                              ? "Remise 1/2 · Dépôt"
                              : c.stage === "collected"
                                ? "Remise 2/2 · Livraison"
                                : "Mission livrée · Fonds libérés"}
                    </span>
                    <strong className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {euro(c.amount)}
                    </strong>
                    {c.stage === "collected" && c.sealNumber && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
                        <ShieldCheck size={11} aria-hidden="true" />
                        Scellé {c.sealNumber}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-300 font-medium leading-snug break-words">
                    {c.resolution
                      ? c.resolution.reason
                      : c.stage === "discussion" && !isOfferProposed
                        ? "Négociez le montant puis bloquez les fonds sous séquestre Stripe Connect (assurance 1 500 € incluse)."
                        : c.stage === "discussion" && isOfferProposed
                          ? "Offre validée : bloquez les fonds sous séquestre Stripe Connect (assurance 1 500 € incluse)."
                          : c.stage === "secured"
                            ? c.myRole === "traveler"
                              ? "Présentez votre CNI, inspectez le colis puis scannez le QR de l'expéditeur."
                              : "Préparez le colis avec le scellé STEB et présentez votre QR / PIN au voyageur."
                            : c.stage === "collected"
                              ? "Colis en transit : vérifiez l'identité du destinataire et confirmez la livraison par PIN ou scan QR."
                              : "Mission livrée · Fonds libérés sur le compte du voyageur."}
                  </p>
                </div>
              </div>

              {c.resolution ? (
                <button
                  type="button"
                  onClick={() => setTracking(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-bold transition-all whitespace-nowrap shrink-0"
                >
                  <FileCheck2 size={14} />
                  <span>Voir le certificat & les preuves</span>
                </button>
              ) : (
                <div className="w-full sm:w-auto flex flex-wrap items-center justify-end gap-2 shrink-0">
                  {c.stage === "discussion" && editingOffer ? (
                    <form
                      onSubmit={confirmOffer}
                      className="flex flex-wrap items-center gap-2 w-full sm:w-auto"
                    >
                      <label className="inline-flex items-center gap-1 h-9 sm:h-10 px-3 rounded-xl border border-indigo-500 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus-within:ring-2 focus-within:ring-indigo-500/20">
                        <input
                          type="number"
                          min={5}
                          step={1}
                          autoFocus
                          aria-label="Montant de l'offre en euros"
                          value={offerInput}
                          onChange={(e) => setOfferInput(e.target.value)}
                          className="w-20 bg-transparent text-xs font-extrabold outline-none tabular-nums"
                        />
                        <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400">
                          €
                        </span>
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 h-9 sm:h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap"
                      >
                        <Check size={14} />
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOffer(false)}
                        className="h-9 sm:h-10 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 text-xs font-semibold"
                      >
                        Annuler
                      </button>
                    </form>
                  ) : c.stage === "discussion" && !isOfferProposed ? (
                    <>
                      <button
                        type="button"
                        onClick={openOfferEditor}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all whitespace-nowrap"
                      >
                        <span>Faire une offre</span>
                        <ArrowRight size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={secureAgreement}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-100 text-xs font-bold transition-all whitespace-nowrap"
                      >
                        <LockKeyhole
                          size={14}
                          className="text-emerald-600 dark:text-emerald-400"
                        />
                        <span>Séquestrer les fonds</span>
                      </button>
                    </>
                  ) : null}

                  {c.stage === "discussion" &&
                    isOfferProposed &&
                    !editingOffer && (
                      <>
                        <button
                          type="button"
                          onClick={openOfferEditor}
                          className="h-9 sm:h-10 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-semibold transition-all whitespace-nowrap"
                        >
                          Modifier l’offre
                        </button>
                        <button
                          type="button"
                          onClick={secureAgreement}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all whitespace-nowrap"
                        >
                          <LockKeyhole size={14} />
                          <span>Séquestrer les fonds</span>
                        </button>
                      </>
                    )}

                  {c.stage === "secured" && (
                    <button
                      type="button"
                      onClick={() => {
                        confetti.reset();
                        onNotice("");
                        setDelivery(true);
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all whitespace-nowrap"
                    >
                      <Camera size={14} />
                      <span>Organiser la remise 1/2 (QR & Photo)</span>
                    </button>
                  )}

                  {c.stage === "collected" && (
                    <button
                      type="button"
                      onClick={() => {
                        confetti.reset();
                        onNotice("");
                        setDelivery(true);
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all whitespace-nowrap"
                    >
                      <KeyRound size={14} />
                      <span>Confirmer la livraison (PIN / QR)</span>
                    </button>
                  )}

                  {c.stage === "delivered" && (
                    <button
                      type="button"
                      onClick={() => setTracking(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition-all whitespace-nowrap"
                    >
                      <Check size={14} strokeWidth={2.5} />
                      <span>Voir le certificat & les preuves</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            className="message-feed"
            ref={feed}
            role="log"
            aria-label={`Conversation avec ${c.name}`}
            aria-live="polite"
          >
            <div className="chat-safety-note rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 mb-2 items-center">
              <ShieldCheck
                size={15}
                className="text-emerald-600 dark:text-emerald-400 shrink-0"
              />
              <p className="text-[10px] sm:text-xs leading-snug text-neutral-700 dark:text-neutral-300">
                <span className="sm:hidden">
                  Échanges protégés · Ne partagez le code PIN qu&apos;à la
                  remise.
                </span>
                <span className="hidden sm:inline">
                  Gardez vos échanges et paiements ici. Ne partagez jamais votre
                  code PIN 4 chiffres avant la remise effective.
                </span>
              </p>
            </div>
            <p className="chat-date">Votre échange à propos de cette annonce</p>

            {c.messages.map((m, i) => {
              if (m.system || m.eventType) {
                const { Icon, badgeClass } = getSystemEventVisual(m.eventType);
                return (
                  <div
                    key={m.id}
                    className="my-3 flex justify-center"
                    role="status"
                  >
                    <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3.5 py-2.5 shadow-xs space-y-2">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${badgeClass}`}
                        >
                          <Icon size={14} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                            {m.text}
                          </p>
                          {(m.meta?.amount !== undefined ||
                            m.meta?.sealNumber ||
                            m.meta?.place) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {m.meta.amount !== undefined && (
                                <span className="inline-flex items-center text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                  {euro(m.meta.amount)}
                                </span>
                              )}
                              {m.meta.sealNumber && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                                  <ShieldCheck size={10} aria-hidden="true" />
                                  Scellé {m.meta.sealNumber}
                                </span>
                              )}
                              {m.meta.place && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                                  <MapPin size={10} aria-hidden="true" />
                                  {m.meta.place}
                                </span>
                              )}
                            </div>
                          )}
                          {m.meta?.photo && (
                            <img
                              src={m.meta.photo}
                              alt="Preuve photo de remise"
                              className="mt-1.5 h-24 w-32 rounded-xl object-cover border border-neutral-200 dark:border-neutral-700"
                            />
                          )}
                        </div>
                        <time className="shrink-0 text-[10px] font-medium text-neutral-400 dark:text-neutral-500 tabular-nums">
                          {m.time}
                        </time>
                      </div>
                    </div>
                  </div>
                );
              }

              const pin = m.qr && m.text.includes(":")
                ? m.text.split(":").pop()?.trim() || ""
                : "";
              const isPinRevealed = Boolean(revealedPins[m.id]);

              return (
                <div key={m.id} className={`message ${m.mine ? "mine" : ""}`}>
                  <div>
                    {m.audio && (
                      <AudioMessagePlayer
                        url={m.audio.url}
                        duration={m.audio.duration}
                        mine={m.mine}
                        transcription={
                          m.audio.transcription ??
                          (m.audio.duration === 14
                            ? bundledVoiceTranscriptions[m.audio.url ?? ""]
                            : undefined)
                        }
                        transcriptionStatus={m.audio.transcriptionStatus}
                      />
                    )}
                    {m.qr ? (
                      <div className="handover-pass-card rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4">
                        <div className="handover-pass-header">
                          <ShieldCheck
                            size={16}
                            className="text-emerald-600 dark:text-emerald-400"
                          />
                          <span>Pass de Remise Certifié BagVoyage</span>
                        </div>
                        <div className="handover-qr-container">
                          <QrImage value={m.qr} />
                        </div>
                        {pin ? (
                          <div className="handover-pin-display tabular-nums w-full">
                            <span className="handover-pin-label">
                              Code PIN 4 chiffres à usage unique :
                            </span>
                            <div className="flex flex-wrap items-center justify-center gap-2 mt-1.5">
                              <code className="handover-pin-code tabular-nums">
                                {isPinRevealed ? pin : "• • • •"}
                              </code>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                              <button
                                type="button"
                                aria-expanded={isPinRevealed}
                                aria-label={
                                  isPinRevealed
                                    ? "Masquer le code PIN"
                                    : "Afficher le PIN"
                                }
                                onClick={() =>
                                  setRevealedPins((prev) => ({
                                    ...prev,
                                    [m.id]: !prev[m.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-semibold transition-colors"
                              >
                                {isPinRevealed ? (
                                  <>
                                    <EyeOff size={13} aria-hidden="true" />
                                    <span>Masquer le PIN</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye size={13} aria-hidden="true" />
                                    <span>Afficher le PIN</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (navigator.clipboard) {
                                    navigator.clipboard.writeText(pin).then(() => {
                                      setCopiedPin(pin);
                                      setTimeout(() => setCopiedPin(null), 2000);
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-semibold transition-colors"
                                title="Copier le PIN"
                                aria-label="Copier le PIN"
                              >
                                {copiedPin === pin ? (
                                  <>
                                    <Check
                                      size={13}
                                      className="text-emerald-600 dark:text-emerald-400"
                                      aria-hidden="true"
                                    />
                                    <span>Copié</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={13} aria-hidden="true" />
                                    <span>Copier le PIN</span>
                                  </>
                                )}
                              </button>
                            </div>
                            {copiedPin === pin && (
                              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block mt-1">
                                Code copié dans le presse-papier !
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="handover-note">{m.text}</p>
                        )}
                      </div>
                    ) : (
                      <p>
                        {m.official && (
                          <strong className="official-badge">
                            Support Officiel BagVoyage
                          </strong>
                        )}
                        {m.text}
                      </p>
                    )}
                  </div>
                  <small className="tabular-nums">
                    {m.time}
                    {m.mine &&
                      (i === c.messages.length - 1 &&
                      !pendingReplies.includes(c.id) ? (
                        <span title="Transmis" className="inline-flex">
                          <Check size={12} />
                        </span>
                      ) : (
                        <span title="Reçu et lu" className="inline-flex">
                          <CheckCheck size={13} />
                        </span>
                      ))}
                  </small>
                </div>
              );
            })}
          </div>

          <footer className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
            {pendingReplies.includes(c.id) && (
              <p className="typing-indicator" role="status">
                {c.name} écrit…
              </p>
            )}
            <div
              className="quick-replies"
              role="group"
              aria-label="Réponses rapides"
            >
              {quickReplies.map((reply) => (
                <button type="button" key={reply} onClick={() => send(reply)}>
                  {reply}
                </button>
              ))}
            </div>
            {hasOffPlatformRisk && (
              <div className="antifraud-warning rounded-2xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/30 p-3">
                <ShieldCheck
                  size={18}
                  className="text-amber-700 dark:text-amber-400"
                  aria-hidden="true"
                />
                <p
                  role="alert"
                  className="tabular-nums text-amber-900 dark:text-amber-200"
                >
                  Bouclier Séquestre BagVoyage : Ne communiquez pas hors
                  plateforme afin de garantir le séquestre et l’assurance de 1
                  500 €.
                </p>
                <button
                  type="button"
                  onClick={secureAgreement}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-3.5 py-2 font-bold text-xs"
                >
                  Séquestrer les fonds
                </button>
              </div>
            )}
            {recording && (
              <div
                className="voice-recorder rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4"
                role="region"
                aria-label="Enregistrement de note vocale"
              >
                <div className="voice-recording-status tabular-nums">
                  <span className="voice-recording-dot" aria-hidden="true" />
                  <strong>Note vocale</strong>
                  <time aria-label="Durée de capture">
                    {voiceTime(recordedSeconds)}
                  </time>
                </div>
                <svg
                  className="recording-wave"
                  viewBox="0 0 144 40"
                  aria-hidden="true"
                >
                  {voiceWave.map((height, index) => (
                    <rect
                      key={index}
                      x={index * 6}
                      y={(40 - height) / 2}
                      width="3"
                      height={height}
                      rx="1.5"
                      style={{ animationDelay: `${index * 45}ms` }}
                    />
                  ))}
                </svg>
                <p className="tabular-nums">
                  Enregistrement audio chiffré · Note vocale de 14 s prête à
                  l&apos;envoi.
                </p>
                <div className="voice-recorder-actions">
                  <button type="button" onClick={stopRecording}>
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={sendVoice}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                    Envoyer la note vocale
                  </button>
                </div>
              </div>
            )}
            <form
              className="message-composer"
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              <button
                ref={microphone}
                type="button"
                className="voice-microphone h-10 w-10 rounded-xl shrink-0 inline-flex items-center justify-center"
                aria-label="Enregistrer une note vocale"
                aria-expanded={recording}
                onClick={() => {
                  setRecordedSeconds(0);
                  setRecording((current) => !current);
                }}
              >
                <Mic size={18} />
              </button>
              <div className="relative flex-1 min-w-0">
                <MessageCircle
                  size={15}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500"
                />
                <input
                  aria-label={`Message à ${c.name}`}
                  placeholder="Votre message…"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950/70 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
              </div>
              <button
                type="submit"
                aria-label="Envoyer le message"
                disabled={!draft.trim()}
                className="composer-send-btn h-10 w-10 rounded-xl shrink-0 inline-flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
              >
                <ArrowUp size={18} />
              </button>
            </form>
            <p className="demo-note hidden sm:flex">
              <Info size={12} />
              Chiffrement de bout en bout AES-256 · Séquestre bancaire garanti
              par Stripe Connect.
            </p>
          </footer>
        </div>
      ) : (
        <div className="chat-placeholder bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl m-4 p-8">
          <MessageCircle size={40} />
          <h2>Vos échanges, au même endroit.</h2>
          <p>Sélectionnez une conversation pour la retrouver.</p>
        </div>
      )}

      {tracking && c && (
        <OrderTracking conversation={c} onClose={() => setTracking(false)} />
      )}
      {delay && c && (
        <FlightDelayDialog
          conversation={c}
          onUpdate={onUpdate}
          onClose={() => setDelay(false)}
        />
      )}
      {delivery && c && !c.resolution && (
        <DeliveryModal
          conversation={c}
          onUpdate={onUpdate}
          onClose={() => setDelivery(false)}
        />
      )}
    </section>
  );
}
