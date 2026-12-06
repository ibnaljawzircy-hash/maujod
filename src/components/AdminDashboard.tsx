import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  PackagePlus,
  Phone,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useMojo } from '../context/MojoContext';
import {
  CATEGORY_LABELS,
  ITEM_STATUS_LABELS,
  PRESET_GALLERY_IMAGES,
  type AdminClaimRecord,
  type ItemCategory,
  type LostItem,
  type StaffMember,
} from '../types';
import {
  buildWhatsAppHref,
  buildWhatsAppPickupReady,
  compressHeroImageToDataUrl,
  compressImageToDataUrl,
  generateReferenceCode,
  getTodayIsoDate,
  toWesternDigits,
} from '../utils/validation';
import { ItemImage } from './ItemImage';

interface AdminDashboardProps {
  onShareWhatsApp: (item: LostItem) => void;
}

type AdminTab = 'claims' | 'add' | 'inventory' | 'hero' | 'staff' | 'password';
type LoginMode = 'admin' | 'staff';
type StaffStep = 'phone' | 'setup' | 'login';

function cleanSaudi9Digits(raw: string): string {
  let cleaned = toWesternDigits(raw).replace(/\D/g, '');
  if (cleaned.startsWith('00966')) cleaned = cleaned.slice(5);
  else if (cleaned.startsWith('966')) cleaned = cleaned.slice(3);
  if (cleaned.startsWith('0')) cleaned = cleaned.slice(1);
  return cleaned.slice(0, 9);
}

