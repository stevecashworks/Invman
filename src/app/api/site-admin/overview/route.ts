import { NextResponse, type NextRequest } from 'next/server';
import {
  getRequestSiteAdminSession,
  unauthorizedResponse,
} from '@/lib/siteAdminAuth';
import { getSiteAdminOverview } from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestSiteAdminSession(req);
  if (!session) return unauthorizedResponse();

  const overview = getSiteAdminOverview();
  return NextResponse.json({
    adminEmail: session.email,
    ...overview,
  });
}
