import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyFirebaseBearerToken } from '@/lib/firebaseTokenVerify';
import {
  getBillingConfig,
  getOrCreateWorkspaceSubscription,
  listWorkspacePayments,
  submitSubscriptionPayment,
} from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

const checkoutSchema = z.object({
  businessId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/, 'Invalid workspace ID'),
  businessName: z.string().trim().min(1).max(120),
  cycle: z.enum(['monthly', 'quarterly', 'semiannual', 'annual', 'biennial']),
  method: z.enum(['bank_transfer', 'card', 'manual']),
  reference: z.string().trim().min(3, 'Enter a payment or transaction reference').max(120),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});

export async function POST(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid checkout payload.' },
      { status: 400 }
    );
  }

  try {
    const payment = submitSubscriptionPayment({
      businessId: parsed.data.businessId,
      businessName: parsed.data.businessName,
      requestedByUid: user.uid,
      requestedByEmail: user.email,
      cycle: parsed.data.cycle,
      method: parsed.data.method,
      reference: parsed.data.reference,
      notes: parsed.data.notes || '',
    });
    const config = getBillingConfig();
    const subscription = getOrCreateWorkspaceSubscription({
      businessId: parsed.data.businessId,
      businessName: parsed.data.businessName,
    });
    const payments = listWorkspacePayments(parsed.data.businessId);
    return NextResponse.json({ payment, config, subscription, payments }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to submit payment request.' },
      { status: 400 }
    );
  }
}
