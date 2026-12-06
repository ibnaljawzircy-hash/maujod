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
}

interface SubmitClaimInput {
  item: LostItem;
  verificationNote: string;
}

interface MojoContextValue {
  // Management (Admin + Delegated Staff)
  mgmtSession: ManagementSession | null;
  isAdmin: boolean;
  isStaff: boolean;
  isManagement: boolean;
  adminAuthStatus: AdminAuthStatus | null;
  refreshAdminStatus: () => Promise<void>;
  setupInitialAdminPassword: (email: string, password: string) => Promise<void>;
  loginAdmin: (email: string, password: string) => Promise<void>;
  checkStaffPhone: (digitsAfter966: string) => Promise<'setup_required' | 'password_required'>;
  setupStaffPassword: (digitsAfter966: string, password: string) => Promise<void>;
  loginStaff: (digitsAfter966: string, password: string) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutManagement: () => void;

  // Admin-only Staff Team Management
  staffList: StaffMember[];
  addStaffMember: (input: {
    name: string;
    digitsAfter966: string;
    initialPassword?: string;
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

export function MojoProvider({ children }: { children: React.ReactNode }) {
  // Strictly held in React state memory (never localStorage or sessionStorage)
  const [phoneToken, setPhoneToken] = useState<string | null>(null);
  const [mgmtToken, setMgmtToken] = useState<string | null>(null);
  const [mgmtSession, setMgmtSession] = useState<ManagementSession | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);

  const [items, setItems] = useState<LostItem[]>([]);
  const [adminItems, setAdminItems] = useState<LostItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [myClaims, setMyClaims] = useState<StudentClaimSummary[]>([]);
  const [allClaims, setAllClaims] = useState<AdminClaimRecord[]>([]);
  const [rosterStats, setRosterStats] = useState<RosterStats | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [heroImageUrl, setHeroImageUrl] = useState<string>(HERO_IMAGE_URL);
  const [isDefaultHeroImage, setIsDefaultHeroImage] = useState<boolean>(true);
  const [demosPermanentlyDeleted, setDemosPermanentlyDeleted] = useState<boolean>(false);
  const [visitCount, setVisitCount] = useState<number>(0);
  const [ratingCount, setRatingCount] = useState<number>(0);
  const [ratingAverage, setRatingAverage] = useState<number>(0);
  const [userRating, setUserRating] = useState<number | null>(null);
  const visitRecordedRef = useRef(false);

  const isAdmin = mgmtSession?.role === 'admin';
  const isStaff = mgmtSession?.role === 'staff';
  const isManagement = Boolean(mgmtSession && mgmtToken);
  const phoneAuthenticated = Boolean(phoneToken);

  const clearManagementSession = useCallback(() => {
    setMgmtToken(null);
    setMgmtSession(null);
    setAllClaims([]);
    setAdminItems([]);
    setRosterStats(null);
    setStaffList([]);
  }, []);

  const fetchItems = useCallback(async () => {
    try {
      const resp = await fetch('/api/items');
      if (!resp.ok) return;
      const data = (await resp.json()) as { items?: LostItem[] };
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
    } finally {
      setItemsLoading(false);
    }
  }, []);

  const fetchSiteSettings = useCallback(async () => {
    try {
      const resp = await fetch('/api/settings');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        heroImageUrl?: string;
        isDefaultHeroImage?: boolean;
        demosPermanentlyDeleted?: boolean;
        visitCount?: number;
        ratingCount?: number;
        ratingAverage?: number;
      };
      if (typeof data.heroImageUrl === 'string' && data.heroImageUrl.trim()) {
        setHeroImageUrl(data.heroImageUrl);
      }
      if (typeof data.isDefaultHeroImage === 'boolean') {
        setIsDefaultHeroImage(data.isDefaultHeroImage);
      }
      if (typeof data.demosPermanentlyDeleted === 'boolean') {
        setDemosPermanentlyDeleted(data.demosPermanentlyDeleted);
      }
      if (typeof data.visitCount === 'number') {
        setVisitCount(data.visitCount);
      }
      if (typeof data.ratingCount === 'number') {
        setRatingCount(data.ratingCount);
      }
      if (typeof data.ratingAverage === 'number') {
        setRatingAverage(data.ratingAverage);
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
          clearManagementSession();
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
            setAdminItems(itemsData.items);
          }
        }

        if (role === 'admin') {
          const staffResp = await fetch('/api/admin/staff', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (staffResp.status === 401) {
            clearManagementSession();
            return;
          }
          if (staffResp.ok) {
            const staffData = (await staffResp.json()) as { staff?: StaffMember[] };
            setStaffList(staffData.staff ?? []);
          }
        }
      } catch {
        // ignore transient network error
      }
    },
    [clearManagementSession],
  );

  // Initial load + periodic refresh for public catalog & site settings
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
            setVisitCount(data.visitCount);
          }
        })
        .catch(() => {
          // ignore transient network error
        });
    }

    const interval = window.setInterval(() => {
      void fetchItems();
      void fetchSiteSettings();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [fetchItems, fetchSiteSettings, fetchAdminStatus]);

  // Load redacted student claims when phoneAuthenticated
  useEffect(() => {
    if (!phoneToken) {
      setMyClaims([]);
      return;
    }
    void fetchMyClaims(phoneToken);
  }, [phoneToken, fetchMyClaims]);

  // Load management data when admin or staff is logged in
  useEffect(() => {
    if (!mgmtToken || !mgmtSession) return;
    void fetchManagementData(mgmtToken, mgmtSession.role);
    const interval = window.setInterval(() => {
      void fetchManagementData(mgmtToken, mgmtSession.role);
    }, 12000);
    return () => window.clearInterval(interval);
  }, [mgmtToken, mgmtSession, fetchManagementData]);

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
  // ADMIN & STAFF AUTH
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
        adminEmail: prev?.adminEmail || email || 'ibnaljawzircy@gmail.com',
        setupRequired: false,
        envManaged: prev?.envManaged ?? false,
      }));
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'تعذر تفعيل كلمة سر المدير.');
    }
    setMgmtToken(data.token);
    setMgmtSession(data.session);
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
        adminEmail: prev?.adminEmail || email || 'ibnaljawzircy@gmail.com',
        setupRequired: true,
        envManaged: false,
      }));
      void fetchAdminStatus();
    }
    if (!resp.ok || !data.ok || !data.token || !data.session) {
      throw new Error(data.error || 'البريد الإلكتروني أو الرقم السري غير صحيح.');
    }
    setMgmtToken(data.token);
    setMgmtSession(data.session);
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
    setMgmtSession(data.session);
  }

  async function loginStaff(digitsAfter966: string, password: string): Promise<void> {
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
      throw new Error(data.error || 'رقم الجوال أو كلمة السر غير صحيحة.');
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
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.token) {
      throw new Error(data.error || 'تعذر تغيير كلمة السر.');
    }
    setMgmtToken(data.token);
  }

  // =========================================================================
  // ADMIN-ONLY STAFF MANAGEMENT
  // =========================================================================
  async function addStaffMember(input: {
    name: string;
    digitsAfter966: string;
    initialPassword?: string;
  }): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({
        name: input.name,
        digits: input.digitsAfter966,
        initialPassword: input.initialPassword || '',
      }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر إضافة عضو فريق العمل.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function toggleStaffActive(id: string, active: boolean): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ active }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة الحساب.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function resetStaffPassword(
    id: string,
    opts: { newPassword?: string; resetToFirstLogin?: boolean },
  ): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify(opts),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث كلمة السر.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  async function deleteStaffMember(id: string): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف الحساب.');
    }
    await fetchManagementData(mgmtToken, 'admin');
  }

  // =========================================================================
  // ITEMS & CLAIMS MUTATIONS
  // =========================================================================
  async function createLostItem(input: CreateItemInput): Promise<LostItem> {
    if (!mgmtToken || !mgmtSession) {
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
        imageUrl: input.imageUrl.trim(),
      }),
    });
    const data = (await resp.json()) as { ok?: boolean; item?: LostItem; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة، يرجى الدخول مجدداً.');
    }
    if (!resp.ok || !data.ok || !data.item) {
      throw new Error(data.error || 'تعذر حفظ القطعة المفقودة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    return data.item;
  }

  async function deleteLostItem(itemId: string): Promise<void> {
    if (!mgmtToken || !isAdmin) {
      throw new Error('صلاحية حذف القطع مخصصة للمدير فقط.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف القطعة.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
  }

  async function toggleItemVisibility(itemId: string, hidden: boolean): Promise<void> {
    if (!mgmtToken || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(itemId)}/visibility`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ hidden }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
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
    if (!mgmtToken || !mgmtSession) {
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
      }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تسجيل التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
  }

  async function reopenLostItem(item: LostItem): Promise<void> {
    if (!mgmtToken || !mgmtSession) {
      throw new Error('يرجى تسجيل الدخول لقسم الإدارة أولاً.');
    }
    const resp = await fetch(`/api/items/${encodeURIComponent(item.id)}/reopen`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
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

    const data = (await resp.json()) as {
      ok?: boolean;
      claim?: StudentClaimSummary;
      error?: string;
    };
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
    if (!mgmtToken || !mgmtSession) {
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
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر اعتماد التسليم.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function rejectClaimRequest(claim: AdminClaimRecord, adminNote: string): Promise<void> {
    if (!mgmtToken || !mgmtSession) {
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
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث حالة الطلب.');
    }
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, mgmtSession.role)]);
    if (phoneToken) void fetchMyClaims(phoneToken);
  }

  async function updateHeroImage(imageUrl: string): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch('/api/admin/settings/hero-image', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ imageUrl }),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      heroImageUrl?: string;
      isDefaultHeroImage?: boolean;
      error?: string;
    };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر تحديث صورة الواجهة الرئيسية.');
    }
    if (data.heroImageUrl) setHeroImageUrl(data.heroImageUrl);
    if (typeof data.isDefaultHeroImage === 'boolean') {
      setIsDefaultHeroImage(data.isDefaultHeroImage);
    }
  }

  async function resetHeroImage(): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch('/api/admin/settings/hero-image', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgmtToken}`,
      },
      body: JSON.stringify({ reset: true }),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      heroImageUrl?: string;
      isDefaultHeroImage?: boolean;
      error?: string;
    };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر استعادة الصورة الافتراضية.');
    }
    setHeroImageUrl(data.heroImageUrl || HERO_IMAGE_URL);
    setIsDefaultHeroImage(true);
  }

  async function deleteDemoItems(): Promise<number> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch('/api/items/demos', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      deletedCount?: number;
      error?: string;
    };
    if (resp.status === 401) {
      clearManagementSession();
      throw new Error(data.error || 'انتهت الجلسة.');
    }
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حذف النماذج التجريبية.');
    }
    setDemosPermanentlyDeleted(true);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
    return data.deletedCount ?? 0;
  }

  async function submitStarRating(stars: number): Promise<void> {
    const resp = await fetch('/api/metrics/rate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stars }),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      ratingCount?: number;
      ratingAverage?: number;
      error?: string;
    };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'تعذر حفظ التقييم، يرجى المحاولة لاحقاً.');
    }
    if (typeof data.ratingCount === 'number') setRatingCount(data.ratingCount);
    if (typeof data.ratingAverage === 'number') setRatingAverage(data.ratingAverage);
    setUserRating(stars);
  }

  async function seedStarterItems(): Promise<void> {
    if (!mgmtToken || !isAdmin) throw new Error('هذه الصلاحية مخصصة للمدير فقط.');
    const resp = await fetch('/api/items/seed', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgmtToken}` },
    });
    if (!resp.ok) {
      throw new Error('تعذر تجهيز النماذج المبدئية.');
    }
    setDemosPermanentlyDeleted(false);
    await Promise.all([fetchItems(), fetchManagementData(mgmtToken, 'admin')]);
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
      checkStaffPhone,
      setupStaffPassword,
      loginStaff,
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

export function useMojo(): MojoContextValue {
  const ctx = useContext(MojoContext);
  if (!ctx) {
    throw new Error('useMojo must be used inside MojoProvider');
  }
  return ctx;
}
