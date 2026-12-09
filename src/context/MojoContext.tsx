import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  createLostItemInFirestore,
  createStaffMemberInFirestore,
  deleteAllDemoItemsInFirestore,
  deleteLostItemInFirestore,
  deleteStaffMemberInFirestore,
  incrementCloudVisitIfSignedIn,
  markLostItemReceivedInFirestore,
  normalizeArabicStudentName,
  reopenLostItemInFirestore,
  resolveClaimInFirestore,
  saveHeroImageInFirestore,
  seedStarterItemsInFirestore,
  submitCloudStarRatingIfSignedIn,
  subscribeAllClaimsForAdmin,
  subscribeAllLostItemsForAdmin,
  subscribePublicLostItems,
  subscribePublicSiteSettings,
  subscribeStaffMembersForAdmin,
  updateLostItemPhotosInFirestore,
  updateLostItemVisibilityInFirestore,
  updateStaffActiveInFirestore,
  updateStaffPasswordInFirestore,
  type CloudSiteSettings,
} from '../services/firestoreService';
import {
  getItemImages,
  HERO_IMAGE_URL,
  type AdminAuthStatus,
  type AdminClaimRecord,
  type ItemCategory,
  type LostItem,
  type ManagementSession,
  type RosterStats,
  type StaffMember,
  type StudentClaimSummary,
} from '../types';
import { FIELD_LIMITS, sanitizeText } from '../utils/validation';

const BOOTSTRAPPED_ADMIN_EMAIL = 'ibnaljawzircy@gmail.com';

interface CreateItemInput {
  title: string;
  category: ItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
  images?: string[];
}

interface SubmitClaimInput {
  item: LostItem;
  verificationNote: string;
}

interface MojoContextValue {
  // Management (Admin + Delegated Staff + Cloud Firestore Auth)
  mgmtSession: ManagementSession | null;
  isAdmin: boolean;
  isStaff: boolean;
  isManagement: boolean;
  isCloudAdmin: boolean;
  firebaseAuthReady: boolean;
  adminAuthStatus: AdminAuthStatus | null;
  refreshAdminStatus: () => Promise<void>;
  signInAdminWithGoogle: () => Promise<void>;
  setupInitialAdminPassword: (email: string, password: string) => Promise<void>;
  loginAdmin: (email: string, password: string) => Promise<void>;
  checkStaffPhone: (digitsAfter966: string) => Promise<'setup_required' | 'password_required'>;
  setupStaffPassword: (digitsAfter966: string, password: string) => Promise<void>;
  loginStaff: (digitsAfter966: string, password: string) => Promise<void>;
  loginStaffByName: (studentName: string, password: string) => Promise<void>;
  staffRevokedMessage: string;
  clearStaffRevokedMessage: () => void;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutManagement: () => void;

  // Admin-only Staff Team Management
  staffList: StaffMember[];
  addStaffMember: (input: {
    name: string;
    password: string;
    digitsAfter966?: string;
  }) => Promise<void>;
  toggleStaffActive: (id: string, active: boolean) => Promise<void>;
  resetStaffPassword: (
    id: string,
    opts: { newPassword?: string; resetToFirstLogin?: boolean },
  ) => Promise<void>;
  deleteStaffMember: (id: string) => Promise<void>;

  // Student / Parent Phone Session (Zero PII)
  phoneAuthenticated: boolean;
  verifySchoolPhone: (digitsAfter966: string) => Promise<void>;
  signOutPhone: () => void;

  // Catalog & Claims
  items: LostItem[];
  adminItems: LostItem[];
  itemsLoading: boolean;
  myClaims: StudentClaimSummary[];
  allClaims: AdminClaimRecord[];
  rosterStats: RosterStats | null;
  createLostItem: (input: CreateItemInput) => Promise<LostItem>;
  updateItemPhotos: (item: LostItem, images: string[]) => Promise<void>;
  deleteLostItem: (itemId: string) => Promise<void>;
  toggleItemVisibility: (itemId: string, hidden: boolean) => Promise<void>;
  markItemReceivedDirectly: (item: LostItem, recipientLabel: string) => Promise<void>;
  reopenLostItem: (item: LostItem) => Promise<void>;
  submitClaimRequest: (input: SubmitClaimInput) => Promise<StudentClaimSummary>;
  markClaimReceived: (claim: AdminClaimRecord, adminNote: string) => Promise<void>;
  rejectClaimRequest: (claim: AdminClaimRecord, adminNote: string) => Promise<void>;

  // Site Settings, Metrics & Permanent Demo Management
  heroImageUrl: string;
  isDefaultHeroImage: boolean;
  demosPermanentlyDeleted: boolean;
  visitCount: number;
  ratingCount: number;
  ratingAverage: number;
  userRating: number | null;
  submitStarRating: (stars: number) => Promise<void>;
  updateHeroImage: (imageUrl: string) => Promise<void>;
  resetHeroImage: () => Promise<void>;
  deleteDemoItems: () => Promise<number>;
  seedStarterItems: () => Promise<void>;
}

const MojoContext = createContext<MojoContextValue | null>(null);

async function parseJsonResponse<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('تعذر الاتصال بخادم المنصة. يرجى التأكد من تفعيل مسار /api وإعادة المحاولة.');
  }
}

function computeAvg(sum: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((sum / count) * 10) / 10;
}

function itemTimestampToIso(val: LostItem['createdAt']): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in val && typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  return '';
}

function toItemSnapshotPayload(item: LostItem) {
  const imgs = getItemImages(item);
  return {
    title: item.title,
    category: item.category,
    description: item.description,
    foundLocation: item.foundLocation || 'داخل المدرسة',
    foundDate: item.foundDate,
    referenceCode: item.referenceCode,
    imageUrl: imgs[0] ?? item.imageUrl ?? '',
    images: imgs,
    status: item.status,
    handedOverTo: item.handedOverTo || '',
    createdByLabel: item.createdByLabel || 'إدارة المدرسة',
    isDemo: item.isDemo === true,
    hidden: item.hidden === true,
    createdAt: itemTimestampToIso(item.createdAt) || undefined,
  };
}

