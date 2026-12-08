import type { PurchaseRequest, Trip } from "../data/marketplace";
import type { ConversationData } from "../components/marketplace/Conversation";
import type {
  ActivePlatform,
  KycDocument,
  KycDocumentStatus,
  KycDocumentType,
  User,
  UserProfileSelection,
  UserRole,
} from "../types/auth";

export interface RemoteState {
  trips: Trip[];
  requests: PurchaseRequest[];
  conversations: ConversationData[];
  updatedAt: number;
}

export interface BackendConfigStatus {
  googleOAuth: boolean;
  email: boolean;
  sms: boolean;
  stripe: boolean;
}

export interface BackendUser extends Omit<User, "kycStatus"> {
  kycStatus: "verified" | "pending" | "unverified" | "rejected";
  isAdmin?: boolean;
  googleSub?: string | null;
  updatedAt?: string;
}

export interface RegisterPayload {
  username: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  city: string;
  phone: string;
  email: string;
  password: string;
  role: UserRole;
  roles?: User["roles"];
  profileSelection?: UserProfileSelection;
  activePlatform?: ActivePlatform;
}

export interface UpdateProfilePayload {
  name?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  city?: string;
  country?: string;
  homeAirport?: string;
  bio?: string;
  iban?: string;
  activePlatform?: ActivePlatform;
  profileSelection?: UserProfileSelection;
  avatar?: string;
  role?: UserRole;
  roles?: User["roles"];
}

export interface BackendKycSubmission {
  id: string;
  docType: KycDocumentType;
  title: string;
  fileName: string;
  mimeType?: string;
  status: KycDocumentStatus;
  reviewerNote?: string;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface AdminPendingKycItem {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userCity: string;
  userKycStatus: string;
  docType: KycDocumentType;
  title: string;
  fileName: string;
  mimeType: string;
  fileData: string;
  status: KycDocumentStatus;
  submittedAt: string;
}

export interface AdminOverviewResponse {
  counts: {
    users: number;
    sessions: number;
    kycSubmissions: number;
    trips: number;
    requests: number;
    conversations: number;
    lockerReservations: number;
    notifications: number;
  };
  pendingKycCount?: number;
  pendingKyc: AdminPendingKycItem[];
  users: BackendUser[];
  trips: Trip[];
  requests: PurchaseRequest[];
  conversations: ConversationData[];
  configStatus?: BackendConfigStatus;
}

export interface BackendNotification {
  id: string;
  category: string;
  title: string;
  body: string;
  targetHash: string;
  read: boolean;
  createdAt: string;
}

export class BackendApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code = "api_error",
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "BackendApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

const AUTH_TOKEN_KEY = "bv_auth_token";

let backendChecked = false;
let backendAvailable = false;

export function getApiBaseUrl(): string {
  return API_BASE;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      sessionStorage.getItem(AUTH_TOKEN_KEY) ||
      localStorage.getItem(AUTH_TOKEN_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null, remember = true): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    if (!token) return;
    if (remember) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(AUTH_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage unavailability in restricted contexts
  }
}

export function normalizeBackendUser(
  raw: BackendUser,
  existingDocs?: KycDocument[],
): User & { isAdmin?: boolean } {
  const normalizedKycStatus: User["kycStatus"] =
    raw.kycStatus === "verified"
      ? "verified"
      : raw.kycStatus === "pending"
        ? "pending"
        : "unverified";

  return {
    id: raw.id,
    name: raw.name || raw.email,
    email: raw.email,
    username: raw.username || undefined,
    firstName: raw.firstName || undefined,
    lastName: raw.lastName || undefined,
    city: raw.city || "",
    country: raw.country || "",
    avatar: raw.avatar || "",
    role: (raw.role as UserRole) || "voyageur",
    roles: raw.roles,
    activePlatform: raw.activePlatform || "voyageur",
    profileSelection: raw.profileSelection || "both",
    kycStatus: normalizedKycStatus,
    kycDocuments: existingDocs ?? raw.kycDocuments ?? [],
    phone: raw.phone || "",
    phoneVerified: Boolean(raw.phoneVerified),
    emailVerified: Boolean(raw.emailVerified),
    homeAirport: raw.homeAirport || "",
    iban: raw.iban || "",
    bio: raw.bio || "",
    trustScore: typeof raw.trustScore === "number" ? raw.trustScore : 50,
    rating: typeof raw.rating === "number" ? raw.rating : 0,
    reviewsCount: typeof raw.reviewsCount === "number" ? raw.reviewsCount : 0,
    proVerified: Boolean(raw.proVerified),
    stripeBalance: typeof raw.stripeBalance === "number" ? raw.stripeBalance : 0,
    pendingEscrow: typeof raw.pendingEscrow === "number" ? raw.pendingEscrow : 0,
    completedDeliveries:
      typeof raw.completedDeliveries === "number" ? raw.completedDeliveries : 0,
    activeTripsCount:
      typeof raw.activeTripsCount === "number" ? raw.activeTripsCount : 0,
    googleId: raw.googleSub || raw.googleId || undefined,
    createdAt: raw.createdAt,
    isAdmin: Boolean(raw.isAdmin),
  };
}

export function mapBackendKycDocuments(
  submissions: BackendKycSubmission[],
): KycDocument[] {
  const seenTypes = new Set<KycDocumentType>();
  const docs: KycDocument[] = [];
  for (const sub of submissions) {
    if (!sub?.docType || seenTypes.has(sub.docType)) continue;
    seenTypes.add(sub.docType);
    docs.push({
      id: sub.id,
      type: sub.docType,
      title: sub.title || sub.docType,
      fileName: sub.fileName || undefined,
      uploadedAt: sub.submittedAt ? sub.submittedAt.slice(0, 10) : undefined,
      status: sub.status,
      rejectionReason: sub.reviewerNote || undefined,
    });
  }
  return docs;
}

const DEFAULT_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Session expirée ou authentification requise.",
  admin_required: "Privilèges administrateur ou clé d'accès requis.",
  invalid_credentials: "Adresse e-mail ou mot de passe incorrect.",
  email_already_exists: "Un compte existe déjà avec cette adresse e-mail.",
  username_already_exists: "Ce nom d'utilisateur est déjà utilisé.",
  weak_password: "Le mot de passe doit contenir au moins 8 caractères.",
  invalid_email: "Adresse e-mail invalide.",
  invalid_phone: "Numéro de téléphone invalide.",
  code_not_found: "Aucun code actif trouvé. Demandez un nouveau code.",
  code_expired: "Ce code a expiré. Demandez un nouveau code.",
  too_many_attempts: "Trop de tentatives. Demandez un nouveau code.",
  invalid_code: "Code de vérification incorrect.",
  invalid_pin: "Code PIN incorrect.",
  pin_locked: "Trop de tentatives erronées. Nouvel essai possible dans quelques minutes.",
  missing_file_data: "Le fichier justificatif est manquant.",
  file_too_large: "Le document ne doit pas dépasser 3 Mo.",
};

