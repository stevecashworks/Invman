import { NextResponse, type NextRequest } from 'next/server';
import { verifyFirebaseBearerToken } from '@/lib/firebaseTokenVerify';
import {
  getBillingConfig,
  getOrCreateWorkspaceSubscription,
  listWorkspacePayments,
} from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim() || '';
  const businessName = req.nextUrl.searchParams.get('businessName')?.trim() || '';
  if (!businessId || !/^[a-zA-Z0-9_-]{1,128}$/.test(businessId)) {
    return NextResponse.json({ error: 'Valid businessId is required.' }, { status: 400 });
  }

  const config = getBillingConfig();
  const subscription = getOrCreateWorkspaceSubscription({
    businessId,
    businessName,
    ownerUid: user.uid,
    ownerEmail: user.email,
  });
  const payments = listWorkspacePayments(businessId);

  return NextResponse.json({ config, subscription, payments });
}
