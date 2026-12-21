import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  forbiddenCsrfResponse,
  getRequestSiteAdminSession,
  unauthorizedResponse,
  verifySameOriginCsrf,
} from '@/lib/siteAdminAuth';
import { adminUpdateWorkspaceSubscription } from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

const updateSchema = z.object({
  businessName: z.string().trim().max(120).optional(),
  ownerEmail: z.string().trim().max(200).optional(),
  status: z.enum(['trial', 'active', 'expired', 'suspended']),
  cycle: z.enum(['trial', 'monthly', 'quarterly', 'semiannual', 'annual', 'biennial']),
  expiresAt: z.string().trim().min(4),
  recordManualPaymentAmount: z.coerce.number().min(0).max(10000000).optional(),
  note: z.string().trim().max(400).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ businessId: string }> }
) {
  if (!verifySameOriginCsrf(req)) return forbiddenCsrfResponse();
  const session = getRequestSiteAdminSession(req);
  if (!session) return unauthorizedResponse();

  const { businessId } = await context.params;
  if (!businessId || !/^[a-zA-Z0-9_-]{1,128}$/.test(businessId)) {
    return NextResponse.json({ error: 'Invalid workspace ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid subscription update.' },
      { status: 400 }
    );
  }

  try {
    const subscription = adminUpdateWorkspaceSubscription({
      businessId,
      businessName: parsed.data.businessName,
      ownerEmail: parsed.data.ownerEmail,
      status: parsed.data.status,
      cycle: parsed.data.cycle,
      expiresAt: parsed.data.expiresAt,
      recordManualPaymentAmount: parsed.data.recordManualPaymentAmount,
      reviewerEmail: session.email,
      note: parsed.data.note,
    });
    return NextResponse.json({ subscription });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update subscription.' },
      { status: 400 }
    );
  }
}
