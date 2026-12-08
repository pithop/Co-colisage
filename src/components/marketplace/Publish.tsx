import { lazy, Suspense, useState } from "react";
import type { RadarMovement } from "../../services/flightFerryRadarApi";
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Building2,
  Calendar,
  Car,
  Clock,
  Coffee,
  Euro,
  FileText,
  Hash,
  Link2,
  Luggage,
  MapPin,
  Package,
  Plane,
  Ruler,
  Scale,
  ScanLine,
  ShieldCheck,
  Ship,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Train,
  Truck,
} from "lucide-react";
import {
  acceptedCategories,
  PurchaseRequest,
  ShoppingItem,
  Trip,
} from "../../data/marketplace";
import { Dialog } from "./Dialog";
import { PhotoGallery } from "./PhotoGallery";
import { ParcelComposer } from "./ParcelComposer";
import { localActorId } from "../../services/uploads";
import { CityAutocomplete } from "../common/CityAutocomplete";
const TicketScannerModal = lazy(() =>
  import("../Modals/TicketScannerModal").then((m) => ({
    default: m.TicketScannerModal,
  })),
);
const shoppingSuggestions = [
  {
    name: "Dior Sauvage 100ml",
    price: 125,
    specifications:
      "Eau de parfum, flacon 100 ml, neuf et scellé, avec ticket de caisse.",
  },
  {
    name: "AirPods Pro 2 USB-C",
    price: 279,
    specifications:
      "2e génération, boîtier USB-C, neufs et scellés, avec facture.",
  },
  {
    name: "Caudalie Sérum Éclat",
    price: 38,
    specifications:
      "Sérum éclat Vinoperfect 30 ml, neuf et scellé, avec ticket de caisse.",
  },
  {
    name: "Chocolats Valrhona CDG",
    price: 32,
    specifications:
      "Coffret de chocolats Valrhona à Paris CDG, emballage intact, date de conservation à vérifier.",
  },
];
const transports = [
  { value: "avion", label: "Avion", detail: "Cabine & soute", Icon: Plane },
  {
    value: "voiture",
    label: "Voiture",
    detail: "Banquette & coffre",
    Icon: Car,
  },
  {
    value: "train",
    label: "Train",
    detail: "TGV & bagages",
    Icon: Train,
  },
  {
    value: "bateau",
    label: "Bateau",
    detail: "Fret maritime & ferry",
    Icon: Ship,
  },
  {
    value: "camion",
    label: "Camionnette",
    detail: "Grand volume & utilitaire",
    Icon: Truck,
  },
] as const;
const corridors = [
  {
    origin: "Paris",
    destination: "Alger",
    from: "CDG",
    to: "ALG",
    label: "Paris CDG → Alger ALG",
  },
  {
    origin: "Marseille",
    destination: "Oran",
    from: "MRS",
    to: "ORN",
    label: "Marseille MRS → Oran ORN",
  },
  {
    origin: "Lyon",
    destination: "Casablanca",
    from: "LYS",
    to: "CMN",
    label: "Lyon LYS → Casablanca CMN",
  },
  {
    origin: "Paris",
    destination: "Tunis",
    from: "CDG",
    to: "TUN",
    label: "Paris → Tunis TUN",
  },
];
const categoryIcons = {
  Électronique: Smartphone,
  Mode: Shirt,
  Cosmétiques: Sparkles,
  Documents: FileText,
  Terroir: Coffee,
};
export function Publish({
  mode,
  name,
  onClose,
  onRequest,
  onTrip,
  onScan: _onScan,
  defaultAutoAccept = false,
  ownerId = localActorId(),
  initialKind,
  initialRoute,
}: {
  initialRoute?: RadarMovement;
  mode: "requests" | "trips";
  name: string;
  onClose: () => void;
  onRequest: (r: PurchaseRequest) => void;
  onTrip: (t: Trip) => void;
  onScan: () => void;
  defaultAutoAccept?: boolean;
  ownerId?: string;
  initialKind?: "requests" | "trips" | "parcel";
}) {
  const [kind, setKind] = useState<"requests" | "trips" | "parcel">(
    initialKind || mode,
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [professional, setProfessional] = useState(false);
  const [items, setItems] = useState<ShoppingItem[]>([
    {
      id: crypto.randomUUID(),
      name: "",
      url: "",
      specifications: "",
      price: 0,
    },
  ]);
  const changeItem = (id: string, change: Partial<ShoppingItem>) =>
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  const [vehicle, setVehicle] = useState<Trip["transportType"]>("voiture");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [allowance, setAllowance] = useState(23);
  const [fare, setFare] = useState(120);
  const weight = Math.max(0, Number(draft.weight) || 0);
  const price = Math.max(0, Number(draft.price) || 0);
  const gain = weight * price;
  const corridor = corridors.find(
    (route) => route.origin === origin && route.destination === destination,
  );
  const currency = (amount: number) =>
    new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(amount);
  const totalPurchase =
    items[0].price +
    items
      .slice(1)
      .reduce((total, item) => total + Math.round(item.price * 100) / 100, 0);
  const submit = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const str = (key: string) => String(data.get(key) || "").trim();
    const num = (key: string) => Number(data.get(key));
    if (kind === "requests")
      onRequest({
        id: crypto.randomUUID(),
        ownerId,
        kind: "shopping",
        items: items.map((item, index) =>
          index
            ? item
            : {
                ...item,
                name: str("title"),
                specifications: str("specifications"),
                price: num("budget"),
              },
        ),
        title:
          str("title") +
          (items.length > 1
            ? ` + ${items.length - 1} article${items.length > 2 ? "s" : ""}`
            : ""),
        buyer: name,
        origin: str("origin"),
        destination: str("destination"),
        location: str("location") || str("destination"),
        specifications: str("specifications"),
        date: str("date"),
        budget: totalPurchase,
        reward: num("reward"),
        serviceGross: Math.round((num("reward") * 100) / 0.85) / 100,
        platformFee:
          Math.round((num("reward") * 100) / 0.85) / 100 - num("reward"),
        image: items[0].photo?.data || "/images/parcel.svg",
        weightKg: str("weightKg") ? num("weightKg") : undefined,
      });
    else
      onTrip({
        id: crypto.randomUUID(),
        title: `${str("origin")} → ${str("destination")}`,
        ownerId,
        professional: professional
          ? {
              companyName: str("companyName"),
              registration: str("registration"),
              volume: num("volume"),
            }
          : undefined,
        travelerName: name,
        travelerAvatar: "",
        rating: 0,
        reviewsCount: 0,
        origin: str("origin"),
        destination: str("destination"),
        originCode: corridor?.from || "",
        destinationCode: corridor?.to || "",
        departureDate: str("date"),
        departureTime: str("time"),
        transportType: vehicle,
        transportLabel: str("label"),
        availableKg: num("weight"),
        pricePerKg: num("price"),
        image: "",
        description: str("description"),
        canCarryParcel: true,
        capacity: `${num("weight")} kg disponibles`,
        dimensions: str("dimensions"),
        flightNumber:
          vehicle === "avion" ? str("flightNumber").toUpperCase() : undefined,
        autoAccept: data.has("autoAccept"),
        canBuyProduct: data.has("canBuyProduct"),
        acceptedCategories: acceptedCategories.filter((category) =>
          data.getAll("categories").includes(category),
        ),
      });
    onClose();
  };
  const totalServiceGross =
    Math.round(((Number(draft.reward) || 0) * 100) / 0.85) / 100;
  const totalPlatformFee = totalServiceGross - (Number(draft.reward) || 0);
  const totalEstimatedBudget = totalPurchase + totalServiceGross;

  const publishInputBase =
    "!w-full !h-11 !rounded-xl !border !border-neutral-200 dark:!border-neutral-800 !bg-white dark:!bg-neutral-900 !text-sm !text-neutral-900 dark:!text-neutral-100 placeholder:!text-neutral-400 dark:placeholder:!text-neutral-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/20 focus:!border-indigo-500 transition-colors";
  const publishInputIcon =
    "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500";
  const ActiveVehicleIcon =
    transports.find((t) => t.value === vehicle)?.Icon || Car;

  return (
    <Dialog title="Publier une annonce" onClose={onClose} wide>
      <div className="space-y-5 bg-neutral-50 dark:bg-neutral-950 p-3.5 sm:p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {/* Carte d'action principale : Scanner OCR de billet (TicketScannerModal) en haut du formulaire */}
        <section
          aria-label="Scanner OCR de billet"
          className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ScanLine size={22} />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  OCR Billet Automatique
                </span>
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">
                  Franchise 10 kg → 23 kg détectée
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100">
                Scanner mon billet d’avion ou de traversée
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Importez votre billet (PDF ou photo) pour extraire automatiquement le vol, les dates et votre franchise bagage vérifiée.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="w-full sm:w-auto h-11 shrink-0 inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
          >
            <ScanLine size={16} />
            <span>Scanner mon billet</span>
            <ArrowRight size={15} />
          </button>
        </section>

        {/* Sélecteur d'univers unifié */}
        <div
          className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800"
          role="group"
          aria-label="Type d'annonce"
        >
          <button
            type="button"
            aria-pressed={kind === "requests"}
            onClick={() => setKind("requests")}
            className={`h-11 px-2 sm:px-3 rounded-xl font-bold text-[11px] sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-0 ${
              kind === "requests"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
            }`}
          >
            <ShoppingBag size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Demande d’achat</span>
          </button>
          <button
            type="button"
            aria-pressed={kind === "parcel"}
            onClick={() => setKind("parcel")}
            className={`h-11 px-2 sm:px-3 rounded-xl font-bold text-[11px] sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-0 ${
              kind === "parcel"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
            }`}
          >
            <Package size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Envoi de colis</span>
          </button>
          <button
            type="button"
            aria-pressed={kind === "trips"}
            onClick={() => setKind("trips")}
            className={`h-11 px-2 sm:px-3 rounded-xl font-bold text-[11px] sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-0 ${
              kind === "trips"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
            }`}
          >
            <Plane size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Trajet</span>
          </button>
        </div>

        {kind === "parcel" ? (
          <ParcelComposer
            initialRoute={initialRoute}
            name={name}
            ownerId={ownerId}
            onPublish={(request) => {
              onRequest(request);
              onClose();
            }}
          />
        ) : (
          <form
            key={kind}
            className="publish-form premium-publish space-y-5"
            onChange={(event) => {
              const values = new FormData(event.currentTarget);
              setDraft(
                Object.fromEntries(
                  [...values.entries()].filter(
                    (entry): entry is [string, string] =>
                      typeof entry[1] === "string",
                  ),
                ),
              );
            }}
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            {kind === "requests" ? (
              <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 space-y-4">
                <fieldset className="shopping-suggestions">
                  <legend>Suggestions directes France ⇄ Algérie</legend>
                  <div>
                    {shoppingSuggestions.map((suggestion) => (
                      <button
                        type="button"
                        key={suggestion.name}
                        onClick={() => changeItem(items[0].id, suggestion)}
                        className="tabular-nums"
                      >
                        <Package size={15} aria-hidden="true" />
                        {suggestion.name} ({suggestion.price} EUR)
                      </button>
                    ))}
                  </div>
                  <small className="text-neutral-500 dark:text-neutral-400">
                    Une idée pour commencer. Tous les champs restent modifiables.
                  </small>
                </fieldset>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Article recherché
                  </span>
                  <div className="relative">
                    <ShoppingBag size={16} aria-hidden="true" className={publishInputIcon} />
                    <input
                      value={items[0].name}
                      onChange={(event) =>
                        changeItem(items[0].id, { name: event.target.value })
                      }
                      name="title"
                      required
                      maxLength={100}
                      placeholder="Ex. Nike Air Max · pointure 42"
                      className={`${publishInputBase} !pl-10 !pr-3.5`}
                    />
                  </div>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Précisions
                  </span>
                  <div className="relative">
                    <Tag size={16} aria-hidden="true" className={publishInputIcon} />
                    <input
                      value={items[0].specifications}
                      onChange={(event) =>
                        changeItem(items[0].id, {
                          specifications: event.target.value,
                        })
                      }
                      name="specifications"
                      required
                      maxLength={200}
                      placeholder="État, couleur, taille…"
                      className={`${publishInputBase} !pl-10 !pr-3.5`}
                    />
                  </div>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Lien URL de l’article
                  </span>
                  <div className="relative">
                    <Link2 size={16} aria-hidden="true" className={publishInputIcon} />
                    <input
                      type="url"
                      placeholder="https://…"
                      value={items[0].url}
                      onChange={(event) =>
                        changeItem(items[0].id, { url: event.target.value })
                      }
                      pattern="https?://.+"
                      maxLength={2000}
                      className={`${publishInputBase} !pl-10 !pr-3.5`}
                    />
                  </div>
                </label>
                <PhotoGallery
                  label="Photo de l’article 1"
                  photos={items[0].photo ? [items[0].photo] : []}
                  limit={1}
                  onChange={(photos) =>
                    changeItem(items[0].id, { photo: photos[0] })
                  }
                />
                {items.slice(1).map((item, index) => (
                  <fieldset className="shopping-item rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 space-y-3" key={item.id}>
                    <legend>Article {index + 2}</legend>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        setItems((current) =>
                          current.filter((row) => row.id !== item.id),
                        )
                      }
                    >
                      Retirer l’article {index + 2}
                    </button>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Nom de l’article {index + 2}
                      </span>
                      <div className="relative">
                        <ShoppingBag size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          required
                          maxLength={100}
                          value={item.name}
                          onChange={(event) =>
                            changeItem(item.id, { name: event.target.value })
                          }
                          className={`${publishInputBase} !pl-10 !pr-3.5`}
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Lien URL de l’article {index + 2}
                      </span>
                      <div className="relative">
                        <Link2 size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          type="url"
                          pattern="https?://.+"
                          maxLength={2000}
                          value={item.url}
                          onChange={(event) =>
                            changeItem(item.id, { url: event.target.value })
                          }
                          className={`${publishInputBase} !pl-10 !pr-3.5`}
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Taille et spécifications de l’article {index + 2}
                      </span>
                      <div className="relative">
                        <Tag size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          required
                          maxLength={200}
                          value={item.specifications}
                          onChange={(event) =>
                            changeItem(item.id, {
                              specifications: event.target.value,
                            })
                          }
                          className={`${publishInputBase} !pl-10 !pr-3.5`}
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Prix magasin de l’article {index + 2} (€)
                      </span>
                      <div className="relative">
                        <Euro size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          required
                          type="number"
                          min="1"
                          max="10000"
                          step="0.01"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          value={item.price || ""}
                          onChange={(event) =>
                            changeItem(item.id, {
                              price: Number(event.target.value),
                            })
                          }
                        />
                      </div>
                    </label>
                    <PhotoGallery
                      label={`Photo de l’article ${index + 2}`}
                      photos={item.photo ? [item.photo] : []}
                      limit={1}
                      onChange={(photos) =>
                        changeItem(item.id, { photo: photos[0] })
                      }
                    />
                  </fieldset>
                ))}
                <button
                  className="outline-button !h-11 !rounded-xl"
                  type="button"
                  disabled={items.length >= 20}
                  onClick={() =>
                    setItems((current) => [
                      ...current,
                      {
                        id: crypto.randomUUID(),
                        name: "",
                        url: "",
                        specifications: "",
                        price: 0,
                      },
                    ])
                  }
                >
                  Ajouter un article
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 space-y-4">
                <label className="check-row pro-toggle">
                  <input
                    type="checkbox"
                    checked={professional}
                    onChange={(event) => setProfessional(event.target.checked)}
                  />
                  Transporteur Professionnel
                </label>
                {professional && (
                  <div className="pro-fields animated-field">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Entreprise
                      </span>
                      <div className="relative">
                        <Building2 size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="companyName"
                          required
                          maxLength={150}
                          className={`${publishInputBase} !pl-10 !pr-3.5`}
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        SIRET ou CNRC
                      </span>
                      <div className="relative">
                        <Hash size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="registration"
                          required
                          minLength={6}
                          maxLength={30}
                          className={`${publishInputBase} !pl-10 !pr-3.5`}
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Volume utilitaire (m³)
                      </span>
                      <div className="relative">
                        <Box size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="volume"
                          required
                          type="number"
                          min="0.1"
                          max="200"
                          step="0.1"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                        />
                      </div>
                    </label>
                    <small className="text-neutral-500 dark:text-neutral-400">
                      Le badge professionnel est attribué après examen du dossier
                      depuis votre profil.
                    </small>
                  </div>
                )}
                <fieldset className="transport-selector">
                  <legend>Comment voyagez-vous ?</legend>

                  <div className="transport-selector-grid">
                    {transports.map(({ value, label, detail, Icon }) => (
                      <button
                        type="button"
                        key={value}
                        className="transport-selector-card"
                        aria-pressed={vehicle === value}
                        onClick={() => setVehicle(value)}
                      >
                        <Icon size={30} strokeWidth={1.5} aria-hidden="true" />
                        <strong>{label}</strong>
                        <small>{detail}</small>
                        <span
                          className="transport-selected-mark"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                </fieldset>
                {vehicle === "avion" && (
                  <section
                    className="flight-allowance animated-field rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-4"
                    aria-label="Franchise bagage"
                  >
                    <div className="tabular-nums">
                      <Luggage size={20} />
                      <strong>Votre franchise bagage</strong>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {weight} / {allowance} kg
                      </span>
                    </div>
                    <div className="allowance-track">
                      <span
                        style={{
                          width: `${Math.min(100, (weight / allowance) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="allowance-options tabular-nums">
                      {[10, 23].map((kg) => (
                        <button
                          type="button"
                          key={kg}
                          aria-pressed={allowance === kg}
                          onClick={() => setAllowance(kg)}
                        >
                          {kg} kg
                        </button>
                      ))}
                      <small className="text-neutral-500 dark:text-neutral-400">
                        Vérifiez la franchise sur votre billet.
                      </small>
                    </div>
                    {weight > allowance && (
                      <p role="status">
                        La place proposée dépasse votre franchise sélectionnée.
                      </p>
                    )}
                  </section>
                )}
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Modèle ou compagnie
                  </span>
                  <div className="relative">
                    <ActiveVehicleIcon size={16} aria-hidden="true" className={publishInputIcon} />
                    <input
                      required
                      name="label"
                      placeholder={
                        vehicle === "avion" ? "Ex. Air France" : "Ex. Peugeot 208"
                      }
                      className={`${publishInputBase} !pl-10 !pr-3.5`}
                    />
                  </div>
                </label>
                {vehicle === "avion" && (
                  <label className="animated-field block space-y-1.5">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      Numéro de vol
                    </span>
                    <div className="relative">
                      <Plane size={16} aria-hidden="true" className={publishInputIcon} />
                      <input
                        name="flightNumber"
                        placeholder="Ex. AH1001, AF1384"
                        maxLength={10}
                        autoCapitalize="characters"
                        aria-describedby="flight-number-hint"
                        className={`${publishInputBase} !pl-10 !pr-3.5`}
                      />
                    </div>
                    <small id="flight-number-hint" className="text-neutral-500 dark:text-neutral-400">
                      Optionnel, recommandé pour retrouver votre vol.
                    </small>
                  </label>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 space-y-4">
              <div className="corridor-picker">
                <span className="field-caption text-neutral-700 dark:text-neutral-200">Les grands départs</span>
                <div>
                  {corridors.map((route) => (
                    <button
                      type="button"
                      key={route.to}
                      aria-pressed={corridor?.to === route.to}
                      onClick={() => {
                        setOrigin(route.origin);
                        setDestination(route.destination);
                      }}
                    >
                      {route.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-grid">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Départ
                  </span>
                  <CityAutocomplete
                    name="origin"
                    value={origin}
                    onChange={setOrigin}
                    placeholder="Ex. Paris, Marseille, Alger..."
                    required
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                    Destination
                  </span>
                  <CityAutocomplete
                    name="destination"
                    value={destination}
                    onChange={setDestination}
                    placeholder="Ex. Alger, Oran, Montréal..."
                    required
                  />
                </label>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                  {kind === "requests"
                    ? "Livraison souhaitée avant le"
                    : "Date de départ"}
                </span>
                <div className="relative">
                  <Calendar size={16} aria-hidden="true" className={publishInputIcon} />
                  <input
                    name="date"
                    required
                    type="date"
                    className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                    min={new Date().toLocaleDateString("en-CA")}
                  />
                </div>
              </label>
              {kind === "requests" ? (
                <>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      Lieu de livraison
                    </span>
                    <div className="relative">
                      <MapPin size={16} aria-hidden="true" className={publishInputIcon} />
                      <input
                        name="location"
                        placeholder="Ex. Lyon, Part-Dieu"
                        maxLength={150}
                        className={`${publishInputBase} !pl-10 !pr-3.5`}
                      />
                    </div>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      Poids estimé du colis (kg)
                    </span>
                    <div className="relative">
                      <Scale size={16} aria-hidden="true" className={publishInputIcon} />
                      <input
                        name="weightKg"
                        type="number"
                        min="0.1"
                        max="1000"
                        step="0.5"
                        className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                        placeholder="Ex. 2"
                      />
                    </div>
                    <small className="text-neutral-500 dark:text-neutral-400">
                      Optionnel. Permet aux voyageurs de retrouver votre demande
                      selon la place disponible.
                    </small>
                  </label>
                  <div className="form-grid">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Budget article (€)
                      </span>
                      <div className="relative">
                        <Euro size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          value={items[0].price || ""}
                          onChange={(event) =>
                            changeItem(items[0].id, {
                              price: Number(event.target.value),
                            })
                          }
                          name="budget"
                          type="number"
                          min="1"
                          max="10000"
                          step="0.01"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          required
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Service (€)
                      </span>
                      <div className="relative">
                        <Euro size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="reward"
                          type="number"
                          min="1"
                          max="1000"
                          step="0.01"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          required
                        />
                      </div>
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <div className="form-grid">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Heure de départ
                      </span>
                      <div className="relative">
                        <Clock size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="time"
                          type="time"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          required
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Place disponible (kg)
                      </span>
                      <div className="relative">
                        <Scale size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="weight"
                          type="number"
                          min="1"
                          max="1000"
                          step="0.5"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          required
                        />
                      </div>
                    </label>
                  </div>
                  <div className="form-grid">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Prix par kilo (€)
                      </span>
                      <div className="relative">
                        <Euro size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="price"
                          type="number"
                          min="1"
                          max="1000"
                          step="0.01"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          required
                        />
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Dimensions (cm)
                      </span>
                      <div className="relative">
                        <Ruler size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          name="dimensions"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          placeholder="80 × 60 × 40"
                        />
                      </div>
                    </label>
                  </div>
                  <section
                    className="earnings-calculator rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5"
                    aria-label="Calculateur de gains"
                  >
                    <div className="earnings-heading">
                      <span>
                        <ArrowUpRight size={18} className="text-emerald-600 dark:text-emerald-400" /> Votre place vaut plus
                      </span>
                      <small>ESTIMATION</small>
                    </div>
                    <output aria-live="polite" className="tabular-nums text-neutral-900 dark:text-neutral-100">
                      Gain estimé voyageur : <strong className="text-emerald-600 dark:text-emerald-400">+{currency(gain)} €</strong>
                    </output>
                    <div
                      className="earnings-track"
                      role="progressbar"
                      aria-label="Part estimée du billet financée"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={
                        fare > 0
                          ? Math.min(100, Math.round((gain / fare) * 100))
                          : 0
                      }
                    >
                      <span
                        style={{
                          width: `${fare > 0 ? Math.min(100, (gain / fare) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        Prix du billet (€)
                      </span>
                      <div className="relative">
                        <Euro size={16} aria-hidden="true" className={publishInputIcon} />
                        <input
                          type="number"
                          min="1"
                          max="100000"
                          className={`${publishInputBase} !pl-10 !pr-3.5 tabular-nums`}
                          value={fare || ""}
                          onChange={(e) => setFare(Number(e.target.value))}
                        />
                      </div>
                    </label>
                    <p className="tabular-nums text-neutral-600 dark:text-neutral-400">
                      {price > 0 && fare > 0
                        ? `Financement estimé du billet dès ${Math.ceil(fare / price)} kg réservés.`
                        : "Renseignez votre tarif pour estimer le financement du billet."}
                    </p>
                  </section>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      À propos du trajet
                    </span>
                    <textarea
                      name="description"
                      maxLength={1000}
                      placeholder="Point de rendez-vous, objets acceptés…"
                      className="!w-full !rounded-xl !border !border-neutral-200 dark:!border-neutral-800 !bg-white dark:!bg-neutral-900 !text-sm !text-neutral-900 dark:!text-neutral-100 placeholder:!text-neutral-400 dark:placeholder:!text-neutral-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/20 focus:!border-indigo-500 transition-colors"
                    />
                  </label>
                  <fieldset className="trip-options">
                    <legend>Un trajet à votre façon</legend>
                    <label className="trip-option">
                      <input
                        type="checkbox"
                        name="autoAccept"
                        defaultChecked={defaultAutoAccept}
                      />
                      <span>
                        <strong>Acceptation automatique des réservations</strong>
                        <small>
                          Accepter instantanément les réservations des profils
                          vérifiés
                        </small>
                      </span>
                    </label>
                    <label className="trip-option">
                      <input type="checkbox" name="canBuyProduct" />
                      <span>
                        <strong>Service d’achat en magasin</strong>
                        <small>
                          J’accepte d’aller acheter la marchandise sur place
                        </small>
                      </span>
                    </label>
                  </fieldset>
                  <fieldset className="accepted-categories">
                    <legend>Catégories acceptées</legend>
                    <p>
                      Choisissez une ou plusieurs catégories. Sans sélection : à
                      convenir ensemble.
                    </p>
                    <div>
                      {acceptedCategories.map((category) => {
                        const Icon = categoryIcons[category];
                        return (
                          <label key={category} className="category-chip">
                            <input
                              type="checkbox"
                              name="categories"
                              value={category}
                            />
                            <Icon size={18} aria-hidden="true" />
                            <span>{category}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              )}
            </div>

            {/* Bloc unique fusionnant le récapitulatif financier et le bouton de validation principal (zéro double barre sticky sur mobile) */}
            <section
              aria-label="Validation et récapitulatif financier"
              className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 space-y-4 shadow-xs tabular-nums"
            >
              {kind === "requests" ? (
                <div className="space-y-2 text-xs text-neutral-600 dark:text-neutral-400">
                  <div className="flex items-center justify-between">
                    <span>
                      Achats estimés ({items.length} article{items.length > 1 ? "s" : ""})
                    </span>
                    <strong className="text-neutral-900 dark:text-neutral-100">{currency(totalPurchase)} €</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Commission nette voyageur</span>
                    <strong className="text-emerald-600 dark:text-emerald-400">+{currency(Number(draft.reward) || 0)} €</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Protection séquestre Stripe (15 %)</span>
                    <strong className="text-neutral-700 dark:text-neutral-300">{currency(totalPlatformFee)} €</strong>
                  </div>
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-sm">
                    <span className="font-bold text-neutral-900 dark:text-neutral-100">Budget total sous séquestre</span>
                    <strong className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      {currency(totalEstimatedBudget)} €
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-600 dark:text-neutral-400">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      Capacité déclarée : <strong className="text-neutral-900 dark:text-neutral-100">{weight} kg</strong> · Tarif :{" "}
                      <strong className="text-neutral-900 dark:text-neutral-100">{currency(price)} € / kg</strong>
                    </span>
                  </div>
                  <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    Gain potentiel :{" "}
                    <strong className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      +{currency(gain)} €
                    </strong>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full h-11 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer tabular-nums"
              >
                <span>
                  {kind === "requests"
                    ? `Publier ma demande (${currency(totalEstimatedBudget)} €)`
                    : `Publier mon trajet (${currency(price)} € / kg · +${currency(gain)} €)`}
                </span>
                <ArrowRight size={18} />
              </button>
            </section>
          </form>
        )}
      </div>

      {scannerOpen && (
        <Suspense fallback={null}>
          <TicketScannerModal
            isOpen={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onTripCreated={(trip) => {
              onTrip(trip);
              setScannerOpen(false);
              onClose();
            }}
          />
        </Suspense>
      )}
    </Dialog>
  );
}
