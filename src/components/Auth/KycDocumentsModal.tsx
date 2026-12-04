import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  FileText,
  CreditCard,
  Camera,
  Home,
  CheckCircle2,
  Clock,
  AlertCircle,
  Lock,
  Check,
  X,
  LucideIcon,
  BadgeCheck,
  Info,
  Plane,
  Package,
  Shield,
  Zap,
  XCircle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { KycDocumentType, UserProfileSelection } from '../../types/auth';
import { Dialog } from '../marketplace/Dialog';
import { CameraCapture } from '../common/CameraCapture';

const MAX_DATA_URL_BYTES = 2_800_000;

interface DocumentSlot {
  type: KycDocumentType;
  title: string;
  subtitle: string;
  tag: string;
  required: boolean;
  cameraMode: 'user' | 'environment';
  acceptFiles: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
}

const DOCUMENT_SLOTS: DocumentSlot[] = [
  {
    type: 'passport',
    title: 'Passeport biométrique',
    subtitle: 'Page principale lisible avec photo nette et zone de lecture optique MRZ',
    tag: 'Document officiel',
    required: true,
    cameraMode: 'environment',
    acceptFiles: 'image/jpeg,image/png,image/webp,application/pdf',
    icon: FileText,
    iconColor: 'text-blue-600 dark:text-blue-400',
    iconBg: 'bg-blue-50 dark:bg-blue-950/60 border-blue-200/60 dark:border-blue-800/60',
  },
  {
    type: 'cni',
    title: "Carte Nationale d'Identité",
    subtitle: 'Recto / Verso en cours de validité (UE ou Carte de séjour biométrique)',
    tag: 'Format UE / Biométrique',
    required: false,
    cameraMode: 'environment',
    acceptFiles: 'image/jpeg,image/png,image/webp,application/pdf',
    icon: CreditCard,
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    iconBg: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/60 dark:border-indigo-800/60',
  },
  {
    type: 'selfie',
    title: 'Selfie de vérification',
    subtitle: "Photo nette de votre visage tenant votre pièce d'identité",
    tag: 'Caméra frontale',
    required: true,
    cameraMode: 'user',
    acceptFiles: 'image/jpeg,image/png,image/webp',
    icon: Camera,
    iconColor: 'text-purple-600 dark:text-purple-400',
    iconBg: 'bg-purple-50 dark:bg-purple-950/60 border-purple-200/60 dark:border-purple-800/60',
  },
  {
    type: 'proof_of_address',
    title: 'Justificatif de domicile',
    subtitle: 'Facture énergie, télécom ou quittance certifiée datant de moins de 3 mois',
    tag: 'Adresse certifiée',
    required: false,
    cameraMode: 'environment',
    acceptFiles: 'image/jpeg,image/png,image/webp,application/pdf',
    icon: Home,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/60 dark:border-emerald-800/60',
  },
];

async function readFileDataUrl(file: File, previewUrl: string): Promise<string> {
  let dataUrl = previewUrl;
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
      reader.readAsDataURL(file);
    });
  }
  if (dataUrl.length > MAX_DATA_URL_BYTES) {
    throw new Error(
      `Le fichier "${file.name}" dépasse la limite autorisée (~2 Mo). Veuillez le compresser ou prendre une nouvelle photo.`,
    );
  }
  return dataUrl;
}

