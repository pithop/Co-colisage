import { useState } from "react";
import {
  ArrowLeftRight,
  Calendar,
  Car,
  Check,
  ChevronRight,
  Luggage,
  Package,
  Plane,
  Plus,
  Scan,
  Search,
  ShieldCheck,
  Ship,
  Sparkles,
  Train,
  Truck,
} from "lucide-react";
import { PurchaseRequest, Trip, normalize } from "../../data/marketplace";
import { useAuth } from "../../context/AuthContext";
import { LuggageVisualizer, VisualizerTransportMode } from "../marketplace/LuggageVisualizer";
import { CityAutocomplete } from "../common/CityAutocomplete";
import { ExploreUnifiedNavigation, UnifiedListingCard } from "../marketplace/UnifiedListingCard";

export type TransportMode = "avion" | "voiture" | "train" | "bateau" | "camion";

interface ModeConfig {
  id: TransportMode;
  label: string;
  shortLabel: string;
  icon: typeof Plane;
  badge: string;
  heroHeadline: string;
  heroSubtitle: string;
  departureLabel: string;
  arrivalLabel: string;
  dateLabel: string;
  identifierLabel: string;
  identifierPlaceholder: string;
  capacityUnit: string;
  departurePresets: string[];
  arrivalPresets: string[];
}

