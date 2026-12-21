'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save } from 'lucide-react';
import {
  BILLING_CYCLE_META,
  BILLING_CYCLE_ORDER,
  computeSavingsPercent,
  type BillingCycle,
  type PlatformBillingConfig,
} from '@/lib/billingTypes';
import { CURRENCIES, formatMoney } from '@/lib/format';
import {
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnPrimaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: c.label, searchText: c.code }));

export default function SiteAdminPricingPage() {
  const router = useRouter();
  const [config, setConfig] = useState<PlatformBillingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/site-admin/overview', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load pricing configuration.');
      setConfig(data.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pricing.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  function updatePlan(cycle: BillingCycle, patch: Partial<PlatformBillingConfig['plans'][BillingCycle]>) {
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        plans: {
          ...prev.plans,
          [cycle]: {
            ...prev.plans[cycle],
            ...patch,
          },
        },
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await fetch('/api/site-admin/plans', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'INVMAN',
        },
        body: JSON.stringify(config),
      });
      if (res.status === 401) {
        router.replace('/site-admin');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save pricing configuration.');
      setConfig(data.config);
      setNotice('Billing prices and subscription rules saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pricing.');
    } finally {
      setSaving(false);
    }
  }

  const monthlyPrice = config?.plans.monthly.price || 0;

  return (
    <div>
      <PageHeader
        title="Pricing Plans"
        subtitle="Configure platform subscription prices for monthly, quarterly, six-month, annual, and two-year billing cycles."
      />

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
      <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

      {loading || !config ? (
        <TableSkeleton rows={5} cols={4} />
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          {/* Global Billing Settings */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass} htmlFor="cfg-currency">Platform currency</label>
              <SearchableSelect
                id="cfg-currency"
                options={CURRENCY_OPTIONS}
                value={config.currency}
                onChange={(nextCurrency) => setConfig({ ...config, currency: nextCurrency })}
                placeholder="Select currency..."
                searchPlaceholder="Search currency code or name..."
                emptyMessage="No matching currencies"
                minDropdownWidth={240}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cfg-trial">Free trial length (days)</label>
              <input
                id="cfg-trial"
                type="number"
                min="0"
                max="365"
                value={config.trialDays}
                onChange={(e) => setConfig({ ...config, trialDays: Number(e.target.value) || 0 })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cfg-warn">Expiry warning window (days)</label>
              <input
                id="cfg-warn"
                type="number"
                min="1"
                max="90"
                value={config.expiryWarningDays}
                onChange={(e) => setConfig({ ...config, expiryWarningDays: Number(e.target.value) || 7 })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div className="md:col-span-3">
              <label className={labelClass} htmlFor="cfg-instructions">Customer payment instructions</label>
              <textarea
                id="cfg-instructions"
                rows={3}
                maxLength={1000}
                value={config.paymentInstructions}
                onChange={(e) => setConfig({ ...config, paymentInstructions: e.target.value })}
                placeholder="Bank account details, payment link, or confirmation instructions displayed on /billing"
                className={inputClass}
              />
            </div>
          </section>

          {/* 5 Cycle Cards */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0]">
              <h2 className="text-sm font-semibold text-[#0F172A]">Billing cycles</h2>
              <p className="text-xs text-[#64748B]">Prices apply immediately to new checkout submissions.</p>
            </div>

            <div className="divide-y divide-[#F1F5F9]">
              {BILLING_CYCLE_ORDER.map((cycle) => {
                const meta = BILLING_CYCLE_META[cycle];
                const plan = config.plans[cycle];
                const monthlyEq = meta.months > 0 ? plan.price / meta.months : plan.price;
                const savings = computeSavingsPercent(plan, monthlyPrice);

                return (
                  <div
                    key={cycle}
                    className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
                  >
                    <div className="md:col-span-3">
                      <div className="flex items-center gap-2.5">
                        <input
                          id={`enable-${cycle}`}
                          type="checkbox"
                          checked={plan.enabled}
                          onChange={(e) => updatePlan(cycle, { enabled: e.target.checked })}
                          className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                        />
                        <label htmlFor={`enable-${cycle}`} className="text-sm font-semibold text-[#0F172A] cursor-pointer">
                          {meta.label}
                        </label>
                      </div>
                      <div className="mt-1 pl-6 text-xs text-[#64748B]">
                        {meta.months} {meta.months === 1 ? 'month' : 'months'} ({meta.days} days)
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                        Total price ({config.currency})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={plan.price}
                        onChange={(e) => updatePlan(cycle, { price: Number(e.target.value) || 0 })}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                        Highlight badge (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={plan.badge}
                        onChange={(e) => updatePlan(cycle, { badge: e.target.value })}
                        placeholder="e.g. Best value"
                        className={inputClass}
                      />
                    </div>

                    <div className="md:col-span-3 text-left md:text-right">
                      <div className="text-xs font-mono tabular-nums font-medium text-[#0F172A]">
                        {formatMoney(monthlyEq, config.currency)} / mo
                      </div>
                      <div className="text-[11px] text-emerald-700">
                        {savings > 0 ? `${savings}% savings vs monthly` : cycle === 'monthly' ? 'Baseline rate' : 'No discount vs monthly'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={btnPrimaryClass}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving prices...' : 'Save billing configuration'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
