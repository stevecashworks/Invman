import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';

const COOKIE_NAME = 'invman_site_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface SessionPayload {
  email: string;
  role: 'site_admin';
  iat: number;
  exp: number;
}

const globalForAdmin = globalThis as typeof globalThis & {
  __invmanSiteAdminSessionSecret?: string;
};

function getSessionSecret(): string {
  const fromEnv = process.env.SITE_ADMIN_SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;

  const adminEmail = process.env.SITE_ADMIN_EMAIL?.trim().toLowerCase() || '';
  const adminPassword = process.env.SITE_ADMIN_PASSWORD || '';
  if (adminEmail && adminPassword) {
    // Deterministic across serverless instances (e.g., Vercel) without hardcoding secrets.
    // Rotating SITE_ADMIN_PASSWORD automatically invalidates existing sessions.
    return crypto
      .createHmac('sha256', adminPassword)
      .update(`invman:site-admin-session:v1:${adminEmail}`, 'utf8')
      .digest('hex');
  }

  if (!globalForAdmin.__invmanSiteAdminSessionSecret) {
    globalForAdmin.__invmanSiteAdminSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAdmin.__invmanSiteAdminSessionSecret;
}

export function isSiteAdminConfigured(): boolean {
  const email = process.env.SITE_ADMIN_EMAIL?.trim() || '';
  const password = process.env.SITE_ADMIN_PASSWORD || '';
  return email.length > 0 && password.length > 0;
}

function safeCompare(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function verifySiteAdminCredentials(email: string, password: string): boolean {
  const expectedEmail = process.env.SITE_ADMIN_EMAIL?.trim().toLowerCase() || '';
  const expectedPassword = process.env.SITE_ADMIN_PASSWORD || '';
  if (!expectedEmail || !expectedPassword) return false;
  const emailOk = safeCompare(email.trim().toLowerCase(), expectedEmail);
  const passOk = safeCompare(password, expectedPassword);
  return emailOk && passOk;
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  if (!safeCompare(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      parsed.role !== 'site_admin' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createSiteAdminSessionToken(email: string): string {
  const now = Date.now();
  return signToken({
    email: email.trim().toLowerCase(),
    role: 'site_admin',
    iat: now,
    exp: now + SESSION_TTL_MS,
  });
}

export function buildSessionCookieHeader(token: string): string {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
}

export function buildClearSessionCookieHeader(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
}

export function getRequestSiteAdminSession(req: NextRequest): SessionPayload | null {
  const raw = req.cookies.get(COOKIE_NAME)?.value;
  return verifyToken(raw ? decodeURIComponent(raw) : null);
}

export async function getSiteAdminSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  return verifyToken(raw ? decodeURIComponent(raw) : null);
}

export function verifySameOriginCsrf(req: NextRequest): boolean {
  // Custom header check works cleanly even in cross-origin preview iframes
  if (req.headers.get('x-requested-with') === 'INVMAN') {
    return true;
  }
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

export function unauthorizedResponse() {
  return NextResponse.json({ error: 'Site admin authentication required.' }, { status: 401 });
}

export function forbiddenCsrfResponse() {
  return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
}