async function apiRequest<T>(
  path: string,
  init: RequestInit & { adminKey?: string; skipAuth?: boolean } = {},
): Promise<T> {
  const { adminKey, skipAuth, headers: customHeaders, ...rest } = init;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(customHeaders as Record<string, string> | undefined),
  };

  if (rest.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (!skipAuth) {
    const token = getAuthToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  }

  if (adminKey && adminKey.trim()) {
    headers["X-Admin-Key"] = adminKey.trim();
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(path), { ...rest, headers });
  } catch (err) {
    throw new BackendApiError(
      err instanceof Error
        ? `Serveur API inaccessible (${err.message}).`
        : "Serveur API inaccessible.",
      0,
      "network_error",
    );
  }

  const contentType = res.headers.get("content-type") || "";
  let parsed: Record<string, unknown> | null = null;
  if (contentType.includes("application/json")) {
    try {
      parsed = (await res.json()) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const code =
      typeof parsed?.error === "string" ? parsed.error : `http_${res.status}`;
    const rawMessage =
      typeof parsed?.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : DEFAULT_ERROR_MESSAGES[code] ||
          `Erreur serveur (${res.status}${code ? ` · ${code}` : ""}).`;
    throw new BackendApiError(rawMessage, res.status, code, parsed ?? undefined);
  }

  if (parsed === null) {
    throw new BackendApiError(
      "Réponse inattendue du serveur (JSON attendu).",
      res.status,
      "invalid_response",
    );
  }

  return parsed as T;
}

