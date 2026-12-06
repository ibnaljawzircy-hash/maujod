import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ServerClaimStatus = 'pending' | 'received' | 'rejected';

export interface ServerClaimRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  parentPhone: string;
  studentShortName: string;
  studentGrade: string;
  verificationNote: string;
  status: ServerClaimStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRedactedClaim {
  id: string;
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  verificationNote: string;
  status: ServerClaimStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CLAIMS_FILE = path.resolve(DATA_DIR, 'claims.json');

let claimsCache: ServerClaimRecord[] | null = null;

function ensureStoreLoaded(): ServerClaimRecord[] {
  if (claimsCache) return claimsCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(CLAIMS_FILE)) {
      const raw = fs.readFileSync(CLAIMS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        claimsCache = parsed as ServerClaimRecord[];
        return claimsCache;
      }
    }
  } catch (err) {
    console.error('Failed to load claims store:', err);
  }
  claimsCache = [];
  return claimsCache;
}

function persistStore(records: ServerClaimRecord[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${CLAIMS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, CLAIMS_FILE);
}

export function getAllClaimsForAdmin(): ServerClaimRecord[] {
  return [...ensureStoreLoaded()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getRedactedClaimsForPhone(phone: string): StudentRedactedClaim[] {
  return ensureStoreLoaded()
    .filter((c) => c.parentPhone === phone)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((c) => ({
      id: c.id,
      itemId: c.itemId,
      itemTitle: c.itemTitle,
      itemReferenceCode: c.itemReferenceCode,
      verificationNote: c.verificationNote,
      status: c.status,
      adminNote: c.adminNote,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
}

export function getItemStatusOverrides(): Record<string, 'claimed' | 'received'> {
  const map: Record<string, 'claimed' | 'received'> = {};
  for (const c of ensureStoreLoaded()) {
    if (c.status === 'received') {
      map[c.itemId] = 'received';
    } else if (c.status === 'pending' && map[c.itemId] !== 'received') {
      map[c.itemId] = 'claimed';
    }
  }
  return map;
}

export function hasActiveClaimForItem(itemId: string): boolean {
  return ensureStoreLoaded().some(
    (c) => c.itemId === itemId && (c.status === 'pending' || c.status === 'received'),
  );
}

export function createServerClaim(input: {
  itemId: string;
  itemTitle: string;
  itemReferenceCode: string;
  parentPhone: string;
  studentShortName: string;
  studentGrade: string;
  verificationNote: string;
}): StudentRedactedClaim {
  const records = ensureStoreLoaded();
  const now = new Date().toISOString();
  const record: ServerClaimRecord = {
    id: `clm_${crypto.randomBytes(8).toString('hex')}`,
    itemId: input.itemId,
    itemTitle: input.itemTitle,
    itemReferenceCode: input.itemReferenceCode,
    parentPhone: input.parentPhone,
    studentShortName: input.studentShortName,
    studentGrade: input.studentGrade,
    verificationNote: input.verificationNote,
    status: 'pending',
    adminNote: '',
    createdAt: now,
    updatedAt: now,
  };
  records.push(record);
  persistStore(records);

  return {
    id: record.id,
    itemId: record.itemId,
    itemTitle: record.itemTitle,
    itemReferenceCode: record.itemReferenceCode,
    verificationNote: record.verificationNote,
    status: record.status,
    adminNote: record.adminNote,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function resolveServerClaim(
  claimId: string,
  status: 'received' | 'rejected',
  adminNote: string,
): ServerClaimRecord | null {
  const records = ensureStoreLoaded();
  const target = records.find((c) => c.id === claimId);
  if (!target) return null;
  target.status = status;
  target.adminNote = adminNote;
  target.updatedAt = new Date().toISOString();
  persistStore(records);
  return target;
}

export function syncClaimsForItemAction(
  itemId: string,
  action: 'received' | 'reopen',
  adminNote: string,
): void {
  const records = ensureStoreLoaded();
  let changed = false;
  const now = new Date().toISOString();
  for (const c of records) {
    if (c.itemId === itemId && c.status === 'pending') {
      c.status = action === 'received' ? 'received' : 'rejected';
      c.adminNote = adminNote;
      c.updatedAt = now;
      changed = true;
    } else if (action === 'reopen' && c.itemId === itemId && c.status === 'received') {
      c.status = 'rejected';
      c.adminNote = adminNote;
      c.updatedAt = now;
      changed = true;
    }
  }
  if (changed) {
    persistStore(records);
  }
}
