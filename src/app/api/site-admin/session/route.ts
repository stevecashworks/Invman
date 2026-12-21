import { NextResponse, type NextRequest } from 'next/server';
import {
  getRequestSiteAdminSession,
  isSiteAdminConfigured,
} from '@/lib/siteAdminAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const configured = isSiteAdminConfigured();
  const session = getRequestSiteAdminSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, configured });
  }
  return NextResponse.json({
    authenticated: true,
    configured,
    email: session.email,
    expiresAt: session.exp,
  });
}
