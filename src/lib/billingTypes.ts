export type BillingCycle =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual'
  | 'biennial';

export const BILLING_CYCLE_ORDER: BillingCycle[] = [
  'monthly',
  'quarterly',
  'semiannual',
  'annual',
  'biennial',
];

export interface BillingCycleMeta {
  id: BillingCycle;
  label: string;
  shortLabel: string;
  months: number;
  days: number;
  description: string;
}

export const BILLING_CYCLE_META: Record<BillingCycle, BillingCycleMeta> = {
  monthly: {
    id: 'monthly',
    label: 'Monthly',
    shortLabel: '1 mo',
    months: 1,
    days: 30,
    description: 'Flexible month-to-month access',
  },
  quarterly: {
    id: 'quarterly',
    label: 'Quarterly',
    shortLabel: '3 mos',
    months: 3,
    days: 90,
    description: 'Billed every 3 months',
  },
  semiannual: {
    id: 'semiannual',
    label: 'Six Months',
    shortLabel: '6 mos',
    months: 6,
    days: 180,
    description: 'Billed every 6 months',
  },
  annual: {
    id: 'annual',
    label: 'Annually',
    shortLabel: '1 yr',
    months: 12,
    days: 365,
    description: 'Billed once a year',
  },
  biennial: {
    id: 'biennial',
    label: 'Two Years',
    shortLabel: '2 yrs',
    months: 24,
    days: 730,
    description: 'Billed every 24 months',
  },
};

export interface BillingPlan {
  cycle: BillingCycle;
  price: number;
  enabled: boolean;
  badge: string;
}

export interface PlatformBillingConfig {
  currency: string;
  trialDays: number;
  expiryWarningDays: number;
  paymentInstructions: string;
  plans: Record<BillingCycle, BillingPlan>;
  updatedAt: string;
}

export type SubscriptionStatus =
  | 'trial'
  | 'active'
  | 'expired'
  | 'suspended';

export interface WorkspaceSubscription {
  businessId: string;
  businessName: string;
  ownerUid: string;
  ownerEmail: string;
  cycle: BillingCycle | 'trial';
  status: SubscriptionStatus;
  startedAt: string;
  expiresAt: string;
  lastPaymentId?: string;
  lastPaymentAt?: string;
  updatedAt: string;
}

export type PaymentSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionPayment {
  id: string;
  businessId: string;
  businessName: string;
  requestedByUid: string;
  requestedByEmail: string;
  cycle: BillingCycle;
  amount: number;
  currency: string;
  method: 'bank_transfer' | 'card' | 'manual';
  reference: string;
  notes: string;
  status: PaymentSubmissionStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface ComputedSubscriptionState extends WorkspaceSubscription {
  daysRemaining: number;
  isExpiringSoon: boolean;
  isExpired: boolean;
  effectiveStatus: SubscriptionStatus | 'expiring_soon';
  pendingPayment: SubscriptionPayment | null;
}

export function computeDaysRemaining(expiresAtIso: string, nowMs = Date.now()): number {
  const expiryMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiryMs)) return 0;
  return Math.ceil((expiryMs - nowMs) / (1000 * 60 * 60 * 24));
}

export function deriveSubscriptionState(
  sub: WorkspaceSubscription,
  warningDays: number,
  pendingPayment: SubscriptionPayment | null = null,
  nowMs = Date.now()
): ComputedSubscriptionState {
  const daysRemaining = computeDaysRemaining(sub.expiresAt, nowMs);
  const isSuspended = sub.status === 'suspended';
  const isExpired = !isSuspended && daysRemaining <= 0;
  const isExpiringSoon = !isSuspended && !isExpired && daysRemaining <= warningDays;

  let effectiveStatus: SubscriptionStatus | 'expiring_soon' = sub.status;
  if (isSuspended) {
    effectiveStatus = 'suspended';
  } else if (isExpired) {
    effectiveStatus = 'expired';
  } else if (isExpiringSoon) {
    effectiveStatus = 'expiring_soon';
  }

  return {
    ...sub,
    status: isExpired ? 'expired' : sub.status,
    daysRemaining: Math.max(0, daysRemaining),
    isExpiringSoon,
    isExpired,
    effectiveStatus,
    pendingPayment,
  };
}

export function computeSavingsPercent(plan: BillingPlan, monthlyPrice: number): number {
  if (plan.cycle === 'monthly' || monthlyPrice <= 0) return 0;
  const months = BILLING_CYCLE_META[plan.cycle].months;
  const baseline = monthlyPrice * months;
  if (baseline <= 0 || plan.price >= baseline) return 0;
  return Math.round(((baseline - plan.price) / baseline) * 100);
}

export function formatCycleLabel(cycle: BillingCycle | 'trial'): string {
  if (cycle === 'trial') return 'Free Trial';
  return BILLING_CYCLE_META[cycle]?.label || cycle;
}
