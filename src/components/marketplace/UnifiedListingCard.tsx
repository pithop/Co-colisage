import React from "react";
import {
  ArrowRight,
  Banknote,
  Calendar,
  Car,
  MapPin,
  Package,
  Plane,
  Scale,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Star,
  Train,
  Truck,
} from "lucide-react";
import { PurchaseRequest, Trip, dateLabel, vehicleLabel } from "../../data/marketplace";
import { ActivePlatform } from "../../types/auth";
import { TransportType } from "../../types";
import { Avatar } from "./Avatar";

export const QUICK_CORRIDORS = [
  { label: "Paris → Alger", from: "Paris", to: "Alger" },
  { label: "Marseille → Oran", from: "Marseille", to: "Oran" },
  { label: "Lyon → Constantine", from: "Lyon", to: "Constantine" },
  { label: "Paris → Casablanca", from: "Paris", to: "Casablanca" },
] as const;

/**
 * Strips any regulatory/technical jargon (OACI, eIDAS, LTA, CMR, STEB) from public card labels.
 */
export function stripTechnicalJargon(text?: string): string {
  if (!text) return "";
  return text
    .replace(/\b(OACI|ICAO|eIDAS|LTA|CMR|STEB)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[·•\-]\s*$/g, "")
    .trim();
}

function compactCityLabel(place?: string): string {
  if (!place) return "";
  return stripTechnicalJargon(place)
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/,\s*(France|Algérie|Maroc|Tunisie|Canada|Royaume-Uni)$/i, "")
    .trim();
}

function getTransportBadgeMeta(trip: Trip): {
  Icon: typeof Plane;
  label: string;
} {
  const mode: TransportType = trip.transportType;
  const label = vehicleLabel(trip) || "Avion";
  switch (mode) {
    case "avion":
      return { Icon: Plane, label };
    case "voiture":
      return { Icon: Car, label };
    case "train":
      return { Icon: Train, label };
    case "bateau":
      return { Icon: Ship, label };
    case "camion":
      return { Icon: Truck, label };
    case "dutyfree":
      return { Icon: ShoppingBag, label };
    default:
      return { Icon: Plane, label };
  }
}

export interface UnifiedListingCardProps {
  trip?: Trip;
  request?: PurchaseRequest;
  capacityUnit?: string;
  ctaLabel?: string;
  onSelect?: () => void;
}

/**
 * UnifiedListingCard shared across Explorer, BagAndGo, Voyageur, and ShopAndGo.
 * Scannable layout with lucide-react icons, plain French labels, and light/dark contrast.
 */
