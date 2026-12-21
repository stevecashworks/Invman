'use client';

import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { updateBusinessSettings } from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { CURRENCIES, TIMEZONES } from '@/lib/format';
import { businessSchema } from '@/lib/validation';
import type { BusinessType } from '@/lib/types';
import {
  AccessDenied,
  PageHeader,
  StatusNotice,
  btnPrimaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: c.label, searchText: c.code }));
const TIMEZONE_OPTIONS = TIMEZONES.map((tz) => ({ value: tz, label: tz }));

export default function SettingsPage() {
  const { activeBusiness, actor, can, refreshWorkspace } = useAuth();

  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('retail');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [taxName, setTaxName] = useState('VAT');
  const [taxRate, setTaxRate] = useState('0');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!activeBusiness) return;
    setName(activeBusiness.name);
    setBusinessType(activeBusiness.businessType);
    setEmail(activeBusiness.email || '');
    setPhone(activeBusiness.phone || '');
    setAddress(activeBusiness.address || '');
    setCurrency(activeBusiness.currency);
    setTimezone(activeBusiness.timezone);
    setTaxName(activeBusiness.taxName || 'Tax');
    setTaxRate(String(activeBusiness.taxRate));
    setInvoicePrefix(activeBusiness.invoicePrefix);
    setReceiptFooter(activeBusiness.receiptFooter || '');
    setAllowNegativeStock(Boolean(activeBusiness.allowNegativeStock));
  }, [activeBusiness]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    setNotice('');

    const parsed = businessSchema.safeParse({
      name,
      businessType,
      email,
      phone,
      address,
      currency,
      timezone,
      taxName,
      taxRate,
      invoicePrefix,
      receiptFooter,
      allowNegativeStock,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check business settings.');
      return;
    }

    setSaving(true);
    try {
      await updateBusinessSettings(activeBusiness.id, actor, parsed.data);
      await refreshWorkspace(activeBusiness.id);
      setNotice('Business settings saved.');
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not update business settings.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      {!can('settings.manage') ? (
        <AccessDenied permissionLabel="manage business settings" />
      ) : (
        <>
          <PageHeader
            title="Business Settings"
            subtitle="Tenant-specific profile, currency, tax rate, invoice numbering, and inventory policy."
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          <form onSubmit={(e) => void handleSave(e)} className="max-w-3xl bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={labelClass}>Business name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Business type</label>
                <select value={businessType} onChange={(e) => setBusinessType(e.target.value as BusinessType)} className={inputClass}>
                  <option value="retail">Retail</option>
                  <option value="wholesale">Wholesale</option>
                  <option value="distribution">Distributor</option>
                  <option value="manufacturing">Manufacturing</option>
                  <option value="services">Services &amp; Parts</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="set-currency">Currency</label>
                <SearchableSelect
                  id="set-currency"
                  options={CURRENCY_OPTIONS}
                  value={currency}
                  onChange={setCurrency}
                  placeholder="Select currency..."
                  searchPlaceholder="Search currency code or name..."
                  emptyMessage="No matching currencies"
                  minDropdownWidth={240}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="set-timezone">Timezone</label>
                <SearchableSelect
                  id="set-timezone"
                  options={TIMEZONE_OPTIONS}
                  value={timezone}
                  onChange={setTimezone}
                  placeholder="Select timezone..."
                  searchPlaceholder="Search city or region..."
                  emptyMessage="No matching timezones"
                  minDropdownWidth={240}
                />
              </div>
              <div>
                <label className={labelClass}>Invoice prefix</label>
                <input required maxLength={12} value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())} className={`${inputClass} font-mono`} />
              </div>
              <div>
                <label className={labelClass}>Tax label</label>
                <input value={taxName} onChange={(e) => setTaxName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Tax rate (%)</label>
                <input type="number" step="0.01" min="0" max="100" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
              </div>
              <div>
                <label className={labelClass}>Contact email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Contact phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Business address</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Receipt &amp; invoice footer</label>
                <input value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} className={inputClass} />
              </div>
            </div>

            <div className="border-t border-[#E2E8F0] pt-5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowNegativeStock}
                  onChange={(e) => setAllowNegativeStock(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                />
                <div>
                  <div className="text-sm font-medium text-[#0F172A]">Allow negative stock balances</div>
                  <div className="text-xs text-[#64748B]">When disabled (recommended), sales and stock reductions reject quantities that exceed on-hand stock.</div>
                </div>
              </label>
            </div>

            <div className="flex justify-end border-t border-[#E2E8F0] pt-4">
              <button type="submit" disabled={saving} className={btnPrimaryClass}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save settings'}
              </button>
            </div>
          </form>
        </>
      )}
    </AppShell>
  );
}