const MODE_CONFIGS: Record<TransportMode, ModeConfig> = {
  avion: {
    id: "avion",
    label: "Avion & Vol commercial",
    shortLabel: "Avion",
    icon: Plane,
    badge: "Vols Certifiés · France · Algérie · Tunisie · Maroc",
    heroHeadline: "Monétisez vos bagages sur vos vols internationaux",
    heroSubtitle: "Rentabilisez vos kilos en cabine et en soute sur chaque vol ou confiez vos colis à des passagers aériens vérifiés avec séquestre Stripe.",
    departureLabel: "Aéroport de départ",
    arrivalLabel: "Aéroport d'arrivée",
    dateLabel: "Date de vol",
    identifierLabel: "Numéro de vol",
    identifierPlaceholder: "Ex : AF1432, AH1021, TO7240...",
    capacityUnit: "kg",
    departurePresets: ["Alger (ALG)", "Paris (CDG/ORY)", "Marseille (MRS)", "Lyon (LYS)", "Oran (ORN)", "Constantine (CZL)", "Tunis (TUN)", "Casablanca (CMN)"],
    arrivalPresets: ["Marseille (MRS)", "Paris (CDG/ORY)", "Alger (ALG)", "Lyon (LYS)", "Oran (ORN)", "Constantine (CZL)", "Tunis (TUN)", "Casablanca (CMN)"],
  },
  voiture: {
    id: "voiture",
    label: "Voiture & Covoiturage",
    shortLabel: "Voiture",
    icon: Car,
    badge: "Trajets Routiers · France · Espagne · Maghreb · Europe",
    heroHeadline: "Partagez votre coffre lors de vos trajets en voiture",
    heroSubtitle: "Amortissez vos frais d'essence et de péages en transportant des colis dans votre coffre ou banquette arrière en toute sécurité.",
    departureLabel: "Ville de départ",
    arrivalLabel: "Ville d'arrivée",
    dateLabel: "Date du trajet",
    identifierLabel: "Modèle de véhicule",
    identifierPlaceholder: "Ex : Peugeot 3008, Renault Clio, Berline SUV...",
    capacityUnit: "Litres",
    departurePresets: ["Paris, France", "Lyon, France", "Marseille, France", "Alger, Algérie", "Oran, Algérie", "Montpellier, France", "Toulouse, France", "Alicante, Espagne"],
    arrivalPresets: ["Marseille, France", "Lyon, France", "Paris, France", "Alger, Algérie", "Oran, Algérie", "Barcelone, Espagne", "Tanger, Maroc", "Tunis, Tunisie"],
  },
  train: {
    id: "train",
    label: "Train & Ligne TGV",
    shortLabel: "Train",
    icon: Train,
    badge: "Réseaux Ferroviaires · TGV InOui · Ouigo · Eurostar · SNTF",
    heroHeadline: "Rentabilisez vos trajets ferroviaires et TGV",
    heroSubtitle: "Profitez de vos franchises bagages illimitées en train pour transporter des plis urgents ou des valises d'une gare à une autre.",
    departureLabel: "Gare de départ",
    arrivalLabel: "Gare d'arrivée",
    dateLabel: "Date du train",
    identifierLabel: "Numéro de train / Ligne",
    identifierPlaceholder: "Ex : TGV InOui 6612, Ouigo 7841, Coradia SNTF...",
    capacityUnit: "kg",
    departurePresets: ["Paris Gare de Lyon", "Paris Montparnasse", "Marseille Saint-Charles", "Lyon Part-Dieu", "Lille Flandres", "Alger Agha", "Oran Gare", "Casablanca Voyageurs"],
    arrivalPresets: ["Marseille Saint-Charles", "Paris Gare de Lyon", "Lyon Part-Dieu", "Bordeaux Saint-Jean", "Alger Agha", "Constantine Gare", "Tunis Ville"],
  },
  bateau: {
    id: "bateau",
    label: "Bateau & Traversée maritime",
    shortLabel: "Bateau",
    icon: Ship,
    badge: "Ferries Méditerranée · Corsica Linea · Algérie Ferries · GNV · Balearia",
    heroHeadline: "Transportez du volume lors de vos traversées maritimes",
    heroSubtitle: "Rentabilisez l'espace de votre véhicule ou votre franchise cabine sur les ferries vers l'Algérie, la Tunisie, le Maroc et la Corse.",
    departureLabel: "Port d'embarquement",
    arrivalLabel: "Port de débarquement",
    dateLabel: "Date de traversée",
    identifierLabel: "Compagnie & Navire",
    identifierPlaceholder: "Ex : Corsica Linea (Méditerranée), Algérie Ferries (Badji Mokhtar III)...",
    capacityUnit: "kg / coffre",
    departurePresets: ["Port de Marseille", "Port de Toulon", "Port de Sète", "Port de Gênes", "Port de Barcelone", "Port d'Alger", "Port d'Oran", "Port de Tanger Med"],
    arrivalPresets: ["Port d'Alger", "Port d'Oran", "Port de Béjaïa", "Port de Skikda", "Port de Tunis (La Goulette)", "Port de Tanger Med", "Port de Marseille"],
  },
  camion: {
    id: "camion",
    label: "Utilitaire & Camion fret",
    shortLabel: "Utilitaire",
    icon: Truck,
    badge: "Fret Léger & Camionnettes · Déménagement & Pros · 1 à 20 m³",
    heroHeadline: "Remplissez vos utilitaires et évitez les retours à vide",
    heroSubtitle: "Artisans, transporteurs pros ou particuliers : monétisez vos mètres cubes disponibles sur vos fourgons, camionnettes et plateaux.",
    departureLabel: "Zone d'enlèvement",
    arrivalLabel: "Zone de livraison",
    dateLabel: "Date de départ",
    identifierLabel: "Gabarit utilitaire",
    identifierPlaceholder: "Ex : Renault Master 14m³ avec hayon, Iveco Daily 20m³...",
    capacityUnit: "m³",
    departurePresets: ["Île-de-France (Paris)", "Région Lyonnaise", "Marseille / PACA", "Grand Alger", "Région Oranaise", "Grand Tunis", "Nord-Pas-de-Calais", "Aquitaine"],
    arrivalPresets: ["Marseille / PACA", "Île-de-France (Paris)", "Grand Alger", "Région Oranaise", "Grand Tunis", "Casablanca / Rabat", "Lyon / Rhône-Alpes"],
  },
};

const MODE_DEFAULT_IMAGES: Record<TransportMode, string> = {
  avion: "/images/hero-airport-traveler.jpg",
  voiture: "/images/scene-roadtrip-trunk.jpg",
  train: "/images/dest-paris.jpg",
  bateau: "/images/scene-med-ferry.jpg",
  camion: "/images/scene-roadtrip-trunk.jpg",
};

const MODE_DEFAULT_AVATARS: string[] = [
  "/images/portraits/photo-1507003211169-0a1dd7228f2d.jpg",
  "/images/portraits/photo-1500648767791-00dcc994a43e.jpg",
  "/images/portraits/photo-1534528741775-53994a69daeb.jpg",
  "/images/portraits/photo-1506794778202-cad84cf45f1d.jpg",
  "/images/portraits/photo-1544005313-94ddf0286df2.jpg",
  "/images/portraits/photo-1531123897727-8f129e1688ce.jpg",
];

