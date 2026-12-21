'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Download, Plus, Receipt, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  createExpense,
  fetchCollection,
  voidExpense,
  type Expense,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { downloadCsv, formatMoney, formatShortDate, todayISO } from '@/lib/format';
import { expenseSchema } from '@/lib/validation';
import {
  AccessDenied,
  ConfirmModal,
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
import { SearchableSelect } from '@/components/ui/SearchableSelect';

const EXPENSE_CATEGORIES = [
  'Rent & Lease',
  'Utilities',
  'Salaries & Wages',
  'Logistics & Delivery',
  'Marketing',
  'Maintenance & Repairs',
  'Office Supplies',
  'Software & Subscriptions',
  'Taxes & Licenses',
  'Miscellaneous',
];

const EXPENSE_CATEGORY_OPTIONS = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }));
const EXPENSE_FILTER_OPTIONS = [
  { value: 'all', label: 'All categories' },
  ...EXPENSE_CATEGORY_OPTIONS,
];

export default function ExpensesPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Expense | null>(null);

  const [category, setCategory] = useState('Rent & Lease');
  const [description, setDescription] = useState('');
  const [vendor, setVendor] = useState('');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('transfer');

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('expenses.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchCollection<Expense>(activeBusiness.id, 'expenses', 300, 'createdAt');
      setExpenses(data);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load expenses.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    const parsed = expenseSchema.safeParse({
      category,
      description,
      vendor,
      reference,
      amount,
      expenseDate,
      paymentMethod,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check expense fields.');
      return;
    }
    setSaving(true);
    try {
      await createExpense(activeBusiness.id, actor, parsed.data);
      setModalOpen(false);
      setDescription('');
      setVendor('');
      setReference('');
      setAmount('');
      setNotice('Expense recorded and reflected in net profit reporting.');
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to record expense.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleVoid() {
    if (!activeBusiness || !actor || !voidTarget) return;
    setSaving(true);
    setError('');
    try {
      await voidExpense(activeBusiness.id, voidTarget.id, actor);
      setNotice('Expense marked voided. Audit trail preserved.');
      setVoidTarget(null);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not void expense.'));
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((ex) => {
      if (catFilter !== 'all' && ex.category !== catFilter) return false;
      if (q && !`${ex.description} ${ex.category} ${ex.vendor || ''} ${ex.reference || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [expenses, search, catFilter]);

  const activeTotal = filtered
    .filter((e) => e.status === 'recorded')
    .reduce((sum, e) => sum + e.amount, 0);

  function exportCsv() {
    downloadCsv(
      `invman-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Category', 'Description', 'Vendor', 'Reference', 'Method', 'Amount', 'Status', 'Recorded By'],
      filtered.map((e) => [
        e.expenseDate,
        e.category,
        e.description,
        e.vendor || '',
        e.reference || '',
        e.paymentMethod,
        e.amount,
        e.status,
        e.recordedByName,
      ])
    );
  }

  return (
    <AppShell>
      {!can('expenses.view') ? (
        <AccessDenied permissionLabel="view expenses" />
      ) : (
        <>
          <PageHeader
            title="Expenses"
            subtitle={`Operating expenses tracked separately from cost of goods sold · Total shown: ${formatMoney(activeTotal, currency)}`}
            actions={
              <>
                <button type="button" onClick={exportCsv} className={btnSecondaryClass} disabled={filtered.length === 0}>
                  <Download className="h-4 w-4" />
                  Export CSV
                </button>
                {can('expenses.create') && (
                  <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryClass}>
                    <Plus className="h-4 w-4" />
                    Record expense
                  </button>
                )}
              </>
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
                placeholder="Search description, vendor, reference..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <SearchableSelect
              options={EXPENSE_FILTER_OPTIONS}
              value={catFilter}
              onChange={(nextVal) => setCatFilter(nextVal || 'all')}
              placeholder="All categories"
              searchPlaceholder="Search categories..."
              emptyMessage="No matching categories"
              size="sm"
              className="w-full sm:w-52"
              minDropdownWidth={220}
              ariaLabel="Filter by expense category"
            />
          </div>

          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-5 w-5" />}
              title="No expenses recorded"
              description="Track rent, utilities, payroll, logistics, and other operating costs so net profit reporting stays accurate."
              action={
                can('expenses.create') ? (
                  <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryClass}>
                    Record first expense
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
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-3">Description</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Method</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.map((ex) => (
                      <tr key={ex.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">{formatShortDate(ex.expenseDate)}</td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#0F172A]">{ex.description}</div>
                          <div className="text-xs text-[#64748B]">
                            {[ex.vendor, ex.reference ? `Ref ${ex.reference}` : '', ex.recordedByName].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#334155]">{ex.category}</td>
                        <td className="py-3 px-3 text-xs capitalize text-[#475569]">{ex.paymentMethod}</td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${ex.status === 'voided' ? 'line-through text-[#94A3B8]' : 'text-[#0F172A]'}`}>
                          {formatMoney(ex.amount, currency)}
                        </td>
                        <td className={`py-3 px-3 text-xs capitalize ${ex.status === 'voided' ? 'text-red-700' : 'text-emerald-700'}`}>
                          {ex.status}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {can('expenses.manage') && ex.status === 'recorded' && (
                            <button
                              type="button"
                              onClick={() => setVoidTarget(ex)}
                              className="rounded p-1.5 text-red-700 hover:bg-red-50 cursor-pointer"
                              title="Void expense"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record operating expense">
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass} htmlFor="exp-cat">Category</label>
                  <SearchableSelect
                    id="exp-cat"
                    options={EXPENSE_CATEGORY_OPTIONS}
                    value={category}
                    onChange={setCategory}
                    placeholder="Select category..."
                    searchPlaceholder="Search categories..."
                    emptyMessage="No matching categories"
                    minDropdownWidth={220}
                  />
                </div>
                <div>
                  <label className={labelClass}>Expense date</label>
                  <input type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputClass} />
                </div>
              </div>
              <div>
                <label className={labelClass}>Description</label>
                <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Monthly shop rent" className={inputClass} />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Amount ({currency})</label>
                  <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass}>Payment method</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className={inputClass}>
                    <option value="transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className={labelClass}>Vendor / Payee (optional)</label><input value={vendor} onChange={(e) => setVendor(e.target.value)} className={inputClass} /></div>
                <div><label className={labelClass}>Receipt / Ref # (optional)</label><input value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} /></div>
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>{saving ? 'Saving...' : 'Record expense'}</button>
              </div>
            </form>
          </Modal>

          <ConfirmModal
            open={Boolean(voidTarget)}
            onClose={() => setVoidTarget(null)}
            onConfirm={() => void handleVoid()}
            loading={saving}
            danger
            title="Void expense"
            message="This expense will be excluded from net profit calculations while remaining in the audit log."
            confirmLabel="Void expense"
          />
        </>
      )}
    </AppShell>
  );
}
