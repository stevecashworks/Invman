import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  BILLING_CYCLE_META,
  BILLING_CYCLE_ORDER,
  deriveSubscriptionState,
  type BillingCycle,
  type ComputedSubscriptionState,
  type PlatformBillingConfig,
  type SubscriptionPayment,
  type SubscriptionStatus,
  type WorkspaceSubscription,
} from './billingTypes';

interface PlatformDatabase {
  config: PlatformBillingConfig;
  subscriptions: Record<string, WorkspaceSubscription>;
  payments: SubscriptionPayment[];
}

const STORE_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(STORE_DIR, 'platform-billing.json');

function createDefaultDatabase(): PlatformDatabase {
  const now = new Date().toISOString();
  return {
    config: {
      currency: 'USD',
      trialDays: 14,
      expiryWarningDays: 7,
      paymentInstructions:
        'Send payment via bank transfer or your approved payment channel and paste the transaction reference below. Your subscription activates as soon as the site admin confirms payment.',
      plans: {
        monthly: { cycle: 'monthly', price: 19, enabled: true, badge: '' },
        quarterly: { cycle: 'quarterly', price: 51, enabled: true, badge: 'Save 10%' },
        semiannual: { cycle: 'semiannual', price: 96, enabled: true, badge: 'Save 16%' },
        annual: { cycle: 'annual', price: 180, enabled: true, badge: 'Most popular' },
        biennial: { cycle: 'biennial', price: 320, enabled: true, badge: 'Best value' },
      },
      updatedAt: now,
    },
    subscriptions: {},
    payments: [],
  };
}

const globalForStore = globalThis as typeof globalThis & {
  __invmanPlatformDb?: PlatformDatabase;
};

function readStore(): PlatformDatabase {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PlatformDatabase;
      if (parsed && parsed.config && parsed.config.plans && parsed.subscriptions && Array.isArray(parsed.payments)) {
        globalForStore.__invmanPlatformDb = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to in-memory copy on read-only or malformed file
  }
  if (!globalForStore.__invmanPlatformDb) {
    globalForStore.__invmanPlatformDb = createDefaultDatabase();
  }
  return globalForStore.__invmanPlatformDb;
}

function writeStore(db: PlatformDatabase): void {
  globalForStore.__invmanPlatformDb = db;
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Read-only serverless filesystem fallback keeps state in memory for current instance
  }
}

export function getBillingConfig(): PlatformBillingConfig {
  return readStore().config;
}

export function updateBillingConfig(next: PlatformBillingConfig): PlatformBillingConfig {
  const db = readStore();
  db.config = {
    ...next,
    currency: next.currency.trim().toUpperCase().slice(0, 5),
    trialDays: Math.max(0, Math.min(365, Math.round(next.trialDays))),
    expiryWarningDays: Math.max(1, Math.min(90, Math.round(next.expiryWarningDays))),
    paymentInstructions: next.paymentInstructions.trim().slice(0, 1000),
    plans: { ...next.plans },
    updatedAt: new Date().toISOString(),
  };
  writeStore(db);
  return db.config;
}

export function getOrCreateWorkspaceSubscription(input: {
  businessId: string;
  businessName?: string;
  ownerUid?: string;
  ownerEmail?: string;
}): ComputedSubscriptionState {
  const db = readStore();
  const id = input.businessId.trim();
  let sub = db.subscriptions[id];
  const now = new Date();
  let changed = false;

  if (!sub) {
    const expires = new Date(now.getTime() + db.config.trialDays * 24 * 60 * 60 * 1000);
    sub = {
      businessId: id,
      businessName: (input.businessName || 'Workspace').trim().slice(0, 120),
      ownerUid: (input.ownerUid || '').trim().slice(0, 128),
      ownerEmail: (input.ownerEmail || '').trim().toLowerCase().slice(0, 200),
      cycle: 'trial',
      status: db.config.trialDays > 0 ? 'trial' : 'expired',
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      updatedAt: now.toISOString(),
    };
    db.subscriptions[id] = sub;
    changed = true;
  } else {
    if (input.businessName && input.businessName.trim() && sub.businessName !== input.businessName.trim()) {
      sub.businessName = input.businessName.trim().slice(0, 120);
      changed = true;
    }
    if (input.ownerEmail && !sub.ownerEmail) {
      sub.ownerEmail = input.ownerEmail.trim().toLowerCase().slice(0, 200);
      changed = true;
    }
    if (input.ownerUid && !sub.ownerUid) {
      sub.ownerUid = input.ownerUid.trim().slice(0, 128);
      changed = true;
    }
  }

  if (changed) {
    sub.updatedAt = now.toISOString();
    writeStore(db);
  }

  const pendingPayment =
    db.payments.find((p) => p.businessId === id && p.status === 'pending') || null;
  return deriveSubscriptionState(sub, db.config.expiryWarningDays, pendingPayment);
}