// Helper to instantiate realistic FreightItem trips conforming to Trip interface
function makeSampleTrip(base: Partial<Trip> & Pick<Trip, "id" | "title" | "origin" | "destination" | "originCode" | "destinationCode" | "departureDate" | "pricePerKg" | "availableKg" | "transportType" | "transportLabel">): Trip {
  const mode = (base.transportType || "avion") as TransportMode;
  const avatarIndex = Math.abs(base.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % MODE_DEFAULT_AVATARS.length;
  return {
    travelerName: base.title.split("(")[0].trim(),
    travelerAvatar: base.travelerAvatar || MODE_DEFAULT_AVATARS[avatarIndex],
    rating: 4.95,
    reviewsCount: 38,
    image: base.image || MODE_DEFAULT_IMAGES[mode] || "/images/scene-golden-airport.jpg",
    description: `Trajet certifié en ${base.transportLabel} entre ${base.origin} et ${base.destination}.`,
    isIdentityVerified: true,
    isTicketVerified: true,
    startingPrice: base.pricePerKg,
    isSuperTraveler: true,
    ...base,
  };
}

// Rich multi-modal mock trips so each mode has realistic listings
export const MULTI_MODAL_SAMPLE_TRIPS: Record<TransportMode, Trip[]> = {
  avion: [
    makeSampleTrip({
      id: "trip-air-1",
      title: "Karim B. (Air France)",
      origin: "Paris (CDG)",
      destination: "Alger (ALG)",
      originCode: "CDG",
      destinationCode: "ALG",
      departureDate: "2026-12-08",
      pricePerKg: 15,
      availableKg: 18,
      flightNumber: "AF1432",
      transportType: "avion",
      transportLabel: "Avion · Boeing 777",
    }),
    makeSampleTrip({
      id: "trip-air-2",
      title: "Yacine M. (Air Algérie)",
      origin: "Marseille (MRS)",
      destination: "Oran (ORN)",
      originCode: "MRS",
      destinationCode: "ORN",
      departureDate: "2026-12-10",
      pricePerKg: 12,
      availableKg: 23,
      flightNumber: "AH1021",
      transportType: "avion",
      transportLabel: "Avion · Airbus A330",
    }),
  ],
  voiture: [
    makeSampleTrip({
      id: "trip-car-1",
      title: "Sofiane D. (Peugeot 5008)",
      origin: "Paris, France",
      destination: "Marseille, France",
      originCode: "PAR",
      destinationCode: "MRS",
      departureDate: "2026-12-09",
      pricePerKg: 8,
      availableKg: 35,
      flightNumber: "Coffre 350L disponible",
      transportType: "voiture",
      transportLabel: "Voiture · Grand SUV 7 places",
    }),
    makeSampleTrip({
      id: "trip-car-2",
      title: "Mehdi L. (Renault Talisman)",
      origin: "Lyon, France",
      destination: "Alger, Algérie (via ferry)",
      originCode: "LYS",
      destinationCode: "ALG",
      departureDate: "2026-12-12",
      pricePerKg: 10,
      availableKg: 45,
      flightNumber: "Coffre berline + banquette",
      transportType: "voiture",
      transportLabel: "Voiture · Berline routière",
    }),
  ],
  train: [
    makeSampleTrip({
      id: "trip-train-1",
      title: "Amine S. (TGV InOui)",
      origin: "Paris Gare de Lyon",
      destination: "Marseille Saint-Charles",
      originCode: "PLN",
      destinationCode: "MSC",
      departureDate: "2026-12-07",
      pricePerKg: 9,
      availableKg: 25,
      flightNumber: "TGV 6612 (Voiture 4)",
      transportType: "train",
      transportLabel: "Train · TGV à grande vitesse",
    }),
    makeSampleTrip({
      id: "trip-train-2",
      title: "Leila H. (SNTF Coradia)",
      origin: "Alger Agha",
      destination: "Oran Gare",
      originCode: "AGA",
      destinationCode: "ORN",
      departureDate: "2026-12-11",
      pricePerKg: 6,
      availableKg: 20,
      flightNumber: "Train Coradia Express 101",
      transportType: "train",
      transportLabel: "Train · Ligne Intercités SNTF",
    }),
  ],
  bateau: [
    makeSampleTrip({
      id: "trip-boat-1",
      title: "Farid K. (Corsica Linea)",
      origin: "Port de Marseille",
      destination: "Port d'Alger",
      originCode: "MRS-PORT",
      destinationCode: "ALG-PORT",
      departureDate: "2026-12-14",
      pricePerKg: 7,
      availableKg: 60,
      flightNumber: "Ferry Méditerranée (Véhicule à bord)",
      transportType: "bateau",
      transportLabel: "Bateau · Car-ferry trans-Méditerranée",
    }),
    makeSampleTrip({
      id: "trip-boat-2",
      title: "Tariq B. (Algérie Ferries)",
      origin: "Port d'Alicante",
      destination: "Port d'Oran",
      originCode: "ALC-PORT",
      destinationCode: "ORN-PORT",
      departureDate: "2026-12-16",
      pricePerKg: 8,
      availableKg: 80,
      flightNumber: "Ferry Badji Mokhtar III",
      transportType: "bateau",
      transportLabel: "Bateau · Ferry grande capacité",
    }),
  ],
  camion: [
    makeSampleTrip({
      id: "trip-truck-1",
      title: "Rachid Transports (Fourgon 14m³)",
      origin: "Île-de-France (Paris)",
      destination: "Marseille / PACA",
      originCode: "IDF",
      destinationCode: "MRS",
      departureDate: "2026-12-10",
      pricePerKg: 5,
      availableKg: 250,
      flightNumber: "Renault Master avec Hayon élévateur",
      transportType: "camion",
      transportLabel: "Utilitaire · Fourgon grand volume 14m³",
    }),
    makeSampleTrip({
      id: "trip-truck-2",
      title: "Nabil Fret Express (Iveco Daily 20m³)",
      origin: "Marseille, France",
      destination: "Alger, Algérie",
      originCode: "MRS",
      destinationCode: "ALG",
      departureDate: "2026-12-15",
      pricePerKg: 6,
      availableKg: 500,
      flightNumber: "Iveco 20m³ (Transit douanier pro)",
      transportType: "camion",
      transportLabel: "Camion · Porteur 3.5T avec sangles",
    }),
  ],
};


interface VoyageurPlatformProps {
  trips: Trip[];
  requests?: PurchaseRequest[];
  onSelectTrip?: (trip: Trip) => void;
  onContactTraveler?: (trip: Trip) => void;
  onRequest?: (request: PurchaseRequest) => void;
  onPublishTrip?: () => void;
  onScanBoardingPass?: () => void;
}

export function VoyageurPlatform({
  trips,
  requests = [],
  onSelectTrip,
  onContactTraveler,
  onRequest,
  onPublishTrip,
  onScanBoardingPass,
}: VoyageurPlatformProps) {
  const { activePlatform, setActivePlatform } = useAuth();
  const [selectedCorridor, setSelectedCorridor] = useState("");

  // Multi-modal transport mode state
  const [selectedMode, setSelectedMode] = useState<TransportMode>("avion");

  // Mode configuration
  const currentConfig = MODE_CONFIGS[selectedMode];
  const ModeIcon = currentConfig.icon;

  // Search states initialized cleanly without fake defaults
  const [departureLocation, setDepartureLocation] = useState("");
  const [arrivalLocation, setArrivalLocation] = useState("");
  const [travelDate, setTravelDate] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");

  // Dual action intention: 'send_parcel' | 'find_luggage'
  const [selectedIntent, setSelectedIntent] = useState<"send_parcel" | "find_luggage">("find_luggage");

  // Filter state
  const [hasSearched, setHasSearched] = useState(false);
  const [showLuggageSimulator, setShowLuggageSimulator] = useState(false);

  // Switch transport mode handler
  const handleModeChange = (mode: TransportMode) => {
    setSelectedMode(mode);
  };

  // Combine real trips matching transportType with sample trips for the selected mode (deduplicated)
  const userModeTrips = trips.filter((t) => t.transportType === selectedMode);
  const sampleModeTrips = (MULTI_MODAL_SAMPLE_TRIPS[selectedMode] || []).filter(
    (sample) => !userModeTrips.some((real) => real.id === sample.id),
  );
  const modeTrips = [...userModeTrips, ...sampleModeTrips];

  const isFiltered = Boolean(
    hasSearched || departureLocation.trim() || arrivalLocation.trim() || travelDate || referenceNumber.trim(),
  );

  const matchCityOrCode = (targetText: string, code: string | undefined, query: string) => {
    const cleanQuery = normalize(query.split("(")[0].trim());
    if (!cleanQuery) return true;
    const haystack = normalize(`${targetText} ${code || ""}`);
    return haystack.includes(cleanQuery) || normalize(query.trim()).split(/\s+/).some((w) => w.length >= 2 && haystack.includes(w));
  };

  // Filter available trips based on search query (city/IATA, date >= travelDate, flight/vehicle reference)
  const filteredTrips = modeTrips.filter((t) => {
    if (!isFiltered) return true;
    const matchOrigin = matchCityOrCode(t.origin, t.originCode, departureLocation);
    const matchDest = matchCityOrCode(t.destination, t.destinationCode, arrivalLocation);
    const matchDate = !travelDate || !t.departureDate || t.departureDate >= travelDate;
    const refQuery = normalize(referenceNumber.trim());
    const matchRef =
      !refQuery ||
      normalize(`${t.flightNumber || ""} ${t.transportLabel || ""} ${t.title || ""}`).includes(refQuery);
    return matchOrigin && matchDest && matchDate && matchRef;
  });

  // Filter available requests (parcels & shopping) based on search query
  const filteredRequests = requests.filter((r) => {
    if (!isFiltered) return true;
    const matchOrigin = matchCityOrCode(r.origin, r.originCode, departureLocation);
    const matchDest = matchCityOrCode(r.destination, r.destinationCode, arrivalLocation);
    const matchDate = !travelDate || !r.date || r.date >= travelDate;
    return matchOrigin && matchDest && matchDate;
  });

  return (
    <div className="voyageur-platform-container max-w-5xl mx-auto px-4 py-3 space-y-6 pb-36 text-left">
      {/* 0. Unified Segmented Control (Colis | Trajets | Shopping) + Quick Corridors */}
      <ExploreUnifiedNavigation
        activeSegment={activePlatform}
        onSelectSegment={(seg) => setActivePlatform(seg)}
        selectedCorridor={selectedCorridor}
        onSelectCorridor={(corridor) => {
          if (!corridor) {
            setSelectedCorridor("");
            setDepartureLocation("");
            setArrivalLocation("");
            setHasSearched(false);
          } else {
            setSelectedCorridor(corridor.label);
            setDepartureLocation(corridor.from);
            setArrivalLocation(corridor.to);
            setHasSearched(true);
          }
        }}
      />

      {/* 1. Sleek Single-Row Multi-Modal Transport Bar (Airbnb Category Rail on Mobile, 5-Col on Desktop) */}
      <nav
        aria-label="Modes de transport pour voyageurs"
        className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-1.5 shadow-2xs"
      >
        <div className="voyageur-mode-tabs flex overflow-x-auto no-scrollbar sm:grid sm:grid-cols-5 gap-1.5" role="tablist">
          {(Object.keys(MODE_CONFIGS) as TransportMode[]).map((modeKey) => {
            const config = MODE_CONFIGS[modeKey];
            const Icon = config.icon;
            const isSelected = selectedMode === modeKey;
            return (
              <button
                key={modeKey}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleModeChange(modeKey)}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 h-11 px-3 rounded-xl font-bold text-xs sm:text-sm transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/60"
                }`}
              >
                <Icon size={16} className="shrink-0" />
                <span>{config.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 2. Ultra-Compact Photographic Action Hero (Client Mockup #2 Proportion) */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0C2340] text-white shadow-sm border border-sky-900/30 p-3 sm:p-5">
        <div className="absolute inset-0 z-0" aria-hidden="true">
          <img
            key={selectedMode}
            src={MODE_DEFAULT_IMAGES[selectedMode]}
            alt=""
            className="w-full h-full object-cover object-center transition-opacity duration-500"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(95deg, rgba(12,35,64,0.92) 0%, rgba(14,74,111,0.80) 56%, rgba(12,35,64,0.38) 100%)",
            }}
          />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
          <div className="space-y-0.5 max-w-2xl">
            <h1 className="text-[15px] sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
              {currentConfig.heroHeadline}
            </h1>
            <p className="hidden sm:block text-xs sm:text-sm text-sky-100/95 leading-relaxed max-w-xl">
              {currentConfig.heroSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onPublishTrip && (
              <button
                type="button"
                onClick={onPublishTrip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] sm:text-xs shadow-md transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} strokeWidth={2.5} />
                <span>Proposer un trajet {currentConfig.shortLabel}</span>
              </button>
            )}
            {selectedMode === "avion" && onScanBoardingPass && (
              <button
                type="button"
                onClick={onScanBoardingPass}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-white/95 hover:bg-white text-neutral-900 font-semibold text-[11px] sm:text-xs shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Scan size={12} className="text-indigo-600" />
                <span>Scanner billet IATA</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 3. Compact 2x2 Client-Mockup Search Card (Leaves Publications Visible Immediately Above-the-Fold!) */}
      <section className="relative rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 sm:p-4 shadow-xs space-y-3">
        {/* 2x2 Row: Départ + Arrivée side-by-side even on mobile */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1.5 sm:gap-2.5 items-end">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1 truncate">
              {currentConfig.departureLabel}
            </label>
            <CityAutocomplete
              name="voyageurDeparture"
              value={departureLocation}
              onChange={(val) => {
                setDepartureLocation(val);
                setHasSearched(true);
              }}
              placeholder="Départ (Paris, Alger...)"
              className="w-full"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              const temp = departureLocation;
              setDepartureLocation(arrivalLocation);
              setArrivalLocation(temp);
              setHasSearched(true);
            }}
            title="Inverser départ et arrivée"
            aria-label="Inverser départ et arrivée"
            className="w-9 h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <ArrowLeftRight size={14} />
          </button>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1 truncate">
              {currentConfig.arrivalLabel}
            </label>
            <CityAutocomplete
              name="voyageurArrival"
              value={arrivalLocation}
              onChange={(val) => {
                setArrivalLocation(val);
                setHasSearched(true);
              }}
              placeholder="Arrivée (Oran, Lyon...)"
              className="w-full"
            />
          </div>
        </div>

        {/* Row 2: Date + Identifier side-by-side */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1 truncate">
              {currentConfig.dateLabel}
            </label>
            <div className="relative">
              <Calendar size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
              <input
                type="date"
                value={travelDate}
                onChange={(e) => {
                  setTravelDate(e.target.value);
                  setHasSearched(true);
                }}
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 font-semibold text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer tabular-nums transition-colors"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1 truncate">
              {currentConfig.identifierLabel}
            </label>
            <div className="relative">
              <ModeIcon size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => {
                  setReferenceNumber(e.target.value);
                  setHasSearched(true);
                }}
                placeholder={currentConfig.identifierPlaceholder}
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 font-medium text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHasSearched(true)}
            className="w-full h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            <Search size={14} strokeWidth={2.5} />
            <span>Rechercher un voyageur</span>
          </button>
        </div>

        {/* Row 3: Compact 2-Column Intent Selector Pills (Matching Client Mockup #2) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSelectedIntent("send_parcel")}
            className={`px-2.5 py-2.5 rounded-xl text-left transition-all relative flex items-center gap-2 cursor-pointer ${
              selectedIntent === "send_parcel"
                ? "border-2 border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-2xs"
                : "border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 hover:border-neutral-300"
            }`}
          >
            <Package size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-[11px] sm:text-xs text-neutral-900 dark:text-neutral-100 leading-tight">
                J&apos;envoie un colis
              </h3>
              <p className="hidden sm:block text-[10px] text-neutral-500 dark:text-neutral-400">
                Transporter un paquet ({currentConfig.shortLabel})
              </p>
            </div>
            {selectedIntent === "send_parcel" && (
              <Check size={13} strokeWidth={3} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSelectedIntent("find_luggage")}
            className={`px-2.5 py-2.5 rounded-xl text-left transition-all relative flex items-center gap-2 cursor-pointer ${
              selectedIntent === "find_luggage"
                ? "border-2 border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-2xs"
                : "border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 hover:border-neutral-300"
            }`}
          >
            <Luggage size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-[11px] sm:text-xs text-neutral-900 dark:text-neutral-100 leading-tight">
                Je cherche de l&apos;espace disponible
              </h3>
              <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                Dès 8 € / {currentConfig.capacityUnit}
              </p>
            </div>
            {selectedIntent === "find_luggage" && (
              <Check size={13} strokeWidth={3} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
          </button>
        </div>
      </section>

      {/* 4. Section "Voyageurs disponibles" ou "Colis à transporter" according to selectedIntent */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <span className="w-1.5 h-5 bg-emerald-600 rounded-full inline-block" />
            <span>
              {selectedIntent === "send_parcel" && filteredRequests.length > 0
                ? `Colis & missions à transporter (${currentConfig.shortLabel})`
                : `Voyageurs disponibles (${currentConfig.shortLabel})`}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 tabular-nums">
              {selectedIntent === "send_parcel" && filteredRequests.length > 0
                ? filteredRequests.length
                : filteredTrips.length}
            </span>
          </h2>

          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setSelectedCorridor("");
                setDepartureLocation("");
                setArrivalLocation("");
                setTravelDate("");
                setReferenceNumber("");
                setHasSearched(false);
              }}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Voir tout</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        {/* Requests List when selectedIntent is send_parcel and requests exist */}
        {selectedIntent === "send_parcel" && filteredRequests.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredRequests.map((req) => (
              <UnifiedListingCard
                key={req.id}
                request={req}
                onSelect={() => (onRequest ? onRequest(req) : onSelectTrip?.(filteredTrips[0]))}
                ctaLabel="GO · Prendre en charge"
              />
            ))}
          </div>
        ) : filteredTrips.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTrips.map((trip) => (
              <UnifiedListingCard
                key={trip.id}
                trip={trip}
                capacityUnit={currentConfig.capacityUnit}
                onSelect={() => (onContactTraveler ? onContactTraveler(trip) : onSelectTrip?.(trip))}
                ctaLabel="GO · Contacter & Réserver"
              />
            ))}
          </div>
        ) : (
          /* Virgin State */
          <div className="p-8 sm:p-12 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 flex items-center justify-center mx-auto shadow-xs">
              <ModeIcon size={26} />
            </div>

            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Aucun voyageur {currentConfig.shortLabel} disponible pour cette recherche
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Soyez le premier à proposer votre trajet sur cette ligne et monétisez votre espace disponible auprès des expéditeurs !
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {isFiltered && (
                <button
                  type="button"
                  onClick={() => {
                    setDepartureLocation("");
                    setArrivalLocation("");
                    setTravelDate("");
                    setReferenceNumber("");
                    setSelectedCorridor("");
                    setHasSearched(false);
                  }}
                  className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-bold shadow-xs hover:bg-neutral-50 transition-all cursor-pointer"
                >
                  <span>Tout afficher</span>
                </button>
              )}
              {onPublishTrip && (
                <button
                  type="button"
                  onClick={onPublishTrip}
                  className="inline-flex items-center gap-1.5 h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Proposer un trajet {currentConfig.shortLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 5. Interactive Capacity & Earnings Simulator (Collapsible, collapsed by default) */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-xs">
        <div
          className="flex items-center justify-between p-5 cursor-pointer bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800"
          onClick={() => setShowLuggageSimulator(!showLuggageSimulator)}
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 flex items-center justify-center">
              <ModeIcon size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <span>Simulateur de capacité &amp; gains ({currentConfig.shortLabel})</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800/60">
                  Optionnel
                </span>
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-normal">
                Visualisez l'allocation de votre espace ({currentConfig.capacityUnit}) et l'estimation des gains nets
              </p>
            </div>
          </div>

          <ChevronRight
            size={18}
            className={`text-neutral-400 transition-transform ${showLuggageSimulator ? "rotate-90" : ""}`}
          />
        </div>

        {showLuggageSimulator && (
          <div className="p-5 sm:p-6">
            <LuggageVisualizer transportMode={selectedMode as VisualizerTransportMode} />
          </div>
        )}
      </section>
    </div>
  );
}
