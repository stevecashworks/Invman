import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  forbiddenCsrfResponse,
  getRequestSiteAdminSession,
  unauthorizedResponse,
  verifySameOriginCsrf,
} from '@/lib/siteAdminAuth';
import { reviewSubscriptionPayment } from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reviewNote: z.string().trim().max(300).optional().or(z.literal('')),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  if (!verifySameOriginCsrf(req)) return forbiddenCsrfResponse();
  const session = getRequestSiteAdminSession(req);
  if (!session) return unauthorizedResponse();

  const { paymentId } = await context.params;
  if (!paymentId || !/^[a-zA-Z0-9_-]{1,128}$/.test(paymentId)) {
    return NextResponse.json({ error: 'Invalid payment ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid review payload.' },
      { status: 400 }
    );
  }

  try {
    const result = reviewSubscriptionPayment({
      paymentId,
      action: parsed.data.action,
      reviewerEmail: session.email,
      reviewNote: parsed.data.reviewNote || '',
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to review payment.' },
      { status: 400 }
    );
  }
}