/**
 * Probes /api/health once per session. Returns true only when a live
 * BagVoyage JSON API is reachable (never throws or pollutes console).
 */
export async function checkBackendAvailable(force = false): Promise<boolean> {
  if (backendChecked && !force) return backendAvailable;
  backendChecked = true;
  if (typeof window === "undefined" || typeof fetch === "undefined") {
    return false;
  }
  // Avoid firing a noisy 404 probe against static hosts (Vite preview / Vercel without VITE_API_URL)
  if (
    !API_BASE &&
    window.location.port !== "8080"
  ) {
    backendAvailable = false;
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
      backendAvailable = false;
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

export async function getBackendConfigStatus(): Promise<BackendConfigStatus | null> {
  const ok = await checkBackendAvailable();
  if (!ok) return null;
  try {
    return await apiRequest<BackendConfigStatus>("/api/config/status", {
      method: "GET",
      skipAuth: true,
    });
  } catch {
    return null;
  }
}

export async function apiRegister(
  payload: RegisterPayload,
): Promise<{ user: BackendUser; token: string }> {
  return apiRequest<{ user: BackendUser; token: string }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function apiLogin(
  email: string,
  password: string,
): Promise<{ user: BackendUser; token: string }> {
  return apiRequest<{ user: BackendUser; token: string }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    skipAuth: true,
  });
}

export async function apiLogout(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function apiGetMe(): Promise<{ user: BackendUser }> {
  return apiRequest<{ user: BackendUser }>("/api/auth/me", {
    method: "GET",
  });
}

export async function apiUpdateMe(
  partial: UpdateProfilePayload,
): Promise<{ user: BackendUser }> {
  return apiRequest<{ user: BackendUser }>("/api/auth/me", {
    method: "PATCH",
    body: JSON.stringify(partial),
  });
}

export async function apiGoogleLogin(
  credential: string,
  options?: { role?: UserRole; profileSelection?: UserProfileSelection },
): Promise<{ user: BackendUser; token: string }> {
  return apiRequest<{ user: BackendUser; token: string }>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential, ...options }),
    skipAuth: true,
  });
}

export async function apiSendEmailCode(payload?: {
  email?: string;
  purpose?: "verify_email";
}): Promise<{
  ok: boolean;
  sent?: boolean;
  expiresIn?: number;
  expiresInSeconds: number;
}> {
  const res = await apiRequest<{
    ok: boolean;
    sent?: boolean;
    expiresIn?: number;
    expiresInSeconds?: number;
  }>("/api/auth/send-email-code", {
    method: "POST",
    body: JSON.stringify(payload || {}),
  });
  return {
    ...res,
    expiresInSeconds: res.expiresInSeconds ?? res.expiresIn ?? 600,
  };
}

