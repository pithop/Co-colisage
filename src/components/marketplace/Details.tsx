import {
  ArrowRight,
  Banknote,
  Calendar,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ExternalLink,
  MapPin,
  Package,
  Plane,
  Scale,
  ScanLine,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Star,
  Train,
  Truck,
  UserCheck,
} from "lucide-react";

import {
  PurchaseRequest,
  Trip,
  dateLabel,
  euro,
  timeLabel,
  vehicleLabel,
} from "../../data/marketplace";
import { TransportType } from "../../types";
import { Avatar } from "./Avatar";

function getTripTransportIcon(transportType: TransportType): typeof Plane {
  switch (transportType) {
    case "avion":
      return Plane;
    case "voiture":
      return Car;
    case "train":
      return Train;
    case "bateau":
      return Ship;
    case "camion":
      return Truck;
    case "dutyfree":
      return ShoppingBag;
    default:
      return Plane;
  }
}

export function RequestDetails({
  request: r,
  onChat,
}: {
  request: PurchaseRequest;
  onChat: (offer: boolean) => void;
}) {
  const isParcel = r.kind === "parcel";
  const TypeIcon = isParcel ? Package : ShoppingBag;

  return (
    <article className="request-detail">
      <div className="detail-photo max-h-[235px] sm:max-h-[380px]">
        <img src={r.image} alt={r.title} className="w-full h-full object-cover" />
        <span>
          {r.photos?.length || r.items?.[0]?.photo
            ? "Photo de l’annonce"
            : "Photo d’illustration"}
        </span>
      </div>
      <div className="detail-content">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="purchase-badge inline-flex items-center gap-1.5">
            <TypeIcon size={13} aria-hidden="true" />
            <span>{isParcel ? "Colis à transporter" : "À acheter et livrer"}</span>
          </span>
          {r.origin && r.destination && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/80">
              <MapPin size={12} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{r.origin}</span>
              <ArrowRight size={12} className="text-sky-500 shrink-0" aria-hidden="true" />
              <span>{r.destination}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200/80 dark:border-neutral-700">
            <Calendar size={12} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span>Avant le {dateLabel(r.date, true)}</span>
          </span>
          {r.weightKg ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200/80 dark:border-neutral-700 tabular-nums">
              <Scale size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{r.weightKg} kg</span>
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 tabular-nums">
            <Banknote size={13} className="shrink-0" aria-hidden="true" />
            <span>Gain +{euro(r.reward)}</span>
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-1 mb-2">
          {r.title}
        </h1>
        <div className="verified-status-pill">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>Annonce vérifiée · Membre certifié BagVoyage</span>
        </div>

        <button className="buyer-row" onClick={() => onChat(false)}>
          <Avatar name={r.buyer} src={r.buyerAvatar} />
          <span>
            <strong>{r.buyer}</strong>
            <small>Demande publiée par · Expéditeur vérifié</small>
          </span>
          {r.buyerAvatar && (
            <span className="verified-badge">
              <ShieldCheck size={14} aria-hidden="true" /> Profil BagVoyage
            </span>
          )}
          <ChevronRight size={19} aria-hidden="true" />
        </button>

        {/* Icon-guided quick summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <TypeIcon size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Type de demande
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {isParcel ? "Colis (Bag&Go)" : "Achat (Shop&Go)"}
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <MapPin size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Livraison
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {r.destination || r.location}
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            {isParcel ? (
              <Scale size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Banknote size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                {isParcel ? "Poids estimé" : "Budget max"}
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">
                {isParcel ? `${r.weightKg ?? 1} kg` : euro(r.budget)}
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <Banknote size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Rémunération
              </span>
              <strong className="block text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                +{euro(r.reward)}
              </strong>
            </div>
          </div>
        </div>

        <dl className="spec-list">
          <div>
            <TypeIcon aria-hidden="true" />
            <dt>Article recherché</dt>
            <dd>{r.specifications}</dd>
          </div>

          <div>
            <Calendar aria-hidden="true" />
            <dt>Livraison souhaitée</dt>
            <dd>
              {r.location}
              <small>Avant le {dateLabel(r.date, true)}</small>
            </dd>
          </div>
          <div>
            {isParcel ? <Scale aria-hidden="true" /> : <Banknote aria-hidden="true" />}
            <dt>{isParcel ? "Poids du colis" : "Budget article"}</dt>
            <dd>
              {isParcel
                ? `${r.weightKg} kg`
                : `${euro(r.budget)} maximum`}
            </dd>
          </div>
          <div>
            <Banknote aria-hidden="true" />
            <dt>Rémunération du service</dt>
            <dd>{euro(r.reward)}</dd>
          </div>
        </dl>

        {r.kind === "parcel" && (
          <section className="request-extra" aria-label="Spécifications détaillées du colis">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Spécifications de l'envoi
            </h2>
            <div className="parcel-specs-grid">
              <div className="parcel-spec-card bg-slate-50 dark:bg-neutral-900 border border-slate-200/80 dark:border-neutral-800">
                <MapPin size={17} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <div>
                  <span className="spec-label">Prise en charge</span>
                  <strong className="spec-val text-slate-900 dark:text-white">{r.pickupLocation}</strong>
                </div>
              </div>
              <div className="parcel-spec-card bg-slate-50 dark:bg-neutral-900 border border-slate-200/80 dark:border-neutral-800">
                <Scale size={17} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <div>
                  <span className="spec-label">Poids & Dimensions</span>
                  <strong className="spec-val text-slate-900 dark:text-white tabular-nums">
                    {r.weightKg} kg · {r.dimensions?.length || 25}×{r.dimensions?.width || 20}×{r.dimensions?.height || 10} cm
                  </strong>
                </div>
              </div>
              <div className="parcel-spec-card bg-slate-50 dark:bg-neutral-900 border border-slate-200/80 dark:border-neutral-800">
                <Clock3 size={17} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <div>
                  <span className="spec-label">Flexibilité</span>
                  <strong className="spec-val text-slate-900 dark:text-white">
                    {r.flexibility === "urgent" ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-red-500/10 text-red-700 dark:text-red-400 border border-red-500/20">
                        Urgent (24h-48h)
                      </span>
                    ) : r.flexibility === "week" ? (
                      "Cette semaine"
                    ) : (
                      "Date limite précise"
                    )}
                  </strong>
                </div>
              </div>
              <div className="parcel-spec-card bg-slate-50 dark:bg-neutral-900 border border-slate-200/80 dark:border-neutral-800">
                <ShieldCheck size={17} className="text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                <div>
                  <span className="spec-label">Valeur déclarée</span>
                  <strong className="spec-val text-slate-900 dark:text-white tabular-nums">
                    {r.declaredValue?.toLocaleString("fr-FR")} {r.declaredCurrency || "EUR"}
                  </strong>
                </div>
              </div>
            </div>
            {r.recipientName && (
              <div className="recipient-trust-card dark:bg-neutral-900 dark:border-neutral-800">
                <UserCheck size={16} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span>
                  Destinataire vérifié avant remise :{" "}
                  <strong className="text-slate-900 dark:text-white">{r.recipientName}</strong>
                </span>
              </div>
            )}
            {!!r.photos?.length && (
              <div className="request-photos-box mt-3">
                <span className="text-xs font-semibold text-slate-700 dark:text-neutral-300 block mb-2">
                  Photos officielles du colis ({r.photos.length})
                </span>
                <div className="request-photos">
                  {r.photos.map((photo) => (
                    <img key={photo.id} src={photo.data} alt={photo.name} className="request-photo-thumb" />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {!!r.items?.length && (
          <section className="request-extra" aria-label="Liste des articles à acheter">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <ShoppingBag size={16} className="text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>
                Liste d’achats Duty-Free · {r.items.length} article{r.items.length > 1 ? "s" : ""}
              </span>
            </h2>
            <div className="shopping-items-grid">
              {r.items.map((item) => (
                <article key={item.id} className="shopping-item-card dark:bg-neutral-900 dark:border-neutral-800">
                  {item.photo && <img src={item.photo.data} alt={item.name} className="shopping-item-img" />}
                  <div className="shopping-item-info">
                    <div className="shopping-item-header">
                      <h4 className="dark:text-white">{item.name}</h4>
                      <span className="shopping-item-price">{euro(item.price)}</span>
                    </div>
                    <p className="shopping-item-spec dark:text-neutral-300">{item.specifications}</p>
                    {/^https?:\/\//.test(item.url) && (
                      <a href={item.url} target="_blank" rel="noreferrer" className="shopping-item-link">
                        <span>Voir l’article en boutique</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <p className="info-box">
          <ShieldCheck size={20} aria-hidden="true" />
          <span>
            <strong>Un échange en toute confiance</strong>
            <br />
            Confirmez les conditions avec {r.buyer} avant{" "}
            {isParcel ? "la prise en charge" : "l’achat"}.
          </span>
        </p>
      </div>

      <div className="detail-actions">
        <div className="action-reward">
          <span>Rémunération du service</span>
          <strong>{euro(r.reward)}</strong>
        </div>
        <div className="detail-action-buttons">
          <button className="primary-button" onClick={() => onChat(true)}>
            {isParcel
              ? "Proposer de transporter"
              : "Proposer d’acheter et livrer"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button className="outline-button" onClick={() => onChat(false)}>
            Poser une question
          </button>
        </div>
      </div>
    </article>
  );
}

export function TripDetails({
  trip: t,
  onChat,
  onScan,
}: {
  trip: Trip;
  onChat: () => void;
  onScan: () => void;
}) {
  const TransportIcon = getTripTransportIcon(t.transportType);
  const transportText =
    t.transportLabel && !t.transportLabel.toLowerCase().includes(vehicleLabel(t).toLowerCase())
      ? `${vehicleLabel(t)} · ${t.transportLabel}`
      : t.transportLabel || vehicleLabel(t);
  const priceDisplay = t.startingPrice
    ? `À partir de ${euro(t.startingPrice)}`
    : `${euro(t.pricePerKg)} / kg`;

  return (
    <article className="trip-detail">
      <div className="trip-detail-banner">
        <div className="trip-banner-content">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="trip-vehicle-pill inline-flex items-center gap-1.5">
              <TransportIcon size={13} className="shrink-0" aria-hidden="true" />
              <span>{transportText}</span>
            </span>
            {t.flightNumber && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-blue-500/20 text-blue-100 border border-blue-400/30">
                <Plane size={13} className="text-blue-300 shrink-0" aria-hidden="true" />
                <span>Vol {t.flightNumber}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 tabular-nums">
              <Scale size={12} className="text-emerald-300 shrink-0" aria-hidden="true" />
              <span>{t.availableKg} kg disponibles</span>
            </span>
          </div>

          <h1 className="!text-xl sm:!text-3xl !gap-2.5 !my-2">
            <MapPin size={18} className="shrink-0 text-sky-300" aria-hidden="true" />
            <span>{t.origin}</span>
            <ArrowRight size={20} className="shrink-0 text-sky-300" aria-hidden="true" />
            <span>{t.destination}</span>
          </h1>
          <p>
            <Calendar size={16} aria-hidden="true" />
            {dateLabel(t.departureDate, true)} · Départ{" "}
            {timeLabel(t.departureTime)}
          </p>
        </div>
        {t.image && (
          <img
            className="trip-hero-vehicle hidden sm:block"
            src={t.image}
            alt={vehicleLabel(t)}
          />
        )}
      </div>

      <div className="detail-content">
        <div className="buyer-row">
          <Avatar name={t.travelerName} src={t.travelerAvatar} />
          <strong>{t.travelerName}</strong>
          <span className="rating">
            <Star size={15} fill="currentColor" aria-hidden="true" />
            {t.rating ? t.rating.toFixed(1) : "Nouveau"}
            {t.reviewsCount > 0 && <span> · {t.reviewsCount} avis</span>}
          </span>
        </div>
        <p className="trip-description">{t.description}</p>
        <div className="verified-status-pill">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>Profil vérifié · Pièce d’identité et vol confirmés</span>
        </div>

        {/* Icon-guided quick summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <TransportIcon size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Transport
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {vehicleLabel(t)}
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <Scale size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Capacité
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">
                {t.availableKg} kg dispos
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <Calendar size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Départ
              </span>
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {dateLabel(t.departureDate)}
              </strong>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900 p-3 flex items-start gap-2.5 min-w-0">
            <Banknote size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                Tarif
              </span>
              <strong className="block text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                {priceDisplay}
              </strong>
            </div>
          </div>
        </div>

        {!!t.reviews?.length && (
          <section className="traveler-reviews" aria-label="Avis sur ce voyageur">
            <h2>Retours d’expéditeurs ({t.reviews.length})</h2>
            <p className="verified-reviews-notice">
              <CheckCircle2 size={13} aria-hidden="true" /> Avis certifiés suite à livraison sous séquestre
            </p>
            <div className="space-y-3 mt-3">
              {t.reviews.map((review) => (
                <article
                  key={review.id}
                  className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-slate-50/70 dark:bg-neutral-900 p-4"
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={review.author} />
                      <div>
                        <strong className="block text-xs font-bold text-slate-900 dark:text-white leading-none">
                          {review.author}
                        </strong>
                        <time dateTime={review.date} className="text-[10px] text-slate-400 dark:text-neutral-400 mt-0.5 block">
                          {dateLabel(review.date, true)}
                        </time>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xs font-extrabold">
                      <Star size={12} className="fill-amber-400 text-amber-500" aria-hidden="true" />
                      {review.rating}/5
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed m-0">
                    {review.comment}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {(t.autoAccept ||
          t.canBuyProduct ||
          t.acceptedCategories?.length ||
          t.flightNumber) && (
          <dl className="trip-published-options">
            {t.flightNumber && (
              <div>
                <dt>Numéro de vol</dt>
                <dd>{t.flightNumber}</dd>
              </div>
            )}
            {t.autoAccept && (
              <div>
                <dt>Acceptation automatique</dt>
                <dd>Réservations des profils vérifiés</dd>
              </div>
            )}
            {t.canBuyProduct && (
              <div>
                <dt>Service d’achat en magasin</dt>
                <dd>Le voyageur peut acheter la marchandise sur place.</dd>
              </div>
            )}
            {!!t.acceptedCategories?.length && (
              <div>
                <dt>Catégories acceptées</dt>
                <dd>{t.acceptedCategories.join(", ")}</dd>
              </div>
            )}
          </dl>
        )}

        <dl className="spec-list">
          <div>
            <TransportIcon aria-hidden="true" />
            <dt>Véhicule</dt>
            <dd>{transportText}</dd>
          </div>
          <div>
            <Scale aria-hidden="true" />
            <dt>Place disponible</dt>
            <dd>
              {t.capacity || `${t.availableKg} kg disponibles`}
              {t.dimensions && <small>{t.dimensions}</small>}
            </dd>
          </div>
          <div>
            <Banknote aria-hidden="true" />
            <dt>Participation au trajet</dt>
            <dd>{priceDisplay}</dd>
          </div>
          <div>
            <ShieldCheck aria-hidden="true" />
            <dt>Billet</dt>
            <dd>
              {t.ticketScan
                ? "Données du billet extraites"
                : "À confirmer avec le voyageur"}
              <small>Confirmez le rendez-vous dans la messagerie.</small>
            </dd>
          </div>
        </dl>
      </div>

      <div className="detail-actions">
        <div className="action-reward">
          <span>Participation demandée</span>
          <strong>{priceDisplay}</strong>
        </div>
        <div className="detail-action-buttons">
          <button className="primary-button" onClick={onChat}>
            Contacter {t.travelerName}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          {(t.transportType === "avion" || t.transportType === "bateau") && (
            <button className="outline-button scan-detail" onClick={onScan}>
              <ScanLine size={18} aria-hidden="true" />
              Scanner mon billet
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
