import { useState } from "react";
import {
  ArrowRight,
  Bell,
  CheckCheck,
  Clock3,
  MessageCircle,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { useModalFocus } from "../../hooks/useModalFocus";
import type { BackendNotification } from "../../utils/apiSync";

export type NotificationTarget =
  | "arbitrage"
  | "profile"
  | "messages"
  | "tracking"
  | "explore"
  | string;

export interface AppNotificationItem {
  id: string;
  category: string;
  title: string;
  detail: string;
  action: string;
  target: NotificationTarget;
  Icon: LucideIcon;
  time: string;
  tone: "profit" | "tracking" | "delay" | "identity";
  read?: boolean;
}

export const platformNotifications: AppNotificationItem[] = [];

function formatRelativeTime(iso?: string): string {
  if (!iso) return "À l’instant";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return "À l’instant";
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  return `Il y a ${diffD} j`;
}

export function mapBackendNotification(n: BackendNotification): AppNotificationItem {
  const cat = (n.category || "Activité").toLowerCase();
  const Icon =
    cat.includes("kyc") || cat.includes("sécurité") || cat.includes("identit")
      ? ShieldCheck
      : cat.includes("message")
        ? MessageCircle
        : cat.includes("retard")
          ? Clock3
          : cat.includes("arbitrage")
            ? Sparkles
            : PackageCheck;
  const tone: AppNotificationItem["tone"] =
    cat.includes("kyc") || cat.includes("identit")
      ? "identity"
      : cat.includes("retard")
        ? "delay"
        : cat.includes("arbitrage")
          ? "profit"
          : "tracking";
  const hash = (n.targetHash || "#explore").replace(/^#/, "");
  return {
    id: n.id,
    category: n.category || "Notification",
    title: n.title,
    detail: n.body || n.title,
    action: "Ouvrir",
    target: hash || "explore",
    Icon,
    time: formatRelativeTime(n.createdAt),
    tone,
    read: n.read,
  };
}

export function NotificationsDrawer({
  items = [],
  readIds,
  onRead,
  onReadAll,
  onNavigate,
  onClose,
}: {
  items?: AppNotificationItem[];
  readIds: string[];
  onRead: (id: string) => void;
  onReadAll: () => void;
  onNavigate: (target: NotificationTarget) => void;
  onClose: () => void;
}) {
  const ref = useModalFocus(true, onClose);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const isRead = (item: AppNotificationItem) =>
    Boolean(item.read) || readIds.includes(item.id);

  const unread = items.filter((item) => !isRead(item));
  const visible = onlyUnread
    ? items.filter((item) => !isRead(item) || item.id === expanded)
    : items;

  return (
    <div
      className="notifications-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="notifications-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
        ref={ref}
        id="notifications-drawer"
      >
        <header>
          <div>
            <span className="eyebrow">VOTRE CENTRE D’ACTIVITÉ</span>
            <h2 id="notifications-title">
              Notifications <span>{unread.length}</span>
            </h2>
          </div>
          <button
            className="icon-button"
            aria-label="Fermer les notifications"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </header>
        <div className="notifications-toolbar">
          <div role="group" aria-label="Filtrer les notifications">
            <button
              aria-pressed={!onlyUnread}
              onClick={() => {
                setOnlyUnread(false);
                setExpanded(null);
              }}
            >
              Toutes
            </button>
            <button
              aria-pressed={onlyUnread}
              onClick={() => {
                setOnlyUnread(true);
                setExpanded(null);
              }}
            >
              Non lues
            </button>
          </div>
          <button
            className="read-all"
            disabled={!unread.length}
            onClick={() => {
              onReadAll();
              setExpanded(null);
            }}
          >
            <CheckCheck size={16} /> Tout lire
          </button>
        </div>
        <div className="notifications-feed">
          {visible.map((item) => {
            const read = isRead(item);
            const open = expanded === item.id;
            return (
              <article
                className={`notification-item ${read ? "is-read" : "is-unread"}`}
                key={item.id}
              >
                <button
                  className="notification-summary"
                  aria-expanded={open}
                  aria-controls={`notification-${item.id}`}
                  onClick={() => {
                    setExpanded(open ? null : item.id);
                    onRead(item.id);
                  }}
                >
                  <span className={`finance-icon ${item.tone}`}>
                    <item.Icon size={18} />
                  </span>
                  <span className="notification-copy">
                    <span className="notification-meta">
                      <span>{item.category}</span>
                      <small>{item.time}</small>
                    </span>
                    <strong>{item.title}</strong>
                  </span>
                  {!read && (
                    <span
                      className="notification-dot"
                      aria-label="Non lue"
                    />
                  )}
                </button>
                <div
                  id={`notification-${item.id}`}
                  hidden={!open}
                  className="notification-detail"
                >
                  <p>{item.detail}</p>
                  <button
                    onClick={() => {
                      onRead(item.id);
                      onNavigate(item.target);
                    }}
                  >
                    {item.action}
                    <ArrowRight size={16} />
                  </button>
                </div>
              </article>
            );
          })}
          {!visible.length && (
            <div className="notifications-empty">
              <Bell size={32} />
              <h3>{items.length ? "Vous êtes à jour" : "Aucune notification"}</h3>
              <p>
                {items.length
                  ? "Toutes vos notifications ont été lues."
                  : "Vos alertes KYC, validations et messages apparaîtront ici en temps réel."}
              </p>
              {items.length ? (
                <button
                  className="outline-button"
                  onClick={() => {
                    setOnlyUnread(false);
                    setExpanded(null);
                  }}
                >
                  Voir toutes les notifications
                </button>
              ) : (
                <button
                  className="outline-button"
                  onClick={() => onNavigate("explore")}
                >
                  Explorer les annonces
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
