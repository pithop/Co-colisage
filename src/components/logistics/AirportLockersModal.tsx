import { useCallback, useEffect, useState } from "react";
import {
  Clock3,
  KeyRound,
  LockKeyhole,
  MapPin,
  PackageCheck,
  Plane,
  Ship,
} from "lucide-react";
import { Dialog } from "../marketplace/Dialog";
import type { TransportContext } from "../../services/transportDocuments";
import { airportLockers } from "../../data/logisticsPolicies";
import { logisticsNumber } from "../../services/logisticsTools";

const STORAGE_KEY = "bv_locker_reservations_v1";

interface LockerReservation {
  id: string;
  code: string;
  airportCode: string;
  terminalId: string;
  contextId: string;
  expiresAt: number;
  used: boolean;
  attempts: number;
  syncedRemote: boolean;
  verifiedAt?: string;
}

function getApiBase(): string {
  const raw = (import.meta.env.VITE_API_URL as string | undefined) || "";
  return raw.replace(/\/$/, "");
}

function reservationKey(
  contextId: string,
  airportCode: string,
  terminalId: string,
): string {
  return `${contextId}::${airportCode}::${terminalId}`;
}

function readStoredReservations(): Record<string, LockerReservation> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, LockerReservation>;
  } catch {
    return {};
  }
}

