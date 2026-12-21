import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  forbiddenCsrfResponse,
  getRequestSiteAdminSession,
  unauthorizedResponse,
  verifySameOriginCsrf,
} from '@/lib/siteAdminAuth';
import { updateBillingConfig } from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

const planSchema = z.object({
  price: z.coerce.number().min(0, 'Price cannot be negative').max(10000000),
  enabled: z.boolean(),
  badge: z.string().trim().max(40).optional().or(z.literal('')),
});

const configSchema = z.object({
  currency: z.string().trim().min(3).max(5),
  trialDays: z.coerce.number().int().min(0).max(365),
  expiryWarningDays: z.coerce.number().int().min(1).max(90),
  paymentInstructions: z.string().trim().max(1000),
  plans: z.object({
    monthly: planSchema,
    quarterly: planSchema,
    semiannual: planSchema,
    annual: planSchema,
    biennial: planSchema,
  }),
});

export async function PUT(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) return forbiddenCsrfResponse();
  const session = getRequestSiteAdminSession(req);
  if (!session) return unauthorizedResponse();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = configSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid pricing configuration.' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updated = updateBillingConfig({
    currency: d.currency,
    trialDays: d.trialDays,
    expiryWarningDays: d.expiryWarningDays,
    paymentInstructions: d.paymentInstructions,
    plans: {
      monthly: { cycle: 'monthly', price: d.plans.monthly.price, enabled: d.plans.monthly.enabled, badge: d.plans.monthly.badge || '' },
      quarterly: { cycle: 'quarterly', price: d.plans.quarterly.price, enabled: d.plans.quarterly.enabled, badge: d.plans.quarterly.badge || '' },
      semiannual: { cycle: 'semiannual', price: d.plans.semiannual.price, enabled: d.plans.semiannual.enabled, badge: d.plans.semiannual.badge || '' },
      annual: { cycle: 'annual', price: d.plans.annual.price, enabled: d.plans.annual.enabled, badge: d.plans.annual.badge || '' },
      biennial: { cycle: 'biennial', price: d.plans.biennial.price, enabled: d.plans.biennial.enabled, badge: d.plans.biennial.badge || '' },
    },
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({ config: updated });
}
