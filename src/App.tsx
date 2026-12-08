import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CirclePlus,
  Plane,
  ShieldCheck,
} from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { RadarMovement } from "./services/flightFerryRadarApi";
import {
  requests as initialRequests,
  trips as initialTrips,
  euro,
  type PurchaseRequest,
} from "./data/marketplace";
import { FreightItem } from "./types";
import { useProductionStore } from "./hooks/useProductionStore";
import { saveRecords, saveRecord, getRecord } from "./services/productionDb";
import {
  apiFetchNotifications,
  apiMarkNotificationsRead,
  apiSendChatMessage,
  checkBackendAvailable,
  fetchRemoteState,
  mergeById,
  pushCollectionItems,
} from "./utils/apiSync";
import { useStoredState } from "./hooks/useStoredState";
import { WalletView } from "./components/marketplace/WalletView";
import {
  mapBackendNotification,
  NotificationsDrawer,
  type AppNotificationItem,
  type NotificationTarget,
} from "./components/marketplace/NotificationsDrawer";
import {
  money,
  walletBalances,
  walletTransactions,
  type WalletTransaction,
} from "./data/wallet";
import { ShopAndGoPlatform } from "./components/ShopAndGo/ShopAndGoPlatform";
import { BagAndGoPlatform } from "./components/BagAndGo/BagAndGoPlatform";
import { MULTI_MODAL_SAMPLE_TRIPS, VoyageurPlatform } from "./components/Voyageur/VoyageurPlatform";
import { RequestDetails, TripDetails } from "./components/marketplace/Details";
import { Profile, Intention } from "./components/marketplace/Profile";
import { Publish } from "./components/marketplace/Publish";
import {
  ChatMessage,
  Conversation,
  ConversationData,
  createMessage,
} from "./components/marketplace/Conversation";
import type { HandoverRecord } from "./components/marketplace/handover";
import {
  CurrencyConverterModal,
} from "./components/CurrencyConverter/CurrencyConverterModal";
import { Dialog } from "./components/marketplace/Dialog";
import { AuthModal } from "./components/Auth/AuthModal";
import { KycDocumentsModal } from "./components/Auth/KycDocumentsModal";
import { HowItWorksModal } from "./components/Modals/HowItWorksModal";
import {
  createCodes,
  initialConversations,
} from "./data/conversations";
import "./marketplace.css";
import "./finance.css";
import "./expansion.css";
import "./world.css";
import { MarketplaceHeader } from "./components/MarketplaceHeader";
import { type MatchedOpportunity } from "./services/flightArbitrageApi";
import { prepareArbitrageDeal } from "./services/arbitrageBooking";
import { localActorId } from "./services/uploads";
import { localAdminEnabled } from "./services/adminOperations";
import { LanguageProvider } from "./context/LanguageContext";
import { ThemeProvider } from "./context/ThemeContext";
import { LiveRadarModal } from "./components/logistics/LiveRadarModal";
import { TrustVerificationModal } from "./components/Trust/TrustVerificationModal";
import { BottomNavBar } from "./components/Navigation/BottomNavBar";
import { BoardingPassScannerModal } from "./components/logistics/BoardingPassScannerModal";
import { DigitalCargoPassModal } from "./components/logistics/DigitalCargoPassModal";
import { OfflineHandoverModal } from "./components/logistics/OfflineHandoverModal";
import { VoyageurDashboard } from "./components/Dashboards/VoyageurDashboard";
import { ExpediteurDashboard } from "./components/Dashboards/ExpediteurDashboard";
import { CarrierDashboard } from "./components/Dashboards/CarrierDashboard";
import { DepartureInspectionModal } from "./components/Modals/DepartureInspectionModal";
import { ProofUploadModal } from "./components/Modals/ProofUploadModal";
import { GpsTrackingModal } from "./components/Modals/GpsTrackingModal";
import { PinDeliveryModal } from "./components/Modals/PinDeliveryModal";
import { products } from "./data/mockData";
const safeLazy = <T,>(loader: () => Promise<T>): Promise<T> =>
  loader().catch((err) => {
    const key = "bv-chunk-reload";
    if (typeof window !== "undefined" && !sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      window.location.reload();
    }
    throw err;
  });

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

type SharedHandoverRecord = HandoverRecord & {
  photoSha256?: string;
  sealNumber?: string;
  checklist?: {
    idChecked: boolean;
    contentChecked: boolean;
    sealIntact: boolean;
  };
};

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

interface OpenChatMeta {
  myRole?: "sender" | "traveler";
  senderName?: string;
  travelerName?: string;
  origin?: string;
  destination?: string;
}

const STAGE_ORDER: Record<ConversationData["stage"], number> = {
  discussion: 0,
  secured: 1,
  collected: 2,
  delivered: 3,
};

function mergeChatMessages(
  localMsgs: SharedChatMessage[] = [],
  remoteMsgs: SharedChatMessage[] = [],
): SharedChatMessage[] {
  const byId = new Map<string, SharedChatMessage>();
  for (const m of localMsgs) {
    if (m?.id) byId.set(m.id, m);
  }
  for (const rm of remoteMsgs) {
    if (rm?.id && !byId.has(rm.id)) {
      byId.set(rm.id, rm);
    }
  }
  return Array.from(byId.values());
}

function mergeHandoverLists(
  localHandovers?: SharedHandoverRecord[],
  remoteHandovers?: SharedHandoverRecord[],
): SharedHandoverRecord[] | undefined {
  const local = localHandovers || [];
  const remote = remoteHandovers || [];
  if (!local.length && !remote.length) return undefined;

  const result: SharedHandoverRecord[] = [];
  const seenKeys = new Set<string>();

  const toKey = (h: SharedHandoverRecord & { id?: string; type?: string; verifiedAt?: string }) =>
    h.id || `${h.stage || h.type || ""}:${h.at || h.verifiedAt || ""}:${h.method || ""}`;

  for (const h of local) {
    const k = toKey(h);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      result.push(h);
    }
  }

  for (const raw of remote) {
    const r = raw as SharedHandoverRecord & { id?: string; type?: "pickup" | "delivery"; verifiedAt?: string };
    const normalized: SharedHandoverRecord = {
      ...r,
      stage: r.stage ?? r.type ?? "pickup",
      at: r.at ?? r.verifiedAt ?? new Date().toISOString(),
      method: r.method ?? "pin",
    };
    const k = toKey(r);
    if (seenKeys.has(k)) continue;
    // Skip redundant server PIN stub if local already holds a full PIN handover for the same stage
    if (
      r.id?.startsWith("hnd_") &&
      result.some((existing) => existing.stage === normalized.stage && existing.method === "pin")
    ) {
      continue;
    }
    seenKeys.add(k);
    result.push(normalized);
  }

  return result.length ? result : undefined;
}