export function listWorkspacePayments(businessId: string): SubscriptionPayment[] {
  const db = readStore();
  return db.payments
    .filter((p) => p.businessId === businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function submitSubscriptionPayment(input: {
  businessId: string;
  businessName: string;
  requestedByUid: string;
  requestedByEmail: string;
  cycle: BillingCycle;
  method: 'bank_transfer' | 'card' | 'manual';
  reference: string;
  notes: string;
}): SubscriptionPayment {
  const db = readStore();
  const plan = db.config.plans[input.cycle];
  if (!plan || !plan.enabled) {
    throw new Error('Selected billing plan is currently unavailable.');
  }

  // Ensure workspace subscription record exists
  if (!db.subscriptions[input.businessId]) {
    const now = new Date();
    const expires = new Date(now.getTime() + db.config.trialDays * 24 * 60 * 60 * 1000);
    db.subscriptions[input.businessId] = {
      businessId: input.businessId,
      businessName: input.businessName.trim().slice(0, 120),
      ownerUid: input.requestedByUid,
      ownerEmail: input.requestedByEmail.toLowerCase(),
      cycle: 'trial',
      status: db.config.trialDays > 0 ? 'trial' : 'expired',
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      updatedAt: now.toISOString(),
    };
  }

  const payment: SubscriptionPayment = {
    id: `subpay_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`,
    businessId: input.businessId,
    businessName: input.businessName.trim().slice(0, 120),
    requestedByUid: input.requestedByUid,
    requestedByEmail: input.requestedByEmail.toLowerCase(),
    cycle: input.cycle,
    amount: Math.round(plan.price * 100) / 100, // Authoritatively derived from server config
    currency: db.config.currency,
    method: input.method,
    reference: input.reference.trim().slice(0, 120),
    notes: input.notes.trim().slice(0, 400),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  db.payments.unshift(payment);
  writeStore(db);
  return payment;
}

export function reviewSubscriptionPayment(input: {
  paymentId: string;
  action: 'approve' | 'reject';
  reviewerEmail: string;
  reviewNote?: string;
}): { payment: SubscriptionPayment; subscription: ComputedSubscriptionState } {
  const db = readStore();
  const payment = db.payments.find((p) => p.id === input.paymentId);
  if (!payment) throw new Error('Payment submission not found.');
  if (payment.status !== 'pending') {
    throw new Error('This payment submission has already been reviewed.');
  }

  const now = new Date();
  payment.status = input.action === 'approve' ? 'approved' : 'rejected';
  payment.reviewedAt = now.toISOString();
  payment.reviewedBy = input.reviewerEmail;
  payment.reviewNote = (input.reviewNote || '').trim().slice(0, 300);

  let sub = db.subscriptions[payment.businessId];
  if (!sub) {
    sub = {
      businessId: payment.businessId,
      businessName: payment.businessName,
      ownerUid: payment.requestedByUid,
      ownerEmail: payment.requestedByEmail,
      cycle: 'trial',
      status: 'expired',
      startedAt: now.toISOString(),
      expiresAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    db.subscriptions[payment.businessId] = sub;
  }

  if (input.action === 'approve') {
    const durationDays = BILLING_CYCLE_META[payment.cycle].days;
    const currentExpiryMs = Date.parse(sub.expiresAt);
    const baseMs = Number.isFinite(currentExpiryMs) && currentExpiryMs > now.getTime()
      ? currentExpiryMs
      : now.getTime();
    const nextExpiry = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000);

    sub.status = 'active';
    sub.cycle = payment.cycle;
    if (sub.status === 'active' && !sub.lastPaymentAt) {
      sub.startedAt = now.toISOString();
    }
    sub.expiresAt = nextExpiry.toISOString();
    sub.lastPaymentId = payment.id;
    sub.lastPaymentAt = now.toISOString();
    sub.updatedAt = now.toISOString();
  }

  writeStore(db);
  const pending = db.payments.find((p) => p.businessId === sub.businessId && p.status === 'pending') || null;
  return {
    payment,
    subscription: deriveSubscriptionState(sub, db.config.expiryWarningDays, pending),
  };
}

export function adminUpdateWorkspaceSubscription(input: {
  businessId: string;
  businessName?: string;
  ownerEmail?: string;
  status: SubscriptionStatus;
  cycle: BillingCycle | 'trial';
  expiresAt: string;
  recordManualPaymentAmount?: number;
  reviewerEmail: string;
  note?: string;
}): ComputedSubscriptionState {
  const db = readStore();
  const now = new Date();
  let sub = db.subscriptions[input.businessId];
  const parsedExpiry = new Date(input.expiresAt);
  if (Number.isNaN(parsedExpiry.getTime())) {
    throw new Error('Please provide a valid expiration date.');
  }

  if (!sub) {
    sub = {
      businessId: input.businessId.trim(),
      businessName: (input.businessName || input.businessId).trim().slice(0, 120),
      ownerUid: '',
      ownerEmail: (input.ownerEmail || '').trim().toLowerCase().slice(0, 200),
      cycle: input.cycle,
      status: input.status,
      startedAt: now.toISOString(),
      expiresAt: parsedExpiry.toISOString(),
      updatedAt: now.toISOString(),
    };
    db.subscriptions[input.businessId] = sub;
  } else {
    if (input.businessName) sub.businessName = input.businessName.trim().slice(0, 120);
    if (input.ownerEmail) sub.ownerEmail = input.ownerEmail.trim().toLowerCase().slice(0, 200);
    sub.status = input.status;
    sub.cycle = input.cycle;
    sub.expiresAt = parsedExpiry.toISOString();
    sub.updatedAt = now.toISOString();
  }

  if (
    input.recordManualPaymentAmount &&
    input.recordManualPaymentAmount > 0 &&
    input.cycle !== 'trial'
  ) {
    const manualPay: SubscriptionPayment = {
      id: `subpay_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`,
      businessId: sub.businessId,
      businessName: sub.businessName,
      requestedByUid: sub.ownerUid,
      requestedByEmail: sub.ownerEmail || input.reviewerEmail,
      cycle: input.cycle,
      amount: Math.round(input.recordManualPaymentAmount * 100) / 100,
      currency: db.config.currency,
      method: 'manual',
      reference: `ADMIN-${Date.now().toString(36).toUpperCase()}`,
      notes: (input.note || 'Manually recorded by site admin').trim().slice(0, 400),
      status: 'approved',
      createdAt: now.toISOString(),
      reviewedAt: now.toISOString(),
      reviewedBy: input.reviewerEmail,
    };
    db.payments.unshift(manualPay);
    sub.lastPaymentId = manualPay.id;
    sub.lastPaymentAt = now.toISOString();
  }

  writeStore(db);
  const pending = db.payments.find((p) => p.businessId === sub.businessId && p.status === 'pending') || null;
  return deriveSubscriptionState(sub, db.config.expiryWarningDays, pending);
}

export function getSiteAdminOverview() {
  const db = readStore();
  const nowMs = Date.now();
  const subscriptions = Object.values(db.subscriptions).map((sub) => {
    const pending = db.payments.find((p) => p.businessId === sub.businessId && p.status === 'pending') || null;
    return deriveSubscriptionState(sub, db.config.expiryWarningDays, pending, nowMs);
  });

  subscriptions.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const payments = [...db.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const approvedPayments = payments.filter((p) => p.status === 'approved');
  const pendingPayments = payments.filter((p) => p.status === 'pending');

  const totalRevenue = Math.round(
    approvedPayments.reduce((sum, p) => sum + p.amount, 0) * 100
  ) / 100;

  const revenueByCycle = BILLING_CYCLE_ORDER.map((cycle) => {
    const matching = approvedPayments.filter((p) => p.cycle === cycle);
    return {
      cycle,
      label: BILLING_CYCLE_META[cycle].label,
      revenue: Math.round(matching.reduce((s, p) => s + p.amount, 0) * 100) / 100,
      count: matching.length,
    };
  });

  const statusCounts = {
    active: subscriptions.filter((s) => s.effectiveStatus === 'active').length,
    trial: subscriptions.filter((s) => s.effectiveStatus === 'trial').length,
    expiring_soon: subscriptions.filter((s) => s.effectiveStatus === 'expiring_soon').length,
    expired: subscriptions.filter((s) => s.effectiveStatus === 'expired').length,
    suspended: subscriptions.filter((s) => s.effectiveStatus === 'suspended').length,
  };

  return {
    config: db.config,
    stats: {
      totalWorkspaces: subscriptions.length,
      activeSubscriptions: statusCounts.active,
      trialWorkspaces: statusCounts.trial,
      expiringSoon: statusCounts.expiring_soon,
      expiredWorkspaces: statusCounts.expired,
      pendingPaymentsCount: pendingPayments.length,
      totalRevenue,
    },
    statusCounts,
    revenueByCycle,
    subscriptions,
    payments,
  };
}
