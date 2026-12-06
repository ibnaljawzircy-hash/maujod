import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir, safePersistJson } from './storagePath.ts';

export interface StaffMemberRecord {
  id: string;
  name: string;
  phone: string; // 9665XXXXXXXX
  passwordHash: string | null; // null => must set password on first login
  active: boolean;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicStaffMember {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  needsPasswordSetup: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AuthStoreData {
  adminEmail: string;
  adminPasswordHash: string | null;
  adminTokenVersion: number;
  staff: StaffMemberRecord[];
}

export const DEFAULT_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'ibnaljawzircy@gmail.com'
);

const DATA_DIR = resolveDataDir();
const STAFF_FILE = path.resolve(DATA_DIR, 'staff.json');

let storeCache: AuthStoreData | null = null;

function ensureStoreLoaded(): AuthStoreData {
  if (storeCache) return storeCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STAFF_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STAFF_FILE, 'utf8')) as Partial<AuthStoreData>;
      storeCache = {
        adminEmail:
          typeof parsed.adminEmail === 'string' && parsed.adminEmail.trim()
            ? parsed.adminEmail.trim().toLowerCase()
            : DEFAULT_ADMIN_EMAIL,
        adminPasswordHash:
          typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
        adminTokenVersion:
          typeof parsed.adminTokenVersion === 'number' ? parsed.adminTokenVersion : 1,
        staff: Array.isArray(parsed.staff) ? (parsed.staff as StaffMemberRecord[]) : [],
      };
      return storeCache;
    }
  } catch (err) {
    console.error('Failed to load staff store:', err);
  }
  storeCache = {
    adminEmail: DEFAULT_ADMIN_EMAIL,
    adminPasswordHash: null,
    adminTokenVersion: 1,
    staff: [],
  };
  return storeCache;
}

