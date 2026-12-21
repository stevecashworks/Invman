'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ThemeToggle } from '@/components/ThemeProvider';
import {
  acceptWorkspaceInvite,
  createBusinessWorkspace,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { CURRENCIES, TIMEZONES } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/permissions';
import { businessSchema } from '@/lib/validation';
import type { BusinessType, Invite } from '@/lib/types';
import {
  StatusNotice,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: c.label, searchText: c.code }));
const TIMEZONE_OPTIONS = TIMEZONES.map((tz) => ({ value: tz, label: tz }));

export default function HomePage() {
  const router = useRouter();
  const {
    user,
    authReady,
    workspaceLoading,
    activeBusiness,
    pendingInvites,
    actor,
    signInGoogle,
    logOut,
    refreshWorkspace,
  } = useAuth();

  const [signingIn, setSigningIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Onboarding form state
  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('retail');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [taxName, setTaxName] = useState('VAT');
  const [taxRate, setTaxRate] = useState('0');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [receiptFooter, setReceiptFooter] = useState('Thank you for your business.');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user, email]);

  useEffect(() => {
    if (authReady && user && !workspaceLoading && activeBusiness) {
      router.replace('/dashboard');
    }
  }, [authReady, user, workspaceLoading, activeBusiness, router]);

  async function handleGoogleSignIn() {
    setError('');
    setSigningIn(true);
    try {
      await signInGoogle();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to sign in with Google.'));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleAcceptInvite(invite: Invite) {
    if (!actor) return;
    setError('');
    setAcceptingId(invite.id);
    try {
      const bizId = await acceptWorkspaceInvite(actor, invite);
      await refreshWorkspace(bizId);
      router.push('/dashboard');
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to accept invitation.'));
    } finally {
      setAcceptingId(null);
    }
  }

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!actor) return;
    setError('');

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
      setError(parsed.error.issues[0]?.message || 'Please check your business details.');
      return;
    }

    setSubmitting(true);
    try {
      const bizId = await createBusinessWorkspace(actor, parsed.data);
      await refreshWorkspace(bizId);
      router.push('/dashboard');
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to register your business workspace.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-6">
        <div className="text-center">
          <div className="mx-auto h-6 w-6 rounded-full border-2 border-[#CBD5E1] border-t-[#1D4ED8] animate-spin" />
          <p className="mt-3 text-sm text-[#475569]">Loading INVMAN...</p>
        </div>
      </div>
    );
  }

  if (user && workspaceLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-6">
        <div className="text-center max-w-sm">
          <div className="mx-auto h-6 w-6 rounded-full border-2 border-[#CBD5E1] border-t-[#1D4ED8] animate-spin" />
          <p className="mt-3 text-sm text-[#475569]">Loading your workspace...</p>
          <button
            type="button"
            onClick={() => void logOut()}
            className="mt-4 text-xs font-medium text-[#64748B] hover:text-[#0F172A] underline cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (user && activeBusiness) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-6">
        <div className="text-center max-w-sm">
          <p className="text-sm text-[#475569]">Opening {activeBusiness.name}...</p>
          <button
            type="button"
            onClick={() => router.replace('/dashboard')}
            className="mt-4 inline-flex items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] cursor-pointer"
          >
            Go to dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F7F8FA]">
      {/* Left Architectural Visual Panel */}
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-[#0F172A] flex-col justify-between p-10">
        <img
          src="/images/invman_auth_warehouse.jpg"
          alt="Modern organized retail and wholesale warehouse shelving"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/95 via-[#0F172A]/55 to-[#0F172A]/45" />

        <div className="relative z-10">
          <div className="text-xl font-bold tracking-tight text-white">INVMAN</div>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white text-balance">
            Every unit, order, and balance in one ledger.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-200">
            Built for retailers, wholesalers, and distributors who need isolated multi-tenant workspaces, traceable stock movements, accurate gross and net profit reporting, and role-based team controls.
          </p>
          <div className="mt-8 border-t border-white/15 pt-5 grid grid-cols-2 gap-4 text-xs text-slate-200">
            <div>
              <div className="font-semibold text-white">Atomic Stock Ledger</div>
              <div className="mt-0.5 text-slate-300">Every sale &amp; receipt traced</div>
            </div>
            <div>
              <div className="font-semibold text-white">Tenant Isolation</div>
              <div className="mt-0.5 text-slate-300">Role-gated per workspace</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Auth / Onboarding Panel */}
      <div className="lg:col-span-7 relative flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16">
        <div className="absolute top-5 right-5 sm:top-6 sm:right-6">
          <ThemeToggle />
        </div>
        <div className="mx-auto w-full max-w-xl">
          <div className="lg:hidden mb-8">
            <div className="text-xl font-bold tracking-tight text-[#0F172A]">INVMAN</div>
          </div>

          {!user ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 sm:p-10">
              <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
                Sign in to INVMAN
              </h2>
              <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                Access your isolated business workspace, register a new company, or accept a team invitation.
              </p>

              <div className="mt-6">
                <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="w-full flex items-center justify-center gap-3 rounded-lg bg-[#0F172A] px-5 py-3 text-sm font-medium text-white hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4 text-blue-400" />
                {signingIn ? 'Opening sign-in...' : 'Continue with Google'}
                <ArrowRight className="h-4 w-4 ml-auto opacity-80" />
              </button>

              <div className="mt-8 border-t border-[#E2E8F0] pt-5 text-xs text-[#64748B] leading-relaxed">
                Workspace authentication uses verified Google accounts to protect tenant boundaries and audit logs. First-time business creators automatically become the workspace Owner.
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">
                    Set up your workspace
                  </h2>
                  <p className="mt-0.5 text-sm text-[#475569] truncate">
                    Signed in as {user.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void logOut()}
                  className={btnSecondaryClass}
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </div>

              <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />

              {pendingInvites.length > 0 && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
                  <h3 className="text-sm font-semibold text-[#0F172A]">Pending team invitations</h3>
                  <p className="mt-1 text-xs text-[#475569]">
                    You have been invited to join an existing business workspace.
                  </p>
                  <div className="mt-4 divide-y divide-[#F1F5F9]">
                    {pendingInvites.map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#0F172A] truncate">
                            {inv.businessName}
                          </div>
                          <div className="text-xs text-[#64748B]">
                            Role: {ROLE_LABELS[inv.role]} · {inv.permissions.length} permissions
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAcceptInvite(inv)}
                          disabled={acceptingId === inv.id}
                          className={btnPrimaryClass}
                        >
                          {acceptingId === inv.id ? 'Joining...' : 'Accept invite'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form
                onSubmit={(e) => void handleCreateBusiness(e)}
                className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-5"
              >
                <div className="flex items-center gap-2.5 border-b border-[#F1F5F9] pb-4">
                  <Building2 className="h-5 w-5 text-[#1D4ED8]" />
                  <div>
                    <h3 className="text-base font-semibold text-[#0F172A]">Register a new business</h3>
                    <p className="text-xs text-[#64748B]">You will be assigned as Owner with full administrative access.</p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className={labelClass} htmlFor="biz-name">Business name</label>
                    <input
                      id="biz-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Harborline Hardware Supply"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-type">Business type</label>
                    <select
                      id="biz-type"
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                      className={inputClass}
                    >
                      <option value="retail">Retail Business</option>
                      <option value="wholesale">Wholesale Business</option>
                      <option value="distribution">Distributor</option>
                      <option value="manufacturing">Manufacturing / Light Assembly</option>
                      <option value="services">Service &amp; Parts Business</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-currency">Primary currency</label>
                    <SearchableSelect
                      id="biz-currency"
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
                    <label className={labelClass} htmlFor="biz-timezone">Timezone</label>
                    <SearchableSelect
                      id="biz-timezone"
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
                    <label className={labelClass} htmlFor="biz-prefix">Invoice prefix</label>
                    <input
                      id="biz-prefix"
                      type="text"
                      maxLength={12}
                      value={invoicePrefix}
                      onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                      placeholder="INV"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-tax-name">Tax label</label>
                    <input
                      id="biz-tax-name"
                      type="text"
                      value={taxName}
                      onChange={(e) => setTaxName(e.target.value)}
                      placeholder="VAT / Sales Tax"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-tax-rate">Default tax rate (%)</label>
                    <input
                      id="biz-tax-rate"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-email">Business email</label>
                    <input
                      id="biz-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="billing@company.com"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor="biz-phone">Phone number</label>
                    <input
                      id="biz-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 010 0200"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={labelClass} htmlFor="biz-address">Business address</label>
                    <input
                      id="biz-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Street, city, region"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={labelClass} htmlFor="biz-footer">Receipt footer note</label>
                    <input
                      id="biz-footer"
                      type="text"
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2 pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowNegativeStock}
                        onChange={(e) => setAllowNegativeStock(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
                      />
                      <span className="text-xs text-[#475569]">
                        Allow negative stock balances on sales (disabled by default to enforce strict stock availability checks)
                      </span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button type="submit" disabled={submitting} className={btnPrimaryClass}>
                    {submitting ? 'Creating workspace...' : 'Create workspace'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
