import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  signAdminSessionToken,
  signPhoneSessionToken,
  signStaffSessionToken,
  verifyManagementToken,
  verifyPhoneSessionToken,
  type ManagementSession,
} from './auth.ts';
import {
  createServerClaim,
  getAllClaimsForAdmin,
  getRedactedClaimsForPhone,
  hasActiveClaimForItem,
  resolveServerClaim,
  syncClaimsForItemAction,
} from './claimsStore.ts';
import {
  createServerLostItem,
  deleteAllDemoItems,
  deleteServerLostItem,
  findLostItemById,
  listLostItems,
  seedServerStarterItems,
  setServerLostItemVisibility,
  updateServerLostItemPhotos,
  updateServerLostItemStatus,
  type ServerItemCategory,
  type ServerItemSnapshot,
} from './itemsStore.ts';
import {
  getPublicSiteSettings,
  incrementVisitCount,
  recordStarRating,
  setHeroImageUrl,
} from './settingsStore.ts';
import {
  getRosterEntriesForPhone,
  getRosterStats,
  isRegisteredSchoolPhone,
} from './roster.ts';
import {
  adminResetStaffPassword,
  changeAdminPassword,
  changeOwnStaffPassword,
  claimInitialAdminPassword,
  completeStaffFirstTimePassword,
  createStaffMember,
  deleteStaffMember,
  findStaffByPhone,
  getAdminEmail,
  isAdminEnvPasswordConfigured,
  isAdminSetupRequired,
  listStaffMembers,
  setStaffActiveStatus,
  syncStaffMembersFromCloud,
  verifyAdminCredentials,
  verifyStaffLogin,
  verifyStaffLoginByName,
} from './staffStore.ts';

function getFirebaseWebApiKey(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: unknown };
      if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
        return parsed.apiKey.trim();
      }
    }
  } catch {
    // ignore missing config
  }
  return '';
}

const ITEM_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const REF_CODE_REGEX = /^MJ-[A-Z0-9]{3,10}$/;
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const VALID_CATEGORIES = new Set<ServerItemCategory>([
  'jackets',
  'lunchboxes',
  'stationery',
  'bags',
  'bottles',
  'other',
]);

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function normalizeSaudiSuffix(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const western = raw.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch);
  let digits = western.replace(/\D/g, '');
  if (digits.startsWith('00966')) digits = digits.slice(5);
  else if (digits.startsWith('966')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function isSafeImageUrl(url: string, maxLength = 350_000): boolean {
  if (url === '') return true;
  if (url.length > maxLength) return false;
  if (url.startsWith('/src/assets/images/') && !url.includes('..')) return true;
  if (url.startsWith('/assets/aistudio/') && !url.includes('..')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return true;
  return false;
}

function parseSafeImagesList(
  rawImages: unknown,
  fallbackImageUrl = '',
): { ok: true; images: string[]; primaryUrl: string } | { ok: false; error: string } {
  if (rawImages !== undefined) {
    if (!Array.isArray(rawImages)) {
      return { ok: false, error: 'صيغة قائمة الصور غير صالحة.' };
    }
    if (rawImages.length > 4) {
      return { ok: false, error: 'الحد الأقصى للصور لكل قطعة هو 4 صور.' };
    }
    const cleaned: string[] = [];
    const perImageLimit = rawImages.length > 1 ? 200_000 : 350_000;
    for (const entry of rawImages) {
      if (typeof entry !== 'string') {
        return { ok: false, error: 'صيغة إحدى الصور غير صالحة.' };
      }
      const trimmed = entry.trim();
      if (!trimmed) continue;
      if (!isSafeImageUrl(trimmed, perImageLimit)) {
        return { ok: false, error: 'صيغة أو حجم إحدى الصور غير صالح.' };
      }
      cleaned.push(trimmed);
    }
    return {
      ok: true,
      images: cleaned,
      primaryUrl: cleaned[0] ?? '',
    };
  }

  const trimmed = fallbackImageUrl.trim();
  if (!isSafeImageUrl(trimmed)) {
    return { ok: false, error: 'صيغة أو حجم الصورة غير صالح.' };
  }
  return {
    ok: true,
    images: trimmed ? [trimmed] : [],
    primaryUrl: trimmed,
  };
}

function parseOptionalItemSnapshot(raw: unknown): ServerItemSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
  const category = obj.category as ServerItemCategory;
  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 600) : '';
  const foundLocation =
    typeof obj.foundLocation === 'string' && obj.foundLocation.trim().length >= 2
      ? obj.foundLocation.trim().slice(0, 100)
      : 'داخل المدرسة';
  const foundDate = typeof obj.foundDate === 'string' ? obj.foundDate.trim() : '';
  const referenceCode =
    typeof obj.referenceCode === 'string' ? obj.referenceCode.trim().toUpperCase() : '';
  if (title.length < 2 || !VALID_CATEGORIES.has(category) || !DATE_REGEX.test(foundDate) || !REF_CODE_REGEX.test(referenceCode)) {
    return undefined;
  }
  const parsedImgs = parseSafeImagesList(
    obj.images,
    typeof obj.imageUrl === 'string' ? obj.imageUrl : '',
  );
  if (!parsedImgs.ok) return undefined;
  const status =
    obj.status === 'available' || obj.status === 'claimed' || obj.status === 'received'
      ? obj.status
      : 'available';
  return {
    title,
    category,
    description,
    foundLocation,
    foundDate,
    referenceCode,
    imageUrl: parsedImgs.primaryUrl,
    images: parsedImgs.images,
    status,
    handedOverTo: typeof obj.handedOverTo === 'string' ? obj.handedOverTo.trim().slice(0, 100) : '',
    createdByLabel:
      typeof obj.createdByLabel === 'string' && obj.createdByLabel.trim()
        ? obj.createdByLabel.trim().slice(0, 100)
        : 'إدارة المدرسة',
    isDemo: obj.isDemo === true,
    hidden: obj.hidden === true,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
  };
}

