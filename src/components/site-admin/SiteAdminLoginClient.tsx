'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';
import {
  StatusNotice,
  btnPrimaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';

export function SiteAdminLoginClient({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/site-admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'INVMAN',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid site admin credentials.');
        return;
      }
      const checkRes = await fetch('/api/site-admin/session', { cache: 'no-store' });
      const checkData = (await checkRes.json()) as { authenticated?: boolean };
      if (!checkData.authenticated) {
        setError(
          'Signed in, but your browser did not retain the session cookie. Ensure SITE_ADMIN_SESSION_SECRET is set in your host environment and third-party/site cookies are allowed.'
        );
        return;
      }
      router.replace('/site-admin/dashboard');
      router.refresh();
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-center items-center p-6 relative">
      <div className="absolute top-5 right-5 flex items-center gap-3">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#0F172A] text-white mb-4">
            <ShieldCheck className="h-6 w-6 text-blue-400" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
            INVMAN Site Admin
          </h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            Sign in with your environment-configured operator credentials to manage pricing and subscriptions.
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-7 space-y-5">
          {!configured && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 leading-relaxed">
              <strong>Setup required:</strong> Set <code className="font-mono">SITE_ADMIN_EMAIL</code> and{' '}
              <code className="font-mono">SITE_ADMIN_PASSWORD</code> in your environment variables (<code className="font-mono">.env</code> / Secrets) to enable site-admin login.
            </div>
          )}

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="admin-email">Admin email</label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@company.com"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="admin-password">Admin password</label>
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className={`${btnPrimaryClass} w-full justify-center`}
            >
              <Lock className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign in to Site Admin'}
              <ArrowRight className="h-4 w-4 ml-auto" />
            </button>
          </form>
        </div>

        <div className="text-center">
          <Link href="/" className="text-xs font-medium text-[#64748B] hover:text-[#0F172A] underline">
            Back to workspace login
          </Link>
        </div>
      </div>
    </div>
  );
}
