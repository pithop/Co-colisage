import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getRecord, saveProfile, saveRecord, subscribeToDatabase } from '../services/productionDb';
import {
  ActivePlatform,
  KycDocument,
  KycDocumentType,
  User,
  UserProfile,
  UserProfileSelection,
  UserRole,
} from '../types/auth';
import {
  authenticateLocalAccount,
  registerLocalAccount,
  Registration,
  updateLocalAccountUser,
} from '../lib/localAuth';
import {
  apiGetKycStatus,
  apiGetMe,
  apiGoogleLogin,
  apiLogin,
  apiLogout,
  apiRegister,
  apiSubmitKyc,
  apiUpdateMe,
  BackendApiError,
  BackendConfigStatus,
  checkBackendAvailable,
  getAuthToken,
  getBackendConfigStatus,
  mapBackendKycDocuments,
  normalizeBackendUser,
  setAuthToken,
  UpdateProfilePayload,
} from '../utils/apiSync';
import { GoogleSignInModal } from '../components/Auth/GoogleSignInModal';

export type AuthUser = User & { isAdmin?: boolean };

interface AuthContextType {
  user: AuthUser | null;
  authToken: string | null;
  isAuthenticated: boolean;
  configStatus: BackendConfigStatus | null;
  backendOnline: boolean;
  activePlatform: ActivePlatform;
  setActivePlatform: (platform: ActivePlatform) => void;
  profileSelection: UserProfileSelection;
  setProfileSelection: (selection: UserProfileSelection) => { success: boolean; requiresKyc?: boolean };
  isKycVerified: boolean;
  kycDocuments: KycDocument[];
  uploadKycDocument: (
    type: KycDocumentType,
    title: string,
    fileName: string,
    options?: { mimeType?: string; fileData?: string },
  ) => Promise<void>;
  isKycModalOpen: boolean;
  openKycModal: () => void;
  closeKycModal: () => void;
  login: (email: string, role?: UserRole, remember?: boolean) => void;
  signIn: (email: string, password: string, remember?: boolean) => Promise<void>;
  register: (input: Registration) => Promise<void>;
  signInWithGoogleCredential: (
    credential: string,
    options?: { role?: UserRole; profileSelection?: UserProfileSelection },
  ) => Promise<AuthUser>;
  loginWithGoogle: (customUser?: User) => void;
  updateProfileFields: (partial: UpdateProfilePayload) => Promise<AuthUser | null>;
  refreshSession: () => Promise<AuthUser | null>;
  isGoogleModalOpen: boolean;
  openGoogleModal: () => void;
  closeGoogleModal: () => void;
  logout: () => void;
  switchRole: (role: UserRole) => void;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  activeDashboard: 'none' | 'voyageur' | 'transporteur' | 'expediteur';
  setActiveDashboard: (dash: 'none' | 'voyageur' | 'transporteur' | 'expediteur') => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function syncUserToIndexedDb(u: AuthUser): Promise<void> {
  await saveRecord('users', u).catch(() => undefined);
  const existingProfile = await getRecord('profiles', u.id).catch(() => undefined);
  const nameParts = (u.name || '').trim().split(/\s+/);
  const profile: UserProfile = {
    id: u.id,
    userId: u.id,
    firstName: u.firstName || nameParts[0] || '',
    lastName: u.lastName || nameParts.slice(1).join(' ') || '',
    email: u.email,
    phone: u.phone || existingProfile?.phone || '',
    city: u.city || existingProfile?.city || '',
    country: u.country || existingProfile?.country || '',
    bio: u.bio ?? existingProfile?.bio ?? '',
    homeAirport: u.homeAirport || existingProfile?.homeAirport || '',
    preferredCorridors: existingProfile?.preferredCorridors,
    iban: u.iban ?? existingProfile?.iban ?? '',
    bic: u.bic ?? existingProfile?.bic,
    bankName: existingProfile?.bankName,
    phoneVerified: Boolean(u.phoneVerified),
    emailVerified: Boolean(u.emailVerified),
    trustScore: u.trustScore ?? existingProfile?.trustScore ?? 50,
    avatarUrl: u.avatar || existingProfile?.avatarUrl,
    googleSub: u.googleId || existingProfile?.googleSub,
    createdAt: u.createdAt || existingProfile?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await saveProfile(profile).catch(() => undefined);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved =
        sessionStorage.getItem('bagvoyage_session_user') ||
        localStorage.getItem('bagvoyage_user');
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed.name === 'string' && typeof parsed.email === 'string'
        ? parsed
        : null;
    } catch {
      return null;
    }
  });

  const [authToken, setAuthTokenState] = useState<string | null>(() => getAuthToken());
  const [configStatus, setConfigStatus] = useState<BackendConfigStatus | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);

  const [rememberSession, setRememberSession] = useState(() => {
    try {
      return !sessionStorage.getItem('bagvoyage_session_user');
    } catch {
      return true;
    }
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isGoogleModalOpen, setIsGoogleModalOpen] = useState(false);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const [activeDashboard, setActiveDashboard] = useState<
    'none' | 'voyageur' | 'transporteur' | 'expediteur'
  >('none');

  const [activePlatform, setActivePlatformState] = useState<ActivePlatform>(() => {
    try {
      const saved = localStorage.getItem('bagvoyage_platform');
      if (saved === 'voyageur' || saved === 'bagandgo' || saved === 'shopandgo') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return user?.activePlatform || 'voyageur';
  });

  const [profileSelection, setProfileSelectionState] = useState<UserProfileSelection>(() => {
    return user?.profileSelection || 'both';
  });

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    const isUp = await checkBackendAvailable();
    setBackendOnline(isUp);
    if (!isUp) {
      if (!user) return null;
      const localSaved = await getRecord('users', user.id).catch(() => undefined);
      if (localSaved) {
        setUser(localSaved);
        return localSaved;
      }
      return user;
    }

    const token = getAuthToken();
    setAuthTokenState(token);
    if (!token) return null;

    try {
      const [{ user: remoteUser }, kycRes] = await Promise.all([
        apiGetMe(),
        apiGetKycStatus().catch(() => null),
      ]);
      const docs = kycRes ? mapBackendKycDocuments(kycRes.documents || []) : undefined;
      const normalized = normalizeBackendUser(remoteUser, docs);
      if (kycRes?.kycStatus) {
        normalized.kycStatus =
          kycRes.kycStatus === 'verified'
            ? 'verified'
            : kycRes.kycStatus === 'pending'
              ? 'pending'
              : 'unverified';
      }
      setUser(normalized);
      if (normalized.activePlatform) setActivePlatformState(normalized.activePlatform);
      if (normalized.profileSelection) setProfileSelectionState(normalized.profileSelection);
      void syncUserToIndexedDb(normalized);
      return normalized;
    } catch (err) {
      if (err instanceof BackendApiError && err.status === 401) {
        setAuthToken(null);
        setAuthTokenState(null);
        setUser(null);
      }
      return null;
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const isUp = await checkBackendAvailable();
      if (!active) return;
      setBackendOnline(isUp);
      if (isUp) {
        const cfg = await getBackendConfigStatus();
        if (active) setConfigStatus(cfg);
        const token = getAuthToken();
        setAuthTokenState(token);
        if (token) {
          await refreshSession();
        }
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const id = user.id;
    const refreshFromIdb = async () => {
      const saved = await getRecord('users', id);
      if (active && saved) {
        setUser((current) =>
          current?.id === id && JSON.stringify(current) !== JSON.stringify(saved)
            ? { ...current, ...saved }
            : current,
        );
      }
    };
    void refreshFromIdb().catch(() => undefined);
    const unsubscribe = subscribeToDatabase((store) => {
      if (store === 'users') void refreshFromIdb().catch(() => undefined);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.id]);

  // Keep state synchronized with user record when switching users
  useEffect(() => {
    if (user?.profileSelection && user.profileSelection !== profileSelection) {
      setProfileSelectionState(user.profileSelection);
    }
    if (user?.activePlatform && user.activePlatform !== activePlatform) {
      setActivePlatformState(user.activePlatform);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.profileSelection, user?.activePlatform]);

  useEffect(() => {
    try {
      localStorage.removeItem('bagvoyage_user');
      sessionStorage.removeItem('bagvoyage_session_user');
      if (user) {
        if (rememberSession) {
          localStorage.setItem('bagvoyage_user', JSON.stringify(user));
        } else {
          sessionStorage.setItem('bagvoyage_session_user', JSON.stringify(user));
        }
      }
    } catch {
      // Keep the session usable if browser storage is unavailable.
    }
  }, [user, rememberSession]);

  const isKycVerified = Boolean(user && user.kycStatus === 'verified');
  const kycDocuments: KycDocument[] = user?.kycDocuments || [];

  const setActivePlatform = (platform: ActivePlatform) => {
    setActivePlatformState(platform);
    try {
      localStorage.setItem('bagvoyage_platform', platform);
    } catch {
      // ignore
    }
    if (user) {
      const updated: AuthUser = { ...user, activePlatform: platform };
      setUser(updated);
      void syncUserToIndexedDb(updated);
      if (getAuthToken()) {
        void apiUpdateMe({ activePlatform: platform }).catch(() => undefined);
      }
    }
  };

  const setProfileSelection = (selection: UserProfileSelection) => {
    // Switching to voyageur or both requires verified KYC
    if ((selection === 'voyageur' || selection === 'both') && !isKycVerified) {
      setIsKycModalOpen(true);
      return { success: false, requiresKyc: true };
    }

    setProfileSelectionState(selection);
    if (user) {
      const updated: AuthUser = { ...user, profileSelection: selection };
      setUser(updated);
      void syncUserToIndexedDb(updated);
      if (getAuthToken()) {
        void apiUpdateMe({ profileSelection: selection }).catch(() => undefined);
      }
    }
    return { success: true };
  };

  const uploadKycDocument = async (
    type: KycDocumentType,
    title: string,
    fileName: string,
    options?: { mimeType?: string; fileData?: string },
  ) => {
    if (!user) {
      throw new Error('Veuillez vous connecter avant de déposer un justificatif KYC.');
    }

    const isUp = await checkBackendAvailable();
    const token = getAuthToken();

    if (isUp && token) {
      if (!options?.fileData) {
        throw new Error('Sélectionnez ou capturez une image/PDF valide avant l’envoi.');
      }
      await apiSubmitKyc({
        docType: type,
        title,
        fileName,
        mimeType: options.mimeType,
        fileData: options.fileData,
      });

      const kycRes = await apiGetKycStatus().catch(() => null);
      const updatedDocs = kycRes
        ? mapBackendKycDocuments(kycRes.documents || [])
        : [
            ...(user.kycDocuments || []).filter((d) => d.type !== type),
            {
              id: `kyc-${Date.now()}`,
              type,
              title,
              fileName,
              uploadedAt: new Date().toISOString().split('T')[0],
              status: 'pending' as const,
            },
          ];

      const updatedUser: AuthUser = {
        ...user,
        kycStatus: 'pending',
        kycDocuments: updatedDocs,
      };
      setUser(updatedUser);
      void syncUserToIndexedDb(updatedUser);
      return;
    }

    // Offline / local IndexedDB mode — strictly sets status = 'pending', NEVER auto-verifies
    const newDoc: KycDocument = {
      id: `kyc-${Date.now()}`,
      type,
      title,
      fileName,
      uploadedAt: new Date().toISOString().split('T')[0],
      status: 'pending',
    };

    const currentDocs = user.kycDocuments || [];
    const updatedDocs = [...currentDocs.filter((d) => d.type !== type), newDoc];
    const updatedUser: AuthUser = {
      ...user,
      kycStatus: 'pending',
      kycDocuments: updatedDocs,
    };
    setUser(updatedUser);
    updateLocalAccountUser(updatedUser);
    await saveRecord('users', updatedUser);
    await saveRecord('kyc_records', {
      id: `kyc-${user.id}`,
      userId: user.id,
      status: 'pending',
      documentType: type,
      documents: updatedDocs.map((d, index) => ({
        id: `att-${user.id}-${index}`,
        name: d.title || d.fileName || 'document',
        data: d.type === type && options?.fileData ? options.fileData : d.fileName || '',
        type: d.type === type && options?.mimeType ? options.mimeType : 'image/jpeg',
        size: options?.fileData ? options.fileData.length : 0,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  // Deprecated bypass guard: never allow unauthenticated OAuth/apple bypass
  const login = (email: string, _role: UserRole = 'voyageur', _remember = true) => {
    if (!email || email.toLowerCase() === 'apple' || !email.includes('@')) {
      setIsAuthModalOpen(true);
      return;
    }
    setIsAuthModalOpen(true);
  };

  const signIn = async (email: string, password: string, remember = true) => {
    const isUp = await checkBackendAvailable();
    setBackendOnline(isUp);

    if (isUp) {
      const res = await apiLogin(email, password);
      setAuthToken(res.token, remember);
      setAuthTokenState(res.token);
      setRememberSession(remember);

      const kycRes = await apiGetKycStatus().catch(() => null);
      const docs = kycRes ? mapBackendKycDocuments(kycRes.documents || []) : [];
      const normalized = normalizeBackendUser(res.user, docs);
      setUser(normalized);
      if (normalized.activePlatform) setActivePlatformState(normalized.activePlatform);
      if (normalized.profileSelection) setProfileSelectionState(normalized.profileSelection);
      await syncUserToIndexedDb(normalized);
      setIsAuthModalOpen(false);
      return;
    }

    const authenticated = await authenticateLocalAccount(email, password);
    setRememberSession(remember);
    setUser(authenticated);
    if (authenticated.activePlatform) setActivePlatformState(authenticated.activePlatform);
    if (authenticated.profileSelection) setProfileSelectionState(authenticated.profileSelection);
    setIsAuthModalOpen(false);
  };

  const register = async (input: Registration) => {
    const isUp = await checkBackendAvailable();
    setBackendOnline(isUp);

    if (isUp) {
      const res = await apiRegister({
        username: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
        birthDate: input.birthDate,
        city: input.city,
        phone: input.phone,
        email: input.email,
        password: input.password,
        role: input.role,
        roles: input.roles,
        profileSelection: input.role === 'expediteur' ? 'expediteur' : 'both',
        activePlatform: input.role === 'expediteur' ? 'bagandgo' : 'shopandgo',
      });

      setAuthToken(res.token, true);
      setAuthTokenState(res.token);
      setRememberSession(true);

      let docs: KycDocument[] = [];
      let kycStatus: AuthUser['kycStatus'] = 'unverified';

      if (input.identityDocuments && input.identityDocuments.length > 0) {
        for (let i = 0; i < input.identityDocuments.length; i++) {
          const att = input.identityDocuments[i];
          const docType: KycDocumentType =
            att.docType || (i === 0 ? 'cni' : 'selfie');
          const title =
            docType === 'selfie'
              ? 'Selfie de vérification'
              : docType === 'passport'
                ? 'Passeport biométrique'
                : 'Pièce d’identité';
          if (att.data) {
            await apiSubmitKyc({
              docType,
              title,
              fileName: att.name,
              mimeType: att.type,
              fileData: att.data,
            });
          }
        }
        const kycRes = await apiGetKycStatus().catch(() => null);
        if (kycRes) {
          docs = mapBackendKycDocuments(kycRes.documents || []);
          kycStatus =
            kycRes.kycStatus === 'verified'
              ? 'verified'
              : kycRes.kycStatus === 'pending'
                ? 'pending'
                : 'unverified';
        }
      }

      const normalized = normalizeBackendUser(res.user, docs);
      normalized.kycStatus = kycStatus;
      setUser(normalized);
      if (normalized.activePlatform) setActivePlatformState(normalized.activePlatform);
      if (normalized.profileSelection) setProfileSelectionState(normalized.profileSelection);
      await syncUserToIndexedDb(normalized);
      setIsAuthModalOpen(false);
      return;
    }

    const created = await registerLocalAccount(input);
    setRememberSession(true);
    setUser(created);
    if (created.activePlatform) setActivePlatformState(created.activePlatform);
    if (created.profileSelection) setProfileSelectionState(created.profileSelection);
    setIsAuthModalOpen(false);
  };

  const signInWithGoogleCredential = async (
    credential: string,
    options?: { role?: UserRole; profileSelection?: UserProfileSelection },
  ): Promise<AuthUser> => {
    const isUp = await checkBackendAvailable();
    setBackendOnline(isUp);
    if (!isUp) {
      throw new Error(
        'La connexion Google OAuth nécessite une connexion active au serveur API BagVoyage (VITE_API_URL).',
      );
    }

    const res = await apiGoogleLogin(credential, options);
    setAuthToken(res.token, true);
    setAuthTokenState(res.token);
    setRememberSession(true);

    const kycRes = await apiGetKycStatus().catch(() => null);
    const docs = kycRes ? mapBackendKycDocuments(kycRes.documents || []) : [];
    const normalized = normalizeBackendUser(res.user, docs);
    setUser(normalized);
    if (normalized.activePlatform) setActivePlatformState(normalized.activePlatform);
    if (normalized.profileSelection) setProfileSelectionState(normalized.profileSelection);
    await syncUserToIndexedDb(normalized);
    setIsAuthModalOpen(false);
    setIsGoogleModalOpen(false);
    return normalized;
  };

  const loginWithGoogle = (customUser?: User) => {
    if (!customUser) {
      setIsGoogleModalOpen(true);
      return;
    }
    setUser(customUser);
    setActivePlatformState(customUser.activePlatform || 'shopandgo');
    setProfileSelectionState(customUser.profileSelection || 'both');
    void syncUserToIndexedDb(customUser);
    setIsAuthModalOpen(false);
    setIsGoogleModalOpen(false);
  };

  const updateProfileFields = async (
    partial: UpdateProfilePayload,
  ): Promise<AuthUser | null> => {
    if (!user) return null;
    const isUp = await checkBackendAvailable();
    const token = getAuthToken();

    if (isUp && token) {
      const res = await apiUpdateMe(partial);
      const normalized = normalizeBackendUser(res.user, user.kycDocuments);
      setUser(normalized);
      if (normalized.activePlatform) setActivePlatformState(normalized.activePlatform);
      if (normalized.profileSelection) setProfileSelectionState(normalized.profileSelection);
      await syncUserToIndexedDb(normalized);
      return normalized;
    }

    const updatedUser: AuthUser = {
      ...user,
      ...partial,
      phoneVerified:
        partial.phone && partial.phone !== user.phone ? false : user.phoneVerified,
    };
    setUser(updatedUser);
    updateLocalAccountUser(updatedUser);
    await syncUserToIndexedDb(updatedUser);
    return updatedUser;
  };

  const logout = () => {
    const token = getAuthToken();
    if (token) {
      void apiLogout().catch(() => undefined);
    }
    setAuthToken(null);
    setAuthTokenState(null);
    try {
      localStorage.removeItem('bagvoyage_user');
      sessionStorage.removeItem('bagvoyage_session_user');
    } catch {
      // ignore
    }
    setUser(null);
    setActiveDashboard('none');
  };

  const switchRole = (newRole: UserRole) => {
    setUser((current) => {
      if (!current) return null;
      const updated = { ...current, role: newRole };
      void syncUserToIndexedDb(updated);
      if (getAuthToken()) {
        void apiUpdateMe({ role: newRole }).catch(() => undefined);
      }
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authToken,
        isAuthenticated: !!user,
        configStatus,
        backendOnline,
        activePlatform,
        setActivePlatform,
        profileSelection,
        setProfileSelection,
        isKycVerified,
        kycDocuments,
        uploadKycDocument,
        isKycModalOpen,
        openKycModal: () => setIsKycModalOpen(true),
        closeKycModal: () => setIsKycModalOpen(false),
        login,
        signIn,
        register,
        signInWithGoogleCredential,
        loginWithGoogle,
        updateProfileFields,
        refreshSession,
        isGoogleModalOpen,
        openGoogleModal: () => setIsGoogleModalOpen(true),
        closeGoogleModal: () => setIsGoogleModalOpen(false),
        logout,
        switchRole,
        isAuthModalOpen,
        openAuthModal: () => setIsAuthModalOpen(true),
        closeAuthModal: () => setIsAuthModalOpen(false),
        activeDashboard,
        setActiveDashboard,
      }}
    >
      {children}
      <GoogleSignInModal
        isOpen={isGoogleModalOpen}
        onClose={() => setIsGoogleModalOpen(false)}
      />
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
