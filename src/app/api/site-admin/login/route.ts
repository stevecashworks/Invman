import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  buildSessionCookieHeader,
  createSiteAdminSessionToken,
  forbiddenCsrfResponse,
  isSiteAdminConfigured,
  verifySameOriginCsrf,
  verifySiteAdminCredentials,
} from '@/lib/siteAdminAuth';

export const dynamic = 'force-dynamic';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid admin email').max(200),
  password: z.string().min(1, 'Enter your admin password').max(256),
});

export async function POST(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return forbiddenCsrfResponse();
  }

  if (!isSiteAdminConfigured()) {
    return NextResponse.json(
      {
        error:
          'Site admin credentials are not configured. Set SITE_ADMIN_EMAIL and SITE_ADMIN_PASSWORD in your environment variables (.env / Secrets).',
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Enter valid credentials.' },
      { status: 400 }
    );
  }

  const valid = verifySiteAdminCredentials(parsed.data.email, parsed.data.password);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid site admin email or password.' }, { status: 401 });
  }

  const token = createSiteAdminSessionToken(parsed.data.email);
  const res = NextResponse.json({
    authenticated: true,
    email: parsed.data.email.trim().toLowerCase(),
  });
  res.headers.append('Set-Cookie', buildSessionCookieHeader(token));
  return res;
}