function mergeLostItemLists(
  cloudList: LostItem[],
  apiList: LostItem[],
  opts: { excludeApiDemos: boolean; publicOnly: boolean },
): LostItem[] {
  const byId = new Map<string, LostItem>();
  for (const item of cloudList) {
    byId.set(item.id, item);
  }
  for (const apiItem of apiList) {
    if (opts.excludeApiDemos && apiItem.isDemo) continue;
    const existing = byId.get(apiItem.id);
    if (!existing) {
      byId.set(apiItem.id, apiItem);
      continue;
    }
    const apiUpdated = itemTimestampToIso(apiItem.updatedAt);
    const cloudUpdated = itemTimestampToIso(existing.updatedAt);
    if (apiUpdated && (!cloudUpdated || apiUpdated > cloudUpdated)) {
      byId.set(apiItem.id, apiItem);
    }
  }
  const merged = Array.from(byId.values()).filter((item) =>
    opts.publicOnly ? item.hidden !== true : true,
  );
  return merged.sort((a, b) =>
    itemTimestampToIso(b.createdAt).localeCompare(itemTimestampToIso(a.createdAt)),
  );
}

export function MojoProvider({ children }: { children: React.ReactNode }) {
  // Strictly held in React state memory (never localStorage or sessionStorage)
  const [phoneToken, setPhoneToken] = useState<string | null>(null);
  const [mgmtToken, setMgmtToken] = useState<string | null>(null);
  const [mgmtSessionRaw, setMgmtSessionRaw] = useState<ManagementSession | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);

  // Firebase Auth state (persisted by Firebase SDK in IndexedDB)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);

  // Cloud Firestore real-time state
  const [cloudPublicItems, setCloudPublicItems] = useState<LostItem[]>([]);
  const [cloudAdminItems, setCloudAdminItems] = useState<LostItem[]>([]);
  const [cloudAdminLoaded, setCloudAdminLoaded] = useState(false);
  const [cloudClaims, setCloudClaims] = useState<AdminClaimRecord[]>([]);
  const [cloudStaffList, setCloudStaffList] = useState<StaffMember[]>([]);
  const [cloudStaffLoaded, setCloudStaffLoaded] = useState(false);
  const [cloudSettings, setCloudSettings] = useState<CloudSiteSettings | null>(null);
  const [cloudPublicLoaded, setCloudPublicLoaded] = useState(false);

  // Express API fallback state (used before first cloud publish or for student team/parents)
  const [apiItems, setApiItems] = useState<LostItem[]>([]);
  const [apiAdminItems, setApiAdminItems] = useState<LostItem[]>([]);
  const [apiClaims, setApiClaims] = useState<AdminClaimRecord[]>([]);
  const [apiLoading, setApiLoading] = useState(true);
  const [myClaims, setMyClaims] = useState<StudentClaimSummary[]>([]);
  const [rosterStats, setRosterStats] = useState<RosterStats | null>(null);
  const [apiStaffList, setApiStaffList] = useState<StaffMember[]>([]);
  const [apiStaffFetched, setApiStaffFetched] = useState(false);
  const [staffRevokedMessage, setStaffRevokedMessage] = useState('');

  const [apiHeroImageUrl, setApiHeroImageUrl] = useState<string>(HERO_IMAGE_URL);
  const [apiDemosDeleted, setApiDemosDeleted] = useState<boolean>(false);
  const [apiVisitCount, setApiVisitCount] = useState<number>(0);
  const [apiRatingCount, setApiRatingCount] = useState<number>(0);
  const [apiRatingAverage, setApiRatingAverage] = useState<number>(0);
  const [userRating, setUserRating] = useState<number | null>(null);

  const visitRecordedRef = useRef(false);
  const cloudVisitSyncedRef = useRef(false);
  const syncedStaffItemsRef = useRef<Set<string>>(new Set());
  const syncedStaffUpdatesRef = useRef<Set<string>>(new Set());
  const syncedLocalStaffRef = useRef<Set<string>>(new Set());

  const isCloudAdmin = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser.email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL,
  );

  // Unified management session: either signed in via Cloud Google Admin OR via Express token
  const mgmtSession = useMemo<ManagementSession | null>(() => {
    if (mgmtSessionRaw) return mgmtSessionRaw;
    if (isCloudAdmin) {
      return {
        role: 'admin',
        id: 'admin',
        name: 'مدير النظام',
        identifier: BOOTSTRAPPED_ADMIN_EMAIL,
      };
    }
    return null;
  }, [mgmtSessionRaw, isCloudAdmin]);

  const isAdmin = mgmtSession?.role === 'admin';
  const isStaff = mgmtSession?.role === 'staff';
  const isManagement = Boolean(mgmtSession && (mgmtToken || isCloudAdmin));
  const phoneAuthenticated = Boolean(phoneToken);

  // Cloud Firestore + Express unified catalog: merges Cloud items with live Staff items
  const excludeApiDemos =
    (cloudSettings !== null && cloudSettings.demosPermanentlyDeleted) ||
    apiDemosDeleted ||
    cloudPublicItems.length > 0 ||
    cloudAdminItems.length > 0 ||
    cloudSettings !== null;

  const items = useMemo(
    () =>
      mergeLostItemLists(cloudPublicItems, apiItems, {
        excludeApiDemos,
        publicOnly: true,
      }),
    [cloudPublicItems, apiItems, excludeApiDemos],
  );

  const adminItems = useMemo(
    () =>
      mergeLostItemLists(isCloudAdmin ? cloudAdminItems : cloudPublicItems, apiAdminItems, {
        excludeApiDemos,
        publicOnly: false,
      }),
    [isCloudAdmin, cloudAdminItems, cloudPublicItems, apiAdminItems, excludeApiDemos],
  );

  const itemsLoading = !cloudPublicLoaded && apiLoading;

  const allClaims = useMemo(() => {
    if (!isCloudAdmin) return apiClaims;
    // Merge cloud claims with any server-side phone-only claims by id
    const seen = new Set<string>();
    const merged: AdminClaimRecord[] = [];
    for (const c of cloudClaims) {
      seen.add(c.id);
      merged.push(c);
    }
    for (const c of apiClaims) {
      if (!seen.has(c.id)) {
        merged.push(c);
      }
    }
    return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [isCloudAdmin, cloudClaims, apiClaims]);

  const heroImageUrl = cloudSettings?.heroImageUrl || apiHeroImageUrl || HERO_IMAGE_URL;
  const isDefaultHeroImage = heroImageUrl === HERO_IMAGE_URL;
  const demosPermanentlyDeleted =
    cloudSettings !== null ? cloudSettings.demosPermanentlyDeleted : apiDemosDeleted;
  const visitCount = Math.max(cloudSettings?.visitCount ?? 0, apiVisitCount);
  const ratingCount = Math.max(cloudSettings?.ratingCount ?? 0, apiRatingCount);
  const ratingAverage =
    cloudSettings && cloudSettings.ratingCount >= apiRatingCount && cloudSettings.ratingCount > 0
      ? computeAvg(cloudSettings.ratingSum, cloudSettings.ratingCount)
      : apiRatingAverage;

  const staffList = useMemo(() => {
    if (isCloudAdmin && cloudStaffLoaded) {
      return cloudStaffList;
    }
    return apiStaffList;
  }, [isCloudAdmin, cloudStaffLoaded, cloudStaffList, apiStaffList]);

  const clearManagementSession = useCallback(() => {
    setMgmtToken(null);
    setMgmtSessionRaw(null);
    setApiClaims([]);
    setApiAdminItems([]);
    setCloudAdminItems([]);
    setCloudAdminLoaded(false);
    setCloudClaims([]);
    setCloudStaffList([]);
    setCloudStaffLoaded(false);
    setRosterStats(null);
    setApiStaffList([]);
    setApiStaffFetched(false);
    if (auth.currentUser) {
      void signOut(auth).catch(() => {
        // ignore signOut failure
      });
    }
  }, []);

  // ---------------------------------------------------------------------------
  // FIREBASE AUTH LISTENER
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // ---------------------------------------------------------------------------
  // CLOUD FIRESTORE REAL-TIME SUBSCRIPTIONS (PUBLIC CATALOG & SITE SETTINGS)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const unsubItems = subscribePublicLostItems(
      (docs) => {
        setCloudPublicItems(docs);
        setCloudPublicLoaded(true);
      },
      (err) => {
        console.warn('Public Firestore items subscription failed:', err);
        setCloudPublicLoaded(true);
      },
    );

    const unsubSettings = subscribePublicSiteSettings(
      (settings) => {
        setCloudSettings(settings);
      },
      (err) => {
        console.warn('Public Firestore settings subscription failed:', err);
      },
    );

    return () => {
      unsubItems();
      unsubSettings();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // CLOUD FIRESTORE REAL-TIME SUBSCRIPTIONS (ADMIN INVENTORY, CLAIMS & TEAM)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!firebaseAuthReady || !isCloudAdmin) {
      setCloudAdminItems([]);
      setCloudAdminLoaded(false);
      setCloudClaims([]);
      setCloudStaffList([]);
      setCloudStaffLoaded(false);
      return;
    }

    const unsubAllItems = subscribeAllLostItemsForAdmin(
      (docs) => {
        setCloudAdminItems(docs);
        setCloudAdminLoaded(true);
      },
      (err) => {
        console.warn('Admin Firestore items subscription failed:', err);
      },
    );
    const unsubAllClaims = subscribeAllClaimsForAdmin(
      (docs) => setCloudClaims(docs),
      (err) => {
        console.warn('Admin Firestore claims subscription failed:', err);
      },
    );
    const unsubStaff = subscribeStaffMembersForAdmin(
      (members) => {
        setCloudStaffList(members);
        setCloudStaffLoaded(true);
      },
      (err) => {
        console.warn('Admin Firestore staff subscription failed:', err);
        setCloudStaffLoaded(false);
      },
    );

    return () => {
      unsubAllItems();
      unsubAllClaims();
      unsubStaff();
    };
  }, [firebaseAuthReady, isCloudAdmin]);

  // Automatically exchange verified Google Admin Firebase ID token for Express admin token
  useEffect(() => {
    if (!firebaseAuthReady || !isCloudAdmin || !firebaseUser || mgmtToken) return;
    let cancelled = false;
    (async () => {
      try {
        const idToken = await firebaseUser.getIdToken();
        if (cancelled) return;
        const resp = await fetch('/api/auth/admin/firebase-exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as {
          ok?: boolean;
          token?: string;
          session?: ManagementSession;
        };
        if (data.ok && data.token && data.session && !cancelled) {
          setMgmtToken(data.token);
          setMgmtSessionRaw(data.session);
        }
      } catch {
        // Best-effort bridge for Express sync
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseAuthReady, isCloudAdmin, firebaseUser, mgmtToken]);

  // Bidirectional sync for staff accounts: backfill any local Express staff up to Cloud first, then sync Cloud down to Express
  useEffect(() => {
    if (!isCloudAdmin || !cloudStaffLoaded || !mgmtToken || !apiStaffFetched) return;

    const cloudIds = new Set(cloudStaffList.map((m) => m.id));
    const cloudNames = new Set(cloudStaffList.map((m) => normalizeArabicStudentName(m.name)));
    const localOnlyStaff = apiStaffList.filter(
      (m) =>
        !cloudIds.has(m.id) &&
        !cloudNames.has(normalizeArabicStudentName(m.name)) &&
        typeof m.accessCode === 'string' &&
        m.accessCode.trim().length >= 4 &&
        !syncedLocalStaffRef.current.has(m.id),
    );

    if (localOnlyStaff.length > 0) {
      for (const m of localOnlyStaff) {
        syncedLocalStaffRef.current.add(m.id);
        void createStaffMemberInFirestore({
          name: m.name,
          password: m.accessCode,
          phone: m.phone || '',
        }).catch(() => {
          // Best-effort backfill of locally created staff account
        });
      }
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch('/api/admin/staff/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({
            members: cloudStaffList.map((m) => ({
              id: m.id,
              name: m.name,
              accessCode: m.accessCode,
              phone: m.phone,
              active: m.active,
              tokenVersion: m.tokenVersion ?? 1,
              createdAt: m.createdAt,
              updatedAt: m.updatedAt,
            })),
          }),
        });
        if (resp.ok && !cancelled) {
          const data = (await resp.json()) as { staff?: StaffMember[] };
          if (Array.isArray(data.staff)) {
            setApiStaffList(data.staff);
          }
        }
      } catch {
        // Ignore transient sync error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCloudAdmin, cloudStaffLoaded, cloudStaffList, mgmtToken, apiStaffFetched, apiStaffList]);

  // Sync any non-demo items created locally (password mode or Staff) AND newer local updates up to Cloud Firestore
  useEffect(() => {
    if (!isCloudAdmin || !firebaseUser || !cloudAdminLoaded || apiAdminItems.length === 0) return;
    const cloudById = new Map(cloudAdminItems.map((i) => [i.id, i]));

    for (const item of apiAdminItems) {
      if (item.isDemo) continue;
      const cloudMatch = cloudById.get(item.id);

      if (!cloudMatch) {
        if (syncedStaffItemsRef.current.has(item.id)) continue;
        syncedStaffItemsRef.current.add(item.id);
        const gallery = getItemImages(item);
        void createLostItemInFirestore({
          id: item.id,
          title: item.title,
          category: item.category,
          description: item.description,
          foundLocation: item.foundLocation || 'داخل المدرسة',
          foundDate: item.foundDate,
          referenceCode: item.referenceCode,
          imageUrl: gallery[0] ?? item.imageUrl ?? '',
          images: gallery,
          createdByUid: firebaseUser.uid,
          createdByLabel: item.createdByLabel || 'إدارة المدرسة',
        })
          .then(async () => {
            if (item.status === 'received') {
              await markLostItemReceivedInFirestore(
                item.id,
                item.handedOverTo || 'تم التسليم',
              );
            }
            if (item.hidden) {
              await updateLostItemVisibilityInFirestore(item.id, true);
            }
          })
          .catch(() => {
            // Non-blocking best-effort backfill
          });
        continue;
      }

      const apiUpdated = itemTimestampToIso(item.updatedAt);
      const cloudUpdated = itemTimestampToIso(cloudMatch.updatedAt);
      const updateKey = `${item.id}:${apiUpdated}`;
      if (
        !apiUpdated ||
        (cloudUpdated && apiUpdated <= cloudUpdated) ||
        syncedStaffUpdatesRef.current.has(updateKey)
      ) {
        continue;
      }

      const apiGallery = getItemImages(item);
      const cloudGallery = getItemImages(cloudMatch);
      const photosChanged = JSON.stringify(apiGallery) !== JSON.stringify(cloudGallery);
      const statusBecameReceived = item.status === 'received' && cloudMatch.status !== 'received';
      const statusReopened = item.status === 'available' && cloudMatch.status === 'received';
      const visibilityChanged = Boolean(item.hidden) !== Boolean(cloudMatch.hidden);

      if (!photosChanged && !statusBecameReceived && !statusReopened && !visibilityChanged) {
        continue;
      }

      syncedStaffUpdatesRef.current.add(updateKey);
      void (async () => {
        try {
          if (photosChanged) {
            await updateLostItemPhotosInFirestore(item.id, apiGallery);
          }
          if (statusBecameReceived) {
            await markLostItemReceivedInFirestore(item.id, item.handedOverTo || 'تم التسليم');
          } else if (statusReopened) {
            await reopenLostItemInFirestore(item.id);
          }
          if (visibilityChanged) {
            await updateLostItemVisibilityInFirestore(item.id, Boolean(item.hidden));
          }
        } catch {
          // Non-blocking best-effort update sync
        }
      })();
    }
  }, [isCloudAdmin, firebaseUser, cloudAdminLoaded, cloudAdminItems, apiAdminItems]);

  // Sync visit count to Firestore once per verified session if siteSettings/public exists
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser?.emailVerified || cloudVisitSyncedRef.current) return;
    cloudVisitSyncedRef.current = true;
    void incrementCloudVisitIfSignedIn();
  }, [firebaseAuthReady, firebaseUser]);

  // ---------------------------------------------------------------------------
  // EXPRESS API FETCHERS (PHONE ROSTER, STAFF & FALLBACK)
  // ---------------------------------------------------------------------------
  const fetchItems = useCallback(async () => {
    try {
      const resp = await fetch('/api/items');
      if (!resp.ok) return;
      const data = (await resp.json()) as { items?: LostItem[] };
      if (Array.isArray(data.items)) {
        setApiItems(data.items);
      }
    } catch {
      // ignore transient network error
    } finally {
      setApiLoading(false);
    }
  }, []);

  const fetchSiteSettings = useCallback(async () => {
    try {
      const resp = await fetch('/api/settings');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        heroImageUrl?: string;
        demosPermanentlyDeleted?: boolean;
        visitCount?: number;
        ratingCount?: number;
        ratingAverage?: number;
      };
      if (typeof data.heroImageUrl === 'string' && data.heroImageUrl.trim()) {
        setApiHeroImageUrl(data.heroImageUrl);
      }
      if (typeof data.demosPermanentlyDeleted === 'boolean') {
        setApiDemosDeleted(data.demosPermanentlyDeleted);
      }
      if (typeof data.visitCount === 'number') {
        setApiVisitCount(data.visitCount);
      }
      if (typeof data.ratingCount === 'number') {
        setApiRatingCount(data.ratingCount);
      }
      if (typeof data.ratingAverage === 'number') {
        setApiRatingAverage(data.ratingAverage);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const fetchAdminStatus = useCallback(async () => {
    try {
      const resp = await fetch(`/api/auth/admin/status?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await parseJsonResponse<{
        adminEmail?: string;
        setupRequired?: boolean;
        envManaged?: boolean;
      }>(resp);
      if (data.adminEmail !== undefined) {
        setAdminAuthStatus({
          adminEmail: data.adminEmail,
          setupRequired: Boolean(data.setupRequired),
          envManaged: Boolean(data.envManaged),
        });
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const fetchMyClaims = useCallback(async (token: string) => {
    try {
      const resp = await fetch('/api/claims/mine', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setPhoneToken(null);
        setMyClaims([]);
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as { claims?: StudentClaimSummary[] };
      setMyClaims(data.claims ?? []);
    } catch {
      // ignore
    }
  }, []);

  const fetchManagementData = useCallback(
    async (token: string, role: 'admin' | 'staff') => {
      try {
        const [claimsResp, itemsResp] = await Promise.all([
          fetch('/api/admin/claims', {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/api/admin/items', {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        if (claimsResp.status === 401 || itemsResp.status === 401) {
          setMgmtToken(null);
          setMgmtSessionRaw(null);
          return;
        }
        if (claimsResp.ok) {
          const data = (await claimsResp.json()) as {
            claims?: AdminClaimRecord[];
            rosterStats?: RosterStats;
          };
          setApiClaims(data.claims ?? []);
          if (data.rosterStats) setRosterStats(data.rosterStats);
        }
        if (itemsResp.ok) {
          const itemsData = (await itemsResp.json()) as { items?: LostItem[] };
          if (Array.isArray(itemsData.items)) {
            setApiAdminItems(itemsData.items);
          }
        }

        if (role === 'admin') {
          try {
            const staffResp = await fetch('/api/admin/staff', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (staffResp.ok) {
              const staffData = (await staffResp.json()) as { staff?: StaffMember[] };
              setApiStaffList(staffData.staff ?? []);
            }
          } finally {
            setApiStaffFetched(true);
          }
        }
      } catch {
        // ignore transient network error
      }
    },
    [],
  );

  // Initial load for Express fallback + visit counter
  useEffect(() => {
    void fetchItems();
    void fetchSiteSettings();
    void fetchAdminStatus();

    if (!visitRecordedRef.current) {
      visitRecordedRef.current = true;
      fetch('/api/metrics/visit', { method: 'POST' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { visitCount?: number } | null) => {
          if (data && typeof data.visitCount === 'number') {
            setApiVisitCount(data.visitCount);
          }
        })
        .catch(() => {
          // ignore transient network error
        });
    }
  }, [fetchItems, fetchSiteSettings, fetchAdminStatus]);

  // Load redacted student claims when phoneAuthenticated
  useEffect(() => {
    if (!phoneToken) {
      setMyClaims([]);
      return;
    }
    void fetchMyClaims(phoneToken);
  }, [phoneToken, fetchMyClaims]);

  // Load Express management data when Express token is active
  useEffect(() => {
    if (!mgmtToken || !mgmtSessionRaw) return;
    void fetchManagementData(mgmtToken, mgmtSessionRaw.role);
  }, [mgmtToken, mgmtSessionRaw, fetchManagementData]);

  // Live permission enforcement: verify active student team session every 15s
  useEffect(() => {
    if (!mgmtToken || mgmtSessionRaw?.role !== 'staff') return;
    const timer = window.setInterval(async () => {
      try {
        const resp = await fetch('/api/mgmt/session', {
          headers: { Authorization: `Bearer ${mgmtToken}` },
          cache: 'no-store',
        });
        if (resp.status === 401) {
          setMgmtToken(null);
          setMgmtSessionRaw(null);
          setStaffRevokedMessage(
            'تم إيقاف صلاحية حساب فريق العمل أو تحديث الرقم السري من قبل الإدارة.',
          );
        }
      } catch {
        // Ignore transient network drop
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [mgmtToken, mgmtSessionRaw]);

  // =========================================================================
  // GOOGLE CLOUD ADMIN SIGN-IN (PERMANENT FIRESTORE ACCESS)
  // =========================================================================
  async function signInAdminWithGoogle(): Promise<void> {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const email = result.user.email?.trim().toLowerCase() || '';
      if (!result.user.emailVerified || email !== BOOTSTRAPPED_ADMIN_EMAIL) {
        await signOut(auth);
        throw new Error(
          `الدخول السحابي مخصص لحساب إدارة المدرسة المعتمد فقط (${BOOTSTRAPPED_ADMIN_EMAIL}).`,
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('auth/popup-closed-by-user')) {
        throw new Error('تم إغلاق نافذة تسجيل الدخول بحساب Google قبل إكمالها.');
      }
      if (err instanceof Error && err.message.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'maujod.vercel.app';
        throw new Error(
          `يرجى إضافة النطاق (${host}) إلى Authorized Domains في لوحة Firebase Authentication لتفعيل الدخول بحساب Google.`,
        );
      }
      throw err;
    }
  }

  // =========================================================================
  // STUDENT PHONE AUTH
  // =========================================================================
  async function verifySchoolPhone(digitsAfter966: string): Promise<void> {
    const resp = await fetch('/api/phone/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ digits: digitsAfter966 }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; token?: string; error?: string }>(resp);
    if (!resp.ok || !data.ok || !data.token) {
      throw new Error(
        data.error || 'رقم الجوال غير مسجل ضمن أرقام التواصل المعتمدة في المدرسة.',
      );
    }
    setPhoneToken(data.token);
  }

  function signOutPhone(): void {
    setPhoneToken(null);
    setMyClaims([]);
  }

  // =========================================================================
  // ADMIN & STAFF EXPRESS AUTH
  // =========================================================================
  async function setupInitialAdminPassword(email: string, password: string): Promise<void> {
    const resp = await fetch('/api/auth/admin/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
      alreadyConfigured?: boolean;
    }>(resp);
    if (data.alreadyConfigured || resp.status === 409) {
      setAdminAuthStatus((prev) => ({
        adminEmail: prev?.adminEmail || email || BOOTSTRAPPED_ADMIN_EMAIL,
        setupRequired: false,
        envManaged: prev?.envManaged ?? false,
      }));
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'تعذر تفعيل كلمة سر المدير.');
    }
    setMgmtToken(data.token);
    setMgmtSessionRaw(data.session);
    void fetchAdminStatus();
  }

  async function loginAdmin(email: string, password: string): Promise<void> {
    const resp = await fetch('/api/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
      setupRequired?: boolean;
    }>(resp);
    if (data.setupRequired) {
      setAdminAuthStatus((prev) => ({
        adminEmail: prev?.adminEmail || email || BOOTSTRAPPED_ADMIN_EMAIL,
        setupRequired: true,
        envManaged: false,
      }));
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'البريد الإلكتروني أو الرقم السري غير صحيح.');
    }
    setMgmtToken(data.token);
    setMgmtSessionRaw(data.session);
  }

  async function checkStaffPhone(
    digitsAfter966: string,
  ): Promise<'setup_required' | 'password_required'> {
    const resp = await fetch('/api/staff/check-phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ digits: digitsAfter966 }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      status?: 'setup_required' | 'password_required';
      error?: string;
    }>(resp);
    if (!resp.ok || !data.ok || !data.status) {
      throw new Error(data.error || 'رقم الجوال غير مسجل ضمن فريق العمل.');
    }
    return data.status;
  }

  async function setupStaffPassword(digitsAfter966: string, password: string): Promise<void> {
    const resp = await fetch('/api/staff/setup-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ digits: digitsAfter966, password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
    }>(resp);
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'تعذر تعيين كلمة السر.');
    }
    setMgmtToken(data.token);
    setMgmtSessionRaw(data.session);
  }

  async function loginStaff(digitsAfter966: string, password: string): Promise<void> {
    setStaffRevokedMessage('');
    const resp = await fetch('/api/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ digits: digitsAfter966, password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
    }>(resp);
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'بيانات الدخول غير صحيحة.');
    }
    setMgmtToken(data.token);
    setMgmtSessionRaw(data.session);
  }

  async function loginStaffByName(studentName: string, password: string): Promise<void> {
    setStaffRevokedMessage('');
    const resp = await fetch('/api/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName, password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
    }>(resp);
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'اسم الطالب أو الرقم السري غير صحيح.');
    }
    setMgmtToken(data.token);
    setMgmtSessionRaw(data.session);
  }

  async function changeOwnPassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول بكلمة السر لتغييرها.');
    const resp = await fetch('/api/mgmt/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; token?: string; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.token) {
      throw new Error(data.error || 'تعذر تغيير كلمة السر.');
    }
    setMgmtToken(data.token);
  }

  // =========================================================================
  // ADMIN-ONLY LIVE STUDENT TEAM MANAGEMENT (CLOUD FIRESTORE + EXPRESS SYNC)
  // =========================================================================
  async function addStaffMember(input: {
    name: string;
    password: string;
    digitsAfter966?: string;
  }): Promise<void> {
    if (!isAdmin) {
      throw new Error('هذه الصلاحية مخصصة لمدير النظام فقط.');
    }

    const cleanName = sanitizeText(input.name, 100);
    const normName = normalizeArabicStudentName(cleanName);
    if (cleanName.length < 2) {
      throw new Error('يرجى إدخال اسم الطالب (حرفين على الأقل).');
    }
    if (!input.password || input.password.trim().length < 4) {
      throw new Error('يرجى إدخال رقم سري يتكون من 4 خانات على الأقل.');
    }

    if (isCloudAdmin) {
      if (
        cloudStaffList.some(
          (m) => normalizeArabicStudentName(m.name) === normName,
        )
      ) {
        throw new Error('يوجد حساب مسجل مسبقاً بنفس اسم الطالب في فريق العمل.');
      }
      const created = await createStaffMemberInFirestore({
        name: cleanName,
        password: input.password,
        phone: input.digitsAfter966 ? `966${input.digitsAfter966}` : '',
      });
      if (mgmtToken) {
        await fetch('/api/admin/staff', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({
            id: created.id,
            name: created.name,
            password: created.accessCode,
            digits: input.digitsAfter966 || '',
          }),
        }).catch(() => {
          // Will also sync automatically via cloudStaffList effect
        });
      }
      return;
    }

    if (!mgmtToken) {
      throw new Error('يرجى تسجيل الدخول بحساب الإدارة أولاً.');
    }
    const resp = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        name: cleanName,
        password: input.password,
        digits: input.digitsAfter966 || '',
      }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر إضافة حساب الطالب لفريق العمل.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function toggleStaffActive(id: string, active: boolean): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');

    if (isCloudAdmin) {
      const target = cloudStaffList.find((m) => m.id === id);
      await updateStaffActiveInFirestore(id, active, target?.tokenVersion ?? 1);
      if (mgmtToken) {
        await fetch(`/api/admin/staff/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ active }),
        }).catch(() => {});
      }
      return;
    }

    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول بحساب الإدارة أولاً.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ active }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة الصلاحية.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function resetStaffPassword(
    id: string,
    opts: { newPassword?: string; resetToFirstLogin?: boolean },
  ): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');

    if (isCloudAdmin) {
      if (!opts.newPassword || opts.newPassword.trim().length < 4) {
        throw new Error('يجب أن يتكون الرقم السري الجديد من 4 خانات على الأقل.');
      }
      const target = cloudStaffList.find((m) => m.id === id);
      await updateStaffPasswordInFirestore(id, opts.newPassword, target?.tokenVersion ?? 1);
      if (mgmtToken) {
        await fetch(`/api/admin/staff/${encodeURIComponent(id)}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ newPassword: opts.newPassword }),
        }).catch(() => {});
      }
      return;
    }

    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول بحساب الإدارة أولاً.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify(opts),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث الرقم السري.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function deleteStaffMember(id: string): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');

    if (isCloudAdmin) {
      await deleteStaffMemberInFirestore(id);
      if (mgmtToken) {
        await fetch(`/api/admin/staff/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mgmtToken}` },
        }).catch(() => {});
      }
      return;
    }

    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول بحساب الإدارة أولاً.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف الحساب.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  // =========================================================================
  // ITEMS & CLAIMS MUTATIONS (CLOUD FIRESTORE + FULL DELEGATED TEAM SUPPORT)
  // =========================================================================
  async function createLostItem(input: CreateItemInput): Promise<LostItem> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const gallery = getItemImages({
      imageUrl: input.imageUrl,
      images: input.images,
    });
    const primaryImage = gallery[0] ?? input.imageUrl.trim();

    if (isCloudAdmin && firebaseUser) {
      const created = await createLostItemInFirestore({
        ...input,
        imageUrl: primaryImage,
        images: gallery,
        createdByUid: firebaseUser.uid,
        createdByLabel: 'إدارة المدرسة',
      });
      if (mgmtToken) {
        void fetch('/api/items', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({
            id: created.id,
            title: created.title,
            category: created.category,
            description: created.description,
            foundLocation: created.foundLocation,
            foundDate: created.foundDate,
            referenceCode: created.referenceCode,
            imageUrl: primaryImage,
            images: gallery,
          }),
        }).catch(() => {});
      }
      return created;
    }

    if (!mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const resp = await fetch('/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        title: sanitizeText(input.title, FIELD_LIMITS.title.max),
        category: input.category,
        description: sanitizeText(input.description, FIELD_LIMITS.description.max),
        foundLocation: sanitizeText(input.foundLocation, FIELD_LIMITS.foundLocation.max),
        foundDate: input.foundDate.trim(),
        referenceCode: input.referenceCode.trim().toUpperCase(),
        imageUrl: primaryImage,
        images: gallery,
      }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; item?: LostItem; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة، يرجى الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.item) {
      throw new Error(data.error || 'تعذر حفظ القطعة المفقودة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    return data.item;
  }

  async function updateItemPhotos(item: LostItem, images: string[]): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const cleaned = images.map((u) => u.trim()).filter(Boolean).slice(0, 4);

    if (isCloudAdmin && cloudAdminItems.some((i) => i.id === item.id)) {
      await updateLostItemPhotosInFirestore(item.id, cleaned);
      if (mgmtToken) {
        void fetch(`/api/items/${encodeURIComponent(item.id)}/photos`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({
            images: cleaned,
            itemSnapshot: toItemSnapshotPayload(item),
          }),
        }).catch(() => {});
      }
      return;
    }

    if (!mgmtToken) {
      if (isCloudAdmin) {
        await updateLostItemPhotosInFirestore(item.id, cleaned);
        return;
      }
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const resp = await fetch(`/api/items/${encodeURIComponent(item.id)}/photos`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        images: cleaned,
        itemSnapshot: toItemSnapshotPayload(item),
      }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث صور القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function deleteLostItem(itemId: string): Promise<void> {
    if (!isAdmin) {
      throw new Error('صلاحية حذف القطع مخصصة للمدير فقط.');
    }
    if (isCloudAdmin && cloudAdminItems.some((i) => i.id === itemId)) {
      await deleteLostItemInFirestore(itemId);
      if (mgmtToken) {
        void fetch(`/api/items/${encodeURIComponent(itemId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mgmtToken}` },
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) {
      if (isCloudAdmin) {
        await deleteLostItemInFirestore(itemId);
        return;
      }
      throw new Error('يرجى تسجيل الدخول للمتابعة.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
  }

  async function toggleItemVisibility(itemId: string, hidden: boolean): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const targetItem = adminItems.find((i) => i.id === itemId);
    if (isCloudAdmin && cloudAdminItems.some((i) => i.id === itemId)) {
      await updateLostItemVisibilityInFirestore(itemId, hidden);
      if (mgmtToken && targetItem) {
        void fetch(`/api/items/${encodeURIComponent(itemId)}/visibility`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ hidden, itemSnapshot: toItemSnapshotPayload(targetItem) }),
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) {
      if (isCloudAdmin) {
        await updateLostItemVisibilityInFirestore(itemId, hidden);
        return;
      }
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(itemId)}/visibility`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        hidden,
        ...(targetItem ? { itemSnapshot: toItemSnapshotPayload(targetItem) } : {}),
      }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة إظهار القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function markItemReceivedDirectly(
    item: LostItem,
    recipientLabel: string,
  ): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    if (isCloudAdmin && cloudAdminItems.some((i) => i.id === item.id)) {
      await markLostItemReceivedInFirestore(item.id, recipientLabel);
      if (mgmtToken) {
        void fetch(`/api/items/${encodeURIComponent(item.id)}/receive`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({
            recipientLabel: sanitizeText(recipientLabel, FIELD_LIMITS.handedOverTo.max) || 'ولي الأمر',
            itemSnapshot: toItemSnapshotPayload(item),
          }),
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) {
      if (isCloudAdmin) {
        await markLostItemReceivedInFirestore(item.id, recipientLabel);
        return;
      }
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(item.id)}/receive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        recipientLabel: sanitizeText(recipientLabel, FIELD_LIMITS.handedOverTo.max) || 'ولي الأمر',
        itemSnapshot: toItemSnapshotPayload(item),
      }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تسجيل التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function reopenLostItem(item: LostItem): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    if (isCloudAdmin && cloudAdminItems.some((i) => i.id === item.id)) {
      await reopenLostItemInFirestore(item.id);
      if (mgmtToken) {
        void fetch(`/api/items/${encodeURIComponent(item.id)}/reopen`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ itemSnapshot: toItemSnapshotPayload(item) }),
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) {
      if (isCloudAdmin) {
        await reopenLostItemInFirestore(item.id);
        return;
      }
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(item.id)}/reopen`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ itemSnapshot: toItemSnapshotPayload(item) }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر إعادة إتاحة القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function submitClaimRequest(input: SubmitClaimInput): Promise<StudentClaimSummary> {
    if (!phoneToken) {
      throw new Error('يرجى الدخول أولاً برقم الجوال المستخدم في المدرسة للتواصل.');
    }
    const resp = await fetch('/api/claims', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${phoneToken}`,
      },
      body: JSON.stringify({
        itemId: input.item.id,
        verificationNote: sanitizeText(
          input.verificationNote,
          FIELD_LIMITS.verificationNote.max,
        ),
      }),
    });

    const data = await parseJsonResponse<{
      ok?: boolean;
      claim?: StudentClaimSummary;
      error?: string;
    }>(resp);
    if (resp.status === 401) {
      setPhoneToken(null);
      throw new Error(data.error || 'انتهت جلسة رقم الجوال، يرجى الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.claim) {
      throw new Error(data.error || 'تعذر إرسال طلب الاستلام، يرجى المحاولة مجدداً.');
    }

    await Promise.all([fetchItems(), fetchMyClaims(phoneToken)]);
    if (mgmtToken && mgmtSessionRaw) {
      void fetchManagementData(mgmtToken, mgmtSessionRaw.role);
    }
    return data.claim;
  }

  async function markClaimReceived(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'تم التحقق وتسليم القطعة بنجاح.';
    if (isCloudAdmin && cloudClaims.some((c) => c.id === claim.id)) {
      await resolveClaimInFirestore({ claim, status: 'received', adminNote: safeNote });
      return;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    const resp = await fetch(`/api/admin/claims/${encodeURIComponent(claim.id)}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ status: 'received', adminNote: safeNote }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر اعتماد التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function rejectClaimRequest(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'لم تتطابق البيانات، تم إعادة إتاحة القطعة في المنصة.';
    if (isCloudAdmin && cloudClaims.some((c) => c.id === claim.id)) {
      await resolveClaimInFirestore({ claim, status: 'rejected', adminNote: safeNote });
      return;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    const resp = await fetch(`/api/admin/claims/${encodeURIComponent(claim.id)}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ status: 'rejected', adminNote: safeNote }),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة الطلب.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function updateHeroImage(imageUrl: string): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    if (isCloudAdmin) {
      await saveHeroImageInFirestore(imageUrl);
      if (mgmtToken) {
        void fetch('/api/admin/settings/hero-image', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ imageUrl }),
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
    const resp = await fetch('/api/admin/settings/hero-image', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ imageUrl }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      heroImageUrl?: string;
      error?: string;
    }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث صورة الواجهة الرئيسية.');
    }
    if (data.heroImageUrl) setApiHeroImageUrl(data.heroImageUrl);
  }

  async function resetHeroImage(): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    if (isCloudAdmin) {
      await saveHeroImageInFirestore(HERO_IMAGE_URL);
      if (mgmtToken) {
        void fetch('/api/admin/settings/hero-image', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mgmtToken}`,
          },
          body: JSON.stringify({ reset: true }),
        }).catch(() => {});
      }
      return;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
    const resp = await fetch('/api/admin/settings/hero-image', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ reset: true }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      heroImageUrl?: string;
      error?: string;
    }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر استعادة الصورة الافتراضية.');
    }
    setApiHeroImageUrl(data.heroImageUrl || HERO_IMAGE_URL);
  }

  async function deleteDemoItems(): Promise<number> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    if (isCloudAdmin) {
      const deletedCount = await deleteAllDemoItemsInFirestore(cloudAdminItems);
      if (mgmtToken) {
        void fetch('/api/items/demos', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mgmtToken}` },
        }).catch(() => {});
      }
      return deletedCount;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
    const resp = await fetch('/api/items/demos', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      deletedCount?: number;
      error?: string;
    }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSessionRaw(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف النماذج التجريبية.');
    }
    setApiDemosDeleted(true);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
    return data.deletedCount ?? 0;
  }

  async function submitStarRating(stars: number): Promise<void> {
    if (firebaseUser?.emailVerified) {
      void submitCloudStarRatingIfSignedIn(stars);
    }
    const resp = await fetch('/api/metrics/rate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stars }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      ratingCount?: number;
      ratingAverage?: number;
      error?: string;
    }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حفظ التقييم، يرجى المحاولة لاحقاً.');
    }
    if (typeof data.ratingCount === 'number') setApiRatingCount(data.ratingCount);
    if (typeof data.ratingAverage === 'number') setApiRatingAverage(data.ratingAverage);
    setUserRating(stars);
  }

  async function seedStarterItems(): Promise<void> {
    if (!isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    if (isCloudAdmin && firebaseUser) {
      await seedStarterItemsInFirestore(firebaseUser.uid);
      return;
    }
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
    const resp = await fetch('/api/items/seed', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تجهيز النماذج.');
    }
    setApiDemosDeleted(false);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
  }

  const value = useMemo<MojoContextValue>(
    () => ({
      mgmtSession,
      isAdmin,
      isStaff,
      isManagement,
      isCloudAdmin,
      firebaseAuthReady,
      adminAuthStatus,
      refreshAdminStatus: fetchAdminStatus,
      signInAdminWithGoogle,
      setupInitialAdminPassword,
      loginAdmin,
      checkStaffPhone,
      setupStaffPassword,
      loginStaff,
      loginStaffByName,
      staffRevokedMessage,
      clearStaffRevokedMessage: () => setStaffRevokedMessage(''),
      changeOwnPassword,
      signOutManagement: clearManagementSession,
      staffList,
      addStaffMember,
      toggleStaffActive,
      resetStaffPassword,
      deleteStaffMember,
      phoneAuthenticated,
      verifySchoolPhone,
      signOutPhone,
      items,
      adminItems,
      itemsLoading,
      myClaims,
      allClaims,
      rosterStats,
      createLostItem,
      updateItemPhotos,
      deleteLostItem,
      toggleItemVisibility,
      markItemReceivedDirectly,
      reopenLostItem,
      submitClaimRequest,
      markClaimReceived,
      rejectClaimRequest,
      heroImageUrl,
      isDefaultHeroImage,
      demosPermanentlyDeleted,
      visitCount,
      ratingCount,
      ratingAverage,
      userRating,
      submitStarRating,
      updateHeroImage,
      resetHeroImage,
      deleteDemoItems,
      seedStarterItems,
    }),
    [
      mgmtSession,
      isAdmin,
      isStaff,
      isManagement,
      isCloudAdmin,
      firebaseAuthReady,
      adminAuthStatus,
      fetchAdminStatus,
      clearManagementSession,
      staffRevokedMessage,
      staffList,
      phoneAuthenticated,
      items,
      adminItems,
      itemsLoading,
      myClaims,
      allClaims,
      rosterStats,
      heroImageUrl,
      isDefaultHeroImage,
      demosPermanentlyDeleted,
      visitCount,
      ratingCount,
      ratingAverage,
      userRating,
    ],
  );

  return <MojoContext.Provider value={value}>{children}</MojoContext.Provider>;
}

export function useMojo(): MojoContextValue {
  const ctx = useContext(MojoContext);
  if (!ctx) {
    throw new Error('useMojo must be used inside MojoProvider');
  }
  return ctx;
}
