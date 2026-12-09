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
  subscribePublicLostItems,
  subscribePublicSiteSettings,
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
  // Management (Passcode-only Admin + Full-Permission Team Accounts)
  mgmtSession: ManagementSession | null;
  isAdmin: boolean;
  isStaff: boolean;
  isManagement: boolean;
  adminAuthStatus: AdminAuthStatus | null;
  refreshAdminStatus: () => Promise<void>;
  setupInitialAdminPassword: (password: string) => Promise<void>;
  loginAdmin: (password: string) => Promise<void>;
  loginStaffByName: (studentName: string, password: string) => Promise<void>;
  staffRevokedMessage: string;
  clearStaffRevokedMessage: () => void;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutManagement: () => void;

  // Admin-only Team Account Management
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

  // Catalog & Claims (Full permissions for both Admin and Active Team)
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

  // Site Settings, Metrics & Demo Management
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
  const [mgmtSession, setMgmtSession] = useState<ManagementSession | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);

  // Read-only Cloud Firestore public catalog & settings (keeps any existing cloud records visible)
  const [cloudPublicItems, setCloudPublicItems] = useState<LostItem[]>([]);
  const [cloudSettings, setCloudSettings] = useState<CloudSiteSettings | null>(null);
  const [cloudPublicLoaded, setCloudPublicLoaded] = useState(false);

  // Server API state (items, multi-photos, claims, team accounts, settings)
  const [apiItems, setApiItems] = useState<LostItem[]>([]);
  const [apiAdminItems, setApiAdminItems] = useState<LostItem[]>([]);
  const [allClaims, setAllClaims] = useState<AdminClaimRecord[]>([]);
  const [apiLoading, setApiLoading] = useState(true);
  const [myClaims, setMyClaims] = useState<StudentClaimSummary[]>([]);
  const [rosterStats, setRosterStats] = useState<RosterStats | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffRevokedMessage, setStaffRevokedMessage] = useState('');

  const [apiHeroImageUrl, setApiHeroImageUrl] = useState<string>(HERO_IMAGE_URL);
  const [apiDemosDeleted, setApiDemosDeleted] = useState<boolean>(false);
  const [apiVisitCount, setApiVisitCount] = useState<number>(0);
  const [apiRatingCount, setApiRatingCount] = useState<number>(0);
  const [apiRatingAverage, setApiRatingAverage] = useState<number>(0);
  const [userRating, setUserRating] = useState<number | null>(null);

  const visitRecordedRef = useRef(false);

  const isAdmin = mgmtSession?.role === 'admin';
  const isStaff = mgmtSession?.role === 'staff';
  const isManagement = Boolean(mgmtSession && mgmtToken);
  const phoneAuthenticated = Boolean(phoneToken);

  const excludeApiDemos =
    (cloudSettings !== null && cloudSettings.demosPermanentlyDeleted) ||
    apiDemosDeleted ||
    cloudPublicItems.length > 0;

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
      mergeLostItemLists(cloudPublicItems, apiAdminItems, {
        excludeApiDemos,
        publicOnly: false,
      }),
    [cloudPublicItems, apiAdminItems, excludeApiDemos],
  );

  const itemsLoading = !cloudPublicLoaded && apiLoading;

  const heroImageUrl =
    apiHeroImageUrl && apiHeroImageUrl !== HERO_IMAGE_URL
      ? apiHeroImageUrl
      : cloudSettings?.heroImageUrl || apiHeroImageUrl || HERO_IMAGE_URL;
  const isDefaultHeroImage = heroImageUrl === HERO_IMAGE_URL;
  const demosPermanentlyDeleted =
    apiDemosDeleted || (cloudSettings !== null && cloudSettings.demosPermanentlyDeleted);
  const visitCount = Math.max(cloudSettings?.visitCount ?? 0, apiVisitCount);
  const ratingCount = Math.max(cloudSettings?.ratingCount ?? 0, apiRatingCount);
  const ratingAverage =
    cloudSettings && cloudSettings.ratingCount >= apiRatingCount && cloudSettings.ratingCount > 0
      ? computeAvg(cloudSettings.ratingSum, cloudSettings.ratingCount)
      : apiRatingAverage;

  const clearManagementSession = useCallback(() => {
    setMgmtToken(null);
    setMgmtSession(null);
    setAllClaims([]);
    setApiAdminItems([]);
    setRosterStats(null);
    setStaffList([]);
  }, []);

  // ---------------------------------------------------------------------------
  // READ-ONLY PUBLIC CLOUD CATALOG SUBSCRIPTION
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
        // Keep server API settings fallback active
      },
    );

    return () => {
      unsubItems();
      unsubSettings();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // SERVER API FETCHERS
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
        setupRequired?: boolean;
        envManaged?: boolean;
      }>(resp);
      setAdminAuthStatus({
        setupRequired: Boolean(data.setupRequired),
        envManaged: Boolean(data.envManaged),
      });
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
          setMgmtSession(null);
          return;
        }
        if (claimsResp.ok) {
          const data = (await claimsResp.json()) as {
            claims?: AdminClaimRecord[];
            rosterStats?: RosterStats;
          };
          setAllClaims(data.claims ?? []);
          if (data.rosterStats) setRosterStats(data.rosterStats);
        }
        if (itemsResp.ok) {
          const itemsData = (await itemsResp.json()) as { items?: LostItem[] };
          if (Array.isArray(itemsData.items)) {
            setApiAdminItems(itemsData.items);
          }
        }

        if (role === 'admin') {
          const staffResp = await fetch('/api/admin/staff', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (staffResp.ok) {
            const staffData = (await staffResp.json()) as { staff?: StaffMember[] };
            setStaffList(staffData.staff ?? []);
          }
        }
      } catch {
        // ignore transient network error
      }
    },
    [],
  );

  // Initial load + visit counter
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

  useEffect(() => {
    if (!phoneToken) {
      setMyClaims([]);
      return;
    }
    void fetchMyClaims(phoneToken);
  }, [phoneToken, fetchMyClaims]);

  useEffect(() => {
    if (!mgmtToken || !mgmtSession) return;
    void fetchManagementData(mgmtToken, mgmtSession.role);
  }, [mgmtToken, mgmtSession, fetchManagementData]);

  // Live permission enforcement: verify active team session every 15s
  useEffect(() => {
    if (!mgmtToken || mgmtSession?.role !== 'staff') return;
    const timer = window.setInterval(async () => {
      try {
        const resp = await fetch('/api/mgmt/session', {
          headers: { Authorization: `Bearer ${mgmtToken}` },
          cache: 'no-store',
        });
        if (resp.status === 401) {
          setMgmtToken(null);
          setMgmtSession(null);
          setStaffRevokedMessage(
            'تم إيقاف صلاحية حساب فريق العمل أو تحديث الرقم السري من قبل الإدارة.',
          );
        }
      } catch {
        // Ignore transient network drop
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [mgmtToken, mgmtSession]);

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
  // ADMIN (PASSCODE ONLY) & TEAM AUTH
  // =========================================================================
  async function setupInitialAdminPassword(password: string): Promise<void> {
    const resp = await fetch('/api/auth/admin/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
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
        setupRequired: false,
        envManaged: prev?.envManaged ?? false,
      }));
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'تعذر تفعيل الرقم السري للإدارة.');
    }
    setMgmtToken(data.token);
    setMgmtSession(data.session);
    void fetchAdminStatus();
  }

  async function loginAdmin(password: string): Promise<void> {
    const resp = await fetch('/api/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await parseJsonResponse<{
      ok?: boolean;
      token?: string;
      session?: ManagementSession;
      error?: string;
      setupRequired?: boolean;
    }>(resp);
    if (data.setupRequired) {
      setAdminAuthStatus({
        setupRequired: true,
        envManaged: false,
      });
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'الرقم السري غير صحيح.');
    }
    setMgmtToken(data.token);
    setMgmtSession(data.session);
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
    setMgmtSession(data.session);
  }

  async function changeOwnPassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    if (!mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.token) {
      throw new Error(data.error || 'تعذر تغيير الرقم السري.');
    }
    setMgmtToken(data.token);
  }

  // =========================================================================
  // ADMIN-ONLY LIVE TEAM MANAGEMENT
  // =========================================================================
  async function addStaffMember(input: {
    name: string;
    password: string;
    digitsAfter966?: string;
  }): Promise<void> {
    if (!isAdmin || !mgmtToken) {
      throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
    }
    const cleanName = sanitizeText(input.name, 100);
    if (cleanName.length < 2) {
      throw new Error('يرجى إدخال اسم الطالب (حرفين على الأقل).');
    }
    if (!input.password || input.password.trim().length < 4) {
      throw new Error('يرجى إدخال رقم سري يتكون من 4 خانات على الأقل.');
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر إضافة حساب الطالب لفريق العمل.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function toggleStaffActive(id: string, active: boolean): Promise<void> {
    if (!isAdmin || !mgmtToken) throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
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
    if (!isAdmin || !mgmtToken) throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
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
    if (!isAdmin || !mgmtToken) throw new Error('هذه الصلاحية مخصصة لحساب الإدارة فقط.');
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
  // FULL OPERATIONAL MUTATIONS (BOTH ADMIN AND ACTIVE TEAM ACCOUNTS)
  // =========================================================================
  async function createLostItem(input: CreateItemInput): Promise<LostItem> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const gallery = getItemImages({
      imageUrl: input.imageUrl,
      images: input.images,
    });
    const primaryImage = gallery[0] ?? input.imageUrl.trim();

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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة، يرجى الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.item) {
      throw new Error(data.error || 'تعذر حفظ القطعة المفقودة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    return data.item;
  }

  async function updateItemPhotos(item: LostItem, images: string[]): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }

    const cleaned = images.map((u) => u.trim()).filter(Boolean).slice(0, 4);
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث صور القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function deleteLostItem(itemId: string): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (resp.status === 401) {
      setMgmtToken(null);
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function toggleItemVisibility(itemId: string, hidden: boolean): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const targetItem = adminItems.find((i) => i.id === itemId);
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
      setMgmtSession(null);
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
    if (!isManagement || !mgmtSession || !mgmtToken) {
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تسجيل التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function reopenLostItem(item: LostItem): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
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
      setMgmtSession(null);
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
    if (mgmtToken && mgmtSession) {
      void fetchManagementData(mgmtToken, mgmtSession.role);
    }
    return data.claim;
  }

  async function markClaimReceived(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'تم التحقق وتسليم القطعة بنجاح.';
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر اعتماد التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function rejectClaimRequest(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة.');
    }
    const safeNote =
      sanitizeText(adminNote, FIELD_LIMITS.adminNote.max) ||
      'لم تتطابق البيانات، تم إعادة إتاحة القطعة في المنصة.';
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة الطلب.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function updateHeroImage(imageUrl: string): Promise<void> {
    if (!isManagement || !mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث صورة الواجهة الرئيسية.');
    }
    if (data.heroImageUrl) setApiHeroImageUrl(data.heroImageUrl);
  }

  async function resetHeroImage(): Promise<void> {
    if (!isManagement || !mgmtToken) throw new Error('يرجى تسجيل الدخول أولاً.');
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر استعادة الصورة الافتراضية.');
    }
    setApiHeroImageUrl(data.heroImageUrl || HERO_IMAGE_URL);
  }

  async function deleteDemoItems(): Promise<number> {
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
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
      setMgmtSession(null);
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف النماذج التجريبية.');
    }
    setApiDemosDeleted(true);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    return data.deletedCount ?? 0;
  }

  async function submitStarRating(stars: number): Promise<void> {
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
    if (!isManagement || !mgmtSession || !mgmtToken) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    const resp = await fetch('/api/items/seed', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string }>(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تجهيز النماذج.');
    }
    setApiDemosDeleted(false);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  const value = useMemo<MojoContextValue>(
    () => ({
      mgmtSession,
      isAdmin,
      isStaff,
      isManagement,
      adminAuthStatus,
      refreshAdminStatus: fetchAdminStatus,
      setupInitialAdminPassword,
      loginAdmin,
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
      adminAuthStatus,
      fetchAdminStatus,
      staffRevokedMessage,
      clearManagementSession,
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

export function useMojo() {
  const ctx = useContext(MojoContext);
  if (!ctx) throw new Error('useMojo must be used inside MojoProvider');
  return ctx;
}
