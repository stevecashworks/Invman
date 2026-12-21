'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Check, X } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import {
  formatCycleLabel,
  type ComputedSubscriptionState,
  type PlatformBillingConfig,
  type SubscriptionPayment,
} from '@/lib/billingTypes';
import { formatMoney } from '@/lib/format';
import {
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnSecondaryClass,
} from '@/components/ui/DataPrimitives';

interface OverviewResponse {
  config: PlatformBillingConfig;
  stats: {
    totalWorkspaces: number;
    activeSubscriptions: number;
    trialWorkspaces: number;
    expiringSoon: number;
    expiredWorkspaces: number;
    pendingPaymentsCount: number;
    totalRevenue: number;
  };
  statusCounts: {
    active: number;
    trial: number;
    expiring_soon: number;
    expired: number;
    suspended: number;
  };
  revenueByCycle: Array<{ cycle: string; label: string; revenue: number; count: number }>;
  subscriptions: ComputedSubscriptionState[];
  payments: SubscriptionPayment[];
}

const STATUS_COLORS: Record<string, string> = {
  Active: '#10B981',
  Trial: '#1D4ED8',
  'Expiring Soon': '#F59E0B',
  Expired: '#EF4444',
  Suspended: '#64748B',
};

export default function SiteAdminDashboardPage() {
  const router = useRouter();
  const { isDark } = useTheme();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/site-admin/overview', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load site admin overview.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load overview.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleQuickReview(paymentId: string, action: 'approve' | 'reject') {
    setError('');
    setNotice('');
    setReviewingId(paymentId);
    try {
      const res = await fetch(`/api/site-admin/payments/${paymentId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'INVMAN',
        },
        body: JSON.stringify({ action }),
      });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to review payment.');
      setNotice(`Payment ${action === 'approve' ? 'approved and subscription extended' : 'rejected'}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process review.');
    } finally {
      setReviewingId(null);
    }
  }

  const currency = data?.config.currency || 'USD';
  const statusPie = data
    ? [
        { name: 'Active', value: data.statusCounts.active },
        { name: 'Trial', value: data.statusCounts.trial },
        { name: 'Expiring Soon', value: data.statusCounts.expiring_soon },
        { name: 'Expired', value: data.statusCounts.expired },
        { name: 'Suspended', value: data.statusCounts.suspended },
      ].filter((d) => d.value > 0)
    : [];

  const pendingPayments = data?.payments.filter((p) => p.status === 'pending') || [];
  const attentionSubs =
    data?.subscriptions.filter(
      (s) => s.effectiveStatus === 'expiring_soon' || s.effectiveStatus === 'expired'
    ) || [];

  return (
    <div>
      <PageHeader
        title="Platform Overview"
        subtitle="Subscription revenue, workspace renewals, pricing controls, and pending payment approvals."
        actions={
          <Link href="/site-admin/pricing" className={btnSecondaryClass}>
            Manage pricing
          </Link>
        }
      />

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
      <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

      {loading || !data ? (
        <div className="space-y-6">
          <TableSkeleton rows={2} cols={4} />
          <TableSkeleton rows={4} cols={4} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-6 bg-white border border-[#E2E8F0] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0] overflow-hidden">
            <div className="p-4">
              <div className="text-xs text-[#64748B]">Workspaces</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
                {data.stats.totalWorkspaces}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#64748B]">Active paid</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
                {data.stats.activeSubscriptions}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#64748B]">On trial</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                {data.stats.trialWorkspaces}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#64748B]">Expiring soon</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-700">
                {data.stats.expiringSoon}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#64748B]">Pending review</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
                {data.stats.pendingPaymentsCount}
              </div>
            </div>
            <div className="p-4 col-span-2 lg:col-span-1">
              <div className="text-xs text-[#64748B]">Collected revenue</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#0F172A] truncate">
                {formatMoney(data.stats.totalRevenue, currency)}
              </div>
            </div>
          </section>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
              <h2 className="text-sm font-semibold text-[#0F172A]">Revenue by billing cycle</h2>
              <p className="text-xs text-[#64748B] mb-4">Approved subscription payments grouped by plan length</p>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.revenueByCycle} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1F2937' : '#E2E8F0'} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} width={58} />
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val ?? 0), currency)}
                      contentStyle={{
                        borderRadius: '8px',
                        backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                        border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                        color: isDark ? '#F8FAFC' : '#0F172A',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
              <h2 className="text-sm font-semibold text-[#0F172A]">Subscription status mix</h2>
              <p className="text-xs text-[#64748B] mb-4">Health across all registered workspaces</p>
              {statusPie.length === 0 ? (
                <div className="flex-1 min-h-[220px] flex items-center justify-center text-xs text-[#64748B]">
                  Workspaces will appear here once they load billing.
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="h-[190px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={statusPie} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={3}>
                          {statusPie.map((entry) => (
                            <Cell key={entry.name} fill={STATUS_COLORS[entry.name] || '#64748B'} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: '8px',
                            backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                            border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                            color: isDark ? '#F8FAFC' : '#0F172A',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="w-full space-y-1.5 text-xs">
                    {statusPie.map((s) => (
                      <div key={s.name} className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-[#475569]">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: STATUS_COLORS[s.name] }} />
                          {s.name}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-[#0F172A]">{s.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Pending Approvals & Expiring Soon */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-sm font-semibold text-[#0F172A]">Pending payment approvals</h2>
                <Link href="/site-admin/subscriptions" className="text-xs font-medium text-[#1D4ED8] hover:underline flex items-center gap-1">
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              {pendingPayments.length === 0 ? (
                <div className="p-6 text-sm text-[#64748B]">No pending payments awaiting review.</div>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {pendingPayments.slice(0, 6).map((p) => (
                    <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#0F172A] truncate">{p.businessName}</div>
                        <div className="text-xs text-[#64748B] truncate">
                          {formatCycleLabel(p.cycle)} · {formatMoney(p.amount, p.currency)} · <span className="font-mono">{p.reference}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={reviewingId === p.id}
                          onClick={() => void handleQuickReview(p.id, 'approve')}
                          className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                          title="Approve & extend subscription"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === p.id}
                          onClick={() => void handleQuickReview(p.id, 'reject')}
                          className="rounded-lg bg-red-600 p-1.5 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                          title="Reject payment"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-sm font-semibold text-[#0F172A]">Expiring soon &amp; expired</h2>
                <Link href="/site-admin/subscriptions" className="text-xs font-medium text-[#1D4ED8] hover:underline flex items-center gap-1">
                  Manage <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              {attentionSubs.length === 0 ? (
                <div className="p-6 text-sm text-[#64748B]">All tracked workspaces are in good standing.</div>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {attentionSubs.slice(0, 6).map((s) => (
                    <div key={s.businessId} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#0F172A] truncate">{s.businessName}</div>
                        <div className="text-xs text-[#64748B] truncate">{s.ownerEmail || s.businessId}</div>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          s.effectiveStatus === 'expired' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {s.effectiveStatus === 'expired' ? 'Expired' : `${s.daysRemaining}d left`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
