import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Euro,
  FileCheck2,
  Handshake,
  Link as LinkIcon,
  Package,
  Plus,
  Search,
  Send,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { PurchaseRequest, Trip } from '../../data/marketplace';
import { products } from '../../data/mockData';
import { useAuth } from '../../context/AuthContext';
import { ShopBudgetVisualizer } from '../marketplace/ShopBudgetVisualizer';
import { CityAutocomplete } from '../common/CityAutocomplete';
import { ExploreUnifiedNavigation, UnifiedListingCard } from '../marketplace/UnifiedListingCard';

export interface ShopAndGoPlatformProps {
  requests: PurchaseRequest[];
  trips: Trip[];
  onRequest?: (request: PurchaseRequest) => void;
  onTrip?: (trip: Trip) => void;
  onPublishTrip?: () => void;
  onScanBoardingPass?: () => void;
  onArbitrage?: (routeId?: string) => void;
  onAddRequest?: (request: PurchaseRequest) => void;
}

export interface BasketItem {
  id: string;
  name: string;
  storeCategory: string;
  storeName: string;
  price: number;
  quantity: number;
  url?: string;
  notes?: string;
}

const STORE_CATEGORIES = [
  { id: 'dutyfree', label: 'Duty Free Aérogare & Port', icon: Store, hint: 'Parfums, tabacs, confiserie, alcools détaxés' },
  { id: 'sephora', label: 'Grands Magasins & Parfumerie (Sephora, Marionnaud)', icon: ShoppingBag, hint: 'Cosmétiques, soins de luxe, coffrets beauté' },
  { id: 'hightech', label: 'Apple Store & High-Tech (Fnac, Darty)', icon: Building2, hint: 'Smartphones, tablettes, écouteurs, accessoires' },
  { id: 'pharmacie', label: 'Pharmacie & Parapharmacie', icon: Package, hint: 'Soins dermo-cosmétiques, compléments, laits infantiles' },
  { id: 'mode', label: 'Mode, Maroquinerie & Prêt-à-porter', icon: Tag, hint: 'Zara, Mango, Galeries Lafayette, maroquinerie' },
  { id: 'ecommerce', label: 'E-Commerce livré au voyageur avant départ', icon: LinkIcon, hint: 'Amazon, Cdiscount, expédié au domicile du voyageur' },
];