function mergeRemoteConversations(
  current: ConversationData[],
  remoteList: ConversationData[],
): ConversationData[] {
  if (!remoteList.length) return current;
  const remoteById = new Map<string, SharedConversation>();
  for (const r of remoteList) {
    if (r?.id) remoteById.set(r.id, r as SharedConversation);
  }

  const seenIds = new Set<string>();
  const merged: ConversationData[] = current.map((rawLocal) => {
    const local = rawLocal as SharedConversation;
    seenIds.add(local.id);
    const remote = remoteById.get(local.id);
    if (!remote) return local;

    const localNewer =
      Boolean(local.lastUpdatedAt) &&
      (!remote.lastUpdatedAt || local.lastUpdatedAt! > remote.lastUpdatedAt);

    const nextStage =
      STAGE_ORDER[remote.stage] >= STAGE_ORDER[local.stage]
        ? remote.stage
        : local.stage;

    const nextMessages = mergeChatMessages(local.messages, remote.messages);
    const nextHandovers = mergeHandoverLists(local.handovers, remote.handovers);

    const nextConv: SharedConversation = {
      ...local,
      stage: nextStage,
      messages: nextMessages,
      handovers: nextHandovers,
      sealNumber: localNewer
        ? local.sealNumber ?? remote.sealNumber
        : remote.sealNumber ?? local.sealNumber,
      amount: localNewer
        ? (local.amount ?? remote.amount)
        : (remote.amount ?? local.amount),
      offerProposed: Boolean(local.offerProposed || remote.offerProposed),
      myRole: local.myRole ?? remote.myRole,
      senderName: local.senderName ?? remote.senderName,
      travelerName: local.travelerName ?? remote.travelerName,
      origin: local.origin ?? remote.origin,
      destination: local.destination ?? remote.destination,
      securedAt: local.securedAt ?? remote.securedAt,
      resolution: remote.resolution ?? local.resolution,
      dispute: remote.dispute ?? local.dispute,
      ratings: remote.ratings?.length ? remote.ratings : local.ratings,
      delays: remote.delays?.length ? remote.delays : local.delays,
      lastUpdatedAt:
        remote.lastUpdatedAt && (!local.lastUpdatedAt || remote.lastUpdatedAt > local.lastUpdatedAt)
          ? remote.lastUpdatedAt
          : local.lastUpdatedAt,
    };
    return nextConv;
  });

  for (const r of remoteList) {
    if (r?.id && !seenIds.has(r.id)) {
      seenIds.add(r.id);
      merged.push(r);
    }
  }

  return JSON.stringify(merged) === JSON.stringify(current) ? current : merged;
}

const AwwwardsLanding = lazy(() =>
  safeLazy(() =>
    import("./components/LandingPage/AwwwardsLanding").then((module) => ({
      default: module.AwwwardsLanding,
    })),
  ),
);
const HowItWorksPage = lazy(() =>
  import("./components/Pages/HowItWorksPage").then((m) => ({
    default: m.HowItWorksPage,
  })),
);
const PricingPage = lazy(() =>
  import("./components/Pages/PricingPage").then((m) => ({
    default: m.PricingPage,
  })),
);
const TrustPage = lazy(() =>
  import("./components/Pages/TrustPage").then((m) => ({
    default: m.TrustPage,
  })),
);
const FaqPage = lazy(() =>
  import("./components/Pages/FaqPage").then((m) => ({
    default: m.FaqPage,
  })),
);
const AdminDashboard = lazy(() =>
  import("./components/Admin/AdminDashboard").then((module) => ({
    default: module.AdminDashboard,
  })),
);
const ProOnboardingModal = lazy(() =>
  import("./components/Modals/ProOnboardingModal").then((module) => ({
    default: module.ProOnboardingModal,
  })),
);
const TicketScannerModal = lazy(() =>
  import("./components/Modals/TicketScannerModal").then((m) => ({
    default: m.TicketScannerModal,
  })),
);
const InteractiveRadarPage = lazy(() =>
  import("./components/Radar/InteractiveRadarPage").then((m) => ({
    default: m.InteractiveRadarPage,
  })),
);
const LoginPage = lazy(() =>
  import("./components/Auth/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import("./components/Auth/RegisterPage").then((m) => ({
    default: m.RegisterPage,
  })),
);
const TrackingPage = lazy(() =>
  import("./components/marketplace/TrackingPage").then((m) => ({
    default: m.TrackingPage,
  })),
);
const SmartFlightArbitrage = lazy(() =>
  import("./components/SmartFlightArbitrage").then((m) => ({
    default: m.SmartFlightArbitrage,
  })),
);

function routeFromLocation() {
  const hash = window.location.hash.slice(1);
  if (hash) {
    if (hash === "app") return "explore";
    if (hash === "voyageur") return "voyageur";
    if (hash === "shopandgo" || hash === "shop-and-go") return "shopandgo";
    if (hash === "bagandgo" || hash === "bag-and-go") return "bagandgo";
    if (hash === "how-it-works" || hash === "comment-ca-marche") return "how-it-works";
    if (hash === "pricing" || hash === "tarifs") return "pricing";
    if (hash === "trust" || hash === "securite") return "trust";
    if (hash === "faq") return "faq";
    return hash;
  }
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/app" || pathname === "/explore") return "explore";
  if (pathname === "/voyageur") return "voyageur";
  if (pathname === "/shopandgo" || pathname === "/shop-and-go") return "shopandgo";
  if (pathname === "/bagandgo" || pathname === "/bag-and-go") return "bagandgo";
  if (pathname === "/messages") return "messages";
  if (pathname === "/tracking") return "tracking";
  if (pathname === "/wallet") return "wallet";
  if (pathname === "/radar" || pathname.startsWith("/radar/")) return pathname.slice(1);
  if (pathname === "/profile") return "profile";
  if (pathname === "/login") return "login";
  if (pathname === "/register") return "register";
  if (pathname === "/arbitrage" || pathname.startsWith("/arbitrage/")) return pathname.slice(1);
  if (pathname === "/admin") return "admin";
  if (pathname === "/download") return "download";
  if (pathname.includes("/comment-ca-marche") || pathname.includes("/how-it-works")) return "how-it-works";
  if (pathname.includes("/tarifs") || pathname.includes("/pricing")) return "pricing";
  if (pathname.includes("/securite") || pathname.includes("/trust")) return "trust";
  if (pathname.includes("/faq")) return "faq";
  if (pathname === "/" || /\/landing$/.test(pathname)) return "landing";
  return "explore";
}