export const UnifiedListingCard: React.FC<UnifiedListingCardProps> = ({
  trip,
  request,
  capacityUnit = "kg",
  ctaLabel,
  onSelect,
}) => {
  if (trip) {
    const cleanOrigin = compactCityLabel(trip.origin);
    const cleanDestination = compactCityLabel(trip.destination);
    const cleanName =
      stripTechnicalJargon(trip.travelerName || trip.title?.split("(")[0]) ||
      "Voyageur vérifié";
    const unitPrice = trip.startingPrice ?? trip.pricePerKg ?? 12;
    const ratingVal = (trip.rating ?? 4.9).toFixed(1);
    const { Icon: TransportIcon, label: transportName } = getTransportBadgeMeta(trip);
    const capacityText = trip.availableKg
      ? `${trip.availableKg} ${capacityUnit} disponibles`
      : "Trajet vérifié";

    return (
      <article
        onClick={onSelect}
        className="unified-listing-card group bg-white dark:bg-neutral-900 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-4 shadow-xs transition-all duration-200 hover:border-sky-500/50 dark:hover:border-sky-500/40 hover:shadow-md cursor-pointer flex flex-col gap-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {/* Avatar + Verified dot */}
            <div className="relative shrink-0 mt-0.5">
              <Avatar name={cleanName} src={trip.travelerAvatar} />
              <span
                className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-neutral-900"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  {cleanName}
                </span>
                <ShieldCheck size={13} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-600 dark:text-neutral-300 tabular-nums shrink-0">
                  <Star size={11} className="text-amber-500 fill-amber-500" aria-hidden="true" />
                  <span>{ratingVal}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70 whitespace-nowrap shrink-0">
                  <TransportIcon size={11} className="shrink-0" aria-hidden="true" />
                  <span>{transportName}</span>
                </span>
              </div>

              {/* Clean Full Route Row */}
              <h3 className="font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5 m-0 text-sm tracking-tight leading-snug">
                <MapPin size={13} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span>{cleanOrigin}</span>
                <ArrowRight size={13} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span>{cleanDestination}</span>
              </h3>
            </div>
          </div>

          <strong className="inline-flex items-baseline gap-0.5 text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap shrink-0 bg-slate-50 dark:bg-neutral-800 px-2.5 py-1 rounded-xl border border-slate-200/80 dark:border-neutral-700">
            {unitPrice} €
            <span className="text-[10px] font-semibold text-slate-500 dark:text-neutral-400">
              /{capacityUnit}
            </span>
          </strong>
        </div>

        {/* Clean Footer Action Strip */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-neutral-800">
          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-neutral-300 tabular-nums flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap">
              <Calendar size={12} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{dateLabel(trip.departureDate)}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
              <Scale size={11} className="shrink-0" aria-hidden="true" />
              <span>{capacityText}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold transition-all shadow-2xs whitespace-nowrap cursor-pointer shrink-0"
          >
            <span>{ctaLabel || "Contacter"}</span>
            <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  }

  if (request) {
    const isParcel = request.kind === "parcel";
    const RequestTypeIcon = isParcel ? Package : ShoppingBag;
    const requestTypeLabel = isParcel ? "Colis" : "Shop & Go";
    const cleanOrigin = compactCityLabel(request.origin || "Paris");
    const cleanDestination = compactCityLabel(
      request.destination || request.location || "Alger",
    );
    const cleanBuyer =
      stripTechnicalJargon(request.buyer) || "Membre vérifié";
    const cleanTitle = stripTechnicalJargon(request.title);
    const netGain = request.reward || 35;
    const thumbSrc =
      request.image ||
      (isParcel ? "/images/scene-handover-people.jpg" : "/images/perfume.jpg");

    return (
      <article
        onClick={onSelect}
        className="unified-listing-card group bg-white dark:bg-neutral-900 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-4 shadow-xs transition-all duration-200 hover:border-sky-500/50 dark:hover:border-sky-500/40 hover:shadow-md cursor-pointer flex flex-col gap-3"
      >
        <div className="flex items-start gap-3">
          {/* Square Photo Thumbnail */}
          <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-neutral-800 border border-slate-200/80 dark:border-neutral-700 shrink-0">
            <img
              src={thumbSrc}
              alt={cleanTitle || `${cleanOrigin} - ${cleanDestination}`}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70 text-[10px] font-bold whitespace-nowrap">
                    <RequestTypeIcon size={11} className="shrink-0" aria-hidden="true" />
                    <span>{requestTypeLabel}</span>
                  </span>
                  {request.weightKg ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200/80 dark:border-neutral-700 text-[10px] font-bold tabular-nums whitespace-nowrap">
                      <Scale size={10} className="text-slate-500 dark:text-neutral-400 shrink-0" aria-hidden="true" />
                      <span>{request.weightKg} {capacityUnit}</span>
                    </span>
                  ) : null}
                </div>
                {cleanTitle && (
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-[13px] sm:text-sm leading-snug line-clamp-2 m-0 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                    {cleanTitle}
                  </h3>
                )}
              </div>

              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/25 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap shrink-0">
                <Banknote size={12} className="shrink-0" aria-hidden="true" />
                <span>+{netGain} €</span>
              </span>
            </div>

            {/* Clean Full Route */}
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-neutral-200 flex-wrap">
              <MapPin size={12} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{cleanOrigin}</span>
              <ArrowRight size={11} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{cleanDestination}</span>
            </div>
          </div>
        </div>

        {/* Clean Footer Metadata + CTA */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-neutral-800">
          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-neutral-300 tabular-nums flex-wrap min-w-0">
            {request.date && (
              <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap">
                <Calendar size={11} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span>{dateLabel(request.date)}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-0.5 font-semibold shrink-0">
              <Star size={10} className="text-amber-500 fill-amber-500" aria-hidden="true" />
              <span>4.9</span>
            </span>
            <span className="truncate hidden min-[380px]:inline text-slate-500 dark:text-neutral-400">
              · {cleanBuyer}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold transition-all shadow-2xs whitespace-nowrap cursor-pointer shrink-0"
          >
            <span>{ctaLabel ? "Voir" : "En attente"}</span>
            <ArrowRight size={12} aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  }

  return null;
};

export interface ExploreUnifiedNavigationProps {
  activeSegment: ActivePlatform;
  onSelectSegment: (segment: ActivePlatform) => void;
  selectedCorridor?: string;
  onSelectCorridor: (corridor: { label: string; from: string; to: string }) => void;
}

/**
 * Compact Oceanic-Navy Segmented Mode Switcher (Bag & Go | Voyageur | Shop & Go)
 * matching the client's mobile-first mockups + single-row scrollable corridor pills.
 */
export const ExploreUnifiedNavigation: React.FC<ExploreUnifiedNavigationProps> = ({
  activeSegment,
  onSelectSegment,
  selectedCorridor,
  onSelectCorridor,
}) => {
  const segments: {
    id: ActivePlatform;
    label: string;
    sub: string;
    icon: typeof Package;
  }[] = [
    { id: "bagandgo", label: "Bag&Go", sub: "Expédier", icon: Package },
    { id: "voyageur", label: "Voyageur", sub: "Transporter", icon: Plane },
    { id: "shopandgo", label: "Shop&Go", sub: "Acheter", icon: ShoppingBag },
  ];

  return (
    <div className="explore-unified-nav space-y-2">
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2">
        {/* Oceanic Navy-to-Cyan Mode Bar */}
        <div
          className="w-full lg:w-auto grid grid-cols-3 lg:inline-flex items-center p-1 rounded-full shrink-0 shadow-sm border border-[#0E7490]/30"
          style={{
            background: "linear-gradient(90deg, #0C2340 0%, #0E4A6F 100%)",
          }}
          role="radiogroup"
          aria-label="Choisir le mode d'exploration"
        >
          {segments.map((seg) => {
            const Icon = seg.icon;
            const isSelected = activeSegment === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onSelectSegment(seg.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? "bg-gradient-to-r from-[#06B6D4] to-[#0284C7] text-white shadow-sm"
                    : "text-sky-100/90 hover:text-white"
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <div className="text-left leading-tight">
                  <span className="block">{seg.label}</span>
                  <span className="hidden sm:block text-[9px] font-medium opacity-85">{seg.sub}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Single-Line Horizontal Scrollable Corridor Rail */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-1 px-1"
          role="group"
          aria-label="Corridors rapides"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white dark:bg-neutral-800 border border-slate-200/80 dark:border-neutral-700 text-[#0284C7] shrink-0">
            <MapPin size={11} />
          </span>
          {QUICK_CORRIDORS.map((corridor) => {
            const isActive = selectedCorridor === corridor.label;
            return (
              <button
                key={corridor.label}
                type="button"
                onClick={() => onSelectCorridor(corridor)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-[#0C2340] text-white border-[#0C2340] shadow-2xs"
                    : "bg-white dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 border-slate-200/90 dark:border-neutral-700 hover:border-[#0284C7]/50"
                }`}
              >
                {corridor.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
