import type { PurchaseRequest, Trip } from "../data/marketplace";
import type { ConversationData } from "../components/marketplace/Conversation";

export interface RemoteState {
  trips: Trip[];
  requests: PurchaseRequest[];
  conversations: ConversationData[];
  updatedAt: number;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

let backendChecked = false;
let backendAvailable = false;

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/**
 * Probes /api/health once per session. Returns true only when a live
 * BagVoyage JSON API is reachable (never throws or pollutes console).
 */
export async function checkBackendAvailable(): Promise<boolean> {
  if (backendChecked) return backendAvailable;
  backendChecked = true;
  if (typeof window === "undefined" || typeof fetch === "undefined") {
    return false;
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const res = await fetch(apiUrl("/api/health"), {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    window.clearTimeout(timer);
    const ct = res.headers.get("content-type") || "";
    if (!res.ok || !ct.includes("application/json")) {
      return false;
    }
    const json = await res.json();
    backendAvailable = json?.status === "ok" && json?.service === "bagvoyage-api";
    return backendAvailable;
  } catch {
    backendAvailable = false;
    return false;
  }
}

export async function fetchRemoteState(): Promise<RemoteState | null> {
  const ok = await checkBackendAvailable();
  if (!ok) return null;
  try {
    const res = await fetch(apiUrl("/api/state"), {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      trips: Array.isArray(data?.trips) ? data.trips : [],
      requests: Array.isArray(data?.requests) ? data.requests : [],
      conversations: Array.isArray(data?.conversations) ? data.conversations : [],
      updatedAt: Number(data?.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

export async function pushCollectionItems<T extends { id: string }>(
  collection: "trips" | "requests" | "conversations",
  items: T | T[],
): Promise<void> {
  if (!backendAvailable) return;
  try {
    await fetch(apiUrl(`/api/${collection}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(items),
    });
  } catch {
    // Offline fallback stays in localStorage
  }
}

export function mergeById<T extends { id: string }>(primary: T[], fallback: T[]): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of [...primary, ...fallback]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}