export function AdminDashboard({ onShareWhatsApp }: AdminDashboardProps) {
  const {
    mgmtSession,
    isAdmin,
    isStaff,
    isCloudAdmin,
    adminAuthStatus,
    refreshAdminStatus,
    signInAdminWithGoogle,
    setupInitialAdminPassword,
    loginAdmin,
    checkStaffPhone,
    setupStaffPassword,
    loginStaff,
    changeOwnPassword,
    signOutManagement,
    staffList,
    addStaffMember,
    toggleStaffActive,
    resetStaffPassword,
    deleteStaffMember,
    adminItems,
    allClaims,
    rosterStats,
    createLostItem,
    deleteLostItem,
    toggleItemVisibility,
    markItemReceivedDirectly,
    reopenLostItem,
    markClaimReceived,
    rejectClaimRequest,
    heroImageUrl,
    isDefaultHeroImage,
    demosPermanentlyDeleted,
    updateHeroImage,
    resetHeroImage,
    deleteDemoItems,
    seedStarterItems,
  } = useMojo();

  // ---- Login screen state ----
  const [loginMode, setLoginMode] = useState<LoginMode>('admin');
  const [adminEmail, setAdminEmail] = useState('ibnaljawzircy@gmail.com');
  const [adminPass, setAdminPass] = useState('');
  const [adminPassConfirm, setAdminPassConfirm] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  const [staffStep, setStaffStep] = useState<StaffStep>('phone');
  const [staffDigits, setStaffDigits] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffPassConfirm, setStaffPassConfirm] = useState('');

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [cloudConnectBusy, setCloudConnectBusy] = useState(false);

  useEffect(() => {
    if (!mgmtSession) {
      void refreshAdminStatus();
    }
  }, [mgmtSession, refreshAdminStatus]);

  useEffect(() => {
    if (adminAuthStatus?.adminEmail) {
      setAdminEmail(adminAuthStatus.adminEmail);
    }
  }, [adminAuthStatus?.adminEmail]);

  useEffect(() => {
    if (adminAuthStatus?.setupRequired) {
      setAuthError('');
    }
  }, [adminAuthStatus?.setupRequired]);

  // ---- Workspace state ----
  const [tab, setTab] = useState<AdminTab>('claims');

  // Add item form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('jackets');
  const [foundLocation, setFoundLocation] = useState('');
  const [foundDate, setFoundDate] = useState(getTodayIsoDate());
  const [referenceCode, setReferenceCode] = useState(generateReferenceCode());
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState(PRESET_GALLERY_IMAGES[0].url);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [formError, setFormError] = useState('');
  const [justPublishedItem, setJustPublishedItem] = useState<LostItem | null>(null);

  // Claims & inventory states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [handoverNotes, setHandoverNotes] = useState<Record<string, string>>({});
  const [directHandoverTarget, setDirectHandoverTarget] = useState<LostItem | null>(null);
  const [directRecipientName, setDirectRecipientName] = useState('');
  const [adminError, setAdminError] = useState('');

  // Staff team management (Admin only)
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffDigits, setNewStaffDigits] = useState('');
  const [newStaffInitialPass, setNewStaffInitialPass] = useState('');
  const [addingStaff, setAddingStaff] = useState(false);
  const [staffFormMsg, setStaffFormMsg] = useState('');
  const [staffFormErr, setStaffFormErr] = useState('');
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetErr, setResetErr] = useState('');

  // Own password change state
  const [currPass, setCurrPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [nextPassConfirm, setNextPassConfirm] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');

  // Hero image & permanent demo deletion (Admin only)
  const [heroDraftUrl, setHeroDraftUrl] = useState<string | null>(null);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroSaving, setHeroSaving] = useState(false);
  const [heroMsg, setHeroMsg] = useState('');
  const [heroErr, setHeroErr] = useState('');
  const [confirmDeleteDemosOpen, setConfirmDeleteDemosOpen] = useState(false);
  const [deletingDemos, setDeletingDemos] = useState(false);
  const [demoDeletedMsg, setDemoDeletedMsg] = useState('');

  // Reset tab if a staff member cannot view admin-only tabs
  useEffect(() => {
    if (isStaff && (tab === 'staff' || tab === 'hero')) {
      setTab('claims');
    }
  }, [isStaff, tab]);

  // =========================================================================
  // LOGIN VIEW (ADMIN EMAIL+PASSWORD OR DELEGATED STAFF PHONE+PASSWORD)
  // =========================================================================
  if (!mgmtSession) {
    const setupRequired = Boolean(adminAuthStatus?.setupRequired);

    async function handleAdminSubmit(e: React.FormEvent) {
      e.preventDefault();
      setAuthError('');
      if (setupRequired && adminPass !== adminPassConfirm) {
        setAuthError('كلمتا السر غير متطابقتين.');
        return;
      }
      setAuthBusy(true);
      try {
        if (setupRequired) {
          await setupInitialAdminPassword(adminEmail, adminPass);
        } else {
          await loginAdmin(adminEmail, adminPass);
        }
        setAdminPass('');
        setAdminPassConfirm('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
      } finally {
        setAuthBusy(false);
      }
    }

    async function handleGoogleAdminSignIn() {
      setAuthError('');
      setAuthBusy(true);
      try {
        await signInAdminWithGoogle();
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google المعتمد.',
        );
      } finally {
        setAuthBusy(false);
      }
    }

    async function handleStaffPhoneCheck(e: React.FormEvent) {
      e.preventDefault();
      setAuthError('');
      if (!/^5[0-9]{8}$/.test(staffDigits)) {
        setAuthError('يرجى إدخال 9 أرقام تبدأ بالرقم 5 بعد مفتاح 966.');
        return;
      }
      setAuthBusy(true);
      try {
        const status = await checkStaffPhone(staffDigits);
        setStaffStep(status === 'setup_required' ? 'setup' : 'login');
        setStaffPass('');
        setStaffPassConfirm('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'تعذر التحقق من رقم الجوال.');
      } finally {
        setAuthBusy(false);
      }
    }

    async function handleStaffAuthSubmit(e: React.FormEvent) {
      e.preventDefault();
      setAuthError('');
      if (staffStep === 'setup' && staffPass !== staffPassConfirm) {
        setAuthError('كلمتا السر غير متطابقتين.');
        return;
      }
      setAuthBusy(true);
      try {
        if (staffStep === 'setup') {
          await setupStaffPassword(staffDigits, staffPass);
        } else {
          await loginStaff(staffDigits, staffPass);
        }
        setStaffDigits('');
        setStaffPass('');
        setStaffPassConfirm('');
        setStaffStep('phone');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
      } finally {
        setAuthBusy(false);
      }
    }

    return (
      <section className="max-w-lg mx-auto py-14 px-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-200 text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#103576] flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">دخول قسم الإدارة</h1>
            <p className="text-xs text-slate-500">
              مدرسة ابن الجوزي للموهوبين · إدارة المفقودات وفريق العمل
            </p>

            {/* Segmented switch: Admin vs Delegated Staff */}
            <div className="pt-3 flex justify-center">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('admin');
                    setAuthError('');
                  }}
                  className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    loginMode === 'admin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  دخول المدير
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('staff');
                    setStaffStep('phone');
                    setAuthError('');
                  }}
                  className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    loginMode === 'staff'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  دخول فريق العمل
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {loginMode === 'admin' ? (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                {setupRequired && (
                  <div className="p-3.5 bg-[#103576]/8 border border-[#103576]/20 rounded-lg text-xs text-[#103576] leading-relaxed">
                    <strong>تفعيل كلمة سر المدير لأول مرة:</strong> أدخل الرقم السري المعتمد لحساب الإدارة{' '}
                    <span className="font-mono" dir="ltr">
                      {adminEmail}
                    </span>{' '}
                    لتفعيله وحفظه بشكل مشفر على الخادم.
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-email-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    البريد الإلكتروني للإدارة
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-email-input"
                      type="email"
                      dir="ltr"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      className="w-full pr-10 pl-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-pass-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    {setupRequired ? 'الرقم السري للمدير (تعيين لأول مرة)' : 'الرقم السري'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-pass-input"
                      type={showAdminPass ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="current-password"
                      required
                      minLength={4}
                      maxLength={100}
                      placeholder="••••••••"
                      value={adminPass}
                      onChange={(e) => setAdminPass(e.target.value)}
                      className="w-full pr-10 pl-10 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((prev) => !prev)}
                      aria-label={showAdminPass ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {setupRequired && (
                  <div>
                    <label
                      htmlFor="admin-pass-confirm"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      تأكيد الرقم السري
                    </label>
                    <input
                      id="admin-pass-confirm"
                      type="password"
                      dir="ltr"
                      required
                      minLength={4}
                      maxLength={100}
                      placeholder="••••••••"
                      value={adminPassConfirm}
                      onChange={(e) => setAdminPassConfirm(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                    />
                  </div>
                )}

                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy || adminAuthStatus === null}
                  className="w-full py-3 px-5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {authBusy || adminAuthStatus === null
                    ? 'جارٍ التحقق...'
                    : setupRequired
                      ? 'تفعيل كلمة السر والدخول للوحة الإدارة'
                      : 'دخول لوحة الإدارة'}
                </button>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-2.5 text-slate-400">أو</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleAdminSignIn()}
                  className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-[#103576] shrink-0" />
                  <span>الدخول بحساب Google المعتمد (حفظ سحابي دائم)</span>
                </button>
              </form>
            ) : staffStep === 'phone' ? (
              <form onSubmit={handleStaffPhoneCheck} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  أدخل رقم جوالك المسجل من قبل المدير ضمن فريق العمل. عند الدخول لأول مرة سيُطلب منك اختيار كلمة السر الخاصة بك.
                </p>

                <div>
                  <label
                    htmlFor="staff-phone-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    رقم جوال عضو فريق العمل
                  </label>
                  <div
                    dir="ltr"
                    className="flex items-stretch rounded-lg border border-slate-300 overflow-hidden bg-white focus-within:ring-2 focus-within:ring-[#103576]/25 focus-within:border-[#103576]"
                  >
                    <span className="inline-flex items-center gap-1.5 px-3.5 bg-slate-100 border-r border-slate-300 text-sm font-mono font-semibold text-slate-700 select-none shrink-0">
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      <span>966</span>
                    </span>
                    <input
                      id="staff-phone-input"
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={9}
                      placeholder="5XXXXXXXX"
                      value={staffDigits}
                      onChange={(e) => setStaffDigits(cleanSaudi9Digits(e.target.value))}
                      className="flex-1 px-3.5 py-2.5 text-sm font-mono tabular-nums text-left text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy || staffDigits.length < 9}
                  className="w-full py-3 px-5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {authBusy ? 'جارٍ التحقق...' : 'متابعة'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleStaffAuthSubmit} className="space-y-4">
                <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span className="font-mono tabular-nums text-slate-700" dir="ltr">
                    966{staffDigits}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStaffStep('phone');
                      setAuthError('');
                    }}
                    className="text-[#103576] hover:underline font-medium cursor-pointer"
                  >
                    تغيير الرقم
                  </button>
                </div>

                {staffStep === 'setup' && (
                  <p className="text-xs text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3.5 py-2.5 leading-relaxed">
                    هذا دخولك الأول لحساب فريق العمل. يرجى اختيار كلمة السر الخاصة بك الآن، ويمكنك تغييرها لاحقاً من داخل لوحتك.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="staff-pass-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    {staffStep === 'setup' ? 'اختر كلمة السر الخاصة بك' : 'كلمة السر'}
                  </label>
                  <input
                    id="staff-pass-input"
                    type="password"
                    dir="ltr"
                    required
                    minLength={4}
                    maxLength={100}
                    placeholder="••••••••"
                    value={staffPass}
                    onChange={(e) => setStaffPass(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                  />
                </div>

                {staffStep === 'setup' && (
                  <div>
                    <label
                      htmlFor="staff-pass-confirm"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      تأكيد كلمة السر
                    </label>
                    <input
                      id="staff-pass-confirm"
                      type="password"
                      dir="ltr"
                      required
                      minLength={4}
                      maxLength={100}
                      placeholder="••••••••"
                      value={staffPassConfirm}
                      onChange={(e) => setStaffPassConfirm(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                    />
                  </div>
                )}

                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 px-5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {authBusy
                    ? 'جارٍ الحفظ والدخول...'
                    : staffStep === 'setup'
                      ? 'حفظ كلمة السر والدخول'
                      : 'دخول فريق العمل'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // AUTHENTICATED MANAGEMENT DASHBOARD
  // =========================================================================
  const pendingClaims = allClaims.filter((c) => c.status === 'pending');
  const demoItems = adminItems.filter((item) => item.isDemo);
  const hiddenCount = adminItems.filter((item) => item.hidden).length;

  async function handleHeroFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setHeroErr('');
    setHeroMsg('');
    setHeroUploading(true);
    try {
      const dataUrl = await compressHeroImageToDataUrl(file);
      setHeroDraftUrl(dataUrl);
    } catch (err) {
      setHeroErr(err instanceof Error ? err.message : 'تعذر معالجة الصورة المختارة.');
    } finally {
      setHeroUploading(false);
      e.target.value = '';
    }
  }

  async function handleSaveHeroImage() {
    if (!heroDraftUrl) return;
    setHeroErr('');
    setHeroMsg('');
    setHeroSaving(true);
    try {
      await updateHeroImage(heroDraftUrl);
      setHeroDraftUrl(null);
      setHeroMsg('تم تحديث صورة الواجهة الرئيسية بنجاح وستظهر لجميع الزوار فوراً.');
    } catch (err) {
      setHeroErr(err instanceof Error ? err.message : 'تعذر حفظ صورة الواجهة الرئيسية.');
    } finally {
      setHeroSaving(false);
    }
  }

  async function handleResetHeroImage() {
    setHeroErr('');
    setHeroMsg('');
    setHeroSaving(true);
    try {
      await resetHeroImage();
      setHeroDraftUrl(null);
      setHeroMsg('تمت استعادة صورة الواجهة الافتراضية بنجاح.');
    } catch (err) {
      setHeroErr(err instanceof Error ? err.message : 'تعذر استعادة الصورة الافتراضية.');
    } finally {
      setHeroSaving(false);
    }
  }

  async function handleConfirmPermanentDeleteDemos() {
    setAdminError('');
    setDemoDeletedMsg('');
    setDeletingDemos(true);
    try {
      const count = await deleteDemoItems();
      setConfirmDeleteDemosOpen(false);
      setDemoDeletedMsg(
        count > 0
          ? `تم حذف النماذج التجريبية (${count}) حذفاً نهائياً، ولن تظهر مجدداً.`
          : 'تم التأكيد: لا توجد نماذج تجريبية حالياً.',
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'تعذر حذف النماذج التجريبية.');
    } finally {
      setDeletingDemos(false);
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingImg(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر معالجة الصورة.');
    } finally {
      setUploadingImg(false);
    }
  }

  async function handlePublishItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setJustPublishedItem(null);
    setSavingItem(true);
    try {
      const created = await createLostItem({
        title,
        category,
        foundLocation,
        foundDate,
        referenceCode,
        description,
        imageUrl,
      });
      setJustPublishedItem(created);
      setTitle('');
      setFoundLocation('');
      setDescription('');
      setReferenceCode(generateReferenceCode());
      setFoundDate(getTodayIsoDate());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ القطعة، يرجى التحقق من البيانات.');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleApproveClaim(claim: AdminClaimRecord) {
    setAdminError('');
    setBusyId(claim.id);
    try {
      await markClaimReceived(claim, handoverNotes[claim.id] ?? '');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'تعذر تحديث حالة الاستلام.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectClaim(claim: AdminClaimRecord) {
    setAdminError('');
    setBusyId(claim.id);
    try {
      await rejectClaimRequest(claim, handoverNotes[claim.id] ?? '');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'تعذر رفض الطلب.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSeedStarter() {
    setAdminError('');
    setSeeding(true);
    try {
      await seedStarterItems();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'تعذر إضافة النماذج الأولية.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleDirectHandoverConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!directHandoverTarget) return;
    setBusyId(directHandoverTarget.id);
    try {
      await markItemReceivedDirectly(directHandoverTarget, directRecipientName || 'ولي الأمر');
      setDirectHandoverTarget(null);
      setDirectRecipientName('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'تعذر تسجيل الاستلام.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setStaffFormErr('');
    setStaffFormMsg('');
    if (!/^5[0-9]{8}$/.test(newStaffDigits)) {
      setStaffFormErr('يرجى إدخال 9 أرقام تبدأ بالرقم 5 بعد مفتاح 966.');
      return;
    }
    setAddingStaff(true);
    try {
      await addStaffMember({
        name: newStaffName,
        digitsAfter966: newStaffDigits,
        initialPassword: newStaffInitialPass.trim() || undefined,
      });
      setStaffFormMsg(
        newStaffInitialPass.trim()
          ? `تمت إضافة «${newStaffName}» بنجاح بكلمة السر المحددة.`
          : `تمت إضافة «${newStaffName}» بنجاح. يمكنه الدخول برقم جواله واختيار كلمة السر الخاصة به لأول مرة.`,
      );
      setNewStaffName('');
      setNewStaffDigits('');
      setNewStaffInitialPass('');
    } catch (err) {
      setStaffFormErr(err instanceof Error ? err.message : 'تعذر إضافة عضو فريق العمل.');
    } finally {
      setAddingStaff(false);
    }
  }

  async function handleAdminResetStaffPass(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetErr('');
    setBusyId(resetTarget.id);
    try {
      await resetStaffPassword(resetTarget.id, { newPassword: resetNewPass });
      setResetTarget(null);
      setResetNewPass('');
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'تعذر تغيير الرقم السري.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSelfPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPassErr('');
    setPassMsg('');
    if (nextPass !== nextPassConfirm) {
      setPassErr('كلمة السر الجديدة وتأكيدها غير متطابقين.');
      return;
    }
    setChangingPass(true);
    try {
      await changeOwnPassword(currPass, nextPass);
      setPassMsg('تم تغيير كلمة السر الخاصة بك بنجاح.');
      setCurrPass('');
      setNextPass('');
      setNextPassConfirm('');
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'تعذر تغيير كلمة السر.');
    } finally {
      setChangingPass(false);
    }
  }

  async function handleConnectCloudAdmin() {
    setAdminError('');
    setCloudConnectBusy(true);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'تعذر ربط حساب Google المعتمد للحفظ السحابي.',
      );
    } finally {
      setCloudConnectBusy(false);
    }
  }

  return (
    <section className="max-w-7xl mx-auto py-10 px-4 sm:px-6 lg:px-8 space-y-8">
      {/* Header & Role Context */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#103576]">
              {isAdmin ? 'مدير النظام' : 'فريق العمل المفوض'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-700">{mgmtSession.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums" dir="ltr">
              {mgmtSession.identifier}
            </span>
            {isStaff && (
              <>
                <span aria-hidden="true">·</span>
                <span>صلاحية الإضافة والتسليم (دون الحذف)</span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            لوحة إدارة المفقودات المدرسية
          </h1>
          <p className="text-sm text-slate-600">
            إضافة القطع المفقودة، إرسال الإعلانات عبر واتساب لأولياء الأمور، واعتماد تسليم الطلبات.
            {rosterStats ? (
              <span className="text-slate-500">
                {' '}
                · قائمة أرقام المدرسة المعتمدة:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {rosterStats.totalStudents}
                </span>{' '}
                طالباً
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && demoItems.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteDemosOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف النماذج التجريبية نهائياً ({demoItems.length})</span>
            </button>
          )}

          {isAdmin && adminItems.length === 0 && !demosPermanentlyDeleted && (
            <button
              type="button"
              onClick={handleSeedStarter}
              disabled={seeding}
              className="px-4 py-2 text-xs font-medium text-[#103576] bg-[#103576]/8 hover:bg-[#103576]/15 border border-[#103576]/25 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {seeding ? 'جارٍ النشر...' : 'تجهيز 5 مفقودات نموذجية'}
            </button>
          )}

          <button
            type="button"
            onClick={signOutManagement}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {/* Actionable Cloud Link Prompt (shown only for Admin when not yet linked to Google Cloud Auth) */}
      {isAdmin && !isCloudAdmin && (
        <div className="bg-[#103576]/6 border border-[#103576]/20 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
            لحفظ القطع المفقودة وصورة الواجهة بشكل دائم في قاعدة البيانات السحابية عبر جميع الأجهزة، اربط جلسة الإدارة بحساب Google المعتمد (
            <span className="font-mono text-[#103576]" dir="ltr">
              ibnaljawzircy@gmail.com
            </span>
            ).
          </p>
          <button
            type="button"
            disabled={cloudConnectBusy}
            onClick={() => void handleConnectCloudAdmin()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{cloudConnectBusy ? 'جارٍ الربط...' : 'ربط حساب Google الآن'}</span>
          </button>
        </div>
      )}

      {/* Workspace Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-full sm:w-fit"
        role="tablist"
        aria-label="أقسام لوحة الإدارة"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'claims'}
          onClick={() => setTab('claims')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'claims'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          طلبات الاستلام ({pendingClaims.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'add'}
          onClick={() => setTab('add')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'add'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          إضافة مفقود جديد
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'inventory'}
          onClick={() => setTab('inventory')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'inventory'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          سجل القطع ({adminItems.length}
          {hiddenCount > 0 ? ` · مخفي ${hiddenCount}` : ''})
        </button>
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'hero'}
            onClick={() => {
              setTab('hero');
              setHeroErr('');
              setHeroMsg('');
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'hero'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            صورة الواجهة
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'staff'}
            onClick={() => setTab('staff')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'staff'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            فريق العمل ({staffList.length})
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'password'}
          onClick={() => setTab('password')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'password'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          تغيير كلمة السر
        </button>
      </div>

      {adminError && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {adminError}
        </div>
      )}

      {demoDeletedMsg && (
        <div className="text-sm text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-4 py-3">
          {demoDeletedMsg}
        </div>
      )}

      {/* TAB 1: Incoming Claim Requests */}
      {tab === 'claims' && (
        <div className="space-y-6">
          {allClaims.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
              <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-base font-semibold text-slate-900">لا توجد طلبات استلام واردة حالياً</p>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                عندما يدخل الطالب أو ولي الأمر برقم الجوال المعتمد في المدرسة ويطلب قطعة مفقودة، سيظهر طلبه هنا متضمناً اسم الطالب الأول والأخير ورقم الجوال والصف.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {allClaims.map((claim) => {
                const isPending = claim.status === 'pending';
                const isBusy = busyId === claim.id;
                const waParentHref = buildWhatsAppHref(
                  buildWhatsAppPickupReady({
                    parentName: 'ولي الأمر الكريم',
                    studentName: claim.studentShortName,
                    itemTitle: claim.itemTitle,
                    referenceCode: claim.itemReferenceCode,
                  }),
                  claim.parentPhone,
                );

                return (
                  <div
                    key={claim.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-medium text-slate-800">
                            {claim.itemReferenceCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              claim.status === 'received'
                                ? 'text-[#103576]'
                                : claim.status === 'rejected'
                                  ? 'text-slate-500'
                                  : 'text-amber-700'
                            }`}
                          >
                            {claim.status === 'received'
                              ? 'تم الاستلام'
                              : claim.status === 'rejected'
                                ? 'طلب مرفوض'
                                : 'طلب جديد بانتظار التسليم'}
                          </span>
                        </div>
                        <h2 className="text-lg font-bold text-slate-900">{claim.itemTitle}</h2>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-700 pt-1">
                          <span>
                            اسم الطالب: <strong>{claim.studentShortName}</strong>
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            |
                          </span>
                          <span>
                            الصف: <strong>{claim.studentGrade}</strong>
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            |
                          </span>
                          <span>
                            رقم الجوال:{' '}
                            <strong className="font-mono tabular-nums" dir="ltr">
                              {claim.parentPhone}
                            </strong>
                          </span>
                        </div>
                        {claim.verificationNote && (
                          <p className="text-sm text-slate-600 pt-1">
                            علامة التحقق المذكورة: {claim.verificationNote}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0">
                        <a
                          href={waParentHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#15803D] bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>مراسلة ولي الأمر واتساب</span>
                        </a>
                      </div>
                    </div>

                    {isPending ? (
                      <div className="pt-4 border-t border-slate-100 flex flex-col md:flex-row items-stretch md:items-center gap-3">
                        <input
                          type="text"
                          maxLength={300}
                          placeholder="ملاحظة التسليم (اختياري، مثال: تم التسليم في البوابة الرئيسية)"
                          value={handoverNotes[claim.id] ?? ''}
                          onChange={(e) =>
                            setHandoverNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))
                          }
                          className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveClaim(claim)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{isBusy ? 'جارٍ التأكيد...' : 'اعتماد التسليم (تم الاستلام)'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectClaim(claim)}
                            className="px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            رفض وإعادة إتاحة
                          </button>
                        </div>
                      </div>
                    ) : (
                      claim.adminNote && (
                        <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                          ملاحظة الإدارة: {claim.adminNote}
                        </p>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Add New Lost Item */}
      {tab === 'add' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handlePublishItem}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">تسجيل قطعة مفقودة جديدة</h2>
              <p className="text-xs text-slate-500 mt-1">
                بعد النشر ستظهر القطعة فوراً في المنصة مع رابط جاهز للإرسال عبر واتساب لأولياء الأمور.
              </p>
            </div>

            {justPublishedItem && (
              <div className="p-4 bg-[#103576]/8 border border-[#103576]/20 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-[#103576]">
                  <p className="font-semibold">
                    تم نشر «{justPublishedItem.title}» ({justPublishedItem.referenceCode}) بنجاح
                  </p>
                  <p className="text-xs text-[#103576]/80 mt-0.5">
                    يمكنك الآن إرسال الإعلان مباشرة لمجموعة أولياء الأمور عبر واتساب.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onShareWhatsApp(justPublishedItem)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال إعلان واتساب</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="add-title"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  اسم القطعة المفقودة
                </label>
                <input
                  id="add-title"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="مثال: جاكيت رياضي أزرق، لانش بوكس أخضر، مقلمة أقلام..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              <div>
                <label
                  htmlFor="add-category"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  التصنيف
                </label>
                <select
                  id="add-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                >
                  {(Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((key) => (
                    <option key={key} value={key}>
                      {CATEGORY_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-ref"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  الرقم المرجعي
                </label>
                <div className="flex gap-2">
                  <input
                    id="add-ref"
                    type="text"
                    dir="ltr"
                    required
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value.toUpperCase())}
                    className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                  />
                  <button
                    type="button"
                    onClick={() => setReferenceCode(generateReferenceCode())}
                    className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    توليد
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="add-location"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  مكان العثور في المدرسة
                </label>
                <input
                  id="add-location"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="مثال: الساحة، المقصف، معمل العلوم، الصف الثالث"
                  value={foundLocation}
                  onChange={(e) => setFoundLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              <div>
                <label
                  htmlFor="add-date"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  تاريخ العثور
                </label>
                <input
                  id="add-date"
                  type="date"
                  dir="ltr"
                  required
                  value={foundDate}
                  onChange={(e) => setFoundDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="add-desc"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  وصف القطعة
                </label>
                <textarea
                  id="add-desc"
                  rows={3}
                  maxLength={600}
                  placeholder="اذكر اللون أو الحجم أو أي تفاصيل تساعد ولي الأمر والطالب على التعرف على القطعة."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingItem || uploadingImg}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              <span>{savingItem ? 'جارٍ النشر في المنصة...' : 'نشر القطعة في منصة موجود'}</span>
            </button>
          </form>

          {/* Image Selection & Upload Column */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">صورة القطعة</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ارفع صورة مباشرة من جوالك أو اختر صورة جاهزة مطابقة للتصنيف.
              </p>
            </div>

            <div className="aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200/80">
              <ItemImage
                src={imageUrl}
                alt={title || 'معاينة صورة القطعة'}
                category={category}
              />
            </div>

            <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploadingImg ? 'جارٍ تجهيز الصورة...' : 'رفع صورة من الجهاز أو الكاميرا'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>أو اختر من الصور الجاهزة:</span>
              </p>
              <div className="grid grid-cols-5 gap-2">
                {PRESET_GALLERY_IMAGES.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setImageUrl(preset.url);
                      setCategory(preset.category);
                    }}
                    title={preset.label}
                    className={`aspect-square rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                      imageUrl === preset.url
                        ? 'border-[#103576] ring-2 ring-[#103576]/20'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Inventory Table (Delete strictly Admin-only) */}
      {tab === 'inventory' && (
        <div className="space-y-4">
          {isAdmin && demoItems.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-amber-950">
                  توجد {demoItems.length} نماذج تجريبية مبدئية في السجل
                </p>
                <p className="text-xs text-amber-800">
                  يمكنك حذف جميع النماذج التجريبية دفعة واحدة حذفاً نهائياً مع الإبقاء على القطع الحقيقية التي أضفتها.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteDemosOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف النماذج التجريبية نهائياً</span>
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {adminItems.length === 0 ? (
            <div className="p-12 text-center space-y-4">
              <p className="text-base font-semibold text-slate-900">لا توجد قطع مسجلة بعد</p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setTab('add')}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
                >
                  إضافة أول قطعة
                </button>
                {isAdmin && !demosPermanentlyDeleted && (
                  <button
                    type="button"
                    onClick={handleSeedStarter}
                    disabled={seeding}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    {seeding ? 'جارٍ التجهيز...' : 'تجهيز 5 مفقودات نموذجية'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Card View (Zero Horizontal Scroll on Phones) */}
              <div className="md:hidden divide-y divide-slate-200">
                {adminItems.map((item) => {
                  const isBusy = busyId === item.id;
                  const isHidden = item.hidden === true;
                  return (
                    <div
                      key={item.id}
                      className={`p-4 space-y-3 ${isHidden ? 'bg-slate-50/90' : 'bg-white'}`}
                    >
                      <div className={`flex items-start gap-3 ${isHidden ? 'opacity-75' : ''}`}>
                        <div className="w-16 h-12 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200/60">
                          <ItemImage
                            src={item.imageUrl}
                            alt={item.title}
                            category={item.category}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-slate-700">
                              {item.referenceCode}
                            </span>
                            <span
                              className={`font-semibold ${
                                item.status === 'available'
                                  ? 'text-[#103576]'
                                  : item.status === 'claimed'
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {ITEM_STATUS_LABELS[item.status]}
                            </span>
                          </div>
                          <p className="font-semibold text-sm text-slate-900 leading-snug">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {CATEGORY_LABELS[item.category]} · {item.foundLocation} ·{' '}
                            <span className="font-mono tabular-nums">{item.foundDate}</span>
                          </p>
                          {item.isDemo && (
                            <p className="text-xs text-slate-500">نموذج تجريبي</p>
                          )}
                          {isHidden && (
                            <p className="text-xs font-medium text-amber-700">
                              مخفية عن العرض الرئيسي
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onShareWhatsApp(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#15803D] bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب</span>
                        </button>

                        {item.status !== 'received' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDirectHandoverTarget(item);
                              setDirectRecipientName('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-md transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تم الاستلام</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await reopenLostItem(item);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة إتاحة</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setAdminError('');
                            setBusyId(item.id);
                            try {
                              await toggleItemVisibility(item.id, !isHidden);
                            } catch (err) {
                              setAdminError(
                                err instanceof Error
                                  ? err.message
                                  : 'تعذر تحديث حالة إظهار القطعة.',
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            isHidden
                              ? 'text-amber-800 bg-amber-100 hover:bg-amber-200/80'
                              : 'text-slate-600 bg-slate-100 hover:bg-slate-200/80 hover:text-slate-900'
                          }`}
                        >
                          {isHidden ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>إظهار</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>إخفاء</span>
                            </>
                          )}
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await deleteLostItem(item.id);
                              } catch (err) {
                                setAdminError(
                                  err instanceof Error ? err.message : 'تعذر حذف القطعة.',
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            aria-label={`حذف ${item.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-5">القطعة</th>
                    <th className="py-3.5 px-4">المرجع</th>
                    <th className="py-3.5 px-4">المكان والتاريخ</th>
                    <th className="py-3.5 px-4">الحالة</th>
                    <th className="py-3.5 px-5 text-left">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {adminItems.map((item) => {
                    const isBusy = busyId === item.id;
                    const isHidden = item.hidden === true;
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isHidden
                            ? 'bg-slate-50/90 hover:bg-slate-100/70'
                            : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className={`flex items-center gap-3 ${isHidden ? 'opacity-70' : ''}`}>
                            <div className="w-12 h-9 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200/60">
                              <ItemImage
                                src={item.imageUrl}
                                alt={item.title}
                                category={item.category}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate max-w-xs">
                                {item.title}
                              </p>
                              <p className="text-xs text-slate-500">
                                {CATEGORY_LABELS[item.category]}
                                {item.isDemo ? ' · نموذج تجريبي' : ''}
                                {item.createdByLabel ? ` · أضافها: ${item.createdByLabel}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {item.referenceCode}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          <div>{item.foundLocation}</div>
                          <div className="font-mono tabular-nums text-slate-400 mt-0.5">
                            {item.foundDate}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              item.status === 'available'
                                ? 'text-[#103576]'
                                : item.status === 'claimed'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {ITEM_STATUS_LABELS[item.status]}
                          </span>
                            {item.status === 'received' && item.handedOverTo && (
                              <div className="text-xs text-slate-400 mt-0.5 truncate max-w-[180px]">
                                {item.handedOverTo}
                              </div>
                            )}
                            {isHidden && (
                              <div className="text-xs font-medium text-amber-700 mt-0.5">
                                مخفية عن العرض الرئيسي
                              </div>
                            )}
                          </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onShareWhatsApp(item)}
                              title="إرسال إعلان واتساب"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#15803D] bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>واتساب</span>
                            </button>

                            {item.status !== 'received' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setDirectHandoverTarget(item);
                                  setDirectRecipientName('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>تم الاستلام</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(item.id);
                                  try {
                                    await reopenLostItem(item);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>إعادة إتاحة</span>
                              </button>
                            )}

                            {/* Hide / Show from public display (keeps item in Admin inventory) */}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setAdminError('');
                                setBusyId(item.id);
                                try {
                                  await toggleItemVisibility(item.id, !isHidden);
                                } catch (err) {
                                  setAdminError(
                                    err instanceof Error
                                      ? err.message
                                      : 'تعذر تحديث حالة إظهار القطعة.',
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              aria-label={isHidden ? `إظهار ${item.title}` : `إخفاء ${item.title}`}
                              title={
                                isHidden
                                  ? 'إعادة إظهار القطعة في العرض الرئيسي للزوار'
                                  : 'إخفاء القطعة من العرض الرئيسي للزوار (تبقى محفوظة هنا)'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                isHidden
                                  ? 'text-amber-800 bg-amber-100 hover:bg-amber-200/80'
                                  : 'text-slate-600 bg-slate-100 hover:bg-slate-200/80 hover:text-slate-900'
                              }`}
                            >
                              {isHidden ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>إظهار</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>إخفاء</span>
                                </>
                              )}
                            </button>

                            {/* STRICT RBAC: Delete button visible ONLY to Admin */}
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(item.id);
                                  try {
                                    await deleteLostItem(item.id);
                                  } catch (err) {
                                    setAdminError(
                                      err instanceof Error ? err.message : 'تعذر حذف القطعة.',
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                aria-label={`حذف ${item.title}`}
                                title="حذف القطعة (صلاحية المدير فقط)"
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
          </div>
        </div>
      )}

      {/* TAB: Homepage Hero Image Settings (STRICTLY ADMIN ONLY) */}
      {tab === 'hero' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">صورة الواجهة الرئيسية للمنصة</h2>
                <p className="text-xs text-slate-500 mt-1">
                  الصورة الظاهرة في أعلى الصفحة الرئيسية بجانب تعريف منصة موجود.
                </p>
              </div>
              {heroDraftUrl && (
                <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
                  معاينة قبل الحفظ
                </span>
              )}
            </div>

            <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80">
              <img
                src={heroDraftUrl || heroImageUrl}
                alt="معاينة صورة الواجهة الرئيسية لمنصة موجود"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">تغيير الصورة</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                اختر صورة من جهازك أو الجوال (يفضّل صورة أفقية واضحة للمدرسة أو ركن المفقودات)، ثم اضغط حفظ لتحديث الواجهة فوراً.
              </p>
            </div>

            <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-lg transition-colors cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{heroUploading ? 'جارٍ تجهيز الصورة...' : 'اختيار صورة جديدة من الجهاز'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleHeroFileChange}
                className="sr-only"
              />
            </label>

            {heroErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {heroErr}
              </p>
            )}
            {heroMsg && (
              <p className="text-xs text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3.5 py-2.5">
                {heroMsg}
              </p>
            )}

            <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={!heroDraftUrl || heroSaving || heroUploading}
                onClick={handleSaveHeroImage}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{heroSaving ? 'جارٍ الحفظ...' : 'حفظ واعتماد الصورة الجديدة'}</span>
              </button>

              {heroDraftUrl && (
                <button
                  type="button"
                  disabled={heroSaving}
                  onClick={() => {
                    setHeroDraftUrl(null);
                    setHeroErr('');
                  }}
                  className="w-full px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  إلغاء المعاينة
                </button>
              )}

              {!isDefaultHeroImage && (
                <button
                  type="button"
                  disabled={heroSaving}
                  onClick={handleResetHeroImage}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الصورة الافتراضية</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Delegated Staff Team Management (STRICTLY ADMIN ONLY) */}
      {tab === 'staff' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Add Staff Form */}
          <form
            onSubmit={handleAddStaff}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">إضافة عضو لفريق العمل</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                يُمنح عضو فريق العمل صلاحية إضافة المفقودات وتسليمها وتغيير كلمة سره، دون صلاحية حذف القطع.
              </p>
            </div>

            <div>
              <label
                htmlFor="new-staff-name"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                اسم المشرف / عضو فريق العمل
              </label>
              <input
                id="new-staff-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                placeholder="مثال: أ. محمد العتيبي"
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
              />
            </div>

            <div>
              <label
                htmlFor="new-staff-phone"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                رقم الجوال (لتسجيل الدخول)
              </label>
              <div
                dir="ltr"
                className="flex items-stretch rounded-lg border border-slate-300 overflow-hidden bg-white focus-within:ring-2 focus-within:ring-[#103576]/25 focus-within:border-[#103576]"
              >
                <span className="inline-flex items-center gap-1.5 px-3.5 bg-slate-100 border-r border-slate-300 text-sm font-mono font-semibold text-slate-700 select-none shrink-0">
                  966
                </span>
                <input
                  id="new-staff-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={9}
                  placeholder="5XXXXXXXX"
                  value={newStaffDigits}
                  onChange={(e) => setNewStaffDigits(cleanSaudi9Digits(e.target.value))}
                  className="flex-1 px-3.5 py-2.5 text-sm font-mono tabular-nums text-left text-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="new-staff-pass"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                كلمة سر أولية (اختياري)
              </label>
              <input
                id="new-staff-pass"
                type="password"
                dir="ltr"
                maxLength={100}
                placeholder="اتركه فارغاً ليختارها المستخدم عند أول دخول"
                value={newStaffInitialPass}
                onChange={(e) => setNewStaffInitialPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
              />
            </div>

            {staffFormErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {staffFormErr}
              </p>
            )}
            {staffFormMsg && (
              <p className="text-xs text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3.5 py-2.5">
                {staffFormMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={addingStaff || newStaffDigits.length < 9}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{addingStaff ? 'جارٍ الإضافة...' : 'إضافة عضو لفريق العمل'}</span>
            </button>
          </form>

          {/* Staff Accounts List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                أعضاء فريق العمل المفوضون ({staffList.length})
              </h3>
            </div>

            {staffList.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لم يتم إضافة أعضاء لفريق العمل بعد. أضف أول عضو من النموذج الجانبي.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {staffList.map((member) => {
                  const isBusy = busyId === member.id;
                  return (
                    <div
                      key={member.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-base font-bold text-slate-900">{member.name}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums text-slate-700" dir="ltr">
                            {member.phone}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              member.active ? 'text-[#103576]' : 'text-red-700'
                            }`}
                          >
                            {member.active ? 'نشط' : 'موقوف'}
                          </span>
                          {member.needsPasswordSetup && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700">بانتظار تعيين كلمة السر أول مرة</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(member.id);
                            try {
                              await toggleStaffActive(member.id, !member.active);
                            } catch (err) {
                              setAdminError(
                                err instanceof Error ? err.message : 'تعذر تحديث الحالة.',
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            member.active
                              ? 'text-amber-800 bg-amber-50 hover:bg-amber-100'
                              : 'text-[#103576] bg-[#103576]/10 hover:bg-[#103576]/15'
                          }`}
                        >
                          {member.active ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              <span>إيقاف</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>تفعيل</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setResetTarget(member);
                            setResetNewPass('');
                            setResetErr('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>تغيير الرقم السري</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(member.id);
                            try {
                              await deleteStaffMember(member.id);
                            } catch (err) {
                              setAdminError(
                                err instanceof Error ? err.message : 'تعذر حذف الحساب.',
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={`حذف حساب ${member.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Change Own Password (Available for Staff & Admin) */}
      {tab === 'password' && (
        <div className="max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">تغيير كلمة السر الخاصة بك</h2>
            <p className="text-xs text-slate-500 mt-1">
              {isAdmin && adminAuthStatus?.envManaged
                ? 'كلمة سر المدير مضبوطة من إعدادات البيئة (Secrets) ولا يمكن تغييرها من هنا.'
                : 'أدخل كلمة السر الحالية ثم اختر كلمة سر جديدة لحسابك.'}
            </p>
          </div>

          {!(isAdmin && adminAuthStatus?.envManaged) && (
            <form onSubmit={handleSelfPasswordChange} className="space-y-4">
              <div>
                <label
                  htmlFor="own-curr-pass"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  كلمة السر الحالية
                </label>
                <input
                  id="own-curr-pass"
                  type="password"
                  dir="ltr"
                  required
                  value={currPass}
                  onChange={(e) => setCurrPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              <div>
                <label
                  htmlFor="own-next-pass"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  كلمة السر الجديدة
                </label>
                <input
                  id="own-next-pass"
                  type="password"
                  dir="ltr"
                  required
                  minLength={4}
                  maxLength={100}
                  value={nextPass}
                  onChange={(e) => setNextPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              <div>
                <label
                  htmlFor="own-next-confirm"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  تأكيد كلمة السر الجديدة
                </label>
                <input
                  id="own-next-confirm"
                  type="password"
                  dir="ltr"
                  required
                  minLength={4}
                  maxLength={100}
                  value={nextPassConfirm}
                  onChange={(e) => setNextPassConfirm(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>

              {passErr && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {passErr}
                </p>
              )}
              {passMsg && (
                <p className="text-xs text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3.5 py-2.5">
                  {passMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={changingPass}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {changingPass ? 'جارٍ التحديث...' : 'حفظ كلمة السر الجديدة'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Direct Handover Confirmation Modal */}
      {directHandoverTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleDirectHandoverConfirm}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg"
          >
            <h3 className="text-lg font-bold text-slate-900">تأكيد تسليم القطعة (تم الاستلام)</h3>
            <p className="text-xs text-slate-600">
              القطعة: <strong>{directHandoverTarget.title}</strong> (
              <span className="font-mono">{directHandoverTarget.referenceCode}</span>)
            </p>
            <div>
              <label
                htmlFor="direct-recipient"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                اسم المستلم أو صف الطالب (اختياري)
              </label>
              <input
                id="direct-recipient"
                type="text"
                maxLength={100}
                placeholder="مثال: ولي أمر الطالب فيصل — الرابع 1"
                value={directRecipientName}
                onChange={(e) => setDirectRecipientName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDirectHandoverTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busyId === directHandoverTarget.id}
                className="px-5 py-2 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
              >
                تأكيد تم الاستلام
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Reset Staff Password Modal */}
      {resetTarget && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAdminResetStaffPass}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg"
          >
            <h3 className="text-lg font-bold text-slate-900">تغيير الرقم السري لعضو فريق العمل</h3>
            <p className="text-xs text-slate-600">
              الحساب: <strong>{resetTarget.name}</strong> (
              <span className="font-mono" dir="ltr">
                {resetTarget.phone}
              </span>
              )
            </p>
            <div>
              <label
                htmlFor="admin-reset-staff-pass"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                الرقم السري الجديد
              </label>
              <input
                id="admin-reset-staff-pass"
                type="password"
                dir="ltr"
                required
                minLength={4}
                maxLength={100}
                placeholder="أدخل كلمة سر جديدة (4 خانات فأكثر)"
                value={resetNewPass}
                onChange={(e) => setResetNewPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
              />
            </div>

            {resetErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {resetErr}
              </p>
            )}

            <div className="pt-1 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busyId === resetTarget.id}
                onClick={async () => {
                  setBusyId(resetTarget.id);
                  try {
                    await resetStaffPassword(resetTarget.id, { resetToFirstLogin: true });
                    setResetTarget(null);
                  } catch (err) {
                    setResetErr(err instanceof Error ? err.message : 'تعذر إعادة الضبط.');
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="text-xs font-medium text-[#103576] hover:underline cursor-pointer"
              >
                أو اجعله يختار كلمة سر عند الدخول القادم
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyId === resetTarget.id}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg cursor-pointer"
                >
                  حفظ الرقم السري
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {/* Confirm Permanent Deletion of Demo Items Modal (Admin only) */}
      {confirmDeleteDemosOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900">حذف النماذج التجريبية حذفاً نهائياً</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              سيتم حذف جميع النماذج التجريبية ({demoItems.length}) بشكل نهائي من المنصة ولن تعود للظهور مجدداً، مع الحفاظ على أي مفقودات حقيقية قمت بإضافتها.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingDemos}
                onClick={() => setConfirmDeleteDemosOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingDemos}
                onClick={handleConfirmPermanentDeleteDemos}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingDemos ? 'جارٍ الحذف النهائي...' : 'تأكيد الحذف النهائي'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