export async function apiVerifyEmailCode(payload: {
  email?: string;
  code: string;
}): Promise<{
  ok: boolean;
  emailVerified: boolean;
  user: BackendUser | null;
}> {
  return apiRequest<{
    ok: boolean;
    emailVerified: boolean;
    user: BackendUser | null;
  }>("/api/auth/verify-email-code", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiSendSmsCode(payload?: { phone?: string }): Promise<{
  ok: boolean;
  sent?: boolean;
  expiresIn?: number;
  expiresInSeconds: number;
}> {
  const res = await apiRequest<{
    ok: boolean;
    sent?: boolean;
    expiresIn?: number;
    expiresInSeconds?: number;
  }>("/api/auth/send-sms-code", {
    method: "POST",
    body: JSON.stringify(payload || {}),
  });
  return {
    ...res,
    expiresInSeconds: res.expiresInSeconds ?? res.expiresIn ?? 600,
  };
}

export async function apiVerifySmsCode(payload: {
  phone?: string;
  code: string;
}): Promise<{
  ok: boolean;
  phoneVerified: boolean;
  user: BackendUser | null;
}> {
  return apiRequest<{
    ok: boolean;
    phoneVerified: boolean;
    user: BackendUser | null;
  }>("/api/auth/verify-sms-code", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiForgotPassword(email: string): Promise<{
  ok: boolean;
  sent?: boolean;
  expiresInSeconds: number;
}> {
  const res = await apiRequest<{
    ok: boolean;
    sent?: boolean;
    expiresIn?: number;
    expiresInSeconds?: number;
  }>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
  return {
    ...res,
    expiresInSeconds: res.expiresInSeconds ?? res.expiresIn ?? 600,
  };
}

export async function apiResetPassword(payload: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function apiSubmitKyc(payload: {
  docType: KycDocumentType;
  title: string;
  fileName: string;
  mimeType?: string;
  fileData: string;
}): Promise<{
  ok?: boolean;
  submission: BackendKycSubmission;
  kycStatus: "pending";
  documents?: BackendKycSubmission[];
}> {
  return apiRequest<{
    ok?: boolean;
    submission: BackendKycSubmission;
    kycStatus: "pending";
    documents?: BackendKycSubmission[];
  }>("/api/kyc/submit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiGetKycStatus(): Promise<{
  kycStatus: BackendUser["kycStatus"];
  documents: BackendKycSubmission[];
}> {
  return apiRequest<{
    kycStatus: BackendUser["kycStatus"];
    documents: BackendKycSubmission[];
  }>("/api/kyc/status", {
    method: "GET",
  });
}

export async function apiGetAdminOverview(
  adminKey?: string,
): Promise<AdminOverviewResponse> {
  return apiRequest<AdminOverviewResponse>("/api/admin/overview", {
    method: "GET",
    adminKey,
  });
}

export async function apiReviewKyc(
  payload: {
    userId?: string;
    submissionId?: string;
    decision: "verified" | "rejected";
    reason?: string;
  },
  adminKey?: string,
): Promise<{
  ok: boolean;
  userId: string;
  submissionId?: string | null;
  decision: "verified" | "rejected";
  kycStatus: string;
  emailNotified?: boolean;
}> {
  return apiRequest<{
    ok: boolean;
    userId: string;
    submissionId?: string | null;
    decision: "verified" | "rejected";
    kycStatus: string;
    emailNotified?: boolean;
  }>("/api/admin/kyc/review", {
    method: "POST",
    body: JSON.stringify(payload),
    adminKey,
  });
}

export async function apiFetchNotifications(): Promise<{
  notifications: BackendNotification[];
  unreadCount: number;
}> {
  return apiRequest<{
    notifications: BackendNotification[];
    unreadCount: number;
  }>("/api/notifications", {
    method: "GET",
  });
}

export async function apiMarkNotificationsRead(payload: {
  ids?: string[];
  all?: boolean;
}): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>("/api/notifications/read", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiSendChatMessage(
  convId: string,
  message: unknown,
): Promise<{ ok: boolean; message: unknown; conversation: ConversationData }> {
  return apiRequest<{
    ok: boolean;
    message: unknown;
    conversation: ConversationData;
  }>(`/api/conversations/${encodeURIComponent(convId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export interface VerifyConversationPinPayload {
  pin?: string;
  code?: string;
  type?: "pickup" | "delivery";
  method?: "camera" | "pin" | "import" | "simulation";
  sealNumber?: string;
  place?: string;
  location?: { latitude: number; longitude: number; accuracy: number };
  photoSha256?: string;
  checklist?: {
    idChecked: boolean;
    contentChecked: boolean;
    sealIntact: boolean;
  };
}

export async function apiVerifyConversationPin(
  convId: string,
  payload: VerifyConversationPinPayload,
): Promise<{
  ok: boolean;
  stage: string;
  pinType: string;
  conversation: ConversationData;
}> {
  return apiRequest<{
    ok: boolean;
    stage: string;
    pinType: string;
    conversation: ConversationData;
  }>(`/api/conversations/${encodeURIComponent(convId)}/verify-pin`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchRemoteState(): Promise<RemoteState | null> {
  const ok = await checkBackendAvailable();
  if (!ok) return null;
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(apiUrl("/api/state"), { headers });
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
  const ok = await checkBackendAvailable();
  if (!ok) return;
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    await fetch(apiUrl(`/api/${collection}`), {
      method: "POST",
      headers,
      body: JSON.stringify(items),
    });
  } catch {
    // Offline fallback stays in IndexedDB / localStorage
  }
}

export function mergeById<T extends { id: string }>(
  primary: T[],
  fallback: T[],
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of [...primary, ...fallback]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}
