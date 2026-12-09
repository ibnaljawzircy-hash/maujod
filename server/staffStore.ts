import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir, safePersistJson } from './storagePath.ts';

export interface StaffMemberRecord {
  id: string;
  name: string;
  normalizedName: string;
  phone: string; // Optional ("") for student-name accounts, or 9665XXXXXXXX for legacy accounts
  passwordHash: string | null; // scrypt salted hash
  encryptedPassword: string | null; // AES-256-GCM encrypted password decrypted ONLY for authenticated Admin
  active: boolean;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicStaffMember {
  id: string;
  name: string;
  phone: string;
  accessCode: string; // Decrypted strictly for Admin-only API responses
  active: boolean;
  tokenVersion: number;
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

export const DEFAULT_ADMIN_EMAIL =
  process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'ibnaljawzircy@gmail.com';

const DATA_DIR = resolveDataDir();
const STAFF_FILE = path.resolve(DATA_DIR, 'staff.json');

let storeCache: AuthStoreData | null = null;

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

export function normalizePasswordCandidate(raw: string): string {
  return toWesternDigitsServer(raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').trim());
}

export function normalizeStudentName(raw: string): string {
  return raw
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Strip Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Deterministic 32-byte key for encrypting admin-viewable student passwords at rest
const PASSWORD_VAULT_KEY: Buffer = (() => {
  const seed =
    (process.env.SESSION_SECRET ?? '').trim() ||
    stripInvisibleAndQuotes(process.env.ADMIN_PASSWORD ?? '') ||
    `mawjood-vault:${process.env.VERCEL_PROJECT_ID || DEFAULT_ADMIN_EMAIL}`;
  return crypto.createHash('sha256').update(`mawjood-staff-vault:${seed}`).digest();
})();

function encryptAdminViewablePassword(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PASSWORD_VAULT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptAdminViewablePassword(ciphertext: string | null | undefined): string {
  if (!ciphertext || typeof ciphertext !== 'string') return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 3) return '';
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      PASSWORD_VAULT_KEY,
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function ensureStoreLoaded(): AuthStoreData {
  if (storeCache) return storeCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STAFF_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STAFF_FILE, 'utf8')) as Partial<AuthStoreData>;
      const rawStaff = Array.isArray(parsed.staff) ? parsed.staff : [];
      const normalizedStaff: StaffMemberRecord[] = rawStaff.map((s) => {
        const rec = s as Partial<StaffMemberRecord>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        return {
          id: typeof rec.id === 'string' ? rec.id : `stf_${crypto.randomBytes(6).toString('hex')}`,
          name,
          normalizedName:
            typeof rec.normalizedName === 'string' && rec.normalizedName
              ? rec.normalizedName
              : normalizeStudentName(name),
          phone: typeof rec.phone === 'string' ? rec.phone : '',
          passwordHash: typeof rec.passwordHash === 'string' ? rec.passwordHash : null,
          encryptedPassword:
            typeof rec.encryptedPassword === 'string' ? rec.encryptedPassword : null,
          active: rec.active !== false,
          tokenVersion: typeof rec.tokenVersion === 'number' && rec.tokenVersion >= 1 ? rec.tokenVersion : 1,
          createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
          updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
        };
      });
      storeCache = {
        adminEmail:
          typeof parsed.adminEmail === 'string' && parsed.adminEmail.trim()
            ? parsed.adminEmail.trim().toLowerCase()
            : DEFAULT_ADMIN_EMAIL,
        adminPasswordHash:
          typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
        adminTokenVersion:
          typeof parsed.adminTokenVersion === 'number' ? parsed.adminTokenVersion : 1,
        staff: normalizedStaff,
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

export function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): {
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
  if (
    !store.adminPasswordHash ||
    (!verifyPasswordHash(currentPassword, store.adminPasswordHash) &&
      !verifyPasswordHash(normalizePasswordCandidate(currentPassword), store.adminPasswordHash))
  ) {
    return { ok: false, error: 'كلمة السر الحالية غير صحيحة.' };
  }
  store.adminPasswordHash = hashPassword(normalizePasswordCandidate(newPassword));
  store.adminTokenVersion += 1;
  persistStore(store);
  return { ok: true, tokenVersion: store.adminTokenVersion };
}

function toPublicStaff(member: StaffMemberRecord): PublicStaffMember {
  return {
    id: member.id,
    name: member.name,
    phone: member.phone,
    accessCode: decryptAdminViewablePassword(member.encryptedPassword),
    active: member.active,
    tokenVersion: member.tokenVersion,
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
  return ensureStoreLoaded().staff.find((s) => s.phone && s.phone === fullPhone) ?? null;
}

export function findStaffByName(studentName: string): StaffMemberRecord | null {
  const norm = normalizeStudentName(studentName);
  if (!norm) return null;
  return ensureStoreLoaded().staff.find((s) => s.normalizedName === norm) ?? null;
}

export function createStaffMember(input: {
  id?: string;
  name: string;
  password: string;
  phone?: string;
  active?: boolean;
}): { ok: true; member: PublicStaffMember } | { ok: false; error: string } {
  const store = ensureStoreLoaded();
  const cleanName = input.name.trim().slice(0, 100);
  const normName = normalizeStudentName(cleanName);
  const cleanPhone = (input.phone ?? '').trim();
  const cleanPassword = normalizePasswordCandidate(input.password);

  if (store.staff.some((s) => s.normalizedName === normName)) {
    return { ok: false, error: 'يوجد حساب مسجل مسبقاً بنفس اسم الطالب في فريق العمل.' };
  }
  if (cleanPhone && store.staff.some((s) => s.phone === cleanPhone)) {
    return { ok: false, error: 'رقم الجوال مسجل مسبقاً ضمن فريق العمل.' };
  }

  const now = new Date().toISOString();
  const safeId =
    input.id && /^[a-zA-Z0-9_-]{3,128}$/.test(input.id)
      ? input.id
      : `stf_${crypto.randomBytes(8).toString('hex')}`;

  const member: StaffMemberRecord = {
    id: safeId,
    name: cleanName,
    normalizedName: normName,
    phone: cleanPhone,
    passwordHash: hashPassword(cleanPassword),
    encryptedPassword: encryptAdminViewablePassword(cleanPassword),
    active: input.active !== false,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  store.staff.push(member);
  persistStore(store);
  return { ok: true, member: toPublicStaff(member) };
}

export function syncStaffMembersFromCloud(
  cloudMembers: Array<{
    id: string;
    name: string;
    accessCode: string;
    phone?: string;
    active: boolean;
    tokenVersion?: number;
    createdAt?: string;
    updatedAt?: string;
  }>,
): PublicStaffMember[] {
  const store = ensureStoreLoaded();
  const existingById = new Map(store.staff.map((m) => [m.id, m]));
  const nextStaff: StaffMemberRecord[] = [];

  for (const item of cloudMembers) {
    if (!item.id || !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id)) continue;
    const cleanName = item.name.trim().slice(0, 100);
    const normName = normalizeStudentName(cleanName);
    const cleanPass = normalizePasswordCandidate(item.accessCode);
    if (cleanName.length < 2 || cleanPass.length < 4) continue;

    const prev = existingById.get(item.id);
    const prevDecrypted = prev ? decryptAdminViewablePassword(prev.encryptedPassword) : '';
    const passwordChanged = !prev || prevDecrypted !== cleanPass || !prev.passwordHash;
    const now = new Date().toISOString();

    nextStaff.push({
      id: item.id,
      name: cleanName,
      normalizedName: normName,
      phone: typeof item.phone === 'string' ? item.phone.trim().slice(0, 16) : '',
      passwordHash: passwordChanged ? hashPassword(cleanPass) : prev!.passwordHash,
      encryptedPassword: passwordChanged
        ? encryptAdminViewablePassword(cleanPass)
        : prev!.encryptedPassword,
      active: item.active !== false,
      tokenVersion:
        typeof item.tokenVersion === 'number' && item.tokenVersion >= 1
          ? Math.floor(item.tokenVersion)
          : prev?.tokenVersion ?? 1,
      createdAt: item.createdAt || prev?.createdAt || now,
      updatedAt: item.updatedAt || now,
    });
  }

  store.staff = nextStaff;
  persistStore(store);
  return listStaffMembers();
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
  if (newPassword) {
    const cleanPass = normalizePasswordCandidate(newPassword);
    member.passwordHash = hashPassword(cleanPass);
    member.encryptedPassword = encryptAdminViewablePassword(cleanPass);
  } else {
    member.passwordHash = null;
    member.encryptedPassword = null;
  }
  member.tokenVersion += 1; // Force re-login with new password immediately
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
  const member = store.staff.find((s) => s.phone && s.phone === fullPhone);
  if (!member) {
    return { ok: false, error: 'رقم الجوال غير مسجل ضمن فريق العمل.' };
  }
  if (!member.active) {
    return { ok: false, error: 'تم إيقاف هذا الحساب من قبل المدير.' };
  }
  if (member.passwordHash !== null) {
    return { ok: false, error: 'تم تعيين كلمة السر مسبقاً، يرجى تسجيل الدخول بكلمة السر.' };
  }
  const cleanPass = normalizePasswordCandidate(newPassword);
  member.passwordHash = hashPassword(cleanPass);
  member.encryptedPassword = encryptAdminViewablePassword(cleanPass);
  member.tokenVersion += 1;
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return { ok: true, member };
}

export function verifyStaffLoginByName(
  studentName: string,
  password: string,
): { ok: true; member: StaffMemberRecord } | { ok: false; error: string } {
  const member = findStaffByName(studentName);
  if (!member) {
    return { ok: false, error: 'اسم الطالب أو الرقم السري غير صحيح.' };
  }
  if (!member.active) {
    return { ok: false, error: 'تم إيقاف صلاحية هذا الحساب مؤقتاً من قبل الإدارة.' };
  }
  if (!member.passwordHash) {
    return { ok: false, error: 'لم يتم تعيين رقم سري لهذا الحساب بعد. يرجى مراجعة الإدارة.' };
  }
  const cleanPass = normalizePasswordCandidate(password);
  if (
    !verifyPasswordHash(password, member.passwordHash) &&
    !verifyPasswordHash(cleanPass, member.passwordHash)
  ) {
    return { ok: false, error: 'اسم الطالب أو الرقم السري غير صحيح.' };
  }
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
  const cleanPass = normalizePasswordCandidate(password);
  if (
    !verifyPasswordHash(password, member.passwordHash) &&
    !verifyPasswordHash(cleanPass, member.passwordHash)
  ) {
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
  const cleanCurr = normalizePasswordCandidate(currentPassword);
  if (
    !member.passwordHash ||
    (!verifyPasswordHash(currentPassword, member.passwordHash) &&
      !verifyPasswordHash(cleanCurr, member.passwordHash))
  ) {
    return { ok: false, error: 'الرقم السري الحالي غير صحيح.' };
  }
  const cleanNext = normalizePasswordCandidate(newPassword);
  member.passwordHash = hashPassword(cleanNext);
  member.encryptedPassword = encryptAdminViewablePassword(cleanNext);
  member.tokenVersion += 1;
  member.updatedAt = new Date().toISOString();
  persistStore(store);
  return { ok: true, member };
}
