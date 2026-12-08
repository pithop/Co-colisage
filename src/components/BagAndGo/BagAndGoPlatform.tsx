import React, { useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Euro,
  FileText,
  Home,
  MapPin,
  Maximize2,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Zap,
  ArrowLeftRight,
} from 'lucide-react';
import { Trip, PurchaseRequest } from '../../data/marketplace';
import { useAuth } from '../../context/AuthContext';
import { ParcelVisualizer } from '../marketplace/ParcelVisualizer';
import { CityAutocomplete } from '../common/CityAutocomplete';
import {
  ExploreUnifiedNavigation,
  UnifiedListingCard,
} from '../marketplace/UnifiedListingCard';

export interface BagAndGoPlatformProps {
  trips: Trip[];
  requests: PurchaseRequest[];
  onTrip?: (trip: Trip) => void;
  onRequest?: (request: PurchaseRequest) => void;
  onPublishParcel?: () => void;
  onPublishRequest?: () => void;
  onTracking?: () => void;
  onAddRequest?: (request: PurchaseRequest) => void;
}

interface PresetFormat {
  id: string;
  name: string;
  desc: string;
  length: number;
  width: number;
  height: number;
  defaultKg: number;
  recommendedPrice: number;
}

const PRESET_FORMATS: PresetFormat[] = [
  {
    id: 'enveloppe',
    name: 'Enveloppe A4',
    desc: 'Documents, passeports, plis urgents',
    length: 32,
    width: 23,
    height: 3,
    defaultKg: 0.4,
    recommendedPrice: 20,
  },
  {
    id: 'chaussures',
    name: 'Boîte à chaussures',
    desc: 'Sneakers, flacons, cosmétiques, high-tech',
    length: 35,
    width: 25,
    height: 14,
    defaultKg: 1.8,
    recommendedPrice: 35,
  },
  {
    id: 'standard',
    name: 'Carton standard',
    desc: 'Vêtements, coffrets, cadeaux, souvenirs',
    length: 40,
    width: 30,
    height: 20,
    defaultKg: 3.5,
    recommendedPrice: 50,
  },
  {
    id: 'cabine',
    name: 'Format Valise cabine',
    desc: 'Bagage cabine plein, textiles denses',
    length: 55,
    width: 40,
    height: 23,
    defaultKg: 8.0,
    recommendedPrice: 90,
  },
  {
    id: 'grand',
    name: 'Grand carton XL',
    desc: 'Gros volume, matériel ménager, artisanat',
    length: 60,
    width: 45,
    height: 35,
    defaultKg: 14.0,
    recommendedPrice: 140,
  },
];