function writeStoredReservation(
  key: string,
  reservation: LockerReservation,
): void {
  try {
    const map = readStoredReservations();
    map[key] = reservation;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function temporaryCode(): string {
  // Rejection sampling avoids modulo bias for the six-digit withdrawal code.
  const bytes = new Uint32Array(1);
  do {
    crypto.getRandomValues(bytes);
  } while (bytes[0] >= 4294000000);
  return String(bytes[0] % 1000000).padStart(6, "0");
}

export function AirportLockersModal({
  context,
  onClose,
}: {
  context: TransportContext;
  onClose: () => void;
}) {
  const initial =
    airportLockers.find((airport) =>
      (context.destination ?? "").toUpperCase().includes(airport.code),
    ) ?? airportLockers[0];

  const [airportCode, setAirportCode] = useState(initial.code);
  const [terminalId, setTerminalId] = useState(initial.terminals[0].id);

  const airport =
    airportLockers.find((item) => item.code === airportCode) ??
    airportLockers[0];
  const terminal =
    airport.terminals.find((item) => item.id === terminalId) ??
    airport.terminals[0];

  const activeKey = reservationKey(context.id, airport.code, terminal.id);

  const [reservation, setReservation] = useState<LockerReservation | undefined>(
    () => readStoredReservations()[activeKey],
  );
  const [enteredCode, setEnteredCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const stored = readStoredReservations()[activeKey];
    setReservation(stored);
    setEnteredCode("");
    setError("");
    setNow(Date.now());
  }, [activeKey]);

  const attempts = reservation?.attempts ?? 0;
  const remaining = reservation
    ? Math.max(0, Math.ceil((reservation.expiresAt - now) / 1000))
    : 0;
  const expired = Boolean(reservation && remaining === 0);
  const locked = attempts >= 5;

  useEffect(() => {
    if (!reservation || reservation.used) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [reservation]);

  const persistReservation = useCallback(
    (next: LockerReservation) => {
      setReservation(next);
      writeStoredReservation(activeKey, next);
    },
    [activeKey],
  );

  const reserveLocker = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError("");
    setEnteredCode("");

    const issuedAt = Date.now();
    const apiBase = getApiBase();
    let created: LockerReservation | null = null;

    if (apiBase) {
      try {
        const response = await fetch(`${apiBase}/api/lockers/reserve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contextId: context.id,
            subject: context.subject,
            airportCode: airport.code,
            terminalId: terminal.id,
          }),
        });
        if (response.ok) {
          const data = (await response.json()) as {
            id?: string;
            reservationId?: string;
            code?: string;
            expiresAt?: number;
            used?: boolean;
          };
          if (data.code && /^\d{6}$/.test(data.code)) {
            const rawExpires = typeof data.expiresAt === "number" ? data.expiresAt : issuedAt + 10 * 60 * 1000;
            const expiresAtMs = rawExpires < 1e12 ? rawExpires * 1000 : rawExpires;
            created = {
              id: data.reservationId || data.id || crypto.randomUUID(),
              code: data.code,
              airportCode: airport.code,
              terminalId: terminal.id,
              contextId: context.id,
              expiresAt: expiresAtMs,
              used: Boolean(data.used),
              attempts: 0,
              syncedRemote: true,
            };
          }
        }
      } catch {
        // Network unavailable; fall back cleanly to local persisted booking.
      }
    }

    if (!created) {
      created = {
        id: crypto.randomUUID(),
        code: temporaryCode(),
        airportCode: airport.code,
        terminalId: terminal.id,
        contextId: context.id,
        expiresAt: issuedAt + 10 * 60 * 1000,
        used: false,
        attempts: 0,
        syncedRemote: false,
      };
    }

    setNow(issuedAt);
    persistReservation(created);
    setSubmitting(false);
  };

  const verifyWithdrawal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reservation || submitting) return;

    const checkNow = Date.now();
    if (checkNow >= reservation.expiresAt) {
      setNow(checkNow);
      setError("Ce code a expiré.");
      return;
    }

    setSubmitting(true);
    setError("");

    const apiBase = getApiBase();
    let remoteHandled = false;
    let remoteVerified = false;
    let remoteMessage = "";

    if (apiBase && reservation.syncedRemote) {
      try {
        const response = await fetch(`${apiBase}/api/lockers/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reservationId: reservation.id,
            contextId: context.id,
            airportCode: airport.code,
            terminalId: terminal.id,
            code: enteredCode,
          }),
        });
        remoteHandled = true;
        if (response.ok) {
          const data = (await response.json()) as {
            verified?: boolean;
            valid?: boolean;
            message?: string;
          };
          remoteVerified = data.verified !== false && data.valid !== false;
          remoteMessage = data.message || "";
        } else {
          remoteVerified = false;
          try {
            const errData = (await response.json()) as {
              error?: string;
              message?: string;
            };
            remoteMessage = errData.error || errData.message || "";
          } catch {
            remoteMessage = "";
          }
        }
      } catch {
        remoteHandled = false;
      }
    }

    const isValidLocally =
      reservation.terminalId === terminal.id &&
      enteredCode === reservation.code;

    const verified = remoteHandled ? remoteVerified : isValidLocally;

    if (!verified) {
      const nextReservation: LockerReservation = {
        ...reservation,
        attempts: reservation.attempts + 1,
      };
      persistReservation(nextReservation);
      setError(
        remoteMessage || "Code incorrect. Vérifiez les 6 chiffres saisis.",
      );
      setSubmitting(false);
      return;
    }

    const completed: LockerReservation = {
      ...reservation,
      used: true,
      verifiedAt: new Date().toISOString(),
    };
    persistReservation(completed);
    setEnteredCode("");
    setError("");
    setSubmitting(false);
  };

  return (
    <Dialog title="Consignes aéroport" onClose={onClose} wide>
      <div className="bv-logistics-tool">
        <div className="bv-tool-intro">
          <span className="bv-tool-badge">
            <MapPin size={15} /> REMISE ASYNCHRONE
          </span>
          <p>Un point de rendez-vous, même à des heures différentes.</p>
          <small>{context.subject}</small>
        </div>
        <p className="bv-tool-notice">
          <LockKeyhole size={18} />
          <span>
            Consignes sécurisées 24/7 en aéroports partenaires (Paris CDG, Orly,
            Lyon, Marseille, Alger Houari Boumédiène, Oran Ahmed Ben Bella).
          </span>
        </p>
        <div className="space-y-4 my-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Aéroport ou port partenaire
            </label>
            <div className="flex flex-wrap gap-2">
              {airportLockers.map((item) => {
                const isSelected = item.code === airportCode;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setAirportCode(item.code);
                      setTerminalId(item.terminals[0].id);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <span>{item.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {item.code}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Terminal ou point relais
            </label>
            <div className="flex flex-wrap gap-2">
              {airport.terminals.map((item) => {
                const isSelected = item.id === terminal.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTerminalId(item.id);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <section className="bv-locker-card">
          <div className="bv-locker-location">
            <span className="bv-locker-icon">
              {terminal.kind === "port" ? (
                <Ship size={28} />
              ) : (
                <Plane size={28} />
              )}
            </span>
            <div>
              <small>
                {airport.name} · {airport.code}
              </small>
              <h3>{terminal.name}</h3>
              <p>Accès public à confirmer avant le déplacement</p>
            </div>
          </div>
          <dl className="bv-tool-facts">
            <div>
              <dt>
                <Clock3 size={16} /> Horaires d’accès
              </dt>
              <dd>24/7</dd>
            </div>
            <div>
              <dt>Casiers disponibles</dt>
              <dd>
                {terminal.available} <small>casiers</small>
              </dd>
            </div>
            <div>
              <dt>Tarif négocié · indicatif</dt>
              <dd>
                {logisticsNumber(terminal.dailyRate)} {terminal.currency}
                <small> / 24 h</small>
              </dd>
            </div>
          </dl>
          <div className="bv-locker-steps">
            <span>
              <PackageCheck size={18} /> Dépôt du colis scellé
            </span>
            <span>
              <KeyRound size={18} /> Code temporaire
            </span>
            <span>
              <LockKeyhole size={18} /> Retrait unique
            </span>
          </div>
        </section>
        <section className="bv-locker-access">
          <h3>
            <KeyRound size={20} /> Consignation par OTP
          </h3>
          <p>
            Réservez un casier et obtenez un code à 6 chiffres valable 10
            minutes, utilisable une seule fois pour sécuriser votre retrait.
          </p>
          {!reservation ? (
            <button
              type="button"
              className="primary-button"
              disabled={submitting}
              onClick={() => void reserveLocker()}
            >
              {submitting
                ? "Réservation en cours..."
                : "Réserver un casier sécurisé"}
            </button>
          ) : (
            <>
              <div className="bv-otp-card">
                <small>CODE DE RETRAIT SÉCURISÉ (OTP)</small>
                <output
                  aria-label="Code OTP temporaire"
                  className="bv-otp-value"
                >
                  {reservation.used || expired || locked
                    ? "------"
                    : reservation.code}
                </output>
                <p role="status" aria-label="État du code de retrait">
                  {reservation.used
                    ? "Retrait confirmé. Ce code a été consommé."
                    : locked
                      ? "Code bloqué après 5 tentatives."
                      : expired
                        ? "Code expiré. Réservez un nouveau code."
                        : `Valable encore ${Math.floor(remaining / 60)} min ${String(remaining % 60).padStart(2, "0")} s · ${terminal.name}`}
                </p>
              </div>
              {!reservation.used && !expired && !locked && (
                <form
                  className="bv-tool-form"
                  onSubmit={(event) => void verifyWithdrawal(event)}
                >
                  <label>
                    Code de retrait à vérifier
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      autoComplete="one-time-code"
                      value={enteredCode}
                      onChange={(event) =>
                        setEnteredCode(
                          event.target.value.replace(/\D/g, "").slice(0, 6),
                        )
                      }
                    />
                  </label>
                  <button
                    type="submit"
                    className="primary-button"
                    aria-label="Vérifier le code et confirmer le retrait"
                    disabled={enteredCode.length !== 6 || submitting}
                  >
                    {submitting
                      ? "Vérification..."
                      : "Vérifier le code et confirmer le retrait"}
                  </button>
                </form>
              )}
              {(expired || locked || reservation.used) && (
                <button
                  type="button"
                  className="bv-tool-secondary"
                  disabled={submitting}
                  onClick={() => void reserveLocker()}
                >
                  Réserver un casier sécurisé
                </button>
              )}
            </>
          )}
          {error && (
            <p className="bv-tool-alert" role="alert">
              {error}
            </p>
          )}
          <p className="bv-tool-note">
            La réservation est enregistrée pour ce terminal jusqu’au retrait ou
            à l’expiration du code. Communiquez le code uniquement au
            destinataire autorisé.
          </p>
        </section>
      </div>
    </Dialog>
  );
}
