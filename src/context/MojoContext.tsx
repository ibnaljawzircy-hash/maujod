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
  checkIsFirestoreAdmin,
  createLostItemInFirestore,
  createLostItemsBatchInFirestore,
  createStaffMemberInFirestore,
  deleteAllDemoItemsInFirestore,
  deleteLostItemInFirestore,
  deleteStaffMemberInFirestore,
  incrementCloudVisitIfSignedIn,
  markLostItemReceivedInFirestore,
  normalizeStaffEmail,
  reopenLostItemInFirestore,
  resolveClaimInFirestore,
  saveHeroImageInFirestore,
  seedStarterItemsInFirestore,
  submitCloudStarRatingIfSignedIn,
  subscribeAllClaimsForAdmin,
  subscribeAllLostItemsForAdmin,
  subscribeOwnStaffStatus,
  subscribePublicLostItems,
  subscribePublicSiteSettings,
  subscribeStaffMembersForAdmin,
  updateLostItemCategoryInFirestore,
  updateLostItemPhotosInFirestore,
  updateLostItemVisibilityInFirestore,
  updateStaffActiveInFirestore,
  type CloudSiteSettings,
} from '../services/firestoreService';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  CATEGORY_LABELS,
  getItemImages,
  HERO_IMAGE_URL,
  type AdminClaimRecord,
  type ItemCategory,
  type LostItem,
  type ManagementSession,
  type RosterStats,
  type StaffMember,
  type StudentClaimSummary,
} from '../types';
import { FIELD_LIMITS, sanitizeText } from '../utils/validation';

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
  // Firebase Google Management Auth (Admin + Authorized Google Team Members)
  authReady: boolean;
  mgmtSession: ManagementSession | null;
  isAdmin: boolean;
  isStaff: boolean;
  isManagement: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutManagement: () => Promise<void>;
  staffRevokedMessage: string;
  clearStaffRevokedMessage: () => void;

  // Admin-only Team Account Management (Permanent Firestore)
  staffList: StaffMember[];
  addStaffMember: (input: { name: string; email: string }) => Promise<void>;
  toggleStaffActive: (emailId: string, active: boolean) => Promise<void>;
  deleteStaffMember: (emailId: string) => Promise<void>;

  // Student / Parent Phone Session (Zero PII, 256-student roster)
  phoneAuthenticated: boolean;
  verifySchoolPhone: (digitsAfter966: string) => Promise<void>;
  signOutPhone: () => void;

  // Permanent Firestore Catalog & Claims (Full permissions for both Admin and Active Team)
  items: LostItem[];
  adminItems: LostItem[];
  itemsLoading: boolean;
  myClaims: StudentClaimSummary[];
  allClaims: AdminClaimRecord[];
  rosterStats: RosterStats | null;
  createLostItem: (input: CreateItemInput) => Promise<LostItem>;
  createLostItemsBatch: (inputs: CreateItemInput[]) => Promise<LostItem[]>;
  updateItemCategory: (item: LostItem, category: ItemCategory) => Promise<void>;
  updateItemPhotos: (item: LostItem, images: string[]) => Promise<void>;
  deleteLostItem: (itemId: string) => Promise<void>;
  toggleItemVisibility: (itemId: string, hidden: boolean) => Promise<void>;
  markItemReceivedDirectly: (item: LostItem, recipientLabel: string) => Promise<void>;
  reopenLostItem: (item: LostItem) => Promise<void>;
  submitClaimRequest: (input: SubmitClaimInput) => Promise<StudentClaimSummary>;
  markClaimReceived: (claim: AdminClaimRecord, adminNote: string) => Promise<void>;
  rejectClaimRequest: (claim: AdminClaimRecord, adminNote: string) => Promise<void>;

  // Site Settings, Metrics & Demo Management (Permanent Firestore)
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
    throw new Error('تعذر الاتصال بخادم المنصة. يرجى إعادة المحاولة.');
  }
}

function computeAvg(sum: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((sum / count) * 10) / 10;
}

function translateFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (code === 'auth/popup-blocked') {
    return 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة وإعادة المحاولة.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return `النطاق الحالي (${host}) غير مضاف ضمن النطاقات المصرح بها (Authorized domains) في Firebase Authentication. أضفه من لوحة Firebase ثم أعد المحاولة.`;
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخوادم Google. يرجى التحقق من اتصال الإنترنت.';
  }
  return err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.';
}

function extractFriendlyFirestoreError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message || '';
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'لا تملك صلاحية كافية لتنفيذ هذا الإجراء في قاعدة البيانات. تأكد من الدخول بحساب الإدارة أو حساب فريق عمل مفعّل.';
  }
  if (raw.includes('Quota exceeded')) {
    return 'تم بلوغ الحد اليومي المجاني لقاعدة البيانات. سيُعاد تفعيل الحصة تلقائياً غداً.';
  }
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error?.includes('Missing or insufficient permissions')) {
        return 'لا تملك صلاحية كافية لتنفيذ هذا الإجراء في قاعدة البيانات.';
      }
      if (parsed.error) return parsed.error;
    } catch {
      // fall through
    }
  }
  return raw || fallback;
}

export function MojoProvider({ children }: { children: React.ReactNode }) {
  // Firebase Google Auth state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [mgmtSession, setMgmtSession] = useState<ManagementSession | null>(null);
  const [staffRevokedMessage, setStaffRevokedMessage] = useState('');

  // Permanent Cloud Firestore state (Single Source of Truth)
  const [cloudPublicItems, setCloudPublicItems] = useState<LostItem[]>([]);
  const [cloudAdminItems, setCloudAdminItems] = useState<LostItem[]>([]);
  const [cloudClaims, setCloudClaims] = useState<AdminClaimRecord[]>([]);
  const [cloudSettings, setCloudSettings] = useState<CloudSiteSettings | null>(null);
  const [cloudPublicLoaded, setCloudPublicLoaded] = useState(false);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);

  // Student / Parent Phone Session (strictly in React memory, never localStorage)
  const [phoneToken, setPhoneToken] = useState<string | null>(null);
  const [myClaims, setMyClaims] = useState<StudentClaimSummary[]>([]);
  const [rosterStats, setRosterStats] = useState<RosterStats | null>(null);

  // Best-effort aggregate metric fallbacks for anonymous visitors
  const [apiVisitCount, setApiVisitCount] = useState<number>(0);
  const [apiRatingCount, setApiRatingCount] = useState<number>(0);
  const [apiRatingAverage, setApiRatingAverage] = useState<number>(0);
  const [userRating, setUserRating] = useState<number | null>(null);

  const visitRecordedRef = useRef(false);
  const cloudVisitSyncedRef = useRef(false);

  const isAdmin = mgmtSession?.role === 'admin';
  const isStaff = mgmtSession?.role === 'staff';
  const isManagement = Boolean(mgmtSession && firebaseUser);
  const phoneAuthenticated = Boolean(phoneToken);

  const items = cloudPublicItems;
  const adminItems = isManagement ? cloudAdminItems : cloudPublicItems;
  const itemsLoading = !cloudPublicLoaded;

  const heroImageUrl = cloudSettings?.heroImageUrl || HERO_IMAGE_URL;
  const isDefaultHeroImage = heroImageUrl === HERO_IMAGE_URL;
  const demosPermanentlyDeleted = cloudSettings?.demosPermanentlyDeleted === true;
  const visitCount = Math.max(cloudSettings?.visitCount ?? 0, apiVisitCount);
  const ratingCount = Math.max(cloudSettings?.ratingCount ?? 0, apiRatingCount);
  const ratingAverage =
    cloudSettings && cloudSettings.ratingCount >= apiRatingCount && cloudSettings.ratingCount > 0
      ? computeAvg(cloudSettings.ratingSum, cloudSettings.ratingCount)
      : apiRatingAverage;

  // ---------------------------------------------------------------------------
  // 1. FIREBASE AUTH READINESS GATE + LIVE RBAC ROLE RESOLUTION
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let activeRoleUnsub: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (activeRoleUnsub) {
        activeRoleUnsub();
        activeRoleUnsub = null;
      }

      if (!user) {
        if (!cancelled) {
          setFirebaseUser(null);
          setMgmtSession(null);
          setCloudAdminItems([]);
          setCloudClaims([]);
          setStaffList([]);
          setAuthReady(true);
        }
        return;
      }

      setFirebaseUser(user);

      if (!user.email || !user.emailVerified) {
        if (!cancelled) {
          setMgmtSession(null);
          setStaffRevokedMessage('يجب استخدام حساب Google موثّق بالبريد الإلكتروني للدخول إلى الإدارة.');
          setAuthReady(true);
        }
        void signOut(auth);
        return;
      }

      const email = normalizeStaffEmail(user.email);

      if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
        if (!cancelled) {
          setMgmtSession({
            role: 'admin',
            id: user.uid,
            name: user.displayName || 'إدارة المدرسة',
            identifier: email,
          });
          setStaffRevokedMessage('');
          setAuthReady(true);
        }
        return;
      }

      const isExtraAdmin = await checkIsFirestoreAdmin(user.uid);
      if (cancelled) return;

      if (isExtraAdmin) {
        setMgmtSession({
          role: 'admin',
          id: user.uid,
          name: user.displayName || 'إدارة المدرسة',
          identifier: email,
        });
        setStaffRevokedMessage('');
        setAuthReady(true);
        return;
      }

      // Live subscription to the user's own staffMembers/{email} document
      activeRoleUnsub = subscribeOwnStaffStatus(
        email,
        (member) => {
          if (cancelled) return;
          if (member && member.active) {
            setMgmtSession({
              role: 'staff',
              id: member.email,
              name: member.name || user.displayName || 'فريق العمل',
              identifier: member.email,
            });
            setStaffRevokedMessage('');
            setAuthReady(true);
          } else {
            setMgmtSession(null);
            setCloudAdminItems([]);
            setCloudClaims([]);
            setStaffList([]);
            setStaffRevokedMessage(
              member && !member.active
                ? 'تم إيقاف صلاحية حساب فريق العمل مؤقتاً من قبل إدارة المدرسة.'
                : `الحساب (${email}) غير مصرح له بالدخول للوحة الإدارة. يرجى استخدام حساب إدارة المدرسة أو طلب إضافة بريدك من الإدارة.`,
            );
            setAuthReady(true);
            void signOut(auth);
          }
        },
        () => {
          if (cancelled) return;
          setMgmtSession(null);
          setStaffRevokedMessage(
            `الحساب (${email}) غير مصرح له بالدخول للوحة الإدارة. يرجى استخدام حساب إدارة المدرسة أو طلب إضافة بريدك من الإدارة.`,
          );
          setAuthReady(true);
          void signOut(auth);
        },
      );
    });

    return () => {
      cancelled = true;
      if (activeRoleUnsub) activeRoleUnsub();
      unsubAuth();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 2. PUBLIC FIRESTORE SUBSCRIPTIONS (ALWAYS LIVE)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const unsubItems = subscribePublicLostItems(
      (docs) => {
        setCloudPublicItems(docs);
        setCloudPublicLoaded(true);
      },
      () => {
        setCloudPublicLoaded(true);
      },
    );

    const unsubSettings = subscribePublicSiteSettings(
      (settings) => {
        setCloudSettings(settings);
      },
      () => {
        // Keep defaults if settings doc not yet initialized
      },
    );

    return () => {
      unsubItems();
      unsubSettings();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 3. AUTHENTICATED MANAGEMENT FIRESTORE SUBSCRIPTIONS (ADMIN + ACTIVE STAFF)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!authReady || !isManagement) {
      setCloudAdminItems([]);
      setCloudClaims([]);
      return;
    }

    const unsubAllItems = subscribeAllLostItemsForAdmin(
      (docs) => setCloudAdminItems(docs),
      () => {
        // Ignore transient disconnect
      },
    );

    const unsubClaims = subscribeAllClaimsForAdmin(
      (docs) => setCloudClaims(docs),
      () => {
        // Ignore transient disconnect
      },
    );

    return () => {
      unsubAllItems();
      unsubClaims();
    };
  }, [authReady, isManagement]);

  useEffect(() => {
    if (!authReady || !isAdmin) {
      setStaffList([]);
      return;
    }

    const unsubStaff = subscribeStaffMembersForAdmin(
      (members) => setStaffList(members),
      () => {
        // Ignore transient disconnect
      },
    );

    return () => {
      unsubStaff();
    };
  }, [authReady, isAdmin]);

  // Best-effort cloud visit increment when signed in with Google
  useEffect(() => {
    if (!firebaseUser || cloudVisitSyncedRef.current) return;
    cloudVisitSyncedRef.current = true;
    void incrementCloudVisitIfSignedIn();
  }, [firebaseUser]);

  // Non-PII roster count + aggregate visit counter fallback
  useEffect(() => {
    fetch('/api/roster/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { rosterStats?: RosterStats } | null) => {
        if (data?.rosterStats) setRosterStats(data.rosterStats);
      })
      .catch(() => {
        // non-blocking
      });

    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            visitCount?: number;
            ratingCount?: number;
            ratingAverage?: number;
          } | null,
        ) => {
          if (!data) return;
          if (typeof data.visitCount === 'number') setApiVisitCount(data.visitCount);
          if (typeof data.ratingCount === 'number') setApiRatingCount(data.ratingCount);
          if (typeof data.ratingAverage === 'number') setApiRatingAverage(data.ratingAverage);
        },
      )
      .catch(() => {
        // non-blocking
      });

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
          // non-blocking
        });
    }
  }, []);

  // ---------------------------------------------------------------------------
  // 4. STUDENT / PARENT PHONE SESSION (256-STUDENT ROSTER)
  // ---------------------------------------------------------------------------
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

  useEffect(() => {
    if (!phoneToken) {
      setMyClaims([]);
      return;
    }
    void fetchMyClaims(phoneToken);
  }, [phoneToken, fetchMyClaims]);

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

  // ---------------------------------------------------------------------------
  // 5. GOOGLE SIGN-IN & SIGN-OUT FOR MANAGEMENT (ADMIN & ACTIVE TEAM)
  // ---------------------------------------------------------------------------
  async function signInWithGoogle(): Promise<void> {
    setStaffRevokedMessage('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }

  async function signOutManagement(): Promise<void> {
    setStaffRevokedMessage('');
    await signOut(auth);
    setMgmtSession(null);
    setCloudAdminItems([]);
    setCloudClaims([]);
    setStaffList([]);
  }

  // ---------------------------------------------------------------------------
  // 6. ADMIN-ONLY TEAM ACCOUNT MANAGEMENT (PERMANENT FIRESTORE)
  // ---------------------------------------------------------------------------
  async function addStaffMember(input: { name: string; email: string }): Promise<void> {
    if (!isAdmin) {
      throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
    }
    try {
      await createStaffMemberInFirestore(input);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر إضافة حساب عضو فريق العمل.'));
    }
  }

  async function toggleStaffActive(emailId: string, active: boolean): Promise<void> {
    if (!isAdmin) {
      throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
    }
    try {
      await updateStaffActiveInFirestore(emailId, active);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تحديث حالة الصلاحية.'));
    }
  }

  async function deleteStaffMember(emailId: string): Promise<void> {
    if (!isAdmin) {
      throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
    }
    try {
      await deleteStaffMemberInFirestore(emailId);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حذف الحساب.'));
    }
  }

  // ---------------------------------------------------------------------------
  // 7. FULL OPERATIONAL MUTATIONS (DIRECT PERMANENT FIRESTORE WRITES)
  // ---------------------------------------------------------------------------
  async function createLostItem(input: CreateItemInput): Promise<LostItem> {
    if (!isManagement || !mgmtSession || !firebaseUser) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }

    const gallery = getItemImages({
      imageUrl: input.imageUrl,
      images: input.images,
    });
    const primaryImage = gallery[0] ?? input.imageUrl.trim();

    try {
      return await createLostItemInFirestore({
        title: sanitizeText(input.title, FIELD_LIMITS.title.max),
        category: input.category,
        description: sanitizeText(input.description, FIELD_LIMITS.description.max),
        foundLocation: sanitizeText(input.foundLocation, FIELD_LIMITS.foundLocation.max) || 'داخل المدرسة',
        foundDate: input.foundDate.trim(),
        referenceCode: input.referenceCode.trim().toUpperCase(),
        imageUrl: primaryImage,
        images: gallery,
        createdByUid: firebaseUser.uid,
        createdByLabel: isAdmin ? 'إدارة المدرسة' : mgmtSession.name,
      });
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حفظ القطعة في قاعدة البيانات.'));
    }
  }

  async function createLostItemsBatch(inputs: CreateItemInput[]): Promise<LostItem[]> {
    if (!isManagement || !mgmtSession || !firebaseUser) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    if (inputs.length === 0) {
      throw new Error('يرجى إضافة صنف واحد على الأقل قبل النشر.');
    }
    if (inputs.length > 10) {
      throw new Error('الحد الأقصى للرفع الجماعي في المرة الواحدة هو 10 أصناف.');
    }

    const createdByLabel = isAdmin ? 'إدارة المدرسة' : mgmtSession.name;
    const prepared = inputs.map((input) => {
      const gallery = getItemImages({
        imageUrl: input.imageUrl,
        images: input.images,
      });
      const primaryImage = gallery[0] ?? input.imageUrl.trim();
      return {
        title: sanitizeText(input.title, FIELD_LIMITS.title.max),
        category: input.category,
        description: sanitizeText(input.description, FIELD_LIMITS.description.max),
        foundLocation:
          sanitizeText(input.foundLocation, FIELD_LIMITS.foundLocation.max) || 'داخل المدرسة',
        foundDate: input.foundDate.trim(),
        referenceCode: input.referenceCode.trim().toUpperCase(),
        imageUrl: primaryImage,
        images: gallery,
        createdByUid: firebaseUser.uid,
        createdByLabel,
      };
    });

    try {
      return await createLostItemsBatchInFirestore(prepared);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حفظ الأصناف في قاعدة البيانات.'));
    }
  }

  async function updateItemCategory(item: LostItem, nextCategory: ItemCategory): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    if (item.category === nextCategory) return;
    const isCategoryTitle = Object.values(CATEGORY_LABELS).includes(item.title.trim());
    const nextTitle = isCategoryTitle ? CATEGORY_LABELS[nextCategory] : undefined;
    try {
      await updateLostItemCategoryInFirestore(item.id, nextCategory, nextTitle);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تحديث تصنيف القطعة في قاعدة البيانات.'));
    }
  }

  async function updateItemPhotos(item: LostItem, images: string[]): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    const cleaned = images.map((u) => u.trim()).filter(Boolean).slice(0, 4);
    try {
      await updateLostItemPhotosInFirestore(item.id, cleaned);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تحديث صور القطعة في قاعدة البيانات.'));
    }
  }

  async function deleteLostItem(itemId: string): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    try {
      await deleteLostItemInFirestore(itemId);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حذف القطعة من قاعدة البيانات.'));
    }
  }

  async function toggleItemVisibility(itemId: string, hidden: boolean): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    try {
      await updateLostItemVisibilityInFirestore(itemId, hidden);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تحديث حالة إظهار القطعة.'));
    }
  }

  async function markItemReceivedDirectly(
    item: LostItem,
    recipientLabel: string,
  ): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    const safeRecipient =
      sanitizeText(recipientLabel, FIELD_LIMITS.handedOverTo.max) || 'ولي الأمر';
    try {
      await markLostItemReceivedInFirestore(item.id, safeRecipient);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تسجيل التسليم في قاعدة البيانات.'));
    }
  }

  async function reopenLostItem(item: LostItem): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول بحساب Google المعتمد أولاً.');
    }
    try {
      await reopenLostItemInFirestore(item.id);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر إعادة إتاحة القطعة.'));
    }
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
        itemTitle: input.item.title,
        itemReferenceCode: input.item.referenceCode,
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

    await fetchMyClaims(phoneToken);
    return data.claim;
  }

  async function markClaimReceived(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'تم التحقق وتسليم القطعة بنجاح.';
    try {
      await resolveClaimInFirestore({
        claim,
        status: 'received',
        adminNote: safeNote,
      });
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر اعتماد التسليم في قاعدة البيانات.'));
    }
  }

  async function rejectClaimRequest(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'لم تتطابق البيانات، تم إعادة إتاحة القطعة في المنصة.';
    try {
      await resolveClaimInFirestore({
        claim,
        status: 'rejected',
        adminNote: safeNote,
      });
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تحديث حالة الطلب.'));
    }
  }

  async function updateHeroImage(imageUrl: string): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    try {
      await saveHeroImageInFirestore(imageUrl);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حفظ صورة الواجهة الرئيسية في قاعدة البيانات.'));
    }
  }

  async function resetHeroImage(): Promise<void> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    try {
      await saveHeroImageInFirestore(HERO_IMAGE_URL);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر استعادة الصورة الافتراضية.'));
    }
  }

  async function deleteDemoItems(): Promise<number> {
    if (!isManagement) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    try {
      return await deleteAllDemoItemsInFirestore(adminItems);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر حذف النماذج التجريبية.'));
    }
  }

  async function seedStarterItems(): Promise<void> {
    if (!isManagement || !firebaseUser) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    try {
      await seedStarterItemsInFirestore(firebaseUser.uid);
    } catch (err) {
      throw new Error(extractFriendlyFirestoreError(err, 'تعذر تجهيز النماذج الأولية.'));
    }
  }

  async function submitStarRating(stars: number): Promise<void> {
    if (firebaseUser) {
      await submitCloudStarRatingIfSignedIn(stars);
    }
    try {
      const resp = await fetch('/api/metrics/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars }),
      });
      if (resp.ok) {
        const data = await parseJsonResponse<{
          ok?: boolean;
          ratingCount?: number;
          ratingAverage?: number;
        }>(resp);
        if (typeof data.ratingCount === 'number') setApiRatingCount(data.ratingCount);
        if (typeof data.ratingAverage === 'number') setApiRatingAverage(data.ratingAverage);
      }
    } catch {
      // non-blocking
    }
    setUserRating(stars);
  }

  const value = useMemo<MojoContextValue>(
    () => ({
      authReady,
      mgmtSession,
      isAdmin,
      isStaff,
      isManagement,
      signInWithGoogle,
      signOutManagement,
      staffRevokedMessage,
      clearStaffRevokedMessage: () => setStaffRevokedMessage(''),
      staffList,
      addStaffMember,
      toggleStaffActive,
      deleteStaffMember,
      phoneAuthenticated,
      verifySchoolPhone,
      signOutPhone,
      items,
      adminItems,
      itemsLoading,
      myClaims,
      allClaims: cloudClaims,
      rosterStats,
      createLostItem,
      createLostItemsBatch,
      updateItemCategory,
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
      authReady,
      mgmtSession,
      isAdmin,
      isStaff,
      isManagement,
      staffRevokedMessage,
      staffList,
      phoneAuthenticated,
      items,
      adminItems,
      itemsLoading,
      myClaims,
      cloudClaims,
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

export function useMojo() {
  const ctx = useContext(MojoContext);
  if (!ctx) throw new Error('useMojo must be used inside MojoProvider');
  return ctx;
}
