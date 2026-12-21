'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  BILLING_CYCLE_META,
  BILLING_CYCLE_ORDER,
  computeSavingsPercent,
  formatCycleLabel,
  type BillingCycle,
  type ComputedSubscriptionState,
  type PlatformBillingConfig,
  type SubscriptionPayment,
} from '@/lib/billingTypes';
import { formatMoney } from '@/lib/format';
import {
  Modal,
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';

function formatIsoDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function BillingPage() {
  const { user, activeBusiness } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [config, setConfig] = useState<PlatformBillingConfig | null>(null);
  const [subscription, setSubscription] = useState<ComputedSubscriptionState | null>(null);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);

  const [checkoutCycle, setCheckoutCycle] = useState<BillingCycle | null>(null);
  const [payMethod, setPayMethod] = useState<'bank_transfer' | 'card' | 'manual'>('bank_transfer');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadBilling = useCallback(async () => {
    if (!user || !activeBusiness) return;
    setLoading(true);
    setError('');
    try {
      const token = await user.getIdToken();
      const params = new URLSearchParams({
        businessId: activeBusiness.id,
        businessName: activeBusiness.name,
      });
      const res = await fetch(`/api/billing/subscription?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load billing details.');
      setConfig(data.config);
      setSubscription(data.subscription);
      setPayments(data.payments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load billing details.');
    } finally {
      setLoading(false);
    }
  }, [user, activeBusiness]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !activeBusiness || !checkoutCycle) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId: activeBusiness.id,
          businessName: activeBusiness.name,
          cycle: checkoutCycle,
          method: payMethod,
          reference: payReference,
          notes: payNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to submit payment request.');
      setConfig(data.config);
      setSubscription(data.subscription);
      setPayments(data.payments || []);
      setCheckoutCycle(null);
      setPayReference('');
      setPayNotes('');
      setNotice(
        `Submitted ${formatCycleLabel(checkoutCycle)} payment reference. Your plan will activate once the site admin verifies payment.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment.');
    } finally {
      setSubmitting(false);
    }
  }

  const currency = config?.currency || 'USD';
  const monthlyPrice = config?.plans.monthly.price || 0;

  return (
    <AppShell>
      <PageHeader
        title="Subscription & Billing"
        subtitle="Manage your workspace subscription cycle, renewals, and payment history."
      />

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
      <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

      {loading || !config || !subscription ? (
        <div className="space-y-6">
          <TableSkeleton rows={2} cols={4} />
          <TableSkeleton rows={4} cols={5} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Expiry alert */}
          {(subscription.isExpired || subscription.isExpiringSoon || subscription.status === 'suspended') && (
            <div
              className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
                subscription.isExpired || subscription.status === 'suspended'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-amber-50/70 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-start gap-2.5 text-sm">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold">
                    {subscription.status === 'suspended'
                      ? 'Workspace subscription suspended'
                      : subscription.isExpired
                      ? 'Your subscription has expired'
                      : `Subscription expiring in ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'day' : 'days'}`}
                  </div>
                  <p className="text-xs opacity-90 mt-0.5">
                    {subscription.pendingPayment
                      ? `Pending payment reference "${subscription.pendingPayment.reference}" is awaiting site-admin verification.`
                      : 'Choose a billing cycle below to extend your workspace subscription without interruption.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Current Subscription Card */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Current plan</div>
              <div className="mt-1.5 text-lg font-semibold text-[#0F172A]">
                {formatCycleLabel(subscription.cycle)}
              </div>
              <div className="mt-1 text-xs capitalize flex items-center gap-1.5">
                {subscription.effectiveStatus === 'active' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Active
                  </span>
                ) : subscription.effectiveStatus === 'trial' ? (
                  <span className="inline-flex items-center gap-1 text-[#1D4ED8] font-medium">
                    <ShieldCheck className="h-3.5 w-3.5" /> Free trial
                  </span>
                ) : subscription.effectiveStatus === 'expiring_soon' ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Clock className="h-3.5 w-3.5" /> Expiring soon
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" /> {subscription.effectiveStatus}
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#64748B]">Time remaining</div>
              <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0F172A]">
                {subscription.isExpired ? '0 days' : `${subscription.daysRemaining} days`}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                Warning starts at {config.expiryWarningDays} days left
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#64748B]">Started on</div>
              <div className="mt-1.5 text-sm font-medium text-[#0F172A]">
                {formatIsoDate(subscription.startedAt)}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#64748B]">Expires on</div>
              <div className="mt-1.5 text-sm font-medium text-[#0F172A]">
                {formatIsoDate(subscription.expiresAt)}
              </div>
            </div>
          </section>

          {/* 5 Billing Cycle Plans */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Choose a billing cycle</h2>
              <p className="text-xs text-[#64748B]">
                Renewing early stacks the full cycle duration onto your remaining balance.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              {BILLING_CYCLE_ORDER.map((cycleId) => {
                const meta = BILLING_CYCLE_META[cycleId];
                const plan = config.plans[cycleId];
                const savings = computeSavingsPercent(plan, monthlyPrice);
                const monthlyEq = meta.months > 0 ? plan.price / meta.months : plan.price;
                const isCurrent = subscription.cycle === cycleId && subscription.status === 'active';

                return (
                  <div
                    key={cycleId}
                    className={`rounded-xl border p-5 flex flex-col justify-between bg-white ${
                      isCurrent
                        ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/30'
                        : 'border-[#E2E8F0]'
                    } ${!plan.enabled ? 'opacity-60' : ''}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 min-h-[24px]">
                        <h3 className="text-sm font-semibold text-[#0F172A]">{meta.label}</h3>
                        {(plan.badge || (savings > 0 && !plan.badge)) && (
                          <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] whitespace-nowrap">
                            {plan.badge || `Save ${savings}%`}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#64748B]">{meta.description}</p>

                      <div className="mt-4">
                        <div className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
                          {formatMoney(plan.price, currency)}
                        </div>
                        <div className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
                          {formatMoney(monthlyEq, currency)} / month
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!plan.enabled}
                      onClick={() => {
                        setCheckoutCycle(cycleId);
                        setPayMethod('bank_transfer');
                        setPayReference('');
                        setPayNotes('');
                      }}
                      className={`mt-5 w-full ${
                        isCurrent ? btnSecondaryClass : btnPrimaryClass
                      } justify-center`}
                    >
                      {!plan.enabled ? 'Unavailable' : isCurrent ? 'Renew early' : 'Select plan'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Payment Instructions */}
          {config.paymentInstructions && (
            <section className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-xs text-[#475569] leading-relaxed">
              <div className="font-semibold text-[#0F172A] mb-1">Payment instructions</div>
              <p className="whitespace-pre-line">{config.paymentInstructions}</p>
            </section>
          )}

          {/* Billing History */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h2 className="text-sm font-semibold text-[#0F172A]">Payment history</h2>
              <p className="text-xs text-[#64748B]">Submitted renewals and verified subscription invoices</p>
            </div>

            {payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B] flex flex-col items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#94A3B8]" />
                No subscription payments submitted yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-3">Plan</th>
                      <th className="py-3 px-3">Reference</th>
                      <th className="py-3 px-3">Method</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                          {formatIsoDate(p.createdAt)}
                        </td>
                        <td className="py-3 px-3 font-medium text-[#0F172A]">
                          {formatCycleLabel(p.cycle)}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#334155]">
                          <div>{p.reference}</div>
                          {p.reviewNote && (
                            <div className="text-[11px] font-sans text-[#64748B] mt-0.5">{p.reviewNote}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs capitalize text-[#475569]">
                          {p.method.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="py-3 px-4 text-xs capitalize font-medium whitespace-nowrap">
                          {p.status === 'approved' ? (
                            <span className="text-emerald-700">Approved</span>
                          ) : p.status === 'rejected' ? (
                            <span className="text-red-700">Rejected</span>
                          ) : (
                            <span className="text-amber-700">Pending review</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Checkout Submission Modal */}
      <Modal
        open={Boolean(checkoutCycle && config)}
        onClose={() => setCheckoutCycle(null)}
        title={checkoutCycle ? `Subscribe · ${BILLING_CYCLE_META[checkoutCycle].label}` : 'Subscribe'}
        subtitle="Submit your payment reference for verification and instant extension once approved."
      >
        {checkoutCycle && config && (
          <form onSubmit={(e) => void handleCheckoutSubmit(e)} className="space-y-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-[#64748B]">Selected cycle</div>
                <div className="text-sm font-semibold text-[#0F172A]">
                  {BILLING_CYCLE_META[checkoutCycle].label} ({BILLING_CYCLE_META[checkoutCycle].days} days)
                </div>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                {formatMoney(config.plans[checkoutCycle].price, currency)}
              </div>
            </div>

            {config.paymentInstructions && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-700 leading-relaxed whitespace-pre-line">
                {config.paymentInstructions}
              </div>
            )}

            <div>
              <label className={labelClass} htmlFor="bill-method">Payment method</label>
              <select
                id="bill-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className={inputClass}
              >
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Online / card receipt</option>
                <option value="manual">Manual / other</option>
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="bill-ref">Transaction / payment reference</label>
              <input
                id="bill-ref"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="e.g. TRX-20261220-8832"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="bill-notes">Notes (optional)</label>
              <textarea
                id="bill-notes"
                rows={2}
                maxLength={400}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Payer name, bank name, or confirmation details"
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
              <button type="button" onClick={() => setCheckoutCycle(null)} className={btnSecondaryClass}>
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={btnPrimaryClass}>
                {submitting ? 'Submitting...' : 'Submit payment reference'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
