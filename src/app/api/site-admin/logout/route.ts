import { NextResponse, type NextRequest } from 'next/server';
import {
  buildClearSessionCookieHeader,
  forbiddenCsrfResponse,
  verifySameOriginCsrf,
} from '@/lib/siteAdminAuth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return forbiddenCsrfResponse();
  }
  const res = NextResponse.json({ authenticated: false });
  res.headers.append('Set-Cookie', buildClearSessionCookieHeader());
  return res;
}
