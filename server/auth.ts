import crypto from 'node:crypto';
import {
  findStaffById,
  getAdminEmail,
  getAdminTokenVersion,
} from './staffStore.ts';

const SESSION_SECRET = (() => {
  const explicit = (process.env.SESSION_SECRET ?? '').trim();
  if (explicit.length >= 16) return explicit;

  const envAdminPass = (process.env.ADMIN_PASSWORD ?? '').trim();
  if (envAdminPass.length > 0) {
    return crypto
      .createHmac('sha256', envAdminPass)
      .update(
        `mawjood-session-signing:${process.env.VERCEL_PROJECT_ID || process.env.ADMIN_EMAIL || 'school'}`,
      )
      .digest('hex');
  }

  return crypto.randomBytes(32).toString('hex');
})();

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function signTokenPayload(payloadObj: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyTokenPayload(token: string): Record<string, unknown> | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signPhoneSessionToken(phone: string): string {
  const now = Date.now();
  return signTokenPayload({ kind: 'student_phone', phone, iat: now, exp: now + TOKEN_TTL_MS });
}

export function verifyPhoneSessionToken(token: string): string | null {
  const parsed = verifyTokenPayload(token);
  if (!parsed || parsed.kind !== 'student_phone' || typeof parsed.phone !== 'string') {
    return null;
  }
  return parsed.phone;
}

export type ManagementRole = 'admin' | 'staff';

export interface ManagementSession {
  role: ManagementRole;
  id: string;
  name: string;
  identifier: string; // email for admin, phone for staff
}

export function signAdminSessionToken(): string {
  const now = Date.now();
  return signTokenPayload({
    kind: 'mgmt',
    role: 'admin',
    sub: 'admin',
    ver: getAdminTokenVersion(),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  });
}

export function signStaffSessionToken(staffId: string, tokenVersion: number): string {
  const now = Date.now();
  return signTokenPayload({
    kind: 'mgmt',
    role: 'staff',
    sub: staffId,
    ver: tokenVersion,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  });
}

export function verifyManagementToken(token: string): ManagementSession | null {
  const parsed = verifyTokenPayload(token);
  if (!parsed || parsed.kind !== 'mgmt') return null;

  if (parsed.role === 'admin' && parsed.sub === 'admin') {
    if (parsed.ver !== getAdminTokenVersion()) return null;
    return {
      role: 'admin',
      id: 'admin',
      name: 'مدير النظام',
      identifier: getAdminEmail(),
    };
  }

  if (parsed.role === 'staff' && typeof parsed.sub === 'string') {
    const member = findStaffById(parsed.sub);
    if (!member || !member.active || member.tokenVersion !== parsed.ver) {
      return null;
    }
    return {
      role: 'staff',
      id: member.id,
      name: member.name,
      identifier: member.phone || member.name,
    };
  }

  return null;
}
