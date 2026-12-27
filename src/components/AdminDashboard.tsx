import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  ImagePlus,
  Images,
  Layers,
  LogOut,
  Mail,
  MessageCircle,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useMojo } from '../context/MojoContext';
import {
  CATEGORY_LABELS,
  getItemImages,
  ITEM_STATUS_LABELS,
  MAX_ITEM_IMAGES,
  PRESET_GALLERY_IMAGES,
  type AdminClaimRecord,
  type ItemCategory,
  type LostItem,
} from '../types';
import {
  buildWhatsAppHref,
  buildWhatsAppPickupReady,
  compressGalleryImageToDataUrl,
  compressHeroImageToDataUrl,
  generateReferenceCode,
  getTodayIsoDate,
} from '../utils/validation';
import { ItemImage, ItemPhotoGallery } from './ItemImage';

interface AdminDashboardProps {
  onShareWhatsApp: (item: LostItem) => void;
}

type AdminTab = 'claims' | 'add' | 'inventory' | 'hero' | 'staff';

const MAX_BULK_ITEMS = 10;
const MAX_BULK_ITEM_IMAGES = 2;

interface BulkDraftItem {
  key: string;
  category: ItemCategory;
  referenceCode: string;
  description: string;
  images: string[];
}

export function AdminDashboard({ onShareWhatsApp }: AdminDashboardProps) {
  const {
    authReady,
    mgmtSession,
    isAdmin,
    isStaff,
    signInWithGoogle,
    signOutManagement,
    staffRevokedMessage,
    clearStaffRevokedMessage,
    staffList,
    addStaffMember,
    toggleStaffActive,
    deleteStaffMember,
    adminItems,
    allClaims,
    rosterStats,
    createLostItem,
    createLostItemsBatch,
    updateItemPhotos,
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
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // ---- Workspace state ----
  const [tab, setTab] = useState<AdminTab>('claims');

  // Add item form state (multi-photo up to 4 images)
  const [category, setCategory] = useState<ItemCategory>('jackets');
  const [referenceCode, setReferenceCode] = useState(generateReferenceCode());
  const [description, setDescription] = useState('');
  const [itemImages, setItemImages] = useState<string[]>([PRESET_GALLERY_IMAGES[0].url]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [formError, setFormError] = useState('');
  const [justPublishedItem, setJustPublishedItem] = useState<LostItem | null>(null);

  // Bulk upload state (up to 10 items together)
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('single');
  const [bulkDefaultCategory, setBulkDefaultCategory] = useState<ItemCategory>('jackets');
  const [bulkItems, setBulkItems] = useState<BulkDraftItem[]>([]);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');
  const [justPublishedBulk, setJustPublishedBulk] = useState<LostItem[]>([]);

  // Edit photos modal state (accessible to BOTH Admin and Team Members)
  const [photoEditTarget, setPhotoEditTarget] = useState<LostItem | null>(null);
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [editUploading, setEditUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editPhotoErr, setEditPhotoErr] = useState('');

  // Claims & inventory states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [handoverNotes, setHandoverNotes] = useState<Record<string, string>>({});
  const [directHandoverTarget, setDirectHandoverTarget] = useState<LostItem | null>(null);
  const [directRecipientName, setDirectRecipientName] = useState('');
  const [adminError, setAdminError] = useState('');

  // Staff team management (Admin only — Google email accounts saved permanently in Firestore)
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [addingStaff, setAddingStaff] = useState(false);
  const [staffFormMsg, setStaffFormMsg] = useState('');
  const [staffFormErr, setStaffFormErr] = useState('');

  // Hero image & permanent demo deletion (Admin & Team)
  const [heroDraftUrl, setHeroDraftUrl] = useState<string | null>(null);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroSaving, setHeroSaving] = useState(false);
  const [heroMsg, setHeroMsg] = useState('');
  const [heroErr, setHeroErr] = useState('');
  const [confirmDeleteDemosOpen, setConfirmDeleteDemosOpen] = useState(false);
  const [deletingDemos, setDeletingDemos] = useState(false);
  const [demoDeletedMsg, setDemoDeletedMsg] = useState('');

  // Reset tab if a team member tries to access team account management (Admin-only)
  useEffect(() => {
    if (isStaff && tab === 'staff') {
      setTab('claims');
    }
  }, [isStaff, tab]);

  // =========================================================================
  // LOGIN VIEW (ONE-CLICK GOOGLE SIGN-IN FOR ADMIN & AUTHORIZED TEAM)
  // =========================================================================
  if (!mgmtSession) {
    async function handleGoogleLogin() {
      setAuthError('');
      clearStaffRevokedMessage();
      setAuthBusy(true);
      try {
        await signInWithGoogle();
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.');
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
            <h1 className="text-2xl font-bold text-slate-900">دخول إدارة المنصة وفريق العمل</h1>
            <p className="text-xs text-slate-500">
              مدرسة ابن الجوزي للموهوبين · حفظ دائم ومباشر للصور والبيانات في قاعدة البيانات
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed text-center">
              سجّل الدخول بضغطة واحدة بحساب <strong>Google</strong> المعتمد لإدارة المدرسة أو أحد حسابات فريق العمل المضافة من قبل الإدارة.
            </p>

            {staffRevokedMessage && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                {staffRevokedMessage}
              </p>
            )}

            {authError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={authBusy || !authReady}
              onClick={() => void handleGoogleLogin()}
              className="w-full inline-flex items-center justify-center gap-3 py-3.5 px-5 text-sm font-semibold text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.7 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.15 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.22 3.2 12.18s4.01 8.98 8.97 8.98c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.29z"
                />
              </svg>
              <span>
                {!authReady
                  ? 'جارٍ التحقق من الجلسة...'
                  : authBusy
                    ? 'جارٍ فتح نافذة Google...'
                    : 'الدخول السريع بحساب Google'}
              </span>
            </button>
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

  const isPresetOnly = (imgs: string[]) =>
    imgs.length === 1 && PRESET_GALLERY_IMAGES.some((p) => p.url === imgs[0]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setFormError('');
    setUploadingImg(true);
    try {
      const baseList = isPresetOnly(itemImages) ? [] : itemImages;
      const slotsLeft = MAX_ITEM_IMAGES - baseList.length;
      if (slotsLeft <= 0) {
        setFormError(`الحد الأقصى للصور لكل قطعة هو ${MAX_ITEM_IMAGES} صور.`);
        return;
      }
      const selected = files.slice(0, slotsLeft);
      const uploaded: string[] = [];
      for (const file of selected) {
        const dataUrl = await compressGalleryImageToDataUrl(file);
        uploaded.push(dataUrl);
      }
      setItemImages([...baseList, ...uploaded].slice(0, MAX_ITEM_IMAGES));
      if (files.length > slotsLeft) {
        setFormError(`تمت إضافة ${slotsLeft} صور فقط (الحد الأقصى ${MAX_ITEM_IMAGES} صور لكل قطعة).`);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر معالجة الصورة.');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  }

  function openPhotoEditor(item: LostItem) {
    setPhotoEditTarget(item);
    setEditPhotos(getItemImages(item));
    setEditPhotoErr('');
  }

  async function handleEditPhotosUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setEditPhotoErr('');
    setEditUploading(true);
    try {
      const baseList = isPresetOnly(editPhotos) ? [] : editPhotos;
      const slotsLeft = MAX_ITEM_IMAGES - baseList.length;
      if (slotsLeft <= 0) {
        setEditPhotoErr(`الحد الأقصى للصور لكل قطعة هو ${MAX_ITEM_IMAGES} صور.`);
        return;
      }
      const selected = files.slice(0, slotsLeft);
      const uploaded: string[] = [];
      for (const file of selected) {
        const dataUrl = await compressGalleryImageToDataUrl(file);
        uploaded.push(dataUrl);
      }
      setEditPhotos([...baseList, ...uploaded].slice(0, MAX_ITEM_IMAGES));
      if (files.length > slotsLeft) {
        setEditPhotoErr(`تمت إضافة ${slotsLeft} صور فقط (الحد الأقصى ${MAX_ITEM_IMAGES} صور).`);
      }
    } catch (err) {
      setEditPhotoErr(err instanceof Error ? err.message : 'تعذر معالجة الصورة المختارة.');
    } finally {
      setEditUploading(false);
      e.target.value = '';
    }
  }

  async function handleReplaceEditPhoto(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditPhotoErr('');
    setEditUploading(true);
    try {
      const dataUrl = await compressGalleryImageToDataUrl(file);
      setEditPhotos((prev) => prev.map((img, i) => (i === index ? dataUrl : img)));
    } catch (err) {
      setEditPhotoErr(err instanceof Error ? err.message : 'تعذر استبدال الصورة.');
    } finally {
      setEditUploading(false);
      e.target.value = '';
    }
  }

  async function handleSaveEditedPhotos() {
    if (!photoEditTarget) return;
    setEditPhotoErr('');
    setEditSaving(true);
    try {
      await updateItemPhotos(photoEditTarget, editPhotos);
      setPhotoEditTarget(null);
    } catch (err) {
      setEditPhotoErr(err instanceof Error ? err.message : 'تعذر حفظ الصور الجديدة.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handlePublishItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setJustPublishedItem(null);
    const autoTitle = CATEGORY_LABELS[category];
    const cleanRef = referenceCode.trim().toUpperCase();
    const cleanDesc = description.trim();
    if (!/^MJ-[A-Z0-9]{3,10}$/.test(cleanRef)) {
      setFormError('يرجى توليد الرقم المرجعي أو إدخاله بصيغة صحيحة (مثال: MJ-1234).');
      return;
    }
    setSavingItem(true);
    try {
      const created = await createLostItem({
        title: autoTitle,
        category,
        foundLocation: 'داخل المدرسة',
        foundDate: getTodayIsoDate(),
        referenceCode: cleanRef,
        description: cleanDesc,
        imageUrl: itemImages[0] ?? '',
        images: itemImages,
      });
      setJustPublishedItem(created);
      setDescription('');
      setItemImages([PRESET_GALLERY_IMAGES[0].url]);
      setReferenceCode(generateReferenceCode());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ القطعة، يرجى التحقق من البيانات.');
    } finally {
      setSavingItem(false);
    }
  }

  function generateUniqueBulkRef(used: Set<string>): string {
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = generateReferenceCode();
      if (!used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    const fallback = `MJ-${Math.floor(1000 + Math.random() * 8999)}`;
    used.add(fallback);
    return fallback;
  }

  function getUsedBulkRefs(extra: BulkDraftItem[] = bulkItems): Set<string> {
    const used = new Set<string>();
    for (const it of adminItems) {
      if (it.referenceCode) used.add(it.referenceCode.trim().toUpperCase());
    }
    for (const row of extra) {
      if (row.referenceCode) used.add(row.referenceCode.trim().toUpperCase());
    }
    return used;
  }

  async function handleBulkMultiImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setBulkError('');
    setBulkNotice('');
    setJustPublishedBulk([]);

    const slotsLeft = MAX_BULK_ITEMS - bulkItems.length;
    if (slotsLeft <= 0) {
      setBulkError(`الحد الأقصى للرفع الجماعي في المرة الواحدة هو ${MAX_BULK_ITEMS} أصناف.`);
      e.target.value = '';
      return;
    }

    setBulkUploading(true);
    try {
      const selected = files.slice(0, slotsLeft);
      const usedRefs = getUsedBulkRefs(bulkItems);
      const added: BulkDraftItem[] = [];

      for (let i = 0; i < selected.length; i++) {
        const dataUrl = await compressGalleryImageToDataUrl(selected[i]);
        added.push({
          key: `bulk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
          category: bulkDefaultCategory,
          referenceCode: generateUniqueBulkRef(usedRefs),
          description: '',
          images: [dataUrl],
        });
      }

      setBulkItems((prev) => [...prev, ...added].slice(0, MAX_BULK_ITEMS));
      if (files.length > slotsLeft) {
        setBulkNotice(
          `تمت إضافة ${slotsLeft} أصناف فقط للوصول إلى الحد الأقصى (${MAX_BULK_ITEMS} أصناف في الدفعة الواحدة).`,
        );
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'تعذر معالجة الصور المختارة.');
    } finally {
      setBulkUploading(false);
      e.target.value = '';
    }
  }

  function handleAddEmptyBulkRow() {
    setBulkError('');
    setBulkNotice('');
    setJustPublishedBulk([]);
    if (bulkItems.length >= MAX_BULK_ITEMS) {
      setBulkError(`الحد الأقصى للرفع الجماعي هو ${MAX_BULK_ITEMS} أصناف معاً.`);
      return;
    }
    const usedRefs = getUsedBulkRefs(bulkItems);
    const presetForCategory =
      PRESET_GALLERY_IMAGES.find((p) => p.category === bulkDefaultCategory)?.url ??
      PRESET_GALLERY_IMAGES[0].url;
    setBulkItems((prev) => [
      ...prev,
      {
        key: `bulk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        category: bulkDefaultCategory,
        referenceCode: generateUniqueBulkRef(usedRefs),
        description: '',
        images: [presetForCategory],
      },
    ]);
  }

  async function handleAddBulkRowPhotos(
    rowKey: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const target = bulkItems.find((r) => r.key === rowKey);
    if (!target) {
      e.target.value = '';
      return;
    }

    setBulkError('');
    setBulkNotice('');
    const baseList = isPresetOnly(target.images) ? [] : target.images;
    const slotsLeft = MAX_BULK_ITEM_IMAGES - baseList.length;
    if (slotsLeft <= 0) {
      setBulkError(`الحد الأقصى للصور لكل صنف في الرفع الجماعي هو ${MAX_BULK_ITEM_IMAGES} صور.`);
      e.target.value = '';
      return;
    }

    setBulkUploading(true);
    try {
      const selected = files.slice(0, slotsLeft);
      const uploaded: string[] = [];
      for (const file of selected) {
        const dataUrl = await compressGalleryImageToDataUrl(file);
        uploaded.push(dataUrl);
      }
      setBulkItems((prev) =>
        prev.map((row) => {
          if (row.key !== rowKey) return row;
          const currentBase = isPresetOnly(row.images) ? [] : row.images;
          return {
            ...row,
            images: [...currentBase, ...uploaded].slice(0, MAX_BULK_ITEM_IMAGES),
          };
        }),
      );
      if (files.length > slotsLeft) {
        setBulkNotice(
          `تمت إضافة ${slotsLeft} صورة فقط لهذا الصنف (الحد الأقصى صورتان لكل صنف في الرفع الجماعي).`,
        );
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'تعذر معالجة صور الصنف.');
    } finally {
      setBulkUploading(false);
      e.target.value = '';
    }
  }

  async function handleReplaceBulkRowPhotoAt(
    rowKey: string,
    photoIndex: number,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkError('');
    setBulkUploading(true);
    try {
      const dataUrl = await compressGalleryImageToDataUrl(file);
      setBulkItems((prev) =>
        prev.map((row) => {
          if (row.key !== rowKey) return row;
          const next = [...row.images];
          next[photoIndex] = dataUrl;
          return { ...row, images: next.slice(0, MAX_BULK_ITEM_IMAGES) };
        }),
      );
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'تعذر تحديث صورة الصنف.');
    } finally {
      setBulkUploading(false);
      e.target.value = '';
    }
  }

  function handleRemoveBulkRowPhotoAt(rowKey: string, photoIndex: number) {
    setBulkItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        const remaining = row.images.filter((_, i) => i !== photoIndex);
        return { ...row, images: remaining };
      }),
    );
  }

  function handlePromoteBulkRowPhoto(rowKey: string, photoIndex: number) {
    setBulkItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey || photoIndex <= 0 || photoIndex >= row.images.length) return row;
        const next = [...row.images];
        const [picked] = next.splice(photoIndex, 1);
        return { ...row, images: [picked, ...next] };
      }),
    );
  }

  function handleUpdateBulkRow(
    rowKey: string,
    patch: Partial<Pick<BulkDraftItem, 'category' | 'referenceCode' | 'description'>>,
  ) {
    setBulkItems((prev) =>
      prev.map((row) => (row.key === rowKey ? { ...row, ...patch } : row)),
    );
  }

  function handleRemoveBulkRow(rowKey: string) {
    setBulkItems((prev) => prev.filter((row) => row.key !== rowKey));
    setBulkNotice('');
  }

  function handleApplyDefaultCategoryToAll() {
    if (bulkItems.length === 0) return;
    setBulkItems((prev) => prev.map((row) => ({ ...row, category: bulkDefaultCategory })));
    setBulkNotice(`تم تطبيق تصنيف «${CATEGORY_LABELS[bulkDefaultCategory]}» على جميع الأصناف.`);
  }

  async function handlePublishBulkItems(e: React.FormEvent) {
    e.preventDefault();
    setBulkError('');
    setBulkNotice('');
    setJustPublishedBulk([]);

    if (bulkItems.length === 0) {
      setBulkError('يرجى اختيار صور أو إضافة صنف واحد على الأقل قبل النشر.');
      return;
    }
    if (bulkItems.length > MAX_BULK_ITEMS) {
      setBulkError(`يمكن نشر حتى ${MAX_BULK_ITEMS} أصناف كحد أقصى في المرة الواحدة.`);
      return;
    }

    const seenRefs = new Set<string>();
    const today = getTodayIsoDate();
    const payload = [];

    for (let i = 0; i < bulkItems.length; i++) {
      const row = bulkItems[i];
      const cleanRef = row.referenceCode.trim().toUpperCase();
      if (!/^MJ-[A-Z0-9]{3,10}$/.test(cleanRef)) {
        setBulkError(
          `الرقم المرجعي في الصنف رقم ${i + 1} غير صحيح (يجب أن يكون بصيغة MJ-1234).`,
        );
        return;
      }
      if (seenRefs.has(cleanRef)) {
        setBulkError(`الرقم المرجعي (${cleanRef}) مكرر داخل القائمة، يرجى تغييره.`);
        return;
      }
      seenRefs.add(cleanRef);

      const rowImages = row.images.filter(Boolean).slice(0, MAX_BULK_ITEM_IMAGES);
      payload.push({
        title: CATEGORY_LABELS[row.category],
        category: row.category,
        foundLocation: 'داخل المدرسة',
        foundDate: today,
        referenceCode: cleanRef,
        description: row.description.trim(),
        imageUrl: rowImages[0] ?? '',
        images: rowImages,
      });
    }

    setBulkSaving(true);
    try {
      const created = await createLostItemsBatch(payload);
      setJustPublishedBulk(created);
      setBulkItems([]);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'تعذر نشر الأصناف في قاعدة البيانات، يرجى إعادة المحاولة.',
      );
    } finally {
      setBulkSaving(false);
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
    const cleanRecipient = directRecipientName.trim();
    if (cleanRecipient.length < 2) {
      setAdminError('يرجى كتابة اسم الطالب المستلم.');
      return;
    }
    setBusyId(directHandoverTarget.id);
    try {
      await markItemReceivedDirectly(directHandoverTarget, cleanRecipient);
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
    const cleanName = newStaffName.trim();
    const cleanEmail = newStaffEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setStaffFormErr('يرجى إدخال اسم عضو فريق العمل (حرفين على الأقل).');
      return;
    }
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanEmail)) {
      setStaffFormErr('يرجى إدخال بريد إلكتروني (Google / Gmail) بصيغة صحيحة.');
      return;
    }
    setAddingStaff(true);
    try {
      await addStaffMember({
        name: cleanName,
        email: cleanEmail,
      });
      setStaffFormMsg(
        `تم منح «${cleanName}» (${cleanEmail}) صلاحية كاملة في المنصة. يمكنه الآن الدخول بضغطة واحدة عبر حساب Google.`,
      );
      setNewStaffName('');
      setNewStaffEmail('');
    } catch (err) {
      setStaffFormErr(err instanceof Error ? err.message : 'تعذر إضافة عضو فريق العمل.');
    } finally {
      setAddingStaff(false);
    }
  }

  return (
    <section className="max-w-7xl mx-auto py-10 px-4 sm:px-6 lg:px-8 space-y-8">
      {/* Header & Role Context */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#103576]">
              {isAdmin ? 'حساب الإدارة' : 'فريق العمل (صلاحية كاملة)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-700">{mgmtSession.name}</span>
            {isStaff && (
              <>
                <span aria-hidden="true">·</span>
                <span>صلاحية كاملة: النشر، الصور، التسليم، الحذف، إدارة الطلبات وصورة الواجهة</span>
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
          {demoItems.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteDemosOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف النماذج التجريبية نهائياً ({demoItems.length})</span>
            </button>
          )}

          {adminItems.length === 0 && !demosPermanentlyDeleted && (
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
                              ? 'تم التسليم'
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
                            <span>{isBusy ? 'جارٍ التأكيد...' : 'اعتماد التسليم (تم التسليم)'}</span>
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

      {/* TAB 2: Add New Lost Item (Single or Bulk up to 10 items) */}
      {tab === 'add' && (
        <div className="space-y-6">
          {/* Mode Switcher: Single Item vs Bulk Upload (up to 10 items) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="inline-flex bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setAddMode('single')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  addMode === 'single'
                    ? 'bg-white text-[#103576] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>إضافة قطعة واحدة</span>
              </button>
              <button
                type="button"
                onClick={() => setAddMode('bulk')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  addMode === 'bulk'
                    ? 'bg-white text-[#103576] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>رفع جماعي (حتى {MAX_BULK_ITEMS} أصناف معاً)</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {addMode === 'single'
                ? 'أضف قطعة واحدة مع إمكانية إرفاق حتى 4 صور لها.'
                : `ارفع حتى ${MAX_BULK_ITEMS} أصناف معاً مع إمكانية إرفاق حتى صورتين لكل صنف.`}
            </p>
          </div>

          {addMode === 'bulk' ? (
            <form
              onSubmit={handlePublishBulkItems}
              className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    رفع جماعي للمفقودات (حتى {MAX_BULK_ITEMS} أصناف معاً)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    اختر حتى {MAX_BULK_ITEMS} صور دفعة واحدة لتجهيز الأصناف، ويمكنك إضافة صورة ثانية لكل صنف (حتى صورتين للقطعة الواحدة) قبل النشر المباشر في قاعدة البيانات.
                  </p>
                </div>
                <span
                  className="font-mono text-sm font-bold text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3 py-1.5 tabular-nums shrink-0"
                  dir="ltr"
                >
                  {bulkItems.length} / {MAX_BULK_ITEMS}
                </span>
              </div>

              {justPublishedBulk.length > 0 && (
                <div className="p-4 bg-[#103576]/8 border border-[#103576]/20 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm text-[#103576] space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        تم نشر {justPublishedBulk.length} أصناف بنجاح في منصة موجود وحفظها دائماً.
                      </span>
                    </p>
                    <p className="text-xs text-[#103576]/85 font-mono" dir="ltr">
                      {justPublishedBulk.map((item) => item.referenceCode).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('inventory')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>عرض في سجل القطع</span>
                  </button>
                </div>
              )}

              {/* Bulk Controls Bar */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl items-end">
                <div className="lg:col-span-5">
                  <label
                    className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg transition-colors ${
                      bulkUploading || bulkItems.length >= MAX_BULK_ITEMS
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        : 'text-white bg-[#103576] hover:bg-[#0B2554] cursor-pointer'
                    }`}
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {bulkUploading
                        ? 'جارٍ تجهيز وضغط الصور...'
                        : bulkItems.length >= MAX_BULK_ITEMS
                          ? `اكتمل الحد الأقصى (${MAX_BULK_ITEMS} أصناف)`
                          : `اختيار صور الأصناف (حتى ${MAX_BULK_ITEMS - bulkItems.length} صورة)`}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={bulkUploading || bulkItems.length >= MAX_BULK_ITEMS}
                      onChange={handleBulkMultiImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="lg:col-span-4 flex items-end gap-2">
                  <div className="flex-1">
                    <label
                      htmlFor="bulk-default-cat"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      التصنيف الافتراضي للأصناف
                    </label>
                    <select
                      id="bulk-default-cat"
                      value={bulkDefaultCategory}
                      onChange={(e) => setBulkDefaultCategory(e.target.value as ItemCategory)}
                      className="w-full px-3 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                    >
                      {(Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((key) => (
                        <option key={key} value={key}>
                          {CATEGORY_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={bulkItems.length === 0}
                    onClick={handleApplyDefaultCategoryToAll}
                    className="px-3 py-2.5 text-xs font-medium text-[#103576] bg-white hover:bg-[#103576]/8 disabled:opacity-50 border border-[#103576]/25 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    تطبيق على الكل
                  </button>
                </div>

                <div className="lg:col-span-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkUploading || bulkItems.length >= MAX_BULK_ITEMS}
                    onClick={handleAddEmptyBulkRow}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة صنف يدوي</span>
                  </button>
                  {bulkItems.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkSaving || bulkUploading}
                      onClick={() => {
                        setBulkItems([]);
                        setBulkError('');
                        setBulkNotice('');
                      }}
                      title="مسح القائمة"
                      className="px-2.5 py-2.5 text-xs font-medium text-red-600 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {bulkNotice && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                  {bulkNotice}
                </p>
              )}

              {bulkError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {bulkError}
                </p>
              )}

              {/* Draft Items Grid */}
              {bulkItems.length === 0 ? (
                <div className="border-2 border-dashed border-slate-200 rounded-xl p-10 text-center space-y-2">
                  <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    لا توجد أصناف في قائمة الرفع الجماعي بعد
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    اضغط على «اختيار صور الأصناف» وحدد من صورة واحدة حتى {MAX_BULK_ITEMS} صور دفعة واحدة، أو أضف الأصناف يدوياً لتجهيزها ونشرها معاً.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {bulkItems.map((row, idx) => (
                    <div
                      key={row.key}
                      className="border border-slate-200 rounded-xl p-4 bg-white flex flex-col sm:flex-row gap-4 items-start"
                    >
                      {/* Dual-Photo Column (Up to 2 photos per item, like Single Upload) */}
                      <div className="w-full sm:w-44 shrink-0 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-700">صور الصنف</span>
                          <span className="font-mono tabular-nums" dir="ltr">
                            {row.images.length}/{MAX_BULK_ITEM_IMAGES}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {[0, 1].map((slotIdx) => {
                            const imgSrc = row.images[slotIdx];
                            if (imgSrc) {
                              return (
                                <div
                                  key={`${row.key}-slot-${slotIdx}`}
                                  className="space-y-1"
                                >
                                  <div className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                                    <ItemImage
                                      src={imgSrc}
                                      alt={`صنف ${idx + 1} - صورة ${slotIdx + 1}`}
                                      category={row.category}
                                    />
                                    <span className="absolute top-1 right-1 px-1.5 py-0.5 text-[9px] font-bold bg-slate-900/80 text-white rounded font-mono tabular-nums">
                                      {slotIdx === 0 ? 'رئيسية' : '2'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveBulkRowPhotoAt(row.key, slotIdx)}
                                      aria-label={`حذف الصورة ${slotIdx + 1}`}
                                      className="absolute top-1 left-1 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[10px]">
                                    <label className="text-[#103576] hover:underline font-medium cursor-pointer">
                                      تغيير
                                      <input
                                        type="file"
                                        accept="image/*"
                                        disabled={bulkUploading}
                                        onChange={(e) =>
                                          void handleReplaceBulkRowPhotoAt(row.key, slotIdx, e)
                                        }
                                        className="sr-only"
                                      />
                                    </label>
                                    {slotIdx === 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handlePromoteBulkRowPhoto(row.key, 1)}
                                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                                      >
                                        رئيسية
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <label
                                key={`${row.key}-slot-${slotIdx}`}
                                className={`aspect-square rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1 p-1.5 text-center transition-colors ${
                                  bulkUploading
                                    ? 'border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed'
                                    : 'border-slate-300 hover:border-[#103576] hover:bg-[#103576]/5 text-slate-500 hover:text-[#103576] cursor-pointer'
                                }`}
                              >
                                <Plus className="w-4 h-4" />
                                <span className="text-[10px] font-medium leading-tight">
                                  {slotIdx === 0 ? 'إضافة صورة' : 'صورة ثانية'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  disabled={bulkUploading}
                                  onChange={(e) => void handleAddBulkRowPhotos(row.key, e)}
                                  className="sr-only"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Row Fields (No Title Input — derived from category) */}
                      <div className="flex-1 w-full space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            #{idx + 1} · {CATEGORY_LABELS[row.category]}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveBulkRow(row.key)}
                            aria-label={`حذف الصنف رقم ${idx + 1}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>إزالة</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              التصنيف
                            </label>
                            <select
                              value={row.category}
                              onChange={(e) =>
                                handleUpdateBulkRow(row.key, {
                                  category: e.target.value as ItemCategory,
                                })
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                            >
                              {(Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((key) => (
                                <option key={key} value={key}>
                                  {CATEGORY_LABELS[key]}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              الرقم المرجعي
                            </label>
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                dir="ltr"
                                required
                                value={row.referenceCode}
                                onChange={(e) =>
                                  handleUpdateBulkRow(row.key, {
                                    referenceCode: e.target.value.toUpperCase(),
                                  })
                                }
                                className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono uppercase text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const used = getUsedBulkRefs(bulkItems);
                                  handleUpdateBulkRow(row.key, {
                                    referenceCode: generateUniqueBulkRef(used),
                                  });
                                }}
                                title="توليد رقم مرجعي جديد"
                                className="px-2 py-2 text-[#103576] bg-[#103576]/8 hover:bg-[#103576]/15 border border-[#103576]/20 rounded-lg transition-colors cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            مكان ووصف القطعة <span className="text-slate-400">(اختياري)</span>
                          </label>
                          <input
                            type="text"
                            maxLength={600}
                            placeholder="مثال: الساحة الرئيسية — اللون أو أي تفاصيل إضافية..."
                            value={row.description}
                            onChange={(e) =>
                              handleUpdateBulkRow(row.key, { description: e.target.value })
                            }
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Bulk Submit Bar */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  يُسجّل تاريخ الإعلان تلقائياً بتاريخ اليوم (
                  <span className="font-mono tabular-nums">{getTodayIsoDate()}</span>) لجميع الأصناف.
                </p>
                <button
                  type="submit"
                  disabled={bulkSaving || bulkUploading || bulkItems.length === 0}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-55 rounded-lg transition-colors cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>
                    {bulkSaving
                      ? 'جارٍ نشر الأصناف في المنصة...'
                      : `نشر الأصناف (${bulkItems.length}) في منصة موجود`}
                  </span>
                </button>
              </div>
            </form>
          ) : (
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
                  الرقم المرجعي <span className="text-red-600">*</span>
                  <span className="text-xs font-normal text-slate-400 mr-1.5">(إلزامي)</span>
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
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#103576] bg-[#103576]/8 hover:bg-[#103576]/15 border border-[#103576]/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>توليد</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="add-desc"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  مكان ووصف القطعة
                  <span className="text-xs font-normal text-slate-400 mr-1.5">(اختياري)</span>
                </label>
                <textarea
                  id="add-desc"
                  rows={3}
                  maxLength={600}
                  placeholder="مثال: عُثر عليها في الساحة الرئيسية — اللون كحلي أو أي تفاصيل تساعد الطالب على التعرف على القطعة..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
                <p className="text-xs text-slate-400 mt-1.5">
                  يُسجّل تاريخ الإعلان تلقائياً بتاريخ اليوم (<span className="font-mono tabular-nums">{getTodayIsoDate()}</span>) فور النشر.
                </p>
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

          {/* Multi-Image Selection & Upload Column */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">صور القطعة</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  يمكنك إضافة حتى {MAX_ITEM_IMAGES} صور — الضغط على الصورة ينتقل للصورة التالية.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0" dir="ltr">
                {itemImages.length}/{MAX_ITEM_IMAGES}
              </span>
            </div>

            <div className="rounded-lg overflow-hidden">
              <ItemPhotoGallery
                images={itemImages}
                alt={CATEGORY_LABELS[category] || 'معاينة صور القطعة'}
                category={category}
                className="[&>button]:rounded-lg [&>button]:border [&>button]:border-slate-200/80"
                showHint
              />
            </div>

            {/* Attached photos management thumbnails */}
            {itemImages.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {itemImages.map((imgSrc, idx) => (
                  <div
                    key={`${idx}-${imgSrc.slice(0, 20)}`}
                    className="relative group aspect-square rounded-md overflow-hidden border border-slate-200 bg-slate-100"
                  >
                    <ItemImage src={imgSrc} alt={`صورة ${idx + 1}`} category={category} />
                    {idx === 0 ? (
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-semibold bg-[#103576] text-white rounded">
                        رئيسية
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setItemImages((prev) => {
                            const next = [...prev];
                            const [picked] = next.splice(idx, 1);
                            return [picked, ...next];
                          });
                        }}
                        title="تعيين كصورة رئيسية"
                        className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-medium bg-slate-900/75 text-white hover:bg-[#103576] rounded cursor-pointer"
                      >
                        رئيسية
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setItemImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`حذف الصورة رقم ${idx + 1}`}
                      className="absolute top-1 left-1 w-5 h-5 rounded-full bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                itemImages.length >= MAX_ITEM_IMAGES && !isPresetOnly(itemImages)
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200/80 cursor-pointer'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>
                {uploadingImg
                  ? 'جارٍ تجهيز الصور...'
                  : itemImages.length > 0 && !isPresetOnly(itemImages)
                    ? `إضافة صورة أخرى (${itemImages.length}/${MAX_ITEM_IMAGES})`
                    : `رفع صور من الجهاز أو الكاميرا (حتى ${MAX_ITEM_IMAGES} صور)`}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={
                  uploadingImg ||
                  (itemImages.length >= MAX_ITEM_IMAGES && !isPresetOnly(itemImages))
                }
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
                      setItemImages((prev) => {
                        if (prev.length === 0 || isPresetOnly(prev)) return [preset.url];
                        if (prev.includes(preset.url)) return prev;
                        if (prev.length < MAX_ITEM_IMAGES) return [...prev, preset.url];
                        return [preset.url, ...prev.slice(1)];
                      });
                      setCategory(preset.category);
                    }}
                    title={preset.label}
                    className={`aspect-square rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                      itemImages.includes(preset.url)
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
        </div>
      )}

      {/* TAB 3: Inventory Table (Full operational permissions for Admin & Team) */}
      {tab === 'inventory' && (
        <div className="space-y-4">
          {demoItems.length > 0 && (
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
                {!demosPermanentlyDeleted && (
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
                  const photosCount = getItemImages(item).length;
                  return (
                    <div
                      key={item.id}
                      className={`p-4 space-y-3 ${isHidden ? 'bg-slate-50/90' : 'bg-white'}`}
                    >
                      <div className={`flex items-start gap-3 ${isHidden ? 'opacity-75' : ''}`}>
                        <button
                          type="button"
                          onClick={() => openPhotoEditor(item)}
                          title="إضافة أو تغيير صور القطعة"
                          className="relative w-16 h-12 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200/60 cursor-pointer"
                        >
                          <ItemImage
                            src={item.imageUrl}
                            alt={item.title}
                            category={item.category}
                          />
                          {photosCount > 1 && (
                            <span
                              dir="ltr"
                              className="absolute bottom-0.5 right-0.5 px-1 rounded bg-slate-900/80 text-white text-[10px] font-mono font-semibold"
                            >
                              {photosCount}
                            </span>
                          )}
                        </button>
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

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openPhotoEditor(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#103576] bg-[#103576]/8 hover:bg-[#103576]/15 rounded-md transition-colors cursor-pointer"
                        >
                          <Images className="w-3.5 h-3.5" />
                          <span>{photosCount > 1 ? `الصور (${photosCount})` : 'تغيير الصور'}</span>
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
                            <span>تم التسليم</span>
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
                    const photosCount = getItemImages(item).length;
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
                            <button
                              type="button"
                              onClick={() => openPhotoEditor(item)}
                              title="إضافة أو تغيير صور القطعة"
                              className="relative w-12 h-9 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200/60 cursor-pointer"
                            >
                              <ItemImage
                                src={item.imageUrl}
                                alt={item.title}
                                category={item.category}
                              />
                              {photosCount > 1 && (
                                <span
                                  dir="ltr"
                                  className="absolute bottom-0.5 right-0.5 px-1 rounded bg-slate-900/80 text-white text-[9px] font-mono font-semibold leading-tight"
                                >
                                  {photosCount}
                                </span>
                              )}
                            </button>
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

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openPhotoEditor(item)}
                              title="إضافة أو تغيير صور القطعة"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#103576] bg-[#103576]/8 hover:bg-[#103576]/15 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Images className="w-3.5 h-3.5" />
                              <span>{photosCount > 1 ? `الصور (${photosCount})` : 'الصور'}</span>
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
                                <span>تم التسليم</span>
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
                              title="حذف القطعة"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      {/* TAB: Homepage Hero Image Settings (Full permission for Admin & Team) */}
      {tab === 'hero' && (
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

      {/* TAB 4: Delegated Google Team Management (STRICTLY ADMIN ONLY — PERMANENT FIRESTORE) */}
      {tab === 'staff' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Add Team Member Google Email Form */}
          <form
            onSubmit={handleAddStaff}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">منح صلاحية لفريق العمل (صلاحية كاملة)</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                أضف اسم عضو فريق العمل وبريده الإلكتروني (Google / Gmail) ليتمكن من الدخول بضغطة زر واحدة وحفظ القطع والصور مباشرة في قاعدة البيانات، مع إمكانية إيقاف الصلاحية أو إعادتها في أي لحظة.
              </p>
            </div>

            <div>
              <label
                htmlFor="new-staff-name"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                الاسم
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-staff-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="مثال: أحمد الغامدي"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="new-staff-email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                بريد Google الإلكتروني
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-staff-email"
                  type="email"
                  dir="ltr"
                  required
                  maxLength={120}
                  placeholder="member@gmail.com"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  className="w-full pr-10 pl-3.5 py-2.5 text-sm font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                />
              </div>
            </div>

            {staffFormErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {staffFormErr}
              </p>
            )}
            {staffFormMsg && (
              <p className="text-xs text-[#103576] bg-[#103576]/8 border border-[#103576]/20 rounded-lg px-3.5 py-2.5 leading-relaxed">
                {staffFormMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={addingStaff || newStaffName.trim().length < 2 || !newStaffEmail.includes('@')}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{addingStaff ? 'جارٍ الحفظ...' : 'إضافة ومنح الصلاحية الكاملة'}</span>
            </button>
          </form>

          {/* Authorized Team Members List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  أعضاء فريق العمل المعتمدون ({staffList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  محفوظة بشكل دائم في قاعدة البيانات — يمكنك تفعيل أو إيقاف الصلاحية فورياً.
                </p>
              </div>
            </div>

            {staffList.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا يوجد أعضاء في فريق العمل بعد. أضف أول بريد Google من النموذج الجانبي لمنحه صلاحية كاملة.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {staffList.map((member) => {
                  const isBusy = busyId === member.id;

                  return (
                    <div key={member.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-bold text-slate-900">{member.name}</p>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`text-xs font-semibold ${
                              member.active ? 'text-[#103576]' : 'text-red-700'
                            }`}
                          >
                            {member.active ? 'صلاحية كاملة مفعّلة' : 'موقوف مؤقتاً'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-500" dir="ltr">
                          {member.email}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setAdminError('');
                            setBusyId(member.id);
                            try {
                              await toggleStaffActive(member.id, !member.active);
                            } catch (err) {
                              setAdminError(
                                err instanceof Error ? err.message : 'تعذر تحديث الصلاحية.',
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
                              <span>إيقاف الصلاحية</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>تفعيل الصلاحية</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setAdminError('');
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
            <h3 className="text-lg font-bold text-slate-900">تأكيد تسليم القطعة (تم التسليم)</h3>
            <p className="text-xs text-slate-600">
              القطعة: <strong>{directHandoverTarget.title}</strong> (
              <span className="font-mono">{directHandoverTarget.referenceCode}</span>)
            </p>
            <div>
              <label
                htmlFor="direct-recipient"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                اسم الطالب المستلم <span className="text-red-600">*</span>
              </label>
              <input
                id="direct-recipient"
                type="text"
                required
                minLength={2}
                maxLength={100}
                autoFocus
                placeholder="مثال: عمر الحازمي — الرابع 1"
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
                disabled={busyId === directHandoverTarget.id || directRecipientName.trim().length < 2}
                className="px-5 py-2 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                تأكيد تم التسليم
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Permanent Deletion of Demo Items Modal */}
      {confirmDeleteDemosOpen && (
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
      {/* Item Photos Manager Modal (Full permission for BOTH Admin and Student Team) */}
      {photoEditTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-item-photos-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 z-10 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 id="edit-item-photos-title" className="text-base font-bold text-slate-900">
                  إضافة وتغيير صور القطعة
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {photoEditTarget.title} ·{' '}
                  <span className="font-mono">{photoEditTarget.referenceCode}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoEditTarget(null)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg overflow-hidden">
                <ItemPhotoGallery
                  images={editPhotos}
                  alt={photoEditTarget.title}
                  category={photoEditTarget.category}
                  className="[&>button]:rounded-lg [&>button]:border [&>button]:border-slate-200/80"
                  showHint
                />
              </div>

              {editPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {editPhotos.map((imgSrc, idx) => (
                    <div
                      key={`${idx}-${imgSrc.slice(0, 20)}`}
                      className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-slate-100">
                        <ItemImage
                          src={imgSrc}
                          alt={`صورة ${idx + 1}`}
                          category={photoEditTarget.category}
                        />
                        {idx === 0 && (
                          <span className="absolute top-1 right-1 px-1.5 py-0.5 text-[10px] font-semibold bg-[#103576] text-white rounded">
                            رئيسية
                          </span>
                        )}
                      </div>
                      <div className="p-1.5 flex items-center justify-between gap-1 text-[11px]">
                        <label className="text-[#103576] hover:underline font-medium cursor-pointer">
                          تغيير
                          <input
                            type="file"
                            accept="image/*"
                            disabled={editUploading}
                            onChange={(e) => void handleReplaceEditPhoto(idx, e)}
                            className="sr-only"
                          />
                        </label>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditPhotos((prev) => {
                                const next = [...prev];
                                const [picked] = next.splice(idx, 1);
                                return [picked, ...next];
                              });
                            }}
                            className="text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            رئيسية
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditPhotos((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <label
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  editPhotos.length >= MAX_ITEM_IMAGES && !isPresetOnly(editPhotos)
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'text-slate-700 bg-slate-100 hover:bg-slate-200/80 cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>
                  {editUploading
                    ? 'جارٍ تجهيز الصور...'
                    : `إضافة صورة جديدة (${editPhotos.length}/${MAX_ITEM_IMAGES})`}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={
                    editUploading ||
                    (editPhotos.length >= MAX_ITEM_IMAGES && !isPresetOnly(editPhotos))
                  }
                  onChange={handleEditPhotosUpload}
                  className="sr-only"
                />
              </label>

              {editPhotoErr && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {editPhotoErr}
                </p>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={editSaving}
                  onClick={() => setPhotoEditTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={editSaving || editUploading}
                  onClick={() => void handleSaveEditedPhotos()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editSaving ? 'جارٍ الحفظ...' : 'حفظ الصور'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
