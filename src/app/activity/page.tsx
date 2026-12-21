'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Check, History } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  fetchCollection,
  markNotificationRead,
  type ActivityLog,
  type AppNotification,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { formatTimestamp } from '@/lib/format';
import {
  EmptyState,
  PageHeader,
  StatusNotice,
  TableSkeleton,
} from '@/components/ui/DataPrimitives';

export default function ActivityPage() {
  const { activeBusiness, activeMember, can } = useAuth();
  const [tab, setTab] = useState<'notifications' | 'audit'>('notifications');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canViewAudit = can('activity.view') || activeMember?.role === 'owner';

  const loadData = useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true);
    setError('');
    try {
      const [ntfData, logData] = await Promise.all([
        fetchCollection<AppNotification>(activeBusiness.id, 'notifications', 100, 'createdAt'),
        canViewAudit
          ? fetchCollection<ActivityLog>(activeBusiness.id, 'activityLogs', 150, 'createdAt')
          : Promise.resolve([]),
      ]);
      setNotifications(ntfData);
      setLogs(logData);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load alerts & audit history.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, canViewAudit]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRead(id: string) {
    if (!activeBusiness) return;
    try {
      await markNotificationRead(activeBusiness.id, id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to update notification.'));
    }
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AppShell>
      <PageHeader
        title="Alerts & Activity Log"
        subtitle="Low-stock alerts, purchase receipts, and immutable audit trail of workspace actions."
      />

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />

      <div className="mb-5 flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('notifications')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'notifications' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
          }`}
        >
          Alerts ({unreadCount} unread)
        </button>
        {canViewAudit && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'audit' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
            }`}
          >
            Audit log ({logs.length})
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={3} />
      ) : tab === 'notifications' ? (
        notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="No alerts right now"
            description="Low-stock warnings, out-of-stock alerts, and purchase receipt updates will appear here automatically."
          />
        ) : (
          <div className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
            {notifications.map((n) => (
              <div key={n.id} className={`flex items-start justify-between gap-4 px-5 py-4 ${n.isRead ? 'opacity-70' : ''}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium ${n.severity === 'critical' ? 'text-red-700' : n.severity === 'warning' ? 'text-amber-700' : 'text-[#0F172A]'}`}>
                      {n.title}
                    </span>
                    <span className="text-xs text-[#94A3B8]">· {formatTimestamp(n.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-[#475569]">{n.message}</p>
                  {n.relatedPath && (
                    <Link href={n.relatedPath} className="mt-1 inline-block text-xs font-medium text-[#1D4ED8] hover:underline">
                      Open module
                    </Link>
                  )}
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void handleRead(n.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] shrink-0 cursor-pointer"
                  >
                    <Check className="h-3 w-3" /> Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No audit activity yet"
          description="All product edits, stock adjustments, sales, payments, and team permission changes are permanently logged here."
        />
      ) : (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-3">Actor</th>
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">{formatTimestamp(log.createdAt)}</td>
                    <td className="py-3 px-3 text-xs font-medium text-[#0F172A] whitespace-nowrap">{log.actorName}</td>
                    <td className="py-3 px-3 font-mono text-xs text-[#475569] whitespace-nowrap">{log.action}</td>
                    <td className="py-3 px-4 text-xs text-[#334155]">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  );
}
