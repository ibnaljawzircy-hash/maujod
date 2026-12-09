import type { Timestamp } from 'firebase/firestore';

export type ItemCategory =
  | 'jackets'
  | 'lunchboxes'
  | 'stationery'
  | 'bags'
  | 'bottles'
  | 'other';

export type ItemStatus = 'available' | 'claimed' | 'received';

export type ClaimStatus = 'pending' | 'received' | 'rejected';

export interface UserProfile {
  fullName: string;
  phone: string;
  studentName: string;
  studentClass: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const MAX_ITEM_IMAGES = 4;

export interface LostItem {
  id: string;
  title: string;
  category: ItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
  images?: string[];
  status: ItemStatus;
  handedOverTo: string;
  createdByLabel?: string;
  isDemo?: boolean;
  hidden?: boolean;
  createdAt?: string | Timestamp;
  updatedAt?: string | Timestamp;
}

export function getItemImages(item: Pick<LostItem, 'imageUrl' | 'images'>): string[] {
  const fromArray = Array.isArray(item.images)
    ? item.images.map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean)
    : [];
  if (fromArray.length > 0) {
    return fromArray.slice(0, MAX_ITEM_IMAGES);
  }
  const primary = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
  return primary ? [primary] : [];
}

export interface ClaimRequest {
  id: string;
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  claimantUid: string;
  parentName: string;
  parentPhone: string;
  studentName: string;
  studentClass: string;
  verificationNote: string;
  status: ClaimStatus;
  adminNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudentClaimSummary {
  id: string;
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  verificationNote: string;
  status: ClaimStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminClaimRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  parentPhone: string;
  studentShortName: string;
  studentGrade: string;
  verificationNote: string;
  status: ClaimStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface RosterStats {
  totalStudents: number;
  uniquePhones: number;
}

export type ManagementRole = 'admin' | 'staff';

export interface ManagementSession {
  role: ManagementRole;
  id: string;
  name: string;
  identifier: string;
}

export interface AdminAuthStatus {
  adminEmail: string;
  setupRequired: boolean;
  envManaged: boolean;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  accessCode: string;
  active: boolean;
  tokenVersion?: number;
  needsPasswordSetup: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  jackets: 'جاكيتات وملابس',
  lunchboxes: 'لانش بوكس',
  stationery: 'أقلام ومقالم',
  bags: 'حقائب مدرسية',
  bottles: 'زمزميات مياه',
  other: 'أغراض أخرى',
};

export const CATEGORY_LIST: { id: ItemCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'jackets', label: 'جاكيتات وملابس' },
  { id: 'lunchboxes', label: 'لانش بوكس' },
  { id: 'stationery', label: 'أقلام ومقالم' },
  { id: 'bags', label: 'حقائب مدرسية' },
  { id: 'bottles', label: 'زمزميات مياه' },
  { id: 'other', label: 'أغراض أخرى' },
];

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  available: 'متاح للاستلام',
  claimed: 'قيد طلب الاستلام',
  received: 'تم الاستلام',
};

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  pending: 'قيد المراجعة — بانتظار التسليم',
  received: 'تم الاستلام',
  rejected: 'تم إغلاق الطلب',
};

export const HERO_IMAGE_URL = '/assets/aistudio/PHOTO-2026-12-03-09-52-05_8f19312b.jpg';

export const PRESET_GALLERY_IMAGES: {
  id: string;
  label: string;
  category: ItemCategory;
  url: string;
}[] = [
  {
    id: 'jacket',
    label: 'جاكيت مدرسي كحلي',
    category: 'jackets',
    url: '/src/assets/images/item_jacket_navy_1796273962053.jpg',
  },
  {
    id: 'lunchbox',
    label: 'لانش بوكس نعناعي',
    category: 'lunchboxes',
    url: '/src/assets/images/item_lunchbox_mint_1796273963232.jpg',
  },
  {
    id: 'pencilcase',
    label: 'مقلمة وأقلام ملونة',
    category: 'stationery',
    url: '/src/assets/images/item_pencil_case_1796273966040.jpg',
  },
  {
    id: 'backpack',
    label: 'حقيبة مدرسية زرقاء',
    category: 'bags',
    url: '/src/assets/images/item_backpack_slate_1796273966341.jpg',
  },
  {
    id: 'bottle',
    label: 'زمزمية مياه حرارية',
    category: 'bottles',
    url: '/src/assets/images/item_water_bottle_1796273967368.jpg',
  },
];

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ibnaljawzircy@gmail.com';
