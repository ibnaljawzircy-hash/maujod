import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  HERO_IMAGE_URL,
  type AdminClaimRecord,
  type ItemCategory,
  type LostItem,
  type StaffMember,
} from '../types';
import { FIELD_LIMITS, sanitizeText } from '../utils/validation';

export interface CloudSiteSettings {
  heroImageUrl: string;
  demosPermanentlyDeleted: boolean;
  visitCount: number;
  ratingSum: number;
  ratingCount: number;
  updatedAt: string;
}

const STARTER_CLOUD_ITEMS: ReadonlyArray<{
  title: string;
  category: ItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
}> = [
  {
    title: 'جاكيت مدرسي كحلي بسحاب أمامي',
    category: 'jackets',
    description:
      'جاكيت قطني مبطن باللون الكحلي الداكن مع قبعة، عُثر عليه مطوياً على مقاعد الساحة بعد الفسحة الثانية.',
    foundLocation: 'الساحة الرئيسية',
    foundDate: '2026-12-02',
    referenceCode: 'MJ-101',
    imageUrl: '/src/assets/images/item_jacket_navy_1796273962053.jpg',
  },
  {
    title: 'لانش بوكس نعناعي مقسم مع ملعقة وشوكة',
    category: 'lunchboxes',
    description:
      'حافظة طعام مدرسية بلون أخضر نعناعي وإغلاق جانبي كريمي، معها أدوات طعام متطابقة، وُجدت بجانب طاولات المقصف.',
    foundLocation: 'المقصف المدرسي',
    foundDate: '2026-12-02',
    referenceCode: 'MJ-102',
    imageUrl: '/src/assets/images/item_lunchbox_mint_1796273963232.jpg',
  },
  {
    title: 'مقلمة قماشية بيج تحتوي على أقلام ومسطرة',
    category: 'stationery',
    description:
      'مقلمة قماشية بسحاب معدني وبداخلها أقلام جاف ملونة وأقلام رصاص ومسطرة شفافة، وُجدت في ممر الدور الأول.',
    foundLocation: 'ممر الصفوف العليا — الدور الأول',
    foundDate: '2026-12-01',
    referenceCode: 'MJ-103',
    imageUrl: '/src/assets/images/item_pencil_case_1796273966040.jpg',
  },
  {
    title: 'حقيبة ظهر مدرسية بلون أزرق رمادي',
    category: 'bags',
    description:
      'حقيبة ظهر متوسطة الحجم بجيب أمامي بسحابين وجيوب جانبية للماء، عُثر عليها قرب بوابة الانصراف.',
    foundLocation: 'بوابة الانصراف الشمالية',
    foundDate: '2026-12-01',
    referenceCode: 'MJ-104',
    imageUrl: '/src/assets/images/item_backpack_slate_1796273966341.jpg',
  },
  {
    title: 'زمزمية مياه حرارية زرقاء بغطاء أسود',
    category: 'bottles',
    description:
      'قارورة ماء ستانلس ستيل مطفية باللون الأزرق الكوبالت ومقبض حمل علوي، وُجدت في الصالة الرياضية.',
    foundLocation: 'الصالة الرياضية',
    foundDate: '2026-11-30',
    referenceCode: 'MJ-105',
    imageUrl: '/src/assets/images/item_water_bottle_1796273967368.jpg',
  },
];

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function mapDocToLostItem(id: string, data: Record<string, unknown>): LostItem {
  const rawImages = Array.isArray(data.images)
    ? data.images
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
        .slice(0, 4)
    : [];
  const primaryImage =
    rawImages[0] ?? (typeof data.imageUrl === 'string' ? data.imageUrl : '');
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    category: (typeof data.category === 'string' ? data.category : 'other') as ItemCategory,
    description: typeof data.description === 'string' ? data.description : '',
    foundLocation: typeof data.foundLocation === 'string' ? data.foundLocation : '',
    foundDate: typeof data.foundDate === 'string' ? data.foundDate : '',
    referenceCode: typeof data.referenceCode === 'string' ? data.referenceCode : '',
    imageUrl: primaryImage,
    ...(rawImages.length > 0 ? { images: rawImages } : {}),
    status: (typeof data.status === 'string' ? data.status : 'available') as LostItem['status'],
    handedOverTo: typeof data.handedOverTo === 'string' ? data.handedOverTo : '',
    createdByLabel: typeof data.createdByLabel === 'string' ? data.createdByLabel : 'إدارة المدرسة',
    isDemo: data.isDemo === true,
    hidden: data.hidden === true,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapDocToClaim(id: string, data: Record<string, unknown>): AdminClaimRecord {
  return {
    id,
    itemId: typeof data.itemId === 'string' ? data.itemId : '',
    itemTitle: typeof data.itemTitle === 'string' ? data.itemTitle : '',
    itemReferenceCode: typeof data.itemReferenceCode === 'string' ? data.itemReferenceCode : '',
    parentPhone: typeof data.parentPhone === 'string' ? data.parentPhone : '',
    studentShortName: typeof data.studentName === 'string' ? data.studentName : '',
    studentGrade: typeof data.studentClass === 'string' ? data.studentClass : '',
    verificationNote: typeof data.verificationNote === 'string' ? data.verificationNote : '',
    status: (typeof data.status === 'string' ? data.status : 'pending') as AdminClaimRecord['status'],
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function subscribePublicLostItems(
  onData: (items: LostItem[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'lostItems';
  const q = query(
    collection(db, path),
    where('hidden', '==', false),
    limit(300),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToLostItem(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => tsToIso(b.createdAt).localeCompare(tsToIso(a.createdAt)));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export function subscribeAllLostItemsForAdmin(
  onData: (items: LostItem[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'lostItems';
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToLostItem(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => tsToIso(b.createdAt).localeCompare(tsToIso(a.createdAt)));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export function subscribePublicSiteSettings(
  onData: (settings: CloudSiteSettings | null) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'siteSettings/public';
  const ref = doc(db, 'siteSettings', 'public');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData({
        heroImageUrl:
          typeof d.heroImageUrl === 'string' && d.heroImageUrl.trim()
            ? d.heroImageUrl.trim()
            : HERO_IMAGE_URL,
        demosPermanentlyDeleted: d.demosPermanentlyDeleted === true,
        visitCount: typeof d.visitCount === 'number' && d.visitCount >= 0 ? Math.floor(d.visitCount) : 0,
        ratingSum: typeof d.ratingSum === 'number' && d.ratingSum >= 0 ? Math.floor(d.ratingSum) : 0,
        ratingCount: typeof d.ratingCount === 'number' && d.ratingCount >= 0 ? Math.floor(d.ratingCount) : 0,
        updatedAt: tsToIso(d.updatedAt),
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    },
  );
}

export function subscribeAllClaimsForAdmin(
  onData: (claims: AdminClaimRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'claimRequests';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const claims = snapshot.docs
        .map((d) => mapDocToClaim(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(claims);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

function normalizeGalleryImages(images?: string[], fallbackImageUrl = ''): string[] {
  const source = Array.isArray(images) && images.length > 0
    ? images
    : fallbackImageUrl
      ? [fallbackImageUrl]
      : [];
  const cleaned: string[] = [];
  for (const raw of source) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Respect Firestore rule bound (<= 200,000 chars per gallery element)
    if (trimmed.length <= 200000) {
      cleaned.push(trimmed);
    }
    if (cleaned.length >= 4) break;
  }
  return cleaned;
}

export async function createLostItemInFirestore(input: {
  id?: string;
  title: string;
  category: ItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
  images?: string[];
  createdByUid: string;
  createdByLabel: string;
}): Promise<LostItem> {
  const id =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id)
      ? input.id
      : generateSafeDocId('itm');
  const path = `lostItems/${id}`;
  const gallery = normalizeGalleryImages(input.images, input.imageUrl);
  const primaryImage =
    gallery[0] ?? input.imageUrl.trim().slice(0, FIELD_LIMITS.imageUrl.max);

  const payload = {
    title: sanitizeText(input.title, FIELD_LIMITS.title.max),
    category: input.category,
    description: sanitizeText(input.description, FIELD_LIMITS.description.max),
    foundLocation: sanitizeText(input.foundLocation, FIELD_LIMITS.foundLocation.max),
    foundDate: input.foundDate.trim().slice(0, 10),
    referenceCode: input.referenceCode.trim().toUpperCase().slice(0, 13),
    imageUrl: primaryImage,
    ...(gallery.length > 0 ? { images: gallery } : {}),
    status: 'available' as const,
    activeClaimId: '',
    claimedByUid: '',
    handedOverTo: '',
    createdBy: input.createdByUid,
    createdByLabel: sanitizeText(input.createdByLabel, 100) || 'إدارة المدرسة',
    isDemo: false,
    hidden: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'lostItems', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = new Date().toISOString();
  return {
    id,
    title: payload.title,
    category: payload.category,
    description: payload.description,
    foundLocation: payload.foundLocation,
    foundDate: payload.foundDate,
    referenceCode: payload.referenceCode,
    imageUrl: payload.imageUrl,
    ...(gallery.length > 0 ? { images: gallery } : {}),
    status: payload.status,
    handedOverTo: payload.handedOverTo,
    createdByLabel: payload.createdByLabel,
    isDemo: false,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

export async function createLostItemsBatchInFirestore(
  inputs: Array<{
    title: string;
    category: ItemCategory;
    description: string;
    foundLocation: string;
    foundDate: string;
    referenceCode: string;
    imageUrl: string;
    images?: string[];
    createdByUid: string;
    createdByLabel: string;
  }>,
): Promise<LostItem[]> {
  const limited = inputs.slice(0, 30);
  if (limited.length === 0) return [];

  const path = 'lostItems';
  const nowIso = new Date().toISOString();
  const baseTs = Date.now().toString(36);
  const created: LostItem[] = [];
  const CHUNK_SIZE = 5;

  try {
    for (let start = 0; start < limited.length; start += CHUNK_SIZE) {
      const slice = limited.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (let offset = 0; offset < slice.length; offset++) {
        const globalIndex = start + offset;
        const input = slice[offset];
        const rand = Math.random().toString(36).slice(2, 8);
        const id = `itm_${baseTs}_${globalIndex + 1}_${rand}`;
        const gallery = normalizeGalleryImages(input.images, input.imageUrl);
        const primaryImage =
          gallery[0] ?? input.imageUrl.trim().slice(0, FIELD_LIMITS.imageUrl.max);

        const payload = {
          title: sanitizeText(input.title, FIELD_LIMITS.title.max),
          category: input.category,
          description: sanitizeText(input.description, FIELD_LIMITS.description.max),
          foundLocation:
            sanitizeText(input.foundLocation, FIELD_LIMITS.foundLocation.max) || 'داخل المدرسة',
          foundDate: input.foundDate.trim().slice(0, 10),
          referenceCode: input.referenceCode.trim().toUpperCase().slice(0, 13),
          imageUrl: primaryImage,
          ...(gallery.length > 0 ? { images: gallery } : {}),
          status: 'available' as const,
          activeClaimId: '',
          claimedByUid: '',
          handedOverTo: '',
          createdBy: input.createdByUid,
          createdByLabel: sanitizeText(input.createdByLabel, 100) || 'إدارة المدرسة',
          isDemo: false,
          hidden: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        batch.set(doc(db, 'lostItems', id), payload);

        created.push({
          id,
          title: payload.title,
          category: payload.category,
          description: payload.description,
          foundLocation: payload.foundLocation,
          foundDate: payload.foundDate,
          referenceCode: payload.referenceCode,
          imageUrl: payload.imageUrl,
          ...(gallery.length > 0 ? { images: gallery } : {}),
          status: payload.status,
          handedOverTo: payload.handedOverTo,
          createdByLabel: payload.createdByLabel,
          isDemo: false,
          hidden: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return created;
}

export async function updateLostItemPhotosInFirestore(
  itemId: string,
  images: string[],
): Promise<void> {
  const path = `lostItems/${itemId}`;
  const gallery = normalizeGalleryImages(images);
  try {
    if (gallery.length > 0) {
      await updateDoc(doc(db, 'lostItems', itemId), {
        imageUrl: gallery[0],
        images: gallery,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'lostItems', itemId), {
        imageUrl: '',
        images: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLostItemCategoryInFirestore(
  itemId: string,
  category: ItemCategory,
  nextTitle?: string,
): Promise<void> {
  const path = `lostItems/${itemId}`;
  const updates: Record<string, unknown> = {
    category,
    updatedAt: serverTimestamp(),
  };
  if (nextTitle && nextTitle.trim().length >= 2) {
    updates.title = sanitizeText(nextTitle, FIELD_LIMITS.title.max);
  }
  try {
    await updateDoc(doc(db, 'lostItems', itemId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLostItemVisibilityInFirestore(
  itemId: string,
  hidden: boolean,
): Promise<void> {
  const path = `lostItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'lostItems', itemId), {
      hidden,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markLostItemReceivedInFirestore(
  itemId: string,
  recipientLabel: string,
): Promise<void> {
  const path = `lostItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'lostItems', itemId), {
      status: 'received',
      handedOverTo: sanitizeText(recipientLabel, FIELD_LIMITS.handedOverTo.max) || 'ولي الأمر',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenLostItemInFirestore(itemId: string): Promise<void> {
  const path = `lostItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'lostItems', itemId), {
      status: 'available',
      activeClaimId: '',
      claimedByUid: '',
      handedOverTo: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLostItemInFirestore(itemId: string): Promise<void> {
  const path = `lostItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'lostItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resolveClaimInFirestore(input: {
  claim: AdminClaimRecord;
  status: 'received' | 'rejected';
  adminNote: string;
}): Promise<void> {
  const claimPath = `claimRequests/${input.claim.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claimRequests', input.claim.id), {
      status: input.status,
      adminNote: sanitizeText(input.adminNote, FIELD_LIMITS.adminNote.max),
      updatedAt: serverTimestamp(),
    });

    if (input.claim.itemId) {
      if (input.status === 'received') {
        const label = sanitizeText(
          `${input.claim.studentShortName} (${input.claim.studentGrade})`,
          FIELD_LIMITS.handedOverTo.max,
        );
        batch.update(doc(db, 'lostItems', input.claim.itemId), {
          status: 'received',
          handedOverTo: label || 'ولي الأمر',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'lostItems', input.claim.itemId), {
          status: 'available',
          activeClaimId: '',
          claimedByUid: '',
          handedOverTo: '',
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, claimPath);
  }
}

async function readOrDefaultSiteSettings(): Promise<{
  exists: boolean;
  heroImageUrl: string;
  demosPermanentlyDeleted: boolean;
  visitCount: number;
  ratingSum: number;
  ratingCount: number;
}> {
  const ref = doc(db, 'siteSettings', 'public');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return {
        exists: false,
        heroImageUrl: HERO_IMAGE_URL,
        demosPermanentlyDeleted: false,
        visitCount: 0,
        ratingSum: 0,
        ratingCount: 0,
      };
    }
    const d = snap.data() as Record<string, unknown>;
    return {
      exists: true,
      heroImageUrl:
        typeof d.heroImageUrl === 'string' && d.heroImageUrl.trim()
          ? d.heroImageUrl.trim()
          : HERO_IMAGE_URL,
      demosPermanentlyDeleted: d.demosPermanentlyDeleted === true,
      visitCount: typeof d.visitCount === 'number' && d.visitCount >= 0 ? Math.floor(d.visitCount) : 0,
      ratingSum: typeof d.ratingSum === 'number' && d.ratingSum >= 0 ? Math.floor(d.ratingSum) : 0,
      ratingCount: typeof d.ratingCount === 'number' && d.ratingCount >= 0 ? Math.floor(d.ratingCount) : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'siteSettings/public');
  }
}

export async function saveHeroImageInFirestore(heroImageUrl: string): Promise<void> {
  const path = 'siteSettings/public';
  const current = await readOrDefaultSiteSettings();
  const safeUrl = heroImageUrl.trim().slice(0, 560000) || HERO_IMAGE_URL;
  try {
    await setDoc(doc(db, 'siteSettings', 'public'), {
      heroImageUrl: safeUrl,
      demosPermanentlyDeleted: current.demosPermanentlyDeleted,
      visitCount: current.visitCount,
      ratingSum: current.ratingSum,
      ratingCount: current.ratingCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAllDemoItemsInFirestore(allItems: LostItem[]): Promise<number> {
  const demoItems = allItems.filter((item) => item.isDemo);
  const current = await readOrDefaultSiteSettings();
  const path = 'lostItems';
  try {
    const batch = writeBatch(db);
    for (const item of demoItems) {
      batch.delete(doc(db, 'lostItems', item.id));
    }
    batch.set(doc(db, 'siteSettings', 'public'), {
      heroImageUrl: current.heroImageUrl,
      demosPermanentlyDeleted: true,
      visitCount: current.visitCount,
      ratingSum: current.ratingSum,
      ratingCount: current.ratingCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return demoItems.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStarterItemsInFirestore(createdByUid: string): Promise<void> {
  const current = await readOrDefaultSiteSettings();
  const path = 'lostItems';
  try {
    const batch = writeBatch(db);
    for (let i = 0; i < STARTER_CLOUD_ITEMS.length; i++) {
      const sample = STARTER_CLOUD_ITEMS[i];
      const id = `itm_demo_${Date.now().toString(36)}_${i + 1}`;
      batch.set(doc(db, 'lostItems', id), {
        title: sample.title,
        category: sample.category,
        description: sample.description,
        foundLocation: sample.foundLocation,
        foundDate: sample.foundDate,
        referenceCode: sample.referenceCode,
        imageUrl: sample.imageUrl,
        status: 'available',
        activeClaimId: '',
        claimedByUid: '',
        handedOverTo: '',
        createdBy: createdByUid,
        createdByLabel: 'إدارة المدرسة',
        isDemo: true,
        hidden: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'siteSettings', 'public'), {
      heroImageUrl: current.heroImageUrl,
      demosPermanentlyDeleted: false,
      visitCount: current.visitCount,
      ratingSum: current.ratingSum,
      ratingCount: current.ratingCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function incrementCloudVisitIfSignedIn(): Promise<void> {
  const ref = doc(db, 'siteSettings', 'public');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const d = snap.data() as Record<string, unknown>;
    const currentCount = typeof d.visitCount === 'number' && d.visitCount >= 0 ? Math.floor(d.visitCount) : 0;
    await updateDoc(ref, {
      visitCount: currentCount + 1,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking best-effort metric sync
  }
}

export async function submitCloudStarRatingIfSignedIn(stars: number): Promise<void> {
  const ref = doc(db, 'siteSettings', 'public');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const d = snap.data() as Record<string, unknown>;
    const currentSum = typeof d.ratingSum === 'number' && d.ratingSum >= 0 ? Math.floor(d.ratingSum) : 0;
    const currentCount = typeof d.ratingCount === 'number' && d.ratingCount >= 0 ? Math.floor(d.ratingCount) : 0;
    await updateDoc(ref, {
      ratingSum: currentSum + stars,
      ratingCount: currentCount + 1,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking best-effort metric sync
  }
}

// =============================================================================
// ADMIN CHECK & DELEGATED GOOGLE TEAM MEMBERS (PERMANENT FIRESTORE RBAC)
// =============================================================================
const STAFF_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeStaffEmail(raw: string): string {
  return raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').trim().toLowerCase();
}

export async function checkIsFirestoreAdmin(uid: string): Promise<boolean> {
  if (!uid) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function mapDocToStaffMember(id: string, data: Record<string, unknown>): StaffMember {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    email: typeof data.email === 'string' ? data.email : id,
    active: data.active === true,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function subscribeOwnStaffStatus(
  rawEmail: string,
  onData: (member: StaffMember | null) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const email = normalizeStaffEmail(rawEmail);
  const path = `staffMembers/${email}`;
  return onSnapshot(
    doc(db, 'staffMembers', email),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapDocToStaffMember(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    },
  );
}

export function subscribeStaffMembersForAdmin(
  onData: (members: StaffMember[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'staffMembers';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const members = snapshot.docs
        .map((d) => mapDocToStaffMember(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(members);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export async function createStaffMemberInFirestore(input: {
  name: string;
  email: string;
}): Promise<StaffMember> {
  const cleanName = sanitizeText(input.name, 100);
  const cleanEmail = normalizeStaffEmail(input.email);

  if (cleanName.length < 2) {
    throw new Error('يرجى إدخال اسم عضو فريق العمل (حرفين على الأقل).');
  }
  if (!STAFF_EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 120) {
    throw new Error('يرجى إدخال بريد إلكتروني (Google / Gmail) بصيغة صحيحة.');
  }

  const path = `staffMembers/${cleanEmail}`;
  try {
    await setDoc(doc(db, 'staffMembers', cleanEmail), {
      name: cleanName,
      email: cleanEmail,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = new Date().toISOString();
  return {
    id: cleanEmail,
    name: cleanName,
    email: cleanEmail,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateStaffActiveInFirestore(
  staffEmailId: string,
  active: boolean,
): Promise<void> {
  const cleanEmail = normalizeStaffEmail(staffEmailId);
  const path = `staffMembers/${cleanEmail}`;
  try {
    await updateDoc(doc(db, 'staffMembers', cleanEmail), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStaffMemberInFirestore(staffEmailId: string): Promise<void> {
  const cleanEmail = normalizeStaffEmail(staffEmailId);
  const path = `staffMembers/${cleanEmail}`;
  try {
    await deleteDoc(doc(db, 'staffMembers', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
