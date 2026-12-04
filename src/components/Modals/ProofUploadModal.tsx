import React, { useRef, useState } from 'react';
import {
  X,
  UploadCloud,
  CheckCircle2,
  FileText,
  Plane,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Loader2,
  Lock,
  AlertCircle,
} from 'lucide-react';
import { ProductItem } from '../../types';

interface UploadedProofFile {
  name: string;
  sizeBytes: number;
  mimeType: string;
  dataUrl: string;
}

interface ProofUploadModalProps {
  product: ProductItem | null;
  onClose: () => void;
  onProceedToDelivery: (proofs?: { receipt: UploadedProofFile; ticket: UploadedProofFile }) => void;
}

export const ProofUploadModal: React.FC<ProofUploadModalProps> = ({
  product,
  onClose,
  onProceedToDelivery,
}) => {
  const [receiptFile, setReceiptFile] = useState<UploadedProofFile | null>(null);
  const [ticketFile, setTicketFile] = useState<UploadedProofFile | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [loadingTicket, setLoadingTicket] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const ticketInputRef = useRef<HTMLInputElement>(null);

  if (!product) return null;

  const readProofFile = (file: File, kind: 'receipt' | 'ticket') => {
    setUploadError('');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type) && !/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) {
      setUploadError('Format accepté : JPG, PNG, WebP ou PDF.');
      return;
    }
    if (!file.size || file.size > 10 * 1024 * 1024) {
      setUploadError('Le fichier doit être non vide et inférieur à 10 Mo.');
      return;
    }
    if (kind === 'receipt') setLoadingReceipt(true);
    else setLoadingTicket(true);

    const reader = new FileReader();
    reader.onload = () => {
      const proof: UploadedProofFile = {
        name: file.name,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: typeof reader.result === 'string' ? reader.result : '',
      };
      if (kind === 'receipt') {
        setReceiptFile(proof);
        setLoadingReceipt(false);
      } else {
        setTicketFile(proof);
        setLoadingTicket(false);
      }
    };
    reader.onerror = () => {
      setUploadError(`Impossible de lire le fichier ${file.name}.`);
      setLoadingReceipt(false);
      setLoadingTicket(false);
    };
    reader.readAsDataURL(file);
  };

  const isAllValid = Boolean(receiptFile && ticketFile);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proof-title"
        className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-[28px] shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-slate-900 px-6 py-5 text-white flex items-center justify-between border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-blue-400" />
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-400">
                Protocole Shop &amp; Go
              </span>
            </div>
            <h3 id="proof-title" className="font-black text-lg text-white">
              Validation Obligatoire du Shopper
            </h3>
            <p className="text-xs text-slate-400 font-medium">
              Téléversement des deux preuves tangibles pour débloquer la remise
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="grid grid-cols-3 gap-2">
            <div className="flex items-center gap-2 p-2 rounded-xl border bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500">
              <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black">
                <CheckCircle2 size={12} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">1. Commande</div>
                <div className="text-[9px] text-slate-400 truncate">Séquestre acté</div>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 rounded-xl border bg-blue-50 dark:bg-blue-950/40 border-blue-600 text-blue-600 dark:text-blue-300 ring-2 ring-blue-500/20">
              <div className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-black">
                2
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">2. Preuves</div>
                <div className="text-[9px] text-slate-400 truncate">Ticket &amp; Vol</div>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 rounded-xl border bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500">
              <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-black">
                3
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold truncate">3. Remise</div>
                <div className="text-[9px] text-slate-400 truncate">Code PIN</div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              Pour garantir l’authenticité de la commande, importez la photo ou le PDF du ticket de caisse officiel et de votre justificatif de vol.
            </p>
          </div>

          {uploadError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Proof 1: Real Store Receipt Upload */}
          <div className="border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 bg-slate-50/50 dark:bg-slate-800/50">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-bold text-xs text-slate-900 dark:text-white">
                  1. Preuve d’achat officielle (Ticket / Facture)
                </span>
              </div>
              {receiptFile && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Joint
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
              Ticket de caisse chez <strong>{product.originStore}</strong> ({product.price.toFixed(2)} €).
            </p>

            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readProofFile(file, 'receipt');
                e.target.value = '';
              }}
            />

            {receiptFile ? (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{receiptFile.name} ({Math.round(receiptFile.sizeBytes / 1024)} Ko)</span>
                </div>
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  className="text-slate-600 dark:text-slate-300 hover:underline text-[11px] font-semibold ml-2 shrink-0 cursor-pointer"
                >
                  Remplacer
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                disabled={loadingReceipt}
                className="w-full py-5 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 rounded-xl bg-white dark:bg-slate-800/80 flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-300 transition-colors cursor-pointer"
              >
                {loadingReceipt ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    <span className="text-xs font-semibold">Chargement du document…</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                    <span className="text-xs font-bold">Importer ou photographier le ticket de caisse</span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">JPG, PNG, WebP ou PDF (max 10 Mo)</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Proof 2: Real Boarding Pass / Flight Ticket Upload */}
          <div className="border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 bg-slate-50/50 dark:bg-slate-800/50">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Plane className="w-4 h-4 text-blue-600 dark:text-blue-400 -rotate-45" />
                <span className="font-bold text-xs text-slate-900 dark:text-white">
                  2. Preuve de voyage (Billet d’avion / Carte d’embarquement)
                </span>
              </div>
              {ticketFile && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Joint
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
              Vol correspondant au trajet : <strong>{product.originCity} → {product.destination}</strong>.
            </p>

            <input
              ref={ticketInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readProofFile(file, 'ticket');
                e.target.value = '';
              }}
            />

            {ticketFile ? (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{ticketFile.name} ({Math.round(ticketFile.sizeBytes / 1024)} Ko)</span>
                </div>
                <button
                  type="button"
                  onClick={() => ticketInputRef.current?.click()}
                  className="text-slate-600 dark:text-slate-300 hover:underline text-[11px] font-semibold ml-2 shrink-0 cursor-pointer"
                >
                  Remplacer
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => ticketInputRef.current?.click()}
                disabled={loadingTicket}
                className="w-full py-5 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 rounded-xl bg-white dark:bg-slate-800/80 flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-300 transition-colors cursor-pointer"
              >
                {loadingTicket ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    <span className="text-xs font-semibold">Chargement du billet…</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                    <span className="text-xs font-bold">Importer votre billet ou carte d’embarquement</span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">PDF ou photo haute résolution (max 10 Mo)</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <ShieldCheck size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">Séquestre Stripe</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Remboursement garanti sous séquestre.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <Plane size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">Vol IATA Confirmé</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Rapprochement PNR et carte d’embarquement.</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <Lock size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold text-slate-900 dark:text-white">Code PIN 4 chiffres</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Validation physique à la remise finale.</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={!isAllValid}
              onClick={() => receiptFile && ticketFile && onProceedToDelivery({ receipt: receiptFile, ticket: ticketFile })}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Enregistrer et passer à la remise</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
