'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Eye, Plus, Search, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  createParty,
  fetchCollection,
  updateParty,
  type Customer,
  type Payment,
  type Sale,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { formatMoney, formatShortDate } from '@/lib/format';
import { partySchema } from '@/lib/validation';
import {
  AccessDenied,
  EmptyState,
  Modal,
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';

export default function CustomersPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'owing'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('customers.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [custData, saleData, payData] = await Promise.all([
        fetchCollection<Customer>(activeBusiness.id, 'customers', 300),
        can('sales.view')
          ? fetchCollection<Sale>(activeBusiness.id, 'sales', 300, 'createdAt')
          : Promise.resolve([]),
        can('sales.view')
          ? fetchCollection<Payment>(activeBusiness.id, 'payments', 300, 'createdAt')
          : Promise.resolve([]),
      ]);
      setCustomers(custData);
      setSales(saleData);
      setPayments(payData);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load customers.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setName('');
    setEmail('');
    setPhone('');
    setAddress('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setEmail(c.email || '');
    setPhone(c.phone || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    const parsed = partySchema.safeParse({ name, email, phone, address, notes });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check customer details.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateParty(activeBusiness.id, 'customers', editing.id, actor, {
          ...parsed.data,
          status: editing.status,
        });
        setNotice(`Updated customer "${parsed.data.name}".`);
      } else {
        await createParty(activeBusiness.id, 'customers', actor, parsed.data);
        setNotice(`Registered customer "${parsed.data.name}".`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not save customer.'));
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (balanceFilter === 'owing' && c.outstandingBalance <= 0.009) return false;
        if (q && !`${c.name} ${c.email || ''} ${c.phone || ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance || a.name.localeCompare(b.name));
  }, [customers, search, balanceFilter]);

  const totalReceivables = customers.reduce((s, c) => s + Math.max(0, c.outstandingBalance), 0);
  const customerSales = viewing ? sales.filter((s) => s.customerId === viewing.id) : [];
  const customerPayments = viewing ? payments.filter((p) => p.direction === 'inflow' && p.partyId === viewing.id) : [];

  return (
    <AppShell>
      {!can('customers.view') ? (
        <AccessDenied permissionLabel="view customers" />
      ) : (
        <>
          <PageHeader
            title="Customers"
            subtitle={`Credit balances, purchase history, and payment tracking · Receivables: ${formatMoney(totalReceivables, currency)}`}
            actions={
              can('customers.manage') && (
                <button type="button" onClick={openCreate} className={btnPrimaryClass}>
                  <Plus className="h-4 w-4" />
                  Add customer
                </button>
              )
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="relative max-w-md w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer name, email, phone..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
              <button type="button" onClick={() => setBalanceFilter('all')} className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${balanceFilter === 'all' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'}`}>
                All customers
              </button>
              <button type="button" onClick={() => setBalanceFilter('owing')} className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${balanceFilter === 'owing' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'}`}>
                With balance due
              </button>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title={customers.length === 0 ? 'No customers registered yet' : 'No matching customers'}
              description="Register repeat retail or wholesale buyers to track order history and outstanding credit balances."
              action={
                customers.length === 0 && can('customers.manage') ? (
                  <button type="button" onClick={openCreate} className={btnPrimaryClass}>
                    Add first customer
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-3">Contact</th>
                      <th className="py-3 px-3 text-right">Total purchases</th>
                      <th className="py-3 px-3 text-right">Total paid</th>
                      <th className="py-3 px-3 text-right">Balance owing</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.map((c) => (
                      <tr key={c.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F172A]">{c.name}</div>
                          <div className="text-xs text-[#64748B] truncate max-w-[220px]">{c.address || '—'}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#475569]">
                          <div>{c.email || '—'}</div>
                          <div className="text-[#64748B]">{c.phone || ''}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(c.totalPurchases, currency)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">{formatMoney(c.totalPaid, currency)}</td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${c.outstandingBalance > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
                          {formatMoney(c.outstandingBalance, currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => setViewing(c)} className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] cursor-pointer" title="View history">
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {can('customers.manage') && (
                              <button type="button" onClick={() => openEdit(c)} className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] cursor-pointer" title="Edit customer">
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit customer' : 'Register customer'}>
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div><label className={labelClass}>Customer name</label><input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} /></div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className={labelClass}>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} /></div>
                <div><label className={labelClass}>Phone</label><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} /></div>
              </div>
              <div><label className={labelClass}>Address</label><input value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Notes</label><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} /></div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>{saving ? 'Saving...' : 'Save customer'}</button>
              </div>
            </form>
          </Modal>

          <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.name || 'Customer'} wide>
            {viewing && (
              <div className="space-y-6">
                <div className="grid grid-cols-3 gap-4 border-b border-[#E2E8F0] pb-4 text-sm">
                  <div>
                    <div className="text-xs text-[#64748B]">Total purchases</div>
                    <div className="font-mono font-semibold tabular-nums mt-0.5">{formatMoney(viewing.totalPurchases, currency)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Total paid</div>
                    <div className="font-mono font-semibold tabular-nums text-emerald-700 mt-0.5">{formatMoney(viewing.totalPaid, currency)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Outstanding balance</div>
                    <div className="font-mono font-semibold tabular-nums text-amber-700 mt-0.5">{formatMoney(viewing.outstandingBalance, currency)}</div>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-2">Purchase history</h3>
                  {customerSales.length === 0 ? (
                    <p className="text-xs text-[#64748B]">No invoices linked to this customer yet.</p>
                  ) : (
                    <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
                      {customerSales.map((s) => (
                        <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <div>
                            <span className="font-mono font-medium">{s.invoiceNumber}</span> · {formatShortDate(s.saleDate)} · <span className="capitalize">{s.status}</span>
                          </div>
                          <div className="font-mono tabular-nums">
                            {formatMoney(s.totalAmount, currency)} (Due: {formatMoney(s.balanceDue, currency)})
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-2">Payment history</h3>
                  {customerPayments.length === 0 ? (
                    <p className="text-xs text-[#64748B]">No recorded payments yet.</p>
                  ) : (
                    <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
                      {customerPayments.map((p) => (
                        <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <div>
                            {formatShortDate(p.paymentDate)} · {p.referenceNumber} · <span className="capitalize">{p.method}</span>
                          </div>
                          <div className="font-mono tabular-nums text-emerald-700">{formatMoney(p.amount, currency)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Modal>
        </>
      )}
    </AppShell>
  );
}
