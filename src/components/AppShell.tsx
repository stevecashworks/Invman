'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ShoppingCart,
  Truck,
  Users,
  Receipt,
  BarChart3,
  ShieldCheck,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronDown,
  CreditCard,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { ThemeToggle } from './ThemeProvider';
import { ROLE_LABELS, type Permission } from '@/lib/permissions';
import type { ComputedSubscriptionState } from '@/lib/billingTypes';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/products', label: 'Products', icon: Package, permission: 'products.view' },
  { href: '/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory.view' },
  { href: '/sales', label: 'Sales & Orders', icon: ShoppingCart, permission: 'sales.view' },
  { href: '/purchases', label: 'Purchases', icon: Truck, permission: 'purchases.view' },
  { href: '/customers', label: 'Customers', icon: Users, permission: 'customers.view' },
  { href: '/expenses', label: 'Expenses', icon: Receipt, permission: 'expenses.view' },
  { href: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
  { href: '/team', label: 'Team & Access', icon: ShieldCheck, permission: 'employees.view' },
  { href: '/activity', label: 'Alerts & Log', icon: Bell },
  { href: '/billing', label: 'Billing', icon: CreditCard },
  { href: '/settings', label: 'Settings', icon: Settings, permission: 'settings.manage' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authReady,
    workspaceLoading,
    activeBusiness,
    activeMember,
    memberships,
    can,
    switchBusiness,
    logOut,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [subscription, setSubscription] = useState<ComputedSubscriptionState | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    if (authReady && !user) {
      router.replace('/');
    } else if (authReady && user && !workspaceLoading && !activeBusiness) {
      router.replace('/');
    }
  }, [authReady, user, workspaceLoading, activeBusiness, router]);

  useEffect(() => {
    let active = true;
    async function loadSubscription() {
      if (!user || !activeBusiness) return;
      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams({
          businessId: activeBusiness.id,
          businessName: activeBusiness.name,
        });
        const res = await fetch(`/api/billing/subscription?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { subscription?: ComputedSubscriptionState };
        if (active && data.subscription) {
          setSubscription(data.subscription);
        }
      } catch {
        // Non-blocking banner fetch
      }
    }
    void loadSubscription();
    return () => {
      active = false;
    };
  }, [user, activeBusiness, pathname]);

  if (!authReady || workspaceLoading || !user || !activeBusiness || !activeMember) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA]">
        <div className="text-sm text-[#475569]">Loading workspace...</div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permission || can(item.permission) || (item.href === '/settings' && can('settings.manage'))
  );

  const currentNav = NAV_ITEMS.find((n) => pathname.startsWith(n.href));

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#0F172A]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0F172A]/50 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F172A] text-slate-200 flex flex-col border-r border-[#1E293B] transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between h-16 px-5 border-b border-[#1E293B] shrink-0">
          <Link href="/dashboard" className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            INVMAN
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="px-4 py-3.5 border-b border-[#1E293B] shrink-0">
          <div className="text-xs text-slate-400 mb-1">Workspace</div>
          {memberships.length > 1 ? (
            <div className="relative">
              <select
                value={activeBusiness.id}
                onChange={(e) => void switchBusiness(e.target.value)}
                aria-label="Switch business workspace"
                className="w-full appearance-none rounded-lg bg-[#1E293B] border border-slate-700 px-3 py-1.5 pr-8 text-sm font-medium text-white focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                {memberships.map((m) => (
                  <option key={m.businessId} value={m.businessId}>
                    {m.businessName}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
          ) : (
            <div className="text-sm font-medium text-white truncate">{activeBusiness.name}</div>
          )}
          <div className="mt-1 text-xs text-slate-400 truncate">
            {ROLE_LABELS[activeMember.role]} · {activeBusiness.currency}
          </div>
        </div>

        {/* Primary nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-300 hover:bg-[#1E293B] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate flex-1">{item.label}</span>
                {item.href === '/billing' &&
                  subscription &&
                  (subscription.isExpired || subscription.isExpiringSoon || subscription.status === 'suspended') && (
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        subscription.isExpired || subscription.status === 'suspended'
                          ? 'bg-red-400'
                          : 'bg-amber-400'
                      }`}
                      title="Subscription needs attention"
                    />
                  )}
              </Link>
            );
          })}
        </nav>

        {/* User footer */}
        <div className="px-4 py-3.5 border-t border-[#1E293B] shrink-0">
          <div className="text-sm font-medium text-white truncate">{activeMember.displayName}</div>
          <div className="text-xs text-slate-400 truncate">{activeMember.email}</div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-transparent px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E293B] transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#64748B] truncate hidden sm:inline">{activeBusiness.name}</span>
              <span className="text-[#CBD5E1] hidden sm:inline">/</span>
              <span className="font-medium text-[#0F172A] truncate">
                {currentNav?.label || 'Workspace'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            {can('sales.create') && (
              <Link
                href="/sales?new=1"
                className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
              >
                New Sale
              </Link>
            )}
          </div>
        </header>

        {/* Subscription Expiry / Alert Notification Banner */}
        {subscription &&
          !bannerDismissed &&
          pathname !== '/billing' &&
          (subscription.isExpiringSoon || subscription.isExpired || subscription.status === 'suspended') && (
            <div
              className={`border-b px-4 sm:px-6 lg:px-8 py-2.5 no-print ${
                subscription.isExpired || subscription.status === 'suspended'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-amber-50/70 border-amber-200 text-amber-900'
              }`}
            >
              <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="font-medium">
                    {subscription.status === 'suspended'
                      ? 'Your workspace subscription is suspended.'
                      : subscription.isExpired
                      ? 'Your subscription has expired. Renew now to keep uninterrupted access.'
                      : `Your ${subscription.cycle === 'trial' ? 'free trial' : 'subscription'} expires in ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'day' : 'days'}.`}
                    {subscription.pendingPayment && ' Payment submission is pending site-admin review.'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/billing"
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      subscription.isExpired || subscription.status === 'suspended'
                        ? 'bg-red-700 text-white hover:bg-red-800'
                        : 'bg-amber-600 text-white hover:bg-amber-700'
                    }`}
                  >
                    {subscription.pendingPayment ? 'View billing' : 'Renew plan'}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setBannerDismissed(true)}
                    className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label="Dismiss subscription notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
