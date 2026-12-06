import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isDemosPermanentlyDeleted,
  setDemosPermanentlyDeleted,
} from './settingsStore.ts';

export type ServerItemCategory =
  | 'jackets'
  | 'lunchboxes'
  | 'stationery'
  | 'bags'
  | 'bottles'
  | 'other';

export type ServerItemStatus = 'available' | 'claimed' | 'received';

export interface ServerLostItem {
  id: string;
  title: string;
  category: ServerItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
  status: ServerItemStatus;
  handedOverTo: string;
  createdByLabel: string;
  isDemo?: boolean;
  hidden?: boolean;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ITEMS_FILE = path.resolve(DATA_DIR, 'items.json');

const INITIAL_SEED_ITEMS: ReadonlyArray<
  Omit<ServerLostItem, 'id' | 'createdAt' | 'updatedAt'>
> = [
  {
    title: 'جاكيت مدرسي كحلي بسحاب أمامي',
    category: 'jackets',
    description:
      'جاكيت قطني مبطن باللون الكحلي الداكن مع قبعة، عُثر عليه مطوياً على مقاعد الساحة بعد الفسحة الثانية.',
    foundLocation: 'الساحة الرئيسية',
    foundDate: '2026-12-02',
    referenceCode: 'MJ-101',
    imageUrl: '/src/assets/images/item_jacket_navy_1796273962053.jpg',
    status: 'available',
    handedOverTo: '',
    createdByLabel: 'إدارة المدرسة',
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
    status: 'available',
    handedOverTo: '',
    createdByLabel: 'إدارة المدرسة',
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
    status: 'available',
    handedOverTo: '',
    createdByLabel: 'إدارة المدرسة',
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
    status: 'available',
    handedOverTo: '',
    createdByLabel: 'إدارة المدرسة',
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
    status: 'available',
    handedOverTo: '',
    createdByLabel: 'إدارة المدرسة',
  },
];

let itemsCache: ServerLostItem[] | null = null;

function persistItems(records: ServerLostItem[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${ITEMS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, ITEMS_FILE);
}

const STARTER_TITLES = new Set(INITIAL_SEED_ITEMS.map((item) => item.title));

export function isDemoItemRecord(item: ServerLostItem): boolean {
  if (item.isDemo === true) return true;
  if (item.id.startsWith('itm_seed_')) return true;
  if (STARTER_TITLES.has(item.title) && /^MJ-10[1-5]$/.test(item.referenceCode)) {
    return true;
  }
  return false;
}

function ensureItemsLoaded(): ServerLostItem[] {
  if (itemsCache) return itemsCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(ITEMS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ITEMS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        itemsCache = (parsed as ServerLostItem[]).map((item) => ({
          ...item,
          isDemo: isDemoItemRecord(item),
        }));
        return itemsCache;
      }
    }
  } catch (err) {
    console.error('Failed to load items store:', err);
  }

  // Respect permanent deletion flag: never auto-seed once admin permanently deleted demos
  if (isDemosPermanentlyDeleted()) {
    itemsCache = [];
    persistItems(itemsCache);
    return itemsCache;
  }

  // First boot: seed starter school catalog demo items
  const baseTime = Date.now();
  itemsCache = INITIAL_SEED_ITEMS.map((item, idx) => {
    const ts = new Date(baseTime - idx * 60_000).toISOString();
    return {
      id: `itm_seed_${idx + 1}`,
      ...item,
      isDemo: true,
      createdAt: ts,
      updatedAt: ts,
    };
  });
  persistItems(itemsCache);
  return itemsCache;
}

export function listLostItems(options?: { includeHidden?: boolean }): ServerLostItem[] {
  const includeHidden = options?.includeHidden === true;
  return ensureItemsLoaded()
    .filter((item) => includeHidden || item.hidden !== true)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function findLostItemById(id: string): ServerLostItem | null {
  return ensureItemsLoaded().find((i) => i.id === id) ?? null;
}

export function createServerLostItem(input: {
  title: string;
  category: ServerItemCategory;
  description: string;
  foundLocation: string;
  foundDate: string;
  referenceCode: string;
  imageUrl: string;
  createdByLabel: string;
}): ServerLostItem {
  const records = ensureItemsLoaded();
  const now = new Date().toISOString();
  const item: ServerLostItem = {
    id: `itm_${crypto.randomBytes(8).toString('hex')}`,
    title: input.title,
    category: input.category,
    description: input.description,
    foundLocation: input.foundLocation,
    foundDate: input.foundDate,
    referenceCode: input.referenceCode,
    imageUrl: input.imageUrl,
    status: 'available',
    handedOverTo: '',
    createdByLabel: input.createdByLabel,
    isDemo: false,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
  records.push(item);
  persistItems(records);
  return item;
}

export function updateServerLostItemStatus(
  id: string,
  status: ServerItemStatus,
  handedOverTo?: string,
): ServerLostItem | null {
  const records = ensureItemsLoaded();
  const item = records.find((i) => i.id === id);
  if (!item) return null;
  item.status = status;
  if (typeof handedOverTo === 'string') {
    item.handedOverTo = handedOverTo;
  } else if (status === 'available') {
    item.handedOverTo = '';
  }
  item.updatedAt = new Date().toISOString();
  persistItems(records);
  return item;
}

export function setServerLostItemVisibility(
  id: string,
  hidden: boolean,
): ServerLostItem | null {
  const records = ensureItemsLoaded();
  const item = records.find((i) => i.id === id);
  if (!item) return null;
  item.hidden = hidden;
  item.updatedAt = new Date().toISOString();
  persistItems(records);
  return item;
}

export function deleteServerLostItem(id: string): boolean {
  const records = ensureItemsLoaded();
  const idx = records.findIndex((i) => i.id === id);
  if (idx === -1) return false;
  records.splice(idx, 1);
  persistItems(records);
  return true;
}

export function deleteAllDemoItems(): { deletedCount: number; deletedIds: string[] } {
  const records = ensureItemsLoaded();
  const deletedIds: string[] = [];
  const remaining: ServerLostItem[] = [];

  for (const item of records) {
    if (isDemoItemRecord(item)) {
      deletedIds.push(item.id);
    } else {
      remaining.push(item);
    }
  }

  itemsCache = remaining;
  persistItems(itemsCache);
  setDemosPermanentlyDeleted(true);
  return { deletedCount: deletedIds.length, deletedIds };
}

export function seedServerStarterItems(createdByLabel: string): ServerLostItem[] {
  const records = ensureItemsLoaded();
  const baseTime = Date.now();
  const created: ServerLostItem[] = [];
  for (let i = 0; i < INITIAL_SEED_ITEMS.length; i++) {
    const ts = new Date(baseTime - i * 1000).toISOString();
    const item: ServerLostItem = {
      id: `itm_${crypto.randomBytes(6).toString('hex')}`,
      ...INITIAL_SEED_ITEMS[i],
      isDemo: true,
      createdByLabel,
      createdAt: ts,
      updatedAt: ts,
    };
    records.push(item);
    created.push(item);
  }
  setDemosPermanentlyDeleted(false);
  persistItems(records);
  return created;
}