export const KycDocumentsModal: React.FC = () => {
  const {
    user,
    isKycModalOpen,
    isKycVerified,
    closeKycModal,
    kycDocuments,
    uploadKycDocument,
    profileSelection,
    setProfileSelection,
    setActivePlatform,
    refreshSession,
    openAuthModal,
  } = useAuth();

  const [activeSlot, setActiveSlot] = useState<KycDocumentType | null>(null);
  const [uploadingType, setUploadingType] = useState<KycDocumentType | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<UserProfileSelection>(
    profileSelection || 'voyageur',
  );
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isKycModalOpen && user) {
      void refreshSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKycModalOpen]);

  if (!isKycModalOpen) return null;

  const getDocStatus = (type: KycDocumentType) => {
    return kycDocuments.find((d) => d.type === type) || null;
  };

  const handleRealSubmit = async (slot: DocumentSlot, file: File, previewUrl: string) => {
    if (!user) {
      setToast({
        kind: 'error',
        text: 'Connectez-vous ou créez un compte avant de transmettre vos documents.',
      });
      return;
    }
    setToast(null);
    setUploadingType(slot.type);
    try {
      const fileData = await readFileDataUrl(file, previewUrl);
      await uploadKycDocument(slot.type, slot.title, file.name, {
        mimeType: file.type || 'image/jpeg',
        fileData,
      });
      setActiveSlot(null);
      setToast({
        kind: 'success',
        text: `Document "${slot.title}" transmis. Statut : En attente de validation par un administrateur.`,
      });
    } catch (err) {
      setToast({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la transmission du justificatif.',
      });
    } finally {
      setUploadingType(null);
    }
  };

  const hasPendingDoc = kycDocuments.some((d) => d.status === 'pending');
  const hasVerifiedDoc = isKycVerified;

  const handleConfirmAndActivate = () => {
    if (!isKycVerified && selectedProfile !== 'expediteur') {
      setToast({
        kind: 'error',
        text: 'Les profils Voyageur et Double Profil seront activés dès la validation de votre dossier KYC par notre équipe.',
      });
      return;
    }
    setProfileSelection(selectedProfile);
    if (selectedProfile === 'voyageur') {
      setActivePlatform('shopandgo');
    } else if (selectedProfile === 'expediteur') {
      setActivePlatform('bagandgo');
    }
    closeKycModal();
  };

  const currentStep = hasVerifiedDoc ? 3 : hasPendingDoc ? 2 : 1;

  return (
    <Dialog title="Vérification d'Identité (KYC) & Séquestre Stripe" onClose={closeKycModal} wide>
      <div className="space-y-6 text-slate-800 dark:text-slate-100">
        {/* Stepper */}
        <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 backdrop-blur-md">
          <div className="grid grid-cols-3 gap-2">
            {[
              { num: 1, title: 'Profil actif', subtitle: 'Voyageur / Expéditeur' },
              { num: 2, title: 'Documents transmis', subtitle: 'En attente de contrôle' },
              { num: 3, title: 'Identité certifiée', subtitle: 'Validation administrateur' },
            ].map((s) => {
              const active = currentStep === s.num;
              const completed = currentStep > s.num || (s.num === 3 && hasVerifiedDoc);
              return (
                <div
                  key={s.num}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all border ${
                    completed
                      ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                      : active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border-blue-500/40 dark:border-blue-500/50 ring-2 ring-blue-500/10'
                        : 'border-transparent text-slate-400 dark:text-slate-500 opacity-60'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                      completed
                        ? 'bg-emerald-600 text-white'
                        : active
                          ? 'bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-xs'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                    }`}
                  >
                    {completed ? <Check size={13} strokeWidth={3} /> : s.num}
                  </span>
                  <div className="min-w-0 hidden sm:block">
                    <p className="text-xs font-bold leading-tight truncate">{s.title}</p>
                    <p className="text-[10px] opacity-75 truncate">{s.subtitle}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Security Trust Bar */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-900/5 via-indigo-900/5 to-emerald-900/5 dark:from-blue-950/40 dark:via-indigo-950/30 dark:to-emerald-950/40 border border-blue-200/60 dark:border-blue-800/40 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shrink-0 shadow-sm shadow-blue-500/20">
            <ShieldCheck size={22} />
          </div>
          <div className="text-sm flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="font-bold text-slate-900 dark:text-white">
                Contrôle d'Identité &amp; Séquestre Bancaire
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase border ${
                  isKycVerified
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : hasPendingDoc
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      : 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20'
                }`}
              >
                <Shield size={10} />
                {isKycVerified
                  ? 'KYC Vérifié'
                  : hasPendingDoc
                    ? 'En attente de validation'
                    : 'Contrôle requis'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                <Lock size={10} /> TLS / AES-256
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed">
              Capturez votre pièce d'identité et votre selfie en direct. Chaque document est transmis à notre équipe de conformité et reste en attente jusqu'à sa validation manuelle.
            </p>
          </div>
        </div>

        {!user && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle size={17} className="text-amber-600 shrink-0" />
              <span>Vous devez être connecté pour déposer et associer vos justificatifs à votre compte.</span>
            </div>
            <button
              type="button"
              onClick={() => {
                closeKycModal();
                openAuthModal();
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
            >
              Se connecter
            </button>
          </div>
        )}

        {/* Toast notification */}
        {toast && (
          <div
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-2xl border text-xs sm:text-sm flex items-center justify-between shadow-xs ${
              toast.kind === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.kind === 'success' ? (
                <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span className="font-semibold">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg transition-colors"
              aria-label="Fermer la notification"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Step 1: Profile Choice */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold">1</span>
              Choix de votre activité principale
            </label>
            <span className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
              Interchangeable à tout moment
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                id: 'voyageur' as UserProfileSelection,
                title: 'Voyageur (Shop & Go)',
                desc: 'Monétisez vos kilos de bagages & achetez en duty-free',
                icon: Plane,
                badge: 'KYC vérifié requis',
              },
              {
                id: 'expediteur' as UserProfileSelection,
                title: 'Expéditeur (Bag & Go)',
                desc: 'Confiez vos colis à un voyageur vérifié en main propre',
                icon: Package,
                badge: 'Accès immédiat',
              },
              {
                id: 'both' as UserProfileSelection,
                title: 'Double Profil Actif',
                desc: 'Voyagez et expédiez selon vos besoins sans restriction',
                icon: Zap,
                badge: 'KYC vérifié requis',
              },
            ].map((option) => {
              const active = selectedProfile === option.id;
              const OptionIcon = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSelectedProfile(option.id)}
                  className={`p-4 rounded-2xl border text-left transition-all duration-200 relative flex flex-col justify-between group ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-white ring-2 ring-blue-600/20 shadow-md shadow-blue-500/10'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 hover:shadow-xs'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 group-hover:border-blue-400'
                        }`}
                      >
                        <OptionIcon size={18} />
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {active && <Check size={12} strokeWidth={3} />}
                      </div>
                    </div>
                    <p className="font-extrabold text-sm mb-1 text-slate-900 dark:text-white">
                      {option.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                      {option.desc}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-slate-800/80">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        active
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {option.badge}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Real Camera / Document Upload */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold">2</span>
              Pièces officielles à fournir
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-semibold">
              <Lock size={12} className="text-emerald-500" /> Transmission chiffrée
            </span>
          </div>

          <div className="space-y-3">
            {DOCUMENT_SLOTS.map((slot) => {
              const currentDoc = getDocStatus(slot.type);
              const status = currentDoc?.status || 'missing';
              const isUploading = uploadingType === slot.type;
              const isCaptureOpen = activeSlot === slot.type;
              const Icon = slot.icon;

              return (
                <div
                  key={slot.type}
                  className={`p-4 rounded-2xl border transition-all duration-200 space-y-3 ${
                    status === 'verified'
                      ? 'border-emerald-500/40 bg-emerald-50/30 dark:bg-emerald-950/20 shadow-xs'
                      : status === 'rejected'
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50/30 dark:bg-rose-950/20'
                        : 'border-slate-200/90 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 shadow-xs'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${slot.iconBg}`}
                      >
                        <Icon size={22} className={slot.iconColor} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-extrabold text-sm text-slate-900 dark:text-white">
                            {slot.title}
                          </p>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {slot.tag}
                          </span>
                          {slot.required && (
                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                              Requis
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                          {slot.subtitle}
                        </p>
                        {currentDoc?.fileName && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono mt-1.5 flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="text-blue-600 shrink-0" />
                            Fichier : <span className="font-bold">{currentDoc.fileName}</span>
                          </p>
                        )}
                        {status === 'rejected' && currentDoc?.rejectionReason && (
                          <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-1.5 font-semibold flex items-center gap-1">
                            <XCircle size={13} className="shrink-0" />
                            Motif du rejet : {currentDoc.rejectionReason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0">
                      {status === 'verified' && (
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          <BadgeCheck size={16} /> Vérifié
                        </span>
                      )}

                      {status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <Clock size={15} /> En attente de contrôle
                        </span>
                      )}

                      {status === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                          <XCircle size={15} /> Rejeté
                        </span>
                      )}

                      {status === 'missing' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          Manquant
                        </span>
                      )}

                      {status !== 'verified' && (
                        <button
                          type="button"
                          disabled={isUploading || !user}
                          onClick={() =>
                            setActiveSlot(isCaptureOpen ? null : slot.type)
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white dark:bg-blue-600 dark:hover:bg-blue-500 transition-all shadow-xs"
                        >
                          {isUploading ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              Envoi en cours…
                            </>
                          ) : (
                            <>
                              <Camera size={14} />
                              {isCaptureOpen
                                ? 'Fermer'
                                : status === 'missing'
                                  ? 'Capturer / Importer'
                                  : 'Remplacer'}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isCaptureOpen && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <CameraCapture
                        mode={slot.cameraMode}
                        label={slot.title}
                        captureLabel={
                          slot.type === 'selfie'
                            ? 'Prendre mon selfie'
                            : 'Capturer le document'
                        }
                        acceptFiles={slot.acceptFiles}
                        onCapture={(file, url) =>
                          void handleRealSubmit(slot, file, url)
                        }
                        onError={(msg) =>
                          setToast({ kind: 'error', text: msg })
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 3: Explanation Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border-l-4 border-l-blue-600 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3.5 shadow-xs">
          <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 shrink-0">
            <Info size={18} />
          </div>
          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white block mb-0.5 text-sm font-bold">
              Validation manuelle par un administrateur
            </strong>
            Une fois vos documents transmis, votre dossier passe au statut « En attente de contrôle ». Dès validation par l’équipe BagVoyage, le badge « Identité vérifiée (KYC) » et les fonctionnalités Voyageur s’activent automatiquement.
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs font-semibold">
            {isKycVerified ? (
              <span className="text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-500" />
                Identité vérifiée. Vos profils sont prêts à être activés.
              </span>
            ) : hasPendingDoc ? (
              <span className="text-amber-700 dark:text-amber-400 flex items-center gap-2">
                <Clock size={15} className="text-amber-500" />
                Documents en attente de validation administrative.
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <AlertCircle size={15} className="text-slate-400" />
                Capturez ou importez au minimum un Passeport/CNI et un Selfie.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={closeKycModal}
              className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleConfirmAndActivate}
              disabled={!isKycVerified && selectedProfile !== 'expediteur'}
              className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all flex items-center justify-center gap-2 ${
                isKycVerified || selectedProfile === 'expediteur'
                  ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-700 active:scale-95 shadow-md shadow-blue-500/25'
                  : 'bg-slate-300 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none'
              }`}
            >
              <ShieldCheck size={16} />
              <span>
                {selectedProfile === 'expediteur' && !isKycVerified
                  ? 'Activer profil Expéditeur'
                  : 'Activer mes profils'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
};