export const ShopAndGoPlatform: React.FC<ShopAndGoPlatformProps> = ({
  requests,
  trips: _trips,
  onRequest,
  onTrip: _onTrip,
  onPublishTrip: _onPublishTrip,
  onScanBoardingPass: _onScanBoardingPass,
  onArbitrage: _onArbitrage,
  onAddRequest,
}) => {
  const { user, activePlatform, setActivePlatform } = useAuth();
  const [selectedCorridor, setSelectedCorridor] = useState('');

  // Multi-item shopping basket state
  const [basket, setBasket] = useState<BasketItem[]>([
    {
      id: 'item-1',
      name: 'Parfum Dior Sauvage Eau de Parfum (100 ml)',
      storeCategory: 'Duty Free Aérogare & Port',
      storeName: 'Duty Free Paris CDG / Sephora',
      price: 110,
      quantity: 1,
      url: 'https://sephora.fr/p/sauvage-eau-de-parfum',
      notes: 'Format 100 ml scellé avec blister d’origine',
    },
  ]);

  // Current item being added
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemStoreCat, setNewItemStoreCat] = useState(STORE_CATEGORIES[0].label);
  const [newItemStoreName, setNewItemStoreName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('45');
  const [newItemQuantity, setNewItemQuantity] = useState('1');
  const [newItemUrl, setNewItemUrl] = useState('');
  const [newItemNotes, setNewItemNotes] = useState('');
  const [isAddingItem, setIsAddingItem] = useState(false);

  // General Order parameters
  const [commission, setCommission] = useState('25');
  const [deadlineDate, setDeadlineDate] = useState('2026-12-15');
  const [deliveryLocation, setDeliveryLocation] = useState('Alger, Algérie');
  const [departureLocation, setDepartureLocation] = useState('Paris, France');
  const [recipient, setRecipient] = useState('');
  const [acceptNegotiation, setAcceptNegotiation] = useState(true);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  // UI state — Feed-First: show popular shopping offers immediately; open Express order form on click
  const [activeView, setActiveView] = useState<'order' | 'browse'>('browse');
  const [showAdvancedShopOptions, setShowAdvancedShopOptions] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState(false);

  // Success notification
  const [publishedNotice, setPublishedNotice] = useState(false);

  // Dynamic calculations
  const itemsSubtotal = basket.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const commNum = parseFloat(commission) || 20;
  const stripeEscrowFee = Number((itemsSubtotal * 0.03).toFixed(2));
  const totalBudget = Math.round(itemsSubtotal + commNum + stripeEscrowFee);

  // Add item to basket
  const handleAddItemToBasket = () => {
    if (!newItemTitle.trim()) return;
    const price = parseFloat(newItemPrice) || 20;
    const qty = parseInt(newItemQuantity) || 1;
    const item: BasketItem = {
      id: `item-${Date.now()}`,
      name: newItemTitle.trim(),
      storeCategory: newItemStoreCat,
      storeName: newItemStoreName.trim() || newItemStoreCat,
      price,
      quantity: qty,
      url: newItemUrl.trim() || undefined,
      notes: newItemNotes.trim() || undefined,
    };
    setBasket([...basket, item]);
    setNewItemTitle('');
    setNewItemPrice('45');
    setNewItemQuantity('1');
    setNewItemUrl('');
    setNewItemNotes('');
    setIsAddingItem(false);
  };

  // Remove item from basket
  const handleRemoveItem = (id: string) => {
    if (basket.length <= 1) return; // Keep at least one item
    setBasket(basket.filter((it) => it.id !== id));
  };

  // Filter shopping requests & connect verified Duty-Free demo catalog
  const userShoppingRequests = requests.filter((r) => r.kind !== 'parcel');
  const demoShoppingRequests: PurchaseRequest[] = products.map((p) => ({
    id: p.id,
    title: p.name,
    origin: p.originCity || 'Paris (CDG)',
    destination: p.destination || 'Alger (ALG)',
    date: p.deliveryPeriod || new Date().toISOString().slice(0, 10),
    budget: Math.round(p.price + (p.gain || 25) + 10),
    reward: p.gain || 25,
    serviceGross: p.price,
    platformFee: 10,
    image: p.image,
    buyer: 'Client Boutique Vérifié',
    buyerAvatar: '/images/portraits/photo-1534528741775-53994a69daeb.jpg',
    specifications: `Articles: 1x ${p.name} · Boutique: ${p.originStore} · Franchise Duty-Free appliquée · Reçu fiscal garanti`,
    location: `${p.originCity || 'Paris'} → ${p.destination || 'Alger'}`,
    kind: 'shopping',
    status: 'available',
    flexibility: 'deadline',
    declaredValue: p.price,
    declaredCurrency: 'EUR',
  }));

  const shoppingRequests = [
    ...userShoppingRequests,
    ...demoShoppingRequests.filter((d) => !userShoppingRequests.some((u) => u.id === d.id)),
  ];
  const [browseSearch, setBrowseSearch] = useState('');
  const [browseCategory, setBrowseCategory] = useState('all');

  const filteredBrowseRequests = shoppingRequests.filter((req) => {
    const matchesSearch =
      !browseSearch ||
      req.title.toLowerCase().includes(browseSearch.toLowerCase()) ||
      req.location.toLowerCase().includes(browseSearch.toLowerCase());
    const catKeywords: Record<string, string[]> = {
      duty: ['duty', 'aéro', 'airport'],
      parfum: ['parfum', 'cosmétique', 'dior', 'chanel', 'soin', 'sephora', 'pharmacie'],
      apple: ['apple', 'iphone', 'macbook', 'airpods', 'tech', 'ipad'],
      mode: ['mode', 'maroquinerie', 'sac', 'montre', 'luxe', 'lunettes', 'zara'],
    };
    const haystack = `${req.title || ''} ${req.specifications || ''}`.toLowerCase();
    const matchesCat =
      browseCategory === 'all' ||
      (catKeywords[browseCategory]
        ? catKeywords[browseCategory].some((kw) => haystack.includes(kw))
        : haystack.includes(browseCategory.toLowerCase()));
    return matchesSearch && matchesCat;
  });

  // Handle image upload simulation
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

  // Handle direct publication
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const itemsSummary = basket
      .map((it) => `${it.quantity}x ${it.name} (${it.price}€ @ ${it.storeName})`)
      .join(' + ');

    const newRequest: PurchaseRequest = {
      id: `req-shop-${Date.now()}`,
      title: basket.length === 1 ? basket[0].name : `Commande groupée (${basket.length} articles) : ${basket[0].name}...`,
      origin: departureLocation,
      destination: deliveryLocation || 'Alger, Algérie',
      date: deadlineDate || new Date().toISOString().slice(0, 10),
      budget: totalBudget,
      reward: commNum,
      image: photoPreview || '/images/scene-boutique-paris.jpg',
      buyer: user?.name || recipient || 'Acheteur vérifié',
      specifications: `Articles: ${itemsSummary} · Sous-total: ${itemsSubtotal} € · Rémunération voyageur: ${commNum} € · Protection Stripe: ${stripeEscrowFee} € · Négociable: ${acceptNegotiation ? 'Oui' : 'Non'}`,
      location: deliveryLocation || 'Alger, Algérie',
      kind: 'shopping',
      status: 'available',
      flexibility: 'deadline',
      declaredValue: itemsSubtotal,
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
    <div className="shopandgo-platform-container max-w-5xl mx-auto px-3.5 sm:px-4 py-3 sm:py-4 space-y-4 sm:space-y-6 pb-40 text-left">
      {/* 0. Compact 3-Mode Switcher + Single-Row Corridor Rail */}
      <ExploreUnifiedNavigation
        activeSegment={activePlatform}
        onSelectSegment={(seg) => setActivePlatform(seg)}
        selectedCorridor={selectedCorridor}
        onSelectCorridor={(corridor) => {
          if (!corridor) {
            setSelectedCorridor('');
            setBrowseSearch('');
          } else {
            setSelectedCorridor(corridor.label);
            setDepartureLocation(corridor.from);
            setDeliveryLocation(corridor.to);
            setBrowseSearch(corridor.to);
          }
        }}
      />

      {/* 1. Compact Oceanic Parisian Boutique Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0C2340] text-white shadow-sm border border-sky-900/30 p-3 sm:p-5">
        <div className="absolute inset-0 z-0" aria-hidden="true">
          <img
            src="/images/scene-boutique-paris.jpg"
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
              Commandez en boutique &amp; Duty-Free dans le monde entier
            </h1>
            <p className="hidden sm:block text-xs sm:text-sm text-sky-100/95 leading-relaxed max-w-xl">
              Parcourez les demandes actives ci-dessous ou publiez votre panier d'achat en 30 secondes.
            </p>
          </div>
        </div>
      </section>

      {/* Confirmation Toast (only standalone when App global toast is absent) */}
      {publishedNotice && !onAddRequest && (
        <div className="p-4 rounded-2xl bg-[#059669] text-white font-bold text-xs sm:text-sm shadow-md flex items-center gap-2 animate-in fade-in slide-in-from-top duration-300">
          <CheckCircle2 size={18} strokeWidth={2.5} />
          <span>Votre commande d'achat groupée a été publiée et transmise aux voyageurs en partance !</span>
        </div>
      )}

      {/* Slim Single-Line Receipt Guarantee Pill (Zero 180px Text Wall on Mobile!) */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] sm:text-xs font-bold text-neutral-800 dark:text-neutral-100 leading-tight min-w-0">
          <FileCheck2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Garantie Transparence : Reçu &amp; Ticket de caisse officiel</span>
        </span>
        <span className="text-[10px] bg-white dark:bg-neutral-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
          Anti-Fraude
        </span>
      </div>

      {/* 2-Segment Mode Switcher */}
      <div className="grid grid-cols-[minmax(0,0.68fr)_minmax(0,1.32fr)] sm:grid-cols-2 p-1 bg-neutral-100 dark:bg-neutral-800/80 rounded-2xl border border-neutral-200 dark:border-neutral-700 max-w-md mx-auto w-full shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveView('browse')}
          className={`h-11 px-2 sm:px-4 rounded-xl text-[11px] sm:text-sm font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer tabular-nums min-w-0 ${
            activeView === 'browse'
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Search size={13} className={`shrink-0 ${activeView === 'browse' ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
          <span className="truncate">Offres ({shoppingRequests.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('order')}
          className={`h-11 px-2 sm:px-4 rounded-xl text-[11px] sm:text-sm font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer min-w-0 ${
            activeView === 'order'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Plus size={13} className="shrink-0" />
          <span className="truncate">Créer une commande (30 s)</span>
        </button>
      </div>

      {/* View: Browse Shopping Requests (Publications Immediately Visible Above-the-Fold!) */}
      {activeView === 'browse' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100 tracking-tight flex items-center gap-2">
              <span className="w-1.5 h-4 bg-indigo-500 rounded-full inline-block" />
              <span>La Boutique Inversée · Offres populaires</span>
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold tabular-nums shrink-0">
              {filteredBrowseRequests.length} actives
            </span>
          </div>

          <div className="p-3 sm:p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-2xs space-y-2.5">
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
              <input
                type="text"
                placeholder="Rechercher un parfum, smartphone, ville..."
                value={browseSearch}
                onChange={(e) => setBrowseSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'Tout' },
                { id: 'parfum', label: 'Parfums' },
                { id: 'apple', label: 'High-Tech' },
                { id: 'mode', label: 'Mode & Sacs' },
                { id: 'duty', label: 'Duty-Free' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setBrowseCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    browseCategory === cat.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredBrowseRequests.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredBrowseRequests.map((req) => (
                <UnifiedListingCard
                  key={req.id}
                  request={req}
                  onSelect={() => onRequest?.(req)}
                  ctaLabel="Acheter"
                />
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-2">
              <p className="text-xs font-bold text-neutral-800 dark:text-neutral-100">Aucune demande d'achat ne correspond à votre filtre</p>
              <button
                type="button"
                onClick={() => {
                  setBrowseSearch('');
                  setBrowseCategory('all');
                }}
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Réinitialiser la recherche
              </button>
            </div>
          )}
        </section>
      )}

      {/* Interactive Shop Budget Visualizer Animation */}
      <div className={`space-y-2 ${activeView === 'browse' ? 'hidden' : ''}`}>
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-900 dark:text-slate-200 flex items-center gap-1.5">
            <Sparkles size={14} className="text-[#059669] shrink-0" />
            <span>Simulateur de budget &amp; séquestre</span>
          </span>
          <button
            type="button"
            onClick={() => setShowVisualizer(!showVisualizer)}
            className="text-xs font-bold text-[#0284C7] dark:text-sky-400 hover:underline cursor-pointer shrink-0 whitespace-nowrap"
          >
            {showVisualizer ? 'Masquer' : 'Afficher'}
          </button>
        </div>
        {showVisualizer && (
          <ShopBudgetVisualizer
            productPrice={itemsSubtotal}
            commission={commNum}
            onPriceChange={() => {}}
            onCommissionChange={(c) => setCommission(String(c))}
          />
        )}
      </div>

      {/* 2. Multi-Item Shopping Basket & Form */}
      <form onSubmit={handleSubmit} className={`space-y-4 ${activeView === 'browse' ? 'hidden' : ''}`}>
        {/* Block 1: Mon Panier d'Articles */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 flex items-center justify-between gap-2 font-bold text-xs sm:text-sm uppercase tracking-wider">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <ShoppingCart size={14} />
              </span>
              <span className="tabular-nums truncate">1. Mon Panier d'Articles ({basket.length})</span>
            </div>
            <span className="text-[11px] normal-case bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-2.5 py-0.5 rounded-full font-bold text-neutral-700 dark:text-neutral-200 tabular-nums shrink-0">
              Sous-total articles : {itemsSubtotal} €
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Basket Items List */}
            <div className="space-y-3">
              {basket.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-200 font-black text-xs flex items-center justify-center shrink-0 tabular-nums">
                      #{idx + 1}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-extrabold text-xs sm:text-sm text-neutral-900 dark:text-neutral-100">
                        {item.name}
                      </h4>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                        <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                          {item.storeName}
                        </span>
                        <span>•</span>
                        <span>Qté : {item.quantity}</span>
                        {item.notes && (
                          <>
                            <span>•</span>
                            <span className="italic">{item.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0">
                    <span className="font-black text-sm text-neutral-900 dark:text-neutral-100 tabular-nums">
                      {item.price * item.quantity} €
                    </span>
                    {basket.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-neutral-400 hover:text-rose-500 transition-colors p-1 cursor-pointer"
                        title="Supprimer cet article"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add Another Item Accordion / Form */}
            {!isAddingItem ? (
              <button
                type="button"
                onClick={() => setIsAddingItem(true)}
                className="w-full h-11 px-4 rounded-xl border-2 border-dashed border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/20 hover:border-neutral-400 text-neutral-700 dark:text-neutral-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus size={16} />
                <span>Ajouter un autre article au panier</span>
              </button>
            ) : (
              <div className="p-4 sm:p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-xs text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                    <Plus size={14} className="text-emerald-600 dark:text-emerald-400" />
                    Nouvel article à faire acheter
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddingItem(false)}
                    className="text-xs font-semibold text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Nom de l'article &amp; référence précise
                    </label>
                    <div className="relative">
                      <ShoppingBag size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                      <input
                        type="text"
                        value={newItemTitle}
                        onChange={(e) => setNewItemTitle(e.target.value)}
                        placeholder="Ex : Coffret Chocolat Pierre Hermé 24 pièces, iPad Air 128Go..."
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Type d'enseigne / Boutique
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {STORE_CATEGORIES.map((cat) => {
                        const isSelected = newItemStoreCat === cat.label;
                        const CatIcon = cat.icon;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setNewItemStoreCat(cat.label);
                              setNewItemStoreName(cat.label);
                            }}
                            className={`p-2.5 rounded-xl text-left transition-all border flex items-center gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                            }`}
                          >
                            <CatIcon size={14} className={isSelected ? 'text-white' : 'text-neutral-600 dark:text-neutral-400'} />
                            <span className="text-[11px] font-bold truncate">{cat.label.split('(')[0].trim()}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Nom du magasin spécifique (optionnel)
                    </label>
                    <div className="relative">
                      <Store size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                      <input
                        type="text"
                        value={newItemStoreName}
                        onChange={(e) => setNewItemStoreName(e.target.value)}
                        placeholder="Ex : Sephora Champs-Élysées, Duty Free Orly 3..."
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Prix estimé (€)
                    </label>
                    <div className="relative">
                      <Euro size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                      <input
                        type="number"
                        min="1"
                        value={newItemPrice}
                        onChange={(e) => setNewItemPrice(e.target.value)}
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Quantité
                    </label>
                    <div className="flex items-center gap-1">
                      {['1', '2', '3', '4', '5'].map((q) => {
                        const isSelected = newItemQuantity === q;
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setNewItemQuantity(q)}
                            className={`flex-1 h-11 rounded-xl text-xs font-bold transition-all cursor-pointer border tabular-nums ${
                              isSelected
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300'
                            }`}
                          >
                            {q}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Lien du produit ou note pour le voyageur
                    </label>
                    <div className="relative">
                      <LinkIcon size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                      <input
                        type="text"
                        value={newItemUrl}
                        onChange={(e) => setNewItemUrl(e.target.value)}
                        placeholder="Lien web direct ou précision de taille/couleur..."
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddItemToBasket}
                  className="w-full h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs hover:shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                >
                  Valider et ajouter au panier
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Block 2: Trajet, Commission & Séquestre Express (< 30 s) */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 flex items-center justify-between gap-2 font-bold text-xs sm:text-sm uppercase tracking-wider">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <Euro size={14} />
              </span>
              <span className="truncate">2. Trajet, Commission &amp; Séquestre</span>
            </div>
            <span className="text-[10px] font-bold bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-2.5 py-0.5 rounded-full text-neutral-600 dark:text-neutral-300 shrink-0">
              Publication 30 s
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Compact Route Row */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                  Ville d'achat
                </label>
                <CityAutocomplete
                  name="departureLocation"
                  value={departureLocation}
                  onChange={setDepartureLocation}
                  placeholder="Ex : Paris, Marseille, Milan, Dubaï..."
                />
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    const temp = departureLocation;
                    setDepartureLocation(deliveryLocation);
                    setDeliveryLocation(temp);
                  }}
                  title="Inverser les villes"
                  aria-label="Inverser les villes"
                  className="w-11 h-11 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition-all cursor-pointer active:scale-95"
                >
                  <ArrowLeftRight size={16} />
                </button>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                  Ville de livraison
                </label>
                <CityAutocomplete
                  name="deliveryLocation"
                  value={deliveryLocation}
                  onChange={setDeliveryLocation}
                  placeholder="Ex : Alger, Oran, Constantine..."
                  required
                />
              </div>
            </div>

            <div className="space-y-3">
              <span className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                Photo de référence du produit (optionnel)
              </span>
              <label className="relative flex items-center justify-center p-3 h-16 rounded-xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/40 hover:border-indigo-500 cursor-pointer transition-all overflow-hidden">
                {photoPreview ? (
                  <img src={photoPreview} alt="Aperçu article" className="w-full h-full object-cover rounded-lg" />
                ) : (
                  <div className="flex items-center gap-2 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    <Camera size={15} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Joindre une photo produit</span>
                  </div>
                )}
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
              </label>
            </div>

            {/* Commission + Financial Recap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                  Commission proposée au voyageur (€)
                </label>
                <div className="relative flex items-center">
                  <Euro size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                  <input
                    type="number"
                    min="10"
                    value={commission}
                    onChange={(e) => setCommission(e.target.value)}
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-bold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                  />
                </div>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 block tabular-nums">
                  Recommandé : <strong className="text-emerald-600 dark:text-emerald-400">{Math.max(15, Math.round(itemsSubtotal * 0.18))} €</strong>
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 space-y-1 text-xs tabular-nums">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
                  <span>Sous-total boutique :</span>
                  <span className="font-bold">{itemsSubtotal} €</span>
                </div>
                <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
                  <span>Commission voyageur :</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">+{commNum} €</span>
                </div>
                <div className="flex justify-between text-neutral-500 dark:text-neutral-400 text-[11px]">
                  <span>Séquestre Stripe (3%) :</span>
                  <span>{stripeEscrowFee} €</span>
                </div>
                <div className="pt-1.5 border-t border-neutral-200 dark:border-neutral-800 flex justify-between font-black text-sm text-neutral-900 dark:text-neutral-100">
                  <span>Total bloqué sous séquestre :</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{totalBudget} €</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Collapsible Optional Advanced Options */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedShopOptions(!showAdvancedShopOptions)}
            aria-expanded={showAdvancedShopOptions}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-neutral-900 dark:text-neutral-100">
                Options avancées (facultatif)
              </span>
              <span className="block text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                Date limite, nom du destinataire, négociation de commission
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-bold text-neutral-700 dark:text-neutral-300 shrink-0">
              {showAdvancedShopOptions ? 'Masquer' : 'Afficher'}
            </span>
          </button>

          {showAdvancedShopOptions && (
            <div className="p-4 sm:p-5 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Date limite de réception
                  </label>
                  <div className="relative">
                    <Calendar size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                    <input
                      type="date"
                      value={deadlineDate}
                      onChange={(e) => setDeadlineDate(e.target.value)}
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-semibold text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 tabular-nums transition-colors"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Destinataire (Nom &amp; Contact)
                  </label>
                  <div className="relative">
                    <User size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                    <input
                      type="text"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="Personne qui recevra la livraison"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-medium text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <Handshake size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <span className="font-bold text-xs text-neutral-900 dark:text-neutral-200">
                    Accepter les contre-propositions de commission ?
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptNegotiation}
                    onChange={(e) => setAcceptNegotiation(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-200 peer-focus:outline-none rounded-full peer dark:bg-neutral-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Big Indigo Pill CTA Button */}
        <button
          type="submit"
          className="w-full h-11 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm hover:shadow-md transition-all active:scale-[0.99] cursor-pointer tabular-nums"
        >
          <Send size={17} strokeWidth={2.4} />
          <span>Publier ma commande d'achat ({basket.length} articles · {totalBudget} €)</span>
        </button>
      </form>

      {/* 3. Section "Mes commandes récentes" */}
      <section className={`space-y-4 pt-2 ${activeView === 'browse' ? 'hidden' : ''}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <span className="w-1.5 h-5 bg-emerald-600 rounded-full inline-block" />
            <span>Mes commandes d'achat récentes</span>
            {shoppingRequests.length > 0 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 tabular-nums">
                {shoppingRequests.length}
              </span>
            )}
          </h2>

          {shoppingRequests.length > 0 && (
            <button
              type="button"
              className="text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Voir tout</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        {shoppingRequests.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shoppingRequests.map((req) => (
              <UnifiedListingCard
                key={req.id}
                request={req}
                onSelect={() => onRequest?.(req)}
                ctaLabel="Voir la commande"
              />
            ))}
          </div>
        ) : (
          <div className="p-8 sm:p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 flex items-center justify-center mx-auto shadow-xs">
              <ShoppingCart size={26} />
            </div>

            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
                Aucune commande d'achat pour le moment
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Remplissez vos articles ci-dessus et cliquez sur « Publier ma commande » pour trouver un voyageur acheteur.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 5. Floating Native-Style Mobile Shopping Capsule */}
      {activeView === 'order' && (
        <div className="fixed bottom-[calc(70px+env(safe-area-inset-bottom,0px))] inset-x-3 z-30 px-3.5 py-2 rounded-2xl bg-neutral-900/95 dark:bg-neutral-800/95 backdrop-blur-xl text-white border border-white/10 flex items-center justify-between gap-2.5 sm:hidden shadow-xl tabular-nums">
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold text-neutral-300 uppercase tracking-wider">
              {basket.length} article(s) · {itemsSubtotal} €
            </span>
            <span className="text-xs font-extrabold text-emerald-400 truncate block">
              Gain voyageur : +{commNum} €
            </span>
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={basket.length === 0}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all shrink-0 cursor-pointer whitespace-nowrap"
          >
            <ShoppingCart size={13} />
            <span>Commander ({totalBudget} €)</span>
          </button>
        </div>
      )}
    </div>
  );
};