function Marketplace() {
  const { user, logout, activePlatform, setActivePlatform, isKycVerified } = useAuth();
  const [anonymousId] = useState(localActorId);
  const actorId = user?.id || anonymousId;
  const [proOnboarding, setProOnboarding] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [iataScannerOpen, setIataScannerOpen] = useState(false);
  const [cargoPassOpen, setCargoPassOpen] = useState(false);
  const [offlineHandoverOpen, setOfflineHandoverOpen] = useState(false);
  const [voyageurDashboardOpen, setVoyageurDashboardOpen] = useState(false);
  const [expediteurDashboardOpen, setExpediteurDashboardOpen] = useState(false);
  const [carrierDashboardOpen, setCarrierDashboardOpen] = useState(false);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const [proofUploadOpen, setProofUploadOpen] = useState(false);
  const [gpsTrackingOpen, setGpsTrackingOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [howItWorksModalOpen, setHowItWorksModalOpen] = useState(false);

  useEffect(() => {
    const handleOpenHowItWorks = () => setHowItWorksModalOpen(true);
    window.addEventListener("bv:open-how-it-works", handleOpenHowItWorks);
    return () => window.removeEventListener("bv:open-how-it-works", handleOpenHowItWorks);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const [publishKind, setPublishKind] = useState<
    "requests" | "trips" | "parcel" | undefined
  >();
  const [route, setRoute] = useState(routeFromLocation);
  const previousRoute = useRef(route);
  const [mode, setMode] = useState<"requests" | "trips">("requests");
  const [requests, setRequests, requestsReady, requestsError, retryRequests] =
    useProductionStore("purchase_requests", "bv-requests-v2", initialRequests);
  const [trips, setTrips, tripsReady, tripsError, retryTrips] =
    useProductionStore("trips", "bv-trips-v2", initialTrips);
  const arbitrageRequests = useMemo(
    () => requests.filter(request => request.ownerId !== actorId),
    [requests, actorId],
  );
  const [autoAccept, setAutoAccept] = useStoredState(
    "bv-auto-accept-v2",
    false,
  );
  const [intentions, setIntentions] = useStoredState<Intention[]>(
    "bv-intentions-v2",
    ["request"],
  );
  const [
    conversations,
    setConversations,
    conversationsReady,
    conversationsError,
    retryConversations,
  ] = useProductionStore(
    "conversations",
    "bv-conversations-v2",
    initialConversations,
  );
  const [ledger, setLedger, walletReady, walletError, retryWallet] =
    useProductionStore("wallet_transactions", "bv-wallet-ledger-v2", []);

  const transfers = ledger.filter(
    (tx) => tx.status === "Virement" && !tx.id.startsWith("EP-"),
  );
  const setTransfers = (
    update: (current: WalletTransaction[]) => WalletTransaction[],
  ) => {
    setLedger((current) => [
      ...current.filter(
        (tx) => tx.status !== "Virement" || tx.id.startsWith("EP-"),
      ),
      ...update(
        current.filter(
          (tx) => tx.status === "Virement" && !tx.id.startsWith("EP-"),
        ),
      ),
    ]);
  };
  const [readNotifications, setReadNotifications] = useStoredState<string[]>(
    "ep-notifications-read-v1",
    [],
  );
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [radarOpen, setRadarOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const transactions = [...ledger].sort((a, b) => b.at.localeCompare(a.at));
  const storageReady =
    requestsReady && tripsReady && conversationsReady && walletReady;
  const storageError =
    requestsError || tripsError || conversationsError || walletError;
  useEffect(() => {
    if (!storageReady) return;
    const derived = walletTransactions(conversations, [], user?.role);
    setLedger((current) => {
      const changed = derived.some(
        (tx) =>
          !current.some(
            (stored) =>
              stored.id === tx.id &&
              stored.status === tx.status &&
              stored.cents === tx.cents &&
              stored.at === tx.at,
          ),
      );
      return changed
        ? [
            ...current.filter((tx) => !derived.some((row) => row.id === tx.id)),
            ...derived,
          ]
        : current;
    });
    void saveRecords(
      "orders",
      conversations
        .filter((c) => c.stage !== "discussion")
        .map((c) => ({
          id: c.id,
          conversationId: c.id,
          status: c.stage,
          updatedAt:
            c.handovers?.[c.handovers.length - 1]?.at ||
            c.securedAt ||
            new Date().toISOString(),
        })),
    ).catch(() => setPersistenceError("La sauvegarde des commandes a échoué."));
  }, [conversations, storageReady, setLedger, user?.role]);
  useEffect(() => {
    if (!walletReady) return;
    try {
      localStorage.setItem("ep-wallet-transfers-v1", JSON.stringify(transfers));
    } catch {
      /* Compatibility cache only. */
    }
  }, [ledger, walletReady]);
  const [persistenceError, setPersistenceError] = useState("");
  useEffect(() => {
    if (!user) return;
    void (async () => {
      if (!(await getRecord("users", user.id))) await saveRecord("users", user);
      if (!(await getRecord("kyc_records", user.id)))
        await saveRecord("kyc_records", {
          id: user.id,
          userId: user.id,
          status: user.kycStatus,
          updatedAt: new Date().toISOString(),
        });
    })().catch(() => setPersistenceError("La sauvegarde du profil a échoué."));
  }, [user]);

  // Synchronisation transparente avec le serveur BagVoyage (SQLite sur mini-server-1)
  const remoteHydratedRef = useRef(false);
  useEffect(() => {
    if (!storageReady || remoteHydratedRef.current) return;
    remoteHydratedRef.current = true;
    void fetchRemoteState().then((remote) => {
      if (!remote) return;
      if (remote.trips.length) setTrips((cur) => mergeById(remote.trips, cur));
      if (remote.requests.length) setRequests((cur) => mergeById(remote.requests, cur));
      if (remote.conversations.length)
        setConversations((cur) => mergeById(remote.conversations, cur));
    });
  }, [storageReady, setTrips, setRequests, setConversations]);

  useEffect(() => {
    if (!storageReady || !remoteHydratedRef.current) return;
    const t = window.setTimeout(() => {
      void pushCollectionItems("trips", trips);
      void pushCollectionItems("requests", requests);
      void pushCollectionItems("conversations", conversations);
    }, 600);
    return () => window.clearTimeout(t);
  }, [trips, requests, conversations, storageReady]);

  // Synchronisation live des conversations actives (Messages / Suivi)
  useEffect(() => {
    if (!storageReady || (route !== "messages" && route !== "tracking")) return;
    if (!remoteHydratedRef.current) return;

    let cancelled = false;
    const intervalId = window.setInterval(() => {
      void fetchRemoteState().then((remote) => {
        if (cancelled || !remote?.conversations?.length) return;
        setConversations((current) =>
          mergeRemoteConversations(current, remote.conversations),
        );
      });
    }, 6000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [storageReady, route, setConversations]);
  const balance = walletBalances(transactions);
  const [backendNotifications, setBackendNotifications] = useState<AppNotificationItem[]>([]);
  useEffect(() => {
    if (!user) {
      setBackendNotifications([]);
      return;
    }
    let cancelled = false;
    void apiFetchNotifications()
      .then((res) => {
        if (!cancelled && Array.isArray(res.notifications)) {
          setBackendNotifications(res.notifications.map(mapBackendNotification));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.kycStatus, notificationsOpen]);

  const liveNotifications = useMemo<AppNotificationItem[]>(() => {
    const items = [...backendNotifications];
    if (user && user.kycStatus !== "verified" && !items.some((n) => n.category.toLowerCase().includes("kyc"))) {
      items.push({
        id: `kyc-status-${user.id}`,
        category: "Identité & sécurité",
        title:
          user.kycStatus === "pending"
            ? "Vérification d’identité KYC en cours de contrôle"
            : "Complétez votre vérification d’identité (KYC)",
        detail:
          user.kycStatus === "pending"
            ? "Vos justificatifs ont bien été transmis et sont en attente de validation."
            : "Ajoutez votre pièce d’identité et votre selfie pour activer les transports et retraits.",
        action: "Voir mon profil",
        target: "profile",
        Icon: ShieldCheck,
        time: "Maintenant",
        tone: "identity",
      });
    }
    return items;
  }, [backendNotifications, user]);

  const unreadCount = liveNotifications.filter(
    (item) => !item.read && !readNotifications.includes(item.id),
  ).length;
  const readNotification = (id: string) => {
    setReadNotifications((current) =>
      current.includes(id) ? current : [...current, id],
    );
    if (user) {
      void apiMarkNotificationsRead({ ids: [id] }).catch(() => undefined);
    }
  };
  const [pendingReplies] = useState<string[]>([]);
  const sendMessage = (id: string, text: string, qr?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const msg = createMessage(trimmed, true, qr);
    setConversations((current) =>
      current.map((c) =>
        c.id === id
          ? {
              ...c,
              messages: [...c.messages, msg],
            }
          : c,
      ),
    );
    void checkBackendAvailable()
      .then((ok) => {
        if (ok) return apiSendChatMessage(id, msg);
        return undefined;
      })
      .catch(() => undefined);
  };
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [publish, setPublish] = useState(false);
  const [radarBooking, setRadarBooking] = useState<RadarMovement>();
  const [scanner, setScanner] = useState(false);
  const [auth, setAuth] = useState<"email" | "apple" | "register" | null>(null);
  const [preview, setPreview] = useState(false);
  const [deal, setDeal] = useState<MatchedOpportunity | null>(null);
  const [dealError, setDealError] = useState("");
  const [dealPending, setDealPending] = useState(false);
  const [notice, setNotice] = useState("");
  const sampleTripsFlat = useMemo(
    () => Object.values(MULTI_MODAL_SAMPLE_TRIPS).flat(),
    [],
  );
  const sampleRequestsFlat = useMemo<PurchaseRequest[]>(
    () =>
      products.map((p) => ({
        id: p.id,
        title: p.name,
        origin: p.originCity || "Paris (CDG)",
        destination: p.destination || "Alger (ALG)",
        date: p.deliveryPeriod || new Date().toISOString().slice(0, 10),
        budget: Math.round(p.price + (p.gain || 25) + 10),
        reward: p.gain || 25,
        serviceGross: p.price,
        platformFee: 10,
        image: p.image,
        buyer: "Client Boutique Vérifié",
        buyerAvatar: "/images/portraits/photo-1534528741775-53994a69daeb.jpg",
        specifications: `Articles: 1x ${p.name} · Boutique: ${p.originStore} · Franchise Duty-Free appliquée · Reçu fiscal garanti`,
        location: `${p.originCity || "Paris"} → ${p.destination || "Alger"}`,
        kind: "shopping",
        status: "available",
        flexibility: "deadline",
        declaredValue: p.price,
        declaredCurrency: "EUR",
      })),
    [],
  );
  const selectedRequest = route.startsWith("request/")
    ? requests.find((r) => r.id === route.slice(8)) ||
      sampleRequestsFlat.find((r) => r.id === route.slice(8))
    : undefined;
  const selectedTrip = route.startsWith("trip/")
    ? trips.find((t) => t.id === route.slice(5)) ||
      sampleTripsFlat.find((t) => t.id === route.slice(5))
    : undefined;
  const radar = route === "radar" || route.startsWith("radar/");
  const loginPage = route === "login";
  const registerPage = route === "register";
  const tracking = route === "tracking";
  const expansionPage = radar || loginPage || registerPage || tracking;
  const landingSection = ["features", "simulator", "mobile"].includes(route)
    ? route
    : undefined;
  const landing = route === "landing" || route === "download" || !!landingSection;
  const howItWorks = route === "how-it-works";
  const pricing = route === "pricing";
  const trust = route === "trust";
  const faq = route === "faq";
  const isSeoPage = howItWorks || pricing || trust || faq;
  const admin = route === "admin";
  const wallet = route === "wallet";
  const profile = route === "profile";
  const messages = route === "messages";
  const arbitrage = route === "arbitrage" || route.startsWith("arbitrage/");
  const arbitrageRoute = route.split("/")[1];
  const exploring =
    route === "explore" ||
    route === "voyageur" ||
    route === "shopandgo" ||
    route === "bagandgo" ||
    route === "notifications" ||
    route.startsWith("publish/");
  const navigate = (next: string) => {
    window.location.hash = next;
    setRoute(next);
  };
  useEffect(() => {
    if (route === "voyageur" && activePlatform !== "voyageur") {
      setActivePlatform("voyageur");
    } else if (route === "shopandgo" && activePlatform !== "shopandgo") {
      setActivePlatform("shopandgo");
    } else if (route === "bagandgo" && activePlatform !== "bagandgo") {
      setActivePlatform("bagandgo");
    }
  }, [route, activePlatform, setActivePlatform]);
  useEffect(() => {
    const update = () => setRoute(routeFromLocation());
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  useEffect(() => {
    if (route.startsWith("publish/")) {
      const kind = route.split("/")[1];
      if (kind === "parcel") {
        setActivePlatform("bagandgo");
        setPublishKind("parcel");
        setPublish(true);
      } else if (kind === "requests") {
        setActivePlatform("shopandgo");
        setPublishKind("requests");
        setPublish(true);
      } else if (kind === "trips") {
        setActivePlatform("voyageur");
        setPublishKind("trips");
        setPublish(true);
      }
    } else if (previousRoute.current !== route) {
      setPublish(false);
    }
    if (previousRoute.current !== route) {
      setNotificationsOpen(route === "notifications");
    } else if (route === "notifications") {
      setNotificationsOpen(true);
    }
  }, [route, setActivePlatform]);
  useEffect(() => {
    const previous = previousRoute.current;
    previousRoute.current = route;
    if (
      landingSection ||
      route === "download" ||
      (previous === "download" && landing)
    ) return;
    window.scrollTo(0, 0);
    document.getElementById("main-content")?.scrollTo(0, 0);
  }, [route, landing, landingSection]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const updateConversation = (conversation: ConversationData) => {
    const incoming = conversation as SharedConversation;
    let didSchedulePush = false;
    setConversations((current) =>
      current.map((raw) => {
        if (raw.id !== incoming.id) return raw;
        const c = raw as SharedConversation;
        const mergedHandovers = mergeHandoverLists(c.handovers, incoming.handovers);
        const mergedMessages = mergeChatMessages(c.messages, incoming.messages);
        const nextStage = incoming.stage ?? c.stage;
        const nextOfferProposed = incoming.offerProposed ?? c.offerProposed;
        const merged: SharedConversation = {
          ...c,
          ...incoming,
          stage: nextStage,
          amount: incoming.amount ?? c.amount,
          sealNumber: incoming.sealNumber ?? c.sealNumber,
          offerProposed: nextOfferProposed,
          myRole: incoming.myRole ?? c.myRole,
          senderName: incoming.senderName ?? c.senderName,
          travelerName: incoming.travelerName ?? c.travelerName,
          origin: incoming.origin ?? c.origin,
          destination: incoming.destination ?? c.destination,
          lastUpdatedAt: new Date().toISOString(),
          participantIds:
            incoming.participantIds ??
            c.participantIds ??
            (user &&
            c.stage === "discussion" &&
            nextStage === "secured"
              ? [user.id]
              : undefined),
          handovers: mergedHandovers,
          messages: mergedMessages,
        };
        const shouldPushImmediately =
          nextStage !== c.stage ||
          Boolean(nextOfferProposed) !== Boolean(c.offerProposed) ||
          (mergedHandovers?.length ?? 0) !== (c.handovers?.length ?? 0);
        if (shouldPushImmediately && !didSchedulePush) {
          didSchedulePush = true;
          queueMicrotask(() => {
            void pushCollectionItems("conversations", [merged]);
          });
        }
        return merged;
      }),
    );
  };
  const openChat = (
    id: string,
    name: string,
    subject: string,
    amount: number,
    offer = false,
    serviceAmount?: number,
    parcel = false,
    ownerId?: string,
    meta?: OpenChatMeta,
  ) => {
    const offerText = parcel
      ? `Bonjour ${name}, je propose de transporter votre colis : ${subject}. Confirmons son contenu et les points de remise.`
      : `Bonjour ${name}, je propose d’acheter et livrer votre article : ${subject}. Pouvons-nous confirmer sa disponibilité et les modalités ?`;
    setConversations((current) => {
      const existing = current.find((c) => c.id === id) as SharedConversation | undefined;
      if (existing) {
        const needsMetaFill =
          Boolean(meta?.myRole && !existing.myRole) ||
          Boolean(meta?.senderName && !existing.senderName) ||
          Boolean(meta?.travelerName && !existing.travelerName) ||
          Boolean(meta?.origin && !existing.origin) ||
          Boolean(meta?.destination && !existing.destination);
        const shouldAppendOffer =
          offer &&
          !existing.messages.some(
            (m) =>
              m.mine &&
              (m.text.includes("je propose d’acheter et livrer") ||
                m.text.includes("je propose de transporter")),
          );
        if (!needsMetaFill && !shouldAppendOffer) return current;
        return current.map((raw) => {
          if (raw.id !== id) return raw;
          const c = raw as SharedConversation;
          const updated: SharedConversation = {
            ...c,
            myRole: c.myRole ?? meta?.myRole,
            senderName: c.senderName ?? meta?.senderName,
            travelerName: c.travelerName ?? meta?.travelerName,
            origin: c.origin ?? meta?.origin,
            destination: c.destination ?? meta?.destination,
            lastUpdatedAt: new Date().toISOString(),
            messages: shouldAppendOffer
              ? [...c.messages, createMessage(offerText)]
              : c.messages,
          };
          return updated;
        });
      }
      const { pickupCode, deliveryCode } = createCodes();
      const created: SharedConversation = {
        id,
        name,
        subject,
        amount,
        serviceAmount,
        participantIds: [
          ...new Set([actorId, ...(ownerId ? [ownerId] : [])]),
        ],
        myRole: meta?.myRole,
        senderName: meta?.senderName,
        travelerName: meta?.travelerName,
        origin: meta?.origin,
        destination: meta?.destination,
        lastUpdatedAt: new Date().toISOString(),
        stage: "discussion",
        pickupCode,
        deliveryCode,
        messages: offer
          ? [createMessage(offerText)]
          : [
              createMessage(
                `Bonjour ! Merci de votre intérêt pour « ${subject} ». Quels sont vos besoins et vos disponibilités ?`,
                false,
              ),
            ],
      };
      return [...current, created];
    });
    setActiveChat(id);
    navigate("messages");
  };
  const addTrip = (t: FreightItem) => {
    setTrips((current) => [t, ...current]);
    setMode("trips");
    navigate("explore");
    setNotice("Votre trajet a été publié.");
  };
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share)
        await navigator.share({
          title: selectedRequest?.title || selectedTrip?.title,
          url,
        });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Lien copié dans le presse-papiers.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setNotice(
          "Le partage est indisponible. Vous pouvez copier l’adresse de cette page.",
        );
    }
  };
  const openArbitrage = (routeId?: string) =>
    navigate(routeId ? `arbitrage/${routeId}` : "arbitrage");
  const reserveArbitrage = async (selected: MatchedOpportunity) => {
    const prepared = await prepareArbitrageDeal(selected, actorId);
    setConversations(current => [
      ...current.filter(conversation => !prepared.some(item => item.id === conversation.id)),
      ...prepared,
    ]);
    setActiveChat(prepared[0].id);
    setDeal(null);
    navigate("messages");
    setNotice(`${prepared.length} discussion${prepared.length > 1 ? "s" : ""} préparée${prepared.length > 1 ? "s" : ""}. Confirmez chaque mission avant de réserver le billet.`);
  };
  const followNotification = (target: NotificationTarget) => {
    setNotificationsOpen(false);
    if (target === "arbitrage") openArbitrage("mrs-alg");
    else if (target === "profile") navigate("profile");
    else if (target === "tracking") navigate("tracking");
    else if (target === "explore") navigate("explore");
    else if (target === "messages") navigate("messages");
    else navigate("messages");
  };
  if (!storageReady && !landing && !isSeoPage)
    return (
      <main className="storage-loading">
        <ShieldCheck size={32} />
        <h1>BagVoyage</h1>
        <p role={storageError ? "alert" : "status"}>
          {storageError || "Ouverture de votre espace…"}
        </p>
        {storageError && (
          <button
            className="primary-button"
            onClick={() => window.location.reload()}
          >
            Réessayer
          </button>
        )}
      </main>
    );
  return (
    <div className={`marketplace${landing || isSeoPage ? " public-landing" : ""}`}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Aller au contenu
      </a>
      {!landing && !isSeoPage && (
        <MarketplaceHeader
          route={route} balance={money(balance.available)} unreadCount={unreadCount}
          notificationsOpen={notificationsOpen} userName={user?.name}
          showAdmin={localAdminEnabled} canShare={!!(selectedRequest || selectedTrip)}
          isOnline={isOnline}
          navigate={navigate}
          onPublish={() => { setPublishKind(undefined); setPublish(true); }}
          onCurrency={() => setCurrencyOpen(true)} onRadar={() => setRadarOpen(true)}
          onNotifications={() => setNotificationsOpen(true)}
          onLogin={() => user ? navigate("profile") : setAuth("email")}
          onPreview={() => setPreview(true)} onShare={() => void share()}
          onScanBoardingPass={() => setIataScannerOpen(true)}
          onCargoPass={() => setCargoPassOpen(true)}
          onOfflineHandover={() => setOfflineHandoverOpen(true)}
        />
      )}
      <main
        id="main-content"
        tabIndex={-1}
        className={`main-container ${messages ? "messages-container" : ""} ${landing || isSeoPage || admin || loginPage || registerPage ? "destination-container" : ""}`}
      >
        {expansionPage && (
          <Suspense fallback={<p role="status">Chargement de votre espace…</p>}>
            {radar && (
              <InteractiveRadarPage
                initialReference={route.split("/")[1]}
                trips={trips}
                onShip={(movement) => {
                  setRadarBooking(movement);
                  setPublishKind("parcel");
                  setPublish(true);
                }}
              />
            )}
            {loginPage && <LoginPage />}
            {registerPage && <RegisterPage />}
            {tracking && (
              <TrackingPage
                conversations={conversations}
                requests={requests}
                trips={trips}
                loading={!storageReady}
                onUpdateConversation={updateConversation}
              />
            )}
          </Suspense>
        )}
        {landing && (
          <Suspense fallback={<p role="status">Chargement de BagVoyage…</p>}>
            <AwwwardsLanding
              mobileLaunchOpen={route === "download"}
              section={landingSection}
              showAdmin={localAdminEnabled}
              initialLanguage={
                window.location.pathname.startsWith("/en/") ? "en" : "fr"
              }
            />
          </Suspense>
        )}
        {howItWorks && (
          <Suspense fallback={<p role="status">Chargement...</p>}>
            <HowItWorksPage
              language={window.location.pathname.startsWith("/en/") ? "en" : "fr"}
              navigate={navigate}
            />
          </Suspense>
        )}
        {pricing && (
          <Suspense fallback={<p role="status">Chargement...</p>}>
            <PricingPage
              language={window.location.pathname.startsWith("/en/") ? "en" : "fr"}
              navigate={navigate}
            />
          </Suspense>
        )}
        {trust && (
          <Suspense fallback={<p role="status">Chargement...</p>}>
            <TrustPage
              language={window.location.pathname.startsWith("/en/") ? "en" : "fr"}
              navigate={navigate}
            />
          </Suspense>
        )}
        {faq && (
          <Suspense fallback={<p role="status">Chargement...</p>}>
            <FaqPage
              language={window.location.pathname.startsWith("/en/") ? "en" : "fr"}
              navigate={navigate}
            />
          </Suspense>
        )}
        {admin && (
          <Suspense
            fallback={<p role="status">Chargement du centre de contrôle…</p>}
          >
            <AdminDashboard />
          </Suspense>
        )}
        {exploring && (
          activePlatform === "voyageur" ? (
            <VoyageurPlatform
              trips={trips}
              requests={requests}
              onRequest={(r) => navigate(`request/${r.id}`)}
              onSelectTrip={(t) => navigate(`trip/${t.id}`)}
              onContactTraveler={(t) => navigate(`trip/${t.id}`)}
              onPublishTrip={() => {
                setPublishKind("trips");
                setPublish(true);
              }}
              onScanBoardingPass={() => setScanner(true)}
            />
          ) : activePlatform === "shopandgo" ? (
            <ShopAndGoPlatform
              requests={requests}
              trips={trips}
              onRequest={(r) => navigate(`request/${r.id}`)}
              onTrip={(t) => navigate(`trip/${t.id}`)}
              onPublishTrip={() => {
                setPublishKind("trips");
                setPublish(true);
              }}
              onScanBoardingPass={() => setIataScannerOpen(true)}
              onArbitrage={openArbitrage}
              onAddRequest={(r) => {
                setRequests((curr) => [r, ...curr]);
                setNotice("Votre commande d'achat a été publiée.");
              }}
            />
          ) : (
            <BagAndGoPlatform
              trips={trips}
              requests={requests}
              onTrip={(t) => navigate(`trip/${t.id}`)}
              onRequest={(r) => navigate(`request/${r.id}`)}
              onPublishParcel={() => {
                setPublishKind("parcel");
                setPublish(true);
              }}
              onPublishRequest={() => {
                setPublishKind("requests");
                setPublish(true);
              }}
              onTracking={() => navigate("tracking")}
              onAddRequest={(r) => {
                setRequests((curr) => [r, ...curr]);
                setNotice("Votre demande de colis a été publiée.");
              }}
            />
          )
        )}
        {selectedRequest && (
          <RequestDetails
            request={selectedRequest}
            onChat={(offer) =>
              openChat(
                selectedRequest.id,
                selectedRequest.buyer,
                selectedRequest.title,
                selectedRequest.budget +
                  (selectedRequest.serviceGross ?? selectedRequest.reward),
                offer,
                selectedRequest.serviceGross ?? selectedRequest.reward,
                selectedRequest.kind === "parcel",
                selectedRequest.ownerId,
                {
                  myRole: "traveler",
                  senderName: selectedRequest.buyer,
                  travelerName: user?.name || "Voyageur",
                  origin: selectedRequest.origin,
                  destination: selectedRequest.destination,
                },
              )
            }
          />
        )}
        {selectedTrip && (
          <TripDetails
            trip={selectedTrip}
            onChat={() =>
              openChat(
                selectedTrip.id,
                selectedTrip.travelerName,
                selectedTrip.title,
                selectedTrip.startingPrice ||
                  selectedTrip.pricePerKg * selectedTrip.availableKg,
                false,
                undefined,
                false,
                selectedTrip.ownerId,
                {
                  myRole: "sender",
                  senderName: user?.name || "Expéditeur",
                  travelerName: selectedTrip.travelerName,
                  origin: selectedTrip.origin,
                  destination: selectedTrip.destination,
                },
              )
            }
            onScan={() => setScanner(true)}
          />
        )}
        {wallet && (
          <WalletView
            transactions={transactions}
            userIban={user?.iban}
            onTransfer={(transaction) =>
              setTransfers((current) =>
                current.some((t) => t.id === transaction.id)
                  ? current
                  : [transaction, ...current],
              )
            }
          />
        )}
        {profile && (
          <Profile
            actorId={actorId}
            userEmail={user?.email}
            onPublishRole={(kind) => {
              setPublishKind(kind);
              setPublish(true);
            }}
            onPro={() => (user ? setProOnboarding(true) : setAuth("register"))}
            onMessages={() => navigate("messages")}
            autoAccept={autoAccept}
            onAutoAcceptChange={setAutoAccept}
            onWallet={() => navigate("wallet")}
            walletBalance={money(balance.available)}
            selected={intentions}
            onSelect={setIntentions}
            onContinue={() => {
              setMode(
                intentions.includes("request") || intentions.includes("shop")
                  ? "requests"
                  : "trips",
              );
              navigate("explore");
              setNotice("Vos préférences ont été enregistrées.");
            }}
            onLogin={() => setAuth("email")}
            onApple={() => setAuth("apple")}
            onRegister={() => setAuth("register")}
            userName={user?.name}
            kycStatus={user?.kycStatus}
            onLogout={logout}
            onTrust={() => setTrustOpen(true)}
            onOpenVoyageurDashboard={() => (user ? setVoyageurDashboardOpen(true) : setAuth("email"))}
            onOpenExpediteurDashboard={() => (user ? setExpediteurDashboardOpen(true) : setAuth("email"))}
            onOpenCarrierDashboard={() => (user ? setCarrierDashboardOpen(true) : setAuth("register"))}
          />
        )}
        {messages && (
          <Conversation
            conversations={conversations}
            activeId={activeChat}
            onSelect={setActiveChat}
            onUpdate={updateConversation}
            onSend={sendMessage}
            pendingReplies={pendingReplies}
            onNotice={setNotice}
          />
        )}
        {arbitrage && (
          <div className="arbitrage-page">
            <div className="page-intro">
              <span className="eyebrow">
                <Plane size={15} /> ARBITRAGE DE VOLS
              </span>
              <h1>
                Voyager gratuit ou
                <br />
                gagner de l’argent.
              </h1>
              <p>Vos commissions peuvent financer votre prochain départ.</p>
            </div>
            <Suspense
              fallback={<p role="status">Chargement du calculateur…</p>}
            >
              <SmartFlightArbitrage
                key={arbitrageRoute || "default"}
                initialRouteId={arbitrageRoute}
                requests={arbitrageRequests}
                reservedRequestIds={conversations.filter(c => c.stage !== "discussion").map(c => c.id)}
                onReserveDeal={reserveArbitrage}
                onSelectDeal={selected => { setDeal(selected); setDealError(""); }}
              />
            </Suspense>
          </div>
        )}
        {!exploring &&
          !selectedRequest &&
          !selectedTrip &&
          !wallet &&
          !profile &&
          !messages &&
          !arbitrage &&
          !landing &&
          !isSeoPage &&
          !admin &&
          !expansionPage && (
            <div className="empty-state">
              <h1>Cette annonce n’est pas disponible</h1>
              <p>
                Les annonces publiées restent sur l’appareil qui les a créées.
              </p>
              <button
                className="primary-button"
                onClick={() => navigate("explore")}
              >
                Explorer les annonces
              </button>
            </div>
          )}
      </main>
      {exploring && activePlatform !== "shopandgo" && activePlatform !== "bagandgo" && activePlatform !== "voyageur" && (
        <div className="publish-dock">
          <div>
            <span>
              <ShieldCheck size={18} />
              Un besoin, un trajet, une rencontre.
            </span>
            <button
              className="primary-button"
              aria-label={mode === "requests" ? "Publier une demande" : "Proposer mon trajet"}
              onClick={() => {
                setPublishKind(undefined);
                setPublish(true);
              }}
            >
              <CirclePlus size={19} />
              <span className="publish-label-desktop">
                {mode === "requests" ? "Publier une demande" : "Proposer mon trajet"}
              </span>
              <span className="publish-label-mobile" aria-hidden="true">
                {mode === "requests" ? "Publier" : "Proposer"}
              </span>
            </button>
          </div>
        </div>
      )}
      {currencyOpen && (
        <CurrencyConverterModal onClose={() => setCurrencyOpen(false)} />
      )}
      {radarOpen && <LiveRadarModal onClose={() => setRadarOpen(false)} />}
      {trustOpen && (
        <TrustVerificationModal onClose={() => setTrustOpen(false)} />
      )}
      {(notificationsOpen || route === "notifications") && (
        <NotificationsDrawer
          items={liveNotifications}
          readIds={readNotifications}
          onRead={readNotification}
          onReadAll={() => {
            setReadNotifications(liveNotifications.map((item) => item.id));
            if (user) {
              void apiMarkNotificationsRead({ all: true }).catch(() => undefined);
            }
          }}
          onNavigate={followNotification}
          onClose={() => {
            setNotificationsOpen(false);
            if (route === "notifications") navigate("explore");
          }}
        />
      )}
      {(notice || storageError || persistenceError) && (
        <div
          className="toast"
          role={storageError || persistenceError ? "alert" : "status"}
        >
          {storageError || persistenceError || notice}
          {storageError && (
            <button
              className="outline-button"
              onClick={() => {
                retryRequests();
                retryTrips();
                retryConversations();
                retryWallet();
              }}
            >
              Réessayer la sauvegarde
            </button>
          )}
        </div>
      )}
      {proOnboarding && user && (
        <Suspense
          fallback={
            <p className="toast" role="status">
              Ouverture du dossier…
            </p>
          }
        >
          <ProOnboardingModal
            user={user}
            onClose={() => setProOnboarding(false)}
            onSubmitted={() => {
              setProOnboarding(false);
              setNotice(
                "Dossier professionnel enregistré, en attente d’examen.",
              );
            }}
          />
        </Suspense>
      )}
      {publish && (
        <Publish
          ownerId={actorId}
          initialRoute={radarBooking}
          initialKind={publishKind}
          defaultAutoAccept={autoAccept}
          mode={mode}
          name={user?.name || "Voyageur"}
          onClose={() => {
            setPublish(false);
            setRadarBooking(undefined);
          }}
          onRequest={(r) => {
            setRequests((current) => [r, ...current]);
            setMode("requests");
            navigate("explore");
            setNotice("Votre demande a été publiée.");
          }}
          onTrip={addTrip}
          onScan={() => {
            setPublish(false);
            setScanner(true);
          }}
        />
      )}
      {scanner && (
        <Suspense
          fallback={
            <div className="toast" role="status">
              Chargement du scanner…
            </div>
          }
        >
          <TicketScannerModal
            isOpen
            onClose={() => setScanner(false)}
            onTripCreated={addTrip}
          />
        </Suspense>
      )}
      {auth && (
        <AuthModal
          initialTab={auth === "register" ? "register" : "login"}
          apple={auth === "apple"}
          onClose={() => setAuth(null)}
          onSuccess={(message) => {
            setAuth(null);
            setNotice(message);
          }}
        />
      )}
      <KycDocumentsModal />
      {deal && (
        <Dialog
          title="Votre voyage, vos possibilités"
          onClose={() => setDeal(null)}
        >
          <span className="purchase-badge">Estimation des gains</span>
          <h3 className="deal-title">
            {deal.flight.origin} → {deal.flight.destination}
          </h3>
          <dl className="deal-summary">
            <div>
              <dt>Billet estimé</dt>
              <dd>{euro(deal.flight.flightPrice)}</dd>
            </div>
            <div>
              <dt>Commissions des missions</dt>
              <dd>{euro(deal.totalOrderReward)}</dd>
            </div>
            {deal.additionalCosts > 0 && <div>
              <dt>Bagage et frais connus</dt>
              <dd>{euro(deal.additionalCosts)}</dd>
            </div>}
            <div>
              <dt>
                {deal.netProfit >= 0
                  ? "Gain après le billet"
                  : "Reste à financer"}
              </dt>
              <dd>{euro(Math.abs(deal.netProfit))}</dd>
            </div>
          </dl>
          <p className="muted">{deal.ordersDescription}</p>
          <p className="info-box">
            <InfoIcon />
            Estimation avec les frais connus, hors budget d’achat et frais
            non communiqués. Confirmez les missions avant toute réservation.
          </p>
          {dealError && <p role="alert" className="form-error">{dealError}</p>}
          <button
            className="primary-button"
            disabled={dealPending}
            onClick={() => {
              setDealPending(true);
              void reserveArbitrage(deal)
                .catch(error => setDealError(error instanceof Error ? error.message : "La préparation des discussions a échoué."))
                .finally(() => setDealPending(false));
            }}
          >
            {dealPending ? "Préparation des discussions…" : "Discuter des missions"}
            <ArrowRight size={18} />
          </button>
        </Dialog>
      )}
      {preview && (
        <Dialog
          title="Aperçu mobile · 390 px"
          onClose={() => setPreview(false)}
        >
          <iframe
            title="Application en format mobile"
            className="phone-preview"
            src={`${window.location.pathname}?preview=mobile#${route}`}
          />
        </Dialog>
      )}
      {!landing && !isSeoPage && (
        <BottomNavBar
          route={route}
          unreadMessagesCount={
            conversations.filter(
              (c) => c.messages.length > 0 && !c.messages[c.messages.length - 1]?.mine,
            ).length
          }
          unreadNotificationsCount={unreadCount}
          navigate={navigate}
          onNotifications={() => setNotificationsOpen(true)}
        />
      )}
      <BoardingPassScannerModal
        isOpen={iataScannerOpen}
        onClose={() => setIataScannerOpen(false)}
        onFlightImported={(flight) => {
          const originCity = flight.fromAirport || "Paris";
          const destinationCity = flight.toAirport || "Alger";
          const newTrip: FreightItem = {
            id: crypto.randomUUID(),
            title: `${originCity} → ${destinationCity}`,
            travelerName: user?.name || flight.passengerName || "Voyageur Certifié",
            travelerAvatar: user?.avatar || "/images/portraits/photo-1500648767791-00dcc994a43e.jpg",
            rating: 5.0,
            reviewsCount: 1,
            origin: originCity,
            destination: destinationCity,
            originCode: flight.fromAirport || "CDG",
            destinationCode: flight.toAirport || "ALG",
            departureDate: new Date(Date.now() + 86400000 * 3).toISOString().split("T")[0],
            departureTime: "10:30",
            transportType: "avion",
            transportLabel: `${flight.carrier || "Vol IATA"} ${flight.flightNumber || ""}`.trim(),
            availableKg: 10,
            pricePerKg: 9,
            image: "",
            description: `Billet IATA certifié (PNR: ${flight.pnr || "VERIFIE"}). Siège ${flight.seat || "Réservé"}, classe ${flight.cabinClass || "Y"}.`,
            canCarryParcel: true,
            canBuyProduct: true,
            isTicketVerified: true,
            isIdentityVerified: isKycVerified,
            ticketScan: {
              airline: flight.carrier || "Compagnie Aérienne",
              flightNumber: flight.flightNumber || "IATA",
              pnr: flight.pnr || "CONFIRMED",
              passengerName: flight.passengerName || user?.name || "Passager",
              origin: originCity,
              originCode: flight.fromAirport || "CDG",
              destination: destinationCity,
              destinationCode: flight.toAirport || "ALG",
              departureDate: new Date(Date.now() + 86400000 * 3).toISOString().split("T")[0],
              departureTime: "10:30",
              baggageAllowanceKg: 23,
              baggageType: "cabin",
              maxAllowedOfferKg: 10,
              ticketVerified: true,
            },
          };
          addTrip(newTrip);
          setIataScannerOpen(false);
          setNotice(`Billet IATA ${flight.flightNumber || ""} validé ! Trajet créé avec 10 kg disponibles.`);
        }}
      />
      <DigitalCargoPassModal
        isOpen={cargoPassOpen}
        onClose={() => setCargoPassOpen(false)}
      />
      <OfflineHandoverModal
        isOpen={offlineHandoverOpen}
        onClose={() => setOfflineHandoverOpen(false)}
      />
      {voyageurDashboardOpen && (
        <VoyageurDashboard
          isOpen={voyageurDashboardOpen}
          onClose={() => setVoyageurDashboardOpen(false)}
          onOpenUploadProof={() => setProofUploadOpen(true)}
          onOpenPinModal={() => setPinModalOpen(true)}
          onOpenInspection={() => setInspectionOpen(true)}
          onOpenPublish={() => {
            setPublishKind("trips");
            setPublish(true);
          }}
          tickets={trips}
        />
      )}
      {expediteurDashboardOpen && (
        <ExpediteurDashboard
          isOpen={expediteurDashboardOpen}
          onClose={() => setExpediteurDashboardOpen(false)}
          onOpenGps={() => setGpsTrackingOpen(true)}
          onOpenMessaging={() => navigate("messages")}
          activeOrder={(() => {
            const active = conversations.find(
              (c) => c.stage === "secured" || c.stage === "collected",
            ) as SharedConversation | undefined;
            if (!active) return null;
            return {
              id: active.id,
              subject: active.subject,
              carrierName: active.travelerName || active.name,
              origin: active.origin || "France",
              destination: active.destination || "Algérie",
              amount: active.amount,
              pin: active.deliveryCode || "4821",
            };
          })()}
        />
      )}
      {carrierDashboardOpen && (
        <CarrierDashboard
          isOpen={carrierDashboardOpen}
          onClose={() => setCarrierDashboardOpen(false)}
          onOpenPublish={() => {
            setPublishKind("trips");
            setPublish(true);
          }}
        />
      )}
      {inspectionOpen && (
        <DepartureInspectionModal
          isOpen={inspectionOpen}
          missionSubject={
            conversations.find((c) => c.stage === "secured")?.subject ??
            conversations[0]?.subject
          }
          meetingPlace={
            (conversations.find((c) => c.stage === "secured") as SharedConversation | undefined)
              ?.origin
          }
          participantName={user?.name}
          onInspectionComplete={(proof) => {
            const securedConv = conversations.find(
              (c) => c.stage === "secured",
            ) as SharedConversation | undefined;
            const sealNumber =
              (proof as { sealNumber?: string }).sealNumber?.trim() ||
              securedConv?.sealNumber ||
              `STEB-${proof.sha256.slice(0, 8).toUpperCase()}`;

            if (securedConv) {
              const inspectionMsg: SharedChatMessage = {
                ...createMessage(
                  `Inspection au départ validée · Scellé ${sealNumber} · Preuve ${proof.fileName} (SHA-256 ${proof.sha256.slice(0, 12)}...).`,
                  true,
                ),
                system: true,
                eventType: "pickup",
                meta: {
                  sealNumber,
                  photo: proof.previewUrl,
                  place: securedConv.origin,
                },
              };
              const updatedConv: SharedConversation = {
                ...securedConv,
                sealNumber,
                lastUpdatedAt: new Date().toISOString(),
                messages: [...securedConv.messages, inspectionMsg],
              };
              updateConversation(updatedConv);
            }

            setInspectionOpen(false);
            setNotice(
              `Preuve d’inspection enregistrée · Scellé ${sealNumber} (${proof.fileName} · SHA-256 ${proof.sha256.slice(0, 12)}…).`,
            );
          }}
          onClose={() => setInspectionOpen(false)}
        />
      )}
      {proofUploadOpen && (
        <ProofUploadModal
          product={products[0] || null}
          onClose={() => setProofUploadOpen(false)}
          onProceedToDelivery={() => {
            setProofUploadOpen(false);
            navigate("messages");
          }}
        />
      )}
      {gpsTrackingOpen && (
        <GpsTrackingModal
          isOpen={gpsTrackingOpen}
          onClose={() => setGpsTrackingOpen(false)}
        />
      )}
      {pinModalOpen && (
        <PinDeliveryModal
          conversation={
            conversations.find((c) => c.stage === "collected") ||
            conversations.find((c) => c.stage === "secured") ||
            conversations[0] ||
            null
          }
          product={products[0] || null}
          onClose={() => setPinModalOpen(false)}
          onSuccessFinished={(releasedAmount) => {
            const activeOrder = (
              conversations.find((c) => c.stage === "collected") ||
              conversations.find((c) => c.stage === "secured") ||
              conversations[0]
            ) as SharedConversation | undefined;
            const isPickupStep = activeOrder?.stage === "secured";
            if (activeOrder) {
              const now = new Date().toISOString();
              const handoverStage: HandoverRecord["stage"] = isPickupStep
                ? "pickup"
                : "delivery";
              const nextStage: ConversationData["stage"] = isPickupStep
                ? "collected"
                : "delivered";
              const handoverRecord: SharedHandoverRecord = {
                stage: handoverStage,
                at: now,
                method: "pin",
                place: isPickupStep
                  ? activeOrder.origin || "Point de prise en charge"
                  : activeOrder.destination || "Point de livraison",
                sealNumber: activeOrder.sealNumber,
                checklist: {
                  idChecked: true,
                  contentChecked: true,
                  sealIntact: true,
                },
              };
              const sysMessage: SharedChatMessage = {
                ...createMessage(
                  isPickupStep
                    ? `Prise en charge confirmée par code PIN. Colis en acheminement vers ${activeOrder.destination || "destination"}.`
                    : `Remise confirmée par code PIN. Montant de ${euro(releasedAmount)} libéré avec succès.`,
                  false,
                ),
                system: true,
                eventType: isPickupStep ? "pickup" : "delivery",
                meta: {
                  amount: isPickupStep ? undefined : releasedAmount,
                  sealNumber: activeOrder.sealNumber,
                  place: handoverRecord.place,
                },
              };
              const updatedConv: SharedConversation = {
                ...activeOrder,
                stage: nextStage,
                lastUpdatedAt: now,
                handovers: [...(activeOrder.handovers || []), handoverRecord],
                messages: [...activeOrder.messages, sysMessage],
              };
              updateConversation(updatedConv);
            }
            if (user && !isPickupStep) {
              const updatedUser = {
                ...user,
                stripeBalance: (user.stripeBalance || 0) + releasedAmount,
                pendingEscrow: Math.max(0, (user.pendingEscrow || 0) - releasedAmount),
                completedDeliveries: (user.completedDeliveries || 0) + 1,
              };
              void saveRecord("users", updatedUser);
            }
            setPinModalOpen(false);
            setNotice(
              isPickupStep
                ? "Prise en charge validée par PIN ! Le colis est en cours d’acheminement."
                : `Remise validée ! ${euro(releasedAmount)} crédités sur votre solde disponible.`,
            );
          }}
        />
      )}
      <HowItWorksModal
        isOpen={howItWorksModalOpen}
        onClose={() => setHowItWorksModalOpen(false)}
      />
    </div>
  );
}
function InfoIcon() {
  return <ShieldCheck size={18} />;
}
export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <Marketplace />
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