// Per-IP sliding-window rate limiter for auth & public metric routes
const authAttempts = new Map<string, number[]>();
const visitCooldowns = new Map<string, number>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 30;
const VISIT_COOLDOWN_MS = 60 * 1000;

function isRateLimited(
  bucketKey: string,
  maxAttempts = MAX_ATTEMPTS_PER_WINDOW,
  windowMs = RATE_WINDOW_MS,
): boolean {
  const now = Date.now();
  const timestamps = (authAttempts.get(bucketKey) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxAttempts) {
    authAttempts.set(bucketKey, timestamps);
    return true;
  }
  timestamps.push(now);
  authAttempts.set(bucketKey, timestamps);
  return false;
}

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function requireManagement(
  req: express.Request,
  res: express.Response,
): ManagementSession | null {
  const token = extractBearerToken(req);
  const session = verifyManagementToken(token);
  if (!session) {
    res.status(401).json({
      ok: false,
      error: 'انتهت جلسة الإدارة أو لم يتم تسجيل الدخول. يرجى تسجيل الدخول مجدداً.',
    });
    return null;
  }
  return session;
}

function requireAdminOnly(
  req: express.Request,
  res: express.Response,
): ManagementSession | null {
  const session = requireManagement(req, res);
  if (!session) return null;
  if (session.role !== 'admin') {
    res.status(403).json({
      ok: false,
      error: 'هذا الإجراء مخصص لمدير النظام فقط.',
    });
    return null;
  }
  return session;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Never cache dynamic API responses in browsers or Vercel Edge CDN
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // ===========================================================================
  // PUBLIC CATALOG & SITE SETTINGS
  // ===========================================================================
  app.get('/api/items', (_req, res) => {
    res.json({ ok: true, items: listLostItems({ includeHidden: false }) });
  });

  app.get('/api/admin/items', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;
    res.json({ ok: true, items: listLostItems({ includeHidden: true }) });
  });

  app.get('/api/settings', (_req, res) => {
    res.json({ ok: true, ...getPublicSiteSettings() });
  });

  // Public site visit counter (1 counted visit per IP per 60s to prevent refresh/bot inflation)
  app.post('/api/metrics/visit', (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const lastVisit = visitCooldowns.get(ip) ?? 0;
    if (now - lastVisit >= VISIT_COOLDOWN_MS) {
      visitCooldowns.set(ip, now);
      const result = incrementVisitCount();
      res.json({ ok: true, visitCount: result.visitCount, counted: true });
      return;
    }
    const current = getPublicSiteSettings();
    res.json({ ok: true, visitCount: current.visitCount, counted: false });
  });

  // Public star-only platform rating (integers 1..5 only, no comments stored)
  app.post('/api/metrics/rate', (req, res) => {
    const key = `rate:${req.ip || 'unknown'}`;
    if (isRateLimited(key, 5, 15 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: 'تم استلام تقييمك مسبقاً، شكراً لمشاركتك.',
      });
      return;
    }

    const stars = req.body?.stars;
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
      res.status(400).json({
        ok: false,
        error: 'يرجى اختيار تقييم بين 1 و 5 نجوم.',
      });
      return;
    }

    const result = recordStarRating(stars);
    res.json({
      ok: true,
      ratingCount: result.ratingCount,
      ratingAverage: result.ratingAverage,
    });
  });

  // ===========================================================================
  // STUDENT / PARENT PHONE VERIFICATION & CLAIMS (ZERO STUDENT PII RETURNED)
  // ===========================================================================
  app.post('/api/phone/verify', (req, res) => {
    const key = `student:${req.ip || 'unknown'}`;
    if (isRateLimited(key)) {
      res.status(429).json({
        ok: false,
        error: 'تم تجاوز عدد المحاولات المسموح بها مؤقتاً. يرجى المحاولة بعد دقائق.',
      });
      return;
    }

    const suffix = normalizeSaudiSuffix(req.body?.digits);
    if (!/^5[0-9]{8}$/.test(suffix)) {
      res.status(400).json({
        ok: false,
        error: 'يرجى إدخال 9 أرقام تبدأ بالرقم 5 بعد مفتاح الدولة 966.',
      });
      return;
    }

    const fullPhone = `966${suffix}`;
    if (!isRegisteredSchoolPhone(fullPhone)) {
      res.status(403).json({
        ok: false,
        error: 'رقم الجوال غير مسجل ضمن أرقام التواصل المعتمدة في مدرسة ابن الجوزي للموهوبين.',
      });
      return;
    }

    const token = signPhoneSessionToken(fullPhone);
    res.json({ ok: true, token });
  });

  app.get('/api/phone/session', (req, res) => {
    const token = extractBearerToken(req);
    const phone = verifyPhoneSessionToken(token);
    if (!phone || !isRegisteredSchoolPhone(phone)) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true });
  });

  app.post('/api/claims', (req, res) => {
    const token = extractBearerToken(req);
    const phone = verifyPhoneSessionToken(token);
    if (!phone || !isRegisteredSchoolPhone(phone)) {
      res.status(401).json({
        ok: false,
        error: 'يرجى الدخول أولاً برقم الجوال المستخدم في المدرسة للتواصل.',
      });
      return;
    }

    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    const verificationNote =
      typeof req.body?.verificationNote === 'string'
        ? req.body.verificationNote.trim().slice(0, 400)
        : '';

    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }

    const item = findLostItemById(itemId);
    if (!item || item.hidden === true) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة المفقودة.' });
      return;
    }
    if (item.status !== 'available' || hasActiveClaimForItem(itemId)) {
      res.status(409).json({
        ok: false,
        error: 'سبق تقديم طلب استلام لهذه القطعة وهي قيد المراجعة أو تم تسليمها.',
      });
      return;
    }

    const entries = getRosterEntriesForPhone(phone);
    if (entries.length === 0) {
      res.status(403).json({ ok: false, error: 'رقم الجوال غير مسجل في قائمة المدرسة.' });
      return;
    }

    const studentShortName = entries.map((e) => e.shortName).join(' / ');
    const studentGrade = entries.map((e) => e.grade).join(' / ');

    const redactedClaim = createServerClaim({
      itemId: item.id,
      itemTitle: item.title,
      itemReferenceCode: item.referenceCode,
      parentPhone: phone,
      studentShortName,
      studentGrade,
      verificationNote,
    });
    updateServerLostItemStatus(item.id, 'claimed');

    res.status(201).json({ ok: true, claim: redactedClaim });
  });

  app.get('/api/claims/mine', (req, res) => {
    const token = extractBearerToken(req);
    const phone = verifyPhoneSessionToken(token);
    if (!phone || !isRegisteredSchoolPhone(phone)) {
      res.status(401).json({ ok: false, claims: [] });
      return;
    }
    res.json({ ok: true, claims: getRedactedClaimsForPhone(phone) });
  });

  // ===========================================================================
  // ADMIN & DELEGATED STAFF AUTHENTICATION
  // ===========================================================================
  app.get('/api/auth/admin/status', (_req, res) => {
    res.json({
      ok: true,
      adminEmail: getAdminEmail(),
      setupRequired: isAdminSetupRequired(),
      envManaged: isAdminEnvPasswordConfigured(),
    });
  });

  app.post('/api/auth/admin/setup', (req, res) => {
    if (isRateLimited(`admin_setup:${req.ip || 'unknown'}`)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات مؤقتاً.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    // If admin password is already configured (e.g. via Vercel Environment Variables
    // or a previous setup), authenticate directly if credentials match, or instruct
    // the client to switch immediately to the standard login screen.
    if (!isAdminSetupRequired()) {
      if (verifyAdminCredentials(email, password)) {
        const token = signAdminSessionToken();
        const session: ManagementSession = {
          role: 'admin',
          id: 'admin',
          name: 'مدير النظام',
          identifier: getAdminEmail(),
        };
        res.json({ ok: true, token, session });
        return;
      }
      res.status(401).json({
        ok: false,
        alreadyConfigured: true,
        error: 'تم تفعيل كلمة سر المدير مسبقاً، والرقم السري المدخل غير صحيح.',
      });
      return;
    }

    if (email !== getAdminEmail()) {
      res.status(400).json({ ok: false, error: 'البريد الإلكتروني غير مطابق لبريد الإدارة المعتمد.' });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ ok: false, error: 'يجب أن تتكون كلمة السر من 4 خانات على الأقل.' });
      return;
    }

    const claimed = claimInitialAdminPassword(email, password);
    if (!claimed) {
      res.status(409).json({
        ok: false,
        alreadyConfigured: true,
        error: 'تعذر تفعيل كلمة السر، يرجى المحاولة مجدداً.',
      });
      return;
    }

    const token = signAdminSessionToken();
    const session: ManagementSession = {
      role: 'admin',
      id: 'admin',
      name: 'مدير النظام',
      identifier: getAdminEmail(),
    };
    res.json({ ok: true, token, session });
  });

  app.post('/api/auth/admin/login', (req, res) => {
    if (isRateLimited(`admin_login:${req.ip || 'unknown'}`)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد محاولات الدخول مؤقتاً.' });
      return;
    }
    if (isAdminSetupRequired()) {
      res.status(409).json({
        ok: false,
        setupRequired: true,
        error: 'يرجى تعيين كلمة سر المدير لأول مرة للمتابعة.',
      });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!verifyAdminCredentials(email, password)) {
      res.status(401).json({ ok: false, error: 'البريد الإلكتروني أو الرقم السري غير صحيح.' });
      return;
    }

    const token = signAdminSessionToken();
    const session: ManagementSession = {
      role: 'admin',
      id: 'admin',
      name: 'مدير النظام',
      identifier: getAdminEmail(),
    };
    res.json({ ok: true, token, session });
  });

  // Exchange a verified Firebase Google Admin ID Token for a signed Express admin session token
  app.post('/api/auth/admin/firebase-exchange', async (req, res) => {
    if (isRateLimited(`admin_fb_exchange:${req.ip || 'unknown'}`, 30)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات مؤقتاً.' });
      return;
    }

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken || idToken.length > 8192) {
      res.status(400).json({ ok: false, error: 'رمز التحقق غير صالح.' });
      return;
    }

    const apiKey = getFirebaseWebApiKey();
    if (!apiKey) {
      res.status(503).json({ ok: false, error: 'إعدادات التحقق السحابي غير متوفرة حالياً.' });
      return;
    }

    try {
      const lookupResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      );
      if (!lookupResp.ok) {
        res.status(401).json({ ok: false, error: 'تعذر التحقق من جلسة Google المعتمدة.' });
        return;
      }
      const lookupData = (await lookupResp.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean }>;
      };
      const user = lookupData.users?.[0];
      const verifiedEmail =
        user?.emailVerified === true && typeof user.email === 'string'
          ? user.email.trim().toLowerCase()
          : '';

      if (!verifiedEmail || verifiedEmail !== getAdminEmail()) {
        res.status(403).json({
          ok: false,
          error: 'هذا الحساب غير مخول بصلاحيات مدير النظام.',
        });
        return;
      }

      const token = signAdminSessionToken();
      const session: ManagementSession = {
        role: 'admin',
        id: 'admin',
        name: 'مدير النظام',
        identifier: getAdminEmail(),
      };
      res.json({ ok: true, token, session });
    } catch {
      res.status(502).json({ ok: false, error: 'تعذر التواصل مع خدمة التحقق السحابي.' });
    }
  });

  // Delegated Staff: check phone (fixed 966 prefix) -> first-time setup vs password login
  app.post('/api/staff/check-phone', (req, res) => {
    if (isRateLimited(`staff_check:${req.ip || 'unknown'}`)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات مؤقتاً.' });
      return;
    }

    const suffix = normalizeSaudiSuffix(req.body?.digits);
    if (!/^5[0-9]{8}$/.test(suffix)) {
      res.status(400).json({
        ok: false,
        error: 'يرجى إدخال 9 أرقام تبدأ بالرقم 5 بعد مفتاح 966.',
      });
      return;
    }

    const fullPhone = `966${suffix}`;
    const member = findStaffByPhone(fullPhone);
    if (!member) {
      res.status(404).json({
        ok: false,
        error: 'رقم الجوال غير مسجل ضمن فريق العمل المفوض من الإدارة.',
      });
      return;
    }
    if (!member.active) {
      res.status(403).json({
        ok: false,
        error: 'تم إيقاف هذا الحساب من قبل مدير النظام.',
      });
      return;
    }

    res.json({
      ok: true,
      status: member.passwordHash === null ? 'setup_required' : 'password_required',
    });
  });

  // Delegated Staff: first-time password choice
  app.post('/api/staff/setup-password', (req, res) => {
    if (isRateLimited(`staff_setup:${req.ip || 'unknown'}`)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات مؤقتاً.' });
      return;
    }

    const suffix = normalizeSaudiSuffix(req.body?.digits);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!/^5[0-9]{8}$/.test(suffix)) {
      res.status(400).json({ ok: false, error: 'رقم الجوال غير صالح.' });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ ok: false, error: 'يجب أن تتكون كلمة السر من 4 خانات على الأقل.' });
      return;
    }

    const result = completeStaffFirstTimePassword(`966${suffix}`, password);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }

    const token = signStaffSessionToken(result.member.id, result.member.tokenVersion);
    const session: ManagementSession = {
      role: 'staff',
      id: result.member.id,
      name: result.member.name,
      identifier: result.member.phone,
    };
    res.json({ ok: true, token, session });
  });

  // Delegated Staff: login with Student Name + Password (or legacy phone + password)
  app.post('/api/staff/login', (req, res) => {
    if (isRateLimited(`staff_login:${req.ip || 'unknown'}`)) {
      res.status(429).json({ ok: false, error: 'تم تجاوز عدد محاولات الدخول مؤقتاً.' });
      return;
    }

    const studentName =
      typeof req.body?.studentName === 'string' ? req.body.studentName.trim().slice(0, 100) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (studentName) {
      if (studentName.length < 2 || !password) {
        res.status(400).json({ ok: false, error: 'يرجى إدخال اسم الطالب والرقم السري.' });
        return;
      }
      const result = verifyStaffLoginByName(studentName, password);
      if (!result.ok) {
        res.status(401).json({ ok: false, error: result.error });
        return;
      }
      const token = signStaffSessionToken(result.member.id, result.member.tokenVersion);
      const session: ManagementSession = {
        role: 'staff',
        id: result.member.id,
        name: result.member.name,
        identifier: result.member.phone || result.member.name,
      };
      res.json({ ok: true, token, session });
      return;
    }

    const suffix = normalizeSaudiSuffix(req.body?.digits);
    if (!/^5[0-9]{8}$/.test(suffix) || !password) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال اسم الطالب والرقم السري.' });
      return;
    }

    const result = verifyStaffLogin(`966${suffix}`, password);
    if (!result.ok) {
      res.status(401).json({ ok: false, error: result.error });
      return;
    }

    const token = signStaffSessionToken(result.member.id, result.member.tokenVersion);
    const session: ManagementSession = {
      role: 'staff',
      id: result.member.id,
      name: result.member.name,
      identifier: result.member.phone || result.member.name,
    };
    res.json({ ok: true, token, session });
  });

  // Session check
  app.get('/api/mgmt/session', (req, res) => {
    const session = verifyManagementToken(extractBearerToken(req));
    if (!session) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, session });
  });

  // Self password change (available for both delegated staff & non-env admin)
  app.post('/api/mgmt/change-password', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 4 || newPassword.length > 100) {
      res.status(400).json({
        ok: false,
        error: 'يجب أن تتكون كلمة السر الجديدة من 4 خانات على الأقل.',
      });
      return;
    }

    if (session.role === 'admin') {
      const result = changeAdminPassword(currentPassword, newPassword);
      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.error });
        return;
      }
      const nextToken = signAdminSessionToken();
      res.json({ ok: true, token: nextToken });
      return;
    }

    const result = changeOwnStaffPassword(session.id, currentPassword, newPassword);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    const nextToken = signStaffSessionToken(result.member.id, result.member.tokenVersion);
    res.json({ ok: true, token: nextToken });
  });

  // ===========================================================================
  // LOST ITEMS MANAGEMENT (PUBLISH, DELIVER & PHOTOS: ADMIN + STAFF | DELETE: ADMIN ONLY)
  // ===========================================================================
  app.post('/api/items', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const id =
      typeof req.body?.id === 'string' && ITEM_ID_REGEX.test(req.body.id.trim())
        ? req.body.id.trim()
        : undefined;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const category = req.body?.category as ServerItemCategory;
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
    const foundLocation =
      typeof req.body?.foundLocation === 'string'
        ? req.body.foundLocation.trim().slice(0, 100)
        : '';
    const foundDate = typeof req.body?.foundDate === 'string' ? req.body.foundDate.trim() : '';
    const referenceCode =
      typeof req.body?.referenceCode === 'string'
        ? req.body.referenceCode.trim().toUpperCase()
        : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';

    if (title.length < 2) {
      res.status(400).json({ ok: false, error: 'يرجى كتابة اسم القطعة المفقودة.' });
      return;
    }
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ ok: false, error: 'التصنيف المختار غير صالح.' });
      return;
    }
    if (foundLocation.length < 2) {
      res.status(400).json({ ok: false, error: 'يرجى تحديد مكان العثور على القطعة.' });
      return;
    }
    if (!DATE_REGEX.test(foundDate)) {
      res.status(400).json({ ok: false, error: 'تاريخ العثور غير صالح.' });
      return;
    }
    if (!REF_CODE_REGEX.test(referenceCode)) {
      res.status(400).json({
        ok: false,
        error: 'الرقم المرجعي يجب أن يبدأ بـ MJ- متبوعاً بأحرف أو أرقام.',
      });
      return;
    }
    const parsedImages = parseSafeImagesList(req.body?.images, imageUrl);
    if (!parsedImages.ok) {
      res.status(400).json({ ok: false, error: parsedImages.error });
      return;
    }

    const item = createServerLostItem({
      id,
      title,
      category,
      description,
      foundLocation,
      foundDate,
      referenceCode,
      imageUrl: parsedImages.primaryUrl,
      images: parsedImages.images,
      createdByLabel: session.role === 'admin' ? 'إدارة المدرسة' : session.name,
    });
    res.status(201).json({ ok: true, item });
  });

  // Add or change item photos (full permission for both Admin and Active Staff)
  app.put('/api/items/:id/photos', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const itemId = req.params.id;
    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }

    const parsedImages = parseSafeImagesList(
      req.body?.images,
      typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
    );
    if (!parsedImages.ok) {
      res.status(400).json({ ok: false, error: parsedImages.error });
      return;
    }

    const snapshot = parseOptionalItemSnapshot(req.body?.itemSnapshot);
    const updated = updateServerLostItemPhotos(itemId, parsedImages.images, snapshot);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة.' });
      return;
    }
    res.json({ ok: true, item: updated });
  });

  app.post('/api/items/:id/receive', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const itemId = req.params.id;
    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }
    const recipientLabel =
      typeof req.body?.recipientLabel === 'string' && req.body.recipientLabel.trim()
        ? req.body.recipientLabel.trim().slice(0, 100)
        : 'ولي الأمر';
    const snapshot = parseOptionalItemSnapshot(req.body?.itemSnapshot);

    const updated = updateServerLostItemStatus(itemId, 'received', recipientLabel, snapshot);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة.' });
      return;
    }
    syncClaimsForItemAction(itemId, 'received', `تم التسليم بواسطة ${session.name} إلى: ${recipientLabel}`);
    res.json({ ok: true, item: updated });
  });

  app.post('/api/items/:id/reopen', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const itemId = req.params.id;
    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }
    const snapshot = parseOptionalItemSnapshot(req.body?.itemSnapshot);
    const updated = updateServerLostItemStatus(itemId, 'available', '', snapshot);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة.' });
      return;
    }
    syncClaimsForItemAction(itemId, 'reopen', `تمت إعادة إتاحة القطعة بواسطة ${session.name}.`);
    res.json({ ok: true, item: updated });
  });

  // Hide/show item from public catalog while keeping it in Admin inventory
  app.patch('/api/items/:id/visibility', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const itemId = req.params.id;
    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }
    const hidden = req.body?.hidden;
    if (typeof hidden !== 'boolean') {
      res.status(400).json({ ok: false, error: 'قيمة حالة الظهور غير صالحة.' });
      return;
    }
    const snapshot = parseOptionalItemSnapshot(req.body?.itemSnapshot);
    const updated = setServerLostItemVisibility(itemId, hidden, snapshot);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة.' });
      return;
    }
    res.json({ ok: true, item: updated });
  });

  // STRICT RBAC: Only Admin can permanently delete all demo/starter items
  app.delete('/api/items/demos', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;
    const result = deleteAllDemoItems();
    res.json({ ok: true, deletedCount: result.deletedCount });
  });

  // STRICT RBAC: Only Admin can delete items (Staff cannot delete!)
  app.delete('/api/items/:id', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const itemId = req.params.id;
    if (!ITEM_ID_REGEX.test(itemId)) {
      res.status(400).json({ ok: false, error: 'معرف القطعة غير صالح.' });
      return;
    }
    const deleted = deleteServerLostItem(itemId);
    if (!deleted) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على القطعة.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/items/seed', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;
    const seeded = seedServerStarterItems('إدارة المدرسة');
    res.json({ ok: true, items: seeded });
  });

  // STRICT RBAC: Only Admin can change or restore the homepage hero image
  app.put('/api/admin/settings/hero-image', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const reset = req.body?.reset === true;
    if (reset) {
      setHeroImageUrl(null);
      res.json({ ok: true, ...getPublicSiteSettings() });
      return;
    }

    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    if (!imageUrl || !isSafeImageUrl(imageUrl, 600_000)) {
      res.status(400).json({
        ok: false,
        error: 'صيغة الصورة غير مدعومة أو حجمها كبير جداً. يرجى رفع صورة JPG أو PNG أو WebP.',
      });
      return;
    }

    setHeroImageUrl(imageUrl);
    res.json({ ok: true, ...getPublicSiteSettings() });
  });

  // ===========================================================================
  // CLAIMS MANAGEMENT (ADMIN + ACTIVE STAFF)
  // ===========================================================================
  app.get('/api/admin/claims', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;
    res.json({
      ok: true,
      claims: getAllClaimsForAdmin(),
      rosterStats: getRosterStats(),
    });
  });

  app.post('/api/admin/claims/:id/resolve', (req, res) => {
    const session = requireManagement(req, res);
    if (!session) return;

    const claimId = req.params.id;
    const status = req.body?.status;
    const adminNote =
      typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 300) : '';

    if (status !== 'received' && status !== 'rejected') {
      res.status(400).json({ ok: false, error: 'حالة الطلب غير صالحة.' });
      return;
    }

    const updated = resolveServerClaim(claimId, status, adminNote);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على طلب الاستلام.' });
      return;
    }

    if (status === 'received') {
      updateServerLostItemStatus(
        updated.itemId,
        'received',
        `${updated.studentShortName} (${updated.studentGrade})`,
      );
    } else {
      updateServerLostItemStatus(updated.itemId, 'available', '');
    }

    res.json({ ok: true, claim: updated });
  });

  // ===========================================================================
  // STAFF TEAM MANAGEMENT (STRICTLY ADMIN ONLY)
  // ===========================================================================
  app.get('/api/admin/staff', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;
    res.json({ ok: true, staff: listStaffMembers() });
  });

  app.post('/api/admin/staff', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : undefined;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const password =
      typeof req.body?.password === 'string'
        ? req.body.password.trim()
        : typeof req.body?.initialPassword === 'string'
          ? req.body.initialPassword.trim()
          : '';
    const rawDigits = typeof req.body?.digits === 'string' ? req.body.digits.trim() : '';
    const suffix = rawDigits ? normalizeSaudiSuffix(rawDigits) : '';

    if (name.length < 2) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال اسم الطالب (حرفين على الأقل).' });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({
        ok: false,
        error: 'يرجى إدخال رقم سري يتكون من 4 خانات على الأقل.',
      });
      return;
    }
    if (rawDigits && !/^5[0-9]{8}$/.test(suffix)) {
      res.status(400).json({
        ok: false,
        error: 'رقم الجوال الاختياري غير صالح (أدخل 9 أرقام تبدأ بـ 5 أو اتركه فارغاً).',
      });
      return;
    }

    const created = createStaffMember({
      id,
      name,
      password,
      phone: suffix ? `966${suffix}` : '',
    });
    if (!created.ok) {
      res.status(409).json({ ok: false, error: created.error });
      return;
    }
    res.status(201).json({ ok: true, member: created.member });
  });

  app.post('/api/admin/staff/sync', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const members = Array.isArray(req.body?.members) ? req.body.members : null;
    if (!members || members.length > 100) {
      res.status(400).json({ ok: false, error: 'قائمة فريق العمل غير صالحة.' });
      return;
    }
    const synced = syncStaffMembersFromCloud(members);
    res.json({ ok: true, staff: synced });
  });

  app.patch('/api/admin/staff/:id/status', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const active = req.body?.active;
    if (typeof active !== 'boolean') {
      res.status(400).json({ ok: false, error: 'قيمة حالة الحساب غير صالحة.' });
      return;
    }
    const updated = setStaffActiveStatus(req.params.id, active);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على الحساب.' });
      return;
    }
    res.json({ ok: true, member: updated });
  });

  app.patch('/api/admin/staff/:id/password', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const resetToFirstLogin = req.body?.resetToFirstLogin === true;
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!resetToFirstLogin && (newPassword.length < 4 || newPassword.length > 100)) {
      res.status(400).json({
        ok: false,
        error: 'يجب أن تتكون كلمة السر الجديدة من 4 خانات على الأقل.',
      });
      return;
    }

    const updated = adminResetStaffPassword(
      req.params.id,
      resetToFirstLogin ? null : newPassword,
    );
    if (!updated) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على الحساب.' });
      return;
    }
    res.json({ ok: true, member: updated });
  });

  app.delete('/api/admin/staff/:id', (req, res) => {
    const admin = requireAdminOnly(req, res);
    if (!admin) return;

    const ok = deleteStaffMember(req.params.id);
    if (!ok) {
      res.status(404).json({ ok: false, error: 'لم يتم العثور على الحساب.' });
      return;
    }
    res.json({ ok: true });
  });

  // Ensure unknown /api/* paths always return structured JSON (never HTML 404)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ ok: false, error: 'المسار المطلوب غير موجود.' });
  });

  return app;
}