export const BagAndGoPlatform: React.FC<BagAndGoPlatformProps> = ({
  trips: _trips,
  requests,
  onTrip: _onTrip,
  onRequest,
  onPublishParcel: _onPublishParcel,
  onPublishRequest: _onPublishRequest,
  onTracking,
  onAddRequest,
}) => {
  const { user, activePlatform, setActivePlatform } = useAuth();
  const [selectedCorridor, setSelectedCorridor] = useState<string>('');

  // Category
  const [category, setCategory] = useState('Pharmacie & Médical');

  // Format preset or custom
  const [selectedPreset, setSelectedPreset] = useState<string>('chaussures');
  const [isCustomDimensions, setIsCustomDimensions] = useState(false);

  // Exact dimensions (in cm)
  const [lengthCm, setLengthCm] = useState(35);
  const [widthCm, setWidthCm] = useState(25);
  const [heightCm, setHeightCm] = useState(14);

  // Weight (in kg)
  const [weightKg, setWeightKg] = useState(1.8);

  // Computed volume (L) and volumetric weight (IATA: L*W*H / 5000)
  const volumeLitres = Number(((lengthCm * widthCm * heightCm) / 1000).toFixed(1));
  const volumetricWeightKg = Number(((lengthCm * widthCm * heightCm) / 5000).toFixed(1));
  const billableWeightKg = Math.max(weightKg, volumetricWeightKg);

  // Logistics: Drop-off & Handover
  const [pickupOption, setPickupOption] = useState<'station_dropoff' | 'home_pickup'>('station_dropoff');
  const [deliveryOption, setDeliveryOption] = useState<'station_meetup' | 'home_delivery'>('station_meetup');

  // Special Handling Tags
  const [isFragile, setIsFragile] = useState(false);
  const [hasLithiumBattery, setHasLithiumBattery] = useState(false);
  const [isTamperSealed, setIsTamperSealed] = useState(true);
  const [hasInvoice, setHasInvoice] = useState(true);

  // Locations & routing
  const [departureCity, setDepartureCity] = useState('Alger');
  const [destination, setDestination] = useState('Paris, France');
  const [urgency, setUrgency] = useState('Normal');
  const [recipient, setRecipient] = useState('');
  const [proposedPrice, setProposedPrice] = useState('35');
  const [parcelNotes, setParcelNotes] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // UI state — Feed-First: show existing offers & carriers immediately; toggle Express form on click
  const [activeView, setActiveView] = useState<'send' | 'browse'>('browse');
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState(false);
  const [publishedNotice, setPublishedNotice] = useState(false);
  const [carrierOrigin, setCarrierOrigin] = useState('');
  const [carrierDestination, setCarrierDestination] = useState('');

  // Filter existing requests
  const parcelRequests = requests.filter((r) => r.kind === 'parcel');

  // Update preset
  const handleSelectPreset = (preset: PresetFormat) => {
    setSelectedPreset(preset.id);
    setIsCustomDimensions(false);
    setLengthCm(preset.length);
    setWidthCm(preset.width);
    setHeightCm(preset.height);
    setWeightKg(preset.defaultKg);
    setProposedPrice(String(preset.recommendedPrice));
  };

  // Photo upload simulation
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setPhotoPreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Price calculations
  const priceNum = parseFloat(proposedPrice) || 35;
  const pickupFee = pickupOption === 'home_pickup' ? 8 : 0;
  const deliveryFee = deliveryOption === 'home_delivery' ? 10 : 0;
  const totalShipperCost = priceNum + pickupFee + deliveryFee;
  const travelerNetReward = Math.round(priceNum * 0.85 + pickupFee * 0.75 + deliveryFee * 0.75);

  // Handle direct publication
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const tagsList = [
      isFragile ? 'Fragile' : null,
      hasLithiumBattery ? 'Batterie Lithium' : null,
      isTamperSealed ? 'Scellé sécurisé' : null,
      hasInvoice ? 'Facture fournie' : null,
    ].filter(Boolean).join(', ');

    const newRequest: PurchaseRequest = {
      id: `req-parcel-${Date.now()}`,
      title: `Colis ${category} · ${lengthCm}×${widthCm}×${heightCm} cm (${weightKg} kg)`,
      origin: departureCity,
      destination: destination || 'Paris, France',
      date: new Date().toISOString().slice(0, 10),
      budget: totalShipperCost,
      reward: travelerNetReward,
      image: photoPreview || '/images/scene-handover-people.jpg',
      buyer: user?.name || recipient || 'Expéditeur vérifié',
      specifications: `Dimensions: ${lengthCm}×${widthCm}×${heightCm} cm (${volumeLitres}L) · Poids réel: ${weightKg} kg · Facturé: ${billableWeightKg} kg · Prise en charge: ${pickupOption === 'home_pickup' ? 'Domicile (+8€)' : 'Rendez-vous'} · Livraison: ${deliveryOption === 'home_delivery' ? 'Domicile (+10€)' : 'Main propre'} · Tags: ${tagsList || 'Standard'} · Urgence: ${urgency}${parcelNotes ? ` · Note: ${parcelNotes}` : ''}`,
      location: destination || 'Paris, France',
      kind: 'parcel',
      status: 'available',
      flexibility: urgency === 'Très urgent' ? 'urgent' : 'week',
      declaredValue: priceNum,
      declaredCurrency: 'EUR',
      recipientName: recipient || undefined,
    };

    if (onAddRequest) {
      onAddRequest(newRequest);
    } else if (onRequest) {
      onRequest(newRequest);
    }

    setActiveView('browse');
    setPublishedNotice(true);
    setTimeout(() => setPublishedNotice(false), 4500);
  };

  return (
    <div className="bagandgo-platform-container max-w-5xl mx-auto px-3.5 sm:px-4 py-3 sm:py-4 space-y-4 sm:space-y-6 pb-40 text-left">
      {/* Unified Navigation: Compact 3-Mode Switcher + Single-Row Corridor Rail */}
      <ExploreUnifiedNavigation
        activeSegment={activePlatform}
        onSelectSegment={(seg) => setActivePlatform(seg)}
        selectedCorridor={selectedCorridor}
        onSelectCorridor={(c) => {
          setSelectedCorridor(c.label);
          setDepartureCity(c.from);
          setDestination(c.to);
          setCarrierOrigin(c.from);
          setCarrierDestination(c.to);
        }}
      />

      {/* 1. Compact Oceanic Hero Banner with Express Publish Button */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0C2340] text-white shadow-sm border border-sky-900/30 p-3 sm:p-5">
        <div className="absolute inset-0 z-0" aria-hidden="true">
          <img
            src="/images/scene-handover-people.jpg"
            alt=""
            className="w-full h-full object-cover object-center"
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
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-[15px] sm:text-2xl font-extrabold tracking-tight text-white leading-snug">
              Expédiez vos colis au millimètre près en toute confiance
            </h1>
            <p className="hidden sm:block text-xs sm:text-sm text-sky-100/95 leading-relaxed max-w-xl">
              Consultez les offres actives ci-dessous ou publiez votre colis en 30 secondes.
            </p>
          </div>
        </div>
      </section>

      {/* Confirmation Toast (only standalone when App global toast is absent) */}
      {publishedNotice && !onAddRequest && (
        <div className="p-4 rounded-2xl bg-emerald-600 text-white font-bold text-xs sm:text-sm shadow-md flex items-center gap-2 animate-in fade-in slide-in-from-top duration-300">
          <CheckCircle2 size={18} strokeWidth={2.5} />
          <span>Votre demande d'expédition a été enregistrée avec succès et transmise aux transporteurs !</span>
        </div>
      )}

      {/* 2-Segment Control: Offres & Transporteurs (Default) vs Express Form */}
      <div className="grid grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] sm:grid-cols-2 p-1 rounded-2xl bg-neutral-100 dark:bg-neutral-800/80 max-w-lg mx-auto border border-neutral-200 dark:border-neutral-700 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveView('browse')}
          className={`h-11 px-2 sm:px-4 rounded-xl text-[11px] sm:text-sm font-extrabold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer min-w-0 ${
            activeView === 'browse'
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Truck size={14} className={`shrink-0 ${activeView === 'browse' ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
          <span className="truncate">Offres ({_trips.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('send')}
          className={`h-11 px-2 sm:px-4 rounded-xl text-[11px] sm:text-sm font-extrabold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer min-w-0 ${
            activeView === 'send'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Plus size={14} className="shrink-0" />
          <span className="truncate">Publier un colis (30 s)</span>
        </button>
      </div>

      {activeView === 'browse' && (() => {
        const filteredTrips = _trips.filter((trip) => {
          const matchOrigin = !carrierOrigin || trip.origin.toLowerCase().includes(carrierOrigin.toLowerCase());
          const matchDestination = !carrierDestination || trip.destination.toLowerCase().includes(carrierDestination.toLowerCase());
          return matchOrigin && matchDestination;
        });

        return (
          <section className="space-y-4 animate-in fade-in duration-200">
            {/* Compact 1-Row Route Filter (Fits Cleanly on Mobile Above Publications!) */}
            <div className="p-3 sm:p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xs space-y-2">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1.5 sm:gap-2.5 items-center">
                <CityAutocomplete
                  name="carrierOrigin"
                  value={carrierOrigin}
                  onChange={setCarrierOrigin}
                  placeholder="Départ (Paris...)"
                />

                <button
                  type="button"
                  onClick={() => {
                    const temp = carrierOrigin;
                    setCarrierOrigin(carrierDestination);
                    setCarrierDestination(temp);
                  }}
                  title="Inverser les villes"
                  aria-label="Inverser les villes"
                  className="w-9 h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
                >
                  <ArrowLeftRight size={14} />
                </button>

                <CityAutocomplete
                  name="carrierDestination"
                  value={carrierDestination}
                  onChange={setCarrierDestination}
                  placeholder="Arrivée (Alger...)"
                />
              </div>
              {(carrierOrigin || carrierDestination) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setCarrierOrigin('');
                      setCarrierDestination('');
                    }}
                    className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Effacer les filtres
                  </button>
                </div>
              )}
            </div>

            {/* Recent Parcel Requests Immediately Visible (Client Mockup #3!) */}
            {parcelRequests.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <span className="w-1.5 h-4 bg-indigo-500 rounded-full inline-block" />
                    <span>Colis demandés récents</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 tabular-nums">
                      {parcelRequests.length}
                    </span>
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {parcelRequests.map((req) => (
                    <UnifiedListingCard
                      key={req.id}
                      request={req}
                      onSelect={() => onRequest?.(req)}
                      ctaLabel="Transporter"
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <h2 className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <span className="w-1.5 h-4 bg-indigo-600 rounded-full inline-block" />
                <span>Trajets &amp; transporteurs acceptant des colis</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 tabular-nums">
                  {filteredTrips.length}
                </span>
              </h2>
            </div>

            {filteredTrips.length === 0 ? (
              <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-2.5">
                <h3 className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
                  Aucun transporteur trouvé pour cet itinéraire précis
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveView('send')}
                  className="inline-flex items-center gap-1.5 h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <Package size={14} />
                  <span>Publier mon colis sur ce trajet</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredTrips.map((trip) => (
                  <UnifiedListingCard
                    key={trip.id}
                    trip={trip}
                    onSelect={() => _onTrip?.(trip)}
                    ctaLabel="Réserver"
                  />
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* 2. Express 30-Second Parcel Creation Form (Progressive Disclosure) */}
      <form onSubmit={handleSubmit} className={`space-y-4 ${activeView === 'browse' ? 'hidden' : ''}`}>
        {/* EXPRESS CORE CARD: 3 Essential Fields -> Post in < 30 seconds */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-xs sm:text-sm text-neutral-900 dark:text-neutral-100">
              <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <Zap size={13} />
              </span>
              <span>Publication Express · Moins de 30 secondes</span>
            </div>
            <span className="text-[11px] bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-2.5 py-0.5 rounded-full font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums">
              Volume : {volumeLitres} L · Poids volumétrique : {volumetricWeightKg} kg
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-5">
            {/* Step 1: Trajet (Départ ↔ Arrivée + 1-Tap Corridors) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                  1. Itinéraire du colis
                </label>
                <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">Monde entier</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Départ
                  </label>
                  <CityAutocomplete
                    name="departureCity"
                    value={departureCity}
                    onChange={setDepartureCity}
                    placeholder="Ex : Alger, Paris, Marseille..."
                    required
                  />
                </div>

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      const temp = departureCity;
                      setDepartureCity(destination);
                      setDestination(temp);
                    }}
                    title="Inverser le sens du trajet"
                    aria-label="Inverser le sens du trajet"
                    className="w-11 h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition-all cursor-pointer active:scale-95"
                  >
                    <ArrowLeftRight size={16} />
                  </button>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Destination
                  </label>
                  <CityAutocomplete
                    name="destination"
                    value={destination}
                    onChange={setDestination}
                    placeholder="Ex : Paris, Alger, Montréal..."
                    required
                  />
                </div>
              </div>
            </div>

            {/* Step 2: Format en 1 clic + Poids */}
            <div className="space-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <label className="block text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                2. Format du colis en 1 clic (remplit poids, volume et prix)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PRESET_FORMATS.map((preset) => {
                  const isSelected = selectedPreset === preset.id && !isCustomDimensions;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`p-2.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer ${
                        isSelected
                          ? 'border-2 border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                          <Check size={10} strokeWidth={3} />
                        </div>
                      )}
                      <div>
                        <span className="font-extrabold text-xs text-neutral-900 dark:text-neutral-100 block pr-4">
                          {preset.name}
                        </span>
                        <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold block mt-0.5 tabular-nums">
                          ~{preset.defaultKg} kg · {preset.recommendedPrice} €
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Compact Weight Slider */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                    Ajuster le poids réel
                  </label>
                  <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {weightKg} kg (facturé IATA : {billableWeightKg} kg)
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="35"
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setWeightKg(val);
                    setProposedPrice(String(Math.round(18 + val * 11)));
                  }}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>
            </div>

            {/* Step 3: Prix & Publication Immédiate */}
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 tabular-nums">
              <div className="flex items-center gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    3. Votre budget (€)
                  </label>
                  <div className="relative w-32">
                    <Euro size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                    <input
                      type="number"
                      min="10"
                      value={proposedPrice}
                      onChange={(e) => setProposedPrice(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                    />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-extrabold text-xs whitespace-nowrap">
                    Gain voyageur : ~{travelerNetReward} €
                  </span>
                  <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                    Total séquestre : <strong className="text-neutral-900 dark:text-neutral-100">{totalShipperCost} €</strong>
                  </span>
                </div>
              </div>

              <button
                type="submit"
                className="h-11 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer shadow-sm whitespace-nowrap"
              >
                <Send size={16} strokeWidth={2.4} />
                <span>Publier ma demande de colis ({billableWeightKg} kg)</span>
              </button>
            </div>
          </div>
        </div>

        {/* COLLAPSIBLE ADVANCED OPTIONS (Dimensions exactes, Simulateur 3D, Logistique, Sécurité, Photo, Destinataire) */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedOptions(!showAdvancedOptions)}
            aria-expanded={showAdvancedOptions}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Maximize2 size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs sm:text-sm font-extrabold text-neutral-900 dark:text-neutral-100">
                  Options avancées (facultatif)
                </span>
                <span className="block text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  Dimensions exactes (L×l×H), simulateur 3D, enlèvement domicile, fragile, photo, destinataire
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-bold text-neutral-700 dark:text-neutral-300 shrink-0">
              {showAdvancedOptions ? 'Masquer' : 'Afficher'}
            </span>
          </button>

          {showAdvancedOptions && (
            <div className="p-4 sm:p-5 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-5">
              {/* Interactive 3D Parcel Visualizer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-900 dark:text-neutral-200 flex items-center gap-1.5">
                    <Sparkles size={14} className="text-indigo-600 dark:text-indigo-400" />
                    Simulateur de Colis Dynamique 3D
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowVisualizer(!showVisualizer)}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {showVisualizer ? 'Masquer 3D' : 'Ouvrir 3D'}
                  </button>
                </div>
                {showVisualizer && (
                  <ParcelVisualizer
                    initialWeight={weightKg}
                    initialCategory={category}
                    onWeightChange={(newKg) => {
                      setWeightKg(newKg);
                      setProposedPrice(String(Math.round(18 + newKg * 11)));
                    }}
                  />
                )}
              </div>

              {/* Custom Dimensions (L x W x H) */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                  <Maximize2 size={13} className="text-indigo-600 dark:text-indigo-400" />
                  Dimensions exactes (cm)
                </span>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Longueur (cm)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="150"
                      value={lengthCm}
                      onChange={(e) => {
                        setIsCustomDimensions(true);
                        setLengthCm(Number(e.target.value) || 10);
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Largeur (cm)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="150"
                      value={widthCm}
                      onChange={(e) => {
                        setIsCustomDimensions(true);
                        setWidthCm(Number(e.target.value) || 10);
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Hauteur (cm)
                    </label>
                    <input
                      type="number"
                      min="2"
                      max="150"
                      value={heightCm}
                      onChange={(e) => {
                        setIsCustomDimensions(true);
                        setHeightCm(Number(e.target.value) || 5);
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* Category Chips */}
              <div>
                <label className="block text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-2">
                  Catégorie de contenu
                </label>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Catégorie de marchandise">
                  {[
                    "Pharmacie & Médical",
                    "High-Tech & Électronique",
                    "Textile & Vêtements",
                    "Documents & Papiers",
                    "Cosmétiques & Parfums",
                    "Alimentation & Terroir",
                    "Pièces auto & Outillage",
                    "Autre",
                  ].map((catId) => (
                    <button
                      key={catId}
                      type="button"
                      className={`text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                        category === catId
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-neutral-300"
                      }`}
                      aria-pressed={category === catId}
                      onClick={() => setCategory(catId)}
                    >
                      {catId}
                    </button>
                  ))}
                </div>
              </div>

              {/* Logistics: Pickup & Delivery */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                    Collecte (Départ)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickupOption('station_dropoff')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                      pickupOption === 'station_dropoff'
                        ? 'border-2 border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800/40'
                    }`}
                  >
                    <MapPin size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="font-bold text-xs text-neutral-900 dark:text-neutral-100">Dépôt au voyageur (Gratuit)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickupOption('home_pickup')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                      pickupOption === 'home_pickup'
                        ? 'border-2 border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800/40'
                    }`}
                  >
                    <Home size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="font-bold text-xs text-neutral-900 dark:text-neutral-100">Enlèvement à domicile (+8 €)</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                    Remise (Arrivée)
                  </label>
                  <button
                    type="button"
                    onClick={() => setDeliveryOption('station_meetup')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                      deliveryOption === 'station_meetup'
                        ? 'border-2 border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800/40'
                    }`}
                  >
                    <User size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="font-bold text-xs text-neutral-900 dark:text-neutral-100">Remise en main propre (Inclus)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryOption('home_delivery')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                      deliveryOption === 'home_delivery'
                        ? 'border-2 border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800/40'
                    }`}
                  >
                    <Home size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="font-bold text-xs text-neutral-900 dark:text-neutral-100">Livraison à domicile (+10 €)</span>
                  </button>
                </div>
              </div>

              {/* Security Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/40 cursor-pointer">
                  <span className="flex items-center gap-2 font-bold text-xs text-neutral-900 dark:text-neutral-100">
                    <AlertTriangle size={15} className="text-amber-500" />
                    Colis Fragile
                  </span>
                  <input type="checkbox" checked={isFragile} onChange={(e) => setIsFragile(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/40 cursor-pointer">
                  <span className="flex items-center gap-2 font-bold text-xs text-neutral-900 dark:text-neutral-100">
                    <BatteryCharging size={15} className="text-indigo-600 dark:text-indigo-400" />
                    Batterie Lithium incluse
                  </span>
                  <input type="checkbox" checked={hasLithiumBattery} onChange={(e) => setHasLithiumBattery(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/40 cursor-pointer">
                  <span className="flex items-center gap-2 font-bold text-xs text-neutral-900 dark:text-neutral-100">
                    <ShieldCheck size={15} className="text-emerald-500" />
                    Scellé de sécurité numéroté
                  </span>
                  <input type="checkbox" checked={isTamperSealed} onChange={(e) => setIsTamperSealed(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/40 cursor-pointer">
                  <span className="flex items-center gap-2 font-bold text-xs text-neutral-900 dark:text-neutral-100">
                    <FileText size={15} className="text-neutral-600 dark:text-neutral-400" />
                    Facture / Justificatif joint
                  </span>
                  <input type="checkbox" checked={hasInvoice} onChange={(e) => setHasInvoice(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                </label>
              </div>

              {/* Recipient, Notes & Photo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Destinataire (Nom &amp; Téléphone)
                  </label>
                  <div className="relative">
                    <User size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                    <input
                      type="text"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="Nom du destinataire (code PIN)"
                      className="w-full h-11 pl-10 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Instructions / Description
                  </label>
                  <div className="relative">
                    <FileText size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                    <input
                      type="text"
                      value={parcelNotes}
                      onChange={(e) => setParcelNotes(e.target.value)}
                      placeholder="Ex : Boîte scellée, cabine uniquement..."
                      className="w-full h-11 pl-10 pr-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* Urgence d'expédition */}
              <div>
                <span className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Urgence souhaitée
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['Normal', 'Urgent', 'Très urgent'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setUrgency(level)}
                      className={`h-11 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        urgency === level
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-neutral-50 dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <label className="relative flex items-center justify-center p-3 h-20 rounded-xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/40 hover:border-indigo-500 cursor-pointer transition-all overflow-hidden">
                {photoPreview ? (
                  <img src={photoPreview} alt="Colis" className="w-full h-full object-cover rounded-lg" />
                ) : (
                  <div className="flex items-center gap-2.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    <Camera size={16} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Ajouter une photo du colis (facultatif)</span>
                  </div>
                )}
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
              </label>
            </div>
          )}
        </div>
      </form>

      {/* 4. Section "Mes demandes récentes" */}
      <section className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <span className="w-1.5 h-5 bg-indigo-600 rounded-full inline-block" />
            <span>Mes demandes d'envoi récentes</span>
            {parcelRequests.length > 0 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                {parcelRequests.length}
              </span>
            )}
          </h2>

          {onTracking && (
            <button
              type="button"
              onClick={onTracking}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Voir tout</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        {parcelRequests.length > 0 ? (
          <div className="grid grid-cols-1 gap-3.5">
            {parcelRequests.map((req) => (
              <UnifiedListingCard
                key={req.id}
                request={req}
                onSelect={() => onRequest?.(req)}
                ctaLabel="Voir ma demande"
              />
            ))}
          </div>
        ) : (
          <div className="p-8 sm:p-10 rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 flex items-center justify-center mx-auto shadow-xs">
              <Package size={26} />
            </div>

            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
                Aucune demande d'envoi pour le moment
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Remplissez les informations ci-dessus et cliquez sur « Publier ma demande » pour trouver un voyageur certifié.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 5. Floating Native-Style Mobile Action Capsule */}
      {activeView === 'send' && (
        <div className="fixed bottom-[calc(70px+env(safe-area-inset-bottom,0px))] inset-x-3 z-30 px-3.5 py-2 rounded-2xl bg-neutral-900/95 dark:bg-neutral-800/95 backdrop-blur-xl text-white border border-white/10 flex items-center justify-between gap-2.5 sm:hidden shadow-xl">
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold text-neutral-300 uppercase tracking-wider tabular-nums">
              {weightKg} kg · {category.split("&")[0].trim()}
            </span>
            <span className="text-xs font-extrabold text-white truncate block">
              {departureCity} → {destination}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all shrink-0 cursor-pointer whitespace-nowrap tabular-nums"
          >
            <Send size={13} />
            <span>Publier ({proposedPrice} €)</span>
          </button>
        </div>
      )}
    </div>
  );
};
