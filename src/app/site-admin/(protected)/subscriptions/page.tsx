'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Edit3, Search, X } from 'lucide-react';
import {
  BILLING_CYCLE_META,
  BILLING_CYCLE_ORDER,
  formatCycleLabel,
  type BillingCycle,
  type ComputedSubscriptionState,
  type PlatformBillingConfig,
  type SubscriptionPayment,
  type SubscriptionStatus,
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

function fmtDate(iso?: string): string {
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

export default function SiteAdminSubscriptionsPage() {
  const router = useRouter();
  const [config, setConfig] = useState<PlatformBillingConfig | null>(null);
  const [subscriptions, setSubscriptions] = useState<ComputedSubscriptionState[]>([]);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [tab, setTab] = useState<'workspaces' | 'payments'>('workspaces');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial' | 'expiring_soon' | 'expired' | 'suspended'>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Edit modal
  const [editing, setEditing] = useState<ComputedSubscriptionState | null>(null);
  const [editStatus, setEditStatus] = useState<SubscriptionStatus>('active');
  const [editCycle, setEditCycle] = useState<BillingCycle | 'trial'>('monthly');
  const [editExpiry, setEditExpiry] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/site-admin/overview', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load subscriptions.');
      setConfig(data.config);
      setSubscriptions(data.subscriptions || []);
      setPayments(data.payments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openEditModal(sub: ComputedSubscriptionState) {
    setEditing(sub);
    setEditStatus(sub.status === 'suspended' ? 'suspended' : sub.isExpired ? 'expired' : sub.status);
    setEditCycle(sub.cycle);
    setEditExpiry(sub.expiresAt.slice(0, 10));
    setManualAmount('');
    setEditNote('');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await fetch(`/api/site-admin/subscriptions/${editing.businessId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'INVMAN',
        },
        body: JSON.stringify({
          status: editStatus,
          cycle: editCycle,
          expiresAt: new Date(`${editExpiry}T23:59:59.000Z`).toISOString(),
          recordManualPaymentAmount: manualAmount ? Number(manualAmount) : 0,
          note: editNote,
        }),
      });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update subscription.');
      setEditing(null);
      setNotice(`Updated subscription for "${editing.businessName}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subscription.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReview(paymentId: string, action: 'approve' | 'reject') {
    setError('');
    setNotice('');
    setSaving(true);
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to review payment.');
      setNotice(`Payment ${action === 'approve' ? 'approved and subscription extended' : 'rejected'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review payment.');
    } finally {
      setSaving(false);
    }
  }

  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (statusFilter !== 'all' && s.effectiveStatus !== statusFilter) return false;
      if (q && !`${s.businessName} ${s.ownerEmail} ${s.businessId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subscriptions, search, statusFilter]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (payFilter !== 'all' && p.status !== payFilter) return false;
      if (q && !`${p.businessName} ${p.reference} ${p.requestedByEmail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [payments, search, payFilter]);

  const pendingCount = payments.filter((p) => p.status === 'pending').length;

  return (
    <div>
      <PageHeader
        title="Subscriptions & Payments"
        subtitle="Approve submitted renewal payments, extend expiry dates, or suspend workspaces."
      />

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
      <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

      <div className="mb-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('workspaces')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'workspaces' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
            }`}
          >
            Workspaces ({subscriptions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'payments' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
            }`}
          >
            Payment requests {pendingCount > 0 ? `(${pendingCount} pending)` : `(${payments.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search workspace, email, ref..."
              className={`${inputClass} pl-9`}
            />
          </div>

          {tab === 'workspaces' ? (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="expiring_soon">Expiring soon</option>
              <option value="expired">Expired</option>
              <option value="suspended">Suspended</option>
            </select>
          ) : (
            <select
              value={payFilter}
              onChange={(e) => setPayFilter(e.target.value as typeof payFilter)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
            >
              <option value="all">All submissions</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : tab === 'workspaces' ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          {filteredSubs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No workspaces match your filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-3">Plan</th>
                    <th className="py-3 px-3">Expires</th>
                    <th className="py-3 px-3 text-right">Days left</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredSubs.map((s) => (
                    <tr key={s.businessId} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{s.businessName}</div>
                        <div className="text-xs text-[#64748B]">{s.ownerEmail || s.businessId}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#334155]">{formatCycleLabel(s.cycle)}</td>
                      <td className="py-3 px-3 text-xs text-[#475569]">{fmtDate(s.expiresAt)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#0F172A]">
                        {s.isExpired ? '0' : s.daysRemaining}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium capitalize">
                        {s.effectiveStatus === 'active' ? (
                          <span className="text-emerald-700">Active</span>
                        ) : s.effectiveStatus === 'trial' ? (
                          <span className="text-[#1D4ED8]">Trial</span>
                        ) : s.effectiveStatus === 'expiring_soon' ? (
                          <span className="text-amber-700">Expiring soon</span>
                        ) : (
                          <span className="text-red-700">{s.effectiveStatus}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          {filteredPayments.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No payment requests found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-3">Plan</th>
                    <th className="py-3 px-3">Reference</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{p.businessName}</div>
                        <div className="text-xs text-[#64748B]">{p.requestedByEmail} · {fmtDate(p.createdAt)}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#334155]">{formatCycleLabel(p.cycle)}</td>
                      <td className="py-3 px-3 font-mono text-xs text-[#334155]">{p.reference}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium capitalize">
                        {p.status === 'approved' ? (
                          <span className="text-emerald-700">Approved</span>
                        ) : p.status === 'rejected' ? (
                          <span className="text-red-700">Rejected</span>
                        ) : (
                          <span className="text-amber-700">Pending</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {p.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleReview(p.id, 'approve')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleReview(p.id, 'reject')}
                              className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B]">{fmtDate(p.reviewedAt)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Manual Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Manage ${editing.businessName}` : 'Manage subscription'}
        subtitle="Adjust plan cycle, expiration date, status, or record an offline payment."
      >
        {editing && (
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass} htmlFor="edit-status">Status</label>
                <select
                  id="edit-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as SubscriptionStatus)}
                  className={inputClass}
                >
                  <option value="active">Active</option>
                  <option value="trial">Trial</option>
                  <option value="expired">Expired</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="edit-cycle">Billing cycle</label>
                <select
                  id="edit-cycle"
                  value={editCycle}
                  onChange={(e) => {
                    const c = e.target.value as BillingCycle | 'trial';
                    setEditCycle(c);
                    if (c !== 'trial' && config) {
                      const d = new Date(Date.now() + BILLING_CYCLE_META[c].days * 86400000);
                      setEditExpiry(d.toISOString().slice(0, 10));
                      setManualAmount(String(config.plans[c].price));
                    }
                  }}
                  className={inputClass}
                >
                  <option value="trial">Free Trial</option>
                  {BILLING_CYCLE_ORDER.map((c) => (
                    <option key={c} value={c}>{BILLING_CYCLE_META[c].label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="edit-expiry">Expires on</label>
              <input
                id="edit-expiry"
                type="date"
                required
                value={editExpiry}
                onChange={(e) => setEditExpiry(e.target.value)}
                className={inputClass}
              />
            </div>

            {editCycle !== 'trial' && (
              <div>
                <label className={labelClass} htmlFor="edit-manual-amt">
                  Record manual payment ({config?.currency || 'USD'}, optional)
                </label>
                <input
                  id="edit-manual-amt"
                  type="number"
                  min="0"
                  step="0.01"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="0.00 (leave blank for no invoice)"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            )}

            <div>
              <label className={labelClass} htmlFor="edit-note">Admin note (optional)</label>
              <input
                id="edit-note"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="Reason for manual adjustment"
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
              <button type="button" onClick={() => setEditing(null)} className={btnSecondaryClass}>Cancel</button>
              <button type="submit" disabled={saving} className={btnPrimaryClass}>
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