function persistStore(data: AuthStoreData): void {
  safePersistJson(STAFF_FILE, data);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function stripInvisibleAndQuotes(raw: string): string {
  let cleaned = raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').trim();
  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function toWesternDigitsServer(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizePasswordCandidate(raw: string): string {
  return toWesternDigitsServer(raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').trim());
}

export function getAdminEmail(): string {
  const envEmail = process.env.ADMIN_EMAIL
    ? stripInvisibleAndQuotes(process.env.ADMIN_EMAIL).toLowerCase()
    : '';
  return envEmail || ensureStoreLoaded().adminEmail;
}

function getEnvAdminPassword(): string {
  return stripInvisibleAndQuotes(process.env.ADMIN_PASSWORD ?? '');
}

export function isAdminEnvPasswordConfigured(): boolean {
  return getEnvAdminPassword().length > 0;
}

export function isAdminSetupRequired(): boolean {
  if (isAdminEnvPasswordConfigured()) return false;
  const store = ensureStoreLoaded();
  return !store.adminPasswordHash;
}

export function claimInitialAdminPassword(email: string, password: string): boolean {
  if (!isAdminSetupRequired()) return false;
  if (stripInvisibleAndQuotes(email).toLowerCase() !== getAdminEmail()) return false;
  const store = ensureStoreLoaded();
  store.adminPasswordHash = hashPassword(normalizePasswordCandidate(password));
  store.adminTokenVersion += 1;
  persistStore(store);
  return true;
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const normalizedEmail = stripInvisibleAndQuotes(email).toLowerCase();
  if (normalizedEmail !== getAdminEmail()) return false;

  const envPassword = getEnvAdminPassword();
  if (envPassword.length > 0) {
    return (
      timingSafeStringEqual(password, envPassword) ||
      timingSafeStringEqual(
        normalizePasswordCandidate(password),
        normalizePasswordCandidate(envPassword),
      )
    );
  }

  const store = ensureStoreLoaded();
  if (!store.adminPasswordHash) return false;
  return (
    verifyPasswordHash(password, store.adminPasswordHash) ||
    verifyPasswordHash(normalizePasswordCandidate(password), store.adminPasswordHash)
  );
}

export function getAdminTokenVersion(): number {
  return ensureStoreLoaded().adminTokenVersion;
}

export function changeAdminPassword(currentPassword: string, newPassword: string): {
  ok: boolean;
  error?: string;
  tokenVersion?: number;
} {
  if (isAdminEnvPasswordConfigured()) {
    return {
      ok: false,
      error: 'كلمة سر المدير مضبوطة من متغيرات البيئة (Secrets) ولا يمكن تغييرها من الواجهة.',
    };
  }
  const store = ensureStoreLoaded();
  if (!store.adminPasswordHash || !verifyPasswordHash(currentPassword, store.adminPasswordHash)) {
    return { ok: false, error: 'كلمة السر الحالية غير صحيحة.' };
  }
  store.adminPasswordHash = hashPassword(newPassword);
  store.adminTokenVersion += 1;
  persistStore(store);
  return { ok: true, tokenVersion: store.adminTokenVersion };
}

function toPublicStaff(member: StaffMemberRecord): PublicStaffMember {
  return {
    id: member.id,
    name: member.name,
    phone: member.phone,
    active: member.active,
    needsPasswordSetup: member.passwordHash === null,
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}

export function listStaffMembers(): PublicStaffMember[] {
  return [...ensureStoreLoaded().staff]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toPublicStaff);
}

export function findStaffById(id: string): StaffMemberRecord | null {
  return ensureStoreLoaded().staff.find((s) => s.id === id) ?? null;
}

export function findStaffByPhone(fullPhone: string): StaffMemberRecord | null {
  return ensureStoreLoaded().staff.find((s) => s.phone === fullPhone) ?? null;
}

export function createStaffMember(input: {
  name: string;
  phone: string;
  initialPassword?: string;
}): { ok: true; member: PublicStaffMember } | { ok: false; error: string } {
  const store = ensureStoreLoaded();
  if (store.staff.some((s) => s.phone === input.phone)) {
    return { ok: false, error: 'رقم الجوال مسجل مسبقاً ضمن فريق العمل.' };
  }
  const now = new Date().toISOString();
  const member: StaffMemberRecord = {
    id: `stf_${crypto.randomBytes(8).toString('hex')}`,
    name: input.name,
    phone: input.phone,
    passwordHash:
      input.initialPassword && input.initialPassword.length > 0
        ? hashPassword(input.initialPassword)
        : null,
    active: true,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  store.staff.push(member);
  persistStore(store);
  return { ok: true, member: toPublicStaff(member) };
}

export function setStaffActiveStatus(id: string, active: boolean): PublicStaffMember | null {
  const store = ensureStoreLoaded();
  const member = store.staff.find((s) => s.id === id);
  if (!member) return null;
  member.active = active;
  if (!active) {
    member.tokenVersion += 1; // Immediately invalidate active sessions
  }
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return toPublicStaff(member);
}

export function adminResetStaffPassword(
  id: string,
  newPassword: string | null,
): PublicStaffMember | null {
  const store = ensureStoreLoaded();
  const member = store.staff.find((s) => s.id === id);
  if (!member) return null;
  member.passwordHash = newPassword ? hashPassword(newPassword) : null;
  member.tokenVersion += 1; // Force re-login with new password
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return toPublicStaff(member);
}

export function deleteStaffMember(id: string): boolean {
  const store = ensureStoreLoaded();
  const idx = store.staff.findIndex((s) => s.id === id);
  if (idx === -1) return false;
  store.staff.splice(idx, 1);
  persistStore(store);
  return true;
}

export function completeStaffFirstTimePassword(
  fullPhone: string,
  newPassword: string,
): { ok: true; member: StaffMemberRecord } | { ok: false; error: string } {
  const store = ensureStoreLoaded();
  const member = store.staff.find((s) => s.phone === fullPhone);
  if (!member) {
    return { ok: false, error: 'رقم الجوال غير مسجل ضمن فريق العمل.' };
  }
  if (!member.active) {
    return { ok: false, error: 'تم إيقاف هذا الحساب من قبل المدير.' };
  }
  if (member.passwordHash !== null) {
    return { ok: false, error: 'تم تعيين كلمة السر مسبقاً، يرجى تسجيل الدخول بكلمة السر.' };
  }
  member.passwordHash = hashPassword(newPassword);
  member.tokenVersion += 1;
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return { ok: true, member };
}

export function verifyStaffLogin(
  fullPhone: string,
  password: string,
): { ok: true; member: StaffMemberRecord } | { ok: false; error: string } {
  const member = findStaffByPhone(fullPhone);
  if (!member) {
    return { ok: false, error: 'رقم الجوال أو كلمة السر غير صحيحة.' };
  }
  if (!member.active) {
    return { ok: false, error: 'تم إيقاف هذا الحساب من قبل المدير.' };
  }
  if (!member.passwordHash) {
    return { ok: false, error: 'يرجى تعيين كلمة السر الخاصة بك أولاً.' };
  }
  if (!verifyPasswordHash(password, member.passwordHash)) {
    return { ok: false, error: 'رقم الجوال أو كلمة السر غير صحيحة.' };
  }
  return { ok: true, member };
}

export function changeOwnStaffPassword(
  staffId: string,
  currentPassword: string,
  newPassword: string,
): { ok: true; member: StaffMemberRecord } | { ok: false; error: string } {
  const store = ensureStoreLoaded();
  const member = store.staff.find((s) => s.id === staffId);
  if (!member || !member.active) {
    return { ok: false, error: 'الحساب غير نشط أو غير موجود.' };
  }
  if (!member.passwordHash || !verifyPasswordHash(currentPassword, member.passwordHash)) {
    return { ok: false, error: 'كلمة السر الحالية غير صحيحة.' };
  }
  member.passwordHash = hashPassword(newPassword);
  member.tokenVersion += 1;
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return { ok: true, member };
}
