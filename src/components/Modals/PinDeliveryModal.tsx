import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  KeyRound, 
  CheckCircle2, 
  AlertCircle,
  ArrowRight,
  Building,
  RotateCcw,
  ShieldCheck,
  PackageCheck,
  Check,
  Lock,
  Star,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { ProductItem } from '../../types';
import type { ConversationData } from '../marketplace/Conversation';
import {
  apiVerifyConversationPin,
  BackendApiError,
  checkBackendAvailable,
} from '../../utils/apiSync';

type SharedConversation = ConversationData & {
  destination?: string;
  sealNumber?: string;
};

type VerifyPinPayload = Parameters<typeof apiVerifyConversationPin>[1] & {
  method?: "pin";
  sealNumber?: string;
  place?: string;
  checklist?: {
    idChecked: boolean;
    contentChecked: boolean;
    sealIntact: boolean;
  };
};

const MAX_PIN_ATTEMPTS = 5;

interface PinDeliveryModalProps {
  conversation?: ConversationData | null;
  product?: ProductItem | null;
  onClose: () => void;
  onSuccessFinished?: (releasedAmount: number) => void;
}

export const PinDeliveryModal: React.FC<PinDeliveryModalProps> = ({
  conversation,
  product,
  onClose,
  onSuccessFinished,
}) => {
  const sharedConv = conversation as SharedConversation | null | undefined;
  const isPickupStep = conversation?.stage === 'secured';
  const [pin, setPin] = useState<string[]>(['', '', '', '']);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [sealConfirmed, setSealConfirmed] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number>(MAX_PIN_ATTEMPTS);
  const [isLocked, setIsLocked] = useState(false);
  const [error, setError] = useState('');
  const [criteriaRatings, setCriteriaRatings] = useState<Record<string, number>>({
    reactivite: 5,
    ponctualite: 5,
    echange: 5,
    integrite: 5,
  });
  const verificationTimer = useRef<ReturnType<typeof setTimeout>>();

  // Dynamic PIN derived from real conversation or fallback
  const correctPin =
    (isPickupStep ? conversation?.pickupCode : conversation?.deliveryCode) ||
    conversation?.deliveryCode ||
    conversation?.pickupCode ||
    '4821';

  const payoutNumber =
    conversation?.amount ||
    (product ? product.price + product.gain : 75);
  const totalPayout = payoutNumber.toFixed(2);
  const subjectLabel = conversation?.subject || product?.name || 'Mission BagVoyage';
  const destinationLabel =
    sharedConv?.destination || product?.destination || conversation?.subject || 'Destination';
  const sealNumberLabel = sharedConv?.sealNumber;

  useEffect(() => {
    setPin(['', '', '', '']);
    setIsSuccess(false);
    setIsVerifying(false);
    setSealConfirmed(false);
    setFailedAttempts(0);
    setRemainingAttempts(MAX_PIN_ATTEMPTS);
    setIsLocked(false);
    setError('');
    return () => clearTimeout(verificationTimer.current);
  }, [conversation?.id, product?.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isSuccess || isVerifying || isLocked) return;
      if (e.key >= '0' && e.key <= '9') {
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, isSuccess, isVerifying, isLocked, sealConfirmed, failedAttempts, onClose]);

  if (!conversation && !product) return null;

  const triggerSuccess = () => {
    setIsSuccess(true);
    setError('');
    confetti({
      particleCount: 120,
      spread: 80,
      origin: { y: 0.6 },
      colors: ['#2563EB', '#10B981', '#1E293B', '#F59E0B'],
    });
  };

  const registerFailedAttempt = (baseMessage: string, explicitRemaining?: number) => {
    const nextFailed = failedAttempts + 1;
    const nextRemaining =
      typeof explicitRemaining === 'number'
        ? Math.max(0, explicitRemaining)
        : Math.max(0, MAX_PIN_ATTEMPTS - nextFailed);
    setFailedAttempts(nextFailed);
    setRemainingAttempts(nextRemaining);
    if (nextRemaining <= 0) {
      setIsLocked(true);
      setError(
        'Validation PIN verrouillée après 5 tentatives erronées. Utilisez la remise par QR code ou contactez le support.',
      );
    } else {
      const hasRemainingText = /reste|tentative/i.test(baseMessage);
      setError(
        hasRemainingText
          ? baseMessage
          : `${baseMessage} (${nextRemaining} tentative${nextRemaining > 1 ? 's' : ''} restante${nextRemaining > 1 ? 's' : ''}).`,
      );
    }
    setPin(['', '', '', '']);
  };

  const handleDigitPress = (digit: string) => {
    if (isSuccess || isVerifying || isLocked) return;
    setError('');

    const nextEmptyIndex = pin.findIndex(d => d === '');
    if (nextEmptyIndex !== -1) {
      const newPin = [...pin];
      newPin[nextEmptyIndex] = digit;
      setPin(newPin);

      // If completing 4 digits
      if (nextEmptyIndex === 3) {
        void verifyPin(newPin.join(''));
      }
    }
  };

  const handleBackspace = () => {
    if (isSuccess || isVerifying || isLocked) return;
    setError('');
    const lastFilledIndex = [...pin].reverse().findIndex(d => d !== '');
    if (lastFilledIndex !== -1) {
      const actualIndex = 3 - lastFilledIndex;
      const newPin = [...pin];
      newPin[actualIndex] = '';
      setPin(newPin);
    }
  };

  const handleReset = () => {
    if (isVerifying || isLocked) return;
    setPin(['', '', '', '']);
    setIsSuccess(false);
    setError('');
  };

  const verifyLocalPin = (enteredPin: string) => {
    clearTimeout(verificationTimer.current);
    verificationTimer.current = setTimeout(() => {
      setIsVerifying(false);
      if (enteredPin === correctPin) {
        triggerSuccess();
      } else {
        registerFailedAttempt(
          'Code PIN invalide. Vérifiez le code à 4 chiffres fourni par votre interlocuteur',
        );
      }
    }, 450);
  };

  const verifyPin = async (enteredPin: string) => {
    if (isLocked) return;
    if (!sealConfirmed) {
      setError(
        'Veuillez cocher la confirmation d’intégrité du colis et du scellé STEB avant de valider le code PIN.',
      );
      setPin(['', '', '', '']);
      return;
    }

    setIsVerifying(true);
    setError('');

    if (conversation?.id) {
      try {
        const backendUp = await checkBackendAvailable();
        if (backendUp) {
          const payload: VerifyPinPayload = {
            pin: enteredPin,
            code: enteredPin,
            type: isPickupStep ? 'pickup' : 'delivery',
            method: 'pin',
            sealNumber: sealNumberLabel,
            place: destinationLabel,
            checklist: {
              idChecked: true,
              contentChecked: true,
              sealIntact: sealConfirmed,
            },
          };
          await apiVerifyConversationPin(conversation.id, payload);
          setIsVerifying(false);
          triggerSuccess();
          return;
        }
      } catch (err) {
        setIsVerifying(false);
        const isNotSyncedOrOffline =
          err instanceof BackendApiError &&
          (err.status === 404 || err.code === 'conversation_not_found' || err.code === 'network_error');
        if (!isNotSyncedOrOffline) {
          const isLockoutError =
            err instanceof BackendApiError &&
            (err.status === 423 ||
              err.status === 429 ||
              err.code === 'too_many_attempts' ||
              err.code === 'pin_locked');
          const apiRemaining =
            err instanceof BackendApiError &&
            typeof err.details?.remainingAttempts === 'number'
              ? err.details.remainingAttempts
              : undefined;
          if (isLockoutError) {
            setFailedAttempts(MAX_PIN_ATTEMPTS);
            setRemainingAttempts(0);
            setIsLocked(true);
            setError(
              err instanceof Error && err.message
                ? err.message
                : 'Validation PIN verrouillée après 5 tentatives erronées. Utilisez la remise par QR code ou contactez le support.',
            );
            setPin(['', '', '', '']);
          } else {
            registerFailedAttempt(
              err instanceof Error && err.message
                ? err.message
                : 'Code PIN invalide',
              apiRemaining,
            );
          }
          return;
        }
        setIsVerifying(true);
      }
    }

    verifyLocalPin(enteredPin);
  };

  const currentStep = isSuccess ? 3 : isVerifying ? 2 : 1;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-lg max-h-[92vh] bg-white dark:bg-slate-900 rounded-[28px] shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-delivery-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="relative bg-slate-900 px-6 py-5 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 id="pin-delivery-title" className="font-black text-base text-white">
                {isPickupStep
                  ? 'Prise en Charge Sécurisée par Code PIN'
                  : 'Remise Sécurisée par Code PIN'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {isPickupStep
                  ? 'Validation du départ et scellement STEB'
                  : 'Protocole de déblocage instantané Stripe Escrow'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* 3-Step Visual Progress Bar */}
        <div className="px-6 pt-4 pb-2 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-3 gap-2">
            {[
              { num: 1, title: 'Remise en main', subtitle: 'Inspection colis' },
              { num: 2, title: 'Validation PIN', subtitle: 'Code 4 chiffres' },
              { num: 3, title: 'Virement Stripe', subtitle: 'Paiement libéré' },
            ].map((s) => {
              const active = currentStep === s.num;
              const completed = currentStep > s.num;
              return (
                <div
                  key={s.num}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl transition-all ${
                    completed
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30'
                      : active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-slate-600'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                      completed
                        ? 'bg-emerald-500 text-white'
                        : active
                        ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                    }`}
                  >
                    {completed ? <Check size={12} strokeWidth={3} /> : s.num}
                  </span>
                  <div className="min-w-0 hidden sm:block">
                    <p className="text-[11px] font-bold leading-tight truncate">{s.title}</p>
                    <p className="text-[9px] opacity-75 truncate">{s.subtitle}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 text-center space-y-5 overflow-y-auto">
          {!isSuccess ? (
            <>
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-3 py-1 rounded-full border border-blue-200 dark:border-blue-800">
                  <PackageCheck size={13} />
                  <span>
                    {isPickupStep
                      ? 'Validation physique de prise en charge'
                      : 'Validation physique de livraison'}
                  </span>
                </span>
                <h4 className="text-xl font-black text-slate-900 dark:text-white mt-2">
                  Code PIN de confirmation
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto leading-relaxed">
                  {isPickupStep
                    ? `Saisissez le code PIN de prise en charge communiqué lors de l'inspection pour la mission vers `
                    : `Le destinataire à `}
                  <strong>{destinationLabel}</strong>
                  {isPickupStep
                    ? '.'
                    : ` vous communique son code secret après inspection du colis ou des achats.`}
                </p>
              </div>

              {/* Explanatory security callout */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5 text-left">
                <ShieldCheck size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                  {isPickupStep ? (
                    <>
                      La validation du code PIN confirme la prise en charge du colis et sécurise le séquestre de{' '}
                      <strong>{totalPayout} €</strong> pendant le trajet.
                    </>
                  ) : (
                    <>
                      La validation du code PIN à 4 chiffres déclenche le virement automatique de{' '}
                      <strong>+{totalPayout} €</strong> vers votre compte bancaire.
                    </>
                  )}
                </p>
              </div>

              {/* Mandatory STEB Seal / Integrity Confirmation Checkbox */}
              <label
                className={`p-3.5 rounded-2xl border-2 flex items-start gap-3 text-left cursor-pointer transition-colors ${
                  sealConfirmed
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-800 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                <input
                  type="checkbox"
                  checked={sealConfirmed}
                  disabled={isVerifying || isLocked}
                  onChange={(e) => {
                    setSealConfirmed(e.target.checked);
                    if (e.target.checked && error.includes('STEB')) {
                      setError('');
                    }
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                />
                <div className="text-xs leading-snug space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">
                      {isPickupStep
                        ? 'Inspection et scellé STEB vérifiés'
                        : 'Intégrité du colis et scellé STEB vérifiés'}
                    </span>
                    {sealNumberLabel && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-mono">
                        <Lock size={10} />
                        {sealNumberLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isPickupStep
                      ? 'Je confirme avoir contrôlé le contenu et apposé le scellé anti-effraction avant remise.'
                      : 'Je confirme que le scellé STEB est intact et que le contenu correspond à la commande.'}
                  </p>
                </div>
              </label>

              {isLocked ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3.5 text-left text-xs text-red-900 dark:text-red-200"
                >
                  <Lock size={16} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Saisie PIN verrouillée (5/5 tentatives échouées)</p>
                    <p className="text-[11px]">
                      {error || 'Par sécurité, la validation par code PIN est bloquée. Utilisez le scan QR code ou contactez le support.'}
                    </p>
                  </div>
                </div>
              ) : error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 text-left text-xs text-red-800 dark:text-red-200"
                >
                  <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <span>{error}</span>
                    {failedAttempts > 0 && (
                      <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                        Tentatives restantes : {remainingAttempts} / {MAX_PIN_ATTEMPTS}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}

              {/* 4 Digit Boxes */}
              <div className="flex justify-center gap-3">
                {pin.map((digit, idx) => (
                  <div
                    key={idx}
                    className={`w-14 h-16 rounded-2xl border-2 flex items-center justify-center text-3xl font-black transition-all ${
                      digit 
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-300 shadow-xs scale-105' 
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-300'
                    }`}
                  >
                    {digit ? <span className="w-3 h-3 rounded-full bg-blue-600 dark:bg-blue-300" /> : ''}
                  </div>
                ))}
              </div>

              {/* Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={isVerifying || isLocked}
                    onClick={() => handleDigitPress(digit)}
                    className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-blue-50 active:text-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 font-bold text-lg transition-all active:scale-95"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Réinitialiser le code PIN"
                  disabled={isVerifying || isLocked}
                  className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-slate-300 font-semibold text-xs flex items-center justify-center transition-all active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDigitPress('0')}
                  disabled={isVerifying || isLocked}
                  className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 font-bold text-lg transition-all active:scale-95"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Effacer le dernier chiffre"
                  disabled={isVerifying || isLocked}
                  className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-slate-300 font-bold text-sm transition-all active:scale-95"
                >
                  DEL
                </button>
              </div>
            </>
          ) : (
            /* Celebration & Payout State */
            <div className="py-4 space-y-5 animate-in zoom-in-95 duration-300">
              <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-lg ring-8 ring-emerald-50">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div>
                <h4 className="text-2xl font-black text-slate-900 dark:text-white">
                  {isPickupStep
                    ? 'Prise en Charge Validée !'
                    : 'Livraison Validée avec Succès !'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isPickupStep
                    ? 'Le colis est désormais en acheminement sous séquestre Stripe Connect.'
                    : 'Le code PIN a été vérifié par le protocole Stripe Connect Escrow.'}
                </p>
              </div>

              {/* Stripe Payout Notification Card */}
              <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-xl text-left border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                      {isPickupStep
                        ? 'Séquestre Sécurisé en Transit'
                        : 'Virement Instantané Réussi'}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-blue-400 tracking-wider">STRIPE CONNECT</span>
                </div>

                <div className="pt-1">
                  <p className="text-3xl font-black text-white">
                    {isPickupStep ? `${totalPayout} €` : `+${totalPayout} €`}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isPickupStep
                      ? `Fonds bloqués jusqu'à la livraison : ${subjectLabel}`
                      : `Rémunération pour la mission : ${subjectLabel}`}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-blue-400" />
                    <span>
                      {isPickupStep
                        ? 'Libération à la saisie du PIN destinataire'
                        : 'Compte bancaire IBAN (••• 4291)'}
                    </span>
                  </div>
                  <span className="text-emerald-400 font-bold">
                    {isPickupStep ? 'Sécurisé' : 'Crédité'}
                  </span>
                </div>
              </div>

              {/* 4-Criteria Verified Rating (Dossier Client) */}
              <div className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 text-left space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Évaluation certifiée (4 critères)
                  </span>
                  <span className="text-[11px] font-bold text-[#059669] tabular-nums">
                    {(
                      Object.values(criteriaRatings).reduce((a, b) => a + b, 0) / 4
                    ).toFixed(1)}{' '}
                    / 5
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { id: 'reactivite', label: 'Réactivité' },
                    { id: 'ponctualite', label: 'Ponctualité' },
                    { id: 'echange', label: 'Échange clair' },
                    { id: 'integrite', label: 'Marchandise intacte' },
                  ].map((crit) => (
                    <div
                      key={crit.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700"
                    >
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {crit.label}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const filled = (criteriaRatings[crit.id] ?? 5) >= star;
                          return (
                            <button
                              key={star}
                              type="button"
                              onClick={() =>
                                setCriteriaRatings((prev) => ({ ...prev, [crit.id]: star }))
                              }
                              aria-label={`${crit.label} ${star} sur 5`}
                              className="w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Star
                                size={14}
                                className={
                                  filled
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-300 dark:text-slate-600'
                                }
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={() => onSuccessFinished ? onSuccessFinished(payoutNumber) : onClose()}
                className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Valider l&apos;évaluation et terminer</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

