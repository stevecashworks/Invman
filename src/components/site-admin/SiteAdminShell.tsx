'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Tags,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';

const ADMIN_NAV = [
  { href: '/site-admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/site-admin/pricing', label: 'Pricing Plans', icon: Tags },
  { href: '/site-admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
];

export function SiteAdminShell({
  adminEmail,
  children,
}: {
  adminEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch('/api/site-admin/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'INVMAN' },
    });
    router.replace('/site-admin');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#0F172A]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0F172A]/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F172A] text-slate-200 flex flex-col border-r border-[#1E293B] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between h-16 px-5 border-b border-[#1E293B] shrink-0">
          <Link href="/site-admin/dashboard" className="flex items-center gap-2 text-white font-bold tracking-tight">
            <ShieldCheck className="h-5 w-5 text-blue-400" />
            <span>INVMAN Admin</span>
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

        <nav className="flex-1 px-3 py-4 space-y-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? 'bg-[#1D4ED8] text-white' : 'text-slate-300 hover:bg-[#1E293B] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-[#1E293B] space-y-3">
          <div className="text-xs text-slate-400 truncate" title={adminEmail}>
            {adminEmail}
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E293B] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-[#0F172A]">
              Platform Operations Console
            </span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/dashboard"
              className="text-xs font-medium text-[#475569] hover:text-[#0F172A] underline hidden sm:inline"
            >
              Workspace app
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
