'use client';

import React from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E2E8F0] pb-5 mb-6 no-print">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] truncate">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#475569]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

export function StatusNotice({
  kind,
  message,
  onDismiss,
}: {
  kind: 'error' | 'success';
  message: string;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const isError = kind === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm mb-5 ${
        isError
          ? 'border-red-200 bg-red-50/70 text-red-800'
          : 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {isError ? (
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current/70 hover:text-current p-0.5 shrink-0 cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#475569]">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#475569] leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      <div className="divide-y divide-[#F1F5F9]">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <div
                key={c}
                className="h-4 rounded bg-[#E2E8F0]/70 animate-pulse"
                style={{ width: c === 0 ? '85%' : '60%' }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4 backdrop-blur-[1px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] flex flex-col rounded-xl border border-[#E2E8F0] bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#0F172A] truncate">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-[#475569]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors shrink-0 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-[#475569] leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
            danger ? 'bg-red-700 hover:bg-red-800' : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
          }`}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function AccessDenied({ permissionLabel }: { permissionLabel?: string }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-14 text-center">
      <h2 className="text-lg font-semibold text-[#0F172A]">Access restricted</h2>
      <p className="mt-2 max-w-md mx-auto text-sm text-[#475569]">
        Your current role in this workspace does not include permission
        {permissionLabel ? ` to ${permissionLabel}` : ' for this module'}. Contact your business owner or administrator if you need access.
      </p>
    </div>
  );
}

export const inputClass =
  'w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors';

export const labelClass = 'block text-xs font-medium text-[#334155] mb-1.5';

export const btnPrimaryClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const btnSecondaryClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
